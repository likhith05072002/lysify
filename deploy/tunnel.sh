#!/usr/bin/env bash
# Publish Lysifi on its domain through a Cloudflare named tunnel.   Usage: bash deploy/tunnel.sh
# First: the domain must be Active in Cloudflare, and `cloudflared tunnel login` done for it.
set -euo pipefail
DOMAIN="${DOMAIN:-lysify.online}"
PORT="${PORT:-8021}"
NAME=lysifi
command -v cloudflared >/dev/null || { echo "cloudflared is not installed."; exit 1; }

id() { cloudflared tunnel list --output json | python3 -c "import json,sys; print(next((t['id'] for t in json.load(sys.stdin) or [] if t['name']=='$NAME'), ''))"; }
[ -n "$(id)" ] || cloudflared tunnel create "$NAME"
UUID="$(id)"

cat > "$HOME/.cloudflared/lysifi.yml" <<CFG
tunnel: $UUID
credentials-file: $HOME/.cloudflared/$UUID.json
ingress:
  - hostname: $DOMAIN
    service: http://127.0.0.1:$PORT
  - service: http_status:404
CFG
# By UUID, never by name: with several tunnels, the name can resolve to the wrong one.
cloudflared tunnel route dns --overwrite-dns "$UUID" "$DOMAIN"

sudo tee /etc/systemd/system/cloudflared-lysifi.service >/dev/null <<UNIT
[Unit]
Description=Cloudflare tunnel for Lysifi
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
ExecStart=$(command -v cloudflared) tunnel --config $HOME/.cloudflared/lysifi.yml run $UUID
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --quiet --now cloudflared-lysifi
sudo systemctl restart cloudflared-lysifi
echo "Tunnel up: https://$DOMAIN"
