import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  reauthenticateWithCredential,
  type User,
} from "firebase/auth";
import { auth } from "../lib/firebase";

export type LoginVerificationResult =
  | { user: User; verified: true }
  | { user: User; verified: false };

export type RegistrationVerificationResult = {
  user: User
  verificationEmailSent: boolean
}

export async function registerAndVerify(
  email: string,
  password: string,
): Promise<RegistrationVerificationResult> {
  await setPersistence(auth, browserLocalPersistence)
  const normalizedEmail = email.trim().toLowerCase()
  const existingUser =
    auth.currentUser?.email?.toLowerCase() === normalizedEmail
      ? auth.currentUser
      : null
  const user =
    existingUser ??
    (await createUserWithEmailAndPassword(auth, normalizedEmail, password)).user
  if (existingUser) {
    await reauthenticateWithCredential(
      existingUser,
      EmailAuthProvider.credential(normalizedEmail, password),
    )
  }
  await user.reload()
  if (user.emailVerified) return { user, verificationEmailSent: true }

  // Keep the Firebase identity so the user can retry registration or resend
  // verification if email delivery or the API request temporarily fails.
  try {
    await sendEmailVerification(user)
    return { user, verificationEmailSent: true }
  } catch {
    return { user, verificationEmailSent: false }
  }
}

export async function loginAndCheckVerification(
  email: string,
  password: string,
): Promise<LoginVerificationResult> {
  await setPersistence(auth, browserLocalPersistence)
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

  await setPersistence(auth, browserLocalPersistence)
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
