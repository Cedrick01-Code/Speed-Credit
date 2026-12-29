import { getApp, getApps, initializeApp } from "firebase/app"
import {
  applyActionCode,
  confirmPasswordReset,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  type User,
} from "firebase/auth"

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || "speed-credit-d6443"

function firebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY
  const appId = import.meta.env.VITE_FIREBASE_APP_ID
  if (!apiKey || !appId) {
    throw new Error("Firebase Auth is not configured. Set VITE_FIREBASE_API_KEY and VITE_FIREBASE_APP_ID.")
  }
  return {
    apiKey,
    appId,
    projectId,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  }
}

export function getFirebaseAuth() {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig())
  return getAuth(app)
}

export function isFirebaseInitialized() {
  return getApps().length > 0
}

export async function sendAdminVerificationEmail(user: User) {
  await sendEmailVerification(user, {
    url: `${window.location.origin}/verify?portal=admin`,
    handleCodeInApp: false,
  })
}

export async function sendAdminPasswordReset(email: string) {
  await sendPasswordResetEmail(getFirebaseAuth(), email, {
    url: `${window.location.origin}/reset-password?portal=admin`,
    handleCodeInApp: false,
  })
}

export async function applyFirebaseEmailVerification(code: string) {
  await applyActionCode(getFirebaseAuth(), code)
}

export async function checkFirebasePasswordResetCode(code: string) {
  return verifyPasswordResetCode(getFirebaseAuth(), code)
}

export async function confirmFirebasePasswordReset(code: string, password: string) {
  await confirmPasswordReset(getFirebaseAuth(), code, password)
}
