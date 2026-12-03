import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { UploadObject } from '../shared/contracts';

export interface UploadFile {
  buffer: Buffer;
  contentType: string;
}

export interface UploadStore {
  put(input: UploadFile & { id: string; filename: string }): Promise<{ url: string }>;
  get?(id: string): Promise<UploadFile | null>;
  list?(): Promise<UploadObject[]>;
  delete?(name: string): Promise<boolean>;
}

export class UploadListUnsupportedError extends Error {
  constructor() {
    super('UPLOAD_LIST_UNSUPPORTED');
    this.name = 'UploadListUnsupportedError';
  }
}

const CONTENT_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const UPLOAD_DIR = process.env.MRI_UPLOAD_DIR
  ? path.resolve(process.env.MRI_UPLOAD_DIR)
  : path.join(process.cwd(), '.data', 'uploads');

function extensionFor(contentType: string): string {
  return CONTENT_EXTENSIONS[contentType.toLowerCase()] ?? 'bin';
}

const localStore: UploadStore = {
  async put({ id, buffer, contentType }) {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const filename = `${id}.${extensionFor(contentType)}`;
    await fs.writeFile(path.join(UPLOAD_DIR, filename), buffer);
    return { url: `/api/uploads/${filename}` };
  },
  async get(id) {
    if (!/^[A-Za-z0-9._-]+$/.test(id)) return null;
    const extension = path.extname(id).slice(1).toLowerCase();
    try {
      const buffer = await fs.readFile(path.join(UPLOAD_DIR, id));
      return {
        buffer,
        contentType: EXTENSION_CONTENT_TYPES[extension] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  },
  async list() {
    try {
      const entries = await fs.readdir(UPLOAD_DIR, { withFileTypes: true });
      const objects: UploadObject[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !/^[A-Za-z0-9._-]+$/.test(entry.name)) continue;
        const stat = await fs.stat(path.join(UPLOAD_DIR, entry.name));
        objects.push({
          name: entry.name,
          size: stat.size,
          createdAt: (stat.birthtime ?? stat.mtime).toISOString(),
        });
      }
      return objects;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  },
  async delete(name) {
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return false;
    try {
      await fs.unlink(path.join(UPLOAD_DIR, name));
      return true;
    } catch {
      return false;
    }
  },
};

let store: UploadStore = localStore;

export function configureUploadStore(next: UploadStore | null): void {
  store = next ?? localStore;
}

export function uploadContentType(value: string): string | null {
  const normalized = value.toLowerCase();
  return CONTENT_EXTENSIONS[normalized] ? normalized : null;
}

export function sniffImageContentType(buffer: Buffer): string | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function saveUpload(input: {
  buffer: Buffer;
  contentType: string;
  filename: string;
}): Promise<{ id: string; url: string }> {
  const id = `up_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
  const saved = await store.put({
    id,
    buffer: input.buffer,
    contentType: input.contentType,
    filename: input.filename,
  });
  return { id, url: saved.url };
}

export async function readUpload(name: string): Promise<UploadFile | null> {
  if (!store.get) return null;
  return store.get(name);
}

export async function listUploads(): Promise<UploadObject[]> {
  if (!store.list) throw new UploadListUnsupportedError();
  return store.list();
}

export async function deleteUpload(name: string): Promise<boolean> {
  if (!store.delete) return false;
  return store.delete(name);
}

/**
 * Converts a problem media URL into the storage object name used by `list()`.
 * - Local: `/api/uploads/up_x.png` -> `up_x.png`
 * - Firebase: download URL -> `problem-media/up_x`
 * External https images return null and are never cleanup candidates.
 */
export function uploadReferenceFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('/api/uploads/')) {
    const name = path.basename(trimmed);
    return /^[A-Za-z0-9._-]+$/.test(name) ? name : null;
  }
  if (!/^https:\/\/firebasestorage\.googleapis\.com\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    const marker = '/o/';
    const index = parsed.pathname.indexOf(marker);
    if (index < 0) return null;
    const decoded = decodeURIComponent(parsed.pathname.slice(index + marker.length));
    return decoded.startsWith('problem-media/') ? decoded : null;
  } catch {
    return null;
  }
}

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const MAX_UPLOAD_BODY_BYTES = 6 * 1024 * 1024;
