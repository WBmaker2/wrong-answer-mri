import { afterEach, describe, expect, it } from 'vitest';
import type { Database } from './store';
import { getAiBudgetStatus } from './aiBudget';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const CREATED = '2026-12-03T09:00:00.000Z';

function db(usage: Database['aiUsage'] = []): Database {
  return {
    version: 1,
    classrooms: [],
    teachers: [],
    students: [],
    tokens: {},
    problems: [],
    answerKeys: {},
    sessions: [],
    reports: [],
    aiUsage: usage,
    aiCredentials: [],
    auditLogs: [],
    evalLabels: [],
    caseCounter: 1,
    createdAt: CREATED,
  };
}

function usage(input: {
  id: string;
  date?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
}): Database['aiUsage'][number] {
  return {
    id: input.id,
    date: input.date ?? '2026-12-03',
    uid: 'stu_1',
    role: 'student',
    task: 'scan.finish',
    calls: input.calls,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    createdAt: CREATED,
  };
}

afterEach(() => {
  delete process.env.MRI_AI_DAILY_CALL_LIMIT;
  delete process.env.MRI_AI_DAILY_TOKEN_LIMIT;
  delete process.env.MRI_AI_MONTHLY_COST_LIMIT_USD;
  delete process.env.GEMINI_INPUT_COST_PER_MTOK;
  delete process.env.GEMINI_OUTPUT_COST_PER_MTOK;
});

describe('AI budget guard', () => {
  it('keeps the default limits and reports normal usage', () => {
    const status = getAiBudgetStatus(
      db([
        usage({ id: 'u1', calls: 3, inputTokens: 1000, outputTokens: 500 }),
      ]),
      NOW,
    );
    expect(status.dailyCallLimit).toBe(1000);
    expect(status.dailyTokenLimit).toBe(2_000_000);
    expect(status.callsToday).toBe(3);
    expect(status.tokensToday).toBe(1500);
    expect(status.blocked).toBe(false);
    expect(status.reason).toBeNull();
  });

  it('blocks when the daily call limit is reached', () => {
    process.env.MRI_AI_DAILY_CALL_LIMIT = '2';
    const status = getAiBudgetStatus(
      db([usage({ id: 'u1', calls: 2, inputTokens: 10, outputTokens: 10 })]),
      NOW,
    );
    expect(status.dailyCallLimit).toBe(2);
    expect(status.blocked).toBe(true);
    expect(status.reason).toBe('calls');
  });

  it('blocks when the daily token limit is reached and ignores other days', () => {
    process.env.MRI_AI_DAILY_TOKEN_LIMIT = '100';
    const status = getAiBudgetStatus(
      db([
        usage({ id: 'today', calls: 1, inputTokens: 60, outputTokens: 50 }),
        usage({
          id: 'yesterday',
          date: '2026-12-02',
          calls: 1,
          inputTokens: 900,
          outputTokens: 900,
        }),
      ]),
      NOW,
    );
    expect(status.tokensToday).toBe(110);
    expect(status.blocked).toBe(true);
    expect(status.reason).toBe('tokens');
  });

  it('blocks on monthly cost only when pricing is configured', () => {
    process.env.MRI_AI_DAILY_CALL_LIMIT = '0';
    process.env.MRI_AI_DAILY_TOKEN_LIMIT = '0';
    process.env.MRI_AI_MONTHLY_COST_LIMIT_USD = '1';
    process.env.GEMINI_INPUT_COST_PER_MTOK = '2';
    process.env.GEMINI_OUTPUT_COST_PER_MTOK = '10';
    const status = getAiBudgetStatus(
      db([
        usage({
          id: 'u1',
          calls: 1,
          inputTokens: 1_000_000,
          outputTokens: 0,
        }),
      ]),
      NOW,
    );
    expect(status.dailyCallLimit).toBeNull();
    expect(status.dailyTokenLimit).toBeNull();
    expect(status.costThisMonthUsd).toBe(2);
    expect(status.blocked).toBe(true);
    expect(status.reason).toBe('cost');
  });

  it('does not block on cost when pricing is unset', () => {
    process.env.MRI_AI_DAILY_CALL_LIMIT = '0';
    process.env.MRI_AI_DAILY_TOKEN_LIMIT = '0';
    process.env.MRI_AI_MONTHLY_COST_LIMIT_USD = '0.01';
    const status = getAiBudgetStatus(
      db([
        usage({
          id: 'u1',
          calls: 1,
          inputTokens: 1_000_000,
          outputTokens: 1_000_000,
        }),
      ]),
      NOW,
    );
    expect(status.costThisMonthUsd).toBe(0);
    expect(status.blocked).toBe(false);
  });

  it('scopes call and token limits to the connected teacher key owner', () => {
    process.env.MRI_AI_DAILY_CALL_LIMIT = '2';
    const teacherA = { ...usage({ id: 'a1', calls: 2, inputTokens: 10, outputTokens: 10 }), aiKeyOwnerUid: 'teacher-a' };
    const teacherB = { ...usage({ id: 'b1', calls: 1, inputTokens: 10, outputTokens: 10 }), aiKeyOwnerUid: 'teacher-b' };

    const statusB = getAiBudgetStatus(db([teacherA, teacherB]), NOW, 'teacher-b');
    expect(statusB.callsToday).toBe(1);
    expect(statusB.blocked).toBe(false);

    const statusA = getAiBudgetStatus(db([teacherA, teacherB]), NOW, 'teacher-a');
    expect(statusA.callsToday).toBe(2);
    expect(statusA.blocked).toBe(true);
  });
});
