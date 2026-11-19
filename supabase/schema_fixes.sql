-- ============================================================================
-- BARBERSHOP SAAS — CORREÇÕES P0/P1: RPCs, RLS MULTI-FILIAL, VALIDAÇÃO HORÁRIO
-- ============================================================================
-- Execute no Supabase SQL Editor (idempotente — pode ser executado múltiplas vezes)
-- ============================================================================

-- 1. RPC: cancel_public_appointment
-- Permite que o cliente cancele pelo protocolo + e-mail no portal público,
-- preservando a assinatura de retorno compacta (sem expor PII adicional).
CREATE OR REPLACE FUNCTION public.cancel_public_appointment(
    p_protocol_code TEXT,
    p_customer_email TEXT
)
RETURNS TABLE(
    appointment_id UUID,
    protocol_code TEXT,
    appointment_date DATE,
    start_time TIME
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row RECORD;
BEGIN
    SELECT a.id, a.protocol_code, a.appointment_date, a.start_time, a.status
    INTO v_row
    FROM public.appointments a
    JOIN public.customers c ON c.id = a.customer_id
    WHERE UPPER(TRIM(a.protocol_code)) = UPPER(TRIM(p_protocol_code))
      AND LOWER(TRIM(COALESCE(c.email, ''))) = LOWER(TRIM(p_customer_email))
    LIMIT 1;

    IF v_row.id IS NULL THEN
        RAISE EXCEPTION 'PROTOCOLO_NAO_ENCONTRADO: Confira o código do protocolo e o e-mail usado na reserva.'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_row.status IN ('CONCLUIDO', 'CANCELADO', 'NO_SHOW') THEN
        RAISE EXCEPTION 'STATUS_NAO_PERMITE_CANCELAMENTO: Este agendamento já está com status %.', v_row.status
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.appointments
    SET status = 'CANCELADO',
        notes = COALESCE(notes || ' | ', '') || 'Cancelado pelo cliente via portal online'
    WHERE id = v_row.id;

    RETURN QUERY SELECT v_row.id, v_row.protocol_code, v_row.appointment_date, v_row.start_time;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_public_appointment(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_public_appointment(TEXT, TEXT) TO anon, authenticated;

-- 2. RPC: register_product_sale_v2
-- Estende a venda atômica com branch_id, fallback seguro e bloqueio cross-filial para Gerentes.
CREATE OR REPLACE FUNCTION public.register_product_sale_v2(
    p_product_id UUID,
    p_customer_id UUID,
    p_quantity INT,
    p_payment_method payment_method_type,
    p_branch_id UUID DEFAULT NULL
)
RETURNS public.product_sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_user_branch UUID;
    v_user_role user_role;
    v_effective_branch UUID;
    v_product public.products%ROWTYPE;
    v_total NUMERIC(12,2);
    v_sale public.product_sales%ROWTYPE;
BEGIN
    IF v_user_id IS NULL OR NOT public.is_active_staff() THEN
        RAISE EXCEPTION 'ACESSO_NEGADO: Usuário não autorizado.' USING ERRCODE = '42501';
    END IF;
    IF p_quantity <= 0 THEN
        RAISE EXCEPTION 'QUANTIDADE_INVALIDA: Quantidade deve ser > 0.' USING ERRCODE = '22023';
    END IF;

    SELECT branch_id, role INTO v_user_branch, v_user_role
    FROM public.users_profiles
    WHERE id = v_user_id;

    IF v_user_role <> 'MASTER' AND v_user_branch IS NOT NULL AND p_branch_id IS NOT NULL AND p_branch_id <> v_user_branch THEN
        RAISE EXCEPTION 'ACESSO_NEGADO: Não é permitido lançar venda em outra filial.' USING ERRCODE = '42501';
    END IF;

    v_effective_branch := COALESCE(
        p_branch_id,
        v_user_branch,
        (SELECT id FROM public.branches ORDER BY is_matrix DESC, created_at ASC LIMIT 1)
    );

    SELECT * INTO v_product
    FROM public.products
    WHERE id = p_product_id AND active = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PRODUTO_NAO_ENCONTRADO: Produto inexistente ou inativo.' USING ERRCODE = 'P0003';
    END IF;
    IF v_product.stock_qty < p_quantity THEN
        RAISE EXCEPTION 'ESTOQUE_INSUFICIENTE: Estoque atual (%) menor que solicitado (%).', v_product.stock_qty, p_quantity
            USING ERRCODE = 'P0004';
    END IF;

    v_total := v_product.price * p_quantity;

    UPDATE public.products SET stock_qty = stock_qty - p_quantity WHERE id = p_product_id;

    INSERT INTO public.product_sales (
        product_id, customer_id, sold_by, branch_id, quantity, unit_price, total_price, payment_method
    ) VALUES (
        p_product_id, p_customer_id, v_user_id, v_effective_branch, p_quantity, v_product.price, v_total, p_payment_method
    ) RETURNING * INTO v_sale;

    IF p_customer_id IS NOT NULL THEN
        UPDATE public.customers
        SET total_spent = total_spent + v_total, last_visit_at = NOW()
        WHERE id = p_customer_id;
    END IF;

    RETURN v_sale;
END;
$$;

REVOKE ALL ON FUNCTION public.register_product_sale_v2(UUID, UUID, INT, payment_method_type, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_product_sale_v2(UUID, UUID, INT, payment_method_type, UUID) TO authenticated;

-- 3. RPC: create_public_booking_v2
-- Agora valida no banco serviço ativo, barbeiro ativo, dias/horários da filial e do profissional
-- (incluindo pausas de almoço para origin='ONLINE') além da trava anti-conflito por advisory lock.
CREATE OR REPLACE FUNCTION public.create_public_booking_v2(
    p_customer_name TEXT,
    p_customer_email TEXT,
    p_customer_phone TEXT,
    p_collaborator_id UUID,
    p_service_id UUID,
    p_appointment_date DATE,
    p_start_time TIME,
    p_end_time TIME,
    p_price NUMERIC,
    p_protocol_code TEXT,
    p_status appointment_status,
    p_ai_score NUMERIC,
    p_ai_risk risk_level,
    p_notes TEXT DEFAULT NULL,
    p_origin appointment_origin DEFAULT 'ONLINE',
    p_created_by UUID DEFAULT NULL
)
RETURNS public.appointments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_customer_id UUID;
    v_appointment public.appointments%ROWTYPE;
    v_barber public.users_profiles%ROWTYPE;
    v_service public.services%ROWTYPE;
    v_effective_branch_id UUID;
    v_branch_hours JSONB;
    v_barber_schedule JSONB;
    v_day_key TEXT;
    v_branch_day JSONB;
    v_barber_day JSONB;
    v_branch_start INT := 540;
    v_branch_end INT := 1260;
    v_barber_start INT := 540;
    v_barber_end INT := 1260;
    v_effective_start INT;
    v_effective_end INT;
    v_slot_start INT;
    v_break_start INT;
    v_break_end INT;
    v_in_break BOOLEAN := FALSE;
BEGIN
    -- 1. Valida serviço ativo
    SELECT * INTO v_service FROM public.services WHERE id = p_service_id AND active = TRUE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'SERVICO_INATIVO: Serviço não encontrado ou inativo.' USING ERRCODE = 'P0005';
    END IF;

    -- 2. Valida colaborador ativo
    SELECT * INTO v_barber FROM public.users_profiles WHERE id = p_collaborator_id AND active = TRUE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'BARBEIRO_INATIVO: Profissional não encontrado ou inativo.' USING ERRCODE = 'P0006';
    END IF;

    -- 3. Resolve filial efetiva (filial do barbeiro ou Matriz padrão) e busca business_hours
    v_effective_branch_id := COALESCE(
        v_barber.branch_id,
        (SELECT id FROM public.branches WHERE active = TRUE ORDER BY is_matrix DESC, created_at ASC LIMIT 1),
        (SELECT id FROM public.branches ORDER BY is_matrix DESC, created_at ASC LIMIT 1)
    );

    IF v_effective_branch_id IS NOT NULL THEN
        SELECT business_hours INTO v_branch_hours
        FROM public.branches
        WHERE id = v_effective_branch_id AND active = TRUE;
    END IF;

    v_barber_schedule := v_barber.work_schedule;

    -- 4. Validação de expediente e pausas para reservas online (encaixes manuais permanecem flexíveis)
    IF p_origin = 'ONLINE' THEN
        v_day_key := EXTRACT(DOW FROM p_appointment_date)::INT::TEXT;
        v_slot_start := (EXTRACT(EPOCH FROM p_start_time)::INT / 60);

        IF v_branch_hours IS NOT NULL THEN
            v_branch_day := v_branch_hours -> v_day_key;
            IF v_branch_day IS NULL OR COALESCE((v_branch_day ->> 'enabled')::BOOLEAN, FALSE) = FALSE THEN
                RAISE EXCEPTION 'FILIAL_FECHADA: Unidade não atende neste dia da semana.' USING ERRCODE = 'P0007';
            END IF;
            v_branch_start := COALESCE((EXTRACT(EPOCH FROM NULLIF(TRIM(v_branch_day ->> 'start'), '')::TIME)::INT / 60), 540);
            v_branch_end   := COALESCE((EXTRACT(EPOCH FROM NULLIF(TRIM(v_branch_day ->> 'end'), '')::TIME)::INT / 60), 1260);
        END IF;

        IF v_barber_schedule IS NOT NULL THEN
            v_barber_day := v_barber_schedule -> v_day_key;
            IF v_barber_day IS NULL OR COALESCE((v_barber_day ->> 'enabled')::BOOLEAN, FALSE) = FALSE THEN
                RAISE EXCEPTION 'FOLGA_BARBEIRO: Profissional não atende neste dia.' USING ERRCODE = 'P0008';
            END IF;
            v_barber_start := COALESCE((EXTRACT(EPOCH FROM NULLIF(TRIM(v_barber_day ->> 'start'), '')::TIME)::INT / 60), v_branch_start);
            v_barber_end   := COALESCE((EXTRACT(EPOCH FROM NULLIF(TRIM(v_barber_day ->> 'end'), '')::TIME)::INT / 60), v_branch_end);
        ELSE
            v_barber_start := v_branch_start;
            v_barber_end   := v_branch_end;
        END IF;

        v_effective_start := GREATEST(v_branch_start, v_barber_start);
        v_effective_end   := LEAST(v_branch_end, v_barber_end);

        IF (v_effective_end - v_effective_start) < 30 OR v_slot_start < v_effective_start OR v_slot_start > (v_effective_end - 30) THEN
            RAISE EXCEPTION 'FORA_EXPEDIENTE: Horário fora do expediente da filial/profissional.' USING ERRCODE = 'P0009';
        END IF;

        IF v_branch_day IS NOT NULL
           AND NULLIF(TRIM(v_branch_day ->> 'break_start'), '') IS NOT NULL
           AND NULLIF(TRIM(v_branch_day ->> 'break_end'), '') IS NOT NULL THEN
            v_break_start := EXTRACT(EPOCH FROM (v_branch_day ->> 'break_start')::TIME)::INT / 60;
            v_break_end   := EXTRACT(EPOCH FROM (v_branch_day ->> 'break_end')::TIME)::INT / 60;
            IF v_break_end > v_break_start AND v_slot_start >= v_break_start AND v_slot_start < v_break_end THEN
                v_in_break := TRUE;
            END IF;
        END IF;

        IF NOT v_in_break
           AND v_barber_day IS NOT NULL
           AND NULLIF(TRIM(v_barber_day ->> 'break_start'), '') IS NOT NULL
           AND NULLIF(TRIM(v_barber_day ->> 'break_end'), '') IS NOT NULL THEN
            v_break_start := EXTRACT(EPOCH FROM (v_barber_day ->> 'break_start')::TIME)::INT / 60;
            v_break_end   := EXTRACT(EPOCH FROM (v_barber_day ->> 'break_end')::TIME)::INT / 60;
            IF v_break_end > v_break_start AND v_slot_start >= v_break_start AND v_slot_start < v_break_end THEN
                v_in_break := TRUE;
            END IF;
        END IF;

        IF v_in_break THEN
            RAISE EXCEPTION 'HORARIO_PAUSA: Horário cai na pausa para almoço/intervalo.' USING ERRCODE = 'P0010';
        END IF;
    END IF;

    -- 5. Trava anti-conflito (advisory lock por barbeiro + data)
    PERFORM pg_advisory_xact_lock(hashtext(p_collaborator_id::TEXT || ':' || p_appointment_date::TEXT));

    IF EXISTS (
        SELECT 1 FROM public.appointments a
        WHERE a.collaborator_id = p_collaborator_id
          AND a.appointment_date = p_appointment_date
          AND a.status <> 'CANCELADO'
          AND (a.start_time < p_end_time AND a.end_time > p_start_time)
    ) THEN
        RAISE EXCEPTION 'HORARIO_INDISPONIVEL: Já existe um agendamento neste intervalo para o profissional.'
            USING ERRCODE = '23505';
    END IF;

    -- 6. Upsert de cliente
    IF p_customer_email IS NOT NULL AND LENGTH(TRIM(p_customer_email)) > 0 THEN
        SELECT id INTO v_customer_id
        FROM public.customers
        WHERE LOWER(email) = LOWER(TRIM(p_customer_email))
        LIMIT 1;
    END IF;

    IF v_customer_id IS NULL THEN
        SELECT id INTO v_customer_id
        FROM public.customers
        WHERE phone = TRIM(p_customer_phone)
        LIMIT 1;
    END IF;

    IF v_customer_id IS NULL THEN
        INSERT INTO public.customers (name, email, phone)
        VALUES (TRIM(p_customer_name), NULLIF(TRIM(p_customer_email), ''), TRIM(p_customer_phone))
        RETURNING id INTO v_customer_id;
    ELSIF p_customer_email IS NOT NULL AND LENGTH(TRIM(p_customer_email)) > 0 THEN
        UPDATE public.customers
        SET email = COALESCE(NULLIF(email, ''), TRIM(p_customer_email))
        WHERE id = v_customer_id;
    END IF;

    -- 7. Insere agendamento vinculado à filial efetiva
    INSERT INTO public.appointments (
        protocol_code, customer_id, collaborator_id, service_id, branch_id,
        appointment_date, start_time, end_time, price_snapshot,
        origin, status, ai_noshow_score, ai_risk_level, notes, created_by
    ) VALUES (
        p_protocol_code, v_customer_id, p_collaborator_id, p_service_id, v_effective_branch_id,
        p_appointment_date, p_start_time, p_end_time, p_price,
        p_origin, p_status, p_ai_score, p_ai_risk, p_notes, p_created_by
    ) RETURNING * INTO v_appointment;

    RETURN v_appointment;
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_booking_v2(
    TEXT, TEXT, TEXT, UUID, UUID, DATE, TIME, TIME, NUMERIC, TEXT, appointment_status, NUMERIC, risk_level, TEXT, appointment_origin, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking_v2(
    TEXT, TEXT, TEXT, UUID, UUID, DATE, TIME, TIME, NUMERIC, TEXT, appointment_status, NUMERIC, risk_level, TEXT, appointment_origin, UUID
) TO anon, authenticated;

-- ============================================================================
-- 4. RLS APERTADO — ISOLAMENTO MULTI-FILIAL PARA GERENTES (ADMIN)
-- ============================================================================

-- 4.1 appointments
DROP POLICY IF EXISTS appointments_staff_read ON public.appointments;
DROP POLICY IF EXISTS appointments_staff_insert ON public.appointments;
DROP POLICY IF EXISTS appointments_staff_update ON public.appointments;
DROP POLICY IF EXISTS appointments_admin_delete ON public.appointments;

CREATE POLICY appointments_staff_read ON public.appointments FOR SELECT USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (
        public.can_view_all_schedules()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (public.is_active_staff() AND collaborator_id = (SELECT auth.uid()))
);

CREATE POLICY appointments_staff_insert ON public.appointments FOR INSERT WITH CHECK (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (public.is_active_staff() AND collaborator_id = (SELECT auth.uid()))
);

CREATE POLICY appointments_staff_update ON public.appointments FOR UPDATE
USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (
        public.is_active_staff()
        AND (
            collaborator_id = (SELECT auth.uid())
            OR (
                public.can_view_all_schedules()
                AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
            )
        )
    )
)
WITH CHECK (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (
        public.is_active_staff()
        AND (
            collaborator_id = (SELECT auth.uid())
            OR (
                public.can_view_all_schedules()
                AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
            )
        )
    )
);

CREATE POLICY appointments_admin_delete ON public.appointments FOR DELETE USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
);

-- 4.2 product_sales
DROP POLICY IF EXISTS sales_staff_read ON public.product_sales;
DROP POLICY IF EXISTS sales_staff_insert ON public.product_sales;
DROP POLICY IF EXISTS sales_admin_modify ON public.product_sales;
DROP POLICY IF EXISTS sales_admin_delete ON public.product_sales;

CREATE POLICY sales_staff_read ON public.product_sales FOR SELECT USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (public.is_active_staff() AND sold_by = (SELECT auth.uid()))
);

CREATE POLICY sales_staff_insert ON public.product_sales FOR INSERT WITH CHECK (
    public.is_active_staff()
    AND sold_by = (SELECT auth.uid())
    AND (
        public.is_master()
        OR branch_id IS NULL
        OR branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
);

CREATE POLICY sales_admin_modify ON public.product_sales FOR UPDATE
USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
)
WITH CHECK (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
);

CREATE POLICY sales_admin_delete ON public.product_sales FOR DELETE USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
);

-- 4.3 cash_movements
DROP POLICY IF EXISTS cash_staff_read ON public.cash_movements;
DROP POLICY IF EXISTS cash_staff_insert ON public.cash_movements;
DROP POLICY IF EXISTS cash_admin_delete ON public.cash_movements;

CREATE POLICY cash_staff_read ON public.cash_movements FOR SELECT USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
    OR (public.is_active_staff() AND created_by = (SELECT auth.uid()))
);

CREATE POLICY cash_staff_insert ON public.cash_movements FOR INSERT WITH CHECK (
    public.is_active_staff()
    AND created_by = (SELECT auth.uid())
    AND (
        public.is_master()
        OR branch_id IS NULL
        OR branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
);

CREATE POLICY cash_admin_delete ON public.cash_movements FOR DELETE USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id = (SELECT u.branch_id FROM public.users_profiles u WHERE u.id = (SELECT auth.uid()))
    )
);

-- 4.4 Índices de performance para policies multi-filial
CREATE INDEX IF NOT EXISTS idx_appointments_branch_id ON public.appointments(branch_id);
CREATE INDEX IF NOT EXISTS idx_product_sales_branch_id ON public.product_sales(branch_id);
CREATE INDEX IF NOT EXISTS idx_cash_movements_branch_id ON public.cash_movements(branch_id);
