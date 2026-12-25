#!/usr/bin/env bash
# One-time: connect this computer to your Cloudflare account and send APP_DOMAIN
# through a Cloudflare Tunnel. Needs APP_DOMAIN in .env, and the domain added to
# Cloudflare (its nameservers changed to Cloudflare's). Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=deploy/cloudflared
name=itt626
mkdir -p "$dir"

domain=$(grep -m1 '^APP_DOMAIN=' .env 2>/dev/null | cut -d= -f2- | tr -d '"' || true)
if [ -z "$domain" ] || [[ "$domain" == CHANGE_ME* ]]; then
  echo "Set APP_DOMAIN in .env first (see .env.production.example)."
  exit 1
fi

cf=(docker run --rm -u "$(id -u):$(id -g)" -e HOME=/home/nonroot
    -v "$PWD/$dir:/home/nonroot/.cloudflared" cloudflare/cloudflared:latest)

if [ ! -f "$dir/cert.pem" ]; then
  echo "Open the link below, sign in to Cloudflare and choose $domain."
  "${cf[@]}" tunnel login
fi

if ! ls "$dir"/*.json >/dev/null 2>&1; then
  "${cf[@]}" tunnel create "$name"
fi
id=$(basename "$(ls "$dir"/*.json | head -n 1)" .json)

# Point the domain at the tunnel (replaces an existing A/CNAME record for it).
"${cf[@]}" tunnel route dns --overwrite-dns "$id" "$domain"

cat > "$dir/config.yml" <<EOF
tunnel: $id
credentials-file: /etc/cloudflared/$id.json
ingress:
  - hostname: $domain
    service: http://app:8000
  - service: http_status:404
EOF
chmod 644 "$dir"/*.json "$dir/config.yml"   # readable by the cloudflared container

if grep -q '^COMPOSE_FILE=' .env; then
  sed -i 's|^COMPOSE_FILE=.*|COMPOSE_FILE=compose.prod.yaml:compose.tunnel.yaml|' .env
else
  echo 'COMPOSE_FILE=compose.prod.yaml:compose.tunnel.yaml' >> .env
fi

echo
echo "Tunnel $name is ready for https://$domain. Now run: ./deploy/deploy.sh"
