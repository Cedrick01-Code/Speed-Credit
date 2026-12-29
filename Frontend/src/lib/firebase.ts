import { getApp, getApps, initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getAuth } from "firebase/auth";

/**
 * Public Firebase web-app configuration for Speed Credit.
 * Firebase web config/API keys identify the project; authorization is enforced
 * by Firebase ID-token verification in the Cloudflare Worker.
 */
export const firebaseConfig = {
  apiKey: "AIzaSyBzf6iL5sUelQ99J9Jl0hE-TsCy8bp0Y8k",
  authDomain: "speed-credit-d6443.firebaseapp.com",
  projectId: "speed-credit-d6443",
  storageBucket: "speed-credit-d6443.firebasestorage.app",
  messagingSenderId: "707215410859",
  appId: "1:707215410859:web:1afcb8d1ee7cc85b6bd9ee",
  measurementId: "G-G8D42SJEK7",
};

export const firebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const auth = getAuth(firebaseApp);

/**
 * Analytics is optional and is not available in every browser/environment.
 * Do not block application startup if analytics is unsupported.
 */
export const analyticsPromise =
  typeof window !== "undefined"
    ? isSupported()
        .then((supported) => (supported ? getAnalytics(firebaseApp) : null))
        .catch(() => null)
    : Promise.resolve(null);
