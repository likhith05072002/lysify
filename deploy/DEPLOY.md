# Deploy on a Raspberry Pi

1. Domain: add it to Cloudflare (free plan), set the registrar's nameservers to the two Cloudflare gives, wait for "Active".
2. Sign-in while testing: nothing to do. The setup script makes an access code and prints it.
   Later, for Google sign-in: create an OAuth client (Web application) with origin `https://lysify.online`
   and redirect `https://lysify.online/api/auth/google/callback`, put both keys in `.env`, remove
   `TEST_ACCESS_CODE`, restart.
3. On the Pi: `git clone` this repository, `bash deploy/setup_pi.sh`, add the DeepInfra key to `.env`, run it again.
4. Tunnel: `cloudflared tunnel login` (pick this domain), then `bash deploy/tunnel.sh`.

Updates: `bash deploy/update.sh`. Logs: `journalctl -u lysify -f`.
Data (accounts, courses, uploads) is in `backend/data/`; back it up.
