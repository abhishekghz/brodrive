import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

const env = import.meta.env;
/** False until the Firebase web config is filled in .env.local. Without it the panel shows only the sign-in screen. */
export const configured = !!env.VITE_FIREBASE_API_KEY;
/** Phone numbers that are always the owner (comma-separated, +91 format). Must match OWNER_PHONES in the backend and firestore.rules. */
/** Website backend (Apps Script) that emails the owner when someone asks for access. */
export const NOTIFY_URL = String(env.VITE_NOTIFY_URL || '');
export const OWNER_PHONES = String(env.VITE_OWNER_PHONES || '+916202123608').split(',').map((x) => x.trim());

let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let fs: Firestore | null = null;
export let fns: Functions | null = null;

if (configured) {
  app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  if (env.VITE_APPCHECK_SITE_KEY) initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  auth = getAuth(app);
  fs = getFirestore(app);
  fns = getFunctions(app, 'asia-south1');
}
