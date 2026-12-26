import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { AiConnectionStatus } from '../shared/contracts';
import type { AiCredentialRecord, Database } from './store';

const ENC_PREFIX = 'enc:v1:';

function encryptionKey(): Buffer | null {
  const secret = process.env.MRI_CREDENTIAL_SECRET?.trim();
  if (!secret) return null;
  return createHash('sha256').update(secret).digest();
}

/**
 * Stores the API key encrypted at rest when MRI_CREDENTIAL_SECRET is present.
 * Local development without the secret keeps a plain marker so a developer can
 * still try BYOK in `.data/mri.json`; production Functions always bind it.
 */
export function encryptApiKey(apiKey: string): string {
  const key = encryptionKey();
  if (!key) {
    return `plain:${Buffer.from(apiKey, 'utf8').toString('base64')}`;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptApiKey(stored: string): string | null {
  try {
    if (stored.startsWith('plain:')) {
      const decoded = Buffer.from(stored.slice('plain:'.length), 'base64').toString('utf8');
      return decoded || null;
    }
    if (!stored.startsWith(ENC_PREFIX)) return null;
    const key = encryptionKey();
    if (!key) return null;
    const [ivB64, tagB64, dataB64] = stored.slice(ENC_PREFIX.length).split(':');
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8') || null;
  } catch {
    return null;
  }
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

function credentialsOf(db: Database): AiCredentialRecord[] {
  return db.aiCredentials ?? [];
}

function credentialFor(db: Database, teacherUid: string): AiCredentialRecord | undefined {
  return credentialsOf(db).find((item) => item.teacherUid === teacherUid);
}

export function getTeacherApiKey(db: Database, teacherUid: string): string | null {
  const credential = credentialFor(db, teacherUid);
  if (!credential || credential.provider !== 'gemini') return null;
  const apiKey = decryptApiKey(credential.encryptedKey);
  return apiKey && apiKey.trim() ? apiKey : null;
}

export function saveTeacherApiKey(
  db: Database,
  teacherUid: string,
  apiKey: string,
  nowIso: string,
): AiCredentialRecord {
  const key = apiKey.trim();
  const existing = credentialFor(db, teacherUid);
  const record: AiCredentialRecord = {
    teacherUid,
    provider: 'gemini',
    encryptedKey: encryptApiKey(key),
    keyHint: maskApiKey(key),
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  if (existing) {
    Object.assign(existing, record);
  } else {
    if (!Array.isArray(db.aiCredentials)) db.aiCredentials = [];
    db.aiCredentials.push(record);
  }
  return record;
}

export function removeTeacherApiKey(db: Database, teacherUid: string): boolean {
  const before = credentialsOf(db).length;
  db.aiCredentials = credentialsOf(db).filter((item) => item.teacherUid !== teacherUid);
  return db.aiCredentials.length !== before;
}

export function aiConnectionStatus(
  db: Database,
  teacherUid: string,
  model: string,
): AiConnectionStatus {
  const credential = credentialFor(db, teacherUid);
  if (!credential || credential.provider !== 'gemini') {
    return { provider: 'gemini', model, connected: false, keyHint: null, updatedAt: null };
  }
  const usable = Boolean(getTeacherApiKey(db, teacherUid));
  return {
    provider: 'gemini',
    model,
    connected: usable,
    keyHint: usable ? credential.keyHint : null,
    updatedAt: usable ? credential.updatedAt : null,
  };
}
