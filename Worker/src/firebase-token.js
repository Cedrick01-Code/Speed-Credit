import { createRemoteJWKSet, jwtVerify } from "jose";

const FIREBASE_JWKS_URL = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
);
const firebaseJwks = createRemoteJWKSet(FIREBASE_JWKS_URL);

export class FirebaseTokenError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Verify a Firebase ID token using Google's rotating Secure Token JWKS.
 * No Node.js crypto APIs are used; jose uses the Workers Web Crypto runtime.
 */
export async function verifyFirebaseToken(request, env) {
  const authorization = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) throw new FirebaseTokenError(401, "A Firebase bearer token is required.");

  const projectId = env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new FirebaseTokenError(503, "Firebase project verification is not configured.");

  let verified;
  try {
    verified = await jwtVerify(match[1], firebaseJwks, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
    });
  } catch {
    throw new FirebaseTokenError(401, "Invalid or expired Firebase ID token.");
  }

  const payload = verified.payload;
  if (payload.email_verified !== true) {
    throw new FirebaseTokenError(403, "Email verification is required.");
  }
  if (typeof payload.sub !== "string" || !payload.sub || typeof payload.email !== "string") {
    throw new FirebaseTokenError(401, "Firebase token is missing required identity claims.");
  }

  return { uid: payload.sub, email: payload.email, claims: payload };
}

export function firebaseProtectedResponse(identity) {
  return Response.json({
    status: "success",
    data: { uid: identity.uid, email: identity.email, emailVerified: true },
  }, { headers: { "cache-control": "no-store" } });
}
