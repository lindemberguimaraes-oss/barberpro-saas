# Deploy: Front no Firebase Hosting + API na VPS

O mesmo código gera dois pacotes:

| Onde | O que roda | Como gerar |
|---|---|---|
| **Firebase Hosting** | Site público (`/`, `/u/<slug>`), login e telas do CRM, como HTML/JS estático | `npm run build:static` → pasta `out/` |
| **VPS (Docker)** | Next.js com as rotas `/api/*` (agendamento, CRM, caixa, e-mails, IA de no-show), com acesso à `SUPABASE_SERVICE_ROLE_KEY` | `docker compose up -d --build` |
| **Supabase** | Banco, login (Auth), RLS e Storage | sem mudança |

```
Navegador ──HTML/JS──▶ Firebase Hosting (barberpro.web.app)
    │
    ├──login──▶ Supabase Auth (recebe o access_token)
    │
    └──fetch /api/* + "Authorization: Bearer <token>"──▶ VPS (Next.js API) ──▶ Supabase (RLS)
```

## Como funciona

- `src/lib/api-client.ts` (`apiFetch`) faz as chamadas a `NEXT_PUBLIC_API_BASE_URL` e envia o token do Supabase.
- `src/lib/supabase/server.ts` aceita `Authorization: Bearer` e continua aceitando cookie. Por isso a VPS também serve o site completo sozinha.
- `src/middleware.ts` responde ao CORS só para as origens listadas em `ALLOWED_ORIGINS`.
- As páginas do CRM buscam seus dados em `/api/pages/*` e o portal busca em `/api/public/portal`.
- `/u/<slug>`: o Firebase reescreve todas as unidades para um único HTML (`firebase.json`), e o slug é lido da URL no navegador. Filiais novas funcionam sem rebuild.
- `scripts/build-static.mjs` deixa as rotas de API e o middleware de fora do build estático e os devolve ao lugar ao terminar.

## Passo a passo

### 1. Endereço da API (modo atual: automático, sem portas abertas)
As portas 80 e 443 da Oracle estão fechadas, então a API é exposta pelo túnel gratuito `*.trycloudflare.com`. Esse endereço muda quando o túnel reinicia, e por isso:
- `scripts/publish-tunnel-url.sh` roda a cada minuto na VPS (timer systemd `barberpro-tunnel-url.timer`, arquivos em `scripts/systemd/`). Ele lê a URL nos logs do container `barbershop-tunnel` e, quando ela muda, grava `runtime/api.json` no bucket público `barbershop-media` do Supabase.
- O front lê esse arquivo em tempo de execução (`src/lib/api-client.ts`), então não precisa de rebuild quando o túnel muda.
- A chave usada no upload fica em `/home/ubuntu/barbershop-saas/.tunnel-publisher.env` (`chmod 600`), separada do `.env` do app.
- Para conferir: `systemctl list-timers barberpro-tunnel-url.timer` e `journalctl -u barberpro-tunnel-url.service -n 20`.

Se um dia houver URL fixa (portas 80/443 liberadas para o Caddy ou um domínio próprio na Cloudflare), basta definir `NEXT_PUBLIC_API_BASE_URL` no build e o modo automático deixa de ser usado.

### 2. VPS
No `.env` da VPS, acrescente:
```
ALLOWED_ORIGINS=https://<projeto>.web.app,https://<projeto>.firebaseapp.com
```
Copie o projeto atualizado para `/home/ubuntu/barbershop-saas` e rode:
```bash
docker compose up -d --build
```
Teste: `curl https://<url-da-api>/api/public/portal` deve responder 200 com JSON.

### 3. Firebase (no PC)
Projeto Firebase: **`barberpro-saas-2026`** → https://barberpro-saas-2026.web.app

> ⚠️ O Firebase CLI deste PC tem `C:\Users\teste` associado ao projeto `gen-lang-client-0185796016`, e essa associação vale mais que o `.firebaserc`. Por isso o `npm run deploy:firebase` sempre passa `--project barberpro-saas-2026` explicitamente.
Crie `.env.production.local` com:
```
NEXT_PUBLIC_SUPABASE_URL=...        (o mesmo do .env.local)
NEXT_PUBLIC_SUPABASE_ANON_KEY=...   (o mesmo do .env.local)
NEXT_PUBLIC_API_BASE_URL=https://<url-da-api>
```
Depois publique:
```bash
npm run deploy:firebase
```

### 4. Testes rápidos após o deploy
- `https://<projeto>.web.app/` e `/u/matriz` carregam serviços e horários.
- `/crm/dashboard` sem login → vai para `/login`.
- Login → o dashboard carrega. No DevTools, as chamadas vão para a URL da VPS com `Authorization: Bearer`.

## Teste local dos dois modos
```bash
npm run build && set ALLOWED_ORIGINS=http://localhost:5000&& npm start    # API em :3000
set NEXT_PUBLIC_API_BASE_URL=http://localhost:3000&& npm run build:static
firebase emulators:start --only hosting --project demo-barberpro         # front em :5000
```
