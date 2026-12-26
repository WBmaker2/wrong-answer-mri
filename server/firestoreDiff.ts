import type { Database } from './store';

export type CollectionName =
  | 'classrooms'
  | 'teachers'
  | 'students'
  | 'tokens'
  | 'problems'
  | 'problemAnswers'
  | 'sessions'
  | 'reports'
  | 'aiUsage'
  | 'aiCredentials'
  | 'auditLogs'
  | 'evalLabels';

export interface DocumentWrite {
  collection: CollectionName;
  id: string;
  data: unknown;
}

export interface DocumentDelete {
  collection: CollectionName;
  id: string;
}

export interface DatabaseDiff {
  sets: DocumentWrite[];
  deletes: DocumentDelete[];
  meta: Pick<Database, 'version' | 'caseCounter' | 'createdAt'> | null;
}

function entriesById<T>(items: T[], idOf: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) map.set(idOf(item), item);
  return map;
}

function diffMaps<T>(
  collection: CollectionName,
  previous: Map<string, T> | null,
  next: Map<string, T>,
  sets: DocumentWrite[],
  deletes: DocumentDelete[],
): void {
  for (const [id, item] of next) {
    const before = previous?.get(id);
    if (before !== undefined && JSON.stringify(before) === JSON.stringify(item)) continue;
    sets.push({ collection, id, data: item });
  }
  if (!previous) return;
  for (const id of previous.keys()) {
    if (!next.has(id)) deletes.push({ collection, id });
  }
}

/**
 * Computes the smallest set of Firestore document writes for a database
 * snapshot. Documents created by other instances are not deleted because
 * they are absent from this instance's previous snapshot.
 */
export function diffDatabase(previous: Database | null, next: Database): DatabaseDiff {
  const sets: DocumentWrite[] = [];
  const deletes: DocumentDelete[] = [];

  diffMaps(
    'classrooms',
    previous ? entriesById(previous.classrooms, (item) => item.code) : null,
    entriesById(next.classrooms, (item) => item.code),
    sets,
    deletes,
  );
  diffMaps(
    'teachers',
    previous ? entriesById(previous.teachers, (item) => item.uid) : null,
    entriesById(next.teachers, (item) => item.uid),
    sets,
    deletes,
  );
  diffMaps(
    'students',
    previous ? entriesById(previous.students, (item) => item.uid) : null,
    entriesById(next.students, (item) => item.uid),
    sets,
    deletes,
  );
  diffMaps(
    'tokens',
    previous ? new Map(Object.entries(previous.tokens)) : null,
    new Map(Object.entries(next.tokens)),
    sets,
    deletes,
  );
  diffMaps(
    'problems',
    previous ? entriesById(previous.problems, (item) => item.id) : null,
    entriesById(next.problems, (item) => item.id),
    sets,
    deletes,
  );
  diffMaps(
    'problemAnswers',
    previous ? new Map(Object.entries(previous.answerKeys)) : null,
    new Map(Object.entries(next.answerKeys)),
    sets,
    deletes,
  );
  diffMaps(
    'sessions',
    previous ? entriesById(previous.sessions, (item) => item.id) : null,
    entriesById(next.sessions, (item) => item.id),
    sets,
    deletes,
  );
  diffMaps(
    'reports',
    previous ? entriesById(previous.reports, (item) => item.reportId) : null,
    entriesById(next.reports, (item) => item.reportId),
    sets,
    deletes,
  );
  diffMaps(
    'aiUsage',
    previous ? entriesById(previous.aiUsage, (item) => item.id) : null,
    entriesById(next.aiUsage, (item) => item.id),
    sets,
    deletes,
  );
  diffMaps(
    'aiCredentials',
    previous
      ? entriesById(previous.aiCredentials ?? [], (item) => item.teacherUid)
      : null,
    entriesById(next.aiCredentials ?? [], (item) => item.teacherUid),
    sets,
    deletes,
  );
  diffMaps(
    'auditLogs',
    previous ? entriesById(previous.auditLogs, (item) => item.id) : null,
    entriesById(next.auditLogs, (item) => item.id),
    sets,
    deletes,
  );
  diffMaps(
    'evalLabels',
    previous
      ? entriesById(
          previous.evalLabels,
          (item) => `${item.teacherUid}_${item.scenarioId}`,
        )
      : null,
    entriesById(next.evalLabels, (item) => `${item.teacherUid}_${item.scenarioId}`),
    sets,
    deletes,
  );

  const meta = {
    version: next.version,
    caseCounter: next.caseCounter,
    createdAt: next.createdAt,
  };
  const previousMeta = previous
    ? {
        version: previous.version,
        caseCounter: previous.caseCounter,
        createdAt: previous.createdAt,
      }
    : null;

  return {
    sets,
    deletes,
    meta:
      !previousMeta || JSON.stringify(previousMeta) !== JSON.stringify(meta) ? meta : null,
  };
}
