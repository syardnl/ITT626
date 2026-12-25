#!/usr/bin/env bash
# Build and start (or update) the online copy with compose.prod.yaml.
# Safe to run again: after `git pull`, or after changing .env.
set -euo pipefail
cd "$(dirname "$0")/.."
compose=(docker compose -f compose.prod.yaml)

if [ ! -f .env ]; then
  cp .env.production.example .env
  echo "Created .env from .env.production.example."
  echo "Fill in the CHANGE_ME values (domain, Gmail, Gemini key), then run this again."
  exit 1
fi

current() { grep -m1 "^$1=" .env | cut -d= -f2- | tr -d '"' || true; }
set_value() {
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}

# Secrets nobody needs to type: made once, then kept (changing DB passwords later would lock the app out).
if [ -z "$(current APP_KEY)" ]; then
  set_value APP_KEY "base64:$(openssl rand -base64 32)"
  echo "Generated APP_KEY."
fi
for key in DB_PASSWORD DB_ROOT_PASSWORD; do
  value=$(current "$key")
  if [ -z "$value" ] || [ "$value" = CHANGE_ME ]; then
    set_value "$key" "$(openssl rand -hex 24)"
    echo "Generated $key."
  fi
done

if grep -n "^[^#]*CHANGE_ME" .env; then
  echo
  echo "Replace the CHANGE_ME values above in .env, then run this again."
  exit 1
fi

# --force-recreate: the containers re-read .env and re-cache the config.
"${compose[@]}" up -d --build --force-recreate --remove-orphans

echo "Waiting for the app (the first start takes a few minutes)..."
for _ in $(seq 1 120); do
  if "${compose[@]}" ps app --format '{{.Health}}' | grep -q '^healthy'; then break; fi
  sleep 5
done
"${compose[@]}" ps

echo
echo "Open https://$(current APP_DOMAIN)"
