#!/usr/bin/env bash
# First-time setup on the Raspberry Pi. Safe to run again.   Usage: bash deploy/setup_pi.sh
set -euo pipefail
cd "$(dirname "$0")/.."
APP="$(pwd)"
PORT="${PORT:-8021}"

python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' || { echo "Python 3.11 or newer is needed."; exit 1; }
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=19)?0:1)' 2>/dev/null \
  || { echo "Node 20.19 or newer is needed (found: $(node -v 2>/dev/null || echo none))."; exit 1; }
if ! systemctl is-active --quiet lysifi && ss -ltn | grep -q ":$PORT "; then
  echo "Port $PORT is in use. Run again with another one: PORT=8031 bash deploy/setup_pi.sh"; exit 1
fi

echo "== Python packages"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r backend/requirements.txt

echo "== Website build"
(cd frontend && npm ci --no-audit --no-fund && npm run build)

if [ ! -f .env ]; then
  cp deploy/env.example .env
  sed -i "s|^SESSION_SECRET=.*|SESSION_SECRET=$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')|" .env
  chmod 600 .env
fi
# Until Google sign-in is set up, testers get in with a shared access code.
if ! grep -q "^TEST_ACCESS_CODE=.\+" .env && ! grep -q "^GOOGLE_CLIENT_ID=.\+" .env; then
  sed -i "/^TEST_ACCESS_CODE=/d" .env
  echo "TEST_ACCESS_CODE=$(python3 -c 'import secrets; print(secrets.token_hex(5))')" >> .env
fi

echo "== Service"
sudo tee /etc/systemd/system/lysifi.service >/dev/null <<UNIT
[Unit]
Description=Lysify
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$APP/backend
ExecStart=$APP/.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port $PORT
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --quiet lysifi

missing=""
for key in DEEPINFRA_API_KEY; do
  grep -q "^$key=.\+" .env || missing="$missing $key"
done
if [ -n "$missing" ]; then
  echo
  echo "Fill these in $APP/.env, then run this script again:$missing"
  exit 0
fi
sudo systemctl restart lysifi
sleep 3
curl -fsS "http://127.0.0.1:$PORT/api/plans" >/dev/null && echo "Lysify is running on port $PORT." \
  || { echo "It did not start. See: journalctl -u lysifi -n 50"; exit 1; }
code="$(sed -n 's/^TEST_ACCESS_CODE=//p' .env)"
[ -z "$code" ] || echo "Access code for testers: $code"
