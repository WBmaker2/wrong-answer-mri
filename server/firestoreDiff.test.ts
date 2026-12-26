import { describe, expect, it } from 'vitest';
import type { Database } from './store';
import { diffDatabase } from './firestoreDiff';
import { SEED_ANSWER_KEYS, SEED_PROBLEMS } from './seed/problems';
import { SEED_CLASSROOMS, SEED_TEACHER } from './seed/samples';

const CREATED = '2026-12-03T00:00:00.000Z';

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function baseDatabase(): Database {
  return {
    version: 1,
    classrooms: SEED_CLASSROOMS.map((item) => ({ ...item })),
    teachers: [{ ...SEED_TEACHER }],
    students: [],
    tokens: {},
    problems: SEED_PROBLEMS.map((item) => ({ ...item })),
    answerKeys: clone(SEED_ANSWER_KEYS),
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

describe('firestore diff', () => {
  it('writes every seed document when Firestore is empty', () => {
    const diff = diffDatabase(null, baseDatabase());
    expect(diff.sets.filter((item) => item.collection === 'classrooms')).toHaveLength(4);
    expect(diff.sets.filter((item) => item.collection === 'teachers')).toHaveLength(1);
    expect(diff.sets.filter((item) => item.collection === 'problems')).toHaveLength(62);
    expect(diff.sets.filter((item) => item.collection === 'problemAnswers')).toHaveLength(62);
    expect(diff.meta).toEqual({ version: 1, caseCounter: 1, createdAt: CREATED });
  });

  it('writes only a new token and metadata when a token is issued', () => {
    const previous = baseDatabase();
    const next = clone(previous);
    next.tokens.tok_test = {
      role: 'teacher',
      uid: SEED_TEACHER.uid,
      createdAt: CREATED,
    };
    next.caseCounter = 2;

    const diff = diffDatabase(previous, next);
    expect(diff.sets).toHaveLength(1);
    expect(diff.sets[0]).toMatchObject({ collection: 'tokens', id: 'tok_test' });
    expect(diff.deletes).toHaveLength(0);
    expect(diff.meta?.caseCounter).toBe(2);
  });

  it('deletes documents that disappeared from the snapshot', () => {
    const previous = baseDatabase();
    const next = clone(previous);
    next.problems = next.problems.filter((item) => item.id !== 'frac-compare-01');

    const diff = diffDatabase(previous, next);
    expect(diff.deletes).toContainEqual({
      collection: 'problems',
      id: 'frac-compare-01',
    });
    expect(diff.sets.some((item) => item.id === 'frac-compare-01')).toBe(false);
  });

  it('returns an empty diff for an unchanged snapshot', () => {
    const previous = baseDatabase();
    const diff = diffDatabase(previous, clone(previous));
    expect(diff.sets).toHaveLength(0);
    expect(diff.deletes).toHaveLength(0);
    expect(diff.meta).toBeNull();
  });

  it('writes a teacher document when only the name changed', () => {
    const previous = baseDatabase();
    const next = clone(previous);
    next.teachers[0].name = '바뀐 선생님';

    const diff = diffDatabase(previous, next);
    expect(diff.sets).toHaveLength(1);
    expect(diff.sets[0]).toMatchObject({
      collection: 'teachers',
      id: SEED_TEACHER.uid,
    });
    expect(diff.meta).toBeNull();
  });
});
