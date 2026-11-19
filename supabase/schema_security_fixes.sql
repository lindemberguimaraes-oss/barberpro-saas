-- ============================================================================
-- BARBERSHOP SAAS — CORREÇÕES DE SEGURANÇA RLS (executar APÓS schema_fixes.sql)
-- ============================================================================
-- Idempotente: pode ser executado várias vezes no SQL Editor do Supabase.
--
-- Problema corrigido: as policies de escrita em users_profiles, services e
-- barbershop_settings usavam apenas public.is_admin() (verdadeiro para MASTER e
-- ADMIN) sem filtro de filial. Como a anon key é pública, um Gerente (ADMIN)
-- logado podia chamar o Supabase REST diretamente e:
--   * promover a si mesmo para MASTER (UPDATE users_profiles SET role='MASTER');
--   * editar/transferir funcionários de outras filiais;
--   * alterar serviços e configurações de site de outras filiais.
-- ============================================================================

-- 0. Helper: filial do usuário logado (SECURITY DEFINER evita recursão de RLS
--    quando usado dentro das próprias policies de users_profiles).
CREATE OR REPLACE FUNCTION public.current_user_branch_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT branch_id FROM public.users_profiles WHERE id = auth.uid() AND active = TRUE;
$$;

REVOKE ALL ON FUNCTION public.current_user_branch_id() FROM PUBLIC;
-- anon também precisa de EXECUTE porque as policies são avaliadas em qualquer
-- consulta à tabela (para anon a função simplesmente retorna NULL).
GRANT EXECUTE ON FUNCTION public.current_user_branch_id() TO anon, authenticated;

-- 1. users_profiles ----------------------------------------------------------
DROP POLICY IF EXISTS "profiles_staff_read" ON public.users_profiles;
DROP POLICY IF EXISTS "profiles_admin_write" ON public.users_profiles;
DROP POLICY IF EXISTS profiles_master_all ON public.users_profiles;
DROP POLICY IF EXISTS profiles_admin_insert ON public.users_profiles;
DROP POLICY IF EXISTS profiles_admin_update ON public.users_profiles;
DROP POLICY IF EXISTS profiles_admin_delete ON public.users_profiles;

-- Leitura: MASTER vê todos; demais veem o próprio perfil, a equipe da própria
-- filial e perfis globais (sem filial).
CREATE POLICY "profiles_staff_read" ON public.users_profiles FOR SELECT USING (
    public.is_master()
    OR id = auth.uid()
    OR (
        public.is_active_staff()
        AND (branch_id IS NULL OR branch_id = public.current_user_branch_id())
    )
);

-- MASTER: controle total.
CREATE POLICY profiles_master_all ON public.users_profiles FOR ALL
USING (public.is_master())
WITH CHECK (public.is_master());

-- Gerente (ADMIN): só gerencia BARBEIROS (COLABORADOR) da própria filial.
-- O WITH CHECK impede trocar o cargo para ADMIN/MASTER ou mover para outra filial.
CREATE POLICY profiles_admin_insert ON public.users_profiles FOR INSERT WITH CHECK (
    public.is_admin()
    AND role = 'COLABORADOR'
    AND branch_id IS NOT NULL
    AND branch_id = public.current_user_branch_id()
);

CREATE POLICY profiles_admin_update ON public.users_profiles FOR UPDATE
USING (
    public.is_admin()
    AND role = 'COLABORADOR'
    AND branch_id IS NOT NULL
    AND branch_id = public.current_user_branch_id()
)
WITH CHECK (
    public.is_admin()
    AND role = 'COLABORADOR'
    AND branch_id IS NOT NULL
    AND branch_id = public.current_user_branch_id()
);

CREATE POLICY profiles_admin_delete ON public.users_profiles FOR DELETE USING (
    public.is_admin()
    AND role = 'COLABORADOR'
    AND branch_id IS NOT NULL
    AND branch_id = public.current_user_branch_id()
);

-- 2. services ----------------------------------------------------------------
-- Serviços globais (branch_id NULL) só podem ser alterados pelo MASTER.
DROP POLICY IF EXISTS "services_admin_write" ON public.services;
CREATE POLICY "services_admin_write" ON public.services FOR ALL
USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id IS NOT NULL
        AND branch_id = public.current_user_branch_id()
    )
)
WITH CHECK (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id IS NOT NULL
        AND branch_id = public.current_user_branch_id()
    )
);

-- 3. barbershop_settings (site/CMS por filial) -------------------------------
DROP POLICY IF EXISTS "settings_admin_all" ON public.barbershop_settings;
CREATE POLICY "settings_admin_all" ON public.barbershop_settings FOR ALL
USING (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id IS NOT NULL
        AND branch_id = public.current_user_branch_id()
    )
)
WITH CHECK (
    public.is_master()
    OR (
        public.is_admin()
        AND branch_id IS NOT NULL
        AND branch_id = public.current_user_branch_id()
    )
);

-- ============================================================================
-- Observações de projeto (não alteradas aqui, por decisão de negócio):
--   * customers não tem branch_id: a base de clientes é COMPARTILHADA pela rede.
--   * products não tem branch_id: o catálogo é global; a venda (product_sales)
--     é que registra a filial.
--
-- Verificação após executar:
--   SELECT policyname, tablename, cmd FROM pg_policies
--   WHERE tablename IN ('users_profiles', 'services', 'barbershop_settings')
--   ORDER BY tablename, policyname;
-- ============================================================================
