import { randomUUID } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import type { UploadObject } from './generated/shared/contracts';
import type { UploadStore } from './generated/server/uploads';

/**
 * Firebase Storage adapter for deployed problem images.
 *
 * Objects live under `problem-media/` and are read through a download-token
 * URL. The browser never writes to Storage directly; the API validates and
 * stores the bytes with the Admin SDK.
 */
export function createFirebaseUploadStore(): UploadStore {
  const bucketName =
    process.env.MRI_STORAGE_BUCKET ||
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.VITE_FIREBASE_STORAGE_BUCKET ||
    undefined;
  return {
    async put({ id, buffer, contentType }) {
      const bucket = getStorage().bucket(bucketName);
      const objectPath = `problem-media/${id}`;
      const token = randomUUID();
      await bucket.file(objectPath).save(buffer, {
        resumable: false,
        metadata: {
          contentType,
          cacheControl: 'public, max-age=31536000, immutable',
          metadata: {
            firebaseStorageDownloadTokens: token,
          },
        },
      });
      const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
        objectPath,
      )}?alt=media&token=${token}`;
      return { url };
    },
    async list() {
      const bucket = getStorage().bucket(bucketName);
      const [files] = await bucket.getFiles({ prefix: 'problem-media/' });
      const objects: UploadObject[] = [];
      for (const file of files) {
        if (!file.name.startsWith('problem-media/')) continue;
        const [metadata] = await file.getMetadata();
        objects.push({
          name: file.name,
          size: Number(metadata.size ?? 0),
          createdAt:
            typeof metadata.timeCreated === 'string'
              ? metadata.timeCreated
              : typeof metadata.updated === 'string'
                ? metadata.updated
                : new Date().toISOString(),
        });
      }
      return objects;
    },
    async delete(name) {
      if (!name.startsWith('problem-media/')) return false;
      try {
        await getStorage().bucket(bucketName).file(name).delete({ ignoreNotFound: true });
        return true;
      } catch {
        return false;
      }
    },
  };
}
