function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  return process.argv[index + 1] ?? fallback;
}

const projectId = arg('project', process.env.GCLOUD_PROJECT || '');
const labels = arg('labels', '배포테스트,스캔테스트,앱체크테스트')
  .split(',')
  .map((label) => label.trim())
  .filter(Boolean);
const dryRun = process.argv.includes('--dry-run');

if (!projectId) {
  console.error('사용법: npm run cleanup:test -- --project <firebase-project-id> [--dry-run]');
  process.exit(1);
}

const { initializeApp } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');

initializeApp({ projectId });
const db = getFirestore();

async function main() {
  const [studentsSnap, sessionsSnap, reportsSnap, tokensSnap] = await Promise.all([
    db.collection('students').get(),
    db.collection('sessions').get(),
    db.collection('reports').get(),
    db.collection('tokens').get(),
  ]);

  const students = studentsSnap.docs.filter((doc) => labels.includes(doc.get('label')));
  const studentUids = new Set(students.map((doc) => doc.id));
  const sessions = sessionsSnap.docs.filter((doc) => studentUids.has(doc.get('studentUid')));
  const sessionIds = new Set(sessions.map((doc) => doc.id));
  const reports = reportsSnap.docs.filter((doc) => sessionIds.has(doc.get('sessionId')));
  const tokens = tokensSnap.docs.filter((doc) => studentUids.has(doc.get('uid')));

  const summary = {
    projectId,
    labels,
    students: students.map((doc) => ({ id: doc.id, label: doc.get('label') })),
    sessions: sessions.length,
    reports: reports.length,
    tokens: tokens.length,
    dryRun,
  };
  console.log(JSON.stringify(summary, null, 2));

  if (dryRun) {
    console.log('[cleanup] dry-run: no documents deleted');
    return;
  }

  const docs = [...students, ...sessions, ...reports, ...tokens];
  for (let index = 0; index < docs.length; index += 450) {
    const batch = db.batch();
    for (const doc of docs.slice(index, index + 450)) batch.delete(doc.ref);
    await batch.commit();
  }
  console.log(`[cleanup] deleted ${docs.length} documents`);
}

main().catch((error) => {
  console.error('[cleanup] failed', error);
  process.exitCode = 1;
});
