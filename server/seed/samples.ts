import type {
  Classroom,
  Diagnosis,
  DiagnosticSession,
  DiagnosticTurn,
  MRIReport,
  Prescription,
  Problem,
  RetestState,
  StudentProfile,
  TeacherProfile,
} from '../../shared/contracts';
import { CLASS_CODES, SEED_TEACHER_ID, SEED_TEACHER_NAME } from './constants';
import { SEED_ANSWER_KEYS } from './problems';

export const SEED_TEACHER: TeacherProfile = {
  uid: SEED_TEACHER_ID,
  email: 'teacher@mri-lab.local',
  name: SEED_TEACHER_NAME,
  classroomCodes: [CLASS_CODES.g3, CLASS_CODES.g5, CLASS_CODES.g6, CLASS_CODES.g4],
  isDemo: true,
};

export const SEED_CLASSROOMS: Classroom[] = [
  {
    code: CLASS_CODES.g3,
    name: '3학년 1반',
    grade: 3,
    teacherId: SEED_TEACHER_ID,
    teacherName: SEED_TEACHER_NAME,
    createdAt: '2026-11-18T08:55:00.000Z',
  },
  {
    code: CLASS_CODES.g5,
    name: '5학년 2반',
    grade: 5,
    teacherId: SEED_TEACHER_ID,
    teacherName: SEED_TEACHER_NAME,
    createdAt: '2026-11-18T09:00:00.000Z',
  },
  {
    code: CLASS_CODES.g6,
    name: '6학년 1반',
    grade: 6,
    teacherId: SEED_TEACHER_ID,
    teacherName: SEED_TEACHER_NAME,
    createdAt: '2026-11-18T09:05:00.000Z',
  },
  {
    code: CLASS_CODES.g4,
    name: '4학년 3반',
    grade: 4,
    teacherId: SEED_TEACHER_ID,
    teacherName: SEED_TEACHER_NAME,
    createdAt: '2026-11-18T09:10:00.000Z',
  },
];

interface SampleStudent {
  uid: string;
  label: string;
  classroomCode: string;
}

const SAMPLE_STUDENTS: SampleStudent[] = [
  { uid: 'sample-mori', label: '모리', classroomCode: CLASS_CODES.g5 },
  { uid: 'sample-choco', label: '초코', classroomCode: CLASS_CODES.g5 },
  { uid: 'sample-mint', label: '민트', classroomCode: CLASS_CODES.g5 },
  { uid: 'sample-haneul', label: '하늘', classroomCode: CLASS_CODES.g5 },
  { uid: 'sample-robby', label: '로비', classroomCode: CLASS_CODES.g6 },
  { uid: 'sample-kong', label: '콩이', classroomCode: CLASS_CODES.g4 },
  { uid: 'sample-bomi', label: '보미', classroomCode: CLASS_CODES.g3 },
];

function isoAgo(days: number, hours = 0, minutes = 0): string {
  const base = Date.now() - days * 86_400_000 - hours * 3_600_000 - minutes * 60_000;
  return new Date(base).toISOString();
}

function addMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

interface DialogueLine {
  role: 'omi' | 'student' | 'system';
  text: string;
  probeType?: DiagnosticTurn['probeType'];
  confidence?: number;
  evidence?: string[];
}

function buildTurns(
  dialogue: DialogueLine[],
  baseTime: string,
  diagnosis: Diagnosis,
): DiagnosticTurn[] {
  return dialogue.map((line, index) => ({
    id: `turn-${index + 1}`,
    role: line.role,
    text: line.text,
    probeType: line.probeType,
    hypothesis:
      line.role === 'omi' && line.confidence !== undefined
        ? {
            errorType: diagnosis.errorType,
            conceptTag: diagnosis.conceptTag,
            confidence: line.confidence,
          }
        : undefined,
    evidence: line.evidence,
    createdAt: addMinutes(baseTime, index * 2),
  }));
}

interface SampleInput {
  id: string;
  caseNumber: number;
  student: SampleStudent;
  problem: Problem;
  status: DiagnosticSession['status'];
  studentAnswer: string;
  studentReasoning: string;
  stuckStep?: string;
  diagnosis: Diagnosis;
  prescription: Prescription;
  dialogue: DialogueLine[];
  createdAt: string;
  retest?: RetestState;
  flags?: string[];
  processSummary: string;
  studentMessage: string;
  teacherOverride?: DiagnosticSession['teacherOverride'];
  teacherReviewed?: boolean;
  completedAt?: string;
}

function sampleReport(session: DiagnosticSession, input: SampleInput): MRIReport {
  return {
    reportId: `sample-report-${input.caseNumber}`,
    sessionId: session.id,
    caseNumber: input.caseNumber,
    problemId: input.problem.id,
    problem: input.problem.text,
    studentAnswer: input.studentAnswer,
    studentReasoning: input.studentReasoning,
    surface: '오답',
    processSummary: input.processSummary,
    diagnosis: input.diagnosis,
    evidence: input.diagnosis.evidence,
    prescription: input.prescription,
    retest: input.retest
      ? {
          problem: input.retest.text,
          answer: input.retest.revealedAnswer,
          correct: input.retest.attempts.at(-1)?.correct ?? false,
          recovered: input.retest.recovered,
        }
      : null,
    studentMessage: input.studentMessage,
    createdAt: input.createdAt,
    teacherReviewed: Boolean(input.teacherReviewed),
  };
}

function makeSession(input: SampleInput): { session: DiagnosticSession; report: MRIReport | null } {
  const updatedAt = input.retest?.attempts.at(-1)?.attemptedAt ?? addMinutes(input.createdAt, 8);
  const session: DiagnosticSession = {
    id: input.id,
    caseNumber: input.caseNumber,
    problemId: input.problem.id,
    classroomCode: input.student.classroomCode,
    studentUid: input.student.uid,
    studentLabel: input.student.label,
    status: input.status,
    studentAnswer: input.studentAnswer,
    studentReasoning: input.studentReasoning,
    stuckStep: input.stuckStep,
    turns: buildTurns(input.dialogue, input.createdAt, input.diagnosis),
    turnCount: input.dialogue.filter((line) => line.role === 'omi').length,
    diagnosis: input.diagnosis,
    prescription: input.prescription,
    retest: input.retest,
    reportId: input.status === 'paused' ? undefined : `sample-report-${input.caseNumber}`,
    flags: input.flags ?? [],
    teacherOverride: input.teacherOverride,
    teacherReviewed: Boolean(input.teacherReviewed),
    aiMode: 'rules',
    isSample: true,
    createdAt: input.createdAt,
    updatedAt,
    completedAt: input.completedAt,
  };
  return {
    session,
    report: session.reportId ? sampleReport(session, input) : null,
  };
}

function prescription(
  problemId: string,
  misconceptionIndex: number,
  overrides?: Partial<Prescription>,
): Prescription {
  const key = SEED_ANSWER_KEYS[problemId];
  const misconception = key.misconceptions[misconceptionIndex] ?? key.misconceptions[0];
  return {
    title: misconception.remediationTitle,
    body: misconception.remediation,
    example: misconception.example,
    nextQuestion: key.nextQuestion ?? '다음에 비슷한 문제를 만나면 무엇을 먼저 확인할까요?',
    ...overrides,
  };
}

function retest(problemId: string, similarIndex: number, answer: string, correct: boolean, at: string): RetestState {
  const key = SEED_ANSWER_KEYS[problemId];
  const similar = key.similarProblems[similarIndex] ?? key.similarProblems[0];
  return {
    problemId: similar.id,
    text: similar.text,
    attempts: [{ answer, correct, attemptedAt: at }],
    recovered: correct,
    revealedAnswer: correct ? similar.answer : undefined,
  };
}

const problemById = (id: string): Problem => {
  // Filled in by seed/index.ts to avoid a circular import at module load.
  const found = sampleProblems.find((problem) => problem.id === id);
  if (!found) throw new Error(`Unknown sample problem: ${id}`);
  return found;
};

export let sampleProblems: Problem[] = [];

export function buildSampleData(problems: Problem[]): {
  students: StudentProfile[];
  sessions: DiagnosticSession[];
  reports: MRIReport[];
} {
  sampleProblems = problems;
  const now = new Date().toISOString();
  const students: StudentProfile[] = SAMPLE_STUDENTS.map((student) => ({
    uid: student.uid,
    label: student.label,
    classroomCode: student.classroomCode,
    createdAt: '2026-11-25T09:00:00.000Z',
    lastSeenAt: now,
  }));

  const samples: Array<{ session: DiagnosticSession; report: MRIReport | null }> = [];

  samples.push(
    makeSession({
      id: 'sample-session-1',
      caseNumber: 1,
      student: SAMPLE_STUDENTS[0],
      problem: problemById('frac-compare-01'),
      status: 'recovered',
      studentAnswer: '1/8',
      studentReasoning: '분모가 더 크면 숫자가 더 커 보여서 1/8을 골랐어요.',
      diagnosis: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-compare',
        confidence: 0.9,
        evidence: ['분모가 더 크면 숫자가 더 커 보여서', '8이 4보다 크니까 1/8이 더 커 보였어요'],
        prerequisite: '분수의 의미(전체를 똑같이 나눈 것)',
        secondary: null,
        summary: '분모의 의미는 알지만, 분모가 클수록 한 조각이 작아진다는 관계가 아직 연결되지 않았어요.',
      },
      prescription: prescription('frac-compare-01', 0),
      dialogue: [
        {
          role: 'omi',
          text: '이 문제에서 무엇을 비교해야 하는지 먼저 들려줄 수 있나요?',
          probeType: 'restate',
          confidence: 0.4,
        },
        { role: 'student', text: '1/4과 1/8 중에 뭐가 더 큰지요.' },
        {
          role: 'omi',
          text: '‘분모가 더 크면 숫자가 더 커 보여서’라고 적어 주었어요. 그 생각이 어디서 나왔는지 조금 더 들려줄 수 있나요?',
          probeType: 'explain',
          confidence: 0.55,
        },
        { role: 'student', text: '8이 4보다 크니까 1/8이 더 커 보였어요.' },
        {
          role: 'omi',
          text: '피자 8조각 중 1조각과 4조각 중 1조각을 비교하면 어느 쪽이 클까요?',
          probeType: 'prerequisite',
          confidence: 0.78,
        },
        { role: 'student', text: '아, 4조각 중 1조각이 더 크겠네요. 조각 수가 많으면 한 조각은 작아지니까요.' },
      ],
      createdAt: isoAgo(3, 1),
      completedAt: isoAgo(3, 0, 50),
      retest: retest('frac-compare-01', 0, '1/3', true, isoAgo(3, 0, 52)),
      processSummary: '분모의 의미는 알지만 크기 비교 규칙과 연결하지 못함',
      studentMessage: '끊긴 부분을 찾았어요. 이제 비슷한 문제로 확인해 볼까요?',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-2',
      caseNumber: 2,
      student: SAMPLE_STUDENTS[0],
      problem: problemById('word-remain-01'),
      status: 'retest',
      studentAnswer: '4.85km',
      studentReasoning: '3.6 + 1.25 = 4.85라서 남은 거리는 4.85km요.',
      diagnosis: {
        errorType: 'reading_error',
        conceptTag: 'word-problem',
        confidence: 0.68,
        evidence: ['3.6 + 1.25 = 4.85라서 남은 거리는 4.85km요.', '남은 거리니까 둘을 더했어요'],
        prerequisite: '소수의 뺄셈',
        secondary: { errorType: 'calculation_error', conceptTag: 'decimal-sub' },
        summary: '‘남은 거리’를 더해서 구하는 상황으로 읽은 흔적이 있어요. 계산 자체보다 문제의 낱말을 먼저 확인해 볼 필요가 있어요.',
      },
      prescription: prescription('word-remain-01', 0),
      dialogue: [
        {
          role: 'omi',
          text: '이 문제에서 무엇을 구해야 하는지 먼저 들려줄 수 있나요?',
          probeType: 'restate',
          confidence: 0.42,
        },
        { role: 'student', text: '남은 거리를 구하는 거요.' },
        {
          role: 'omi',
          text: '‘남은 거리’를 구할 때 왜 두 거리를 더했는지 조금 더 들려줄 수 있나요?',
          probeType: 'explain',
          confidence: 0.56,
        },
        { role: 'student', text: '남은 거리니까 둘을 더했어요. 전체 거리랑 간 거리를 합치는 거죠.' },
        {
          role: 'omi',
          text: '이 문제에서 ‘남은 거리’는 더해야 할까요, 빼야 할까요?',
          probeType: 'prerequisite',
          confidence: 0.66,
        },
        { role: 'student', text: '음… 남은 거리니까 빼야 하나요? 잘 모르겠어요.' },
      ],
      createdAt: isoAgo(1, 2),
      retest: {
        problemId: 'word-remain-01-s2',
        text: '집에서 학교까지 4.5km입니다. 1.8km를 갔어요. 남은 거리는?',
        attempts: [
          { answer: '3.35km', correct: false, attemptedAt: isoAgo(1, 1, 30) },
        ],
        recovered: false,
      },
      flags: ['low_confidence'],
      processSummary: '문제의 ‘남은’ 낱말을 더하기로 해석함',
      studentMessage: '문제를 읽는 방향을 찾았어요. 이제 비슷한 문제로 확인해 볼까요?',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-3',
      caseNumber: 3,
      student: SAMPLE_STUDENTS[0],
      problem: problemById('decimal-add-01'),
      status: 'recovered',
      studentAnswer: '1.37',
      studentReasoning: '1.2를 1.02로 생각하고 1.02 + 0.35 = 1.37로 계산했어요.',
      diagnosis: {
        errorType: 'calculation_error',
        conceptTag: 'decimal-place-value',
        confidence: 0.82,
        evidence: ['1.2를 1.02로 생각하고', '1.02 + 0.35 = 1.37로 계산했어요'],
        prerequisite: '소수의 자릿값',
        secondary: null,
        summary: '방법은 알고 있지만 1.2의 자릿값을 잘못 읽어 계산이 어긋났어요.',
      },
      prescription: prescription('decimal-add-01', 1),
      dialogue: [
        {
          role: 'omi',
          text: '이 문제에서 두 수의 소수점을 어디에 맞추면 좋을까요?',
          probeType: 'restate',
          confidence: 0.38,
        },
        { role: 'student', text: '소수점끼리 맞추면 돼요.' },
        {
          role: 'omi',
          text: '‘1.2를 1.02로 생각하고’라고 적어 주었어요. 1.2에서 2는 어느 자리에 있는 숫자인가요?',
          probeType: 'explain',
          confidence: 0.6,
        },
        { role: 'student', text: '소수 첫째 자리요. 아, 1.02가 아니라 1.20이네요.' },
        {
          role: 'omi',
          text: '그럼 1.20 + 0.35는 얼마가 될까요?',
          probeType: 'transfer',
          confidence: 0.78,
        },
        { role: 'student', text: '1.55요. 소수점을 맞추면 되는 거였네요.' },
      ],
      createdAt: isoAgo(5, 3),
      completedAt: isoAgo(5, 2, 45),
      retest: retest('decimal-add-01', 0, '2.75', true, isoAgo(5, 2, 47)),
      processSummary: '1.2의 자릿값을 잘못 읽어 계산이 어긋남',
      studentMessage: '자릿값을 다시 세우고 계산했어요. 회복 확인까지 끝냈어요.',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-4',
      caseNumber: 4,
      student: SAMPLE_STUDENTS[1],
      problem: problemById('frac-of-quantity-01'),
      status: 'recovered',
      studentAnswer: '24',
      studentReasoning: '12개에 2를 곱해서 24개라고 했어요.',
      diagnosis: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-of-quantity',
        confidence: 0.86,
        evidence: ['12개에 2를 곱해서 24개라고 했어요'],
        prerequisite: '분수의 의미와 나눗셈',
        secondary: null,
        summary: '전체의 2/3를 구할 때 분모로 나누는 단계가 빠져 있어요.',
      },
      prescription: prescription('frac-of-quantity-01', 0),
      dialogue: [
        {
          role: 'omi',
          text: '12개의 2/3는 12를 어떻게 나누어야 할까요?',
          probeType: 'restate',
          confidence: 0.4,
        },
        { role: 'student', text: '3으로 나누는 거요?' },
        {
          role: 'omi',
          text: '‘12개에 2를 곱해서 24개’라고 했어요. 나누는 단계도 필요할까요?',
          probeType: 'explain',
          confidence: 0.62,
        },
        { role: 'student', text: '아, 12를 3으로 나누고 2를 곱해야 하나요?' },
        {
          role: 'omi',
          text: '12개를 3묶음으로 나누면 한 묶음은 몇 개일까요?',
          probeType: 'prerequisite',
          confidence: 0.8,
        },
        { role: 'student', text: '4개요. 그럼 두 묶음은 8개네요.' },
      ],
      createdAt: isoAgo(2, 4),
      completedAt: isoAgo(2, 3, 40),
      retest: retest('frac-of-quantity-01', 0, '6', true, isoAgo(2, 3, 42)),
      processSummary: '분모로 나누는 단계를 건너뛰고 분자만 곱함',
      studentMessage: '전체를 먼저 나누는 순서를 찾았어요. 회복 확인까지 끝냈어요.',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-5',
      caseNumber: 5,
      student: SAMPLE_STUDENTS[2],
      problem: problemById('frac-diff-add-01'),
      status: 'retest',
      studentAnswer: '2/5',
      studentReasoning: '1/2 + 1/3이니까 분자끼리 1+1=2, 분모끼리 2+3=5 해서 2/5요.',
      diagnosis: {
        errorType: 'procedure_error',
        conceptTag: 'fraction-add-diff',
        confidence: 0.74,
        evidence: ['분자끼리 1+1=2, 분모끼리 2+3=5 해서 2/5요'],
        prerequisite: '분모가 같은 분수의 덧셈',
        secondary: { errorType: 'concept_gap', conceptTag: 'fraction-add-diff' },
        summary: '분모가 다를 때 조각 크기를 먼저 맞춰야 한다는 절차가 빠져 있어요.',
      },
      prescription: prescription('frac-diff-add-01', 0),
      dialogue: [
        {
          role: 'omi',
          text: '1/2과 1/3은 조각의 크기가 같을까요?',
          probeType: 'restate',
          confidence: 0.44,
        },
        { role: 'student', text: '다르지 않나요? 분모가 다르니까요.' },
        {
          role: 'omi',
          text: '‘분자끼리 1+1=2, 분모끼리 2+3=5’라고 했어요. 조각 크기가 다른데 그대로 더해도 될까요?',
          probeType: 'explain',
          confidence: 0.63,
        },
        { role: 'student', text: '음… 분모를 같게 만들어야 하나요? 잘 모르겠어요.' },
        {
          role: 'omi',
          text: '1/2을 분모가 6인 분수로 바꾸면 분자는 어떻게 될까요?',
          probeType: 'prerequisite',
          confidence: 0.72,
        },
        { role: 'student', text: '3/6이요? 분모에 3을 곱했으니까 분자에도 3을 곱하는 거죠.' },
      ],
      createdAt: isoAgo(0, 6),
      flags: ['low_confidence'],
      teacherOverride: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-add-diff',
        note: '분모를 맞추는 절차를 몰라서 생긴 문제라기보다, 분수의 크기가 다르다는 개념 자체가 흔들려 개념으로 수정했어요.',
        updatedBy: SEED_TEACHER_ID,
        updatedAt: isoAgo(0, 5),
      },
      teacherReviewed: true,
      processSummary: '분모가 다른 분수를 그대로 더함',
      studentMessage: '조각 크기를 맞추는 첫 단계를 찾았어요. 이제 비슷한 문제로 확인해 볼까요?',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-6',
      caseNumber: 6,
      student: SAMPLE_STUDENTS[3],
      problem: problemById('frac-sub-01'),
      status: 'paused',
      studentAnswer: '2/8',
      studentReasoning: '그냥 1에서 3을 빼면 2니까 2/8인 것 같아요. 자꾸 틀려서 하기 싫어요.',
      diagnosis: {
        errorType: 'prerequisite_gap',
        conceptTag: 'fraction-sub',
        confidence: 0.52,
        evidence: ['그냥 1에서 3을 빼면 2니까 2/8인 것 같아요', '자꾸 틀려서 하기 싫어요'],
        prerequisite: '1과 분수의 관계',
        secondary: null,
        summary: '1을 분모가 같은 분수로 바꾸는 아래층 개념이 아직 준비되지 않았어요. 잠시 멈추고 교사와 함께 보는 것이 좋겠어요.',
      },
      prescription: prescription('frac-sub-01', 0),
      dialogue: [
        {
          role: 'omi',
          text: '1을 분모가 8인 분수로 나타내면 어떻게 될까요?',
          probeType: 'prerequisite',
          confidence: 0.48,
        },
        { role: 'student', text: '그냥 1에서 3을 빼면 2니까 2/8인 것 같아요. 자꾸 틀려서 하기 싫어요.' },
        {
          role: 'system',
          text: '탐구자님이 잠시 쉬고 싶어 해요. 스캔을 멈추고 선생님께 알려드릴게요.',
        },
      ],
      createdAt: isoAgo(0, 2),
      flags: ['student_distress', 'needs_teacher_help'],
      processSummary: '스캔 중 잠시 멈춤 · 교사 확인이 필요해요',
      studentMessage: '잠시 쉬어 가도 괜찮아요. 선생님과 함께 다시 볼게요.',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-7',
      caseNumber: 7,
      student: SAMPLE_STUDENTS[4],
      problem: problemById('frac-div-01'),
      status: 'recovered',
      studentAnswer: '1/8',
      studentReasoning: '1/2 ÷ 1/4을 그냥 1/2 × 1/4로 계산해서 1/8이 나왔어요.',
      diagnosis: {
        errorType: 'transfer_error',
        conceptTag: 'fraction-division',
        confidence: 0.84,
        evidence: ['1/2 ÷ 1/4을 그냥 1/2 × 1/4로 계산해서 1/8이 나왔어요'],
        prerequisite: '분수의 곱셈과 역수',
        secondary: null,
        summary: '나눗셈을 곱셈으로 바꾸는 규칙은 알지만, 새 상황에서 역수를 만드는 적용이 아직 약해요.',
      },
      prescription: prescription('frac-div-01', 0, {
        title: '나누는 수를 뒤집어요',
        body: '분수를 나눌 때는 나누는 수의 분자와 분모를 바꾼 뒤 곱해요. 1/4은 4/1이 돼요.',
        example: '1/2 ÷ 1/4 = 1/2 × 4/1 = 2예요.',
      }),
      dialogue: [
        {
          role: 'omi',
          text: '1/2 안에 1/4이 몇 개 들어가는지 생각해 볼까요?',
          probeType: 'restate',
          confidence: 0.4,
        },
        { role: 'student', text: '두 개 들어가는 것 같은데 계산은 1/8이 나왔어요.' },
        {
          role: 'omi',
          text: '‘그냥 1/2 × 1/4로 계산’했다고 했어요. 나누는 수를 뒤집는 단계는 어디로 갔을까요?',
          probeType: 'explain',
          confidence: 0.6,
        },
        { role: 'student', text: '아, 1/4을 4/1로 뒤집어야 하는데 그냥 곱했어요.' },
        {
          role: 'omi',
          text: '1/4의 역수는 무엇인가요?',
          probeType: 'prerequisite',
          confidence: 0.8,
        },
        { role: 'student', text: '4/1이요. 그래서 1/2 × 4 = 2가 맞네요.' },
      ],
      createdAt: isoAgo(1, 5),
      completedAt: isoAgo(1, 4, 45),
      retest: retest('frac-div-01', 1, '3', true, isoAgo(1, 4, 47)),
      processSummary: '나누는 수의 역수를 만드는 적용이 빠짐',
      studentMessage: '역수를 만드는 지점을 찾았어요. 새 문제에서도 적용해 봤어요.',
    }),
  );

  samples.push(
    makeSession({
      id: 'sample-session-8',
      caseNumber: 8,
      student: SAMPLE_STUDENTS[5],
      problem: problemById('perimeter-rect-01'),
      status: 'recovered',
      studentAnswer: '13cm',
      studentReasoning: '8 + 5 = 13이라서 13cm요. 금방 계산했어요.',
      diagnosis: {
        errorType: 'careless_error',
        conceptTag: 'perimeter',
        confidence: 0.78,
        evidence: ['8 + 5 = 13이라서 13cm요', '금방 계산했어요'],
        prerequisite: '둘레의 의미',
        secondary: null,
        summary: '둘레가 네 변을 모두 더한 길이라는 것은 알지만, 두 변만 더하고 넘어갔어요.',
      },
      prescription: prescription('perimeter-rect-01', 0),
      dialogue: [
        {
          role: 'omi',
          text: '직사각형의 둘레는 몇 개의 변을 더한 길이인가요?',
          probeType: 'restate',
          confidence: 0.46,
        },
        { role: 'student', text: '네 개요. 가로 두 개, 세로 두 개요.' },
        {
          role: 'omi',
          text: '‘8 + 5 = 13’이라고 했어요. 네 변을 모두 더했는지 다시 볼까요?',
          probeType: 'explain',
          confidence: 0.68,
        },
        { role: 'student', text: '아, 8 + 5 + 8 + 5를 해야 하는데 두 개만 더했네요.' },
        {
          role: 'omi',
          text: '같은 방법을 가로 10cm, 세로 4cm 직사각형에도 적용해 볼까요?',
          probeType: 'transfer',
          confidence: 0.76,
        },
        { role: 'student', text: '10 + 4 + 10 + 4 = 28cm요.' },
      ],
      createdAt: isoAgo(3, 6),
      completedAt: isoAgo(3, 5, 50),
      retest: retest('perimeter-rect-01', 0, '28cm', true, isoAgo(3, 5, 52)),
      processSummary: '네 변 중 두 변만 더함',
      studentMessage: '둘레를 한 바퀴 도는 순서를 다시 확인했어요.',
    }),
  );

  return {
    students,
    sessions: samples.map((sample) => sample.session),
    reports: samples.flatMap((sample) => (sample.report ? [sample.report] : [])),
  };
}
