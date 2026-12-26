import { afterEach, describe, expect, it } from 'vitest';
import type {
  DiagnosticSession,
  DiagnosticTurn,
  TeacherEvalLabel,
} from '../shared/contracts';
import type { Database } from './store';
import { buildPilotAnalytics } from './analytics';

const CREATED = '2026-12-03T00:00:00.000Z';

function turn(id: string): DiagnosticTurn {
  return { id, role: 'student', text: '학생 답변', createdAt: CREATED };
}

function session(input: Partial<DiagnosticSession> & Pick<DiagnosticSession, 'id' | 'problemId'>): DiagnosticSession {
  const { id, problemId, ...rest } = input;
  return {
    id,
    caseNumber: 1,
    problemId,
    classroomCode: 'MRI-5-2',
    studentUid: 'stu_1',
    studentLabel: '모리',
    status: 'retest',
    studentAnswer: '오답',
    studentReasoning: '이렇게 생각했어요.',
    turns: [turn('t1')],
    turnCount: 1,
    flags: [],
    teacherReviewed: Boolean(input.teacherOverride),
    aiMode: 'ai',
    createdAt: CREATED,
    updatedAt: CREATED,
    ...rest,
  };
}

function database(): Database {
  return {
    version: 1,
    classrooms: [],
    teachers: [],
    students: [],
    tokens: {},
    problems: [
      {
        id: 'frac-compare-01',
        teacherId: 'teacher-kim',
        subject: 'math',
        grade: 5,
        unit: '분수의 크기 비교',
        text: '1/4과 1/8 중 더 큰 분수는?',
        kind: 'choice',
        conceptTags: ['fraction-compare'],
        difficulty: 1,
        status: 'published',
        assignedClassrooms: ['MRI-5-2'],
        createdAt: CREATED,
        updatedAt: CREATED,
      },
      {
        id: 'sci-state-01',
        teacherId: 'teacher-kim',
        subject: 'science',
        grade: 4,
        unit: '물의 상태 변화',
        text: '물이 끓을 때 일어나는 변화는?',
        kind: 'choice',
        conceptTags: ['science-state'],
        difficulty: 1,
        status: 'published',
        assignedClassrooms: ['MRI-5-2'],
        createdAt: CREATED,
        updatedAt: CREATED,
      },
      {
        id: 'sci-magnet-01',
        teacherId: 'teacher-kim',
        subject: 'science',
        grade: 4,
        unit: '자석의 이용',
        text: '같은 극끼리 가까이 하면?',
        kind: 'choice',
        conceptTags: ['science-magnet'],
        difficulty: 1,
        status: 'published',
        assignedClassrooms: ['MRI-5-2'],
        createdAt: CREATED,
        updatedAt: CREATED,
      },
    ],
    answerKeys: {},
    sessions: [],
    reports: [],
    aiUsage: [
      {
        id: 'usage_1',
        date: '2026-12-03',
        uid: 'stu_1',
        role: 'student',
        task: 'scan.reply',
        subject: 'math',
        classroomCode: 'MRI-5-2',
        outcome: 'accepted',
        calls: 1,
        inputTokens: 1_000_000,
        outputTokens: 0,
        totalLatencyMs: 1000,
        createdAt: CREATED,
      },
      {
        id: 'usage_2',
        date: '2026-12-03',
        uid: 'stu_1',
        role: 'student',
        task: 'scan.finish',
        subject: 'science',
        classroomCode: 'MRI-5-2',
        outcome: 'accepted',
        calls: 1,
        inputTokens: 0,
        outputTokens: 1_000_000,
        totalLatencyMs: 3000,
        createdAt: CREATED,
      },
      {
        id: 'usage_3',
        date: '2026-12-03',
        uid: 'stu_1',
        role: 'student',
        task: 'scan.finish',
        subject: 'math',
        classroomCode: 'MRI-5-2',
        outcome: 'rejected',
        calls: 1,
        inputTokens: 500_000,
        outputTokens: 100_000,
        totalLatencyMs: 5000,
        createdAt: CREATED,
      },
    ],
    aiCredentials: [],
    auditLogs: [],
    evalLabels: [],
    caseCounter: 6,
    createdAt: CREATED,
  };
}

const labels: TeacherEvalLabel[] = [
  {
    scenarioId: 'teacher-sci-state-01',
    teacherUid: 'teacher-kim',
    errorType: 'concept_gap',
    conceptTag: 'science-state',
    note: '',
    labeledBy: '김탐구',
    labeledAt: CREATED,
    status: 'confirmed',
  },
];

afterEach(() => {
  delete process.env.GEMINI_INPUT_COST_PER_MTOK;
  delete process.env.GEMINI_OUTPUT_COST_PER_MTOK;
  delete process.env.MRI_AI_INPUT_COST_PER_MTOK;
  delete process.env.MRI_AI_OUTPUT_COST_PER_MTOK;
});

describe('pilot analytics', () => {
  it('separates AI labels from rules fallback and computes agreement by subject', () => {
    const db = database();
    const sessions = [
      session({
        id: 'ses_math_ai',
        problemId: 'frac-compare-01',
        diagnosis: {
          errorType: 'concept_gap',
          conceptTag: 'fraction-compare',
          confidence: 0.8,
          evidence: ['이렇게 생각했어요.'],
          prerequisite: '분수의 의미',
          secondary: null,
          summary: '분모를 크기로 착각했어요.',
        },
        teacherOverride: {
          errorType: 'concept_gap',
          conceptTag: 'fraction-compare',
          note: 'AI 라벨이 맞아요.',
          updatedBy: 'teacher-kim',
          updatedAt: CREATED,
        },
        diagnosisSource: 'ai',
      }),
      session({
        id: 'ses_science_ai',
        problemId: 'sci-state-01',
        diagnosis: {
          errorType: 'reading_error',
          conceptTag: 'science-state',
          confidence: 0.7,
          evidence: ['이렇게 생각했어요.'],
          prerequisite: '물의 상태',
          secondary: null,
          summary: '문제의 상황을 다르게 읽었어요.',
        },
        teacherOverride: {
          errorType: 'concept_gap',
          conceptTag: 'science-state',
          note: '개념 문제로 수정해요.',
          updatedBy: 'teacher-kim',
          updatedAt: CREATED,
        },
        diagnosisSource: 'ai',
      }),
      session({
        id: 'ses_science_rules',
        problemId: 'sci-magnet-01',
        aiMode: 'ai',
        diagnosis: {
          errorType: 'procedure_error',
          conceptTag: 'science-magnet',
          confidence: 0.6,
          evidence: ['이렇게 생각했어요.'],
          prerequisite: '자석의 극',
          secondary: null,
          summary: '절차를 혼동했어요.',
        },
        teacherOverride: {
          errorType: 'procedure_error',
          conceptTag: 'science-magnet',
          note: '규칙 라벨도 맞아요.',
          updatedBy: 'teacher-kim',
          updatedAt: CREATED,
        },
        diagnosisSource: 'rules',
      }),
    ];

    const analytics = buildPilotAnalytics({
      db,
      sessions,
      evalScenarios: [
        {
          id: 'teacher-sci-state-01',
          problemId: 'sci-state-01',
          subject: 'science',
          grade: 4,
          unit: '물의 상태 변화',
          prompt: '물이 끓을 때 일어나는 변화는?',
          answer: '수증기',
          reasoning: '사라져요.',
          replies: ['모름', '모름', '모름'],
          proposedErrorType: 'concept_gap',
          proposedConceptTag: 'science-state',
        },
      ],
      evalLabels: labels,
    });

    expect(analytics.summary.scans).toBe(3);
    expect(analytics.summary.aiDiagnosed).toBe(2);
    expect(analytics.summary.ruleDiagnosed).toBe(1);
    expect(analytics.summary.aiFallbacks).toBe(1);
    expect(analytics.summary.teacherLabeled).toBe(3);
    expect(analytics.summary.corrected).toBe(1);
    expect(analytics.summary.ai.comparedSessions).toBe(2);
    expect(analytics.summary.ai.exactMatches).toBe(1);
    expect(analytics.summary.ai.errorTypeMatches).toBe(1);
    expect(analytics.summary.ai.conceptMatches).toBe(2);
    expect(analytics.summary.rules.comparedSessions).toBe(1);
    expect(analytics.summary.rules.exactMatches).toBe(1);
    expect(analytics.corrections).toEqual([
      {
        subject: 'science',
        fromErrorType: 'reading_error',
        fromConceptTag: 'science-state',
        toErrorType: 'concept_gap',
        toConceptTag: 'science-state',
        count: 1,
      },
    ]);
    expect(analytics.calibration).toEqual([
      {
        band: 'high',
        label: '높음 (0.8 이상)',
        comparedSessions: 1,
        exactMatches: 1,
        errorTypeMatches: 1,
        exactAgreement: 1,
      },
      {
        band: 'medium',
        label: '보통 (0.6~0.79)',
        comparedSessions: 1,
        exactMatches: 0,
        errorTypeMatches: 0,
        exactAgreement: 0,
      },
      {
        band: 'low',
        label: '낮음 (0.6 미만)',
        comparedSessions: 0,
        exactMatches: 0,
        errorTypeMatches: 0,
        exactAgreement: null,
      },
    ]);
    expect(
      analytics.errorTypeStats.find((item) => item.errorType === 'concept_gap'),
    ).toMatchObject({
      total: 2,
      aiCompared: 2,
      aiExactMatches: 1,
      aiErrorTypeMatches: 1,
      aiExactAgreement: 0.5,
    });
    expect(
      analytics.errorTypeStats.find((item) => item.errorType === 'procedure_error'),
    ).toMatchObject({
      total: 1,
      aiCompared: 0,
      aiExactAgreement: null,
    });
    expect(analytics.errorTypePairs).toEqual([
      {
        aiErrorType: 'reading_error',
        teacherErrorType: 'concept_gap',
        count: 1,
      },
    ]);
    expect(analytics.eval).toEqual({ total: 1, labeled: 1 });

    const science = analytics.subjects.find((item) => item.subject === 'science');
    expect(science?.ai.comparedSessions).toBe(1);
    expect(science?.ai.exactAgreement).toBe(0);
    expect(science?.rules.exactAgreement).toBe(1);
  });

  it('aggregates latency, tokens and configurable cost', () => {
    process.env.GEMINI_INPUT_COST_PER_MTOK = '2';
    process.env.GEMINI_OUTPUT_COST_PER_MTOK = '10';
    const analytics = buildPilotAnalytics({
      db: database(),
      sessions: [],
      evalScenarios: [],
      evalLabels: [],
    });

    expect(analytics.pricing.configured).toBe(true);
    expect(analytics.summary.replyCalls).toBe(1);
    expect(analytics.summary.replyAvgLatencyMs).toBe(1000);
    expect(analytics.summary.diagnosisCalls).toBe(2);
    expect(analytics.summary.diagnosisAccepted).toBe(1);
    expect(analytics.summary.diagnosisRejected).toBe(1);
    expect(analytics.summary.diagnosisAvgLatencyMs).toBe(4000);
    expect(analytics.summary.inputTokens).toBe(1_500_000);
    expect(analytics.summary.outputTokens).toBe(1_100_000);
    expect(analytics.summary.estimatedCostUsd).toBe(14);

    const math = analytics.subjects.find((item) => item.subject === 'math');
    const science = analytics.subjects.find((item) => item.subject === 'science');
    expect(math?.estimatedCostUsd).toBe(4);
    expect(science?.estimatedCostUsd).toBe(10);
  });
});
