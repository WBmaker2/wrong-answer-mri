import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { Database } from './store';
import * as store from './store';
import { configureExternalAuth, TeacherAllowlistUnavailableError } from './externalAuth';
import { handleMriApi } from './api';
import { configureUploadStore } from './uploads';

let server: Server | null = null;
let base = '';
let memory: Database | null = null;
let studentToken = '';
let teacherToken = '';
const uploads = new Map<string, Buffer>();
const uploadTimes = new Map<string, string>();
const VALID_GEMINI_KEY = 'AIza-test-valid-key-1234';
let geminiServer: Server | null = null;
let geminiGenerateCalls = 0;
let geminiConceptTag = '';

async function request(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    appCheck?: string;
    customAuth?: boolean;
    body?: unknown;
  } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers[options.customAuth ? 'x-mri-authorization' : 'Authorization'] =
      `Bearer ${options.token}`;
  }
  if (options.appCheck) headers['x-firebase-appcheck'] = options.appCheck;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const json = (await response.json()) as any;
  return { status: response.status, json };
}

beforeAll(async () => {
  process.env.MRI_SEED_SAMPLES = '1';
  process.env.MRI_REQUIRE_FIREBASE_IDENTITY = '1';
  process.env.MRI_ALLOW_CODE_LOGIN = '0';
  process.env.MRI_ALLOW_DEMO = '0';
  process.env.MRI_ENFORCE_APP_CHECK = '0';

  store.configureStorage({
    read: async () =>
      memory ? (JSON.parse(JSON.stringify(memory)) as Database) : null,
    write: async (next) => {
      memory = JSON.parse(JSON.stringify(next)) as Database;
    },
    cacheTtlMs: 0,
  });

  configureUploadStore({
    put: async ({ id, buffer, contentType }) => {
      const extension = contentType === 'image/png' ? 'png' : 'jpg';
      const name = `${id}.${extension}`;
      uploads.set(name, buffer);
      uploadTimes.set(name, new Date().toISOString());
      return { url: `/api/uploads/${name}` };
    },
    get: async (id) => {
      const buffer = uploads.get(id);
      return buffer ? { buffer, contentType: id.endsWith('.png') ? 'image/png' : 'image/jpeg' } : null;
    },
    list: async () =>
      Array.from(uploads.entries()).map(([name, buffer]) => ({
        name,
        size: buffer.length,
        createdAt: uploadTimes.get(name) ?? new Date().toISOString(),
      })),
    delete: async (name) => uploads.delete(name),
  });

  configureExternalAuth({
    verifyStudent: async (token) => {
      if (token === 'student-id-token') return { uid: 'firebase-student-1' };
      throw new Error('invalid student token');
    },
    verifyTeacher: async (token) => {
      if (token === 'teacher-id-token') {
        return { uid: 'google-teacher-1', email: 'Teacher@mri-lab.local', name: '구글 이름' };
      }
      if (token === 'teacher-alias-token') {
        return { uid: 'google-teacher-2', email: 'teacher.alias@mri-lab.local' };
      }
      if (token === 'new-teacher-token') {
        return { uid: 'google-teacher-3', email: 'new.teacher@mri-lab.local', name: '새 선생님' };
      }
      if (token === 'allowlist-down-token') throw new TeacherAllowlistUnavailableError('down');
      throw new Error('TEACHER_NOT_ALLOWED');
    },
    verifyAppCheck: async (token) => {
      if (token === 'app-check-token') return;
      throw new Error('invalid app check token');
    },
  });

  geminiServer = createServer((req, res) => {
    const url = req.url ?? '';
    const key = req.headers['x-goog-api-key'];
    if (key !== VALID_GEMINI_KEY) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: { code: 401, message: 'invalid API key' } }));
      return;
    }
    if (req.method === 'GET' && url === '/v1beta/models/gemini-3.5-flash-lite') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ name: 'models/gemini-3.5-flash-lite' }));
      return;
    }
    if (
      req.method === 'POST' &&
      url === '/v1beta/models/gemini-3.5-flash-lite:generateContent'
    ) {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      req.on('end', () => {
        geminiGenerateCalls += 1;
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          contents?: Array<{ parts?: Array<{ text?: string }> }>;
          systemInstruction?: { parts?: Array<{ text?: string }> };
        };
        const prompt = `${body.systemInstruction?.parts?.[0]?.text ?? ''}\n${body.contents?.[0]?.parts?.[0]?.text ?? ''}`;
        const isDiagnosis = prompt.includes('최종 진단과 처방을 JSON으로 출력해');
        const tagMatch = prompt.match(/허용 개념 태그: ([^\n]+)/);
        const allowedTags = (tagMatch?.[1] ?? '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean);
        const conceptTag = geminiConceptTag || allowedTags[0] || 'fraction-compare';
        const payload = isDiagnosis
          ? {
              diagnosis: {
                errorType: 'concept_gap',
                conceptTag,
                confidence: 0.7,
                evidence: ['그냥 생각나서'],
                prerequisite: '선수 개념',
                secondary: null,
                summary: '풀이에서 규칙을 충분히 설명하지 않은 지점이에요.',
              },
              prescription: {
                title: '풀이 규칙을 말로 설명해요',
                body: '어떤 규칙으로 답을 골랐는지 말로 설명해 보세요.',
                example: '친구에게 푸는 방법을 차근차근 말해 보아요.',
                nextQuestion: '이 문제에서 가장 먼저 무엇을 확인했나요?',
              },
            }
          : {
              message:
                '‘그냥 생각나서’라고 했어요. 어떤 규칙을 떠올렸는지 더 들려줄 수 있나요?',
              probeType: 'explain',
              hypothesis: {
                errorType: 'concept_gap',
                conceptTag,
                confidence: 0.6,
              },
              evidence: ['그냥 생각나서'],
              shouldStop: false,
              safety: { givesAnswer: false, shaming: false },
            };
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: JSON.stringify(payload) }] },
                finishReason: 'STOP',
              },
            ],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 },
          }),
        );
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve, reject) => {
    geminiServer!.once('error', reject);
    geminiServer!.listen(0, '127.0.0.1', () => resolve());
  });
  const geminiAddress = geminiServer.address();
  if (!geminiAddress || typeof geminiAddress === 'string') {
    throw new Error('gemini address missing');
  }
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${geminiAddress.port}`;
  process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
  process.env.MRI_CREDENTIAL_SECRET = 'test-credential-secret';

  server = createServer((req, res) => {
    void handleMriApi(req, res);
  });
  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject);
    server!.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server address missing');
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  configureExternalAuth(null);
  configureUploadStore(null);
  delete process.env.GEMINI_BASE_URL;
  delete process.env.GEMINI_MODEL;
  delete process.env.MRI_CREDENTIAL_SECRET;
  if (server) {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
  if (geminiServer) {
    await new Promise<void>((resolve) => geminiServer!.close(() => resolve()));
  }
});

describe('firebase-auth API bridge', () => {
  it('reports Firebase auth mode and disables local-only switches', async () => {
    const health = await request('/api/health');
    expect(health.status).toBe(200);
    expect(health.json.authMode).toBe('firebase');
    expect(health.json.codeLogin).toBe(false);
    expect(health.json.demo).toBe(false);
    expect(health.json.aiBudget.dailyCallLimit).toBe(1000);
    expect(health.json.aiBudget.blocked).toBe(false);
    expect(health.json.byok).toBe(true);
    expect(health.json.aiProvider).toBe('gemini');
    expect(health.json.model).toBe('gemini-3.5-flash-lite');
  });

  it('joins a student with a verified Firebase identity and reuses the UID', async () => {
    const joined = await request('/api/join', {
      method: 'POST',
      token: 'student-id-token',
      body: { code: 'MRI-5-2', nickname: '파이어학생' },
    });
    expect(joined.status).toBe(200);
    expect(joined.json.student.uid).toBe('firebase-student-1');
    studentToken = joined.json.token;

    const bootstrap = await request('/api/student/bootstrap', {
      token: studentToken,
    });
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.json.student.label).toBe('파이어학생');
    expect(bootstrap.json.problems.length).toBe(24);
    expect(bootstrap.json.sessions.length).toBe(0);

    const rejoined = await request('/api/join', {
      method: 'POST',
      token: 'student-id-token',
      body: { code: 'MRI-6-1', nickname: '파이어학생2' },
    });
    expect(rejoined.status).toBe(200);
    expect(rejoined.json.student.uid).toBe('firebase-student-1');
    expect(rejoined.json.student.classroomCode).toBe('MRI-6-1');
  });

  it('signs an allowlisted Google teacher in and exposes their seeded classrooms', async () => {
    const login = await request('/api/teacher/firebase-login', {
      method: 'POST',
      token: 'teacher-id-token',
      body: {},
    });
    expect(login.status).toBe(200);
    expect(login.json.teacher.email).toBe('teacher@mri-lab.local');
    expect(login.json.teacher.classroomCodes).toHaveLength(4);
    teacherToken = login.json.token;

    const bootstrap = await request('/api/teacher/bootstrap', {
      token: teacherToken,
    });
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.json.problems).toHaveLength(62);
    expect(bootstrap.json.classrooms).toHaveLength(4);
    expect(bootstrap.json.sessions).toHaveLength(8);
    expect(bootstrap.json.students.length).toBeGreaterThanOrEqual(7);
    expect(bootstrap.json.aiMode).toBe('rules');
  });

  it('never lets a valid Gemini key open the teacher area', async () => {
    const before = await store.loadDatabase();
    for (const path of ['/api/teacher/gemini-login', '/api/teacher/gemini-key/verify']) {
      const response = await request(path, {
        method: 'POST',
        body: { apiKey: VALID_GEMINI_KEY },
      });
      expect(response.status).toBe(404);
      expect(response.json.token).toBeUndefined();
    }
    const connect = await request('/api/teacher/ai-key', {
      method: 'PUT',
      body: { apiKey: VALID_GEMINI_KEY },
    });
    expect(connect.status).toBe(401);
    const after = await store.loadDatabase();
    expect(after.aiCredentials).toHaveLength(0);
    expect(Object.keys(after.tokens)).toEqual(Object.keys(before.tokens));
  });

  it('rejects missing, unapproved and uncheckable teacher identities', async () => {
    const login = (token: string | null) =>
      request('/api/teacher/firebase-login', { method: 'POST', token, body: {} });

    const missing = await login(null);
    expect(missing.status).toBe(401);
    expect(missing.json.error.code).toBe('FIREBASE_AUTH_REQUIRED');

    for (const token of ['bad-teacher-token', 'student-id-token', studentToken]) {
      const rejected = await login(token);
      expect(rejected.status).toBe(403);
      expect(rejected.json.error.code).toBe('TEACHER_NOT_ALLOWED');
    }

    const outage = await login('allowlist-down-token');
    expect(outage.status).toBe(503);
    expect(outage.json.error.code).toBe('TEACHER_CHECK_UNAVAILABLE');
  });

  it('cuts off teacher sessions that were not opened with Google', async () => {
    const db = await store.loadDatabase();
    const teacher = db.teachers.find((item) => item.email === 'teacher@mri-lab.local')!;
    // Same shape as the sessions the old Gemini-key login left in Firestore.
    const oldToken = store.issueToken(db, 'teacher', teacher.uid);
    const sessionId = db.sessions[0].id;
    await store.saveDatabase(db);

    for (const path of ['/api/teacher/bootstrap', '/api/teacher/ai-key', `/api/sessions/${sessionId}`]) {
      const blocked = await request(path, { token: oldToken });
      expect(blocked.status).toBe(401);
      expect(blocked.json.error.code).toBe('AUTH_REQUIRED');
      const allowed = await request(path, { token: teacherToken });
      expect(allowed.status).toBe(200);
    }
  });

  it('does not open a scan with an expired session', async () => {
    const db = await store.loadDatabase();
    const teacher = db.teachers.find((item) => item.email === 'teacher@mri-lab.local')!;
    const expired = store.issueToken(db, 'teacher', teacher.uid, 'google');
    db.tokens[expired].expiresAt = '2020-01-01T00:00:00.000Z';
    await store.saveDatabase(db);
    const blocked = await request(`/api/sessions/${db.sessions[0].id}`, { token: expired });
    expect(blocked.status).toBe(401);
  });

  it('maps a linked Google account to the same teacher and isolates a new one', async () => {
    const db = await store.loadDatabase();
    const primary = db.teachers.find((item) => item.email === 'teacher@mri-lab.local')!;
    primary.emails = [...(primary.emails ?? []), 'teacher.alias@mri-lab.local'];
    await store.saveDatabase(db);

    const alias = await request('/api/teacher/firebase-login', {
      method: 'POST',
      token: 'teacher-alias-token',
      body: {},
    });
    expect(alias.status).toBe(200);
    expect(alias.json.teacher.uid).toBe(primary.uid);

    const other = await request('/api/teacher/firebase-login', {
      method: 'POST',
      token: 'new-teacher-token',
      body: {},
    });
    expect(other.status).toBe(200);
    expect(other.json.teacher.uid).toBe('google-teacher-3');
    const otherToken = other.json.token as string;
    const bootstrap = await request('/api/teacher/bootstrap', { token: otherToken });
    expect(bootstrap.json.classrooms).toHaveLength(0);
    expect(bootstrap.json.sessions).toHaveLength(0);
    const foreign = await request(`/api/sessions/${db.sessions[0].id}`, { token: otherToken });
    expect(foreign.status).toBe(403);

    // A colleague's key stays on their own account.
    const connected = await request('/api/teacher/ai-key', {
      method: 'PUT',
      token: otherToken,
      body: { apiKey: VALID_GEMINI_KEY },
    });
    expect(connected.status).toBe(200);
    const mine = await request('/api/teacher/ai-key', { token: teacherToken });
    expect(mine.json.connection.connected).toBe(false);
    await request('/api/teacher/ai-key', { method: 'DELETE', token: otherToken });
  });

  it('exposes pilot analytics and the teacher label scenarios', async () => {
    const pilot = await request('/api/teacher/pilot', { token: teacherToken });
    expect(pilot.status).toBe(200);
    expect(pilot.json.subjects).toHaveLength(4);
    expect(pilot.json.eval.total).toBe(30);
    expect(pilot.json.pricing.currency).toBe('USD');
    expect(pilot.json.summary.scans).toBe(0);
    expect(pilot.json.excludedSamples).toBe(8);

    const withSamples = await request('/api/teacher/pilot?samples=1', {
      token: teacherToken,
    });
    expect(withSamples.json.summary.scans).toBe(8);
    expect(withSamples.json.excludedSamples).toBe(0);

    const evalResponse = await request('/api/teacher/eval', { token: teacherToken });
    expect(evalResponse.status).toBe(200);
    expect(evalResponse.json.counts.total).toBe(30);
    expect(evalResponse.json.counts.labeled).toBe(0);
    expect(evalResponse.json.scenarios).toHaveLength(30);
  });

  it('saves, exports and resets a teacher eval label', async () => {
    const saved = await request('/api/teacher/eval/labels', {
      method: 'POST',
      token: teacherToken,
      body: {
        scenarioId: 'teacher-sci-state-01',
        errorType: 'concept_gap',
        conceptTag: 'science-state',
        note: '물이 사라진다고 생각한 개념 오류예요.',
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.json.label.status).toBe('confirmed');
    expect(saved.json.eval.counts.labeled).toBe(1);

    const exported = await fetch(`${base}/api/teacher/eval/export`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    expect(exported.status).toBe(200);
    const exportBody = (await exported.json()) as { labels: Array<{ scenarioId: string }> };
    expect(exportBody.labels).toHaveLength(1);
    expect(exportBody.labels[0].scenarioId).toBe('teacher-sci-state-01');

    const pilot = await request('/api/teacher/pilot', { token: teacherToken });
    expect(pilot.json.eval.labeled).toBe(1);

    const reset = await request('/api/teacher/eval/labels/teacher-sci-state-01', {
      method: 'DELETE',
      token: teacherToken,
    });
    expect(reset.status).toBe(200);
    expect(reset.json.eval.counts.labeled).toBe(0);
  });

  it('rejects a label with a concept tag from another subject', async () => {
    const rejected = await request('/api/teacher/eval/labels', {
      method: 'POST',
      token: teacherToken,
      body: {
        scenarioId: 'teacher-kor-vocab-01',
        errorType: 'concept_gap',
        conceptTag: 'science-sound',
      },
    });
    expect(rejected.status).toBe(400);
    expect(rejected.json.error.code).toBe('INVALID_INPUT');
  });

  it('exports the problem bank and imports a copy as a draft', async () => {
    const exported = await fetch(`${base}/api/teacher/problems/export`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    expect(exported.status).toBe(200);
    const exportBody = (await exported.json()) as {
      version: number;
      problems: Array<{ id: string; text: string; status: string }>;
    };
    expect(exportBody.version).toBe(1);
    expect(exportBody.problems).toHaveLength(62);

    const before = await request('/api/teacher/problems', { token: teacherToken });
    const source = before.json.problems[0];
    const imported = await request('/api/teacher/problems/import', {
      method: 'POST',
      token: teacherToken,
      body: { problems: [source] },
    });
    expect(imported.status).toBe(200);
    expect(imported.json.imported).toBe(1);
    expect(imported.json.problems).toHaveLength(1);
    expect(imported.json.problems[0].id).not.toBe(source.id);
    expect(imported.json.problems[0].status).toBe('draft');
    expect(imported.json.problems[0].assignedClassrooms).toEqual([]);

    const after = await request('/api/teacher/problems', { token: teacherToken });
    expect(after.json.problems).toHaveLength(63);
  });

  it('uploads a PNG to the configured store and rejects non-images', async () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const uploaded = await request('/api/teacher/uploads', {
      method: 'POST',
      token: teacherToken,
      body: { filename: 'pixel.png', contentType: 'image/png', data: png },
    });
    expect(uploaded.status).toBe(200);
    expect(uploaded.json.upload.url).toMatch(/^\/api\/uploads\/up_.+\.png$/);
    expect(uploaded.json.upload.size).toBeGreaterThan(0);

    const image = await fetch(`${base}${uploaded.json.upload.url}`);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    const bytes = Buffer.from(await image.arrayBuffer());
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    const binary = await fetch(`${base}/api/teacher/uploads`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${teacherToken}`,
        'Content-Type': 'image/png',
        'x-mri-filename': encodeURIComponent('binary.png'),
      },
      body: Buffer.from(png, 'base64'),
    });
    expect(binary.status).toBe(200);
    const binaryBody = (await binary.json()) as {
      upload: { url: string; filename: string; contentType: string };
    };
    expect(binaryBody.upload.filename).toBe('binary.png');
    expect(binaryBody.upload.contentType).toBe('image/png');
    expect(binaryBody.upload.url).toMatch(/^\/api\/uploads\/up_.+\.png$/);

    const rejected = await request('/api/teacher/uploads', {
      method: 'POST',
      token: teacherToken,
      body: {
        filename: 'fake.png',
        contentType: 'image/png',
        data: Buffer.from('this is definitely not a png image but it is long enough').toString(
          'base64',
        ),
      },
    });
    expect(rejected.status).toBe(400);
    expect(rejected.json.error.code).toBe('INVALID_IMAGE');
  });

  it('previews and cleans orphan images only with confirmation', async () => {
    for (const name of uploads.keys()) {
      uploadTimes.set(name, '2026-11-01T00:00:00.000Z');
    }
    const preview = await request('/api/teacher/images/orphans?graceHours=24', {
      token: teacherToken,
    });
    expect(preview.status).toBe(200);
    expect(preview.json.totalUploads).toBe(2);
    expect(preview.json.referencedUploads).toBe(0);
    expect(preview.json.candidates).toHaveLength(2);

    const rejected = await request('/api/teacher/images/orphans/cleanup', {
      method: 'POST',
      token: teacherToken,
      body: { graceHours: 24 },
    });
    expect(rejected.status).toBe(400);
    expect(rejected.json.error.code).toBe('CONFIRM_REQUIRED');

    const cleaned = await request('/api/teacher/images/orphans/cleanup', {
      method: 'POST',
      token: teacherToken,
      body: { confirm: true, graceHours: 24 },
    });
    expect(cleaned.status).toBe(200);
    expect(cleaned.json.deleted).toBe(2);
    expect(cleaned.json.failed).toBe(0);

    const after = await request('/api/teacher/images/orphans?graceHours=24', {
      token: teacherToken,
    });
    expect(after.json.totalUploads).toBe(0);
  });

  it('blocks classroom-code and demo-student endpoints in deployed mode', async () => {
    const codeLogin = await request('/api/teacher/login', {
      method: 'POST',
      body: { code: 'MRI-TEACHER' },
    });
    expect(codeLogin.status).toBe(403);
    expect(codeLogin.json.error.code).toBe('CODE_LOGIN_DISABLED');

    const demo = await request('/api/demo/student', { method: 'POST' });
    expect(demo.status).toBe(403);
    expect(demo.json.error.code).toBe('DEMO_DISABLED');

    const anonymousJoin = await request('/api/join', {
      method: 'POST',
      body: { code: 'MRI-5-2', nickname: '무명' },
    });
    expect(anonymousJoin.status).toBe(401);
    expect(anonymousJoin.json.error.code).toBe('FIREBASE_AUTH_REQUIRED');
  });

  it('enforces App Check when the deployment flag is on', async () => {
    process.env.MRI_ENFORCE_APP_CHECK = '1';
    try {
      const blocked = await request('/api/student/bootstrap', {
        token: studentToken,
      });
      expect(blocked.status).toBe(401);
      expect(blocked.json.error.code).toBe('APP_CHECK_REQUIRED');

      const allowed = await request('/api/student/bootstrap', {
        token: studentToken,
        appCheck: 'app-check-token',
      });
      expect(allowed.status).toBe(200);
    } finally {
      process.env.MRI_ENFORCE_APP_CHECK = '0';
    }
  });

  it('accepts app tokens through the Cloud Run-safe custom header', async () => {
    const bootstrap = await request('/api/student/bootstrap', {
      token: studentToken,
      customAuth: true,
    });
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.json.student.uid).toBe('firebase-student-1');
  });

  it('connects a teacher BYOK Gemini key and uses it for that classroom only', async () => {
    const before = await request('/api/teacher/ai-key', { token: teacherToken });
    expect(before.status).toBe(200);
    expect(before.json.connection).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      connected: false,
      keyHint: null,
    });
    expect(before.json.budget.callsToday).toBe(0);

    const invalid = await request('/api/teacher/ai-key', {
      method: 'PUT',
      token: teacherToken,
      body: { apiKey: 'AIza-invalid-key-0000' },
    });
    expect(invalid.status).toBe(400);
    expect(invalid.json.error.code).toBe('AI_KEY_INVALID');

    const connected = await request('/api/teacher/ai-key', {
      method: 'PUT',
      token: teacherToken,
      body: { apiKey: VALID_GEMINI_KEY },
    });
    expect(connected.status).toBe(200);
    expect(connected.json.connection).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      connected: true,
      keyHint: '••••1234',
    });
    expect(JSON.stringify(connected.json)).not.toContain(VALID_GEMINI_KEY);

    const stored = await store.loadDatabase();
    const teacher = stored.teachers.find((item) => item.email === 'teacher@mri-lab.local')!;
    const credential = stored.aiCredentials.find((item) => item.teacherUid === teacher.uid)!;
    expect(credential.encryptedKey.startsWith('enc:v1:')).toBe(true);
    expect(credential.encryptedKey).not.toContain(VALID_GEMINI_KEY);

    const bootstrap = await request('/api/teacher/bootstrap', { token: teacherToken });
    expect(bootstrap.json.aiMode).toBe('ai');
    expect(bootstrap.json.aiConnection.connected).toBe(true);
    expect(JSON.stringify(bootstrap.json)).not.toContain(VALID_GEMINI_KEY);

    const studentBootstrap = await request('/api/student/bootstrap', { token: studentToken });
    expect(studentBootstrap.json.aiMode).toBe('ai');
    const problem = studentBootstrap.json.problems[0] as {
      id: string;
      conceptTags: string[];
    };
    geminiConceptTag = problem.conceptTags[0];

    const started = await request('/api/scan/start', {
      method: 'POST',
      token: studentToken,
      body: {
        problemId: problem.id,
        studentAnswer: '3',
        studentReasoning: '그냥 생각나서 그렇게 답했어요.',
      },
    });
    expect(started.status).toBe(200);
    expect(started.json.session.aiMode).toBe('ai');
    const sessionId = started.json.session.id as string;
    for (const message of ['왜 그렇게 생각했는지 잘 모르겠어요.', '그냥 느낌으로 골랐어요.']) {
      const reply = await request('/api/scan/reply', {
        method: 'POST',
        token: studentToken,
        body: { sessionId, message },
      });
      expect(reply.status).toBe(200);
    }
    const callsBeforeFinish = geminiGenerateCalls;
    const finished = await request('/api/scan/finish', {
      method: 'POST',
      token: studentToken,
      body: { sessionId },
    });
    expect(finished.status).toBe(200);
    expect(finished.json.session.diagnosisSource).toBe('ai');
    expect(geminiGenerateCalls).toBeGreaterThan(callsBeforeFinish);

    const afterKey = await request('/api/teacher/ai-key', { token: teacherToken });
    expect(afterKey.json.budget.callsToday).toBeGreaterThan(0);
    const dbAfter = await store.loadDatabase();
    expect(dbAfter.aiUsage.some((usage) => usage.aiKeyOwnerUid === teacher.uid)).toBe(true);

    const disconnected = await request('/api/teacher/ai-key', {
      method: 'DELETE',
      token: teacherToken,
    });
    expect(disconnected.status).toBe(200);
    expect(disconnected.json.connection.connected).toBe(false);
    expect(disconnected.json.connection.keyHint).toBeNull();

    const teacherOff = await request('/api/teacher/bootstrap', { token: teacherToken });
    expect(teacherOff.json.aiMode).toBe('rules');
    const studentOff = await request('/api/student/bootstrap', { token: studentToken });
    expect(studentOff.json.aiMode).toBe('rules');
  });
});
