import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function loadLocalEnv() {
  const file = path.join(root, '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    const [, name, raw] = match;
    if (!name.startsWith('GEMINI_')) continue;
    const value = raw.replace(/^['"]|['"]$/g, '');
    if (value) process.env[name] = value;
  }
}

loadLocalEnv();

if (!process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY가 없습니다. .env.local에 개발자용 Gemini API 키를 넣어 주세요.');
  process.exit(1);
}

const ai = await import(
  pathToFileURL(path.join(root, 'functions/lib/generated/server/ai.js')).href
);
const seed = await import(
  pathToFileURL(path.join(root, 'functions/lib/generated/server/seed/problems.js')).href
);
const engine = await import(
  pathToFileURL(path.join(root, 'functions/lib/generated/shared/engine.js')).href
);
const evalSeed = await import(
  pathToFileURL(path.join(root, 'functions/lib/generated/server/seed/evalScenarios.js')).href
);

const scenarios = [
  {
    problemId: 'frac-compare-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'fraction-compare',
    answer: '1/8',
    reasoning:
      '분모가 더 크면 숫자가 더 커 보여서 1/8을 골랐어요. 분모 8이 4보다 크니까 1/8이 더 클 것 같아요.',
    replies: [
      '1/4과 1/8 중 더 큰 분수를 찾는 문제예요.',
      '분모 8이 4보다 크니까 1/8이 더 큰 숫자처럼 느껴졌어요.',
      '4조각 중 1조각이 더 커요. 8조각은 조각이 작아서 1/8이 더 작아요.',
    ],
  },
  {
    problemId: 'frac-compare-02',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'fraction-compare',
    answer: '3/8',
    reasoning:
      '분모 8이 5보다 크니까 3/8이 더 크다고 생각했어요. 분자가 같으면 분모가 큰 쪽이 크다고 배웠어요.',
    replies: [
      '3/5와 3/8 중 더 큰 분수를 찾는 문제예요.',
      '분모 8이 5보다 크니까 3/8이 더 큰 것 같아요.',
      '분자가 같으면 분모가 큰 쪽이 크다고 생각했어요.',
    ],
  },
  {
    problemId: 'frac-same-add-01',
    expectedErrorType: 'procedure_error',
    expectedConcept: 'fraction-add-same',
    answer: '5/14',
    reasoning: '분자 2+3=5, 분모 7+7=14라서 5/14라고 했어요.',
    replies: [
      '분모가 같은 분수를 더하는 문제예요.',
      '분자끼리 더하고 분모끼리도 더했어요.',
      '분모는 그대로 두는 거였나요?',
    ],
  },
  {
    problemId: 'frac-diff-add-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'fraction-add-diff',
    answer: '2/5',
    reasoning:
      '분자끼리 1+1=2, 분모끼리 2+3=5라서 2/5라고 했어요. 분모가 다르면 어떻게 해야 하는지 모르겠어요.',
    replies: [
      '분모가 다른 분수의 덧셈이에요.',
      '공통분모를 만들지 않고 그냥 더했어요.',
      '분모가 다르면 어떻게 맞춰야 하나요?',
    ],
  },
  {
    problemId: 'decimal-compare-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'decimal-compare',
    answer: '0.65',
    reasoning:
      '0.65가 자릿수가 더 많아서 0.7보다 크다고 생각했어요. 소수점 아래 숫자가 많을수록 큰 수라고 배웠어요.',
    replies: [
      '0.7과 0.65 중 큰 수를 찾는 문제예요.',
      '소수점 아래 숫자가 더 많은 0.65가 커 보였어요.',
      '0.7을 0.70으로 보면 0.70이 더 큰가요?',
    ],
  },
  {
    problemId: 'decimal-add-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'decimal-add',
    answer: '1.37',
    reasoning: '1.2와 0.35를 자릿수를 맞추지 않고 그대로 더해서 1.37이라고 했어요.',
    replies: [
      '두 소수를 더하는 문제예요.',
      '1.2와 0.35를 그냥 이어 붙여서 1.37로 계산했어요.',
      '1.20과 0.35를 세로로 맞춰야 하나요?',
    ],
  },
  {
    problemId: 'word-average-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'average',
    answer: '21',
    reasoning: '4+7+10=21이라서 평균도 21이라고 했어요.',
    replies: [
      '세 수의 평균을 구하는 문제예요.',
      '세 수를 더하기만 했어요.',
      '평균은 합을 수의 개수로 나누는 거였나요?',
    ],
  },
  {
    problemId: 'area-rect-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'area',
    answer: '26cm²',
    reasoning:
      '가로 8, 세로 5를 더해서 둘레처럼 26이라고 했어요. 넓이도 같은 줄 알았어요.',
    replies: [
      '직사각형의 넓이를 구하는 문제예요.',
      '가로와 세로를 더해서 26cm²라고 했어요.',
      '넓이는 가로와 세로를 곱하는 거였나요?',
    ],
  },
  {
    problemId: 'area-triangle-01',
    expectedErrorType: 'procedure_error',
    expectedConcept: 'area',
    answer: '60cm²',
    reasoning:
      '밑변 10과 높이 6을 곱해서 60이라고 했어요. 삼각형이라 반으로 나누는 걸 잊었어요.',
    replies: [
      '삼각형의 넓이를 구하는 문제예요.',
      '밑변과 높이를 곱하면 넓이가 된다고 생각했어요.',
      '삼각형은 직사각형의 절반이라 마지막에 2로 나눠야 하는 것 같아요.',
    ],
  },
  {
    problemId: 'ratio-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'ratio',
    answer: '3:5',
    reasoning: '사과 3개, 배 5개라서 사과에 대한 배의 비를 3:5로 썼어요.',
    replies: [
      '사과에 대한 배의 비를 나타내는 문제예요.',
      '숫자가 나온 순서대로 3:5라고 했어요.',
      '기준이 배라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'frac-sub-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'fraction-sub',
    answer: '2/8',
    reasoning: '1에서 3을 빼고 분모는 그대로 8이라서 2/8이라고 했어요.',
    replies: [
      '1에서 분수를 빼는 문제예요.',
      '1을 1/8로 바꾸지 않고 그냥 1-3=2로 계산했어요.',
      '분모는 그대로 두면 되는 건가요?',
    ],
  },
  {
    problemId: 'frac-of-quantity-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'fraction-of-quantity',
    answer: '24',
    reasoning: '12 곱하기 2/3에서 12×2=24만 하고 3으로 나누지 않았어요.',
    replies: [
      '사탕 12개 중 2/3를 구하는 문제예요.',
      '12에 2를 곱하기만 했어요.',
      '3으로 나누는 걸 잊었어요.',
    ],
  },
  {
    problemId: 'decimal-sub-01',
    expectedErrorType: 'procedure_error',
    expectedConcept: 'decimal-sub',
    answer: '4.4',
    reasoning: '6에서 2를 먼저 빼서 4, 남은 0.4를 더해서 4.4라고 했어요.',
    replies: [
      '6에서 2.4를 빼는 문제예요.',
      '6-2=4를 먼저 하고 0.4를 더했어요.',
      '소수점을 맞춰 세로로 빼야 하나요?',
    ],
  },
  {
    problemId: 'decimal-mult-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'decimal-mult',
    answer: '12',
    reasoning: '0.3×0.4를 3×4=12로 계산하고 소수점을 그대로 붙였어요.',
    replies: [
      '두 소수의 곱을 구하는 문제예요.',
      '3×4=12라서 12라고 했어요.',
      '소수점을 몇 자리 옮겨야 하나요?',
    ],
  },
  {
    problemId: 'word-remain-01',
    expectedErrorType: 'reading_error',
    expectedConcept: 'word-problem',
    answer: '4.85km',
    reasoning:
      '3.6+1.25=4.85라서 남은 거리도 4.85km라고 했어요. 남은 거리도 더하는 줄 알았어요.',
    replies: [
      '도서관까지 남은 거리를 구하는 문제예요.',
      '남은 거리도 더해서 4.85km라고 했어요.',
      '빼야 하는 거였나요?',
    ],
  },
  {
    problemId: 'word-money-01',
    expectedErrorType: 'reading_error',
    expectedConcept: 'word-problem',
    answer: '7300원',
    reasoning: '5000+2300=7300이라서 남은 돈도 7300원이라고 했어요.',
    replies: [
      '책을 사고 남은 돈을 구하는 문제예요.',
      '가지고 있던 돈과 책값을 더했어요.',
      '남은 돈은 빼야 하나요?',
    ],
  },
  {
    problemId: 'perimeter-rect-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'perimeter',
    answer: '40cm²',
    reasoning:
      '가로 8과 세로 5를 곱해서 40cm²라고 했어요. 둘레도 넓이처럼 곱하는 줄 알았어요.',
    replies: [
      '직사각형의 둘레를 구하는 문제예요.',
      '가로와 세로를 곱해서 40cm²라고 했어요.',
      '둘레는 네 변을 더하는 거였나요?',
    ],
  },
  {
    problemId: 'speed-01',
    expectedErrorType: 'procedure_error',
    expectedConcept: 'speed',
    answer: '240km/h',
    reasoning: '속력은 거리×시간이라고 생각해서 120×2=240km/h라고 했어요.',
    replies: [
      '속력을 구하는 문제예요.',
      '거리와 시간을 곱했어요.',
      '속력은 거리를 시간으로 나누는 거였나요?',
    ],
  },
  {
    problemId: 'frac-div-01',
    expectedErrorType: 'procedure_error',
    expectedConcept: 'fraction-division',
    answer: '1/8',
    reasoning:
      '1/2 ÷ 1/4에서 나누기를 곱하기로 바꾸지 않고 분자끼리, 분모끼리 곱해서 1/8이라고 했어요.',
    replies: [
      '분수의 나눗셈 문제예요.',
      '역수를 만들지 않고 그냥 곱했어요.',
      '1/4의 역수는 4인가요?',
    ],
  },
  {
    problemId: 'decimal-div-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'decimal-division',
    answer: '0.4',
    reasoning:
      '1.2÷0.3에서 12÷3=4인데 소수점을 한 자리 더 넣어서 0.4라고 했어요.',
    replies: [
      '소수의 나눗셈 문제예요.',
      '12÷3=4인데 0.4라고 했어요.',
      '소수점을 어디에 찍어야 하나요?',
    ],
  },
  {
    problemId: 'sci-sound-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'science-sound',
    answer: '진공',
    reasoning: '소리는 공기가 없어도 진공에서도 들릴 것 같아요.',
    replies: [
      '소리가 어떻게 귀까지 오는지 묻는 문제예요.',
      '진공에서도 소리가 들릴 것 같아요.',
      '공기가 소리를 전달한다는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'sci-state-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'science-state',
    answer: '물이 사라진다',
    reasoning: '물이 끓으면 없어져요.',
    replies: [
      '물이 끓을 때 변하는 모습을 묻는 문제예요.',
      '물이 끓으면 사라지는 것 같아요.',
      '수증기로 변한다는 생각은 못 했어요.',
    ],
  },
  {
    problemId: 'sci-magnet-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'science-magnet',
    answer: '서로 끌어당긴다',
    reasoning: '같은 극끼리 끌어당긴다고 생각했어요.',
    replies: [
      '자석의 같은 극끼리 가까이 했을 때를 묻는 문제예요.',
      '같은 극끼리 끌어당긴다고 생각했어요.',
      '밀어낸다는 걸 헷갈렸어요.',
    ],
  },
  {
    problemId: 'sci-electric-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'science-electricity',
    answer: '전선 한쪽만 전구에 연결한다',
    reasoning: '전선 한쪽만 연결해도 불이 켜질 것 같아요.',
    replies: [
      '전구에 불이 켜지는 연결 방법을 묻는 문제예요.',
      '전선 한쪽만 연결해도 켜질 것 같아요.',
      '전지의 두 극을 모두 연결해야 한다는 걸 몰랐어요.',
    ],
  },
  {
    problemId: 'sci-ecosystem-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'science-ecosystem',
    answer: '소비자',
    reasoning: '동물이 먹이 사슬의 시작이라고 생각했어요.',
    replies: [
      '먹이 사슬의 시작이 무엇인지 묻는 문제예요.',
      '동물이 먼저 먹이를 먹는다고 생각했어요.',
      '식물이 생산자라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'kor-vocab-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'korean-vocabulary',
    answer: '즐겁다',
    reasoning: '기쁘다와 즐겁다가 비슷해서 즐겁다를 골랐어요.',
    replies: [
      '기쁘다와 반대되는 말을 찾는 문제예요.',
      '기쁘다와 즐겁다가 비슷한 말이라고 생각했어요.',
      '슬프다는 반대말이라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'kor-spell-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'korean-spelling',
    answer: '되요',
    reasoning: '소리 나는 대로 되요라고 썼어요.',
    replies: [
      '안 ___요에 들어갈 말을 고르는 문제예요.',
      '소리 나는 대로 되요라고 썼어요.',
      '되어요로 바꾸어 확인해야 한다는 걸 몰랐어요.',
    ],
  },
  {
    problemId: 'kor-sentence-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'korean-sentence',
    answer: '책을',
    reasoning: '책을 읽는 사람이 동수라고 생각해서 책을을 주어로 골랐어요.',
    replies: [
      '문장에서 주어를 찾는 문제예요.',
      '책을 읽는 사람이 동수라서 책을이 주어인 줄 알았어요.',
      '주어는 동수라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'kor-reading-01',
    expectedErrorType: 'reading_error',
    expectedConcept: 'korean-reading',
    answer: '민지는 우산을 아주 좋아한다',
    reasoning: '우산이 나와서 민지가 우산을 좋아한다고 생각했어요.',
    replies: [
      '글의 중심 생각을 고르는 문제예요.',
      '우산이 나와서 우산을 좋아한다고 생각했어요.',
      '비가 와서 불편했다는 중심 생각을 놓쳤어요.',
    ],
  },
  {
    problemId: 'kor-honorific-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'korean-honorific',
    answer: '먹는다',
    reasoning: '할아버지께도 먹는다고 말해도 될 것 같아요.',
    replies: [
      '할아버지께 먹다를 높여 말하는 문제예요.',
      '먹는다고 말해도 높임이 되는 줄 알았어요.',
      '잡수시다를 써야 한다는 걸 몰랐어요.',
    ],
  },
  {
    problemId: 'soc-civics-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'social-civics',
    answer: '돈을 벌기 위해서만 있다',
    reasoning: '공공 기관은 돈을 버는 곳이라고 생각했어요.',
    replies: [
      '자료에서 공공 기관의 역할을 묻는 문제예요.',
      '공공 기관은 돈을 버는 곳이라고 생각했어요.',
      '누구나 함께 이용한다는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'soc-scale-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'social-geography',
    answer: '100m',
    reasoning: '1cm가 100m니까 2cm도 100m라고 생각했어요.',
    replies: [
      '지도에서 실제 거리를 구하는 문제예요.',
      '1cm가 100m니까 2cm도 100m라고 생각했어요.',
      '2cm는 2배라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'soc-history-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'social-history',
    answer: '전쟁에서 이기도록',
    reasoning: '세종대왕이 전쟁을 위해 훈민정음을 만들었다고 생각했어요.',
    replies: [
      '훈민정음을 만든 까닭을 묻는 문제예요.',
      '전쟁에서 이기려고 만들었다고 생각했어요.',
      '백성을 위한 글자라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'soc-data-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'social-data',
    answer: '봄',
    reasoning: '봄이 8명이라 가장 많다고 생각했어요.',
    replies: [
      '자료에서 가장 많은 계절을 찾는 문제예요.',
      '봄이 8명이라 가장 많다고 생각했어요.',
      '가을이 10명이라는 걸 놓쳤어요.',
    ],
  },
  {
    problemId: 'soc-trade-01',
    expectedErrorType: 'concept_gap',
    expectedConcept: 'social-economy',
    answer: '우리 동네에서만 산다',
    reasoning: '무역도 우리 동네에서 하는 거래라고 생각했어요.',
    replies: [
      '무역의 예를 고르는 문제예요.',
      '무역도 동네에서 하는 거래라고 생각했어요.',
      '나라 사이 거래라는 걸 놓쳤어요.',
    ],
  },
];

const onlyArg = process.argv.find((item) => item.startsWith('--only='))?.split('=')[1];
const only = onlyArg ? new Set(onlyArg.split(',').filter(Boolean)) : null;
const mode = process.argv.find((item) => item.startsWith('--mode='))?.split('=')[1] ?? 'both';
const labelSet =
  process.argv.find((item) => item.startsWith('--set='))?.split('=')[1] ?? 'all';
if (!['dev', 'teacher', 'all'].includes(labelSet)) {
  console.error('--set은 dev, teacher, all 중 하나여야 합니다.');
  process.exit(1);
}
const labelsArg = process.argv.find((item) => item.startsWith('--labels='))?.split('=').slice(1).join('=');
const noWrite = process.argv.includes('--no-write');
const debugRaw = process.argv.includes('--debug-raw');
const rejections = [];

function normalizedTeacherLabel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const scenarioId = typeof raw.scenarioId === 'string' ? raw.scenarioId : '';
  if (!scenarioId) return null;
  const scenario = evalSeed.TEACHER_EVAL_SCENARIOS.find((item) => item.id === scenarioId);
  const problemId =
    typeof raw.problemId === 'string' && raw.problemId ? raw.problemId : scenario?.problemId;
  if (!problemId) return null;
  const expectedErrorType =
    typeof raw.expectedErrorType === 'string'
      ? raw.expectedErrorType
      : typeof raw.errorType === 'string'
        ? raw.errorType
        : null;
  const expectedConcept =
    typeof raw.expectedConcept === 'string'
      ? raw.expectedConcept
      : typeof raw.conceptTag === 'string'
        ? raw.conceptTag
        : null;
  if (!expectedErrorType || !expectedConcept) return null;
  return {
    scenarioId,
    problemId,
    expectedErrorType,
    expectedConcept,
    answer: typeof raw.answer === 'string' ? raw.answer : scenario?.answer,
    reasoning: typeof raw.reasoning === 'string' ? raw.reasoning : scenario?.reasoning,
    replies: Array.isArray(raw.replies)
      ? raw.replies.filter((item) => typeof item === 'string')
      : scenario?.replies,
    labelSource: 'teacher',
    labeledBy: typeof raw.labeledBy === 'string' ? raw.labeledBy : null,
  };
}

function loadTeacherScenarios() {
  const rows = [];
  if (labelsArg) {
    const file = path.isAbsolute(labelsArg) ? labelsArg : path.join(root, labelsArg);
    if (!fs.existsSync(file)) {
      console.error(`교사 라벨 파일을 찾을 수 없습니다: ${labelsArg}`);
      process.exit(1);
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const labels = Array.isArray(parsed) ? parsed : Array.isArray(parsed.labels) ? parsed.labels : [];
    for (const item of labels) {
      const normalized = normalizedTeacherLabel(item);
      if (normalized) rows.push(normalized);
    }
    return rows;
  }

  const dbFile = path.join(root, '.data', 'mri.json');
  if (!fs.existsSync(dbFile)) return rows;
  try {
    const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    const labels = Array.isArray(db.evalLabels) ? db.evalLabels : [];
    const latest = new Map();
    for (const label of labels) {
      const previous = latest.get(label.scenarioId);
      if (!previous || String(label.labeledAt) > String(previous.labeledAt)) {
        latest.set(label.scenarioId, label);
      }
    }
    for (const item of latest.values()) {
      const normalized = normalizedTeacherLabel(item);
      if (normalized) rows.push(normalized);
    }
  } catch {
    return rows;
  }
  return rows;
}

const devScenarios = scenarios.map((scenario) => ({
  ...scenario,
  scenarioId: scenario.problemId,
  labelSource: 'dev',
}));
const teacherScenarios = loadTeacherScenarios();

const selectedScenarios = [
  ...(labelSet === 'teacher' ? [] : devScenarios),
  ...(labelSet === 'dev' ? [] : teacherScenarios),
].filter((scenario) => {
  if (!only) return true;
  return only.has(scenario.problemId) || only.has(scenario.scenarioId);
});

if (selectedScenarios.length === 0) {
  console.error(
    labelSet === 'teacher'
      ? '교사가 확정한 라벨이 없습니다. /teacher/pilot에서 라벨을 저장하거나 --labels 파일을 지정하세요.'
      : '선택한 시나리오가 없습니다.',
  );
  process.exit(1);
}

function findProblem(id) {
  const problem = seed.SEED_PROBLEMS.find((item) => item.id === id);
  const key = seed.SEED_ANSWER_KEYS[id];
  if (!problem || !key) throw new Error(`문제를 찾을 수 없습니다: ${id}`);
  return { problem, key };
}

function transcriptFor(replies) {
  return [
    { role: 'omi', text: '이 문제에서 무엇을 구해야 하는지 먼저 들려줄 수 있나요?' },
    ...replies.map((text) => ({ role: 'student', text })),
  ];
}

const rows = [];
for (const scenario of selectedScenarios) {
  const { problem, key } = findProblem(scenario.problemId);
  const analysis = engine.analyzeScan({
    problem,
    key,
    studentAnswer: scenario.answer,
    studentReasoning: scenario.reasoning,
    studentReplies: scenario.replies,
  });
  const draftDiagnosis = engine.buildDiagnosis(key, analysis);
  const draftPrescription = engine.buildPrescription(key, analysis);
  const draftReply = engine.buildNextQuestion({
    key,
    analysis,
    turnIndex: 2,
    lastReply: scenario.replies.at(-1),
    reasoning: scenario.reasoning,
  });
  const transcript = transcriptFor(scenario.replies);

  let replyResult = null;
  let replyMs = 0;
  if (mode !== 'diagnosis') {
    try {
      const started = performance.now();
      replyResult = await ai.polishOmiReply({
        problem,
        key,
        studentAnswer: scenario.answer,
        studentReasoning: scenario.reasoning,
        transcript,
        draft: draftReply,
        sessionId: `eval_${scenario.problemId}`,
        apiKey: process.env.GEMINI_API_KEY,
        onReject: debugRaw
          ? (info) => rejections.push({ problemId: scenario.problemId, ...info })
          : undefined,
      });
      replyMs = Math.round(performance.now() - started);
    } catch (error) {
      replyMs = -1;
      console.error(`[reply] ${scenario.problemId}`, error instanceof Error ? error.message : error);
    }
  }

  let diagnosisResult = null;
  let diagnosisMs = 0;
  if (mode !== 'reply') {
    try {
      const started = performance.now();
      diagnosisResult = await ai.classifyWithAi({
        problem,
        key,
        studentAnswer: scenario.answer,
        studentReasoning: scenario.reasoning,
        transcript,
        draftDiagnosis,
        draftPrescription,
        sessionId: `eval_${scenario.problemId}`,
        apiKey: process.env.GEMINI_API_KEY,
        onReject: debugRaw
          ? (info) => rejections.push({ problemId: scenario.problemId, ...info })
          : undefined,
      });
      diagnosisMs = Math.round(performance.now() - started);
    } catch (error) {
      diagnosisMs = -1;
      console.error(`[diagnosis] ${scenario.problemId}`, error instanceof Error ? error.message : error);
    }
  }

  const aiErrorType = diagnosisResult?.diagnosis.errorType ?? null;
  const aiConcept = diagnosisResult?.diagnosis.conceptTag ?? null;
  rows.push({
    scenarioId: scenario.scenarioId ?? scenario.problemId,
    labelSource: scenario.labelSource ?? 'dev',
    problemId: scenario.problemId,
    subject: problem.subject,
    unit: problem.unit,
    expectedErrorType: scenario.expectedErrorType,
    expectedConcept: scenario.expectedConcept,
    ruleErrorType: draftDiagnosis.errorType,
    ruleConcept: draftDiagnosis.conceptTag,
    ruleErrorMatch: draftDiagnosis.errorType === scenario.expectedErrorType,
    ruleConceptMatch: draftDiagnosis.conceptTag === scenario.expectedConcept,
    replyAccepted: Boolean(replyResult),
    replyFirstPass: Boolean(replyResult && !replyResult.meta.retried),
    replyRetried: Boolean(replyResult?.meta.retried),
    replyAttempts: replyResult?.meta.attempts ?? 0,
    replyMs,
    replyTokens: replyResult?.usage ?? null,
    replyMessage: replyResult?.reply.message ?? null,
    diagnosisAccepted: Boolean(diagnosisResult),
    diagnosisFirstPass: Boolean(diagnosisResult && !diagnosisResult.meta.retried),
    diagnosisRetried: Boolean(diagnosisResult?.meta.retried),
    diagnosisAttempts: diagnosisResult?.meta.attempts ?? 0,
    diagnosisMs,
    diagnosisTokens: diagnosisResult?.usage ?? null,
    aiErrorType,
    aiConcept,
    aiConfidence: diagnosisResult?.diagnosis.confidence ?? null,
    aiErrorMatch: aiErrorType === scenario.expectedErrorType,
    aiConceptMatch: aiConcept === scenario.expectedConcept,
  });
}

const acceptedReplyRows = rows.filter((row) => row.replyAccepted);
const acceptedDiagnosisRows = rows.filter((row) => row.diagnosisAccepted);
const totalInput = rows.reduce(
  (sum, row) => sum + (row.replyTokens?.inputTokens ?? 0) + (row.diagnosisTokens?.inputTokens ?? 0),
  0,
);
const totalOutput = rows.reduce(
  (sum, row) => sum + (row.replyTokens?.outputTokens ?? 0) + (row.diagnosisTokens?.outputTokens ?? 0),
  0,
);

function averageLatency(list) {
  const values = list
    .map((row) => row.diagnosisMs)
    .filter((value) => Number.isFinite(value) && value > 0);
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function averageReplyLatency(list) {
  const values = list
    .map((row) => row.replyMs)
    .filter((value) => Number.isFinite(value) && value > 0);
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function summarize(list) {
  const replies = list.filter((row) => row.replyAccepted);
  const diagnoses = list.filter((row) => row.diagnosisAccepted);
  return {
    scenarios: list.length,
    acceptedReplies: replies.length,
    acceptedDiagnoses: diagnoses.length,
    replyFirstPass: replies.filter((row) => row.replyFirstPass).length,
    diagnosisFirstPass: diagnoses.filter((row) => row.diagnosisFirstPass).length,
    aiErrorTypeMatches: diagnoses.filter((row) => row.aiErrorMatch).length,
    aiConceptMatches: diagnoses.filter((row) => row.aiConceptMatch).length,
    ruleErrorTypeMatches: list.filter((row) => row.ruleErrorMatch).length,
    ruleConceptMatches: list.filter((row) => row.ruleConceptMatch).length,
    replyAvgMs: averageReplyLatency(list),
    diagnosisAvgMs: averageLatency(list),
    inputTokens: list.reduce(
      (sum, row) =>
        sum + (row.replyTokens?.inputTokens ?? 0) + (row.diagnosisTokens?.inputTokens ?? 0),
      0,
    ),
    outputTokens: list.reduce(
      (sum, row) =>
        sum + (row.replyTokens?.outputTokens ?? 0) + (row.diagnosisTokens?.outputTokens ?? 0),
      0,
    ),
  };
}

const bySubject = Object.fromEntries(
  ['math', 'science', 'korean', 'social'].map((subject) => [
    subject,
    summarize(rows.filter((row) => row.subject === subject)),
  ]),
);
const byLabelSource = Object.fromEntries(
  ['dev', 'teacher'].map((source) => [
    source,
    summarize(rows.filter((row) => row.labelSource === source)),
  ]),
);
const confidenceBands = [
  { band: 'high', label: '높음 (0.8 이상)', min: 0.8 },
  { band: 'medium', label: '보통 (0.6~0.79)', min: 0.6 },
  { band: 'low', label: '낮음 (0.6 미만)', min: 0 },
];
const byConfidence = Object.fromEntries(
  confidenceBands.map((item) => {
    const bandRows = rows.filter(
      (row) =>
        row.diagnosisAccepted &&
        typeof row.aiConfidence === 'number' &&
        row.aiConfidence >= item.min &&
        (item.band === 'high' || row.aiConfidence < (item.band === 'medium' ? 0.8 : 0.6)),
    );
    return [
      item.band,
      {
        label: item.label,
        scenarios: bandRows.length,
        aiErrorTypeMatches: bandRows.filter((row) => row.aiErrorMatch).length,
        aiConceptMatches: bandRows.filter((row) => row.aiConceptMatch).length,
      },
    ];
  }),
);

const report = {
  generatedAt: new Date().toISOString(),
  model: ai.aiModel(),
  mode,
  labelSet,
  teacherLabelCount: teacherScenarios.length,
  scenarios: rows.length,
  acceptedReplies: acceptedReplyRows.length,
  acceptedDiagnoses: acceptedDiagnosisRows.length,
  replyFirstPass: acceptedReplyRows.filter((row) => row.replyFirstPass).length,
  diagnosisFirstPass: acceptedDiagnosisRows.filter((row) => row.diagnosisFirstPass).length,
  replyRetried: acceptedReplyRows.filter((row) => row.replyRetried).length,
  diagnosisRetried: acceptedDiagnosisRows.filter((row) => row.diagnosisRetried).length,
  aiErrorTypeMatches: acceptedDiagnosisRows.filter((row) => row.aiErrorMatch).length,
  aiConceptMatches: acceptedDiagnosisRows.filter((row) => row.aiConceptMatch).length,
  ruleErrorTypeMatches: rows.filter((row) => row.ruleErrorMatch).length,
  ruleConceptMatches: rows.filter((row) => row.ruleConceptMatch).length,
  totalInput,
  totalOutput,
  bySubject,
  byLabelSource,
  byConfidence,
  rows,
};

const outDir = path.join(root, 'docs');
const outFile = path.join(outDir, 'AI_EVAL_RESULTS.json');
if (!noWrite) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
}

console.log(JSON.stringify({
  model: report.model,
  labelSet: report.labelSet,
  teacherLabelCount: report.teacherLabelCount,
  scenarios: report.scenarios,
  acceptedReplies: report.acceptedReplies,
  acceptedDiagnoses: report.acceptedDiagnoses,
  replyFirstPass: report.replyFirstPass,
  diagnosisFirstPass: report.diagnosisFirstPass,
  replyRetried: report.replyRetried,
  diagnosisRetried: report.diagnosisRetried,
  aiErrorTypeMatches: report.aiErrorTypeMatches,
  aiConceptMatches: report.aiConceptMatches,
  ruleErrorTypeMatches: report.ruleErrorTypeMatches,
  ruleConceptMatches: report.ruleConceptMatches,
  totalInput: report.totalInput,
  totalOutput: report.totalOutput,
  bySubject: Object.fromEntries(
    Object.entries(bySubject).map(([subject, stats]) => [
      subject,
      {
        scenarios: stats.scenarios,
        acceptedDiagnoses: stats.acceptedDiagnoses,
        aiErrorTypeMatches: stats.aiErrorTypeMatches,
        aiConceptMatches: stats.aiConceptMatches,
        diagnosisAvgMs: stats.diagnosisAvgMs,
        inputTokens: stats.inputTokens,
        outputTokens: stats.outputTokens,
      },
    ]),
  ),
  byLabelSource: Object.fromEntries(
    Object.entries(byLabelSource).map(([source, stats]) => [
      source,
      {
        scenarios: stats.scenarios,
        acceptedDiagnoses: stats.acceptedDiagnoses,
        aiErrorTypeMatches: stats.aiErrorTypeMatches,
        aiConceptMatches: stats.aiConceptMatches,
      },
    ]),
  ),
  byConfidence,
  rows: rows.map((row) => ({
    scenario: row.scenarioId,
    labelSource: row.labelSource,
    problem: row.problemId,
    subject: row.subject,
    reply: row.replyAccepted ? (row.replyRetried ? 'accepted(retry)' : 'accepted') : 'fallback',
    replyMs: row.replyMs,
    diagnosis: row.diagnosisAccepted
      ? row.diagnosisRetried
        ? 'accepted(retry)'
        : 'accepted'
      : 'fallback',
    diagnosisMs: row.diagnosisMs,
    expected: `${row.expectedErrorType}/${row.expectedConcept}`,
    rule: `${row.ruleErrorType}/${row.ruleConcept}`,
    ai: row.aiErrorType ? `${row.aiErrorType}/${row.aiConcept}` : null,
    aiErrorMatch: row.aiErrorMatch,
    aiConceptMatch: row.aiConceptMatch,
  })),
}, null, 2));
if (debugRaw) {
  const debugFile = path.join('/tmp', 'ai-eval-rejections.json');
  fs.writeFileSync(debugFile, JSON.stringify(rejections, null, 2));
  console.log(`거부 원문(로컬 전용): ${debugFile}`);
}
console.log(noWrite ? '결과 파일을 쓰지 않았습니다.' : `저장: ${path.relative(root, outFile)}`);
