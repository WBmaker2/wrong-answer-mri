import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  Classroom,
  DiagnosticSession,
  MRIReport,
  Problem,
  ProblemAnswerKey,
  StudentProfile,
  Subject,
  TeacherEvalLabel,
  TeacherProfile,
} from '../shared/contracts';
import { SEED_ANSWER_KEYS, SEED_PROBLEMS } from './seed/problems';
import { buildSampleData, SEED_CLASSROOMS, SEED_TEACHER } from './seed/samples';

export interface AiUsageRecord {
  id: string;
  date: string;
  uid: string;
  role: 'student' | 'teacher';
  task: string;
  subject?: Subject;
  classroomCode?: string;
  sessionId?: string;
  /** BYOK 키를 연결한 교사 계정입니다. 교사별 사용량·한도 계산에 씁니다. */
  aiKeyOwnerUid?: string;
  outcome?: 'accepted' | 'rejected';
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalLatencyMs?: number;
  createdAt: string;
}

/**
 * 교사별 BYOK 자격 증명입니다. API 응답으로는 원문을 내보내지 않고
 * AiConnectionStatus의 keyHint만 노출합니다.
 */
export interface AiCredentialRecord {
  teacherUid: string;
  provider: 'gemini';
  encryptedKey: string;
  keyHint: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  actorUid: string;
  actorRole: 'student' | 'teacher' | 'system';
  target: string;
  createdAt: string;
}

export interface TokenRecord {
  role: 'student' | 'teacher';
  uid: string;
  createdAt: string;
  /** 30일 세션 만료 시각입니다. 기존 토큰은 createdAt 기준으로 계산합니다. */
  expiresAt?: string;
  /** 교사 토큰을 발급한 로그인 방식입니다. 배포 환경은 google만 인정합니다. */
  authMethod?: TeacherAuthMethod;
}

export type TeacherAuthMethod = 'google' | 'code';

export const SESSION_TTL_DAYS = 30;
export const AUDIT_LOG_TTL_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Database {
  version: 1;
  classrooms: Classroom[];
  teachers: TeacherProfile[];
  students: StudentProfile[];
  tokens: Record<string, TokenRecord>;
  problems: Problem[];
  answerKeys: Record<string, ProblemAnswerKey>;
  sessions: DiagnosticSession[];
  reports: MRIReport[];
  aiUsage: AiUsageRecord[];
  aiCredentials: AiCredentialRecord[];
  auditLogs: AuditLog[];
  evalLabels: TeacherEvalLabel[];
  caseCounter: number;
  createdAt: string;
}

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'mri.json');

export interface StorageAdapter {
  read(): Promise<Partial<Database> | null>;
  write(db: Database): Promise<void>;
  /** Optional TTL for multi-instance stores such as Firestore. */
  cacheTtlMs?: number;
}

let adapter: StorageAdapter | null = null;
let cache: Database | null = null;
let cacheAt = 0;
let writeQueue: Promise<void> = Promise.resolve();

export function configureStorage(next: StorageAdapter): void {
  adapter = next;
  cache = null;
  cacheAt = 0;
}

export function storageIsExternal(): boolean {
  return adapter !== null;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function buildSeed(): Database {
  const withSamples = process.env.MRI_SEED_SAMPLES !== '0';
  const samples = withSamples
    ? buildSampleData(SEED_PROBLEMS)
    : { students: [], sessions: [], reports: [] };
  return {
    version: 1,
    classrooms: SEED_CLASSROOMS.map((classroom) => ({ ...classroom })),
    teachers: [{ ...SEED_TEACHER }],
    students: samples.students,
    tokens: {},
    problems: SEED_PROBLEMS.map((problem) => ({ ...problem })),
    answerKeys: { ...SEED_ANSWER_KEYS },
    sessions: samples.sessions,
    reports: samples.reports,
    aiUsage: [],
    aiCredentials: [],
    auditLogs: [],
    evalLabels: [],
    caseCounter: 9,
    createdAt: nowIso(),
  };
}

function normalize(raw: Partial<Database> | null): Database {
  const seed = buildSeed();
  if (!raw || raw.version !== 1) return seed;

  const rawProblems = Array.isArray(raw.problems) ? raw.problems : seed.problems;
  const rawAnswerKeys =
    raw.answerKeys && typeof raw.answerKeys === 'object' ? raw.answerKeys : seed.answerKeys;

  // The local JSON store predates newer seed problems. Append only missing seed
  // entries so a developer keeps teacher edits and existing scans. External
  // stores (Firestore) are seeded explicitly and must not receive demo rows.
  const mergedProblems = [...rawProblems];
  const mergedAnswerKeys: Record<string, ProblemAnswerKey> = { ...rawAnswerKeys };
  if (!adapter) {
    const existingIds = new Set(rawProblems.map((problem) => problem.id));
    for (const problem of seed.problems) {
      if (existingIds.has(problem.id)) continue;
      mergedProblems.push({ ...problem });
      const answerKey = seed.answerKeys[problem.id];
      if (answerKey) mergedAnswerKeys[problem.id] = { ...answerKey };
    }
  }

  return {
    ...seed,
    ...raw,
    classrooms: Array.isArray(raw.classrooms) ? raw.classrooms : seed.classrooms,
    teachers: Array.isArray(raw.teachers) ? raw.teachers : seed.teachers,
    students: Array.isArray(raw.students) ? raw.students : [],
    tokens: raw.tokens && typeof raw.tokens === 'object' ? raw.tokens : {},
    problems: mergedProblems,
    answerKeys: mergedAnswerKeys,
    sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
    reports: Array.isArray(raw.reports) ? raw.reports : [],
    aiUsage: Array.isArray(raw.aiUsage) ? raw.aiUsage : [],
    aiCredentials: Array.isArray(raw.aiCredentials) ? raw.aiCredentials : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    evalLabels: Array.isArray(raw.evalLabels) ? raw.evalLabels : [],
    caseCounter: typeof raw.caseCounter === 'number' ? raw.caseCounter : seed.caseCounter,
  };
}

export async function loadDatabase(): Promise<Database> {
  if (adapter) {
    const ttl = adapter.cacheTtlMs ?? 0;
    if (cache && (!ttl || Date.now() - cacheAt < ttl)) return cache;
    const raw = await adapter.read();
    cache = normalize(raw);
    cacheAt = Date.now();
    if (!raw) await saveDatabase(cache);
    return cache;
  }

  if (cache) return cache;
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    cache = normalize(JSON.parse(raw) as Partial<Database>);
    cacheAt = Date.now();
    return cache;
  } catch {
    cache = buildSeed();
    await saveDatabase(cache);
    return cache;
  }
}

async function persist(db: Database): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
  await fs.rename(tmp, DATA_FILE);
}

export async function saveDatabase(db: Database): Promise<void> {
  cache = db;
  cacheAt = Date.now();
  writeQueue = writeQueue
    .then(() => (adapter ? adapter.write(db) : persist(db)))
    .catch((error) => {
      console.error('[mri-api] failed to persist database', error);
    });
  await writeQueue;
}

export async function resetDatabase(): Promise<Database> {
  const db = buildSeed();
  await saveDatabase(db);
  return db;
}

export function tokenExpiryMs(record: TokenRecord): number {
  if (record.expiresAt) {
    const explicit = Date.parse(record.expiresAt);
    if (Number.isFinite(explicit)) return explicit;
  }
  const created = Date.parse(record.createdAt);
  return Number.isFinite(created) ? created + SESSION_TTL_DAYS * DAY_MS : 0;
}

export function isTokenExpired(record: TokenRecord, now = Date.now()): boolean {
  return tokenExpiryMs(record) <= now;
}

export function issueToken(
  db: Database,
  role: 'student' | 'teacher',
  accountUid: string,
  authMethod?: TeacherAuthMethod,
): string {
  const token = `tok_${role}_${randomUUID().replace(/-/g, '')}`;
  const createdAt = nowIso();
  db.tokens[token] = {
    role,
    uid: accountUid,
    createdAt,
    expiresAt: new Date(Date.parse(createdAt) + SESSION_TTL_DAYS * DAY_MS).toISOString(),
    ...(authMethod ? { authMethod } : {}),
  };
  const accountTokens = Object.entries(db.tokens)
    .filter(([, value]) => value.uid === accountUid)
    .sort(([, a], [, b]) => b.createdAt.localeCompare(a.createdAt));
  for (const [oldToken] of accountTokens.slice(20)) delete db.tokens[oldToken];
  return token;
}

export function resolveToken(
  db: Database,
  token: string | undefined,
  role: 'student' | 'teacher',
): TokenRecord | null {
  if (!token) return null;
  const record = db.tokens[token];
  if (!record || record.role !== role) return null;
  if (isTokenExpired(record)) return null;
  return record;
}

function olderThan(iso: string | undefined, cutoffMs: number): boolean {
  if (!iso) return false;
  const time = Date.parse(iso);
  return Number.isFinite(time) && time < cutoffMs;
}

export interface PruneResult {
  tokens: number;
  sessions: number;
  reports: number;
  aiUsage: number;
  auditLogs: number;
}

/**
 * Removes expired sessions and student data older than the retention window.
 * The scheduled Functions job calls this once a day; tests call it directly.
 */
export function pruneExpiredData(db: Database, now = new Date()): PruneResult {
  const nowMs = now.getTime();
  const dataCutoff = nowMs - SESSION_TTL_DAYS * DAY_MS;
  const auditCutoff = nowMs - AUDIT_LOG_TTL_DAYS * DAY_MS;

  let tokens = 0;
  for (const [token, record] of Object.entries(db.tokens)) {
    if (isTokenExpired(record, nowMs)) {
      delete db.tokens[token];
      tokens += 1;
    }
  }

  const removedSessionIds = new Set<string>();
  const sessionsBefore = db.sessions.length;
  db.sessions = db.sessions.filter((session) => {
    if (olderThan(session.createdAt, dataCutoff)) {
      removedSessionIds.add(session.id);
      return false;
    }
    return true;
  });

  const remainingSessionIds = new Set(db.sessions.map((session) => session.id));
  const reportsBefore = db.reports.length;
  db.reports = db.reports.filter((report) => {
    if (removedSessionIds.has(report.sessionId)) return false;
    if (!remainingSessionIds.has(report.sessionId)) return false;
    return !olderThan(report.createdAt, dataCutoff);
  });

  const usageBefore = db.aiUsage.length;
  db.aiUsage = db.aiUsage.filter((item) => !olderThan(item.createdAt, dataCutoff));

  const auditBefore = db.auditLogs.length;
  db.auditLogs = db.auditLogs.filter((item) => !olderThan(item.createdAt, auditCutoff));

  return {
    tokens,
    sessions: sessionsBefore - db.sessions.length,
    reports: reportsBefore - db.reports.length,
    aiUsage: usageBefore - db.aiUsage.length,
    auditLogs: auditBefore - db.auditLogs.length,
  };
}

export function appendAudit(
  db: Database,
  entry: Omit<AuditLog, 'id' | 'createdAt'>,
): void {
  db.auditLogs.unshift({ ...entry, id: newId('audit_'), createdAt: nowIso() });
  db.auditLogs = db.auditLogs.slice(0, 500);
}

export function recordAiUsage(
  db: Database,
  entry: Omit<AiUsageRecord, 'id' | 'createdAt' | 'date'>,
): void {
  const date = nowIso().slice(0, 10);
  const outcome = entry.outcome ?? 'accepted';
  const existing = db.aiUsage.find(
    (item) =>
      item.date === date &&
      item.uid === entry.uid &&
      item.task === entry.task &&
      item.subject === entry.subject &&
      item.classroomCode === entry.classroomCode &&
      (item.aiKeyOwnerUid ?? '') === (entry.aiKeyOwnerUid ?? '') &&
      (item.outcome ?? 'accepted') === outcome,
  );
  if (existing) {
    existing.calls += entry.calls;
    existing.inputTokens += entry.inputTokens;
    existing.outputTokens += entry.outputTokens;
    existing.totalLatencyMs = (existing.totalLatencyMs ?? 0) + (entry.totalLatencyMs ?? 0);
    return;
  }
  db.aiUsage.unshift({
    ...entry,
    outcome,
    id: newId('ai_'),
    date,
    createdAt: nowIso(),
  });
  db.aiUsage = db.aiUsage.slice(0, 1000);
}

export function nextCaseNumber(db: Database): number {
  const next = db.caseCounter;
  db.caseCounter += 1;
  return next;
}

export function findStudent(db: Database, uid: string): StudentProfile | undefined {
  return db.students.find((student) => student.uid === uid);
}

export function findClassroom(db: Database, code: string): Classroom | undefined {
  return db.classrooms.find((classroom) => classroom.code === code);
}

export function findTeacher(db: Database, uid: string): TeacherProfile | undefined {
  return db.teachers.find((teacher) => teacher.uid === uid);
}

export function findSession(db: Database, id: string): DiagnosticSession | undefined {
  return db.sessions.find((session) => session.id === id);
}

export function findReport(db: Database, id: string | undefined): MRIReport | undefined {
  if (!id) return undefined;
  return db.reports.find((report) => report.reportId === id);
}

export function findProblem(db: Database, id: string): Problem | undefined {
  return db.problems.find((problem) => problem.id === id);
}

export function teacherOwnsClassroom(
  db: Database,
  teacher: TeacherProfile,
  classroomCode: string,
): boolean {
  return (
    teacher.classroomCodes.includes(classroomCode) &&
    db.classrooms.some(
      (classroom) => classroom.code === classroomCode && classroom.teacherId === teacher.uid,
    )
  );
}

export { DATA_FILE };
