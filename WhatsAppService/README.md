# Speed Credit WhatsApp Web service

This separate process owns the WhatsApp Web browser session. The Express API calls it over a private URL using a shared bearer secret; browser clients never receive that secret or call this service directly. Existing client message records and admin reply history stay in the Speed Credit MongoDB database.

## Run locally

1. Install dependencies with `npm install` in this directory.
2. Set `WHATSAPP_SERVICE_SECRET` in both `Backend/.env` and `WhatsAppService/.env` to the same random value. The local ignored files in this checkout are already configured.
3. Start the service with `npm run dev` from this directory. On Linux, set `PUPPETEER_EXECUTABLE_PATH` to the installed Chromium executable if the bundled browser is unavailable.
4. Start the existing backend and open **Security Admin → WhatsApp link**. Choose **Show pairing QR**, then scan it from WhatsApp → Linked devices → Link a device.

The service listens on port 3001 by default and the backend uses `http://127.0.0.1:3001`. Session files are stored in the ignored `data/` directory and survive service restarts.

## Host deployment

Deploy this directory as its own Node service. Set `WHATSAPP_SERVICE_PORT`, `WHATSAPP_SERVICE_SECRET`, `WHATSAPP_SESSION_PATH`, and a Chromium executable path in the service environment. Mount persistent storage at `WHATSAPP_SESSION_PATH`; without it, a restart will require linking the account again. Set `WHATSAPP_SERVICE_URL` and the same secret in the backend environment. Restrict network access so only the backend can call the service. Do not expose the QR endpoint publicly.

Use a dedicated WhatsApp account. This integration uses an unofficial WhatsApp Web connection and may be disconnected or restricted by WhatsApp. A send is recorded as accepted first; delivered/read states are updated only when WhatsApp reports an acknowledgement.
