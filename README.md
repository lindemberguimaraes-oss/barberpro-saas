# BarberPro SaaS — Portal Público de Agendamento + CRM Multi-Filial

Sistema para redes de barbearias construído com **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (Auth, PostgreSQL, Storage, RLS)** e e-mail transacional (**SMTP/Nodemailer** ou **Resend**).

## Funcionalidades Principais
* **Portal público (`/` e `/u/[slug]`):** o cliente escolhe serviço, barbeiro, data (D+0 a D+5, fuso America/Sao_Paulo) e horário sem criar senha; recebe protocolo (`AG-XXXX-XXX`) por e-mail e pode cancelar sozinho com protocolo + e-mail.
* **Papéis (RBAC) e multi-filial:**
  * **`MASTER` (dono):** todas as filiais, cria unidades e gerentes, edita serviços/site globais.
  * **`ADMIN` (gerente):** somente a própria filial (agenda, caixa, PDV, equipe de barbeiros, site e serviços da unidade).
  * **`COLABORADOR` (barbeiro):** os próprios atendimentos, vendas no PDV e extrato de comissão.
  * O isolamento é aplicado nas APIs (`src/lib/branch-access.ts`) **e** nas policies RLS do Postgres.
* **Travas atômicas no banco:** trigger anti double-booking com `pg_advisory_xact_lock` e baixa atômica de estoque via RPC `register_product_sale_v2`.
* **Score de risco de No-Show:** modelo logístico com pesos calibrados manualmente (histórico de faltas, antecedência, lembrete) que classifica cada reserva em `BAIXO`, `MEDIO` ou `ALTO`.
* **Caixa & comissões:** receita líquida, descontos, PDV, despesas/sangrias/estornos, snapshot de comissão por atendimento e exportação CSV.

## Decisões de projeto
* A base de **clientes é compartilhada** entre as filiais da rede (tabela `customers` sem `branch_id`).
* O **catálogo de produtos é global**; a filial é registrada em cada venda (`product_sales.branch_id`).

## Passo a Passo para Rodar
1. Crie um projeto no **Supabase** (`supabase.com`).
2. No **SQL Editor** do Supabase, execute **nesta ordem**:
   1. `supabase/schema.sql`
   2. `supabase/schema_fixes.sql`
   3. `supabase/schema_security_fixes.sql`
   4. `supabase/seed.sql`
3. Em **Authentication → Users**, crie o primeiro usuário e vincule o UUID na tabela `users_profiles` com `role = 'MASTER'` e `active = true`.
4. Copie `.env.example` para `.env.local` e preencha as chaves do Supabase e do e-mail (SMTP ou `RESEND_API_KEY`).
   **Nunca versione nem envie o `.env.local`** — a `SUPABASE_SERVICE_ROLE_KEY` ignora todo o RLS.
5. Execute localmente:
   ```bash
   npm install
   npm run dev
   ```
6. Acesse `http://localhost:3000` (Portal Público) e `http://localhost:3000/login` (CRM).

## Validação
```bash
npm run validate   # tsc + build + testes automatizados
```
