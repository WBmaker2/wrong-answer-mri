import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type {
  Classroom,
  DiagnosticSession,
  DiagnosticTurn,
  ErrorType,
  EvalSubject,
  MRIReport,
  OmiReply,
  Problem,
  ProblemAnswerKey,
  ProblemExport,
  ProblemWithKey,
  RetestState,
  SessionSummary,
  StudentBootstrap,
  StudentProfile,
  TeacherAiKeyResponse,
  TeacherBootstrap,
  TeacherEvalExport,
  TeacherEvalExportItem,
  TeacherEvalLabel,
  TeacherEvalResponse,
  TeacherProfile,
} from '../shared/contracts';
import {
  ALL_ERROR_ORDER,
  CONCEPTS,
  ERROR_ORDER,
  ERROR_TYPES,
  conceptLabel,
  subjectForConceptTag,
} from '../shared/concepts';
import {
  computeBadges,
  computeStudentStats,
  effectiveConceptTag,
  effectiveErrorType,
} from '../shared/badges';
import {
  analyzeScan,
  buildDiagnosis,
  buildFirstQuestion,
  buildNextQuestion,
  buildPrescription,
  buildProcessSummary,
  buildRetestFeedback,
  buildStudentMessage,
  maskPersonalInfo,
  shouldFinishScan,
} from '../shared/engine';
import { answersMatch } from '../shared/textMatch';
import { isAllowedMediaUrl } from '../shared/media';
import * as store from './store';
import { getExternalAuth, TeacherAllowlistUnavailableError } from './externalAuth';
import {
  AI_PROVIDER,
  aiModel,
  classifyWithAi,
  polishOmiReply,
  verifyGeminiApiKey,
  type AiAttemptEvent,
  type AiUsage,
} from './ai';
import {
  aiConnectionStatus,
  getTeacherApiKey,
  removeTeacherApiKey,
  saveTeacherApiKey,
} from './aiKeys';
import { buildPilotAnalytics, pilotStatsCsv } from './analytics';
import { getAiBudgetStatus } from './aiBudget';
import { TEACHER_EVAL_SCENARIOS } from './seed/evalScenarios';
import {
  MAX_UPLOAD_BODY_BYTES,
  MAX_UPLOAD_BYTES,
  UploadListUnsupportedError,
  readUpload,
  saveUpload,
  sniffImageContentType,
  uploadContentType,
} from './uploads';
import { deleteOrphanImages, previewOrphanImages } from './imageCleanup';

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryable = false,
  ) {
    super(message);
  }
}

function requestId(): string {
  return `req_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

function sendCsv(res: ServerResponse, filename: string, csv: string): void {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(`\uFEFF${csv}`);
}

function sendJsonDownload(res: ServerResponse, filename: string, body: unknown): void {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body, null, 2));
}

function sendBinary(
  res: ServerResponse,
  buffer: Buffer,
  contentType: string,
  cacheSeconds = 86_400,
): void {
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', `public, max-age=${cacheSeconds}, immutable`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(buffer);
}

function parseJsonBody(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'INVALID_BODY', '요청 형식을 확인해 주세요.');
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'INVALID_JSON', '요청 형식을 확인해 주세요.');
  }
}

async function readJson(
  req: IncomingMessage,
  maxBytes = 1_000_000,
): Promise<Record<string, unknown>> {
  // Firebase Functions v2 wraps the request in Express, which may already
  // parse JSON before the handler runs and leave the raw stream empty.
  const prepared = (req as IncomingMessage & { body?: unknown }).body;
  if (prepared !== undefined && prepared !== null) {
    if (Buffer.isBuffer(prepared)) return parseJsonBody(prepared.toString('utf8'));
    if (typeof prepared === 'string') return parseJsonBody(prepared);
    if (typeof prepared === 'object') {
      if (Array.isArray(prepared)) {
        throw new HttpError(400, 'INVALID_BODY', '요청 형식을 확인해 주세요.');
      }
      return prepared as Record<string, unknown>;
    }
  }

  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE', '보낼 수 있는 크기를 넘었어요.');
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  return parseJsonBody(Buffer.concat(chunks).toString('utf8'));
}

async function readBinary(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const prepared = (req as IncomingMessage & { body?: unknown }).body;
  if (Buffer.isBuffer(prepared)) {
    if (prepared.length > maxBytes) {
      throw new HttpError(413, 'BODY_TOO_LARGE', '보낼 수 있는 크기를 넘었어요.');
    }
    return prepared;
  }
  if (typeof prepared === 'string') {
    const buffer = Buffer.from(prepared);
    if (buffer.length > maxBytes) {
      throw new HttpError(413, 'BODY_TOO_LARGE', '보낼 수 있는 크기를 넘었어요.');
    }
    return buffer;
  }
  if (prepared && typeof prepared === 'object') {
    throw new HttpError(400, 'INVALID_IMAGE', '이미지 데이터를 확인해 주세요.');
  }

  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE', '보낼 수 있는 크기를 넘었어요.');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function getToken(req: IncomingMessage): string | undefined {
  // Cloud Run reserves `Authorization` for its own IAM check, so the browser
  // sends app tokens through a custom header. Keep the standard header as a
  // fallback for the local pilot, curl, and tests.
  const custom = req.headers['x-mri-authorization'];
  const header = Array.isArray(custom)
    ? custom[0]
    : custom ?? req.headers.authorization;
  if (!header) return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim();
}

function requireStudent(
  db: store.Database,
  req: IncomingMessage,
): { student: StudentProfile; classroom: Classroom } {
  const token = getToken(req);
  const record = store.resolveToken(db, token, 'student');
  if (!record) throw new HttpError(401, 'AUTH_REQUIRED', '학급 코드로 다시 입장해 주세요.');
  const student = store.findStudent(db, record.uid);
  if (!student) throw new HttpError(401, 'AUTH_REQUIRED', '학생 정보를 찾을 수 없어요.');
  const classroom = store.findClassroom(db, student.classroomCode);
  if (!classroom) throw new HttpError(404, 'CLASSROOM_NOT_FOUND', '학급을 찾을 수 없어요.');
  return { student, classroom };
}

/**
 * In the deployed app only sessions issued after a Google allowlist check are
 * valid. This also cuts off older sessions that a Gemini API key alone opened.
 */
function resolveTeacherToken(
  db: store.Database,
  token: string | undefined,
): store.TokenRecord | null {
  const record = store.resolveToken(db, token, 'teacher');
  if (!record) return null;
  if (getExternalAuth() && record.authMethod !== 'google') return null;
  return record;
}

function requireTeacher(db: store.Database, req: IncomingMessage): TeacherProfile {
  const token = getToken(req);
  const record = resolveTeacherToken(db, token);
  if (!record) throw new HttpError(401, 'AUTH_REQUIRED', '교사 로그인이 필요해요.');
  const teacher = store.findTeacher(db, record.uid);
  if (!teacher) throw new HttpError(401, 'AUTH_REQUIRED', '교사 정보를 찾을 수 없어요.');
  return teacher;
}

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_INPUT', `${field} 형식을 확인해 주세요.`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_INPUT', `${field}을(를) 입력해 주세요.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(
      400,
      'INVALID_INPUT',
      `${field}은(는) ${min}~${max}자로 입력해 주세요.`,
    );
  }
  return trimmed;
}

function optionalString(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_INPUT', `${field} 형식을 확인해 주세요.`);
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) {
    throw new HttpError(400, 'INVALID_INPUT', `${field}이(가) 너무 길어요.`);
  }
  return trimmed;
}

function asStringArray(value: unknown, field: string, maxItems: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_INPUT', `${field} 형식을 확인해 주세요.`);
  }
  const items = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length > maxItems) {
    throw new HttpError(400, 'INVALID_INPUT', `${field}은(는) ${maxItems}개까지 가능해요.`);
  }
  return Array.from(new Set(items));
}

function maskStudentText(text: string, flags: string[]): string {
  const { masked, hadPersonalInfo } = maskPersonalInfo(text);
  if (hadPersonalInfo && !flags.includes('personal_info_masked')) {
    flags.push('personal_info_masked');
  }
  return masked;
}

function toSummary(db: store.Database, session: DiagnosticSession): SessionSummary {
  const problem = store.findProblem(db, session.problemId);
  return {
    id: session.id,
    caseNumber: session.caseNumber,
    problemId: session.problemId,
    problemText: problem?.text ?? '문제를 찾을 수 없어요.',
    unit: problem?.unit ?? '',
    grade: problem?.grade ?? 5,
    studentUid: session.studentUid,
    studentLabel: session.studentLabel,
    status: session.status,
    errorType: effectiveErrorType(session),
    conceptTag: effectiveConceptTag(session),
    confidence: session.diagnosis?.confidence,
    recovered: session.status === 'recovered',
    teacherReviewed: session.teacherReviewed,
    flags: session.flags,
    isSample: session.isSample,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

function sortSummaries(summaries: SessionSummary[]): SessionSummary[] {
  return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function reportForSession(db: store.Database, session: DiagnosticSession): MRIReport | null {
  return store.findReport(db, session.reportId) ?? null;
}

function createOmiTurn(reply: OmiReply, at: string): DiagnosticTurn {
  return {
    id: store.newId('turn_'),
    role: 'omi',
    text: reply.message,
    probeType: reply.probeType,
    hypothesis: reply.hypothesis,
    evidence: reply.evidence,
    createdAt: at,
  };
}

function problemBelongsToStudent(problem: Problem, classroomCode: string): boolean {
  if (problem.status !== 'published') return false;
  if (problem.assignedClassrooms.includes(classroomCode)) return true;
  return false;
}

function teacherClassrooms(db: store.Database, teacher: TeacherProfile): Classroom[] {
  return teacher.classroomCodes
    .map((code) => store.findClassroom(db, code))
    .filter((classroom): classroom is Classroom => Boolean(classroom));
}

function scopedSessions(
  db: store.Database,
  teacher: TeacherProfile,
  classroomFilter?: string,
): DiagnosticSession[] {
  const codes = new Set(
    teacherClassrooms(db, teacher)
      .filter((classroom) => !classroomFilter || classroom.code === classroomFilter)
      .map((classroom) => classroom.code),
  );
  return db.sessions.filter((session) => codes.has(session.classroomCode));
}

function teacherForClassroom(
  db: store.Database,
  classroom: Classroom,
): TeacherProfile | undefined {
  return (
    db.teachers.find((teacher) => store.teacherOwnsClassroom(db, teacher, classroom.code)) ??
    db.teachers.find((teacher) => teacher.uid === classroom.teacherId)
  );
}

function classroomAiAccess(
  db: store.Database,
  classroom: Classroom | undefined,
): { teacher: TeacherProfile; apiKey: string } | null {
  if (!classroom) return null;
  const teacher = teacherForClassroom(db, classroom);
  if (!teacher) return null;
  const apiKey = getTeacherApiKey(db, teacher.uid);
  return apiKey ? { teacher, apiKey } : null;
}

function teacherAiMode(db: store.Database, teacher: TeacherProfile): 'ai' | 'rules' {
  return getTeacherApiKey(db, teacher.uid) ? 'ai' : 'rules';
}

function teacherAiKeyResponse(
  db: store.Database,
  teacher: TeacherProfile,
): TeacherAiKeyResponse {
  return {
    connection: aiConnectionStatus(db, teacher.uid, aiModel()),
    budget: getAiBudgetStatus(db, new Date(), teacher.uid),
  };
}

function parseGeminiApiKey(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_INPUT', 'Gemini API 키를 입력해 주세요.');
  }
  const apiKey = value.trim();
  if (apiKey.length < 8 || apiKey.length > 300 || /\s/.test(apiKey)) {
    throw new HttpError(400, 'INVALID_INPUT', 'Gemini API 키 형식을 확인해 주세요.');
  }
  return apiKey;
}

async function ensureGeminiKeyValid(apiKey: string): Promise<void> {
  const check = await verifyGeminiApiKey(apiKey);
  if (check.ok) return;
  if (check.reason === 'invalid_key') {
    throw new HttpError(
      400,
      'AI_KEY_INVALID',
      'Google이 이 Gemini API 키를 확인하지 못했어요. 키를 다시 확인해 주세요.',
    );
  }
  if (check.reason === 'model_unavailable') {
    throw new HttpError(
      400,
      'AI_MODEL_UNAVAILABLE',
      `이 키로 ${aiModel()} 모델을 사용할 수 없어요. Google AI Studio에서 모델 사용 설정을 확인해 주세요.`,
    );
  }
  throw new HttpError(
    502,
    'AI_KEY_VERIFY_FAILED',
    'Google Gemini API에 연결하지 못해 잠시 뒤 다시 시도해 주세요.',
    true,
  );
}

function buildTeacherMetrics(
  sessions: DiagnosticSession[],
  aiUsage: store.AiUsageRecord[] = [],
): TeacherBootstrap['metrics'] {
  const diagnosed = sessions.filter((session) => session.diagnosis);
  const attempted = sessions.filter((session) => (session.retest?.attempts.length ?? 0) > 0);
  const recovered = sessions.filter((session) => session.status === 'recovered');
  const compared = diagnosed.filter((session) => session.teacherOverride);
  const corrected = compared.filter(
    (session) =>
      session.diagnosis?.errorType !== session.teacherOverride?.errorType ||
      session.diagnosis?.conceptTag !== session.teacherOverride?.conceptTag,
  );
  const confidenceValues = diagnosed.map((session) => session.diagnosis?.confidence ?? 0);
  const activeStudents = new Set(sessions.map((session) => session.studentUid)).size;
  return {
    totalSessions: sessions.length,
    completedSessions: sessions.filter((session) => session.reportId).length,
    completionRate:
      sessions.length > 0
        ? Math.round((sessions.filter((session) => session.reportId).length / sessions.length) * 100)
        : 0,
    recoveredSessions: recovered.length,
    recoveryRate:
      attempted.length > 0 ? Math.round((recovered.length / attempted.length) * 100) : 0,
    averageConfidence:
      confidenceValues.length > 0
        ? Math.round(
            (confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length) * 100,
          ) / 100
        : 0,
    overrideRate:
      compared.length > 0 ? Math.round((corrected.length / compared.length) * 100) : 0,
    flaggedSessions: sessions.filter((session) => session.flags.length > 0).length,
    activeStudents,
    aiCalls: aiUsage.reduce((sum, usage) => sum + usage.calls, 0),
  };
}

function buildHeatmap(sessions: DiagnosticSession[]): TeacherBootstrap['heatmap'] {
  const rows = new Map<string, TeacherBootstrap['heatmap'][number]>();
  for (const session of sessions) {
    const conceptTag = effectiveConceptTag(session);
    const errorType = effectiveErrorType(session);
    if (!conceptTag || !errorType || errorType === 'fragile_understanding') continue;
    if (!ERROR_ORDER.includes(errorType)) continue;
    const row =
      rows.get(conceptTag) ??
      ({
        conceptTag,
        label: conceptLabel(conceptTag),
        counts: Object.fromEntries(ALL_ERROR_ORDER.map((type) => [type, 0])) as Record<ErrorType, number>,
        total: 0,
      } satisfies TeacherBootstrap['heatmap'][number]);
    row.counts[errorType] += 1;
    row.total += 1;
    rows.set(conceptTag, row);
  }
  return Array.from(rows.values()).sort(
    (a, b) => b.total - a.total || a.label.localeCompare(b.label, 'ko'),
  );
}

function buildErrorDistribution(
  sessions: DiagnosticSession[],
): TeacherBootstrap['errorDistribution'] {
  const counts = new Map<ErrorType, number>();
  for (const session of sessions) {
    const type = effectiveErrorType(session);
    if (!type) continue;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return ALL_ERROR_ORDER.map((errorType) => ({
    errorType,
    count: counts.get(errorType) ?? 0,
  })).filter((entry) => entry.count > 0);
}

function buildAiUsage(usageList: store.AiUsageRecord[]): TeacherBootstrap['aiUsage'] {
  const byDate = new Map<string, { date: string; calls: number; inputTokens: number; outputTokens: number }>();
  for (const usage of usageList) {
    const row =
      byDate.get(usage.date) ??
      { date: usage.date, calls: 0, inputTokens: 0, outputTokens: 0 };
    row.calls += usage.calls;
    row.inputTokens += usage.inputTokens;
    row.outputTokens += usage.outputTokens;
    byDate.set(usage.date, row);
  }
  return Array.from(byDate.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);
}

function scopedAiUsage(db: store.Database, teacher: TeacherProfile): store.AiUsageRecord[] {
  const codes = new Set(teacherClassrooms(db, teacher).map((classroom) => classroom.code));
  return db.aiUsage.filter(
    (usage) =>
      usage.aiKeyOwnerUid === teacher.uid ||
      (usage.classroomCode ? codes.has(usage.classroomCode) : false),
  );
}

const EVAL_SUBJECTS: EvalSubject[] = ['science', 'korean', 'social'];

function teacherEvalLabels(db: store.Database, teacher: TeacherProfile): TeacherEvalLabel[] {
  return db.evalLabels.filter((label) => label.teacherUid === teacher.uid);
}

function buildTeacherEvalResponse(
  db: store.Database,
  teacher: TeacherProfile,
): TeacherEvalResponse {
  const labels = new Map(
    teacherEvalLabels(db, teacher).map((label) => [label.scenarioId, label]),
  );
  const bySubject = Object.fromEntries(
    EVAL_SUBJECTS.map((subject) => [subject, { total: 0, labeled: 0 }]),
  ) as TeacherEvalResponse['counts']['bySubject'];
  let labeled = 0;
  const scenarios = TEACHER_EVAL_SCENARIOS.map((scenario) => {
    const label = labels.get(scenario.id);
    bySubject[scenario.subject].total += 1;
    if (label) {
      bySubject[scenario.subject].labeled += 1;
      labeled += 1;
    }
    return label ? { ...scenario, label } : { ...scenario };
  });
  return {
    scenarios,
    counts: {
      total: TEACHER_EVAL_SCENARIOS.length,
      labeled,
      bySubject,
    },
  };
}

function buildTeacherEvalExport(
  db: store.Database,
  teacher: TeacherProfile,
): TeacherEvalExport {
  const labels = new Map(
    teacherEvalLabels(db, teacher).map((label) => [label.scenarioId, label]),
  );
  const items: TeacherEvalExportItem[] = [];
  for (const scenario of TEACHER_EVAL_SCENARIOS) {
    const label = labels.get(scenario.id);
    if (!label) continue;
    items.push({
      scenarioId: scenario.id,
      problemId: scenario.problemId,
      subject: scenario.subject,
      grade: scenario.grade,
      unit: scenario.unit,
      prompt: scenario.prompt,
      answer: scenario.answer,
      reasoning: scenario.reasoning,
      replies: scenario.replies,
      expectedErrorType: label.errorType,
      expectedConcept: label.conceptTag,
      labeledBy: label.labeledBy,
      labeledAt: label.labeledAt,
      note: label.note,
    });
  }
  return {
    version: 1,
    generatedAt: store.nowIso(),
    labels: items,
  };
}

function recordUsage(
  db: store.Database,
  actorUid: string,
  role: 'student' | 'teacher',
  task: string,
  usage: AiUsage,
  meta: {
    subject?: Problem['subject'];
    classroomCode?: string;
    sessionId?: string;
    aiKeyOwnerUid?: string;
    outcome: 'accepted' | 'rejected';
    latencyMs: number;
  },
): void {
  store.recordAiUsage(db, {
    uid: actorUid,
    role,
    task,
    subject: meta.subject,
    classroomCode: meta.classroomCode,
    sessionId: meta.sessionId,
    aiKeyOwnerUid: meta.aiKeyOwnerUid,
    outcome: meta.outcome,
    calls: 1,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    totalLatencyMs: Math.max(0, meta.latencyMs),
  });
}

function recordAiAttempts(
  db: store.Database,
  actorUid: string,
  role: 'student' | 'teacher',
  task: 'scan.reply' | 'scan.finish',
  attempts: AiAttemptEvent[],
  context: {
    subject: Problem['subject'];
    classroomCode: string;
    sessionId: string;
    aiKeyOwnerUid: string;
  },
): void {
  for (const attempt of attempts) {
    recordUsage(db, actorUid, role, task, attempt.usage, {
      subject: context.subject,
      classroomCode: context.classroomCode,
      sessionId: context.sessionId,
      aiKeyOwnerUid: context.aiKeyOwnerUid,
      outcome: attempt.accepted ? 'accepted' : 'rejected',
      latencyMs: attempt.latencyMs,
    });
  }
}

function parseProblemPayload(
  teacher: TeacherProfile,
  body: Record<string, unknown>,
  existing?: Problem,
): { problem: Problem; answerKey: ProblemAnswerKey } {
  const problemInput = asRecord(body.problem ?? body, '문제');
  const keyInput = asRecord(body.answerKey ?? body.key, '답안 키');
  const now = store.nowIso();

  const grade = Number(problemInput.grade);
  if (grade !== 3 && grade !== 4 && grade !== 5 && grade !== 6) {
    throw new HttpError(400, 'INVALID_INPUT', '학년은 3~6학년 중에서 골라 주세요.');
  }
  const subject = problemInput.subject ?? existing?.subject ?? 'math';
  if (
    subject !== 'math' &&
    subject !== 'science' &&
    subject !== 'korean' &&
    subject !== 'social'
  ) {
    throw new HttpError(400, 'INVALID_INPUT', '과목은 수학·과학·국어·사회 중에서 골라 주세요.');
  }
  const kind = problemInput.kind;
  if (kind !== 'choice' && kind !== 'short' && kind !== 'essay') {
    throw new HttpError(400, 'INVALID_INPUT', '문제 유형을 골라 주세요.');
  }
  const difficulty = Number(problemInput.difficulty);
  if (difficulty !== 1 && difficulty !== 2 && difficulty !== 3) {
    throw new HttpError(400, 'INVALID_INPUT', '난이도를 골라 주세요.');
  }
  const conceptTags = asStringArray(problemInput.conceptTags, '개념 태그', 6);
  if (conceptTags.length === 0) {
    throw new HttpError(400, 'INVALID_INPUT', '개념 태그를 하나 이상 골라 주세요.');
  }
  for (const tag of conceptTags) {
    if (!(tag in CONCEPTS)) {
      throw new HttpError(400, 'INVALID_INPUT', `알 수 없는 개념 태그예요: ${tag}`);
    }
    if (subjectForConceptTag(tag) !== subject) {
      throw new HttpError(400, 'INVALID_INPUT', '문제 과목과 같은 과목의 개념 태그를 골라 주세요.');
    }
  }
  const options =
    kind === 'choice'
      ? asStringArray(problemInput.options, '보기', 6)
      : [];
  if (kind === 'choice' && options.length < 2) {
    throw new HttpError(400, 'INVALID_INPUT', '객관식은 보기가 2개 이상 필요해요.');
  }

  let media: Problem['media'];
  if (problemInput.media !== undefined && problemInput.media !== null) {
    const mediaInput = asRecord(problemInput.media, '자료');
    const type = mediaInput.type === 'image' ? 'image' : 'text';
    const text = optionalString(mediaInput.text, '자료 내용', 2000);
    const url = optionalString(mediaInput.url, '이미지 URL', 500);
    const alt = optionalString(mediaInput.alt, '이미지 설명', 200);
    const caption = optionalString(mediaInput.caption, '자료 설명', 200);
    if (type === 'image' && !url) {
      throw new HttpError(400, 'INVALID_INPUT', '이미지 자료에는 URL이 필요해요.');
    }
    if (url && !isAllowedMediaUrl(url)) {
      throw new HttpError(
        400,
        'INVALID_INPUT',
        '이미지는 https 주소, 업로드 주소, /materials/ 경로만 사용할 수 있어요.',
      );
    }
    if (type === 'text' && !text) {
      throw new HttpError(400, 'INVALID_INPUT', '글 자료에는 내용이 필요해요.');
    }
    media = { type, text, url, alt, caption };
  }

  const assignedInput = Array.isArray(problemInput.assignedClassrooms)
    ? problemInput.assignedClassrooms
    : existing?.assignedClassrooms ?? [];
  const assignedClassrooms = assignedInput
    .filter((code): code is string => typeof code === 'string')
    .filter((code) => teacher.classroomCodes.includes(code));

  const problem: Problem = {
    id: existing?.id ?? store.newId('prob_'),
    teacherId: teacher.uid,
    subject,
    grade,
    unit: asString(problemInput.unit, '단원', 2, 40),
    text: asString(problemInput.text, '문제', 5, 400),
    ...(media ? { media } : {}),
    kind,
    options: options.length > 0 ? options : undefined,
    conceptTags,
    difficulty,
    source: optionalString(problemInput.source, '출처', 80) ?? existing?.source,
    status: existing?.status ?? 'draft',
    assignedClassrooms,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  const answer = asString(keyInput.answer, '정답', 1, 80);
  const acceptableAnswers = asStringArray(keyInput.acceptableAnswers, '허용 답안', 10);
  const allAcceptable = Array.from(new Set([answer, ...acceptableAnswers]));

  const stepsInput = keyInput.solutionSteps;
  if (!Array.isArray(stepsInput) || stepsInput.length === 0) {
    throw new HttpError(400, 'INVALID_INPUT', '풀이 단계를 하나 이상 입력해 주세요.');
  }
  const solutionSteps = stepsInput.slice(0, 8).map((raw, index) => {
    const step = asRecord(raw, '풀이 단계');
    const conceptTag = optionalString(step.conceptTag, '개념 태그', 60);
    if (conceptTag && !(conceptTag in CONCEPTS)) {
      throw new HttpError(400, 'INVALID_INPUT', `알 수 없는 개념 태그예요: ${conceptTag}`);
    }
    return {
      step: index + 1,
      text: asString(step.text, '풀이 단계', 2, 240),
      conceptTag,
    };
  });

  const misconceptionsInput = keyInput.misconceptions;
  if (!Array.isArray(misconceptionsInput) || misconceptionsInput.length === 0) {
    throw new HttpError(400, 'INVALID_INPUT', '흔한 오개념을 하나 이상 입력해 주세요.');
  }
  const misconceptions = misconceptionsInput.slice(0, 4).map((raw, index) => {
    const item = asRecord(raw, '오개념');
    const errorType = item.errorType;
    if (typeof errorType !== 'string' || !(errorType in ERROR_TYPES) || errorType === 'fragile_understanding') {
      throw new HttpError(400, 'INVALID_INPUT', '오개념의 오류 유형을 골라 주세요.');
    }
    return {
      id: optionalString(item.id, '오개념 ID', 40) ?? `m${index + 1}`,
      statement: asString(item.statement, '오개념 설명', 2, 160),
      probe: asString(item.probe, '확인 질문', 2, 240),
      remediationTitle: asString(item.remediationTitle, '처방 제목', 2, 50),
      remediation: asString(item.remediation, '처방', 2, 360),
      example: asString(item.example, '처방 예시', 2, 360),
      errorType: errorType as Exclude<ErrorType, 'fragile_understanding'>,
      triggers: asStringArray(item.triggers, '오개념 신호', 10),
      distractorAnswer: optionalString(item.distractorAnswer, '오답 보기', 80),
    };
  });

  const similarInput = keyInput.similarProblems;
  if (!Array.isArray(similarInput) || similarInput.length === 0) {
    throw new HttpError(400, 'INVALID_INPUT', '유사문제를 하나 이상 입력해 주세요.');
  }
  const similarProblems = similarInput.slice(0, 3).map((raw, index) => {
    const item = asRecord(raw, '유사문제');
    const similarAnswer = asString(item.answer, '유사문제 정답', 1, 80);
    return {
      id: optionalString(item.id, '유사문제 ID', 60) ?? `s${index + 1}`,
      text: asString(item.text, '유사문제', 2, 400),
      answer: similarAnswer,
      acceptableAnswers: Array.from(
        new Set([similarAnswer, ...asStringArray(item.acceptableAnswers, '유사문제 허용 답안', 10)]),
      ),
    };
  });

  const answerKey: ProblemAnswerKey = {
    problemId: problem.id,
    answer,
    acceptableAnswers: allAcceptable,
    solutionSteps,
    misconceptions,
    similarProblems,
    prerequisiteLabel: optionalString(keyInput.prerequisiteLabel, '선수 개념', 120),
    prerequisiteProbe: optionalString(keyInput.prerequisiteProbe, '선수 개념 질문', 240),
    transferProbe: optionalString(keyInput.transferProbe, '전이 질문', 240),
    nextQuestion: optionalString(keyInput.nextQuestion, '다음 질문', 240),
  };

  return { problem, answerKey };
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function buildCsv(db: store.Database, sessions: DiagnosticSession[]): string {
  const header = [
    '학급',
    '별명',
    'CASE',
    '문제',
    '단원',
    '오류 유형',
    '개념',
    '신뢰도',
    '회복',
    '교사 확인',
    '날짜',
  ];
  const rows = sessions
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((session) => {
      const problem = store.findProblem(db, session.problemId);
      const errorType = effectiveErrorType(session);
      const conceptTag = effectiveConceptTag(session);
      return [
        session.classroomCode,
        session.studentLabel,
        `CASE #${String(session.caseNumber).padStart(3, '0')}`,
        problem?.text ?? '',
        problem?.unit ?? '',
        errorType ? ERROR_TYPES[errorType].label : '',
        conceptTag ? conceptLabel(conceptTag) : '',
        session.diagnosis ? session.diagnosis.confidence.toFixed(2) : '',
        session.status === 'recovered' ? '회복' : session.retest?.attempts.length ? '연습 중' : '전',
        session.teacherReviewed ? '확인함' : '확인 전',
        session.createdAt.slice(0, 10),
      ]
        .map((value) => csvEscape(String(value)))
        .join(',');
    });
  return [header.join(','), ...rows].join('\n');
}

function publicProblem(problem: Problem): Problem {
  return { ...problem };
}

export async function handleMriApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const reqId = requestId();
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '');
    const method = req.method ?? 'GET';
    const externalAuth = getExternalAuth();

    if (
      externalAuth?.verifyAppCheck &&
      process.env.MRI_ENFORCE_APP_CHECK === '1' &&
      path !== '/health' &&
      !path.startsWith('/uploads/')
    ) {
      const header = req.headers['x-firebase-appcheck'];
      const appCheckToken = Array.isArray(header) ? header[0] : header;
      if (!appCheckToken) {
        throw new HttpError(401, 'APP_CHECK_REQUIRED', '앱을 새로고침한 뒤 다시 시도해 주세요.');
      }
      try {
        await externalAuth.verifyAppCheck(appCheckToken);
      } catch {
        throw new HttpError(403, 'APP_CHECK_INVALID', '앱을 새로고침한 뒤 다시 시도해 주세요.');
      }
    }

    const db = await store.loadDatabase();

    if (method === 'GET' && path === '/health') {
      sendJson(res, 200, {
        ok: true,
        aiMode: 'byok',
        aiProvider: AI_PROVIDER,
        byok: true,
        model: aiModel(),
        authMode: externalAuth ? 'firebase' : 'local',
        appCheck: process.env.MRI_ENFORCE_APP_CHECK === '1',
        codeLogin: process.env.MRI_ALLOW_CODE_LOGIN !== '0',
        demo: process.env.MRI_ALLOW_DEMO !== '0',
        imageUpload: true,
        uploadStorage: externalAuth ? 'firebase-storage' : 'local',
        aiBudget: getAiBudgetStatus(db),
      });
      return;
    }

    const uploadMatch = path.match(/^\/uploads\/([^/]+)$/);
    if (method === 'GET' && uploadMatch) {
      const file = await readUpload(uploadMatch[1]);
      if (!file) throw new HttpError(404, 'UPLOAD_NOT_FOUND', '이미지를 찾을 수 없어요.');
      sendBinary(res, file.buffer, file.contentType);
      return;
    }

    if (method === 'GET' && path === '/public/classrooms') {
      // The local pilot shows clickable sample classes. In a real deployment
      // class codes are shared by the teacher, not listed publicly.
      sendJson(res, 200, {
        classrooms:
          process.env.MRI_REQUIRE_FIREBASE_IDENTITY === '1'
            ? []
            : db.classrooms.map((classroom) => ({
                code: classroom.code,
                name: classroom.name,
                grade: classroom.grade,
              })),
      });
      return;
    }

    if (method === 'POST' && path === '/join') {
      const body = await readJson(req);
      const code = asString(body.code, '학급 코드', 3, 20).toUpperCase();
      const label = asString(body.nickname, '별명', 1, 12);
      const classroom = store.findClassroom(db, code);
      if (!classroom) {
        throw new HttpError(404, 'CLASSROOM_NOT_FOUND', '학급 코드를 찾을 수 없어요. 다시 확인해 주세요.');
      }

      const authToken = getToken(req);
      const external =
        externalAuth && authToken
          ? await externalAuth.verifyStudent(authToken).catch(() => null)
          : null;
      if (process.env.MRI_REQUIRE_FIREBASE_IDENTITY === '1' && !external) {
        throw new HttpError(
          401,
          'FIREBASE_AUTH_REQUIRED',
          '학생 로그인 정보가 필요해요. 앱을 새로고침한 뒤 다시 시도해 주세요.',
        );
      }

      const now = store.nowIso();
      let student = external
        ? db.students.find((item) => item.uid === external.uid)
        : undefined;
      if (student) {
        student.label = label;
        student.classroomCode = code;
        student.lastSeenAt = now;
      } else {
        student = {
          uid: external?.uid ?? store.newId('stu_'),
          label,
          classroomCode: code,
          createdAt: now,
          lastSeenAt: now,
        };
        db.students.push(student);
      }
      const sessionToken = store.issueToken(db, 'student', student.uid);
      store.appendAudit(db, {
        action: external ? 'student.join.firebase' : 'student.join',
        actorUid: student.uid,
        actorRole: 'student',
        target: code,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { token: sessionToken, role: 'student', student, classroom });
      return;
    }

    if (method === 'POST' && path === '/demo/student') {
      if (process.env.MRI_ALLOW_DEMO === '0') {
        throw new HttpError(403, 'DEMO_DISABLED', '체험 학생 입장은 로컬에서만 사용할 수 있어요.');
      }
      const student = db.students.find((item) => item.uid === 'sample-mori');
      if (!student) {
        throw new HttpError(404, 'DEMO_NOT_FOUND', '체험 학생 정보를 찾을 수 없어요.');
      }
      const classroom = store.findClassroom(db, student.classroomCode);
      student.lastSeenAt = store.nowIso();
      const token = store.issueToken(db, 'student', student.uid);
      await store.saveDatabase(db);
      sendJson(res, 200, { token, role: 'student', student, classroom });
      return;
    }

    if (method === 'POST' && path === '/teacher/login') {
      if (process.env.MRI_ALLOW_CODE_LOGIN === '0') {
        throw new HttpError(403, 'CODE_LOGIN_DISABLED', 'Google 교사 로그인을 이용해 주세요.');
      }
      const body = await readJson(req);
      const code = asString(body.code, '교사 확인 코드', 2, 40);
      const expected = process.env.MRI_TEACHER_CODE ?? 'MRI-TEACHER';
      if (code !== expected) {
        throw new HttpError(401, 'TEACHER_CODE_INVALID', '교사 확인 코드가 맞지 않아요.');
      }
      const teacher = db.teachers.find((item) => item.uid === 'teacher-kim') ?? db.teachers[0];
      if (!teacher) throw new HttpError(500, 'TEACHER_NOT_FOUND', '교사 정보를 찾을 수 없어요.');
      const token = store.issueToken(db, 'teacher', teacher.uid, 'code');
      await store.saveDatabase(db);
      sendJson(res, 200, { token, role: 'teacher', teacher });
      return;
    }

    if (method === 'POST' && path === '/teacher/firebase-login') {
      if (!externalAuth) {
        throw new HttpError(
          404,
          'FIREBASE_AUTH_NOT_CONFIGURED',
          'Firebase 교사 로그인이 설정되지 않았어요.',
        );
      }
      const authToken = getToken(req);
      if (!authToken) {
        throw new HttpError(401, 'FIREBASE_AUTH_REQUIRED', 'Google 로그인이 필요해요.');
      }
      let identity;
      try {
        identity = await externalAuth.verifyTeacher(authToken);
      } catch (error) {
        if (error instanceof TeacherAllowlistUnavailableError) {
          throw new HttpError(
            503,
            'TEACHER_CHECK_UNAVAILABLE',
            '교사 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
            true,
          );
        }
        throw new HttpError(403, 'TEACHER_NOT_ALLOWED', '승인된 교사만 들어갈 수 있어요.');
      }
      if (!identity.email) {
        throw new HttpError(
          403,
          'TEACHER_EMAIL_REQUIRED',
          '이메일이 확인된 Google 계정으로 로그인해 주세요.',
        );
      }
      const loginEmail = identity.email.toLowerCase();
      let teacher = db.teachers.find(
        (item) =>
          item.email.toLowerCase() === loginEmail ||
          item.emails?.some((email) => email.toLowerCase() === loginEmail),
      );
      if (!teacher) {
        teacher = {
          uid: identity.uid,
          email: identity.email,
          emails: [identity.email],
          name: identity.name?.trim() || '선생님',
          classroomCodes: [],
        };
        db.teachers.push(teacher);
      }
      const token = store.issueToken(db, 'teacher', teacher.uid, 'google');
      store.appendAudit(db, {
        action: 'teacher.google_login',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: teacher.uid,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { token, role: 'teacher', teacher });
      return;
    }

    if (method === 'GET' && path === '/student/bootstrap') {
      const { student, classroom } = requireStudent(db, req);
      student.lastSeenAt = store.nowIso();
      const problems = db.problems
        .filter((problem) => problemBelongsToStudent(problem, classroom.code))
        .sort(
          (a, b) =>
            Math.abs(a.grade - classroom.grade) - Math.abs(b.grade - classroom.grade) ||
            a.difficulty - b.difficulty,
        );
      const sessions = sortSummaries(
        db.sessions
          .filter((session) => session.studentUid === student.uid)
          .map((session) => toSummary(db, session)),
      );
      const studentSessions = db.sessions.filter((session) => session.studentUid === student.uid);
      const response: StudentBootstrap = {
        student,
        classroom,
        problems: problems.map(publicProblem),
        sessions,
        badges: computeBadges(studentSessions),
        stats: computeStudentStats(studentSessions),
        aiMode: classroomAiAccess(db, classroom) ? 'ai' : 'rules',
      };
      await store.saveDatabase(db);
      sendJson(res, 200, response);
      return;
    }

    const studentProblemMatch = path.match(/^\/problems\/([^/]+)$/);
    if (method === 'GET' && studentProblemMatch) {
      const { classroom } = requireStudent(db, req);
      const problem = store.findProblem(db, studentProblemMatch[1]);
      if (!problem || !problemBelongsToStudent(problem, classroom.code)) {
        throw new HttpError(404, 'PROBLEM_NOT_FOUND', '문제를 찾을 수 없어요.');
      }
      sendJson(res, 200, { problem: publicProblem(problem) });
      return;
    }

    if (method === 'POST' && path === '/scan/start') {
      const { student, classroom } = requireStudent(db, req);
      const body = await readJson(req);
      const problemId = asString(body.problemId, '문제', 1, 80);
      const problem = store.findProblem(db, problemId);
      if (!problem || !problemBelongsToStudent(problem, classroom.code)) {
        throw new HttpError(404, 'PROBLEM_NOT_FOUND', '이 학급에 배정된 문제가 아니에요.');
      }
      const key = db.answerKeys[problemId];
      if (!key) throw new HttpError(500, 'ANSWER_KEY_MISSING', '답안 키를 찾을 수 없어요.');
      const flags: string[] = [];
      const studentAnswer = maskStudentText(asString(body.studentAnswer, '내가 고른 답', 1, 120), flags);
      const studentReasoning = maskStudentText(
        asString(body.studentReasoning, '풀이 과정', 10, 500),
        flags,
      );
      const stuckStep = optionalString(body.stuckStep, '막힌 단계', 80);

      const analysis = analyzeScan({
        problem,
        key,
        studentAnswer,
        studentReasoning,
        studentReplies: [],
      });
      const firstQuestion = buildFirstQuestion(problem, analysis);
      const now = store.nowIso();
      const session: DiagnosticSession = {
        id: store.newId('ses_'),
        caseNumber: store.nextCaseNumber(db),
        problemId,
        classroomCode: classroom.code,
        studentUid: student.uid,
        studentLabel: student.label,
        status: 'scanning',
        studentAnswer,
        studentReasoning,
        stuckStep,
        turns: [createOmiTurn(firstQuestion, now)],
        turnCount: 1,
        flags,
        teacherReviewed: false,
        aiMode: classroomAiAccess(db, classroom) ? 'ai' : 'rules',
        createdAt: now,
        updatedAt: now,
      };
      db.sessions.unshift(session);
      store.appendAudit(db, {
        action: 'scan.start',
        actorUid: student.uid,
        actorRole: 'student',
        target: session.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, {
        session,
        problem: publicProblem(problem),
        firstQuestion,
        caseNumber: session.caseNumber,
      });
      return;
    }

    if (method === 'POST' && path === '/scan/reply') {
      const { student, classroom } = requireStudent(db, req);
      const body = await readJson(req);
      const sessionId = asString(body.sessionId, '세션', 1, 80);
      const session = store.findSession(db, sessionId);
      if (!session || session.studentUid !== student.uid) {
        throw new HttpError(404, 'SESSION_NOT_FOUND', '스캔을 찾을 수 없어요.');
      }
      if (session.status !== 'scanning') {
        throw new HttpError(409, 'SESSION_NOT_SCANNING', '지금은 답변을 받을 수 없는 상태예요.');
      }
      const problem = store.findProblem(db, session.problemId);
      const key = db.answerKeys[session.problemId];
      if (!problem || !key) throw new HttpError(500, 'SESSION_DATA_MISSING', '문제 정보를 찾을 수 없어요.');
      const message = maskStudentText(asString(body.message, '답변', 2, 500), session.flags);
      const now = store.nowIso();
      session.turns.push({
        id: store.newId('turn_'),
        role: 'student',
        text: message,
        createdAt: now,
      });
      session.updatedAt = now;

      const studentReplies = session.turns
        .filter((turn) => turn.role === 'student')
        .map((turn) => turn.text);
      const analysis = analyzeScan({
        problem,
        key,
        studentAnswer: session.studentAnswer,
        studentReasoning: session.studentReasoning,
        studentReplies,
      });

      if (analysis.distress) {
        session.status = 'paused';
        if (!session.flags.includes('student_distress')) session.flags.push('student_distress');
        if (!session.flags.includes('needs_teacher_help')) session.flags.push('needs_teacher_help');
        const pauseMessage = '잠시 쉬어 가도 괜찮아요. 이 이야기는 선생님과 함께 볼게요.';
        session.turns.push({
          id: store.newId('turn_'),
          role: 'system',
          text: pauseMessage,
          createdAt: now,
        });
        await store.saveDatabase(db);
        const omi: OmiReply = {
          message: pauseMessage,
          probeType: 'explain',
          hypothesis: analysis.hypothesis,
          evidence: analysis.evidence,
          shouldStop: true,
          paused: true,
          safety: { givesAnswer: false, shaming: false },
        };
        sendJson(res, 200, {
          omi,
          turnCount: session.turnCount,
          shouldFinish: true,
          status: session.status,
        });
        return;
      }

      const finishNow = shouldFinishScan(analysis, session.turnCount);
      let reply: OmiReply;
      if (finishNow) {
        reply = {
          message: '생각을 충분히 들었어요. 이제 끊긴 부분을 정리해 볼게요.',
          probeType: 'explain',
          hypothesis: analysis.hypothesis,
          evidence: analysis.evidence,
          shouldStop: true,
          safety: { givesAnswer: false, shaming: false },
        };
      } else {
        const draft = buildNextQuestion({
          key,
          analysis,
          turnIndex: session.turnCount,
          lastReply: message,
          reasoning: session.studentReasoning,
        });
        reply = draft;
        const aiAccess = classroomAiAccess(db, classroom);
        if (aiAccess && !getAiBudgetStatus(db, new Date(), aiAccess.teacher.uid).blocked) {
          const attempts: AiAttemptEvent[] = [];
          const polished = await polishOmiReply({
            problem,
            key,
            studentAnswer: session.studentAnswer,
            studentReasoning: session.studentReasoning,
            transcript: session.turns.map((turn) => ({ role: turn.role, text: turn.text })),
            draft,
            sessionId: session.id,
            apiKey: aiAccess.apiKey,
            onAttempt: (event) => attempts.push(event),
          });
          recordAiAttempts(db, student.uid, 'student', 'scan.reply', attempts, {
            subject: problem.subject,
            classroomCode: session.classroomCode,
            sessionId: session.id,
            aiKeyOwnerUid: aiAccess.teacher.uid,
          });
          if (polished) {
            reply = polished.reply;
          }
        }
      }
      session.turns.push(createOmiTurn(reply, now));
      if (!finishNow) session.turnCount += 1;
      await store.saveDatabase(db);
      sendJson(res, 200, {
        omi: reply,
        turnCount: session.turnCount,
        shouldFinish: finishNow,
        status: session.status,
      });
      return;
    }

    if (method === 'POST' && path === '/scan/finish') {
      const { student } = requireStudent(db, req);
      const body = await readJson(req);
      const sessionId = asString(body.sessionId, '세션', 1, 80);
      const session = store.findSession(db, sessionId);
      if (!session || session.studentUid !== student.uid) {
        throw new HttpError(404, 'SESSION_NOT_FOUND', '스캔을 찾을 수 없어요.');
      }
      const problem = store.findProblem(db, session.problemId);
      const key = db.answerKeys[session.problemId];
      if (!problem || !key) throw new HttpError(500, 'SESSION_DATA_MISSING', '문제 정보를 찾을 수 없어요.');

      if (session.reportId && session.diagnosis && session.prescription) {
        const retestProblem = session.retest
          ? { id: session.retest.problemId, text: session.retest.text }
          : { id: key.similarProblems[0].id, text: key.similarProblems[0].text };
        const report = reportForSession(db, session);
        if (!report) throw new HttpError(500, 'REPORT_MISSING', '리포트를 찾을 수 없어요.');
        sendJson(res, 200, {
          session,
          diagnosis: session.diagnosis,
          prescription: session.prescription,
          retestProblem,
          report,
        });
        return;
      }

      if (session.status !== 'scanning') {
        throw new HttpError(409, 'SESSION_NOT_SCANNING', '지금은 스캔을 마칠 수 없는 상태예요.');
      }
      const studentReplies = session.turns
        .filter((turn) => turn.role === 'student')
        .map((turn) => turn.text);
      if (studentReplies.length < 2) {
        throw new HttpError(
          409,
          'NEED_MORE_TURNS',
          '한 번만 더 들려주면 원인을 더 정확히 찾을 수 있어요.',
        );
      }

      const analysis = analyzeScan({
        problem,
        key,
        studentAnswer: session.studentAnswer,
        studentReasoning: session.studentReasoning,
        studentReplies,
      });
      let diagnosis = buildDiagnosis(key, analysis);
      let prescription = buildPrescription(key, analysis);
      let diagnosisSource: 'ai' | 'rules' = 'rules';
      let aiFallbackReason: string | undefined;

      const classroom = store.findClassroom(db, session.classroomCode);
      const aiAccess = classroomAiAccess(db, classroom);
      if (session.aiMode === 'ai' && !aiAccess) {
        aiFallbackReason = 'no_api_key';
      }
      if (aiAccess) {
        const budget = getAiBudgetStatus(db, new Date(), aiAccess.teacher.uid);
        if (budget.blocked) {
          aiFallbackReason = 'budget_limit';
        } else {
          const attempts: AiAttemptEvent[] = [];
          const aiResult = await classifyWithAi({
            problem,
            key,
            studentAnswer: session.studentAnswer,
            studentReasoning: session.studentReasoning,
            transcript: session.turns.map((turn) => ({ role: turn.role, text: turn.text })),
            draftDiagnosis: diagnosis,
            draftPrescription: prescription,
            sessionId: session.id,
            apiKey: aiAccess.apiKey,
            onAttempt: (event) => attempts.push(event),
          });
          recordAiAttempts(db, student.uid, 'student', 'scan.finish', attempts, {
            subject: problem.subject,
            classroomCode: session.classroomCode,
            sessionId: session.id,
            aiKeyOwnerUid: aiAccess.teacher.uid,
          });
          if (aiResult) {
            const allowedConcepts = new Set([
              ...problem.conceptTags,
              ...key.solutionSteps.map((step) => step.conceptTag).filter(Boolean),
            ]);
            if (allowedConcepts.has(aiResult.diagnosis.conceptTag)) {
              diagnosis = aiResult.diagnosis;
              prescription = aiResult.prescription;
              diagnosisSource = 'ai';
            } else {
              aiFallbackReason = 'concept_not_allowed';
            }
          } else {
            aiFallbackReason = attempts.at(-1)?.reason ?? 'request_failed';
          }
        }
      }

      const firstSimilar = key.similarProblems[0];
      const retest: RetestState = {
        problemId: firstSimilar.id,
        text: firstSimilar.text,
        attempts: [],
        recovered: false,
      };
      const now = store.nowIso();
      const report: MRIReport = {
        reportId: `mri_${String(session.caseNumber).padStart(3, '0')}_${randomUUID().slice(0, 6)}`,
        sessionId: session.id,
        caseNumber: session.caseNumber,
        problemId: problem.id,
        problem: problem.media?.text
          ? `[자료] ${problem.media.text}\n${problem.text}`
          : problem.text,
        studentAnswer: session.studentAnswer,
        studentReasoning: session.studentReasoning,
        surface: analysis.answerCorrect ? '정답이지만 설명 확인' : '오답',
        processSummary: buildProcessSummary(diagnosis),
        diagnosis,
        evidence: diagnosis.evidence,
        prescription,
        retest: null,
        studentMessage: buildStudentMessage(analysis),
        createdAt: now,
        teacherReviewed: session.teacherReviewed,
      };
      session.diagnosis = diagnosis;
      session.prescription = prescription;
      session.retest = retest;
      session.reportId = report.reportId;
      session.status = 'retest';
      session.diagnosisSource = diagnosisSource;
      if (aiFallbackReason) session.aiFallbackReason = aiFallbackReason;
      session.updatedAt = now;
      session.turns.push({
        id: store.newId('turn_'),
        role: 'system',
        text: 'MRI 리포트가 준비됐어요. 원인과 처방을 확인해 볼까요?',
        createdAt: now,
      });
      db.reports.unshift(report);
      store.appendAudit(db, {
        action: 'scan.finish',
        actorUid: student.uid,
        actorRole: 'student',
        target: session.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, {
        session,
        diagnosis,
        prescription,
        retestProblem: { id: retest.problemId, text: retest.text },
        report,
      });
      return;
    }

    if (method === 'POST' && path === '/scan/retest') {
      const { student } = requireStudent(db, req);
      const body = await readJson(req);
      const sessionId = asString(body.sessionId, '세션', 1, 80);
      const session = store.findSession(db, sessionId);
      if (!session || session.studentUid !== student.uid) {
        throw new HttpError(404, 'SESSION_NOT_FOUND', '스캔을 찾을 수 없어요.');
      }
      if (session.status !== 'retest' || !session.retest) {
        throw new HttpError(409, 'NOT_READY_FOR_RETEST', '지금은 회복 확인을 할 수 없는 상태예요.');
      }
      const key = db.answerKeys[session.problemId];
      if (!key) throw new HttpError(500, 'ANSWER_KEY_MISSING', '답안 키를 찾을 수 없어요.');
      const answer = maskStudentText(asString(body.answer, '답', 1, 80), session.flags);
      const current = key.similarProblems.find((item) => item.id === session.retest?.problemId) ??
        key.similarProblems[0];
      const correct = answersMatch(answer, [current.answer, ...current.acceptableAnswers]);
      const now = store.nowIso();
      session.retest.attempts.push({ answer, correct, attemptedAt: now });
      session.updatedAt = now;

      let feedback: string;
      let nextAction: 'record' | 'try_again' | 'teacher_help';
      let report = reportForSession(db, session);

      if (correct) {
        session.retest.recovered = true;
        session.retest.revealedAnswer = current.answer;
        session.status = 'recovered';
        session.completedAt = now;
        feedback = buildRetestFeedback(true, key);
        nextAction = 'record';
        if (report) {
          report.retest = {
            problem: current.text,
            answer: current.answer,
            correct: true,
            recovered: true,
          };
          report.studentMessage = '회복 확인까지 끝냈어요. 이번 유사문제를 스스로 풀었어요.';
          report.teacherReviewed = session.teacherReviewed;
        }
      } else if (session.retest.attempts.length < 2) {
        const nextSimilar = key.similarProblems[1] ?? current;
        session.retest.problemId = nextSimilar.id;
        session.retest.text = nextSimilar.text;
        feedback = buildRetestFeedback(false, key);
        nextAction = 'try_again';
        if (report) {
          report.retest = {
            problem: nextSimilar.text,
            correct: false,
            recovered: false,
          };
        }
      } else {
        session.status = 'paused';
        if (!session.flags.includes('needs_teacher_help')) session.flags.push('needs_teacher_help');
        feedback = '두 번 모두 다시 볼 수 있어요. 이번엔 선생님과 함께 천천히 확인해 볼까요?';
        nextAction = 'teacher_help';
        if (report) {
          report.retest = {
            problem: current.text,
            correct: false,
            recovered: false,
          };
          report.studentMessage = '한 번 더 연습해 볼 수 있어요. 선생님과 함께 확인해도 좋아요.';
          report.teacherReviewed = session.teacherReviewed;
        }
      }
      store.appendAudit(db, {
        action: 'scan.retest',
        actorUid: student.uid,
        actorRole: 'student',
        target: session.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, {
        session,
        correct,
        recovered: session.status === 'recovered',
        feedback,
        nextAction,
        report,
      });
      return;
    }

    const sessionMatch = path.match(/^\/sessions\/([^/]+)$/);
    if (method === 'GET' && sessionMatch) {
      const token = getToken(req);
      const tokenRecord =
        store.resolveToken(db, token, 'student') ?? resolveTeacherToken(db, token);
      if (!tokenRecord) throw new HttpError(401, 'AUTH_REQUIRED', '다시 로그인해 주세요.');
      const session = store.findSession(db, sessionMatch[1]);
      if (!session) throw new HttpError(404, 'SESSION_NOT_FOUND', '스캔을 찾을 수 없어요.');
      let answerKey: ProblemAnswerKey | undefined;
      if (tokenRecord.role === 'student') {
        if (session.studentUid !== tokenRecord.uid) {
          throw new HttpError(403, 'FORBIDDEN', '내 스캔만 볼 수 있어요.');
        }
      } else {
        const teacher = requireTeacher(db, req);
        if (!store.teacherOwnsClassroom(db, teacher, session.classroomCode)) {
          throw new HttpError(403, 'FORBIDDEN', '우리 학급 스캔만 볼 수 있어요.');
        }
        answerKey = db.answerKeys[session.problemId];
      }
      const problem = store.findProblem(db, session.problemId);
      if (!problem) throw new HttpError(404, 'PROBLEM_NOT_FOUND', '문제를 찾을 수 없어요.');
      sendJson(res, 200, {
        session,
        report: reportForSession(db, session),
        problem: publicProblem(problem),
        answerKey,
      });
      return;
    }

    if (method === 'GET' && path === '/teacher/bootstrap') {
      const teacher = requireTeacher(db, req);
      const classroomFilter = url.searchParams.get('classroom')?.trim() || undefined;
      if (classroomFilter && !store.teacherOwnsClassroom(db, teacher, classroomFilter)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급만 볼 수 있어요.');
      }
      const classrooms = teacherClassrooms(db, teacher);
      const sessions = scopedSessions(db, teacher, classroomFilter);
      const students = db.students
        .filter((student) =>
          classrooms.some(
            (classroom) =>
              classroom.code === student.classroomCode &&
              (!classroomFilter || classroom.code === classroomFilter),
          ),
        )
        .map((student) => {
          const studentSessions = sessions.filter((session) => session.studentUid === student.uid);
          return {
            ...student,
            sessions: studentSessions.length,
            recovered: studentSessions.filter((session) => session.status === 'recovered').length,
          };
        });
      const problems = db.problems
        .filter((problem) => problem.teacherId === teacher.uid)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const teacherUsage = scopedAiUsage(db, teacher);
      const response: TeacherBootstrap = {
        teacher,
        classrooms,
        problems: problems.map(publicProblem),
        sessions: sortSummaries(sessions.map((session) => toSummary(db, session))),
        students,
        metrics: buildTeacherMetrics(sessions, teacherUsage),
        heatmap: buildHeatmap(sessions),
        errorDistribution: buildErrorDistribution(sessions),
        aiMode: teacherAiMode(db, teacher),
        aiConnection: aiConnectionStatus(db, teacher.uid, aiModel()),
        aiUsage: buildAiUsage(teacherUsage),
      };
      sendJson(res, 200, response);
      return;
    }

    if (method === 'GET' && path === '/teacher/ai-key') {
      const teacher = requireTeacher(db, req);
      sendJson(res, 200, teacherAiKeyResponse(db, teacher));
      return;
    }

    if (method === 'PUT' && path === '/teacher/ai-key') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req);
      const apiKey = parseGeminiApiKey(body.apiKey);
      await ensureGeminiKeyValid(apiKey);
      saveTeacherApiKey(db, teacher.uid, apiKey, store.nowIso());
      store.appendAudit(db, {
        action: 'ai.key.connect',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: `${AI_PROVIDER}:${aiModel()}`,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, teacherAiKeyResponse(db, teacher));
      return;
    }

    if (method === 'DELETE' && path === '/teacher/ai-key') {
      const teacher = requireTeacher(db, req);
      const removed = removeTeacherApiKey(db, teacher.uid);
      if (removed) {
        store.appendAudit(db, {
          action: 'ai.key.disconnect',
          actorUid: teacher.uid,
          actorRole: 'teacher',
          target: AI_PROVIDER,
        });
        await store.saveDatabase(db);
      }
      sendJson(res, 200, teacherAiKeyResponse(db, teacher));
      return;
    }

    if (method === 'GET' && path === '/teacher/pilot') {
      const teacher = requireTeacher(db, req);
      const classroomFilter = url.searchParams.get('classroom')?.trim() || undefined;
      if (classroomFilter && !store.teacherOwnsClassroom(db, teacher, classroomFilter)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급만 볼 수 있어요.');
      }
      const allSessions = scopedSessions(db, teacher, classroomFilter);
      const includeSamples = url.searchParams.get('samples') === '1';
      const sessions = includeSamples
        ? allSessions
        : allSessions.filter((session) => !session.isSample);
      const analytics = buildPilotAnalytics({
        db,
        sessions,
        evalScenarios: TEACHER_EVAL_SCENARIOS,
        evalLabels: teacherEvalLabels(db, teacher),
        classroomFilter,
        classroomCodes: teacherClassrooms(db, teacher).map((classroom) => classroom.code),
        ownerUid: teacher.uid,
        aiMode: teacherAiMode(db, teacher),
        excludedSamples: allSessions.length - sessions.length,
      });
      sendJson(res, 200, analytics);
      return;
    }

    if (method === 'GET' && path === '/teacher/pilot.csv') {
      const teacher = requireTeacher(db, req);
      const classroomFilter = url.searchParams.get('classroom')?.trim() || undefined;
      if (classroomFilter && !store.teacherOwnsClassroom(db, teacher, classroomFilter)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급만 내려받을 수 있어요.');
      }
      const allSessions = scopedSessions(db, teacher, classroomFilter);
      const includeSamples = url.searchParams.get('samples') === '1';
      const sessions = includeSamples
        ? allSessions
        : allSessions.filter((session) => !session.isSample);
      const analytics = buildPilotAnalytics({
        db,
        sessions,
        evalScenarios: TEACHER_EVAL_SCENARIOS,
        evalLabels: teacherEvalLabels(db, teacher),
        classroomFilter,
        classroomCodes: teacherClassrooms(db, teacher).map((classroom) => classroom.code),
        ownerUid: teacher.uid,
        aiMode: teacherAiMode(db, teacher),
        excludedSamples: allSessions.length - sessions.length,
      });
      sendCsv(
        res,
        `wrong-answer-mri-pilot-${new Date().toISOString().slice(0, 10)}.csv`,
        pilotStatsCsv(analytics),
      );
      return;
    }

    if (method === 'GET' && path === '/teacher/eval') {
      const teacher = requireTeacher(db, req);
      sendJson(res, 200, buildTeacherEvalResponse(db, teacher));
      return;
    }

    if (method === 'GET' && path === '/teacher/eval/export') {
      const teacher = requireTeacher(db, req);
      sendJsonDownload(
        res,
        `wrong-answer-mri-teacher-labels-${new Date().toISOString().slice(0, 10)}.json`,
        buildTeacherEvalExport(db, teacher),
      );
      return;
    }

    if (method === 'POST' && path === '/teacher/eval/labels') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req);
      const scenarioId = asString(body.scenarioId, '시나리오', 1, 80);
      const scenario = TEACHER_EVAL_SCENARIOS.find((item) => item.id === scenarioId);
      if (!scenario) {
        throw new HttpError(404, 'EVAL_SCENARIO_NOT_FOUND', '평가 시나리오를 찾을 수 없어요.');
      }
      const errorType = body.errorType;
      if (typeof errorType !== 'string' || !(errorType in ERROR_TYPES)) {
        throw new HttpError(400, 'INVALID_INPUT', '오류 유형을 골라 주세요.');
      }
      const conceptTag = asString(body.conceptTag, '개념 태그', 2, 60);
      if (!(conceptTag in CONCEPTS) || subjectForConceptTag(conceptTag) !== scenario.subject) {
        throw new HttpError(400, 'INVALID_INPUT', '시나리오 과목과 같은 개념 태그를 골라 주세요.');
      }
      if (errorType === 'fragile_understanding') {
        throw new HttpError(400, 'INVALID_INPUT', '이 평가 세트에서는 설명 확인 라벨을 쓰지 않아요.');
      }
      const note = optionalString(body.note, '교사 메모', 300) ?? '';
      const now = store.nowIso();
      const label: TeacherEvalLabel = {
        scenarioId,
        teacherUid: teacher.uid,
        errorType: errorType as ErrorType,
        conceptTag,
        note,
        labeledBy: teacher.name || teacher.email,
        labeledAt: now,
        status: 'confirmed',
      };
      const index = db.evalLabels.findIndex(
        (item) => item.scenarioId === scenarioId && item.teacherUid === teacher.uid,
      );
      if (index >= 0) db.evalLabels[index] = label;
      else db.evalLabels.unshift(label);
      store.appendAudit(db, {
        action: 'eval.label',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: scenarioId,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { label, eval: buildTeacherEvalResponse(db, teacher) });
      return;
    }

    const evalLabelMatch = path.match(/^\/teacher\/eval\/labels\/([^/]+)$/);
    if (method === 'DELETE' && evalLabelMatch) {
      const teacher = requireTeacher(db, req);
      const scenarioId = evalLabelMatch[1];
      const before = db.evalLabels.length;
      db.evalLabels = db.evalLabels.filter(
        (item) => !(item.scenarioId === scenarioId && item.teacherUid === teacher.uid),
      );
      if (db.evalLabels.length === before) {
        throw new HttpError(404, 'EVAL_LABEL_NOT_FOUND', '저장된 교사 라벨이 없어요.');
      }
      store.appendAudit(db, {
        action: 'eval.label.delete',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: scenarioId,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { deleted: true, eval: buildTeacherEvalResponse(db, teacher) });
      return;
    }

    if (method === 'GET' && path === '/teacher/images/orphans') {
      requireTeacher(db, req);
      const graceHours = Number(url.searchParams.get('graceHours') ?? 24);
      try {
        const preview = await previewOrphanImages(db, { graceHours });
        sendJson(res, 200, preview);
      } catch (error) {
        if (error instanceof UploadListUnsupportedError) {
          throw new HttpError(
            501,
            'UPLOAD_LIST_UNSUPPORTED',
            '이 저장소에서는 이미지 목록을 확인할 수 없어요.',
          );
        }
        throw error;
      }
      return;
    }

    if (method === 'POST' && path === '/teacher/images/orphans/cleanup') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req);
      if (body.confirm !== true) {
        throw new HttpError(400, 'CONFIRM_REQUIRED', '삭제 후보를 확인한 뒤 다시 요청해 주세요.');
      }
      const graceHours = Number(body.graceHours ?? 24);
      try {
        const result = await deleteOrphanImages(db, { graceHours });
        store.appendAudit(db, {
          action: 'images.cleanup',
          actorUid: teacher.uid,
          actorRole: 'teacher',
          target: `deleted:${result.deleted};failed:${result.failed}`,
        });
        await store.saveDatabase(db);
        sendJson(res, 200, result);
      } catch (error) {
        if (error instanceof UploadListUnsupportedError) {
          throw new HttpError(
            501,
            'UPLOAD_LIST_UNSUPPORTED',
            '이 저장소에서는 이미지 목록을 확인할 수 없어요.',
          );
        }
        throw error;
      }
      return;
    }

    if (method === 'POST' && path === '/teacher/uploads') {
      const teacher = requireTeacher(db, req);
      const rawContentTypeHeader = req.headers['content-type'];
      const rawContentType = (
        Array.isArray(rawContentTypeHeader) ? rawContentTypeHeader[0] : rawContentTypeHeader ?? ''
      )
        .split(';')[0]
        .trim()
        .toLowerCase();
      const filenameHeader = req.headers['x-mri-filename'];
      const rawFilename = Array.isArray(filenameHeader) ? filenameHeader[0] : filenameHeader;
      let decodedFilename = '';
      if (rawFilename) {
        try {
          decodedFilename = decodeURIComponent(rawFilename).trim().slice(0, 120);
        } catch {
          decodedFilename = String(rawFilename).trim().slice(0, 120);
        }
      }

      let buffer: Buffer;
      let declared: string | null;
      if (rawContentType.startsWith('image/') || rawContentType === 'application/octet-stream') {
        declared = uploadContentType(rawContentType);
        buffer = await readBinary(req, MAX_UPLOAD_BODY_BYTES);
      } else {
        const body = await readJson(req, MAX_UPLOAD_BODY_BYTES);
        const data = body.data;
        if (typeof data !== 'string' || data.length < 32) {
          throw new HttpError(400, 'INVALID_IMAGE', '이미지 데이터를 확인해 주세요.');
        }
        const raw = data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
        try {
          buffer = Buffer.from(raw, 'base64');
        } catch {
          throw new HttpError(400, 'INVALID_IMAGE', '이미지를 읽지 못했어요.');
        }
        declared =
          typeof body.contentType === 'string' ? uploadContentType(body.contentType) : null;
        if (!decodedFilename && typeof body.filename === 'string') {
          decodedFilename = body.filename.trim().slice(0, 120);
        }
      }
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        throw new HttpError(413, 'IMAGE_TOO_LARGE', '이미지는 3MB 이하로 올려 주세요.');
      }
      const detected = sniffImageContentType(buffer);
      if (!detected || (declared && declared !== detected)) {
        throw new HttpError(
          400,
          'INVALID_IMAGE',
          'PNG·JPEG·WebP 이미지만 올릴 수 있어요.',
        );
      }
      const filename =
        decodedFilename || `problem-${Date.now()}.${detected.split('/')[1]}`;
      const saved = await saveUpload({ buffer, contentType: detected, filename });
      store.appendAudit(db, {
        action: 'upload.image',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: saved.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, {
        upload: {
          id: saved.id,
          url: saved.url,
          contentType: detected,
          size: buffer.length,
          filename,
        },
      });
      return;
    }

    if (method === 'GET' && path === '/teacher/problems/export') {
      const teacher = requireTeacher(db, req);
      const problems: ProblemWithKey[] = db.problems
        .filter((problem) => problem.teacherId === teacher.uid)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((problem) => {
          const answerKey = db.answerKeys[problem.id];
          return answerKey ? { ...problem, answerKey } : null;
        })
        .filter((problem): problem is ProblemWithKey => Boolean(problem));
      const payload: ProblemExport = {
        version: 1,
        exportedAt: store.nowIso(),
        problems,
      };
      sendJsonDownload(
        res,
        `wrong-answer-mri-problems-${new Date().toISOString().slice(0, 10)}.json`,
        payload,
      );
      return;
    }

    if (method === 'POST' && path === '/teacher/problems/import') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req, 4_000_000);
      const rawItems = Array.isArray(body.problems) ? body.problems : Array.isArray(body) ? body : null;
      if (!rawItems || rawItems.length === 0) {
        throw new HttpError(400, 'INVALID_INPUT', '가져올 문제가 없어요.');
      }
      if (rawItems.length > 50) {
        throw new HttpError(400, 'INVALID_INPUT', '한 번에 문제 50개까지 가져올 수 있어요.');
      }
      const created: Array<{ problem: Problem; answerKey: ProblemAnswerKey }> = [];
      for (const raw of rawItems) {
        const item = asRecord(raw, '가져온 문제');
        let problemInput: Record<string, unknown>;
        let keyInput: unknown;
        if (item.answerKey && typeof item.answerKey === 'object') {
          problemInput =
            item.problem && typeof item.problem === 'object' && !Array.isArray(item.problem)
              ? (item.problem as Record<string, unknown>)
              : item;
          keyInput = item.answerKey;
        } else if (item.key && typeof item.key === 'object') {
          problemInput =
            item.problem && typeof item.problem === 'object' && !Array.isArray(item.problem)
              ? (item.problem as Record<string, unknown>)
              : item;
          keyInput = item.key;
        } else {
          throw new HttpError(400, 'INVALID_INPUT', '문제와 답안 키가 함께 있어야 해요.');
        }
        const parsed = parseProblemPayload(teacher, {
          problem: { ...problemInput, assignedClassrooms: [] },
          answerKey: keyInput,
        });
        created.push(parsed);
      }
      for (const parsed of created) {
        db.problems.unshift(parsed.problem);
        db.answerKeys[parsed.problem.id] = parsed.answerKey;
      }
      store.appendAudit(db, {
        action: 'problem.import',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: `count:${created.length}`,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, {
        imported: created.length,
        problems: created.map((item) => item.problem),
      });
      return;
    }

    if (method === 'GET' && path === '/teacher/problems') {
      const teacher = requireTeacher(db, req);
      const problems: ProblemWithKey[] = db.problems
        .filter((problem) => problem.teacherId === teacher.uid)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((problem) => {
          const answerKey = db.answerKeys[problem.id];
          return answerKey ? { ...problem, answerKey } : null;
        })
        .filter((problem): problem is ProblemWithKey => Boolean(problem));
      sendJson(res, 200, { problems });
      return;
    }

    if (method === 'POST' && path === '/teacher/problems') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req);
      const { problem, answerKey } = parseProblemPayload(teacher, body);
      db.problems.unshift(problem);
      db.answerKeys[problem.id] = answerKey;
      store.appendAudit(db, {
        action: 'problem.create',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: problem.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { problem, answerKey });
      return;
    }

    const teacherProblemMatch = path.match(/^\/teacher\/problems\/([^/]+)$/);
    if (teacherProblemMatch) {
      const teacher = requireTeacher(db, req);
      const problem = store.findProblem(db, teacherProblemMatch[1]);
      if (!problem || problem.teacherId !== teacher.uid) {
        throw new HttpError(404, 'PROBLEM_NOT_FOUND', '문제를 찾을 수 없어요.');
      }
      if (method === 'GET') {
        const answerKey = db.answerKeys[problem.id];
        if (!answerKey) throw new HttpError(500, 'ANSWER_KEY_MISSING', '답안 키를 찾을 수 없어요.');
        sendJson(res, 200, { problem, answerKey });
        return;
      }
      if (method === 'PUT') {
        const body = await readJson(req);
        const parsed = parseProblemPayload(teacher, body, problem);
        const index = db.problems.findIndex((item) => item.id === problem.id);
        db.problems[index] = parsed.problem;
        db.answerKeys[problem.id] = parsed.answerKey;
        store.appendAudit(db, {
          action: 'problem.update',
          actorUid: teacher.uid,
          actorRole: 'teacher',
          target: problem.id,
        });
        await store.saveDatabase(db);
        sendJson(res, 200, parsed);
        return;
      }
    }

    const publishMatch = path.match(/^\/teacher\/problems\/([^/]+)\/publish$/);
    if (method === 'POST' && publishMatch) {
      const teacher = requireTeacher(db, req);
      const problem = store.findProblem(db, publishMatch[1]);
      if (!problem || problem.teacherId !== teacher.uid) {
        throw new HttpError(404, 'PROBLEM_NOT_FOUND', '문제를 찾을 수 없어요.');
      }
      const key = db.answerKeys[problem.id];
      if (!key) throw new HttpError(500, 'ANSWER_KEY_MISSING', '답안 키를 찾을 수 없어요.');
      const body = await readJson(req);
      const requested = body.status;
      const status =
        requested === 'draft' || requested === 'archived' || requested === 'published'
          ? requested
          : 'published';
      problem.status = status;
      problem.updatedAt = store.nowIso();
      store.appendAudit(db, {
        action: `problem.${status}`,
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: problem.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { problem, answerKey: key });
      return;
    }

    const assignMatch = path.match(/^\/teacher\/problems\/([^/]+)\/assign$/);
    if (method === 'POST' && assignMatch) {
      const teacher = requireTeacher(db, req);
      const problem = store.findProblem(db, assignMatch[1]);
      if (!problem || problem.teacherId !== teacher.uid) {
        throw new HttpError(404, 'PROBLEM_NOT_FOUND', '문제를 찾을 수 없어요.');
      }
      const body = await readJson(req);
      const codes = asStringArray(body.classroomCodes, '학급', 10).filter((code) =>
        teacher.classroomCodes.includes(code),
      );
      problem.assignedClassrooms = codes;
      problem.updatedAt = store.nowIso();
      await store.saveDatabase(db);
      sendJson(res, 200, { problem });
      return;
    }

    const duplicateMatch = path.match(/^\/teacher\/problems\/([^/]+)\/duplicate$/);
    if (method === 'POST' && duplicateMatch) {
      const teacher = requireTeacher(db, req);
      const problem = store.findProblem(db, duplicateMatch[1]);
      const key = problem ? db.answerKeys[problem.id] : undefined;
      if (!problem || !key || problem.teacherId !== teacher.uid) {
        throw new HttpError(404, 'PROBLEM_NOT_FOUND', '문제를 찾을 수 없어요.');
      }
      const now = store.nowIso();
      const newProblem: Problem = {
        ...problem,
        id: store.newId('prob_'),
        text: `${problem.text} (복사)`,
        status: 'draft',
        assignedClassrooms: [],
        createdAt: now,
        updatedAt: now,
      };
      const newKey: ProblemAnswerKey = { ...key, problemId: newProblem.id };
      db.problems.unshift(newProblem);
      db.answerKeys[newProblem.id] = newKey;
      await store.saveDatabase(db);
      sendJson(res, 200, { problem: newProblem, answerKey: newKey });
      return;
    }

    const deleteSessionMatch = path.match(/^\/teacher\/sessions\/([^/]+)\/delete$/);
    if (method === 'POST' && deleteSessionMatch) {
      const teacher = requireTeacher(db, req);
      const session = store.findSession(db, deleteSessionMatch[1]);
      if (!session) throw new HttpError(404, 'SESSION_NOT_FOUND', '스캔을 찾을 수 없어요.');
      if (!store.teacherOwnsClassroom(db, teacher, session.classroomCode)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급 스캔만 삭제할 수 있어요.');
      }
      db.sessions = db.sessions.filter((item) => item.id !== session.id);
      if (session.reportId) {
        db.reports = db.reports.filter((report) => report.reportId !== session.reportId);
      }
      store.appendAudit(db, {
        action: 'scan.delete',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: session.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { deleted: true });
      return;
    }

    if (method === 'POST' && path === '/teacher/override') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req);
      const sessionId = asString(body.sessionId, '세션', 1, 80);
      const session = store.findSession(db, sessionId);
      if (!session) throw new HttpError(404, 'SESSION_NOT_FOUND', '스캔을 찾을 수 없어요.');
      if (!store.teacherOwnsClassroom(db, teacher, session.classroomCode)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급 스캔만 수정할 수 있어요.');
      }
      const errorType = body.errorType;
      if (typeof errorType !== 'string' || !(errorType in ERROR_TYPES)) {
        throw new HttpError(400, 'INVALID_INPUT', '오류 유형을 골라 주세요.');
      }
      const conceptTag = asString(body.conceptTag, '개념 태그', 2, 60);
      if (!(conceptTag in CONCEPTS)) {
        throw new HttpError(400, 'INVALID_INPUT', '개념 태그를 골라 주세요.');
      }
      const note = optionalString(body.note, '교사 메모', 300) ?? '';
      const now = store.nowIso();
      session.teacherOverride = {
        errorType: errorType as ErrorType,
        conceptTag,
        note,
        updatedBy: teacher.uid,
        updatedAt: now,
      };
      session.teacherReviewed = true;
      session.updatedAt = now;
      const report = reportForSession(db, session);
      if (report) report.teacherReviewed = true;
      store.appendAudit(db, {
        action: 'scan.override',
        actorUid: teacher.uid,
        actorRole: 'teacher',
        target: session.id,
      });
      await store.saveDatabase(db);
      sendJson(res, 200, { session, report });
      return;
    }

    if (method === 'POST' && path === '/teacher/classrooms') {
      const teacher = requireTeacher(db, req);
      const body = await readJson(req);
      const name = asString(body.name, '학급 이름', 2, 24);
      const grade = Number(body.grade);
      if (grade !== 3 && grade !== 4 && grade !== 5 && grade !== 6) {
        throw new HttpError(400, 'INVALID_INPUT', '학년을 골라 주세요.');
      }
      let code = '';
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const suffix = String(Math.floor(Math.random() * 90) + 10);
        const candidate = `MRI-${grade}-${suffix}`;
        if (!store.findClassroom(db, candidate)) {
          code = candidate;
          break;
        }
      }
      if (!code) throw new HttpError(500, 'CODE_GENERATION_FAILED', '학급 코드를 만들지 못했어요.');
      const classroom: Classroom = {
        code,
        name,
        grade,
        teacherId: teacher.uid,
        teacherName: teacher.name,
        createdAt: store.nowIso(),
      };
      db.classrooms.push(classroom);
      teacher.classroomCodes.push(code);
      await store.saveDatabase(db);
      sendJson(res, 200, { classroom });
      return;
    }

    const studentRecordMatch = path.match(/^\/teacher\/students\/([^/]+)$/);
    if (method === 'GET' && studentRecordMatch) {
      const teacher = requireTeacher(db, req);
      const student = store.findStudent(db, studentRecordMatch[1]);
      if (!student) throw new HttpError(404, 'STUDENT_NOT_FOUND', '학생을 찾을 수 없어요.');
      if (!store.teacherOwnsClassroom(db, teacher, student.classroomCode)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급 학생만 볼 수 있어요.');
      }
      const classroom = store.findClassroom(db, student.classroomCode);
      const studentSessions = db.sessions.filter((session) => session.studentUid === student.uid);
      sendJson(res, 200, {
        student,
        classroom,
        sessions: sortSummaries(studentSessions.map((session) => toSummary(db, session))),
        badges: computeBadges(studentSessions),
        stats: computeStudentStats(studentSessions),
        errorDistribution: buildErrorDistribution(studentSessions),
      });
      return;
    }

    if (method === 'GET' && path === '/teacher/export.csv') {
      const teacher = requireTeacher(db, req);
      const classroomFilter = url.searchParams.get('classroom')?.trim() || undefined;
      if (classroomFilter && !store.teacherOwnsClassroom(db, teacher, classroomFilter)) {
        throw new HttpError(403, 'FORBIDDEN', '우리 학급만 내려받을 수 있어요.');
      }
      const sessions = scopedSessions(db, teacher, classroomFilter);
      sendCsv(res, `wrong-answer-mri-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv(db, sessions));
      return;
    }

    throw new HttpError(404, 'NOT_FOUND', '요청한 주소를 찾을 수 없어요.');
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, {
        error: {
          code: error.code,
          message: error.message,
          retryable: error.retryable,
          requestId: reqId,
        },
      });
      return;
    }
    console.error('[mri-api] unhandled error', error instanceof Error ? error.name : 'unknown');
    sendJson(res, 500, {
      error: {
        code: 'INTERNAL',
        message: '연구소 서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.',
        retryable: true,
        requestId: reqId,
      },
    });
  }
}
