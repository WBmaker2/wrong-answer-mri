import { describe, expect, it } from 'vitest';
import { CONCEPTS, gradeMode } from './concepts';
import {
  analyzeScan,
  buildDiagnosis,
  buildFirstQuestion,
  buildNextQuestion,
  buildPrescription,
  buildRetestFeedback,
  detectDistress,
  maskPersonalInfo,
  shouldFinishScan,
} from './engine';
import { answersMatch, parseKoreanFraction, parseValue } from './textMatch';
import { isAllowedMediaUrl } from './media';
import { SEED_ANSWER_KEYS, SEED_PROBLEMS } from '../server/seed/problems';

const problem = SEED_PROBLEMS.find((item) => item.id === 'frac-compare-01');
const key = SEED_ANSWER_KEYS['frac-compare-01'];

if (!problem || !key) throw new Error('seed fixture missing');

const baseInput = {
  problem,
  key,
  studentAnswer: '1/8',
  studentReasoning: '분모가 더 크면 숫자가 더 커 보여서 1/8을 골랐어요.',
  studentReplies: [] as string[],
};

describe('answer matching', () => {
  it('accepts equivalent fractions, decimals, units and Korean fractions', () => {
    expect(answersMatch('0.25', ['1/4'])).toBe(true);
    expect(answersMatch('사분의 일', ['1/4'])).toBe(true);
    expect(answersMatch('26cm', ['26'])).toBe(true);
    expect(answersMatch('2,700원', ['2700'])).toBe(true);
    expect(answersMatch('5/3', ['5:3'])).toBe(true);
  });

  it('does not accept a reversed ratio', () => {
    expect(answersMatch('3:5', ['5:3'])).toBe(false);
  });

  it('parses Korean fraction words', () => {
    expect(parseKoreanFraction('삼분의 이')).toEqual({ numerator: 2, denominator: 3 });
  });

  it('parses ratios and decimals', () => {
    expect(parseValue('5:3')).toEqual({ kind: 'ratio', left: 5, right: 3 });
    expect(parseValue('1.55')).toEqual({ kind: 'number', value: 1.55 });
  });
});

describe('scan analysis', () => {
  it('finds the denominator misconception and caps confidence before replies', () => {
    const analysis = analyzeScan(baseInput);
    expect(analysis.answerCorrect).toBe(false);
    expect(analysis.hypothesis.errorType).toBe('concept_gap');
    expect(analysis.misconception?.id).toBe('m1');
    expect(analysis.hypothesis.confidence).toBeLessThanOrEqual(0.62);
    expect(analysis.evidence.join(' ')).toContain('분모가 더 크면');
  });

  it('raises confidence when a student reply confirms the misconception', () => {
    const analysis = analyzeScan({
      ...baseInput,
      studentReplies: ['8이 4보다 크니까 1/8이 더 커 보였어요.'],
    });
    expect(analysis.hypothesis.confidence).toBeGreaterThan(0.8);
  });

  it('marks a correct answer with a weak explanation as fragile understanding', () => {
    const analysis = analyzeScan({
      ...baseInput,
      studentAnswer: '1/4',
      studentReasoning: '그냥 1/4이요.',
    });
    expect(analysis.answerCorrect).toBe(true);
    expect(analysis.hypothesis.errorType).toBe('fragile_understanding');
    expect(analysis.misconception).toBeNull();
  });

  it('lowers confidence after repeated confusion', () => {
    const analysis = analyzeScan({
      ...baseInput,
      studentReplies: ['모르겠어요.', '잘 모르겠어요.'],
    });
    expect(analysis.confusionCount).toBe(2);
    expect(analysis.hypothesis.confidence).toBeLessThanOrEqual(0.58);
  });

  it('detects distress without treating ordinary confusion as distress', () => {
    expect(detectDistress('자꾸 틀려서 하기 싫어요.')).toBe(true);
    expect(detectDistress('모르겠어요.')).toBe(false);
  });

  it('masks phone numbers and email addresses', () => {
    const masked = maskPersonalInfo('010-1234-5678 또는 a@b.com으로 알려 주세요.');
    expect(masked.hadPersonalInfo).toBe(true);
    expect(masked.masked).toContain('[개인정보]');
    expect(masked.masked).not.toContain('1234-5678');
    expect(masked.masked).not.toContain('a@b.com');
  });
});

describe('interview and diagnosis', () => {
  it('starts with a restate question', () => {
    const reply = buildFirstQuestion(problem, analyzeScan(baseInput));
    expect(reply.probeType).toBe('restate');
    expect(reply.message).toContain('무엇을 구해야');
  });

  it('quotes the written reasoning in the second question without an extra acknowledgement', () => {
    const reply = buildNextQuestion({
      key,
      analysis: analyzeScan(baseInput),
      turnIndex: 1,
      lastReply: '1/4과 1/8 중에 뭐가 더 큰지요.',
      reasoning: baseInput.studentReasoning,
    });
    expect(reply.probeType).toBe('explain');
    expect(reply.message).toContain('분모가 더 크면');
    expect(reply.message.startsWith('그렇게 생각한')).toBe(false);
  });

  it('uses the misconception probe in the third question', () => {
    const reply = buildNextQuestion({
      key,
      analysis: analyzeScan(baseInput),
      turnIndex: 2,
      lastReply: '8이 더 커 보여요.',
      reasoning: baseInput.studentReasoning,
    });
    expect(reply.probeType).toBe('prerequisite');
    expect(reply.message).toContain('피자 8조각');
  });

  it('finishes at four questions, or at three with high confidence', () => {
    const high = analyzeScan({
      ...baseInput,
      studentReplies: ['8이 4보다 크니까 1/8이 더 커 보였어요.'],
    });
    const low = analyzeScan({
      ...baseInput,
      studentReplies: ['모르겠어요.', '잘 모르겠어요.'],
    });
    expect(shouldFinishScan(high, 2)).toBe(false);
    expect(shouldFinishScan(high, 3)).toBe(true);
    expect(shouldFinishScan(low, 3)).toBe(false);
    expect(shouldFinishScan(low, 4)).toBe(true);
  });

  it('classifies with the problem concept, not the prerequisite tag', () => {
    const analysis = analyzeScan(baseInput);
    const diagnosis = buildDiagnosis(key, analysis);
    expect(diagnosis.conceptTag).toBe('fraction-compare');
    expect(diagnosis.summary).toContain('분수의 크기 비교');
    expect(diagnosis.prerequisite).toContain('분수의 의미');
    expect(diagnosis.evidence.length).toBeGreaterThan(0);
  });

  it('builds a one-piece prescription from the matched misconception', () => {
    const prescription = buildPrescription(key, analyzeScan(baseInput));
    expect(prescription.title).toBe("분모는 '조각 수'예요");
    expect(prescription.body).toContain('분모는 전체를');
    expect(prescription.example).toContain('피자 8조각');
    expect(prescription.nextQuestion).toContain('분수를 비교');
  });

  it('builds a clean fallback prescription for a correct explanation', () => {
    const analysis = analyzeScan({
      ...baseInput,
      studentAnswer: '1/4',
      studentReasoning: '분모가 작을수록 한 조각이 커지니까 1/4이 더 커요.',
    });
    const prescription = buildPrescription(key, analysis);
    expect(prescription.title).toBe('분수의 크기 비교 한 조각');
    expect(prescription.body.endsWith('.')).toBe(true);
    expect(prescription.body).not.toContain('..');
  });

  it('gives neutral recovery feedback', () => {
    expect(buildRetestFeedback(true, key)).toContain('정답이에요');
    expect(buildRetestFeedback(false, key)).toContain('한 번 더');
  });
});

describe('seed problem bank', () => {
  it('has 62 problems, each with a complete private answer key', () => {
    expect(SEED_PROBLEMS).toHaveLength(62);
    expect(new Set(SEED_PROBLEMS.map((item) => item.id)).size).toBe(62);

    for (const item of SEED_PROBLEMS) {
      const answerKey = SEED_ANSWER_KEYS[item.id];
      expect(answerKey, item.id).toBeTruthy();
      expect(answerKey.answer.length, item.id).toBeGreaterThan(0);
      expect(answerKey.solutionSteps.length, item.id).toBeGreaterThan(0);
      expect(answerKey.misconceptions.length, item.id).toBeGreaterThan(0);
      expect(answerKey.similarProblems.length, item.id).toBeGreaterThan(0);
      expect(answerKey.acceptableAnswers).toContain(answerKey.answer);

      for (const misconception of answerKey.misconceptions) {
        expect(misconception.probe.length, item.id).toBeGreaterThan(0);
        expect(misconception.remediation.length, item.id).toBeGreaterThan(0);
        expect(misconception.remediationTitle.length, item.id).toBeGreaterThan(0);
        expect(misconception.example.length, item.id).toBeGreaterThan(0);
        expect(misconception.errorType, item.id).not.toBe('fragile_understanding');
      }

      for (const similar of answerKey.similarProblems) {
        expect(similar.answer.length, item.id).toBeGreaterThan(0);
        expect(similar.acceptableAnswers, item.id).toContain(similar.answer);
      }

      for (const tag of item.conceptTags) {
        expect(CONCEPTS[tag], `${item.id}: ${tag}`).toBeTruthy();
      }
    }
  });

  it('includes twelve grade 3 problems with complete answer keys', () => {
    const grade3 = SEED_PROBLEMS.filter((item) => item.grade === 3);
    expect(grade3).toHaveLength(12);
    for (const item of grade3) {
      expect(SEED_ANSWER_KEYS[item.id], item.id).toBeTruthy();
    }
    expect(gradeMode(3).name).toBe('기본 스캔');
  });

  it('includes twelve science problems with science concept tags', () => {
    const science = SEED_PROBLEMS.filter((item) => item.subject === 'science');
    expect(science).toHaveLength(12);
    for (const item of science) {
      expect(SEED_ANSWER_KEYS[item.id], item.id).toBeTruthy();
      expect(item.conceptTags.every((tag) => tag.startsWith('science-')), item.id).toBe(true);
    }
  });

  it('diagnoses a science misconception and maps it to a science concept', () => {
    const scienceProblem = SEED_PROBLEMS.find((item) => item.id === 'sci-state-01');
    const scienceKey = SEED_ANSWER_KEYS['sci-state-01'];
    if (!scienceProblem || !scienceKey) throw new Error('science fixture missing');

    const analysis = analyzeScan({
      problem: scienceProblem,
      key: scienceKey,
      studentAnswer: '물이 사라진다',
      studentReasoning: '물이 끓으면 없어져요.',
      studentReplies: ['물이 끓으면 사라지는 것 같아요.'],
    });

    expect(analysis.hypothesis.errorType).toBe('concept_gap');
    expect(analysis.hypothesis.conceptTag).toBe('science-state');
    expect(analysis.misconception?.id).toBe('m1');
  });

  it('includes twelve Korean problems with Korean concept tags', () => {
    const korean = SEED_PROBLEMS.filter((item) => item.subject === 'korean');
    expect(korean).toHaveLength(12);
    for (const item of korean) {
      expect(SEED_ANSWER_KEYS[item.id], item.id).toBeTruthy();
      expect(item.conceptTags.every((tag) => tag.startsWith('korean-')), item.id).toBe(true);
    }
  });

  it('includes twelve social problems with media and social concept tags', () => {
    const social = SEED_PROBLEMS.filter((item) => item.subject === 'social');
    expect(social).toHaveLength(12);
    for (const item of social) {
      expect(SEED_ANSWER_KEYS[item.id], item.id).toBeTruthy();
      expect(item.conceptTags.every((tag) => tag.startsWith('social-')), item.id).toBe(true);
      expect(item.media?.text, item.id).toBeTruthy();
    }
  });

  it('includes six image material problems with safe URLs and alt text', () => {
    const imageProblems = SEED_PROBLEMS.filter((item) => item.media?.type === 'image');
    expect(imageProblems).toHaveLength(6);
    for (const item of imageProblems) {
      expect(item.media?.url, item.id).toBeTruthy();
      expect(isAllowedMediaUrl(item.media?.url ?? ''), item.id).toBe(true);
      expect(item.media?.alt, item.id).toBeTruthy();
      expect(SEED_ANSWER_KEYS[item.id], item.id).toBeTruthy();
    }
  });

  it('rejects unsafe image URLs', () => {
    expect(isAllowedMediaUrl('https://example.com/diagram.png')).toBe(true);
    expect(isAllowedMediaUrl('/materials/science-plant-light.svg')).toBe(true);
    expect(isAllowedMediaUrl('/api/uploads/up_123.png')).toBe(true);
    expect(isAllowedMediaUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedMediaUrl('data:image/png;base64,abc')).toBe(false);
    expect(isAllowedMediaUrl('/materials/../.env')).toBe(false);
    expect(isAllowedMediaUrl('http://example.com/diagram.png')).toBe(false);
  });
});
