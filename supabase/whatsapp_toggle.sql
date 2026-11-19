-- ============================================================================
-- BARBERSHOP SAAS — CHAVE "MOSTRAR WHATSAPP NO SITE"
-- ============================================================================
-- Desligado por padrão: o site não oferece contato por WhatsApp até a barbearia
-- ligar em Site e catálogo (CMS). O número continua salvo em `whatsapp`.
-- Idempotente.
ALTER TABLE public.barbershop_settings
  ADD COLUMN IF NOT EXISTS whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE;

NOTIFY pgrst, 'reload schema';

SELECT 'ok' AS status, count(*) FILTER (WHERE whatsapp_enabled) AS com_whatsapp_ligado
FROM public.barbershop_settings;
