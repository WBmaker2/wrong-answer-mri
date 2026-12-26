import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  return process.argv[index + 1] ?? fallback;
}

const emulator = process.argv.includes('--emulator');
const reset = process.argv.includes('--reset');
const withSamples = process.argv.includes('--with-samples');
const projectArg = arg('project');
const projectId = projectArg || (emulator ? 'demo-wrong-answer-mri' : '');
const teacherEmail = arg('teacher-email', process.env.MRI_SEED_TEACHER_EMAIL || '')
  .trim()
  .toLowerCase();
const teacherName = arg('teacher-name', teacherEmail.split('@')[0] || '선생님');
const additionalTeacherEmails = arg('additional-teacher-emails', '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);
const teacherEmails = [...new Set([teacherEmail, ...additionalTeacherEmails])];

if (!projectId) {
  console.error('사용법: npm run seed:cloud -- --project <firebase-project-id> --teacher-email <email>');
  process.exit(1);
}
if (!teacherEmail) {
  console.error('--teacher-email이 필요합니다.');
  process.exit(1);
}

if (emulator) {
  process.env.FIRESTORE_EMULATOR_HOST =
    process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  process.env.GCLOUD_PROJECT = projectId;
}

const { initializeApp } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');

let seedProblems;
let seedAnswerKeys;
let seedClassrooms;
let buildSampleData;

try {
  ({ SEED_PROBLEMS: seedProblems, SEED_ANSWER_KEYS: seedAnswerKeys } = await import(
    '../lib/generated/server/seed/problems.js'
  ));
  ({ SEED_CLASSROOMS: seedClassrooms, buildSampleData } = await import(
    '../lib/generated/server/seed/samples.js'
  ));
} catch (error) {
  console.error('functions 빌드 결과를 찾을 수 없습니다. 먼저 `npm --prefix functions run build`를 실행하세요.');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const teacherUid = `teacher_${createHash('sha256')
  .update(teacherEmail)
  .digest('hex')
  .slice(0, 16)}`;
const classroomCodes = seedClassrooms.map((classroom) => classroom.code);
const teacher = {
  uid: teacherUid,
  email: teacherEmail,
  emails: teacherEmails,
  name: teacherName,
  classroomCodes,
};
const classrooms = seedClassrooms.map((classroom) => ({
  ...classroom,
  teacherId: teacherUid,
  teacherName,
}));
const problems = seedProblems.map((problem) => ({
  ...problem,
  teacherId: teacherUid,
}));
const answerKeys = seedAnswerKeys;

const samples = withSamples
  ? buildSampleData(problems)
  : { students: [], sessions: [], reports: [] };

const createdAt = new Date().toISOString();
const caseCounter = withSamples ? 9 : 1;
const meta = { version: 1, caseCounter, createdAt };

const allowlist = {
  emails: teacherEmails,
  entries: teacherEmails.map((email) => ({
    email,
    name: teacherName,
    createdAt,
    updatedAt: createdAt,
  })),
  updatedAt: createdAt,
  updatedBy: 'seed',
};

const collections = {
  classrooms: classrooms.map((item) => [item.code, item]),
  teachers: [[teacher.uid, teacher]],
  students: samples.students.map((item) => [item.uid, item]),
  tokens: [],
  problems: problems.map((item) => [item.id, item]),
  problemAnswers: Object.entries(answerKeys),
  sessions: samples.sessions.map((item) => [item.id, item]),
  reports: samples.reports.map((item) => [item.reportId, item]),
  aiUsage: [],
  auditLogs: [],
  evalLabels: [],
};

function clean(value) {
  return JSON.parse(JSON.stringify(value));
}

if (process.argv.includes('--dry-run')) {
  console.log(
    JSON.stringify(
      {
        projectId,
        teacherEmail,
        teacherUid,
        classrooms: classroomCodes,
        problems: problems.length,
        answerKeys: Object.keys(answerKeys).length,
        sessions: samples.sessions.length,
        reports: samples.reports.length,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

async function main() {
  initializeApp({ projectId });
  const db = getFirestore();

  if (reset) {
    for (const name of Object.keys(collections)) {
      await db.recursiveDelete(db.collection(name));
    }
    console.log('[seed] cleared existing collections');
  }

  const existingMetaSnapshot = reset ? null : await db.doc('system/mriMeta').get();
  const existingMeta = existingMetaSnapshot?.exists ? existingMetaSnapshot.data() : null;
  const nextMeta = {
    ...meta,
    caseCounter:
      existingMeta && typeof existingMeta.caseCounter === 'number'
        ? Math.max(meta.caseCounter, existingMeta.caseCounter)
        : meta.caseCounter,
    createdAt:
      existingMeta && typeof existingMeta.createdAt === 'string'
        ? existingMeta.createdAt
        : meta.createdAt,
  };

  for (const [name, docs] of Object.entries(collections)) {
    for (let index = 0; index < docs.length; index += 450) {
      const batch = db.batch();
      for (const [id, data] of docs.slice(index, index + 450)) {
        batch.set(db.collection(name).doc(id), clean(data));
      }
      await batch.commit();
    }
    console.log(`[seed] ${name}: ${docs.length}`);
  }

  await db.doc('system/mriMeta').set(nextMeta);
  await db.doc('system/teacherAllowlist').set(allowlist);

  console.log('[seed] 완료');
  console.log(`[seed] project: ${projectId}`);
  console.log(`[seed] teacher: ${teacherEmail} (${teacherUid})`);
  console.log(`[seed] classrooms: ${classroomCodes.join(', ')}`);
  console.log(`[seed] problems: ${problems.length}`);
  console.log(`[seed] samples: ${withSamples ? samples.sessions.length : 0}`);
  console.log('[seed] 다음 단계: 교사 Google 로그인 → 설정에서 Gemini API 키 연결 → 학급 코드 공유');
}

main().catch((error) => {
  console.error('[seed] 실패', error);
  process.exitCode = 1;
});
