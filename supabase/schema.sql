-- ============================================================================
-- BARBERSHOP SAAS WHITE-LABEL: SCHEMA COMPLETO, TRIGGERS, RPCS, RLS & STORAGE
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('ADMIN', 'COLABORADOR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE appointment_origin AS ENUM ('ONLINE', 'MANUAL_CRM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE appointment_status AS ENUM (
    'PENDENTE', 'CONFIRMADO', 'EM_ATENDIMENTO', 'CONCLUIDO', 'NO_SHOW', 'CANCELADO'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE risk_level AS ENUM ('BAIXO', 'MEDIO', 'ALTO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_method_type AS ENUM ('PIX', 'CARTAO', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'DINHEIRO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_status AS ENUM ('SENT', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.barbershop_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'BarberPro Studio',
  slogan TEXT NOT NULL DEFAULT 'Estilo, precisão e atendimento personalizado.',
  address TEXT NOT NULL DEFAULT 'Av. Principal, 1000 - Centro',
  phone TEXT NOT NULL DEFAULT '(85) 3333-0000',
  whatsapp TEXT NOT NULL DEFAULT '5585999999999',
  instagram TEXT NOT NULL DEFAULT '@barberpro',
  opening_hours TEXT NOT NULL DEFAULT 'Seg a Sáb: 09h às 21h',
  cnpj TEXT DEFAULT '',
  highlight_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  highlight_title TEXT NOT NULL DEFAULT 'EXPERIÊNCIA COMPLETA DE BARBEARIA',
  highlight_description TEXT NOT NULL DEFAULT 'Agende online em segundos, escolha seu barbeiro favorito e receba confirmação e recibo por e-mail.',
  highlight_cta_text TEXT NOT NULL DEFAULT 'Agendar Horário',
  theme_preset TEXT NOT NULL DEFAULT 'executive_sharp'
    CHECK (theme_preset IN ('classic_gold', 'urban_dark', 'minimal_light', 'executive_sharp', 'custom')),
  primary_color TEXT NOT NULL DEFAULT '#d4af37',
  secondary_color TEXT NOT NULL DEFAULT '#13151c',
  logo_url TEXT,
  hero_banner_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.users_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role user_role NOT NULL DEFAULT 'COLABORADOR',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_all_schedules BOOLEAN NOT NULL DEFAULT FALSE,
  commission_pct NUMERIC(5,2) NOT NULL DEFAULT 50.00 CHECK (commission_pct >= 0 AND commission_pct <= 100),
  avatar_url TEXT,
  specialty TEXT DEFAULT 'Corte & Barba',
  chair_number INT DEFAULT 1,
  last_login_at TIMESTAMPTZ,
  last_device TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  duration_minutes INT NOT NULL CHECK (duration_minutes > 0),
  image_url TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  description TEXT,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  stock_qty INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  min_stock_alert INT NOT NULL DEFAULT 3 CHECK (min_stock_alert >= 0),
  image_url TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  notes_preferences TEXT,
  total_cuts INT NOT NULL DEFAULT 0 CHECK (total_cuts >= 0),
  total_no_shows INT NOT NULL DEFAULT 0 CHECK (total_no_shows >= 0),
  total_spent NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (total_spent >= 0),
  last_visit_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_unique
  ON public.customers (LOWER(email)) WHERE email IS NOT NULL AND email <> '';

CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);

CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  protocol_code TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  collaborator_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE RESTRICT,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  appointment_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  price_snapshot NUMERIC(10,2) NOT NULL CHECK (price_snapshot >= 0),
  origin appointment_origin NOT NULL DEFAULT 'ONLINE',
  status appointment_status NOT NULL DEFAULT 'PENDENTE',
  ai_noshow_score NUMERIC(4,3) NOT NULL DEFAULT 0.150 CHECK (ai_noshow_score >= 0 AND ai_noshow_score <= 1),
  ai_risk_level risk_level NOT NULL DEFAULT 'BAIXO',
  email_confirmation_sent BOOLEAN NOT NULL DEFAULT FALSE,
  payment_method payment_method_type,
  receipt_email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_appointment_time_order CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_appointments_collab_date
  ON public.appointments (collaborator_id, appointment_date);

CREATE TABLE IF NOT EXISTS public.product_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  sold_by UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE RESTRICT,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  total_price NUMERIC(12,2) NOT NULL CHECK (total_price >= 0),
  payment_method payment_method_type NOT NULL DEFAULT 'PIX',
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  provider_message_id TEXT,
  status notification_status NOT NULL,
  error_message TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.barbershop_email_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_name TEXT NOT NULL DEFAULT 'Agendamentos',
  smtp_host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
  smtp_port INT NOT NULL DEFAULT 465,
  smtp_user TEXT NOT NULL DEFAULT '',
  smtp_pass TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE VIEW public.public_barbers AS
SELECT id, full_name, avatar_url, specialty, chair_number
FROM public.users_profiles
WHERE active = TRUE;

GRANT SELECT ON public.public_barbers TO anon, authenticated;

-- FUNÇÕES AUXILIARES RBAC
CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users_profiles WHERE id = auth.uid() AND active = TRUE);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users_profiles WHERE id = auth.uid() AND active = TRUE AND role = 'ADMIN');
$$;

CREATE OR REPLACE FUNCTION public.can_view_all_schedules()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users_profiles
    WHERE id = auth.uid() AND active = TRUE AND (role = 'ADMIN' OR can_view_all_schedules = TRUE)
  );
$$;

-- TRIGGER ANTI DOUBLE-BOOKING
CREATE OR REPLACE FUNCTION public.prevent_appointment_overlap()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_conflict_exists BOOLEAN;
BEGIN
  IF NEW.status = 'CANCELADO' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(NEW.collaborator_id::text || ':' || NEW.appointment_date::text));

  SELECT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.collaborator_id = NEW.collaborator_id
      AND a.appointment_date = NEW.appointment_date
      AND a.status <> 'CANCELADO'
      AND a.id <> NEW.id
      AND (a.start_time < NEW.end_time AND a.end_time > NEW.start_time)
  ) INTO v_conflict_exists;

  IF v_conflict_exists THEN
    RAISE EXCEPTION 'HORARIO_INDISPONIVEL: Já existe um agendamento neste intervalo para o profissional.'
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_appointment_overlap ON public.appointments;
CREATE TRIGGER trg_prevent_appointment_overlap
  BEFORE INSERT OR UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_appointment_overlap();

-- TRIGGER MÉTRICAS DO CLIENTE
CREATE OR REPLACE FUNCTION public.handle_appointment_status_metrics()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_old_net NUMERIC(10,2);
  v_new_net NUMERIC(10,2);
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    v_old_net := GREATEST(0, OLD.price_snapshot - COALESCE(OLD.discount_amount, 0));
    v_new_net := GREATEST(0, NEW.price_snapshot - COALESCE(NEW.discount_amount, 0));

    IF OLD.status = 'CONCLUIDO' THEN
      UPDATE public.customers
      SET total_cuts = GREATEST(0, total_cuts - 1),
          total_spent = GREATEST(0, total_spent - v_old_net)
      WHERE id = NEW.customer_id;
    ELSIF OLD.status = 'NO_SHOW' THEN
      UPDATE public.customers
      SET total_no_shows = GREATEST(0, total_no_shows - 1)
      WHERE id = NEW.customer_id;
    END IF;

    IF NEW.status = 'CONCLUIDO' THEN
      UPDATE public.customers
      SET total_cuts = total_cuts + 1,
          total_spent = total_spent + v_new_net,
          last_visit_at = NOW()
      WHERE id = NEW.customer_id;
    ELSIF NEW.status = 'NO_SHOW' THEN
      UPDATE public.customers
      SET total_no_shows = total_no_shows + 1
      WHERE id = NEW.customer_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_appointment_status_metrics ON public.appointments;
CREATE TRIGGER trg_appointment_status_metrics
  AFTER UPDATE OF status ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.handle_appointment_status_metrics();

-- RPC ATÔMICA DE VENDA (PDV)
CREATE OR REPLACE FUNCTION public.register_product_sale(
  p_product_id UUID,
  p_customer_id UUID,
  p_quantity INT,
  p_payment_method payment_method_type
)
RETURNS public.product_sales LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_product public.products%ROWTYPE;
  v_total NUMERIC(12,2);
  v_sale public.product_sales%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'ACESSO_NEGADO: Usuário não autorizado.';
  END IF;
  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'QUANTIDADE_INVALIDA: Quantidade deve ser > 0.';
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id AND active = TRUE FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUTO_NAO_ENCONTRADO: Produto inexistente ou inativo.';
  END IF;
  IF v_product.stock_qty < p_quantity THEN
    RAISE EXCEPTION 'ESTOQUE_INSUFICIENTE: Estoque atual (%) menor que solicitado (%).', v_product.stock_qty, p_quantity;
  END IF;

  v_total := v_product.price * p_quantity;

  UPDATE public.products SET stock_qty = stock_qty - p_quantity WHERE id = p_product_id;

  INSERT INTO public.product_sales (product_id, customer_id, sold_by, quantity, unit_price, total_price, payment_method)
  VALUES (p_product_id, p_customer_id, v_user_id, p_quantity, v_product.price, v_total, p_payment_method)
  RETURNING * INTO v_sale;

  IF p_customer_id IS NOT NULL THEN
    UPDATE public.customers SET total_spent = total_spent + v_total, last_visit_at = NOW() WHERE id = p_customer_id;
  END IF;

  RETURN v_sale;
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_product_sale(UUID, UUID, INT, payment_method_type) TO authenticated;

-- RLS
ALTER TABLE public.barbershop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barbershop_settings
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE;

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barbershop_email_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "settings_public_read" ON public.barbershop_settings FOR SELECT USING (TRUE);
CREATE POLICY "settings_admin_all" ON public.barbershop_settings FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "profiles_staff_read" ON public.users_profiles FOR SELECT USING (public.is_active_staff());
CREATE POLICY "profiles_admin_write" ON public.users_profiles FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "services_public_read_active" ON public.services FOR SELECT USING (active = TRUE OR public.is_active_staff());
CREATE POLICY "services_admin_write" ON public.services FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "products_public_read_active" ON public.products FOR SELECT USING (active = TRUE OR public.is_active_staff());
CREATE POLICY "products_admin_write" ON public.products FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "customers_staff_read" ON public.customers FOR SELECT USING (public.is_active_staff());
CREATE POLICY "customers_staff_insert" ON public.customers FOR INSERT WITH CHECK (public.is_active_staff());
CREATE POLICY "customers_staff_update" ON public.customers FOR UPDATE USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
CREATE POLICY "customers_admin_delete" ON public.customers FOR DELETE USING (public.is_admin());

CREATE POLICY "appointments_staff_read" ON public.appointments FOR SELECT USING (
  public.can_view_all_schedules() OR (public.is_active_staff() AND collaborator_id = auth.uid())
);
CREATE POLICY "appointments_staff_insert" ON public.appointments FOR INSERT WITH CHECK (public.is_active_staff());
CREATE POLICY "appointments_staff_update" ON public.appointments FOR UPDATE USING (
  public.is_admin() OR (public.is_active_staff() AND (collaborator_id = auth.uid() OR public.can_view_all_schedules()))
);
CREATE POLICY "appointments_admin_delete" ON public.appointments FOR DELETE USING (public.is_admin());

CREATE POLICY "sales_staff_read" ON public.product_sales FOR SELECT USING (public.is_admin() OR sold_by = auth.uid());
CREATE POLICY "sales_staff_insert" ON public.product_sales FOR INSERT WITH CHECK (public.is_active_staff() AND sold_by = auth.uid());
CREATE POLICY "sales_admin_modify" ON public.product_sales FOR UPDATE USING (public.is_admin());
CREATE POLICY "sales_admin_delete" ON public.product_sales FOR DELETE USING (public.is_admin());

CREATE POLICY "logs_staff_read" ON public.notification_logs FOR SELECT USING (public.is_active_staff());
CREATE POLICY "logs_staff_insert" ON public.notification_logs FOR INSERT WITH CHECK (public.is_active_staff());
CREATE POLICY "email_config_admin_all" ON public.barbershop_email_config FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- STORAGE
INSERT INTO storage.buckets (id, name, public)
VALUES ('barbershop-media', 'barbershop-media', TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "media_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'barbershop-media');
CREATE POLICY "media_staff_insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'barbershop-media' AND public.is_active_staff());
CREATE POLICY "media_staff_update" ON storage.objects FOR UPDATE USING (bucket_id = 'barbershop-media' AND public.is_active_staff());
CREATE POLICY "media_admin_delete" ON storage.objects FOR DELETE USING (bucket_id = 'barbershop-media' AND public.is_admin());

-- AUDIT LOGS & SESSION TRACKING
ALTER TABLE public.users_profiles
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_device TEXT;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  details JSONB DEFAULT '{}'::jsonb,
  device_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit_admin_read" ON public.audit_logs FOR SELECT USING (public.is_admin());
CREATE POLICY "audit_staff_insert" ON public.audit_logs FOR INSERT WITH CHECK (public.is_active_staff() AND actor_id = auth.uid());

CREATE OR REPLACE FUNCTION public.record_my_session(p_device TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  UPDATE public.users_profiles
     SET last_login_at = NOW(),
         last_device = p_device
   WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.record_my_session(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_my_session(TEXT) TO authenticated;

-- PUBLIC AVAILABILITY & BOOKING RPCS (NO PII EXPOSED)
CREATE OR REPLACE FUNCTION public.get_busy_slots(
  p_date DATE,
  p_barber_id UUID DEFAULT NULL
)
RETURNS TABLE (
  collaborator_id UUID,
  start_time TIME,
  end_time TIME
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.collaborator_id, a.start_time, a.end_time
  FROM public.appointments a
  WHERE a.appointment_date = p_date
    AND a.status <> 'CANCELADO'
    AND (p_barber_id IS NULL OR a.collaborator_id = p_barber_id);
$$;

GRANT EXECUTE ON FUNCTION public.get_busy_slots(DATE, UUID) TO anon, authenticated;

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
  v_appointment public.appointments;
BEGIN
  IF p_customer_email IS NOT NULL AND length(trim(p_customer_email)) > 0 THEN
    SELECT id INTO v_customer_id
    FROM public.customers
    WHERE lower(email) = lower(trim(p_customer_email))
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL THEN
    SELECT id INTO v_customer_id
    FROM public.customers
    WHERE phone = trim(p_customer_phone)
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers (name, email, phone)
    VALUES (
      trim(p_customer_name),
      NULLIF(trim(p_customer_email), ''),
      trim(p_customer_phone)
    )
    RETURNING id INTO v_customer_id;
  ELSIF p_customer_email IS NOT NULL AND length(trim(p_customer_email)) > 0 THEN
    UPDATE public.customers
    SET email = COALESCE(NULLIF(email, ''), trim(p_customer_email))
    WHERE id = v_customer_id;
  END IF;

  INSERT INTO public.appointments (
    protocol_code, customer_id, collaborator_id, service_id,
    appointment_date, start_time, end_time, price_snapshot,
    origin, status, ai_noshow_score, ai_risk_level, notes, created_by
  )
  VALUES (
    p_protocol_code, v_customer_id, p_collaborator_id, p_service_id,
    p_appointment_date, p_start_time, p_end_time, p_price,
    p_origin, p_status, p_ai_score, p_ai_risk, p_notes, p_created_by
  )
  RETURNING * INTO v_appointment;

  RETURN v_appointment;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_public_booking(
  TEXT, TEXT, TEXT, UUID, UUID, DATE, TIME, TIME, NUMERIC, TEXT, appointment_status, INT, risk_level, TEXT, appointment_origin, UUID
) TO anon, authenticated;

-- MULTI-FILIAL (BRANCHES) & MASTER HIERARCHY
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'MASTER';

CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  address TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  opening_hours TEXT NOT NULL DEFAULT 'Seg a Sáb: 09h às 21h',
  cnpj TEXT DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  is_matrix BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "branches_anon_read" ON public.branches
  FOR SELECT TO anon USING (active = TRUE);
CREATE POLICY "branches_public_read" ON public.branches
  FOR SELECT TO authenticated USING (active = TRUE OR public.is_active_staff());
CREATE POLICY "branches_master_write" ON public.branches
  FOR ALL TO authenticated USING (public.is_master()) WITH CHECK (public.is_master());

ALTER TABLE public.users_profiles
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS work_schedule JSONB DEFAULT NULL;

ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS business_hours JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.barbershop_settings
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE;

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  ADD COLUMN IF NOT EXISTS commission_pct_snapshot NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS commission_amount NUMERIC(10,2);

ALTER TABLE public.product_sales
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.cash_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('ENTRADA', 'DESPESA', 'SANGRIA', 'ESTORNO')),
  category TEXT NOT NULL DEFAULT 'Geral',
  description TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method payment_method_type NOT NULL DEFAULT 'DINHEIRO',
  occurred_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cash_movements_occurred_at ON public.cash_movements(occurred_at DESC);
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cash_staff_read" ON public.cash_movements FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY "cash_staff_insert" ON public.cash_movements FOR INSERT TO authenticated WITH CHECK (public.is_active_staff() AND created_by = auth.uid());
CREATE POLICY "cash_admin_delete" ON public.cash_movements FOR DELETE TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.is_master()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users_profiles WHERE id = auth.uid() AND active = TRUE AND role = 'MASTER');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users_profiles WHERE id = auth.uid() AND active = TRUE AND role IN ('MASTER', 'ADMIN'));
$$;
