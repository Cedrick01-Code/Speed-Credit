import { handleAuthRequest } from "./auth.js";
import { handleLoanRequest } from "./loan.js";
import { handlePaymentRequest } from "./payments.js";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, "access-control-allow-origin": origin, "access-control-allow-headers": "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "vary": "Origin" },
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

  if (requestOrigin && allowedOrigin !== "*" && requestOrigin !== allowedOrigin) {
    return json({ status: "error", message: "Origin not allowed." }, 403, "null");
  }

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At",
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
      migrationStatus: "backend_migration_in_progress",
      completedAreas: ["authentication_routes_partial", "client_profile_and_loan_application_routes_partial", "loan_approval_and_disbursement_partial", "payment_evidence_and_review_partial", "repayment_adjustments_partial", "cloudinary_private_file_storage_partial", "d1_user_sessions", "security_policy_and_audit_repositories"],
      pendingAreas: ["remaining_client_and_admin_routes", "security_admin_routes", "repayments_and_ledger_adjustments_partial", "payment_evidence_and_review_partial", "notification_delivery_tracking", "cloudinary_orphan_cleanup_and_file_lifecycle", "whatsapp_bridge_admin_controls", "reports_and_exports", "realtime", "full_authorization_and_integration_tests"],
    }, databaseConnected ? 200 : 503, origin);
  }

  if (url.pathname.startsWith("/api/v1/auth/")) {
    if (env.AUTH_RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success: withinLimit } = await env.AUTH_RATE_LIMITER.limit({ key: `${ip}:auth` });
      if (!withinLimit) return json({ status: "error", message: "Too many authentication attempts. Please try again later." }, 429, origin);
    }
    const authPath = url.pathname.slice("/api/v1/auth".length);
    const authResponse = await handleAuthRequest(request, env, authPath);
    const authHeaders = new Headers(authResponse.headers);
    authHeaders.set("access-control-allow-origin", origin);
    authHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    authHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    authHeaders.set("vary", "Origin");
    return new Response(authResponse.body, { status: authResponse.status, headers: authHeaders });
  }

  const paymentPrefix =
    url.pathname.startsWith("/api/v1/client/payment-evidence") ? "/api/v1/client" :
    url.pathname.startsWith("/api/v1/admin/payment-evidence") || url.pathname === "/api/v1/admin/overdue" || url.pathname === "/api/v1/admin/repayments" || url.pathname === "/api/v1/admin/repayments/adjust"
      ? "/api/v1/admin" : null;
  if (paymentPrefix) {
    if (env.API_RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success: withinLimit } = await env.API_RATE_LIMITER.limit({ key: ip });
      if (!withinLimit) return json({ status: "error", message: "Too many requests. Please slow down." }, 429, origin);
    }
    const paymentResponse = await handlePaymentRequest(request, env, paymentPrefix);
    const paymentHeaders = new Headers(paymentResponse.headers);
    paymentHeaders.set("access-control-allow-origin", origin);
    paymentHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    paymentHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    paymentHeaders.set("vary", "Origin");
    return new Response(paymentResponse.body, { status: paymentResponse.status, headers: paymentHeaders });
  }

  const routePrefix = url.pathname.startsWith("/api/v1/client/") || url.pathname === "/api/v1/client"
    ? "/api/v1/client"
    : url.pathname.startsWith("/api/v1/admin/") || url.pathname === "/api/v1/admin"
      ? "/api/v1/admin" : null;
  if (routePrefix) {
    if (env.API_RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success: withinLimit } = await env.API_RATE_LIMITER.limit({ key: ip });
      if (!withinLimit) return json({ status: "error", message: "Too many requests. Please slow down." }, 429, origin);
    }
    const routeResponse = await handleLoanRequest(request, env, routePrefix);
    const routeHeaders = new Headers(routeResponse.headers);
    routeHeaders.set("access-control-allow-origin", origin);
    routeHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    routeHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    routeHeaders.set("vary", "Origin");
    return new Response(routeResponse.body, { status: routeResponse.status, headers: routeHeaders });
  }

  if (url.pathname === "/api/v1" && request.method === "GET") {
    return json({ name: "Speed Credit API", version: "v1", status: "migration_in_progress", apiReady: false, completedAreas: ["authentication_routes_partial", "client_profile_and_contact_verification_partial", "loan_application_approval_and_disbursement_partial", "client_loan_and_notification_reads_partial"] }, 503, origin);
  }

  return json({ status: "error", message: "Endpoint not found." }, 404, origin);
}

export default { fetch: handleRequest };
