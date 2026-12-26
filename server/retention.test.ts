import { describe, expect, it } from 'vitest';
import {
  SESSION_TTL_DAYS,
  issueToken,
  pruneExpiredData,
  resolveToken,
  type Database,
} from './store';

const DAY_MS = 24 * 60 * 60 * 1000;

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
    createdAt: new Date().toISOString(),
  };
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

describe('session expiry and retention', () => {
  it('issues a token with a 30-day expiry and resolves it', () => {
    const db = emptyDb();
    const token = issueToken(db, 'student', 'stu_1');
    const record = db.tokens[token];

    expect(record).toBeTruthy();
    expect(record.expiresAt).toBeTruthy();
    expect(Date.parse(record.expiresAt!) - Date.parse(record.createdAt)).toBe(
      SESSION_TTL_DAYS * DAY_MS,
    );
    expect(resolveToken(db, token, 'student')?.uid).toBe('stu_1');
    expect(resolveToken(db, token, 'teacher')).toBeNull();
  });

  it('rejects an expired token and an old legacy token', () => {
    const db = emptyDb();
    const token = issueToken(db, 'teacher', 'teacher_1');
    db.tokens[token].expiresAt = daysAgo(1);
    expect(resolveToken(db, token, 'teacher')).toBeNull();

    db.tokens.legacy = { role: 'student', uid: 'stu_legacy', createdAt: daysAgo(31) };
    expect(resolveToken(db, 'legacy', 'student')).toBeNull();

    db.tokens.recent = { role: 'student', uid: 'stu_recent', createdAt: daysAgo(1) };
    expect(resolveToken(db, 'recent', 'student')?.uid).toBe('stu_recent');
  });

  it('prunes expired tokens and data outside the retention window', () => {
    const db = emptyDb();
    const fresh = issueToken(db, 'student', 'stu_fresh');
    db.tokens.expired = {
      role: 'student',
      uid: 'stu_old',
      createdAt: daysAgo(31),
      expiresAt: daysAgo(1),
    };

    db.sessions = [
      { id: 'session_old', createdAt: daysAgo(31) } as Database['sessions'][number],
      { id: 'session_new', createdAt: daysAgo(1) } as Database['sessions'][number],
    ];
    db.reports = [
      { reportId: 'report_old', sessionId: 'session_old', createdAt: daysAgo(31) } as Database['reports'][number],
      { reportId: 'report_new', sessionId: 'session_new', createdAt: daysAgo(1) } as Database['reports'][number],
      { reportId: 'report_orphan', sessionId: 'session_old', createdAt: daysAgo(1) } as Database['reports'][number],
      { reportId: 'report_missing', sessionId: 'session_missing', createdAt: daysAgo(1) } as Database['reports'][number],
    ];
    db.aiUsage = [
      { id: 'usage_old', createdAt: daysAgo(31) } as Database['aiUsage'][number],
      { id: 'usage_new', createdAt: daysAgo(1) } as Database['aiUsage'][number],
    ];
    db.auditLogs = [
      { id: 'audit_old', createdAt: daysAgo(91) } as Database['auditLogs'][number],
      { id: 'audit_new', createdAt: daysAgo(1) } as Database['auditLogs'][number],
    ];

    const removed = pruneExpiredData(db);

    expect(removed).toEqual({
      tokens: 1,
      sessions: 1,
      reports: 3,
      aiUsage: 1,
      auditLogs: 1,
    });
    expect(db.tokens[fresh]).toBeTruthy();
    expect(db.sessions.map((session) => session.id)).toEqual(['session_new']);
    expect(db.reports.map((report) => report.reportId)).toEqual(['report_new']);
    expect(db.aiUsage.map((item) => item.id)).toEqual(['usage_new']);
    expect(db.auditLogs.map((item) => item.id)).toEqual(['audit_new']);
  });
});
