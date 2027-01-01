import { handleAuthRequest } from "./auth.js";
import { handleLoanRequest } from "./loan.js";
import { handlePaymentRequest } from "./payments.js";
import { handleMessagingRequest } from "./messaging.js";
import { handleSecurityRequest } from "./security.js";
import { handlePublicRequest } from "./public.js";
import { handleRealtimeRequest } from "./realtime.js";
import { handleLocationRequest } from "./location.js";
import { handleReportsRequest } from "./reports.js";
import { runFinancialMaintenance, runReminderMaintenance, runSuspensionMaintenance, runAuditRetentionMaintenance } from "./financial-jobs.js";
import { runCloudinaryOrphanCleanup } from "./cloudinary-cleanup.js";
import { processNotificationDeliveries } from "./delivery.js";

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
    const workersAIConfigured = Boolean(env.AI && typeof env.AI.run === "function");
    const jwtConfigured = typeof env.JWT_ACCESS_SECRET === "string" && env.JWT_ACCESS_SECRET.length >= 32;
    const apiReady = databaseConnected && jwtConfigured;
    const emailConfigured = Boolean(env.EMAIL_API_URL && env.EMAIL_API_KEY && env.EMAIL_FROM);
    const whatsappConfigured = Boolean(env.WHATSAPP_SERVICE_URL && env.WHATSAPP_SERVICE_SECRET);
    const browserPushConfigured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
    const kycConfigured = (env.KYC_PROVIDER ?? "mock") === "mock" || Boolean(env.KYC_API_KEY && env.KYC_API_URL);
    return json({
      status: apiReady ? "ok" : "degraded",
      service: "speed-credit-api",
      database: databaseConnected ? "connected" : "unavailable",
      authentication: jwtConfigured ? "configured" : "not_configured",
      cloudinary: cloudinaryConfigured ? "configured" : "not_configured",
      workersAI: workersAIConfigured ? "configured" : "not_configured",
      email: emailConfigured ? "configured" : "not_configured",
      whatsapp: whatsappConfigured ? "configured" : "not_configured",
      browserPush: browserPushConfigured ? "configured" : "not_configured",
      kyc: kycConfigured ? "configured" : "not_configured",
      apiReady,
      migrationStatus: apiReady ? "active" : "degraded",
      completedAreas: ["authentication_routes", "client_profile_and_contact_verification", "loan_application_approval_and_disbursement", "payment_evidence_and_review", "repayment_adjustments", "cloudinary_private_file_storage", "security_admin_and_backup_routes", "client_message_inbox_and_replies", "public_contact_and_support_chat", "report_datasets_and_pdf_exports", "client_activity_pdf_export", "realtime_invalidation_stream", "d1_sessions_and_refresh_token_history", "security_policy_and_audit_repositories", "scheduled_overdue_and_penalty_accrual", "notification_delivery_queue_and_retry_worker", "scheduled_reminders_first_login_suspension_and_audit_retention"],
      pendingAreas: [
        ...(!cloudinaryConfigured ? ["cloudinary_live_provider_verification"] : []),
        ...(!emailConfigured ? ["email_delivery_provider_configuration"] : []),
        ...(!whatsappConfigured ? ["whatsapp_service_deployment"] : []),
        ...(!browserPushConfigured ? ["browser_push_vapid_configuration"] : []),
        ...(!kycConfigured ? ["kyc_provider_configuration"] : []),
      ],
    }, apiReady ? 200 : 503, origin);
  }

  if (url.pathname.startsWith("/api/v1/auth/")) {
    if (env.AUTH_RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      let identity = null;
      try {
        const body = await request.clone().json();
        identity = body.identifier ?? body.target ?? body.email ?? body.phone ?? null;
        if (!identity && typeof body.challenge === "string") {
          const part = body.challenge.split(".")[1];
          if (part) { const padded = part.replace(/-/g,"+").replace(/_/g,"/") + "=".repeat((4-part.length%4)%4); identity = JSON.parse(atob(padded)).sub ?? null; }
        }
      } catch {}
      const rateKey = identity ? `account:${String(identity).trim().toLowerCase()}` : `${ip}:auth`;
      const { success: withinLimit } = await env.AUTH_RATE_LIMITER.limit({ key: rateKey });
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

  const reportsPrefix = url.pathname.startsWith("/api/v1/reports") ? "/api/v1/reports" : null;
  if (reportsPrefix) {
    const reportsResponse = await handleReportsRequest(request, env, url.pathname.slice(reportsPrefix.length) || "/");
    const reportsHeaders = new Headers(reportsResponse.headers);
    reportsHeaders.set("access-control-allow-origin", origin);
    reportsHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    reportsHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    reportsHeaders.set("vary", "Origin");
    return new Response(reportsResponse.body, { status: reportsResponse.status, headers: reportsHeaders });
  }

  if (url.pathname === "/api/v1/realtime") {
    const realtimeResponse = await handleRealtimeRequest(request, env);
    const realtimeHeaders = new Headers(realtimeResponse.headers);
    realtimeHeaders.set("access-control-allow-origin", origin);
    realtimeHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    realtimeHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    realtimeHeaders.set("vary", "Origin");
    return new Response(realtimeResponse.body, { status: realtimeResponse.status, headers: realtimeHeaders });
  }

  const messagePrefix = url.pathname.startsWith("/api/v1/admin/messages") ? "/api/v1/admin" : null;
  if (messagePrefix) {
    const messageResponse = await handleMessagingRequest(request, env, url.pathname.slice(messagePrefix.length) || "/");
    const messageHeaders = new Headers(messageResponse.headers);
    messageHeaders.set("access-control-allow-origin", origin);
    messageHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    messageHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    messageHeaders.set("vary", "Origin");
    return new Response(messageResponse.body, { status: messageResponse.status, headers: messageHeaders });
  }

  if (url.pathname.startsWith("/api/v1/location")) {
    const locationResponse = await handleLocationRequest(request, env, url.pathname.slice("/api/v1/location".length) || "/");
    const headers = new Headers(locationResponse.headers);
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    headers.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    headers.set("vary", "Origin");
    return new Response(locationResponse.body, { status: locationResponse.status, headers });
  }

  const securityPrefix = url.pathname.startsWith("/api/v1/security") ? "/api/v1/security" : null;
  if (securityPrefix) {
    const securityResponse = await handleSecurityRequest(request, env, url.pathname.slice(securityPrefix.length) || "/");
    const securityHeaders = new Headers(securityResponse.headers);
    securityHeaders.set("access-control-allow-origin", origin);
    securityHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    securityHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    securityHeaders.set("vary", "Origin");
    return new Response(securityResponse.body, { status: securityResponse.status, headers: securityHeaders });
  }

  const publicPrefix = url.pathname.startsWith("/api/v1/public") ? "/api/v1/public" : null;
  if (publicPrefix) {
    const publicResponse = await handlePublicRequest(request, env, url.pathname.slice(publicPrefix.length) || "/");
    const publicHeaders = new Headers(publicResponse.headers);
    publicHeaders.set("access-control-allow-origin", origin);
    publicHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    publicHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    publicHeaders.set("vary", "Origin");
    return new Response(publicResponse.body, { status: publicResponse.status, headers: publicHeaders });
  }

  const paymentPrefix =
    url.pathname.startsWith("/api/v1/client/payment-evidence") ? "/api/v1/client" :
    url.pathname.startsWith("/api/v1/admin/payment-evidence") || url.pathname === "/api/v1/admin/overdue" || url.pathname === "/api/v1/admin/repayments" || url.pathname === "/api/v1/admin/repayments/adjust"
      ? "/api/v1/admin" : null;
  if (paymentPrefix) {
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
    const routeResponse = await handleLoanRequest(request, env, routePrefix);
    const routeHeaders = new Headers(routeResponse.headers);
    routeHeaders.set("access-control-allow-origin", origin);
    routeHeaders.set("access-control-allow-headers", "Authorization, Content-Type, Idempotency-Key, X-PWA-Installed, X-PWA-Offline-Sync, X-PWA-Queued-At");
    routeHeaders.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    routeHeaders.set("vary", "Origin");
    return new Response(routeResponse.body, { status: routeResponse.status, headers: routeHeaders });
  }

  if (url.pathname === "/api/v1" && request.method === "GET") {
    const databaseConnected = await checkDatabase(env.DB);
    const jwtConfigured = typeof env.JWT_ACCESS_SECRET === "string" && env.JWT_ACCESS_SECRET.length >= 32;
    const apiReady = databaseConnected && jwtConfigured;
    return json({
      name: "Speed Credit API",
      version: "v1",
      status: apiReady ? "active" : "degraded",
      apiReady,
    }, apiReady ? 200 : 503, origin);
  }

  return json({ status: "error", message: "Endpoint not found." }, 404, origin);
}

export default {
  fetch: handleRequest,
  scheduled(controller, env, ctx) {
    const now = new Date();
    if (controller.cron === "*/5 * * * *") {
      ctx.waitUntil(processNotificationDeliveries(env.DB, env, now));
      return;
    }
    const jobs = [
      runFinancialMaintenance(env.DB, now, Number(env.DEFAULT_AFTER_DAYS ?? 90)),
      runReminderMaintenance(env.DB, now, Number(env.REMINDER_LEAD_DAYS ?? 3)),
      runSuspensionMaintenance(env.DB, now, Number(env.FIRST_LOGIN_SUSPENSION_DAYS ?? 3)),
    ];
    if (controller.cron === "30 3 * * *") {
      jobs.push(runCloudinaryOrphanCleanup(env.DB, env, now, Number(env.CLOUDINARY_ORPHAN_GRACE_HOURS ?? 24)));
    }
    if (controller.cron === "0 4 * * *") jobs.push(runAuditRetentionMaintenance(env.DB, now));
    ctx.waitUntil(Promise.all(jobs));
  },
};
