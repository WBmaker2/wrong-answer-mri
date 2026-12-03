const SINO_DIGITS: Record<string, number> = {
  영: 0,
  일: 1,
  이: 2,
  삼: 3,
  사: 4,
  오: 5,
  육: 6,
  칠: 7,
  팔: 8,
  구: 9,
};

const NATIVE_DIGITS: Record<string, number> = {
  하나: 1,
  둘: 2,
  셋: 3,
  넷: 4,
  다섯: 5,
  여섯: 6,
  일곱: 7,
  여덟: 8,
  아홉: 9,
  열: 10,
};

const SINO_UNITS: Record<string, number> = { 십: 10, 백: 100, 천: 1000 };
const DENOMINATORS: Record<string, number> = {
  이: 2,
  삼: 3,
  사: 4,
  오: 5,
  육: 6,
  칠: 7,
  팔: 8,
  구: 9,
  십: 10,
  십이: 12,
  이십: 20,
};

export function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/\u00a0/g, ' ')
    .replace(/[，,]/g, '')
    .replace(/[（）()]/g, '')
    .replace(/\s+/g, '')
    .replace(/(입니다|이에요|예요|이다|이야)$/u, '')
    .replace(/[.!?。]+$/u, '')
    .trim();
}

function parseSinoKorean(text: string): number | null {
  if (!/[일이삼사오육칠팔구십백천]/.test(text)) return null;
  let total = 0;
  let current = 0;
  let found = false;
  for (const char of text) {
    if (char in SINO_DIGITS) {
      current = SINO_DIGITS[char];
      found = true;
      continue;
    }
    if (char in SINO_UNITS) {
      total += (current || 1) * SINO_UNITS[char];
      current = 0;
      found = true;
    }
  }
  if (!found) return null;
  return total + current;
}

function parseNativeKorean(text: string): number | null {
  for (const [word, value] of Object.entries(NATIVE_DIGITS)) {
    if (text.includes(word)) return value;
  }
  return null;
}

export function parseKoreanFraction(text: string): { numerator: number; denominator: number } | null {
  const compact = text.replace(/\s+/g, '');
  const match = compact.match(/([일이삼사오육칠팔구십]+)분의([일이삼사오육칠팔구십]+)/u);
  if (!match) return null;
  const denominator = DENOMINATORS[match[1]] ?? parseSinoKorean(match[1]);
  const numerator = parseSinoKorean(match[2]);
  if (!numerator || !denominator) return null;
  return { numerator, denominator };
}

export type ParsedValue =
  | { kind: 'number'; value: number }
  | { kind: 'ratio'; left: number; right: number }
  | { kind: 'text'; value: string };

export function parseValue(input: string): ParsedValue | null {
  const text = input.trim();
  if (!text) return null;

  const ratio = text.match(/(-?\d+)\s*(?::|대|比)\s*(-?\d+)/u);
  if (ratio) {
    return { kind: 'ratio', left: Number(ratio[1]), right: Number(ratio[2]) };
  }

  const fraction = text.match(/(-?\d+)\s*\/\s*(-?\d+)/u);
  if (fraction) {
    const denominator = Number(fraction[2]);
    if (denominator === 0) return null;
    return { kind: 'number', value: Number(fraction[1]) / denominator };
  }

  const koreanFraction = parseKoreanFraction(text);
  if (koreanFraction) {
    return { kind: 'number', value: koreanFraction.numerator / koreanFraction.denominator };
  }

  const decimal = text.match(/-?\d[\d,]*(?:\.\d+)?/u);
  if (decimal) {
    const value = Number(decimal[0].replace(/,/g, ''));
    if (Number.isFinite(value)) return { kind: 'number', value };
  }

  const native = parseNativeKorean(text);
  if (native !== null) return { kind: 'number', value: native };

  const sino = parseSinoKorean(text);
  if (sino !== null) return { kind: 'number', value: sino };

  const cleaned = normalize(text);
  return cleaned ? { kind: 'text', value: cleaned } : null;
}

function equivalent(expected: ParsedValue, actual: ParsedValue): boolean {
  if (expected.kind === 'ratio' && actual.kind === 'ratio') {
    return expected.left === actual.left && expected.right === actual.right;
  }
  if (expected.kind === 'ratio' && actual.kind === 'number') {
    return Math.abs(expected.left / expected.right - actual.value) < 1e-9;
  }
  if (expected.kind === 'number' && actual.kind === 'ratio') {
    return Math.abs(expected.value - actual.left / actual.right) < 1e-9;
  }
  if (expected.kind === 'number' && actual.kind === 'number') {
    return Math.abs(expected.value - actual.value) < 1e-9;
  }
  if (expected.kind === 'text' && actual.kind === 'text') {
    return expected.value === actual.value;
  }
  return false;
}

export function answersMatch(input: string, acceptable: string[]): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  const actual = parseValue(trimmed);
  if (!actual) return false;

  for (const answer of acceptable) {
    const expected = parseValue(answer);
    if (expected && equivalent(expected, actual)) return true;
    if (normalize(answer) === normalize(trimmed)) return true;
  }
  return false;
}

export function findAcceptableAnswer(input: string, acceptable: string[]): string | null {
  for (const answer of acceptable) {
    if (answersMatch(input, [answer])) return answer;
  }
  return null;
}

const UNIT_PATTERN = /(km\/h|cm²|m²|km|cm|mm|m|L|mL|원|개|명|시간|분|초|킬로미터|센티미터|미터|리터)/u;

export function extractUnit(input: string): string | null {
  const match = input.match(UNIT_PATTERN);
  return match ? match[1] : null;
}

export function isUnitMissing(input: string, expected: string): boolean {
  const expectedUnit = extractUnit(expected);
  if (!expectedUnit) return false;
  return extractUnit(input) === null;
}

export function countTriggerHits(text: string, triggers: string[]): number {
  const compact = normalize(text);
  let hits = 0;
  for (const trigger of triggers) {
    const tokens = trigger
      .split(/\s+/u)
      .map((token) => normalize(token))
      .filter(Boolean);
    if (tokens.length === 0) continue;
    if (tokens.every((token) => compact.includes(token))) hits += 1;
  }
  return hits;
}

export function quotesFrom(text: string, triggers: string[]): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 4);
  return sentences.filter((sentence) => countTriggerHits(sentence, triggers) > 0);
}

export function firstSentence(text: string, maxLength = 120): string {
  const sentence = text.split(/(?<=[.!?])\s+|\n+/u)[0]?.trim() ?? text.trim();
  if (sentence.length <= maxLength) return sentence;
  return `${sentence.slice(0, maxLength - 1).trim()}…`;
}
