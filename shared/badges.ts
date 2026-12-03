import type { Badge, DiagnosticSession, ErrorType, StudentStats } from './contracts';

export function effectiveErrorType(session: DiagnosticSession): ErrorType | undefined {
  return session.teacherOverride?.errorType ?? session.diagnosis?.errorType;
}

export function effectiveConceptTag(session: DiagnosticSession): string | undefined {
  return session.teacherOverride?.conceptTag ?? session.diagnosis?.conceptTag;
}

const DETECTIVE_BADGES: Array<{ errorType: ErrorType; id: string; name: string; icon: string; description: string }> = [
  {
    errorType: 'concept_gap',
    id: 'concept-detective',
    name: '개념 탐정',
    icon: 'layers',
    description: '개념의 연결이 끊긴 곳을 찾고 회복했어요.',
  },
  {
    errorType: 'procedure_error',
    id: 'procedure-detective',
    name: '절차 탐정',
    icon: 'route',
    description: '풀이 순서가 어긋난 곳을 찾고 회복했어요.',
  },
  {
    errorType: 'calculation_error',
    id: 'calculation-detective',
    name: '계산 탐정',
    icon: 'calculator',
    description: '계산이 미끄러진 곳을 찾고 회복했어요.',
  },
  {
    errorType: 'reading_error',
    id: 'reading-detective',
    name: '독해 탐정',
    icon: 'book',
    description: '문제를 읽는 방향을 찾고 회복했어요.',
  },
  {
    errorType: 'prerequisite_gap',
    id: 'prerequisite-detective',
    name: '아래층 탐정',
    icon: 'stairs',
    description: '먼저 필요한 아래층 개념을 찾고 회복했어요.',
  },
  {
    errorType: 'careless_error',
    id: 'careless-detective',
    name: '꼼꼼 탐정',
    icon: 'alert',
    description: '한 번의 미끄러짐을 찾고 회복했어요.',
  },
  {
    errorType: 'transfer_error',
    id: 'transfer-detective',
    name: '전이 탐정',
    icon: 'shuffle',
    description: '새 상황에 개념을 적용해 회복했어요.',
  },
];

export function computeBadges(sessions: DiagnosticSession[]): Badge[] {
  const sorted = sessions
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const recovered = sorted.filter((session) => session.status === 'recovered');
  const badges: Badge[] = [];

  const firstReport = sorted.find((session) => session.reportId);
  if (firstReport) {
    badges.push({
      id: 'first-scan',
      name: '첫 스캔',
      description: '첫 번째 MRI 리포트를 완성했어요.',
      icon: 'scan',
      earnedAt: firstReport.completedAt ?? firstReport.createdAt,
    });
  }

  const firstRecovery = recovered[0];
  if (firstRecovery) {
    badges.push({
      id: 'recovery',
      name: '회복',
      description: '유사문제를 스스로 풀어 회복을 확인했어요.',
      icon: 'stamp',
      earnedAt: firstRecovery.completedAt ?? firstRecovery.updatedAt,
    });
  }

  const recoveredTypes = new Set<ErrorType>();
  for (const session of recovered) {
    const type = effectiveErrorType(session);
    if (!type) continue;
    recoveredTypes.add(type);
    const meta = DETECTIVE_BADGES.find((badge) => badge.errorType === type);
    if (!meta) continue;
    if (badges.some((badge) => badge.id === meta.id)) continue;
    badges.push({
      id: meta.id,
      name: meta.name,
      description: meta.description,
      icon: meta.icon,
      errorType: type,
      earnedAt: session.completedAt ?? session.updatedAt,
    });
  }

  if (recoveredTypes.size >= 3) {
    const latest = recovered
      .filter((session) => effectiveErrorType(session))
      .slice(-1)[0];
    badges.push({
      id: 'streak',
      name: '연속 회복',
      description: '서로 다른 세 가지 오류를 회복했어요.',
      icon: 'spark',
      earnedAt: latest?.completedAt ?? latest?.updatedAt,
    });
  }

  return badges;
}

export function computeStudentStats(sessions: DiagnosticSession[]): StudentStats {
  const completed = sessions.filter((session) => Boolean(session.reportId));
  const recovered = sessions.filter((session) => session.status === 'recovered');
  const attempted = sessions.filter(
    (session) => (session.retest?.attempts.length ?? 0) > 0,
  );
  const durations = completed
    .map((session) => {
      const start = new Date(session.createdAt).getTime();
      const end = new Date(session.completedAt ?? session.updatedAt).getTime();
      return Math.max(0, end - start) / 60_000;
    })
    .filter((minutes) => Number.isFinite(minutes));
  return {
    started: sessions.length,
    completed: completed.length,
    recovered: recovered.length,
    recoveryRate:
      attempted.length > 0 ? Math.round((recovered.length / attempted.length) * 100) : 0,
    scanMinutes:
      durations.length > 0
        ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
        : 0,
  };
}
