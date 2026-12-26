import { afterEach, describe, expect, it } from 'vitest';
import type { UploadObject } from '../shared/contracts';
import type { Database } from './store';
import { configureUploadStore } from './uploads';
import { deleteOrphanImages, previewOrphanImages } from './imageCleanup';
import { uploadReferenceFromUrl } from './uploads';

const CREATED = '2026-12-01T00:00:00.000Z';
const NOW = new Date('2026-12-03T12:00:00.000Z');

function db(): Database {
  return {
    version: 1,
    classrooms: [],
    teachers: [],
    students: [],
    tokens: {},
    problems: [
      {
        id: 'prob_used',
        teacherId: 'teacher-kim',
        subject: 'science',
        grade: 5,
        unit: '식물의 생활',
        text: '그림에서 식물이 자라는 데 필요한 것을 고르세요.',
        media: {
          type: 'image',
          url: '/api/uploads/used.png',
        },
        kind: 'choice',
        conceptTags: ['science-plant'],
        difficulty: 1,
        status: 'published',
        assignedClassrooms: ['MRI-5-2'],
        createdAt: CREATED,
        updatedAt: CREATED,
      },
      {
        id: 'prob_firebase',
        teacherId: 'teacher-kim',
        subject: 'social',
        grade: 5,
        unit: '자료 해석',
        text: '그래프에서 가장 많은 계절을 고르세요.',
        media: {
          type: 'image',
          url: `https://firebasestorage.googleapis.com/v0/b/demo.firebasestorage.app/o/${encodeURIComponent(
            'problem-media/firebase-used',
          )}?alt=media&token=test`,
        },
        kind: 'short',
        conceptTags: ['social-data'],
        difficulty: 1,
        status: 'draft',
        assignedClassrooms: [],
        createdAt: CREATED,
        updatedAt: CREATED,
      },
    ],
    answerKeys: {},
    sessions: [],
    reports: [],
    aiUsage: [],
    aiCredentials: [],
    auditLogs: [],
    evalLabels: [],
    caseCounter: 1,
    createdAt: CREATED,
  };
}

let files: UploadObject[] = [];

function installStore() {
  files = [
    { name: 'used.png', size: 100, createdAt: '2026-11-01T00:00:00.000Z' },
    { name: 'problem-media/firebase-used', size: 200, createdAt: '2026-11-02T00:00:00.000Z' },
    { name: 'old-orphan.png', size: 300, createdAt: '2026-12-01T00:00:00.000Z' },
    { name: 'recent-orphan.png', size: 400, createdAt: '2026-12-03T10:00:00.000Z' },
  ];
  configureUploadStore({
    put: async () => ({ url: '/api/uploads/new.png' }),
    list: async () => files.map((file) => ({ ...file })),
    delete: async (name) => {
      const before = files.length;
      files = files.filter((file) => file.name !== name);
      return files.length < before;
    },
  });
}

afterEach(() => {
  configureUploadStore(null);
});

describe('orphan image cleanup', () => {
  it('extracts local and Firebase object references', () => {
    expect(uploadReferenceFromUrl('/api/uploads/up_123.png')).toBe('up_123.png');
    expect(
      uploadReferenceFromUrl(
        `https://firebasestorage.googleapis.com/v0/b/demo.firebasestorage.app/o/${encodeURIComponent(
          'problem-media/up_456',
        )}?alt=media&token=test`,
      ),
    ).toBe('problem-media/up_456');
    expect(uploadReferenceFromUrl('https://example.com/photo.png')).toBeNull();
  });

  it('excludes referenced and recently uploaded files from candidates', async () => {
    installStore();
    const preview = await previewOrphanImages(db(), { graceHours: 24, now: NOW });
    expect(preview.totalUploads).toBe(4);
    expect(preview.referencedUploads).toBe(2);
    expect(preview.orphanUploads).toBe(2);
    expect(preview.recentProtected).toBe(1);
    expect(preview.candidates).toEqual([
      {
        name: 'old-orphan.png',
        size: 300,
        createdAt: '2026-12-01T00:00:00.000Z',
        ageHours: 60,
      },
    ]);
  });

  it('deletes only the previewed old orphan', async () => {
    installStore();
    const result = await deleteOrphanImages(db(), { graceHours: 24, now: NOW });
    expect(result).toEqual({ deleted: 1, failed: 0, failedNames: [] });
    expect(files.map((file) => file.name)).toEqual([
      'used.png',
      'problem-media/firebase-used',
      'recent-orphan.png',
    ]);
  });

  it('keeps everything when the grace period is longer', async () => {
    installStore();
    const preview = await previewOrphanImages(db(), { graceHours: 72, now: NOW });
    expect(preview.candidates).toHaveLength(0);
    expect(preview.recentProtected).toBe(2);
  });
});
