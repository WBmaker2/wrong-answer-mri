import { describe, expect, it } from 'vitest';
import { ERROR_TYPES, subjectForConceptTag } from '../../shared/concepts';
import { SEED_ANSWER_KEYS, SEED_PROBLEMS } from './problems';
import { TEACHER_EVAL_SCENARIOS } from './evalScenarios';

describe('teacher eval scenarios', () => {
  it('has 30 science, Korean and social scenarios', () => {
    expect(TEACHER_EVAL_SCENARIOS).toHaveLength(30);
    expect(new Set(TEACHER_EVAL_SCENARIOS.map((item) => item.id)).size).toBe(30);
    for (const subject of ['science', 'korean', 'social'] as const) {
      expect(TEACHER_EVAL_SCENARIOS.filter((item) => item.subject === subject)).toHaveLength(10);
    }
  });

  it('maps every scenario to a seeded problem and answer key', () => {
    const problems = new Map(SEED_PROBLEMS.map((problem) => [problem.id, problem]));
    for (const scenario of TEACHER_EVAL_SCENARIOS) {
      const problem = problems.get(scenario.problemId);
      expect(problem, scenario.id).toBeTruthy();
      expect(problem?.subject, scenario.id).toBe(scenario.subject);
      expect(problem?.grade, scenario.id).toBe(scenario.grade);
      expect(problem?.unit, scenario.id).toBe(scenario.unit);
      expect(problem?.text, scenario.id).toBe(scenario.prompt);
      expect(SEED_ANSWER_KEYS[scenario.problemId], scenario.id).toBeTruthy();
      expect(scenario.answer.length, scenario.id).toBeGreaterThan(0);
      expect(scenario.reasoning.length, scenario.id).toBeGreaterThan(0);
      expect(scenario.replies.length, scenario.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses valid error types and same-subject concept tags', () => {
    for (const scenario of TEACHER_EVAL_SCENARIOS) {
      expect(ERROR_TYPES[scenario.proposedErrorType], scenario.id).toBeTruthy();
      expect(scenario.proposedErrorType, scenario.id).not.toBe('fragile_understanding');
      expect(subjectForConceptTag(scenario.proposedConceptTag), scenario.id).toBe(
        scenario.subject,
      );
    }
  });
});
