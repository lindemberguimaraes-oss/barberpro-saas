-- ============================================================================
-- BARBERSHOP SAAS — LEITURA PÚBLICA SEM DEPENDER DE FUNÇÕES DE EQUIPE
-- ============================================================================
-- O site de agendamento (visitante sem login = papel "anon") lê serviços,
-- produtos e configurações. As regras antigas misturavam "ativo OU equipe" numa
-- política só, chamando is_active_staff()/is_admin() também para o visitante.
-- Quando o EXECUTE dessas funções é retirado do anon (recomendação do Supabase),
-- a consulta inteira falha e o catálogo some do site.
-- Aqui o visitante tem regras próprias, sem função; a equipe continua igual.
-- Idempotente.
-- ============================================================================

-- Serviços
DROP POLICY IF EXISTS services_public_read_active ON public.services;
DROP POLICY IF EXISTS services_anon_read ON public.services;
DROP POLICY IF EXISTS services_staff_read ON public.services;
CREATE POLICY services_anon_read ON public.services FOR SELECT TO anon USING (active = true);
CREATE POLICY services_staff_read ON public.services FOR SELECT TO authenticated
  USING (active = true OR public.is_active_staff());
ALTER POLICY services_admin_write ON public.services TO authenticated;

-- Produtos
DROP POLICY IF EXISTS products_public_read_active ON public.products;
DROP POLICY IF EXISTS products_anon_read ON public.products;
DROP POLICY IF EXISTS products_staff_read ON public.products;
CREATE POLICY products_anon_read ON public.products FOR SELECT TO anon USING (active = true);
CREATE POLICY products_staff_read ON public.products FOR SELECT TO authenticated
  USING (active = true OR public.is_active_staff());
ALTER POLICY products_admin_write ON public.products TO authenticated;

-- Configurações do site: leitura continua pública; escrita só para equipe logada.
ALTER POLICY settings_admin_all ON public.barbershop_settings TO authenticated;

NOTIFY pgrst, 'reload schema';

SELECT 'ok' AS status,
       (SELECT count(*) FROM public.services WHERE active) AS servicos_ativos;
