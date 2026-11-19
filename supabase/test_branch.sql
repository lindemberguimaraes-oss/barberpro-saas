-- ============================================================================
-- FILIAL DE TESTE
-- ============================================================================
-- Uma filial marcada como teste funciona normalmente pelo endereço /u/<slug>
-- (agenda, CRM, caixa), mas não aparece na página do cliente (/c/<cliente>).
-- Reaproveita a antiga filial de demonstração "BarberPro Studio".
-- Idempotente.
-- ============================================================================

ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.branches
SET name = 'BarberPro Studio — TESTE',
    slug = 'teste',
    active = TRUE,
    is_matrix = FALSE,
    is_test = TRUE
WHERE id = '9b049264-f59a-4a59-8f76-667f1d2cea34';

NOTIFY pgrst, 'reload schema';

SELECT name, slug, active, is_test FROM public.branches WHERE is_test;
