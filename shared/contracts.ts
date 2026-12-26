export type ErrorType =
  | 'concept_gap'
  | 'procedure_error'
  | 'calculation_error'
  | 'reading_error'
  | 'prerequisite_gap'
  | 'careless_error'
  | 'transfer_error'
  | 'fragile_understanding';

export type ProbeType = 'restate' | 'explain' | 'prerequisite' | 'transfer';

export type ScanStatus =
  | 'intake'
  | 'scanning'
  | 'diagnosed'
  | 'prescribed'
  | 'retest'
  | 'recovered'
  | 'report'
  | 'paused';

export type Grade = 3 | 4 | 5 | 6;

export type Subject = 'math' | 'science' | 'korean' | 'social';

export interface ProblemMedia {
  type: 'text' | 'image';
  text?: string;
  url?: string;
  alt?: string;
  caption?: string;
}

export interface Problem {
  id: string;
  teacherId: string;
  subject: Subject;
  grade: Grade;
  unit: string;
  text: string;
  media?: ProblemMedia;
  kind: 'choice' | 'short' | 'essay';
  options?: string[];
  conceptTags: string[];
  difficulty: 1 | 2 | 3;
  source?: string;
  status: 'draft' | 'published' | 'archived';
  assignedClassrooms: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Misconception {
  id: string;
  statement: string;
  probe: string;
  remediation: string;
  remediationTitle: string;
  example: string;
  errorType: Exclude<ErrorType, 'fragile_understanding'>;
  triggers: string[];
  distractorAnswer?: string;
}

export interface SimilarProblem {
  id: string;
  text: string;
  answer: string;
  acceptableAnswers: string[];
}

export interface SolutionStep {
  step: number;
  text: string;
  conceptTag?: string;
}

export interface ProblemAnswerKey {
  problemId: string;
  answer: string;
  acceptableAnswers: string[];
  solutionSteps: SolutionStep[];
  misconceptions: Misconception[];
  similarProblems: SimilarProblem[];
  prerequisiteLabel?: string;
  prerequisiteProbe?: string;
  transferProbe?: string;
  nextQuestion?: string;
}

export interface ProblemWithKey extends Problem {
  answerKey: ProblemAnswerKey;
}

export interface Hypothesis {
  errorType: ErrorType;
  conceptTag: string;
  confidence: number;
}

export interface DiagnosticTurn {
  id: string;
  role: 'omi' | 'student' | 'system';
  text: string;
  probeType?: ProbeType;
  hypothesis?: Hypothesis;
  evidence?: string[];
  createdAt: string;
}

export interface SecondaryDiagnosis {
  errorType: ErrorType;
  conceptTag: string;
}

export interface Diagnosis {
  errorType: ErrorType;
  conceptTag: string;
  confidence: number;
  evidence: string[];
  prerequisite: string;
  secondary: SecondaryDiagnosis | null;
  summary: string;
}

export interface Prescription {
  title: string;
  body: string;
  example: string;
  nextQuestion: string;
}

export interface RetestAttempt {
  answer: string;
  correct: boolean;
  attemptedAt: string;
}

export interface RetestState {
  problemId: string;
  text: string;
  attempts: RetestAttempt[];
  recovered: boolean;
  revealedAnswer?: string;
}

export interface TeacherOverride {
  errorType: ErrorType;
  conceptTag: string;
  note: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DiagnosticSession {
  id: string;
  caseNumber: number;
  problemId: string;
  classroomCode: string;
  studentUid: string;
  studentLabel: string;
  status: ScanStatus;
  studentAnswer: string;
  studentReasoning: string;
  stuckStep?: string;
  turns: DiagnosticTurn[];
  turnCount: number;
  diagnosis?: Diagnosis;
  prescription?: Prescription;
  retest?: RetestState;
  reportId?: string;
  flags: string[];
  teacherOverride?: TeacherOverride;
  teacherReviewed: boolean;
  aiMode: 'ai' | 'rules';
  /** 실제 리포트에 적용된 진단의 출처입니다. 기존 세션은 aiMode로 추정합니다. */
  diagnosisSource?: 'ai' | 'rules';
  /** AI 호출이 거절·실패해 규칙 기반으로 대체된 이유입니다. */
  aiFallbackReason?: string;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface MRIReport {
  reportId: string;
  sessionId: string;
  caseNumber: number;
  problemId: string;
  problem: string;
  studentAnswer: string;
  studentReasoning: string;
  surface: '오답' | '정답' | '정답이지만 설명 확인';
  processSummary: string;
  diagnosis: Diagnosis;
  evidence: string[];
  prescription: Prescription;
  retest: {
    problem: string;
    answer?: string;
    correct: boolean;
    recovered: boolean;
  } | null;
  studentMessage: string;
  createdAt: string;
  teacherReviewed: boolean;
}

export interface Classroom {
  code: string;
  name: string;
  grade: Grade;
  teacherId: string;
  teacherName: string;
  createdAt: string;
}

export interface StudentProfile {
  uid: string;
  label: string;
  classroomCode: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface TeacherProfile {
  uid: string;
  email: string;
  /** 추가로 허용할 Google 계정입니다. 같은 교사 UID로 학급·문제를 공유합니다. */
  emails?: string[];
  name: string;
  classroomCodes: string[];
  isDemo?: boolean;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  errorType?: ErrorType;
  earnedAt?: string;
}

export interface StudentStats {
  started: number;
  completed: number;
  recovered: number;
  recoveryRate: number;
  scanMinutes: number;
}

export interface SessionSummary {
  id: string;
  caseNumber: number;
  problemId: string;
  problemText: string;
  unit: string;
  grade: Grade;
  studentUid: string;
  studentLabel: string;
  status: ScanStatus;
  errorType?: ErrorType;
  conceptTag?: string;
  confidence?: number;
  recovered: boolean;
  teacherReviewed: boolean;
  flags: string[];
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudentBootstrap {
  student: StudentProfile;
  classroom: Classroom;
  problems: Problem[];
  sessions: SessionSummary[];
  badges: Badge[];
  stats: StudentStats;
  aiMode: 'ai' | 'rules';
}

export interface OmiReply {
  message: string;
  probeType: ProbeType;
  hypothesis: Hypothesis;
  evidence: string[];
  shouldStop: boolean;
  paused?: boolean;
  safety: { givesAnswer: boolean; shaming: boolean };
}

export interface HeatmapRow {
  conceptTag: string;
  label: string;
  counts: Record<ErrorType, number>;
  total: number;
}

export interface TeacherMetrics {
  totalSessions: number;
  completedSessions: number;
  completionRate: number;
  recoveredSessions: number;
  recoveryRate: number;
  averageConfidence: number;
  overrideRate: number;
  flaggedSessions: number;
  activeStudents: number;
  aiCalls: number;
}

export interface AiConnectionStatus {
  provider: 'gemini';
  model: string;
  connected: boolean;
  /** 키 원문은 절대 내려보내지 않고 끝자리만 보여 줍니다. 예: ••••AB12 */
  keyHint: string | null;
  updatedAt: string | null;
}

export interface TeacherAiKeyResponse {
  connection: AiConnectionStatus;
  budget: AiBudgetStatus;
}

export interface GeminiKeyVerifyResponse {
  ok: true;
  provider: 'gemini';
  model: string;
  keyHint: string;
}

export interface TeacherBootstrap {
  teacher: TeacherProfile;
  classrooms: Classroom[];
  problems: Problem[];
  sessions: SessionSummary[];
  students: Array<StudentProfile & { sessions: number; recovered: number }>;
  metrics: TeacherMetrics;
  heatmap: HeatmapRow[];
  errorDistribution: Array<{ errorType: ErrorType; count: number }>;
  aiMode: 'ai' | 'rules';
  aiConnection: AiConnectionStatus;
  aiUsage: { date: string; calls: number; inputTokens: number; outputTokens: number }[];
}

export interface AiBudgetStatus {
  dailyCallLimit: number | null;
  dailyTokenLimit: number | null;
  monthlyCostLimitUsd: number | null;
  callsToday: number;
  tokensToday: number;
  costThisMonthUsd: number;
  blocked: boolean;
  reason: 'calls' | 'tokens' | 'cost' | null;
}

export interface UploadObject {
  name: string;
  size: number;
  createdAt: string;
}

export interface OrphanImageInfo {
  name: string;
  size: number;
  createdAt: string;
  ageHours: number;
}

export interface ImageCleanupPreview {
  generatedAt: string;
  graceHours: number;
  totalUploads: number;
  referencedUploads: number;
  orphanUploads: number;
  recentProtected: number;
  candidates: OrphanImageInfo[];
}

export interface ImageCleanupResult {
  deleted: number;
  failed: number;
  failedNames: string[];
}

export interface ProblemExport {
  version: 1;
  exportedAt: string;
  problems: ProblemWithKey[];
}

export type EvalSubject = 'science' | 'korean' | 'social';

export interface EvalScenario {
  id: string;
  problemId: string;
  subject: EvalSubject;
  grade: Grade;
  unit: string;
  prompt: string;
  answer: string;
  reasoning: string;
  replies: string[];
  /** 교사 검토 전 제안 라벨입니다. 평가 기준으로 쓰려면 교사가 확정해야 합니다. */
  proposedErrorType: ErrorType;
  proposedConceptTag: string;
  note?: string;
}

export interface TeacherEvalLabel {
  scenarioId: string;
  teacherUid: string;
  errorType: ErrorType;
  conceptTag: string;
  note: string;
  labeledBy: string;
  labeledAt: string;
  status: 'confirmed';
}

export interface TeacherEvalItem extends EvalScenario {
  label?: TeacherEvalLabel;
}

export interface TeacherEvalResponse {
  scenarios: TeacherEvalItem[];
  counts: {
    total: number;
    labeled: number;
    bySubject: Record<EvalSubject, { total: number; labeled: number }>;
  };
}

export interface TeacherEvalExportItem {
  scenarioId: string;
  problemId: string;
  subject: EvalSubject;
  grade: Grade;
  unit: string;
  prompt: string;
  answer: string;
  reasoning: string;
  replies: string[];
  expectedErrorType: ErrorType;
  expectedConcept: string;
  labeledBy: string;
  labeledAt: string;
  note: string;
}

export interface TeacherEvalExport {
  version: 1;
  generatedAt: string;
  labels: TeacherEvalExportItem[];
}

export interface PilotAgreementStats {
  comparedSessions: number;
  errorTypeMatches: number;
  conceptMatches: number;
  exactMatches: number;
  errorTypeAgreement: number | null;
  conceptAgreement: number | null;
  exactAgreement: number | null;
}

export interface PilotStatsBase {
  scans: number;
  diagnosed: number;
  aiDiagnosed: number;
  ruleDiagnosed: number;
  aiFallbacks: number;
  teacherLabeled: number;
  corrected: number;
  ai: PilotAgreementStats;
  rules: PilotAgreementStats;
  replyCalls: number;
  replyAccepted: number;
  replyRejected: number;
  replyAvgLatencyMs: number | null;
  diagnosisCalls: number;
  diagnosisAccepted: number;
  diagnosisRejected: number;
  diagnosisAvgLatencyMs: number | null;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number | null;
}

export interface PilotSubjectStats extends PilotStatsBase {
  subject: Subject;
  label: string;
}

export interface PilotCorrection {
  subject: Subject;
  fromErrorType: ErrorType;
  fromConceptTag: string;
  toErrorType: ErrorType;
  toConceptTag: string;
  count: number;
}

export interface PilotCalibrationBand {
  band: 'high' | 'medium' | 'low';
  label: string;
  comparedSessions: number;
  exactMatches: number;
  errorTypeMatches: number;
  exactAgreement: number | null;
}

export interface PilotErrorTypeStat {
  errorType: ErrorType;
  total: number;
  aiCompared: number;
  aiExactMatches: number;
  aiErrorTypeMatches: number;
  aiExactAgreement: number | null;
}

export interface PilotErrorTypePair {
  aiErrorType: ErrorType;
  teacherErrorType: ErrorType;
  count: number;
}

export interface PilotAnalytics {
  generatedAt: string;
  aiMode: 'ai' | 'rules';
  model: string;
  pricing: {
    inputPerMTok: number;
    outputPerMTok: number;
    currency: 'USD';
    configured: boolean;
  };
  summary: PilotStatsBase;
  subjects: PilotSubjectStats[];
  corrections: PilotCorrection[];
  calibration: PilotCalibrationBand[];
  errorTypeStats: PilotErrorTypeStat[];
  errorTypePairs: PilotErrorTypePair[];
  eval: { total: number; labeled: number };
  excludedSamples: number;
}

export interface ScanStartResponse {
  session: DiagnosticSession;
  problem: Problem;
  firstQuestion: OmiReply;
  caseNumber: number;
}

export interface ScanReplyResponse {
  omi: OmiReply;
  turnCount: number;
  shouldFinish: boolean;
  status: ScanStatus;
}

export interface ScanFinishResponse {
  session: DiagnosticSession;
  diagnosis: Diagnosis;
  prescription: Prescription;
  retestProblem: { id: string; text: string };
  report: MRIReport;
}

export interface RetestResponse {
  session: DiagnosticSession;
  correct: boolean;
  recovered: boolean;
  feedback: string;
  nextAction: 'record' | 'try_again' | 'teacher_help';
  report: MRIReport | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    retryable: boolean;
    requestId: string;
  };
}

export interface UpdateLogSection {
  date: string;
  items: string[];
}
