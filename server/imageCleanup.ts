import type {
  ImageCleanupPreview,
  ImageCleanupResult,
  OrphanImageInfo,
} from '../shared/contracts';
import type { Database } from './store';
import { deleteUpload, listUploads, uploadReferenceFromUrl } from './uploads';

const DEFAULT_GRACE_HOURS = 24;
const MIN_GRACE_HOURS = 1;
const MAX_GRACE_HOURS = 24 * 30;

export interface ImageCleanupOptions {
  graceHours?: number;
  now?: Date;
}

function normalizeGraceHours(value: number | undefined): number {
  if (!Number.isFinite(value ?? NaN)) return DEFAULT_GRACE_HOURS;
  return Math.min(MAX_GRACE_HOURS, Math.max(MIN_GRACE_HOURS, Math.floor(value!)));
}

export async function previewOrphanImages(
  db: Database,
  options: ImageCleanupOptions = {},
): Promise<ImageCleanupPreview> {
  const graceHours = normalizeGraceHours(options.graceHours);
  const now = options.now ?? new Date();
  const objects = await listUploads();

  const referencedNames = new Set<string>();
  for (const problem of db.problems) {
    const reference = uploadReferenceFromUrl(problem.media?.url);
    if (reference) referencedNames.add(reference);
  }

  const candidates: OrphanImageInfo[] = [];
  let referencedUploads = 0;
  let recentProtected = 0;
  for (const object of objects) {
    if (referencedNames.has(object.name)) {
      referencedUploads += 1;
      continue;
    }
    const created = Date.parse(object.createdAt);
    const ageMs = Number.isFinite(created) ? Math.max(0, now.getTime() - created) : 0;
    const ageHours = Math.floor(ageMs / (60 * 60 * 1000));
    if (ageHours < graceHours) {
      recentProtected += 1;
      continue;
    }
    candidates.push({
      name: object.name,
      size: object.size,
      createdAt: object.createdAt,
      ageHours,
    });
  }

  candidates.sort((a, b) => b.ageHours - a.ageHours || a.name.localeCompare(b.name));
  return {
    generatedAt: now.toISOString(),
    graceHours,
    totalUploads: objects.length,
    referencedUploads,
    orphanUploads: objects.length - referencedUploads,
    recentProtected,
    candidates,
  };
}

export async function deleteOrphanImages(
  db: Database,
  options: ImageCleanupOptions = {},
): Promise<ImageCleanupResult> {
  const preview = await previewOrphanImages(db, options);
  let deleted = 0;
  const failedNames: string[] = [];
  for (const candidate of preview.candidates) {
    const success = await deleteUpload(candidate.name);
    if (success) deleted += 1;
    else failedNames.push(candidate.name);
  }
  return {
    deleted,
    failed: failedNames.length,
    failedNames,
  };
}
