#!/usr/bin/env bash
# Deploys the production stack. Run it ON THE VPS, from the repository root.
#
# Response schemas tolerate unknown fields since 1.7, so a server ahead of the installed
# app no longer breaks it. Older builds than that do break — check artifacts/ before
# assuming a phone is up to date.
set -euo pipefail

ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE=(docker compose --env-file "${ENV_FILE}" -f docker-compose.production.yml)

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Não encontrei ${ENV_FILE}. Ele fica fora do Git; crie-o antes." >&2
  exit 1
fi

# JWT_SECRET is new in this release and the API refuses to start without it, so a missing
# one is caught here rather than as a container that will not come up.
if ! grep -qE '^JWT_SECRET=.+' "${ENV_FILE}"; then
  echo "Falta JWT_SECRET em ${ENV_FILE}. Gere um e acrescente:" >&2
  echo "  echo \"JWT_SECRET=\$(openssl rand -base64 48)\" >> ${ENV_FILE}" >&2
  exit 1
fi
secret_length=$(grep -E '^JWT_SECRET=' "${ENV_FILE}" | head -1 | cut -d= -f2- | tr -d '\n' | wc -c)
if (( secret_length < 32 )); then
  echo "JWT_SECRET tem ${secret_length} caracteres; a API exige ao menos 32." >&2
  exit 1
fi

echo "==> Validando a composição"
"${COMPOSE[@]}" config --quiet

echo "==> Construindo as imagens"
"${COMPOSE[@]}" build

# The migrate service is a one-shot the API waits on, so 002 (fuel) and 003 (accounts)
# are applied before anything serves a request.
echo "==> Subindo banco, migrations, API, web e proxy"
"${COMPOSE[@]}" up -d

echo "==> Estado dos serviços"
"${COMPOSE[@]}" ps

domain=$(grep -E '^APP_DOMAIN=' "${ENV_FILE}" | head -1 | cut -d= -f2-)
if [[ -n "${domain}" ]]; then
  echo "==> Conferindo a saúde pública de ${domain}"
  curl --fail --silent --show-error --max-time 20 "https://${domain}/health/ready" && echo
  # A 401 here is the whole point of this release: the endpoint now demands a session.
  status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://${domain}/api/v1/trips")
  echo "GET /api/v1/trips sem token respondeu ${status} (401 é o esperado depois desta versão)"
fi

echo
echo "Próximo passo: instale o APK mais recente de artifacts/ e abra o app."
