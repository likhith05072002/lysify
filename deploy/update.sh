#!/usr/bin/env bash
# Pull the latest version and restart.   Usage: bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
.venv/bin/pip install --quiet -r backend/requirements.txt
(cd frontend && npm ci --no-audit --no-fund && npm run build)
sudo systemctl restart lysify
echo "Updated."
