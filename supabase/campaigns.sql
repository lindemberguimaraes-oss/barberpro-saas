-- ============================================================================
-- BARBERSHOP SAAS — CAMPANHAS (INSTAGRAM + E-MAIL), CUPOM E ORIGEM DO AGENDAMENTO
-- ============================================================================
-- Rode inteiro no SQL Editor do Supabase. Idempotente: pode rodar de novo.
-- Depende de: is_master(), is_admin(), current_user_branch_id() (já existentes).
-- ============================================================================

-- 1. Campanhas ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE, -- NULL = todas as filiais (só o dono)
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),       -- cupom e identificador do link
  headline TEXT NOT NULL,                                              -- frase da arte / assunto do e-mail
  message TEXT NOT NULL DEFAULT '',                                    -- texto do e-mail / legenda base
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 50),
  starts_on DATE NOT NULL DEFAULT CURRENT_DATE,
  ends_on DATE NOT NULL,
  audience TEXT NOT NULL DEFAULT 'NENHUM'
    CHECK (audience IN ('NENHUM', 'TODOS', 'SEM_RETORNO_30', 'SEM_RETORNO_60', 'FALTOU', 'FIEIS')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  email_sent_at TIMESTAMPTZ,
  email_sent_count INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS idx_campaigns_branch ON public.campaigns(branch_id);

-- Visitas ao link da campanha (para o funil: visitas -> agendamentos).
CREATE TABLE IF NOT EXISTS public.campaign_visits (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'link' CHECK (source IN ('instagram', 'email', 'link')),
  visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campaign_visits_campaign ON public.campaign_visits(campaign_id);

-- 2. Agendamento sabe de qual campanha / canal veio ---------------------------
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS traffic_source TEXT;
CREATE INDEX IF NOT EXISTS idx_appointments_campaign ON public.appointments(campaign_id) WHERE campaign_id IS NOT NULL;

-- 3. Descadastro de e-mails de campanha (LGPD) -------------------------------
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS marketing_opt_out BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS unsubscribe_token UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_unsubscribe_token ON public.customers(unsubscribe_token);

-- 4. RLS ----------------------------------------------------------------------
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS campaigns_read ON public.campaigns;
DROP POLICY IF EXISTS campaigns_manage ON public.campaigns;
CREATE POLICY campaigns_read ON public.campaigns FOR SELECT USING (
  public.is_master()
  OR (public.is_admin() AND (branch_id IS NULL OR branch_id = public.current_user_branch_id()))
);
-- Gerente cria/edita só campanhas da própria filial; campanha geral (sem filial) é do dono.
CREATE POLICY campaigns_manage ON public.campaigns FOR ALL
USING (public.is_master() OR (public.is_admin() AND branch_id = public.current_user_branch_id()))
WITH CHECK (public.is_master() OR (public.is_admin() AND branch_id = public.current_user_branch_id()));

DROP POLICY IF EXISTS campaign_visits_read ON public.campaign_visits;
CREATE POLICY campaign_visits_read ON public.campaign_visits FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id)
);

-- 5. Funções públicas (site de agendamento, sem login) --------------------------
-- Campanha ativa pelo código (mostra o cupom no site) e registra a visita.
CREATE OR REPLACE FUNCTION public.open_campaign(p_code TEXT, p_source TEXT DEFAULT 'link')
RETURNS TABLE (code TEXT, name TEXT, headline TEXT, discount_pct NUMERIC, ends_on DATE, branch_id UUID)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_campaign public.campaigns%ROWTYPE;
  v_today DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  SELECT * INTO v_campaign FROM public.campaigns c
  WHERE c.code = upper(trim(p_code)) AND c.active AND v_today BETWEEN c.starts_on AND c.ends_on;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO public.campaign_visits (campaign_id, source)
  VALUES (v_campaign.id, CASE WHEN p_source IN ('instagram', 'email') THEN p_source ELSE 'link' END);

  RETURN QUERY SELECT v_campaign.code, v_campaign.name, v_campaign.headline,
                      v_campaign.discount_pct, v_campaign.ends_on, v_campaign.branch_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.open_campaign(TEXT, TEXT) TO anon, authenticated;

-- Liga um agendamento recém-criado à campanha e aplica o desconto do cupom.
-- Só vale nos primeiros 15 minutos após criar, uma única vez, com o protocolo correto.
CREATE OR REPLACE FUNCTION public.apply_campaign_to_booking(
  p_appointment_id UUID, p_protocol_code TEXT, p_code TEXT, p_source TEXT DEFAULT 'link'
)
RETURNS NUMERIC
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_app public.appointments%ROWTYPE;
  v_campaign public.campaigns%ROWTYPE;
  v_discount NUMERIC(12,2);
BEGIN
  SELECT * INTO v_app FROM public.appointments
  WHERE id = p_appointment_id AND protocol_code = p_protocol_code
    AND campaign_id IS NULL AND created_at > NOW() - INTERVAL '15 minutes';
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT * INTO v_campaign FROM public.campaigns c
  WHERE c.code = upper(trim(p_code)) AND c.active
    AND v_app.appointment_date BETWEEN c.starts_on AND c.ends_on
    AND (c.branch_id IS NULL OR c.branch_id = v_app.branch_id);
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_discount := round(v_app.price_snapshot * v_campaign.discount_pct / 100, 2);
  UPDATE public.appointments
  SET campaign_id = v_campaign.id,
      traffic_source = CASE WHEN p_source IN ('instagram', 'email') THEN p_source ELSE 'link' END,
      discount_amount = GREATEST(COALESCE(discount_amount, 0), v_discount)
  WHERE id = v_app.id;
  RETURN v_discount;
END;
$$;
GRANT EXECUTE ON FUNCTION public.apply_campaign_to_booking(UUID, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Descadastro pelo link do e-mail.
CREATE OR REPLACE FUNCTION public.unsubscribe_marketing(p_token UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.customers SET marketing_opt_out = TRUE WHERE unsubscribe_token = p_token;
  RETURN FOUND;
END;
$$;
GRANT EXECUTE ON FUNCTION public.unsubscribe_marketing(UUID) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

SELECT 'ok' AS status, (SELECT count(*) FROM public.campaigns) AS campanhas;
