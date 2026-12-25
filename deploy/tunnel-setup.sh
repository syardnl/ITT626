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

# Run as you, so the files belong to you; HOME=/cf because the image's own home
# folder is closed to other users. cloudflared keeps its files in $HOME/.cloudflared.
cf=(docker run --rm -u "$(id -u):$(id -g)" -e HOME=/cf
    -v "$PWD/$dir:/cf/.cloudflared" cloudflare/cloudflared:latest)

if [ ! -f "$dir/cert.pem" ]; then
  # The login waits in its own container, so it keeps waiting even if this terminal closes;
  # running the script again afterwards picks up the downloaded cert.pem.
  docker rm -f itt626-cf-login >/dev/null 2>&1 || true
  docker run -d --name itt626-cf-login -u "$(id -u):$(id -g)" -e HOME=/cf \
    -v "$PWD/$dir:/cf/.cloudflared" cloudflare/cloudflared:latest tunnel login >/dev/null
  url=""
  for _ in $(seq 1 30); do
    url=$(docker logs itt626-cf-login 2>&1 | grep -o 'https://dash.cloudflare.com/argotunnel[^ ]*' | head -n 1 || true)
    [ -n "$url" ] && break
    sleep 1
  done
  echo "Open this link, sign in to Cloudflare, choose $domain and click Authorize:"
  echo "$url"
  echo "Waiting for the authorization (up to 10 minutes)..."
  for _ in $(seq 1 300); do
    [ -f "$dir/cert.pem" ] && break
    sleep 2
  done
  docker rm -f itt626-cf-login >/dev/null 2>&1 || true
  if [ ! -f "$dir/cert.pem" ]; then
    echo "No authorization arrived. Run ./deploy/tunnel-setup.sh again for a new link."
    exit 1
  fi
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
