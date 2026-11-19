-- ============================================================================
-- BARBERSHOP SAAS — DESPESAS FIXAS, CHECKLIST DIÁRIO E PERFIL RECEPCIONISTA
-- ============================================================================
-- PASSO 1 de 2. Rode ESTE arquivo sozinho no SQL Editor (botão Run).
-- Depois abra uma consulta NOVA e rode expenses_checklist_2_tabelas.sql.
-- (O Postgres não deixa usar um valor novo de ENUM na mesma execução em que ele é criado.)
-- ============================================================================

ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'RECEPCIONISTA';

SELECT 'Passo 1 OK — agora rode expenses_checklist_2_tabelas.sql' AS status;
