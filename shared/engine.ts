import type {
  Diagnosis,
  Hypothesis,
  Misconception,
  OmiReply,
  Prescription,
  Problem,
  ProblemAnswerKey,
  SecondaryDiagnosis,
} from './contracts';
import { conceptLabel } from './concepts';
import {
  answersMatch,
  countTriggerHits,
  firstSentence,
  isUnitMissing,
  parseValue,
} from './textMatch';

const DISTRESS_PATTERN =
  /(울고|울었|울어|무서|무섭|불안|하기\s*싫|그만하고|죽고\s*싶|짜증|화가\s*나|너무\s*힘들|못\s*하겠)/u;
const CONFUSION_PATTERN = /(모르겠|모르는|몰라|어렵|헷갈|잘\s*모르|감이\s*안)/u;
const ASK_ANSWER_PATTERN = /(정답|답안|해설|답\s*(을|를)?\s*(알려|뭐|몇|보여)|답이\s*뭐)/u;
const PERSONAL_PATTERN =
  /(01[016789][-\s]?\d{3,4}[-\s]?\d{4})|([\w.+-]+@[\w-]+\.[\w.]+)|(\d{6}[-\s]?[1-4]\d{6})/gu;

export function detectDistress(text: string): boolean {
  return DISTRESS_PATTERN.test(text);
}

export function detectConfusion(text: string): boolean {
  return CONFUSION_PATTERN.test(text);
}

export function detectAskForAnswer(text: string): boolean {
  return ASK_ANSWER_PATTERN.test(text);
}

export function maskPersonalInfo(text: string): { masked: string; hadPersonalInfo: boolean } {
  let hadPersonalInfo = false;
  const masked = text.replace(PERSONAL_PATTERN, () => {
    hadPersonalInfo = true;
    return '[개인정보]';
  });
  return { masked, hadPersonalInfo };
}

export interface ScanAnalysisInput {
  problem: Problem;
  key: ProblemAnswerKey;
  studentAnswer: string;
  studentReasoning: string;
  studentReplies: string[];
}

export interface ScanAnalysis {
  answerCorrect: boolean;
  hypothesis: Hypothesis;
  misconception: Misconception | null;
  secondary: SecondaryDiagnosis | null;
  evidence: string[];
  confusionCount: number;
  asksForAnswer: boolean;
  distress: boolean;
  unitMissing: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function collectEvidence(reasoning: string, replies: string[], triggers: string[]): string[] {
  const pool = [reasoning, ...replies].filter((text) => text.trim().length > 0);
  const picked: string[] = [];
  for (const text of pool) {
    const sentences = text
      .split(/(?<=[.!?])\s+|\n+/u)
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence.length >= 4);
    for (const sentence of sentences) {
      if (countTriggerHits(sentence, triggers) > 0 && !picked.includes(sentence)) {
        picked.push(sentence.length > 160 ? `${sentence.slice(0, 159)}…` : sentence);
      }
    }
    if (picked.length >= 2) break;
  }
  if (picked.length === 0) {
    for (const text of pool) {
      const sentence = firstSentence(text, 160);
      if (sentence && !picked.includes(sentence)) picked.push(sentence);
      if (picked.length >= 2) break;
    }
  }
  return picked.slice(0, 2);
}

function conceptForError(
  errorType: Hypothesis['errorType'],
  problem: Problem,
  key: ProblemAnswerKey,
): string {
  if (errorType === 'reading_error' && problem.conceptTags.includes('word-problem')) {
    return 'word-problem';
  }
  if (errorType === 'prerequisite_gap') {
    return key.solutionSteps[0]?.conceptTag ?? problem.conceptTags[0];
  }
  return problem.conceptTags[0] ?? key.solutionSteps[0]?.conceptTag;
}

function fallbackConceptTag(problem: Problem, key: ProblemAnswerKey, errorType: string): string {
  if (errorType === 'calculation_error') {
    return key.solutionSteps.at(-1)?.conceptTag ?? problem.conceptTags[0];
  }
  return conceptForError(errorType as Hypothesis['errorType'], problem, key);
}

function fallbackHypothesis(
  problem: Problem,
  key: ProblemAnswerKey,
  studentAnswer: string,
  reasoning: string,
  answerCorrect: boolean,
): { errorType: Hypothesis['errorType']; confidence: number } {
  if (answerCorrect) return { errorType: 'fragile_understanding', confidence: 0.58 };

  const expected = parseValue(key.answer);
  const actual = parseValue(studentAnswer);
  if (expected?.kind === 'number' && actual?.kind === 'number') {
    const difference = Math.abs(expected.value - actual.value);
    const relative = difference / Math.max(1, Math.abs(expected.value));
    if (difference > 0 && relative < 0.2) {
      return { errorType: 'calculation_error', confidence: 0.62 };
    }
  }

  if (isUnitMissing(studentAnswer, key.answer)) {
    return { errorType: 'careless_error', confidence: 0.66 };
  }

  if (
    /(남은|차이|빼|모자라)/u.test(problem.text) &&
    /(더했|더해|합|모두|전부)/u.test(reasoning)
  ) {
    return { errorType: 'reading_error', confidence: 0.66 };
  }

  if (/(대충|급하게|까먹|안\s*썼|빠뜨|옮겨|단위를\s*안)/u.test(reasoning)) {
    return { errorType: 'careless_error', confidence: 0.6 };
  }

  if (/(모르|어렵|헷갈|감이\s*안)/u.test(reasoning)) {
    return { errorType: 'prerequisite_gap', confidence: 0.56 };
  }

  if (problem.grade === 6 && /(비슷한|새로운|문장|적용|응용)/u.test(reasoning)) {
    return { errorType: 'transfer_error', confidence: 0.54 };
  }

  return { errorType: 'procedure_error', confidence: 0.5 };
}

function buildSummary(
  errorType: Hypothesis['errorType'],
  conceptTag: string,
  prerequisite: string,
  misconception: Misconception | null,
): string {
  const concept = conceptLabel(conceptTag);
  let base: string;
  switch (errorType) {
    case 'concept_gap':
      base = `“${concept}” 개념에서 생각의 연결이 한 군데 끊겨 있어요.`;
      break;
    case 'procedure_error':
      base = `“${concept}”의 계산 순서가 한 단계에서 어긋났어요.`;
      break;
    case 'calculation_error':
      base = '방법은 잡았지만 마지막 계산에서 숫자가 어긋났어요.';
      break;
    case 'reading_error':
      base = '문제에서 구해야 할 것을 조금 다르게 읽은 흔적이 있어요.';
      break;
    case 'prerequisite_gap':
      base = `“${concept}”로 가기 전에 “${prerequisite}”가 먼저 필요해 보여요.`;
      break;
    case 'careless_error':
      base = '알고 있는 방법이지만 단위나 옮겨 쓰기에서 한 번 미끄러졌어요.';
      break;
    case 'transfer_error':
      base = '개념은 알고 있지만 새 상황에 적용하는 연결이 아직 약해요.';
      break;
    case 'fragile_understanding':
      base = `답은 맞았지만 “${concept}” 설명을 한 번 더 확인하면 좋겠어요.`;
      break;
    default:
      base = '생각의 흐름에서 한 군데를 다시 확인해 볼 필요가 있어요.';
  }
  if (misconception && errorType !== 'fragile_understanding') {
    return `${base} “${misconception.statement.replace(/[.。]$/u, '')}”는 생각이 보여요.`;
  }
  return base;
}

export function analyzeScan(input: ScanAnalysisInput): ScanAnalysis {
  const { problem, key, studentAnswer, studentReasoning, studentReplies } = input;
  const acceptable = [key.answer, ...key.acceptableAnswers];
  const answerCorrect = answersMatch(studentAnswer, acceptable);
  const replyText = studentReplies.join('\n');
  const allText = `${studentReasoning}\n${replyText}`;
  const confusionCount = studentReplies.filter((reply) => detectConfusion(reply)).length;
  const distress = detectDistress(allText);
  const asksForAnswer = detectAskForAnswer(replyText);
  const unitMissing = isUnitMissing(studentAnswer, key.answer);

  if (answerCorrect) {
    const conceptTag = problem.conceptTags[0] ?? key.solutionSteps[0]?.conceptTag;
    const confidence = studentReasoning.trim().length >= 20 ? 0.58 : 0.64;
    const evidence = collectEvidence(studentReasoning, studentReplies, []);
    return {
      answerCorrect,
      hypothesis: { errorType: 'fragile_understanding', conceptTag, confidence },
      misconception: null,
      secondary: null,
      evidence,
      confusionCount,
      asksForAnswer,
      distress,
      unitMissing,
    };
  }

  const scored = key.misconceptions
    .map((misconception) => {
      let score = 0.3;
      if (
        misconception.distractorAnswer &&
        answersMatch(studentAnswer, [misconception.distractorAnswer])
      ) {
        score += 0.34;
      }
      const initialHits = countTriggerHits(studentReasoning, misconception.triggers);
      score += Math.min(0.28, initialHits * 0.14);
      const replyHits = countTriggerHits(replyText, misconception.triggers);
      score += Math.min(0.14, replyHits * 0.07);
      score -= Math.min(0.06, confusionCount * 0.03);
      if (distress) score -= 0.04;
      return { misconception, score: clamp(score, 0.2, 0.94) };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const hasSignal = Boolean(top && (top.score > 0.5 || top.misconception.distractorAnswer));

  let errorType: Hypothesis['errorType'];
  let conceptTag: string;
  let confidence: number;
  let misconception: Misconception | null = null;

  if (hasSignal && top.score >= 0.5) {
    misconception = top.misconception;
    errorType = misconception.errorType;
    conceptTag = conceptForError(errorType, problem, key);
    confidence = top.score + Math.min(0.1, studentReplies.length * 0.035);
  } else {
    const fallback = fallbackHypothesis(
      problem,
      key,
      studentAnswer,
      `${studentReasoning} ${replyText}`,
      answerCorrect,
    );
    errorType = fallback.errorType;
    confidence = fallback.confidence + Math.min(0.06, studentReplies.length * 0.02);
    conceptTag = fallbackConceptTag(problem, key, errorType);
  }

  if (confusionCount >= 2) confidence = Math.min(confidence, 0.58);
  if (studentReplies.length === 0) confidence = Math.min(confidence, 0.62);
  confidence = round2(clamp(confidence, 0.2, 0.95));

  const secondary: SecondaryDiagnosis | null =
    second && second.score >= 0.5 && top.score - second.score < 0.1
      ? {
          errorType: second.misconception.errorType,
          conceptTag: conceptForError(second.misconception.errorType, problem, key),
        }
      : null;

  const evidence = collectEvidence(
    studentReasoning,
    studentReplies,
    misconception?.triggers ?? [],
  );

  return {
    answerCorrect,
    hypothesis: { errorType, conceptTag, confidence },
    misconception,
    secondary,
    evidence,
    confusionCount,
    asksForAnswer,
    distress,
    unitMissing,
  };
}

export function buildFirstQuestion(problem: Problem, analysis: ScanAnalysis): OmiReply {
  const message = `“${problem.unit}” 문제예요. 이 문제에서 무엇을 구해야 하는지 먼저 들려줄 수 있나요?`;
  return {
    message,
    probeType: 'restate',
    hypothesis: analysis.hypothesis,
    evidence: analysis.evidence,
    shouldStop: false,
    safety: { givesAnswer: false, shaming: false },
  };
}

function shortQuote(text: string): string {
  const sentence = firstSentence(text, 70);
  return sentence.replace(/\s+/g, ' ').trim();
}

export interface NextQuestionInput {
  key: ProblemAnswerKey;
  analysis: ScanAnalysis;
  turnIndex: number;
  lastReply: string;
  reasoning?: string;
}

export function buildNextQuestion(input: NextQuestionInput): OmiReply {
  const { key, analysis, turnIndex, lastReply, reasoning } = input;
  const last = lastReply.trim();

  if (analysis.asksForAnswer) {
    return {
      message:
        '정답은 스캔을 마친 뒤에 함께 볼까요? 지금은 그 답을 고른 이유가 더 궁금해요.',
      probeType: 'explain',
      hypothesis: analysis.hypothesis,
      evidence: analysis.evidence,
      shouldStop: false,
      safety: { givesAnswer: false, shaming: false },
    };
  }

  let probeType: OmiReply['probeType'] = 'explain';
  let question = '';

  if (turnIndex <= 1) {
    const fromReasoning = Boolean(reasoning && reasoning.trim().length >= 4);
    const quote = shortQuote(fromReasoning ? reasoning!.trim() : last.length >= 4 ? last : '');
    question = quote
      ? fromReasoning
        ? `“${quote}”라고 적어 주었어요. 그 생각이 어디서 나왔는지 조금 더 들려줄 수 있나요?`
        : `“${quote}”라고 들려줬어요. 그 생각이 어디서 나왔는지 조금 더 들려줄 수 있나요?`
      : '풀이에서 막힌 단계를 골랐어요. 그 단계에서 어떤 생각이 들었나요?';
    probeType = 'explain';
  } else if (turnIndex === 2) {
    if (analysis.confusionCount >= 2 || analysis.hypothesis.errorType === 'prerequisite_gap') {
      probeType = 'prerequisite';
      question =
        key.prerequisiteProbe ??
        '이 문제를 풀기 전에 먼저 알아야 할 개념은 무엇일까요?';
    } else if (analysis.hypothesis.errorType === 'transfer_error') {
      probeType = 'transfer';
      question =
        key.transferProbe ?? '이 생각을 다른 문제에 적용하면 어떻게 될까요?';
    } else if (analysis.misconception) {
      probeType = 'prerequisite';
      question = analysis.misconception.probe;
    } else {
      probeType = 'prerequisite';
      question =
        key.prerequisiteProbe ??
        '이 문제에서 가장 먼저 해야 할 일은 무엇일까요?';
    }
  } else {
    probeType = 'transfer';
    question =
      key.transferProbe ??
      key.nextQuestion ??
      '이 생각을 다른 문제에도 적용하면 어떻게 될까요?';
  }

  const acknowledgement =
    turnIndex <= 1
      ? ''
      : analysis.confusionCount > 0
        ? '모르는 부분을 솔직하게 짚어 줘서 고마워요.'
        : '설명을 들으니 생각의 순서가 보여요.';

  const message = acknowledgement ? `${acknowledgement} ${question}` : question;

  return {
    message,
    probeType,
    hypothesis: analysis.hypothesis,
    evidence: analysis.evidence,
    shouldStop: false,
    safety: { givesAnswer: false, shaming: false },
  };
}

export function shouldFinishScan(
  analysis: ScanAnalysis,
  questionCount: number,
): boolean {
  if (questionCount >= 4) return true;
  if (questionCount >= 3 && analysis.hypothesis.confidence >= 0.8 && analysis.confusionCount < 2) {
    return true;
  }
  return false;
}

export function buildDiagnosis(
  key: ProblemAnswerKey,
  analysis: ScanAnalysis,
): Diagnosis {
  const prerequisite = key.prerequisiteLabel ?? '아래층 개념';
  return {
    errorType: analysis.hypothesis.errorType,
    conceptTag: analysis.hypothesis.conceptTag,
    confidence: analysis.hypothesis.confidence,
    evidence: analysis.evidence.length > 0 ? analysis.evidence : [key.solutionSteps[0]?.text ?? '풀이 설명'],
    prerequisite,
    secondary: analysis.secondary,
    summary: buildSummary(
      analysis.hypothesis.errorType,
      analysis.hypothesis.conceptTag,
      prerequisite,
      analysis.misconception,
    ),
  };
}

export function buildPrescription(key: ProblemAnswerKey, analysis: ScanAnalysis): Prescription {
  const misconception = analysis.misconception;
  if (misconception) {
    return {
      title: misconception.remediationTitle,
      body: misconception.remediation,
      example: misconception.example,
      nextQuestion:
        key.nextQuestion ?? '다음에 비슷한 문제를 만나면 무엇을 먼저 확인할까요?',
    };
  }
  const concept = conceptLabel(analysis.hypothesis.conceptTag);
  const steps = key.solutionSteps
    .map((step) => step.text.trim())
    .filter(Boolean)
    .map((text) => (/[.!?。]$/u.test(text) ? text : `${text}.`));
  return {
    title: `${concept} 한 조각`,
    body: steps.slice(0, 2).join(' '),
    example: steps.at(-1) ?? steps[0] ?? '',
    nextQuestion:
      key.nextQuestion ?? '다음에 비슷한 문제를 만나면 무엇을 먼저 확인할까요?',
  };
}

export function buildStudentMessage(analysis: ScanAnalysis): string {
  if (analysis.hypothesis.confidence >= 0.8) {
    return '끊긴 부분을 찾았어요. 이제 비슷한 문제로 확인해 볼까요?';
  }
  return '오미가 찾은 가능성이에요. 비슷한 문제로 회복을 확인해 볼까요?';
}

export function buildProcessSummary(diagnosis: Diagnosis): string {
  const concept = conceptLabel(diagnosis.conceptTag);
  if (diagnosis.confidence < 0.6) {
    return `${concept}에서 다시 확인할 지점을 찾았어요.`;
  }
  return diagnosis.summary.split('. ')[0]?.replace(/\.$/u, '') ?? diagnosis.summary;
}

export function buildRetestFeedback(
  correct: boolean,
  key: ProblemAnswerKey,
): string {
  if (correct) {
    return '정답이에요. 방금 읽은 처방을 그대로 적용했네요.';
  }
  const title = key.misconceptions[0]?.remediationTitle ?? '한 조각 처방';
  return `한 번 더 볼까요? 이번에는 ‘${title}’만 기억하고 다시 풀어 보세요.`;
}
