import type {
  DocumentData,
  Firestore,
  QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import type {
  Database,
  StorageAdapter,
} from './generated/server/store';
import { diffDatabase } from './firestoreDiff';

const META_DOCUMENT = 'system/mriMeta';
const BATCH_LIMIT = 450;

function cloneDatabase(value: Database): Database {
  return JSON.parse(JSON.stringify(value)) as Database;
}

function cleanData(value: unknown): DocumentData {
  return JSON.parse(JSON.stringify(value)) as DocumentData;
}

function docsToMap<T>(snapshots: QueryDocumentSnapshot[]): Record<string, T> {
  const result: Record<string, T> = {};
  for (const snapshot of snapshots) {
    result[snapshot.id] = snapshot.data() as T;
  }
  return result;
}

function docsToArray<T>(snapshots: QueryDocumentSnapshot[]): T[] {
  return snapshots.map((snapshot) => snapshot.data() as T);
}

/**
 * Firestore storage for the deployed API.
 *
 * Each entity lives in its own collection. `write()` only touches documents
 * that changed since the previous read. The browser never talks to Firestore
 * directly; the Admin SDK bypasses client security rules.
 */
export function createFirestoreStorage(firestore: Firestore): StorageAdapter {
  let previous: Database | null = null;

  async function read(): Promise<Database | null> {
    const metaSnapshot = await firestore.doc(META_DOCUMENT).get();
    if (!metaSnapshot.exists) {
      previous = null;
      return null;
    }

    const [
      classroomSnapshots,
      teacherSnapshots,
      studentSnapshots,
      tokenSnapshots,
      problemSnapshots,
      answerSnapshots,
      sessionSnapshots,
      reportSnapshots,
      usageSnapshots,
      credentialSnapshots,
      auditSnapshots,
      evalLabelSnapshots,
    ] = await Promise.all([
      firestore.collection('classrooms').get(),
      firestore.collection('teachers').get(),
      firestore.collection('students').get(),
      firestore.collection('tokens').get(),
      firestore.collection('problems').get(),
      firestore.collection('problemAnswers').get(),
      firestore.collection('sessions').orderBy('updatedAt', 'desc').get(),
      firestore.collection('reports').orderBy('createdAt', 'desc').get(),
      firestore.collection('aiUsage').orderBy('createdAt', 'desc').limit(1000).get(),
      firestore.collection('aiCredentials').get(),
      firestore.collection('auditLogs').orderBy('createdAt', 'desc').limit(500).get(),
      firestore.collection('evalLabels').get(),
    ]);

    const meta = metaSnapshot.data() as {
      caseCounter?: number;
      createdAt?: string;
    };

    const database: Database = {
      version: 1,
      classrooms: docsToArray(classroomSnapshots.docs),
      teachers: docsToArray(teacherSnapshots.docs),
      students: docsToArray(studentSnapshots.docs),
      tokens: docsToMap(tokenSnapshots.docs),
      problems: docsToArray(problemSnapshots.docs),
      answerKeys: docsToMap(answerSnapshots.docs),
      sessions: docsToArray(sessionSnapshots.docs),
      reports: docsToArray(reportSnapshots.docs),
      aiUsage: docsToArray(usageSnapshots.docs),
      aiCredentials: docsToArray(credentialSnapshots.docs),
      auditLogs: docsToArray(auditSnapshots.docs),
      evalLabels: docsToArray(evalLabelSnapshots.docs),
      caseCounter: typeof meta.caseCounter === 'number' ? meta.caseCounter : 1,
      createdAt:
        typeof meta.createdAt === 'string' ? meta.createdAt : new Date().toISOString(),
    };

    previous = cloneDatabase(database);
    return database;
  }

  async function write(database: Database): Promise<void> {
    const diff = diffDatabase(previous, database);
    const operations = [
      ...diff.sets.map((item) => ({ type: 'set' as const, ...item })),
      ...diff.deletes.map((item) => ({ type: 'delete' as const, ...item })),
    ];

    for (let index = 0; index < operations.length; index += BATCH_LIMIT) {
      const batch = firestore.batch();
      for (const operation of operations.slice(index, index + BATCH_LIMIT)) {
        const ref = firestore.collection(operation.collection).doc(operation.id);
        if (operation.type === 'set') {
          batch.set(ref, cleanData(operation.data));
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }

    if (diff.meta) {
      await firestore.doc(META_DOCUMENT).set(cleanData(diff.meta));
    }

    previous = cloneDatabase(database);
    console.log('[mri-firestore] write', {
      sets: diff.sets.length,
      deletes: diff.deletes.length,
      meta: Boolean(diff.meta),
    });
  }

  return {
    read,
    write,
    cacheTtlMs: 2000,
  };
}

export { META_DOCUMENT };
