# Deploy on a Raspberry Pi

1. Domain: add it to Cloudflare (free plan), set the registrar's nameservers to the two Cloudflare gives, wait for "Active".
2. Google sign-in: Google Cloud console, create an OAuth client (Web application).
   Origin `https://lysify.online`, redirect `https://lysify.online/api/auth/google/callback`.
3. On the Pi: `git clone` this repository, `bash deploy/setup_pi.sh`, fill `.env`, run it again.
4. Tunnel: `cloudflared tunnel login` (pick this domain), then `bash deploy/tunnel.sh`.

Updates: `bash deploy/update.sh`. Logs: `journalctl -u lysifi -f`.
Data (accounts, courses, uploads) is in `backend/data/`; back it up.
