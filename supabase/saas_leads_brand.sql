-- ============================================================================
-- BARBERPRO — ENDEREÇO PRÓPRIO DE CADA CLIENTE E INTERESSADOS DA VITRINE
-- ============================================================================
-- Idempotente. Rode inteiro no SQL Editor do Supabase.
-- ============================================================================

-- 1. Endereço do cliente: /c/<brand_slug> (ex.: /c/peaky-blinders) -----------
ALTER TABLE public.barbershop_settings ADD COLUMN IF NOT EXISTS brand_slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_brand_slug
  ON public.barbershop_settings(brand_slug) WHERE brand_slug IS NOT NULL;

UPDATE public.barbershop_settings SET brand_slug = 'peaky-blinders'
WHERE branch_id IS NULL AND brand_slug IS NULL;

-- 2. Interessados (formulário "Quero para minha barbearia") -------------------
CREATE TABLE IF NOT EXISTS public.saas_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  shop_name TEXT NOT NULL CHECK (char_length(shop_name) BETWEEN 2 AND 120),
  city TEXT CHECK (city IS NULL OR char_length(city) <= 120),
  email TEXT NOT NULL CHECK (char_length(email) BETWEEN 5 AND 160),
  phone TEXT CHECK (phone IS NULL OR char_length(phone) <= 30),
  units INT CHECK (units IS NULL OR units BETWEEN 1 AND 500),
  message TEXT CHECK (message IS NULL OR char_length(message) <= 1000),
  status TEXT NOT NULL DEFAULT 'NOVO' CHECK (status IN ('NOVO', 'CONTATADO', 'FECHADO', 'DESCARTADO')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saas_leads_created ON public.saas_leads(created_at DESC);

ALTER TABLE public.saas_leads ENABLE ROW LEVEL SECURITY;
-- Só o dono (MASTER) vê e atualiza; ninguém insere direto (só pela função abaixo).
DROP POLICY IF EXISTS saas_leads_master_read ON public.saas_leads;
DROP POLICY IF EXISTS saas_leads_master_update ON public.saas_leads;
CREATE POLICY saas_leads_master_read ON public.saas_leads FOR SELECT TO authenticated USING (public.is_master());
CREATE POLICY saas_leads_master_update ON public.saas_leads FOR UPDATE TO authenticated
  USING (public.is_master()) WITH CHECK (public.is_master());

-- Envio do formulário pelo site (sem login). Limita a 5 envios por e-mail por dia.
CREATE OR REPLACE FUNCTION public.submit_saas_lead(
  p_name TEXT, p_shop_name TEXT, p_city TEXT, p_email TEXT, p_phone TEXT, p_units INT, p_message TEXT
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID;
  v_email TEXT := lower(trim(p_email));
BEGIN
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'E-mail inválido.';
  END IF;
  IF (SELECT count(*) FROM public.saas_leads WHERE email = v_email AND created_at > NOW() - INTERVAL '1 day') >= 5 THEN
    RAISE EXCEPTION 'Muitos envios hoje. Tente amanhã.';
  END IF;
  INSERT INTO public.saas_leads (name, shop_name, city, email, phone, units, message)
  VALUES (trim(p_name), trim(p_shop_name), NULLIF(trim(p_city), ''), v_email,
          NULLIF(trim(p_phone), ''), p_units, NULLIF(trim(p_message), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.submit_saas_lead(TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

SELECT 'ok' AS status,
       (SELECT brand_slug FROM public.barbershop_settings WHERE branch_id IS NULL LIMIT 1) AS endereco_cliente;
