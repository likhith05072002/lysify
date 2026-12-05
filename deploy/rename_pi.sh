#!/usr/bin/env bash
# One time only: move a Pi installed under the old spelling (~/lysifi) to ~/lysify, keeping
# its settings and data.   Usage, after `git pull`:  bash ~/lysifi/deploy/rename_pi.sh
set -euo pipefail
OLD="$HOME/lysifi"
NEW="$HOME/lysify"
[ -d "$OLD" ] || { echo "Nothing to do: $OLD does not exist."; exit 0; }
[ ! -e "$NEW" ] || { echo "$NEW already exists. Move it away first."; exit 1; }

for unit in lysifi cloudflared-lysifi; do
  if [ -f "/etc/systemd/system/$unit.service" ]; then
    sudo systemctl disable --quiet --now "$unit"
    sudo rm "/etc/systemd/system/$unit.service"
  fi
done
sudo systemctl daemon-reload

cd "$HOME"
mv "$OLD" "$NEW"
cd "$NEW"
rm -rf .venv                       # it remembers its old folder; setup makes a new one
if GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=true git ls-remote https://github.com/likhith05072002/lysify.git >/dev/null 2>&1; then
  git remote set-url origin https://github.com/likhith05072002/lysify.git
fi
bash deploy/setup_pi.sh
echo "Moved to $NEW. Next:  cd ~/lysify"
