import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest, type HttpsOptions } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { handleMriApi } from './generated/server/api';
import { configureExternalAuth } from './generated/server/externalAuth';
import {
  appendAudit,
  configureStorage,
  loadDatabase,
  pruneExpiredData,
  saveDatabase,
} from './generated/server/store';
import { deleteOrphanImages } from './generated/server/imageCleanup';
import { createFirestoreStorage } from './firestoreStore';
import { createFirebaseUploadStore } from './storageUploads';
import { configureUploadStore } from './generated/server/uploads';

/**
 * Deployed API security switches.
 * Teachers sign in with their own Gemini API key (BYOK); students still use
 * anonymous Firebase Auth. The local Vite API keeps demo/classroom-code flows.
 */
process.env.MRI_ALLOW_CODE_LOGIN = '0';
process.env.MRI_ALLOW_DEMO = '0';
process.env.MRI_REQUIRE_FIREBASE_IDENTITY =
  process.env.MRI_REQUIRE_FIREBASE_IDENTITY ?? '1';
process.env.MRI_SEED_SAMPLES = process.env.MRI_SEED_SAMPLES ?? '0';
process.env.MRI_ENFORCE_APP_CHECK = process.env.MRI_ENFORCE_APP_CHECK ?? '0';

initializeApp();

const firestore = getFirestore();

async function verifyStudent(idToken: string) {
  const decoded = await getAuth().verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email,
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
  };
}

const appCheckCache = new Map<string, number>();
const APP_CHECK_CACHE_LIMIT = 500;

async function verifyAppCheck(token: string): Promise<void> {
  const key = createHash('sha256').update(token).digest('hex');
  const cachedUntil = appCheckCache.get(key);
  if (cachedUntil && cachedUntil > Date.now()) return;
  const decoded = await getAppCheck().verifyToken(token);
  const expiresAt = decoded.token.exp * 1000;
  if (appCheckCache.size >= APP_CHECK_CACHE_LIMIT) {
    const now = Date.now();
    for (const [entryKey, until] of appCheckCache) {
      if (until <= now) appCheckCache.delete(entryKey);
    }
    if (appCheckCache.size >= APP_CHECK_CACHE_LIMIT) appCheckCache.clear();
  }
  appCheckCache.set(key, Math.min(expiresAt, Date.now() + 30 * 60 * 1000));
}

configureExternalAuth({
  verifyStudent,
  verifyAppCheck,
});

/**
 * Firestore collection storage for the deployed API. The dev Vite API keeps
 * the JSON file store; this adapter is only configured inside Functions.
 */
configureStorage(createFirestoreStorage(firestore));
configureUploadStore(createFirebaseUploadStore());

const httpsOptions: HttpsOptions = {
  region: 'asia-northeast3',
  timeoutSeconds: 120,
  memory: '512MiB',
  maxInstances: 10,
  invoker: 'public',
  // Encrypts each teacher's BYOK Gemini key at rest. AI itself is optional per
  // teacher: without a connected key the app falls back to rules.
  secrets: ['MRI_CREDENTIAL_SECRET'],
};

export const mriApi = onRequest(httpsOptions, async (req, res) => {
  await handleMriApi(req, res);
});

/**
 * Daily retention job: expired session tokens, scans/reports older than 30
 * days, AI usage older than 30 days, and audit logs older than 90 days.
 */
export const cleanupExpired = onSchedule(
  {
    region: 'asia-northeast3',
    schedule: '0 3 * * *',
    timeZone: 'Asia/Seoul',
    timeoutSeconds: 120,
    memory: '256MiB',
  },
  async () => {
    const db = await loadDatabase();
    const removed = pruneExpiredData(db);
    const total = Object.values(removed).reduce((sum, count) => sum + count, 0);
    if (total === 0) {
      console.log('[cleanup] nothing to remove');
      return;
    }
    await saveDatabase(db);
    console.log('[cleanup] removed', removed);
  },
);

/**
 * Optional daily orphan-image cleanup. Disabled by default; enable with
 * MRI_AUTO_CLEANUP_ORPHAN_IMAGES=1 after the manual dry-run workflow is trusted.
 */
export const cleanupOrphanImages = onSchedule(
  {
    region: 'asia-northeast3',
    schedule: '30 3 * * *',
    timeZone: 'Asia/Seoul',
    timeoutSeconds: 120,
    memory: '256MiB',
  },
  async () => {
    if (process.env.MRI_AUTO_CLEANUP_ORPHAN_IMAGES !== '1') {
      console.log('[orphans] disabled');
      return;
    }
    const graceHours = Number(process.env.MRI_ORPHAN_GRACE_HOURS ?? 24);
    const db = await loadDatabase();
    const result = await deleteOrphanImages(db, { graceHours });
    if (result.deleted === 0 && result.failed === 0) {
      console.log('[orphans] nothing to remove');
      return;
    }
    appendAudit(db, {
      action: 'images.auto_cleanup',
      actorUid: 'system',
      actorRole: 'system',
      target: `deleted:${result.deleted};failed:${result.failed}`,
    });
    await saveDatabase(db);
    console.log('[orphans] removed', result);
  },
);
