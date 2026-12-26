import type {
  DiagnosticSession,
  ErrorType,
  EvalScenario,
  PilotAgreementStats,
  PilotAnalytics,
  PilotCalibrationBand,
  PilotCorrection,
  PilotErrorTypePair,
  PilotErrorTypeStat,
  PilotStatsBase,
  PilotSubjectStats,
  Problem,
  Subject,
  TeacherEvalLabel,
} from '../shared/contracts';
import { SUBJECTS, subjectLabel } from '../shared/concepts';
import type { AiUsageRecord, Database } from './store';
import { TEACHER_EVAL_SCENARIOS } from './seed/evalScenarios';
import { aiModel } from './ai';

export const PILOT_SUBJECTS: Subject[] = ['math', 'science', 'korean', 'social'];

export function aiPricing(): PilotAnalytics['pricing'] {
  const input = Number(
    process.env.GEMINI_INPUT_COST_PER_MTOK ??
      process.env.MRI_AI_INPUT_COST_PER_MTOK ??
      0,
  );
  const output = Number(
    process.env.GEMINI_OUTPUT_COST_PER_MTOK ??
      process.env.MRI_AI_OUTPUT_COST_PER_MTOK ??
      0,
  );
  const inputPerMTok = Number.isFinite(input) && input > 0 ? input : 0;
  const outputPerMTok = Number.isFinite(output) && output > 0 ? output : 0;
  return {
    inputPerMTok,
    outputPerMTok,
    currency: 'USD',
    configured: inputPerMTok > 0 || outputPerMTok > 0,
  };
}

function emptyAgreement(): PilotAgreementStats {
  return {
    comparedSessions: 0,
    errorTypeMatches: 0,
    conceptMatches: 0,
    exactMatches: 0,
    errorTypeAgreement: null,
    conceptAgreement: null,
    exactAgreement: null,
  };
}

function emptyStats(): PilotStatsBase {
  return {
    scans: 0,
    diagnosed: 0,
    aiDiagnosed: 0,
    ruleDiagnosed: 0,
    aiFallbacks: 0,
    teacherLabeled: 0,
    corrected: 0,
    ai: emptyAgreement(),
    rules: emptyAgreement(),
    replyCalls: 0,
    replyAccepted: 0,
    replyRejected: 0,
    replyAvgLatencyMs: null,
    diagnosisCalls: 0,
    diagnosisAccepted: 0,
    diagnosisRejected: 0,
    diagnosisAvgLatencyMs: null,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: null,
  };
}

function ratio(matches: number, total: number): number | null {
  if (total === 0) return null;
  return Math.round((matches / total) * 1000) / 1000;
}

function formatAgreement(stats: PilotAgreementStats): PilotAgreementStats {
  return {
    ...stats,
    errorTypeAgreement: ratio(stats.errorTypeMatches, stats.comparedSessions),
    conceptAgreement: ratio(stats.conceptMatches, stats.comparedSessions),
    exactAgreement: ratio(stats.exactMatches, stats.comparedSessions),
  };
}

export function diagnosisSourceOf(session: DiagnosticSession): 'ai' | 'rules' {
  if (session.diagnosisSource === 'ai' || session.diagnosisSource === 'rules') {
    return session.diagnosisSource;
  }
  // Sessions created before `diagnosisSource` was introduced only recorded the
  // server-wide AI mode. Treat that as the best available legacy signal.
  return session.aiMode === 'ai' ? 'ai' : 'rules';
}

function addAgreement(
  target: PilotAgreementStats,
  session: DiagnosticSession,
  source: 'ai' | 'rules',
): void {
  if (!session.diagnosis || !session.teacherOverride) return;
  if (diagnosisSourceOf(session) !== source) return;
  const ai = session.diagnosis;
  const teacher = session.teacherOverride;
  target.comparedSessions += 1;
  if (ai.errorType === teacher.errorType) target.errorTypeMatches += 1;
  if (ai.conceptTag === teacher.conceptTag) target.conceptMatches += 1;
  if (ai.errorType === teacher.errorType && ai.conceptTag === teacher.conceptTag) {
    target.exactMatches += 1;
  }
}

function usageOutcome(record: AiUsageRecord): 'accepted' | 'rejected' {
  return record.outcome === 'rejected' ? 'rejected' : 'accepted';
}

function addUsage(stats: PilotStatsBase, records: AiUsageRecord[], pricing: PilotAnalytics['pricing']): void {
  for (const record of records) {
    const calls = Math.max(0, record.calls || 0);
    stats.inputTokens += record.inputTokens || 0;
    stats.outputTokens += record.outputTokens || 0;
    if (record.task === 'scan.reply' || record.task === 'scan.finish') {
      const accepted = usageOutcome(record) === 'accepted';
      if (record.task === 'scan.reply') {
        stats.replyCalls += calls;
        if (accepted) stats.replyAccepted += calls;
        else stats.replyRejected += calls;
      } else {
        stats.diagnosisCalls += calls;
        if (accepted) stats.diagnosisAccepted += calls;
        else stats.diagnosisRejected += calls;
      }
    }
  }
  if (pricing.configured) {
    stats.estimatedCostUsd =
      Math.round(
        ((stats.inputTokens / 1_000_000) * pricing.inputPerMTok +
          (stats.outputTokens / 1_000_000) * pricing.outputPerMTok) *
          1_000_000,
      ) / 1_000_000;
  }
}

function applySessions(
  stats: PilotStatsBase,
  sessions: DiagnosticSession[],
): void {
  const ai = emptyAgreement();
  const rules = emptyAgreement();
  for (const session of sessions) {
    stats.scans += 1;
    if (session.diagnosis) {
      stats.diagnosed += 1;
      const source = diagnosisSourceOf(session);
      if (source === 'ai') stats.aiDiagnosed += 1;
      else stats.ruleDiagnosed += 1;
      if (session.aiMode === 'ai' && source === 'rules') stats.aiFallbacks += 1;
    }
    if (session.teacherOverride) stats.teacherLabeled += 1;
    if (
      session.diagnosis &&
      session.teacherOverride &&
      (session.diagnosis.errorType !== session.teacherOverride.errorType ||
        session.diagnosis.conceptTag !== session.teacherOverride.conceptTag)
    ) {
      stats.corrected += 1;
    }
    addAgreement(ai, session, 'ai');
    addAgreement(rules, session, 'rules');
  }
  stats.ai = formatAgreement(ai);
  stats.rules = formatAgreement(rules);
}

function canIncludeUsage(
  record: AiUsageRecord,
  subject: Subject | null,
  classroomFilter?: string,
  scope?: { ownerUid?: string; classroomCodes?: Set<string> },
): boolean {
  if (subject && record.subject !== subject) return false;
  if (classroomFilter && record.classroomCode && record.classroomCode !== classroomFilter) return false;
  if (classroomFilter && !record.classroomCode) return false;
  if (scope?.ownerUid && record.aiKeyOwnerUid && record.aiKeyOwnerUid !== scope.ownerUid) {
    return false;
  }
  if (scope?.classroomCodes) {
    if (record.classroomCode) {
      if (!scope.classroomCodes.has(record.classroomCode)) return false;
    } else if (record.aiKeyOwnerUid !== scope.ownerUid) {
      return false;
    }
  }
  return true;
}

function buildCorrections(
  sessions: DiagnosticSession[],
  subjectOf: (session: DiagnosticSession) => Subject | null,
): PilotCorrection[] {
  const counts = new Map<string, PilotCorrection>();
  for (const session of sessions) {
    if (!session.diagnosis || !session.teacherOverride) continue;
    if (
      session.diagnosis.errorType === session.teacherOverride.errorType &&
      session.diagnosis.conceptTag === session.teacherOverride.conceptTag
    ) {
      continue;
    }
    const subject = subjectOf(session) ?? 'math';
    const correction: PilotCorrection = {
      subject,
      fromErrorType: session.diagnosis.errorType,
      fromConceptTag: session.diagnosis.conceptTag,
      toErrorType: session.teacherOverride.errorType,
      toConceptTag: session.teacherOverride.conceptTag,
      count: 0,
    };
    const key = [
      correction.subject,
      correction.fromErrorType,
      correction.fromConceptTag,
      correction.toErrorType,
      correction.toConceptTag,
    ].join('|');
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { ...correction, count: 1 });
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
}

function buildCalibration(sessions: DiagnosticSession[]): PilotCalibrationBand[] {
  const bands: PilotCalibrationBand[] = [
    { band: 'high', label: '높음 (0.8 이상)', comparedSessions: 0, exactMatches: 0, errorTypeMatches: 0, exactAgreement: null },
    { band: 'medium', label: '보통 (0.6~0.79)', comparedSessions: 0, exactMatches: 0, errorTypeMatches: 0, exactAgreement: null },
    { band: 'low', label: '낮음 (0.6 미만)', comparedSessions: 0, exactMatches: 0, errorTypeMatches: 0, exactAgreement: null },
  ];
  const byBand = new Map(bands.map((item) => [item.band, item]));
  for (const session of sessions) {
    if (!session.diagnosis || !session.teacherOverride) continue;
    if (diagnosisSourceOf(session) !== 'ai') continue;
    const confidence = session.diagnosis.confidence;
    const band = confidence >= 0.8 ? 'high' : confidence >= 0.6 ? 'medium' : 'low';
    const target = byBand.get(band);
    if (!target) continue;
    target.comparedSessions += 1;
    if (session.diagnosis.errorType === session.teacherOverride.errorType) {
      target.errorTypeMatches += 1;
    }
    if (
      session.diagnosis.errorType === session.teacherOverride.errorType &&
      session.diagnosis.conceptTag === session.teacherOverride.conceptTag
    ) {
      target.exactMatches += 1;
    }
  }
  return bands.map((item) => ({
    ...item,
    exactAgreement: ratio(item.exactMatches, item.comparedSessions),
  }));
}

function buildErrorTypeStats(sessions: DiagnosticSession[]): PilotErrorTypeStat[] {
  const stats = new Map<ErrorType, PilotErrorTypeStat>();
  for (const session of sessions) {
    if (!session.teacherOverride) continue;
    const errorType = session.teacherOverride.errorType;
    const stat =
      stats.get(errorType) ??
      {
        errorType,
        total: 0,
        aiCompared: 0,
        aiExactMatches: 0,
        aiErrorTypeMatches: 0,
        aiExactAgreement: null,
      };
    stat.total += 1;
    if (session.diagnosis && diagnosisSourceOf(session) === 'ai') {
      stat.aiCompared += 1;
      if (session.diagnosis.errorType === errorType) stat.aiErrorTypeMatches += 1;
      if (
        session.diagnosis.errorType === errorType &&
        session.diagnosis.conceptTag === session.teacherOverride.conceptTag
      ) {
        stat.aiExactMatches += 1;
      }
    }
    stats.set(errorType, stat);
  }
  return Array.from(stats.values())
    .map((item) => ({ ...item, aiExactAgreement: ratio(item.aiExactMatches, item.aiCompared) }))
    .sort((a, b) => b.total - a.total || a.errorType.localeCompare(b.errorType));
}

function buildErrorTypePairs(sessions: DiagnosticSession[]): PilotErrorTypePair[] {
  const counts = new Map<string, PilotErrorTypePair>();
  for (const session of sessions) {
    if (!session.diagnosis || !session.teacherOverride) continue;
    if (diagnosisSourceOf(session) !== 'ai') continue;
    if (session.diagnosis.errorType === session.teacherOverride.errorType) continue;
    const pair: PilotErrorTypePair = {
      aiErrorType: session.diagnosis.errorType,
      teacherErrorType: session.teacherOverride.errorType,
      count: 0,
    };
    const key = `${pair.aiErrorType}|${pair.teacherErrorType}`;
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { ...pair, count: 1 });
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
}

function addUsageLatency(
  stats: PilotStatsBase,
  records: AiUsageRecord[],
): void {
  for (const task of ['scan.reply', 'scan.finish'] as const) {
    const matching = records.filter((record) => record.task === task);
    let total = 0;
    let calls = 0;
    for (const record of matching) {
      if ((record.totalLatencyMs ?? 0) <= 0) continue;
      total += record.totalLatencyMs ?? 0;
      calls += Math.max(0, record.calls || 0);
    }
    const avg = calls > 0 ? Math.round(total / calls) : null;
    if (task === 'scan.reply') stats.replyAvgLatencyMs = avg;
    else stats.diagnosisAvgLatencyMs = avg;
  }
}

export function buildPilotAnalytics(options: {
  db: Database;
  sessions: DiagnosticSession[];
  evalScenarios?: EvalScenario[];
  evalLabels?: TeacherEvalLabel[];
  classroomFilter?: string;
  classroomCodes?: string[];
  ownerUid?: string;
  aiMode?: 'ai' | 'rules';
  excludedSamples?: number;
}): PilotAnalytics {
  const { db, sessions } = options;
  const evalScenarios = options.evalScenarios ?? TEACHER_EVAL_SCENARIOS;
  const evalLabels = options.evalLabels ?? db.evalLabels;
  const pricing = aiPricing();
  const usageScope = {
    ownerUid: options.ownerUid,
    classroomCodes: options.classroomCodes ? new Set(options.classroomCodes) : undefined,
  };
  const problemMap = new Map(db.problems.map((problem: Problem) => [problem.id, problem]));
  const subjectOf = (session: DiagnosticSession): Subject | null =>
    problemMap.get(session.problemId)?.subject ?? null;

  const summary = emptyStats();
  applySessions(summary, sessions);
  const summaryUsage = db.aiUsage.filter((record) =>
    canIncludeUsage(record, null, options.classroomFilter, usageScope),
  );
  addUsage(summary, summaryUsage, pricing);
  addUsageLatency(summary, summaryUsage);

  const subjects: PilotSubjectStats[] = PILOT_SUBJECTS.map((subject) => {
    const subjectSessions = sessions.filter((session) => subjectOf(session) === subject);
    const stats: PilotSubjectStats = {
      ...emptyStats(),
      subject,
      label: subjectLabel(subject),
    };
    applySessions(stats, subjectSessions);
    const usage = db.aiUsage.filter((record) =>
      canIncludeUsage(record, subject, options.classroomFilter, usageScope),
    );
    addUsage(stats, usage, pricing);
    addUsageLatency(stats, usage);
    return stats;
  });

  return {
    generatedAt: new Date().toISOString(),
    aiMode: options.aiMode ?? 'rules',
    model: aiModel(),
    pricing,
    summary,
    subjects,
    corrections: buildCorrections(sessions, subjectOf),
    calibration: buildCalibration(sessions),
    errorTypeStats: buildErrorTypeStats(sessions),
    errorTypePairs: buildErrorTypePairs(sessions),
    eval: {
      total: evalScenarios.length,
      labeled: evalLabels.filter((label) =>
        evalScenarios.some((scenario) => scenario.id === label.scenarioId),
      ).length,
    },
    excludedSamples: options.excludedSamples ?? 0,
  };
}

export function pilotStatsCsv(analytics: PilotAnalytics): string {
  const header = [
    '과목',
    '스캔',
    '진단',
    'AI 진단',
    '규칙 폴백',
    '교사 라벨',
    '수정',
    'AI 오류 유형 일치율',
    'AI 개념 일치율',
    'AI 정확 일치율',
    '규칙 오류 유형 일치율',
    '질문 호출',
    '질문 평균 지연(ms)',
    '진단 호출',
    '진단 평균 지연(ms)',
    '입력 토큰',
    '출력 토큰',
    '예상 비용(USD)',
  ];
  const rows = [analytics.summary, ...analytics.subjects].map((stats) => {
    const subject = 'subject' in stats ? (stats as PilotSubjectStats).subject : null;
    return [
      subject ? SUBJECTS[subject].label : '전체',
      stats.scans,
      stats.diagnosed,
      stats.aiDiagnosed,
      stats.aiFallbacks,
      stats.teacherLabeled,
      stats.corrected,
      stats.ai.errorTypeAgreement === null ? '' : Math.round(stats.ai.errorTypeAgreement * 1000) / 10,
      stats.ai.conceptAgreement === null ? '' : Math.round(stats.ai.conceptAgreement * 1000) / 10,
      stats.ai.exactAgreement === null ? '' : Math.round(stats.ai.exactAgreement * 1000) / 10,
      stats.rules.errorTypeAgreement === null
        ? ''
        : Math.round(stats.rules.errorTypeAgreement * 1000) / 10,
      stats.replyCalls,
      stats.replyAvgLatencyMs ?? '',
      stats.diagnosisCalls,
      stats.diagnosisAvgLatencyMs ?? '',
      stats.inputTokens,
      stats.outputTokens,
      stats.estimatedCostUsd ?? '',
    ];
  });
  const escape = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
}
