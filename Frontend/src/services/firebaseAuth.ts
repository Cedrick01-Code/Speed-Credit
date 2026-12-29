import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  type User,
} from "firebase/auth";
import { auth } from "../lib/firebase";

export type LoginVerificationResult =
  | { user: User; verified: true }
  | { user: User; verified: false };

export async function registerAndVerify(
  email: string,
  password: string,
): Promise<User> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password,
  );

  // The account is created first; if mail delivery fails, the caller can
  // offer resendVerificationEmail without asking the user to register again.
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function loginAndCheckVerification(
  email: string,
  password: string,
): Promise<LoginVerificationResult> {
  const credential = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password,
  );

  // Refresh the user's profile so emailVerified is not based on stale state.
  await credential.user.reload();
  const user = auth.currentUser ?? credential.user;

  if (!user.emailVerified) {
    return { user, verified: false };
  }

  return { user, verified: true };
}

export async function resendVerificationEmail(
  user: User | null = auth.currentUser,
): Promise<void> {
  if (!user) {
    throw new Error("Sign in before requesting another verification email.");
  }

  await sendEmailVerification(user);
}

/**
 * Calls the Cloudflare Worker with a freshly refreshed Firebase ID token.
 * The caller supplies a Worker URL (absolute or same-origin relative URL).
 */
export async function authorizedFetch(
  url: string | URL,
  options: RequestInit = {},
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("You must be signed in to access this resource.");
  }

  const token = await user.getIdToken(true);
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);

  return fetch(url, {
    ...options,
    headers,
  });
}

export async function refreshCurrentFirebaseUser(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  return Boolean(auth.currentUser?.emailVerified);
}
