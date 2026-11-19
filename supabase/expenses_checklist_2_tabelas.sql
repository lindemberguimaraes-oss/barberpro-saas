-- ============================================================================
-- BARBERSHOP SAAS — DESPESAS FIXAS, CHECKLIST DIÁRIO E PERFIL RECEPCIONISTA
-- ============================================================================
-- PASSO 2 de 2. Rode DEPOIS do expenses_checklist_1_perfil.sql, numa consulta nova.
-- Idempotente: pode rodar de novo se precisar.
-- ============================================================================

-- 1. Helpers --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_branch_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT branch_id FROM public.users_profiles WHERE id = auth.uid() AND active = TRUE;
$$;
GRANT EXECUTE ON FUNCTION public.current_user_branch_id() TO anon, authenticated;

-- Gerente, recepcionista ou dono: quem cuida do caixa do dia.
CREATE OR REPLACE FUNCTION public.is_front_desk()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users_profiles
    WHERE id = auth.uid() AND active = TRUE AND role IN ('MASTER', 'ADMIN', 'RECEPCIONISTA')
  );
$$;
GRANT EXECUTE ON FUNCTION public.is_front_desk() TO authenticated;

-- Pode operar a filial informada (dono: todas; demais: só a própria).
CREATE OR REPLACE FUNCTION public.can_operate_branch(p_branch_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_master()
      OR (public.is_front_desk() AND p_branch_id IS NOT NULL AND p_branch_id = public.current_user_branch_id());
$$;
GRANT EXECUTE ON FUNCTION public.can_operate_branch(UUID) TO authenticated;

-- 2. Perfis: quem atende clientes + recepcionista fora do site público -------
ALTER TABLE public.users_profiles
  ADD COLUMN IF NOT EXISTS takes_appointments BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.users_profiles SET takes_appointments = FALSE
WHERE role = 'RECEPCIONISTA' AND takes_appointments = TRUE;

-- barber_profiles_public é uma TABELA mantida pelo gatilho trg_sync_barber_public.
-- Quem não atende (recepcionista ou takes_appointments = false) sai da lista pública.
CREATE SCHEMA IF NOT EXISTS private;
CREATE OR REPLACE FUNCTION private.sync_barber_public()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.role::text = 'RECEPCIONISTA' OR NEW.takes_appointments IS NOT TRUE THEN
    DELETE FROM public.barber_profiles_public WHERE id = NEW.id;
    RETURN NEW;
  END IF;
  INSERT INTO public.barber_profiles_public (
    id, full_name, avatar_url, specialty, chair_number, active, branch_id, work_schedule
  ) VALUES (
    NEW.id, NEW.full_name, NEW.avatar_url, NEW.specialty, NEW.chair_number, NEW.active, NEW.branch_id, NEW.work_schedule
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name, avatar_url = EXCLUDED.avatar_url, specialty = EXCLUDED.specialty,
    chair_number = EXCLUDED.chair_number, active = EXCLUDED.active, branch_id = EXCLUDED.branch_id,
    work_schedule = EXCLUDED.work_schedule;
  RETURN NEW;
END;
$function$;

DELETE FROM public.barber_profiles_public b
USING public.users_profiles u
WHERE b.id = u.id AND (u.role::text = 'RECEPCIONISTA' OR u.takes_appointments IS NOT TRUE);

-- Gerente pode cadastrar/editar barbeiros E recepcionistas da própria filial.
DROP POLICY IF EXISTS profiles_admin_insert ON public.users_profiles;
DROP POLICY IF EXISTS profiles_admin_update ON public.users_profiles;
DROP POLICY IF EXISTS profiles_admin_delete ON public.users_profiles;

CREATE POLICY profiles_admin_insert ON public.users_profiles FOR INSERT WITH CHECK (
    public.is_admin() AND role IN ('COLABORADOR', 'RECEPCIONISTA')
    AND branch_id IS NOT NULL AND branch_id = public.current_user_branch_id()
);
CREATE POLICY profiles_admin_update ON public.users_profiles FOR UPDATE
USING (
    public.is_admin() AND role IN ('COLABORADOR', 'RECEPCIONISTA')
    AND branch_id IS NOT NULL AND branch_id = public.current_user_branch_id()
)
WITH CHECK (
    public.is_admin() AND role IN ('COLABORADOR', 'RECEPCIONISTA')
    AND branch_id IS NOT NULL AND branch_id = public.current_user_branch_id()
);
CREATE POLICY profiles_admin_delete ON public.users_profiles FOR DELETE USING (
    public.is_admin() AND role IN ('COLABORADOR', 'RECEPCIONISTA')
    AND branch_id IS NOT NULL AND branch_id = public.current_user_branch_id()
);

-- 3. Horário do checklist por filial -----------------------------------------
ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS expense_checklist_time TIME NOT NULL DEFAULT '19:00';

-- 4. Despesas fixas (cadastro) e pagamentos mensais --------------------------
CREATE TABLE IF NOT EXISTS public.fixed_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Contas fixas',
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  due_day INT NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fixed_expenses_branch ON public.fixed_expenses(branch_id);

CREATE TABLE IF NOT EXISTS public.fixed_expense_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fixed_expense_id UUID NOT NULL REFERENCES public.fixed_expenses(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  ref_month DATE NOT NULL,              -- sempre o dia 1 do mês de referência
  paid_amount NUMERIC(12,2) NOT NULL CHECK (paid_amount > 0),
  paid_on DATE NOT NULL DEFAULT CURRENT_DATE,
  cash_movement_id UUID REFERENCES public.cash_movements(id) ON DELETE SET NULL,
  paid_by UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fixed_expense_id, ref_month)
);
CREATE INDEX IF NOT EXISTS idx_fixed_payments_branch_month ON public.fixed_expense_payments(branch_id, ref_month);

-- 5. Checklist diário de despesas --------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_expense_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  check_date DATE NOT NULL,
  had_expense BOOLEAN NOT NULL,
  expenses_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  note TEXT,
  answered_by UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, check_date)
);

-- 6. RLS --------------------------------------------------------------------
ALTER TABLE public.fixed_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fixed_expense_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_expense_checks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fixed_expenses_read ON public.fixed_expenses;
DROP POLICY IF EXISTS fixed_expenses_manage ON public.fixed_expenses;
CREATE POLICY fixed_expenses_read ON public.fixed_expenses FOR SELECT USING (public.can_operate_branch(branch_id));
-- Cadastro/edição das contas fixas: só dono ou gerente da filial.
CREATE POLICY fixed_expenses_manage ON public.fixed_expenses FOR ALL
USING (public.is_master() OR (public.is_admin() AND branch_id = public.current_user_branch_id()))
WITH CHECK (public.is_master() OR (public.is_admin() AND branch_id = public.current_user_branch_id()));

DROP POLICY IF EXISTS fixed_payments_read ON public.fixed_expense_payments;
DROP POLICY IF EXISTS fixed_payments_insert ON public.fixed_expense_payments;
DROP POLICY IF EXISTS fixed_payments_delete ON public.fixed_expense_payments;
CREATE POLICY fixed_payments_read ON public.fixed_expense_payments FOR SELECT USING (public.can_operate_branch(branch_id));
CREATE POLICY fixed_payments_insert ON public.fixed_expense_payments FOR INSERT
WITH CHECK (public.can_operate_branch(branch_id) AND paid_by = auth.uid());
CREATE POLICY fixed_payments_delete ON public.fixed_expense_payments FOR DELETE
USING (public.is_master() OR (public.is_admin() AND branch_id = public.current_user_branch_id()));

DROP POLICY IF EXISTS daily_checks_read ON public.daily_expense_checks;
DROP POLICY IF EXISTS daily_checks_insert ON public.daily_expense_checks;
CREATE POLICY daily_checks_read ON public.daily_expense_checks FOR SELECT USING (public.can_operate_branch(branch_id));
CREATE POLICY daily_checks_insert ON public.daily_expense_checks FOR INSERT
WITH CHECK (public.can_operate_branch(branch_id) AND answered_by = auth.uid());

-- Caixa: recepcionista também enxerga os lançamentos da própria filial.
DROP POLICY IF EXISTS cash_staff_read ON public.cash_movements;
CREATE POLICY cash_staff_read ON public.cash_movements FOR SELECT USING (
    public.is_master()
    OR public.can_operate_branch(branch_id)
    OR (public.is_active_staff() AND created_by = auth.uid())
);

-- Recepcionista vê a agenda inteira da filial (como "ver todas as agendas").
UPDATE public.users_profiles SET can_view_all_schedules = TRUE
WHERE role = 'RECEPCIONISTA' AND can_view_all_schedules = FALSE;

-- Atualiza o cache da API (PostgREST) para enxergar as tabelas novas.
NOTIFY pgrst, 'reload schema';

-- Conferência
SELECT 'ok' AS status,
       (SELECT count(*) FROM public.fixed_expenses) AS despesas_fixas,
       (SELECT count(*) FROM public.daily_expense_checks) AS checklists;
