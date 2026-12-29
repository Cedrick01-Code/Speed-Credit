# Speed Credit WhatsApp service (Baileys)

This is a separate Node.js service using the Baileys WhatsApp Web protocol library. The Cloudflare Worker calls it over HTTPS with a shared bearer secret. Browser clients never receive that secret or call this service directly.

## No-card self-hosted deployment

Run this service on an always-on Linux PC or VPS. It does not require Chromium or a paid WhatsApp API account. The host must remain powered on and connected whenever automated WhatsApp delivery is required.

1. Install Docker Engine and the Docker Compose plugin.
2. Create an untracked `.env` file in this directory:
   ```env
   WHATSAPP_SERVICE_SECRET=<long-random-secret>
   WHATSAPP_CLIENT_ID=speed-credit-main
   WHATSAPP_EXPECTED_PHONE=<your WhatsApp number in international format, digits only>
   ```
3. Start the service:
   ```bash
   docker compose up -d --build
   docker compose logs -f whatsapp-service
   ```
4. Data is stored in the persistent Docker volume `whatsapp-data`. Do not run `docker compose down -v` or delete the volume; it contains the linked WhatsApp credentials and message deduplication records.
5. Start a Cloudflare Quick Tunnel in another terminal:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:3001
   ```
   Set the resulting HTTPS URL as Worker variable `WHATSAPP_SERVICE_URL`. Set Worker secret `WHATSAPP_SERVICE_SECRET` to the same secret in the service's `.env`.
6. In Speed Credit Security Admin, open WhatsApp link and request the pairing QR. Scan it using WhatsApp → Linked devices → Link a device. Use the account whose number matches `WHATSAPP_EXPECTED_PHONE`.

A Quick Tunnel URL changes when restarted; update `WHATSAPP_SERVICE_URL` in Worker settings after that. Keep port 3001 private; do not expose it directly to the internet.

## Environment variables

- `WHATSAPP_SERVICE_SECRET`: required shared bearer secret.
- `WHATSAPP_CLIENT_ID`: retained deployment identifier; use `speed-credit-main`.
- `WHATSAPP_EXPECTED_PHONE`: expected sender number, international digits only, e.g. `2507XXXXXXXX`.
- `WHATSAPP_SERVICE_PORT`: optional, defaults to `3001`.
- `WHATSAPP_SESSION_PATH`: optional persistent data directory, defaults to `./data`.
- `WHATSAPP_AUTH_PATH`: optional Baileys credential directory, defaults to `<session path>/auth`.

## API compatibility

The service preserves the existing `/health`, `/status`, `/qr`, `/connect`, `/disconnect`, `/send-message`, and `/message-status/:id` routes used by the Worker. Protected routes require `Authorization: Bearer <secret>`.

- Baileys credentials and encryption keys are saved under the persistent auth directory.
- Accepted request IDs and delivery acknowledgement states are persisted to `service-state.json`.
- A successful send response means WhatsApp accepted the message; it does not guarantee delivery.
- The expected sender number is checked after the socket opens. A mismatched account cannot send.

Baileys is an unofficial WhatsApp Web integration, not the official WhatsApp Business Platform. WhatsApp may change its protocol or restrict linked accounts. Use a dedicated account and follow WhatsApp's terms. Protect the persistent auth volume as it contains credentials capable of accessing the linked account.
