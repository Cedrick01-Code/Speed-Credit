const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, "access-control-allow-origin": origin, "access-control-allow-headers": "Authorization, Content-Type, Idempotency-Key", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "vary": "Origin" },
  });
}

async function checkDatabase(db) {
  if (!db || typeof db.prepare !== "function") return false;
  try {
    const row = await db.prepare("SELECT 1 AS ok").first();
    return row?.ok === 1;
  } catch {
    return false;
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const allowedOrigin = env.FRONTEND_URL || "*";
  const requestOrigin = request.headers.get("Origin");
  const origin = allowedOrigin === "*" || requestOrigin === allowedOrigin ? (requestOrigin || allowedOrigin) : allowedOrigin;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "Authorization, Content-Type, Idempotency-Key",
        "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "access-control-max-age": "86400",
        "vary": "Origin",
      },
    });
  }

  if (url.pathname === "/health" && request.method === "GET") {
    const databaseConnected = await checkDatabase(env.DB);
    const cloudinaryConfigured = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
    return json({
      status: databaseConnected ? "ok" : "degraded",
      service: "speed-credit-api",
      database: databaseConnected ? "connected" : "unavailable",
      cloudinary: cloudinaryConfigured ? "configured" : "not_configured",
      apiReady: false,
      migrationStatus: "foundation_only",
      pendingAreas: ["authentication", "authorization", "loan_lifecycle", "repayments_and_ledger", "notifications", "file_uploads", "whatsapp_bridge", "reports"],
    }, databaseConnected ? 200 : 503, origin);
  }

  if (url.pathname === "/api/v1" && request.method === "GET") {
    return json({ name: "Speed Credit API", version: "v1", status: "migration_in_progress", apiReady: false }, 503, origin);
  }

  return json({ status: "error", message: "Endpoint not found." }, 404, origin);
}

export default { fetch: handleRequest };
