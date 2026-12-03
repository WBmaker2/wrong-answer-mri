import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
  type UserCredential,
} from 'firebase/auth';
import {
  ReCaptchaEnterpriseProvider,
  getToken,
  initializeAppCheck,
  type AppCheck,
} from 'firebase/app-check';

/**
 * Firebase web config and the App Check site key are public values.
 * They are only present in deployed builds; local dev falls back to the
 * classroom-code / demo-student flow.
 */
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
};

const appCheckSiteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY ?? '';

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firebaseAppCheck: AppCheck | null = null;
let appCheckTokenCache: { token: string; expiresAt: number } | null = null;

export function firebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  );
}

function app(): FirebaseApp {
  if (firebaseApp) return firebaseApp;
  firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return firebaseApp;
}

function auth(): Auth {
  if (!firebaseAuth) firebaseAuth = getAuth(app());
  return firebaseAuth;
}

function ensureAppCheck(): AppCheck | null {
  if (firebaseAppCheck) return firebaseAppCheck;
  if (!appCheckSiteKey) return null;
  if (typeof window === 'undefined') return null;
  // Local dev and emulators use the Vite API without App Check.
  if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) return null;
  firebaseAppCheck = initializeAppCheck(app(), {
    provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
  return firebaseAppCheck;
}

export function currentFirebaseUser(): User | null {
  if (!firebaseConfigured()) return null;
  try {
    return auth().currentUser;
  } catch {
    return null;
  }
}

export function waitForFirebaseUser(): Promise<User | null> {
  if (!firebaseConfigured()) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const unsubscribe = onAuthStateChanged(auth(), (user) => {
      if (settled) return;
      settled = true;
      unsubscribe();
      resolve(user);
    });
  });
}

export async function firebaseIdToken(forceRefresh = false): Promise<string | null> {
  const user = currentFirebaseUser();
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function firebaseAppCheckToken(): Promise<string | null> {
  if (!firebaseConfigured()) return null;
  const check = ensureAppCheck();
  if (!check) return null;
  if (appCheckTokenCache && appCheckTokenCache.expiresAt - 60_000 > Date.now()) {
    return appCheckTokenCache.token;
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const result = await getToken(check, false);
      appCheckTokenCache = {
        token: result.token,
        expiresAt: Date.now() + 30 * 60 * 1000,
      };
      return result.token;
    } catch {
      await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  return null;
}

export async function signInTeacherWithGoogle(): Promise<UserCredential> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth(), provider);
}

export async function signInStudentAnonymously(): Promise<User> {
  const current = auth().currentUser;
  if (current?.isAnonymous) return current;
  const credential = await signInAnonymously(auth());
  return credential.user;
}

export async function signOutFirebase(): Promise<void> {
  if (!firebaseConfigured()) return;
  try {
    await signOut(auth());
  } catch {
    // The user may already be signed out.
  }
}

export function firebaseAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code: unknown }).code);
  }
  return '';
}
