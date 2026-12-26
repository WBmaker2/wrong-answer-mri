import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagnosis, OmiReply, Prescription } from '../shared/contracts';
import { classifyWithAi, polishOmiReply, verifyGeminiApiKey } from './ai';
import { SEED_ANSWER_KEYS, SEED_PROBLEMS } from './seed/problems';

const problem = SEED_PROBLEMS.find((item) => item.id === 'frac-compare-01')!;
const key = SEED_ANSWER_KEYS[problem.id];
const reasoning =
  '분모가 크면 숫자가 커 보여서 1/8을 골랐어요. 분모 8이 4보다 커서 1/8이 더 크다고 생각했어요.';
const transcript = [
  { role: 'omi', text: '이 문제에서 무엇을 구해야 하는지 먼저 들려줄 수 있나요?' },
  { role: 'student', text: reasoning },
];

const draftReply: OmiReply = {
  message: '그렇게 생각한 이유를 조금 더 들려줄 수 있나요?',
  probeType: 'explain',
  hypothesis: {
    errorType: 'concept_gap',
    conceptTag: 'fraction-compare',
    confidence: 0.6,
  },
  evidence: ['분모가 크면 숫자가 커 보여서'],
  shouldStop: false,
  safety: { givesAnswer: false, shaming: false },
};

const draftDiagnosis: Diagnosis = {
  errorType: 'concept_gap',
  conceptTag: 'fraction-compare',
  confidence: 0.6,
  evidence: ['분모가 크면 숫자가 커 보여서'],
  prerequisite: '분수의 의미',
  secondary: null,
  summary: '분모를 조각 수로 보지 않은 것으로 보여요.',
};

const draftPrescription: Prescription = {
  title: '분모는 조각 수예요',
  body: '분모가 클수록 한 조각은 작아져요.',
  example: '피자 8조각 중 1조각은 4조각 중 1조각보다 작아요.',
  nextQuestion: '분수를 비교할 때 무엇을 먼저 볼까요?',
};

function geminiResponse(content: string) {
  return {
    candidates: [
      {
        content: { parts: [{ text: content }] },
        finishReason: 'STOP',
      },
    ],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 34 },
  };
}

function mockRawReply(content: string) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => geminiResponse(content),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function mockReply(payload: unknown) {
  return mockRawReply(JSON.stringify(payload));
}

function mockReplySequence(payloads: unknown[]) {
  const fetchMock = vi.fn();
  for (const payload of payloads) {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => geminiResponse(JSON.stringify(payload)),
    });
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  delete process.env.GEMINI_BASE_URL;
  delete process.env.GEMINI_MODEL;
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_BASE_URL;
  delete process.env.GEMINI_MODEL;
});

describe('AI response validation', () => {
  it('accepts a polished Omi reply that quotes the student', async () => {
    mockReply({
      message:
        '‘분모가 크면 숫자가 커 보여서’라고 했어요. 피자 8조각과 4조각을 떠올려 볼까요?',
      probeType: 'explain',
      hypothesis: {
        errorType: '개념 이해 부족',
        conceptTag: '분수의 크기 비교',
        confidence: 0.72,
      },
      evidence: ['분모가 크면 숫자가 커 보여서'],
      shouldStop: false,
      safety: { givesAnswer: false, shaming: false },
    });

    const result = await polishOmiReply({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draft: draftReply,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });

    expect(result?.reply.message).toContain('피자 8조각');
    expect(result?.reply.hypothesis.errorType).toBe('concept_gap');
    expect(result?.reply.hypothesis.conceptTag).toBe('fraction-compare');
    expect(result?.usage).toEqual({ inputTokens: 12, outputTokens: 34 });
  });

  it('extracts JSON wrapped in a code block with a trailing comma', async () => {
    const payload = {
      message:
        '‘분모가 크면 숫자가 커 보여서’라고 했어요. 피자 8조각과 4조각을 떠올려 볼까요?',
      probeType: 'explain',
      hypothesis: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-compare',
        confidence: 0.72,
      },
      evidence: ['분모가 크면 숫자가 커 보여서'],
      shouldStop: false,
      safety: { givesAnswer: false, shaming: false },
    };
    const fenced = `\`\`\`json\n${JSON.stringify(payload).replace(/\}$/, ',\n}')}\n\`\`\``;
    mockRawReply(fenced);

    const result = await polishOmiReply({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draft: draftReply,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });

    expect(result?.reply.hypothesis.conceptTag).toBe('fraction-compare');
  });

  it('rejects an Omi reply that reveals the answer', async () => {
    mockReply({
      message: '정답은 1/4이에요.',
      probeType: 'explain',
      hypothesis: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-compare',
        confidence: 0.8,
      },
      evidence: ['분모가 크면 숫자가 커 보여서'],
      shouldStop: false,
      safety: { givesAnswer: false, shaming: false },
    });

    const result = await polishOmiReply({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draft: draftReply,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });

    expect(result).toBeNull();
  });

  it('accepts a valid diagnosis but rejects a prescription that reveals the answer', async () => {
    const diagnosis = {
      errorType: 'concept_gap',
      conceptTag: 'fraction-compare',
      confidence: 0.8,
      evidence: ['분모가 크면 숫자가 커 보여서'],
      prerequisite: '분수의 의미',
      secondary: null,
      summary: '분모를 조각 수로 보지 않고 숫자의 크기로 비교한 지점이에요.',
    };
    const prescription = {
      title: '분모는 조각 수예요',
      body: '분모는 전체를 몇 조각으로 나눴는지 알려 줘요.',
      example: '피자 8조각 중 1조각은 4조각 중 1조각보다 작아요.',
      nextQuestion: '분수를 비교할 때 가장 먼저 무엇을 확인하면 좋을까요?',
    };

    mockReply({ diagnosis, prescription });
    const valid = await classifyWithAi({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draftDiagnosis,
      draftPrescription,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });
    expect(valid?.diagnosis.conceptTag).toBe('fraction-compare');
    expect(valid?.prescription.title).toBe('분모는 조각 수예요');

    mockReply({
      diagnosis,
      prescription: { ...prescription, example: '정답은 1/4이에요.' },
    });
    const leaked = await classifyWithAi({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draftDiagnosis,
      draftPrescription,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });
    expect(leaked).toBeNull();
  });

  it('retries a reply rejected for answer leak once and accepts the correction', async () => {
    const valid = {
      message:
        '‘분모가 크면 숫자가 커 보여서’라고 했어요. 피자 8조각과 4조각을 떠올려 볼까요?',
      probeType: 'explain',
      hypothesis: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-compare',
        confidence: 0.72,
      },
      evidence: ['분모가 크면 숫자가 커 보여서'],
      shouldStop: false,
      safety: { givesAnswer: false, shaming: false },
    };
    const fetchMock = mockReplySequence([
      { ...valid, message: '정답은 1/4이에요.' },
      valid,
    ]);

    const result = await polishOmiReply({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draft: draftReply,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });

    expect(result?.reply.message).toContain('피자 8조각');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('calls Gemini with the teacher key header and JSON generation config', async () => {
    const payload = {
      message:
        '‘분모가 크면 숫자가 커 보여서’라고 했어요. 피자 8조각과 4조각을 떠올려 볼까요?',
      probeType: 'explain',
      hypothesis: {
        errorType: 'concept_gap',
        conceptTag: 'fraction-compare',
        confidence: 0.72,
      },
      evidence: ['분모가 크면 숫자가 커 보여서'],
      shouldStop: false,
      safety: { givesAnswer: false, shaming: false },
    };
    const fetchMock = mockReply(payload);

    const result = await polishOmiReply({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draft: draftReply,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });

    expect(result?.usage).toEqual({ inputTokens: 12, outputTokens: 34 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key');
    const body = JSON.parse(String(init.body)) as {
      systemInstruction?: { parts: Array<{ text: string }> };
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      generationConfig: {
        responseMimeType: string;
        thinkingConfig?: { thinkingLevel: string };
      };
    };
    expect(body.systemInstruction?.parts[0].text).toContain('오미');
    expect(body.contents[0].role).toBe('user');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.thinkingConfig?.thinkingLevel).toBe('MINIMAL');
  });

  it('verifies a Gemini key by checking the model endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyGeminiApiKey('AIza-test-key')).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite',
    );
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test-key');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403 }),
    );
    await expect(verifyGeminiApiKey('bad-key')).resolves.toEqual({
      ok: false,
      reason: 'invalid_key',
    });
  });

  it('returns null without calling Google when no API key is supplied', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await polishOmiReply({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draft: draftReply,
      sessionId: 'ses_test',
      apiKey: '',
    });

    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries a diagnosis rejected for answer leak once and accepts the correction', async () => {
    const diagnosis = {
      errorType: 'concept_gap',
      conceptTag: 'fraction-compare',
      confidence: 0.8,
      evidence: ['분모가 크면 숫자가 커 보여서'],
      prerequisite: '분수의 의미',
      secondary: null,
      summary: '분모를 조각 수로 보지 않고 숫자의 크기로 비교한 지점이에요.',
    };
    const prescription = {
      title: '분모는 조각 수예요',
      body: '분모는 전체를 몇 조각으로 나눴는지 알려 줘요.',
      example: '피자 8조각 중 1조각은 4조각 중 1조각보다 작아요.',
      nextQuestion: '분수를 비교할 때 가장 먼저 무엇을 확인하면 좋을까요?',
    };
    const fetchMock = mockReplySequence([
      { diagnosis, prescription: { ...prescription, example: '정답은 1/4이에요.' } },
      { diagnosis, prescription },
    ]);

    const result = await classifyWithAi({
      problem,
      key,
      studentAnswer: '1/8',
      studentReasoning: reasoning,
      transcript,
      draftDiagnosis,
      draftPrescription,
      sessionId: 'ses_test',
      apiKey: 'test-gemini-key',
    });

    expect(result?.prescription.title).toBe('분모는 조각 수예요');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
