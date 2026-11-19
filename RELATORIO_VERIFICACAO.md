# Relatório de Verificação — BarberPro SaaS (18/11/2026)

## 0. Correções aplicadas (após a verificação)

| Item | Correção | Arquivo(s) |
|---|---|---|
| 2.1 Escalada de privilégio RLS | Nova migração: escrita em `users_profiles` só para MASTER; Gerente só cria/edita/remove `COLABORADOR` da própria filial (não muda cargo nem filial). `services` e `barbershop_settings` com escrita limitada à filial do Gerente; registros globais só MASTER. Leitura de perfis limitada à própria filial. | `supabase/schema_security_fixes.sql` |
| 2.2 Clientes | Mantido compartilhado na rede e **documentado como decisão de projeto** no README. | `README.md` |
| 2.4 Protocolo | Gerador criptográfico (`AG-XXXX-XXX`, alfabeto sem 0/O/1/I/L), nova tentativa automática se colidir, e colisão não é mais exibida como "Horário indisponível". | `src/lib/protocol.ts`, `src/lib/appointments-service.ts` |
| 2.5 Filtro `.or()` | Termo de busca higienizado antes de montar o filtro. | `src/lib/search.ts`, rotas de clientes e audit-logs |
| Infra | `.gitignore` criado (ignora `.env`, `.env*.local`); `.dockerignore` agora exclui `.env`. | `.gitignore`, `.dockerignore` |
| Docs | README atualizado (MASTER, ordem dos scripts SQL, decisões de projeto, score de No-Show descrito honestamente). | `README.md` |
| Testes | +2 testes (protocolo e higienização da busca): **10/10 passando**; `tsc` e `build` OK. | `tests/security.test.ts` |

**Pendente (ação manual):** executar `supabase/schema_security_fixes.sql` no SQL Editor do Supabase e fazer novo deploy na VPS (`docker compose up -d --build`). Itens 2.3 e 2.6 (RPC × service role, rate limiting) não foram alterados.

## 1. O que foi executado

| Verificação | Resultado |
|---|---|
| `npx tsc --noEmit` (tipagem) | ✅ sem erros |
| `npm test` (8 testes: 6 regras de negócio + 2 segurança) | ✅ 8/8 passando |
| `npm run build` (produção Next.js 15) | ✅ compilou, todas as rotas geradas |
| `/` em produção (trycloudflare) | ✅ 200 |
| `/u/matriz` | ✅ 200 |
| `/u/nao-existe` | ✅ 404 (correto) |
| `/login` | ✅ 200 |
| `/crm/dashboard` sem login | ✅ 307 → `/login?redirect=...` (middleware protegendo) |
| `/api/public/availability` | ✅ 200 |
| `http://barberpro.160.34.221.72.sslip.io` (Caddy) | ❌ timeout — portas 80/443 provavelmente fechadas no firewall da VPS |

Conclusão geral: o projeto compila, os testes passam e o site está no ar. A arquitetura (Next.js + Supabase + RLS + RPCs + trigger anti double-booking com `pg_advisory_xact_lock`) está bem feita para um trabalho acadêmico. Os pontos abaixo são o que um avaliador atento pode questionar.

## 2. Problemas encontrados (do mais grave ao menos grave)

### 🔴 2.1 Escalada de privilégio via RLS (Gerente pode virar MASTER)
`supabase/schema.sql:346` — policy `profiles_admin_write` usa `is_admin()`, que (após a redefinição em `schema.sql:605`) é verdadeiro para **MASTER e ADMIN**. A API (`/api/admin/collaborators`) bloqueia corretamente, mas a chave anon do Supabase é pública (vai no bundle do navegador). Um Gerente logado pode chamar o Supabase REST direto com o próprio token e executar:
`update users_profiles set role = 'MASTER' where id = <seu id>` — e passar a ver todas as filiais.

O mesmo vale, em menor grau, para `services_admin_write`, `products_admin_write` e `settings_admin_all` (`schema.sql:343, 349, 352`): sem filtro de `branch_id`, um Gerente da Filial A consegue editar preços/serviços/produtos da Filial B direto pelo banco.

**Correção sugerida:** escrita em `users_profiles` só para `is_master()` (ou `WITH CHECK` impedindo mudar `role`/`branch_id`), e nas tabelas de catálogo exigir `is_master() OR branch_id = filial do usuário`.

### 🟠 2.2 Clientes não são isolados por filial
`schema.sql:354-357` — qualquer funcionário ativo de qualquer filial lê e edita todos os clientes. A documentação afirma "bloqueio de leitura/escrita em filiais alheias", o que só é verdade para agendamentos, vendas e caixa (`schema_fixes.sql`). Se a base de clientes for compartilhada de propósito, vale dizer isso explicitamente na apresentação. `users_profiles` também é legível por todo o staff (inclui `commission_pct` dos colegas).

### 🟡 2.3 Reserva pública não usa a RPC `create_public_booking_v2` quando há service role key
`src/lib/appointments-service.ts:103` — a RPC só é usada se `SUPABASE_SERVICE_ROLE_KEY` **não** estiver definida. Com a chave configurada (caso do `.env.local` e provavelmente da VPS), o fluxo faz insert direto. Continua seguro contra double-booking (o trigger `prevent_appointment_overlap` com lock atua em qualquer insert) e o expediente é validado em TypeScript, mas a afirmação "RPC valida no banco dia/horário/pausa" não descreve o caminho que roda em produção.

### 🟡 2.4 Colisão de protocolo vira mensagem errada
`appointments-service.ts:114` e `:232` — o protocolo é `AG-<4 dígitos aleatórios>-<3 últimos dígitos de ms>`. Se colidir, o `UNIQUE` dispara erro `23505`, que o código trata como "Horário indisponível". Raro, mas confuso. Sugestão: gerar com `crypto.randomUUID()` ou tentar novamente em caso de colisão.

### 🟢 2.5 Filtros `.or()` com texto do usuário sem escapar
`src/app/api/crm/customers/route.ts:25` e `src/app/api/admin/audit-logs/route.ts:28` interpolam `q` direto no filtro PostgREST. Vírgulas/parênteses no termo de busca quebram ou alteram o filtro (o impacto é limitado pelo RLS). Sugestão: remover `,()` do termo antes de montar o filtro.

### 🟢 2.6 Sem rate limiting nas rotas públicas
`/api/public/appointments` e `/api/public/appointments/cancel` aceitam requisições ilimitadas (spam de reservas, tentativa de adivinhar protocolo + e-mail).

## 3. Infraestrutura e entrega

- **Não existe `.gitignore`** e o `.env.local` contém a `SUPABASE_SERVICE_ROLE_KEY`. **Ao entregar o trabalho (zip/GitHub), remova o `.env.local`** — essa chave ignora todo o RLS.
- `.dockerignore` exclui `.env*.local`, mas não `.env` (que o `docker-compose` usa na VPS); adicione `.env`.
- O endereço `*.trycloudflare.com` é um **túnel rápido temporário**: muda toda vez que o container `barbershop-tunnel` reinicia. Não confie nele no dia da apresentação sem conferir antes (ou use um túnel nomeado/domínio próprio).
- O domínio `sslip.io` do Caddyfile não responde (portas 80/443 fechadas na VPS, provavelmente na security list da Oracle Cloud).
- Não há configuração do ESLint, então `npm run lint` pede configuração interativa em vez de rodar.
- `README.md` está desatualizado: cita `register_product_sale` (agora é `_v2`), só os papéis ADMIN/COLABORADOR (falta MASTER) e não manda rodar `schema_fixes.sql`.

## 4. Observações para a apresentação acadêmica

- A "IA de No-Show" (`src/lib/ai-noshow.ts`) é uma **fórmula logística com pesos definidos à mão**, não um modelo treinado com dados. Apresente como "score preditivo baseado em regras / modelo logístico calibrado manualmente" para evitar questionamentos da banca.
- Os 8 testes cobrem funções puras (horários, finanças, slug, no-show, `branch-access`). Não testam as policies RLS nem as rotas da API — os itens 2.1 e 2.2 passaram justamente por isso.
