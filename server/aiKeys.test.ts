import { afterEach, describe, expect, it } from 'vitest';
import type { Database } from './store';
import {
  aiConnectionStatus,
  decryptApiKey,
  encryptApiKey,
  getTeacherApiKey,
  maskApiKey,
  removeTeacherApiKey,
  saveTeacherApiKey,
} from './aiKeys';

const NOW = '2026-12-20T03:00:00.000Z';

function emptyDb(): Database {
  return {
    version: 1,
    classrooms: [],
    teachers: [],
    students: [],
    tokens: {},
    problems: [],
    answerKeys: {},
    sessions: [],
    reports: [],
    aiUsage: [],
    aiCredentials: [],
    auditLogs: [],
    evalLabels: [],
    caseCounter: 1,
    createdAt: NOW,
  };
}

afterEach(() => {
  delete process.env.MRI_CREDENTIAL_SECRET;
});

describe('teacher BYOK credentials', () => {
  it('encrypts and decrypts a Gemini key with the server secret', () => {
    process.env.MRI_CREDENTIAL_SECRET = 'test-credential-secret';
    const stored = encryptApiKey('AIza-test-key-1234');
    expect(stored.startsWith('enc:v1:')).toBe(true);
    expect(stored).not.toContain('AIza-test-key-1234');
    expect(decryptApiKey(stored)).toBe('AIza-test-key-1234');

    process.env.MRI_CREDENTIAL_SECRET = 'another-secret';
    expect(decryptApiKey(stored)).toBeNull();
  });

  it('saves, replaces, masks and removes a teacher key', () => {
    process.env.MRI_CREDENTIAL_SECRET = 'test-credential-secret';
    const db = emptyDb();

    saveTeacherApiKey(db, 'teacher-1', 'AIza-first-key-0001', NOW);
    expect(getTeacherApiKey(db, 'teacher-1')).toBe('AIza-first-key-0001');
    expect(db.aiCredentials).toHaveLength(1);
    expect(db.aiCredentials[0].encryptedKey).not.toContain('AIza-first-key-0001');
    expect(maskApiKey('AIza-first-key-0001')).toBe('••••0001');

    const status = aiConnectionStatus(db, 'teacher-1', 'gemini-3.5-flash-lite');
    expect(status).toEqual({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      connected: true,
      keyHint: '••••0001',
      updatedAt: NOW,
    });

    saveTeacherApiKey(db, 'teacher-1', 'AIza-second-key-9999', '2026-12-21T00:00:00.000Z');
    expect(db.aiCredentials).toHaveLength(1);
    expect(getTeacherApiKey(db, 'teacher-1')).toBe('AIza-second-key-9999');
    expect(db.aiCredentials[0].createdAt).toBe(NOW);
    expect(db.aiCredentials[0].updatedAt).toBe('2026-12-21T00:00:00.000Z');

    expect(removeTeacherApiKey(db, 'teacher-1')).toBe(true);
    expect(removeTeacherApiKey(db, 'teacher-1')).toBe(false);
    expect(getTeacherApiKey(db, 'teacher-1')).toBeNull();
    expect(aiConnectionStatus(db, 'teacher-1', 'gemini-3.5-flash-lite').connected).toBe(false);
  });
});
