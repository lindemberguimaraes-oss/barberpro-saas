#!/usr/bin/env bash
# Publica a URL atual do túnel Cloudflare (trycloudflare) no Supabase Storage para que o
# front estático (Firebase Hosting) descubra onde está a API sem portas abertas na VPS.
#
# Arquivo público gerado: <SUPABASE_URL>/storage/v1/object/public/barbershop-media/runtime/api.json
#   {"api_base_url":"https://xxxx.trycloudflare.com","updated_at":"..."}
#
# Executado a cada minuto pelo timer systemd `barberpro-tunnel-url.timer`
# (veja scripts/systemd/). Só faz upload quando a URL muda (ou com --force).
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/home/ubuntu/barbershop-saas}"
TUNNEL_CONTAINER="${TUNNEL_CONTAINER:-barbershop-tunnel}"
STATE_FILE="${STATE_FILE:-$PROJECT_DIR/.tunnel-url}"
BUCKET="barbershop-media"
OBJECT="runtime/api.json"

# A chave de serviço fica num arquivo próprio (chmod 600), separado do .env do app,
# para não alterar o comportamento do container. Fallback: .env do projeto.
PUBLISHER_ENV="${PUBLISHER_ENV:-$PROJECT_DIR/.tunnel-publisher.env}"

env_value() {
  local file
  for file in "$PUBLISHER_ENV" "$PROJECT_DIR/.env"; do
    [[ -f "$file" ]] || continue
    local value
    value="$(grep -E "^$1=" "$file" | tail -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' || true)"
    if [[ -n "$value" ]]; then
      echo "$value"
      return
    fi
  done
}

SUPABASE_URL="$(env_value NEXT_PUBLIC_SUPABASE_URL)"
SERVICE_KEY="$(env_value SUPABASE_SERVICE_ROLE_KEY)"
if [[ -z "$SUPABASE_URL" || -z "$SERVICE_KEY" ]]; then
  echo "NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes ($PUBLISHER_ENV ou $PROJECT_DIR/.env)" >&2
  exit 1
fi

CURRENT_URL="$(docker logs "$TUNNEL_CONTAINER" 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1 || true)"
if [[ -z "$CURRENT_URL" ]]; then
  echo "URL do túnel ainda não encontrada nos logs de $TUNNEL_CONTAINER" >&2
  exit 0
fi

LAST_URL="$(cat "$STATE_FILE" 2>/dev/null || true)"
if [[ "$CURRENT_URL" == "$LAST_URL" && "${1:-}" != "--force" ]]; then
  exit 0
fi

PAYLOAD="$(jq -cn --arg url "$CURRENT_URL" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  '{api_base_url: $url, updated_at: $at}')"

# Chave legada (JWT "eyJ...") vai também no Authorization; a chave nova "sb_secret_..."
# não é JWT e deve ir só no header apikey.
AUTH_HEADER=()
if [[ "$SERVICE_KEY" == eyJ* ]]; then
  AUTH_HEADER=(-H "Authorization: Bearer $SERVICE_KEY")
fi

HTTP_CODE="$(curl -sS -o /tmp/barberpro-upload.log -w '%{http_code}' \
  -X POST "$SUPABASE_URL/storage/v1/object/$BUCKET/$OBJECT" \
  "${AUTH_HEADER[@]}" \
  -H "apikey: $SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -H "Cache-Control: max-age=0, no-cache" \
  -H "x-upsert: true" \
  --data "$PAYLOAD")"

if [[ "$HTTP_CODE" != "200" ]]; then
  echo "Falha ao publicar URL ($HTTP_CODE): $(cat /tmp/barberpro-upload.log)" >&2
  exit 1
fi

echo "$CURRENT_URL" > "$STATE_FILE"
echo "URL da API publicada: $CURRENT_URL"
