# Speed Credit WhatsApp Web service

This is a separate Node process for the unofficial WhatsApp Web connection. The Cloudflare Worker calls it over HTTPS with a shared bearer secret. Browser clients never receive that secret or call this service directly.

## No-card self-hosted deployment

This deployment runs on your own Kali/Linux PC and uses its disk for both the WhatsApp LocalAuth session and a durable send/acknowledgement store. It does not require a paid cloud host or credit card. The PC must remain powered on and connected whenever WhatsApp delivery is required.

1. Install Docker Engine and the Docker Compose plugin.
2. Create `.env` in this directory (never commit it) with:
   ```env
   WHATSAPP_SERVICE_SECRET=<long-random-secret>
   WHATSAPP_CLIENT_ID=speed-credit-main
   WHATSAPP_EXPECTED_PHONE=<your WhatsApp number in international format>
   ```
3. Start the service:
   ```bash
   docker compose up -d --build
   docker compose logs -f whatsapp-service
   ```
4. The service is bound to `127.0.0.1:3001` on the host. Its persistent data is stored in the Docker named volume `whatsapp-data`; `docker compose down` preserves it, but `docker compose down -v` deletes it. Do not remove that volume or change `WHATSAPP_CLIENT_ID` after linking.
5. Start a Cloudflare Quick Tunnel (free) in another terminal:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:3001
   ```
   Copy the generated `https://….trycloudflare.com` URL. In Cloudflare Worker settings, set `WHATSAPP_SERVICE_URL` to that URL and set `WHATSAPP_SERVICE_SECRET` to the same random secret used in this service.
6. In Speed Credit Security Admin, open WhatsApp link, request the pairing QR and scan it from WhatsApp → Linked devices → Link a device using the account whose number matches `WHATSAPP_EXPECTED_PHONE`. The service checks the linked account against `WHATSAPP_EXPECTED_PHONE` and refuses to send if a different WhatsApp account is paired.

A Quick Tunnel URL changes when the tunnel is restarted. When that happens, update the Worker `WHATSAPP_SERVICE_URL` variable. For a stable URL, use a named Cloudflare Tunnel with a hostname in a domain managed by your Cloudflare account. Keep the service port private; do not publish port 3001 directly to the internet.

## Local non-Docker development

```bash
npm ci
npm test
npm run dev
```

Set `WHATSAPP_SERVICE_SECRET`, `WHATSAPP_SESSION_PATH` and `PUPPETEER_EXECUTABLE_PATH` in your ignored local `.env` file. The service listens on port 3001 by default.

## Persistence and delivery behavior

- `LocalAuth` session data is stored under `WHATSAPP_SESSION_PATH`.
- Accepted send request IDs and WhatsApp acknowledgement states are persisted atomically to `service-state.json` on the same volume. This prevents a Worker retry from sending the same request again after a process restart.
- The Worker polls `/message-status/:id` to update SENT, DELIVERED and READ states.
- A successful API response means WhatsApp accepted the send; it does not guarantee delivery.
- The `/health` endpoint is public and contains no account information. All other routes require the shared bearer secret. QR and connection controls must only be reached through the authenticated Speed Credit Security Admin flow.

This uses an unofficial WhatsApp Web connection and may be disconnected or restricted by WhatsApp. Use a dedicated WhatsApp account and follow WhatsApp's applicable terms.
