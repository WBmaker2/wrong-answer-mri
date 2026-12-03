import type { ErrorType, Subject } from './contracts';

export interface ErrorTypeMeta {
  label: string;
  shortLabel: string;
  studentLabel: string;
  description: string;
  icon: string;
  gradeMin: 3 | 4 | 5 | 6;
}

export const ERROR_TYPES: Record<ErrorType, ErrorTypeMeta> = {
  concept_gap: {
    label: '개념 이해 부족',
    shortLabel: '개념',
    studentLabel: '개념의 연결',
    description: '핵심 개념을 다르게 알고 있어요.',
    icon: 'layers',
    gradeMin: 4,
  },
  procedure_error: {
    label: '절차 오류',
    shortLabel: '절차',
    studentLabel: '풀이 순서',
    description: '순서나 방법을 잘못 적용했어요.',
    icon: 'route',
    gradeMin: 5,
  },
  calculation_error: {
    label: '계산 실수',
    shortLabel: '계산',
    studentLabel: '계산의 마무리',
    description: '방법은 맞지만 계산이 어긋났어요.',
    icon: 'calculator',
    gradeMin: 4,
  },
  reading_error: {
    label: '문제 이해 오류',
    shortLabel: '독해',
    studentLabel: '문제 읽기',
    description: '구해야 할 것을 다르게 읽었어요.',
    icon: 'book',
    gradeMin: 5,
  },
  prerequisite_gap: {
    label: '선수 개념 부족',
    shortLabel: '선수',
    studentLabel: '아래층 개념',
    description: '아래층 개념이 먼저 필요해요.',
    icon: 'stairs',
    gradeMin: 6,
  },
  careless_error: {
    label: '부주의',
    shortLabel: '부주의',
    studentLabel: '한 번의 미끄러짐',
    description: '단위·부호·옮겨 쓰기에서 미끄러졌어요.',
    icon: 'alert',
    gradeMin: 4,
  },
  transfer_error: {
    label: '전이 실패',
    shortLabel: '전이',
    studentLabel: '새 상황 적용',
    description: '개념은 알지만 새 상황에 못 써요.',
    icon: 'shuffle',
    gradeMin: 6,
  },
  fragile_understanding: {
    label: '설명 확인 필요',
    shortLabel: '설명',
    studentLabel: '설명의 연결',
    description: '답은 맞았지만 설명을 더 확인해요.',
    icon: 'spark',
    gradeMin: 4,
  },
};

export const ERROR_ORDER: ErrorType[] = [
  'concept_gap',
  'procedure_error',
  'calculation_error',
  'reading_error',
  'prerequisite_gap',
  'careless_error',
  'transfer_error',
];

export const ALL_ERROR_ORDER: ErrorType[] = [...ERROR_ORDER, 'fragile_understanding'];

export const SUBJECTS: Record<Subject, { label: string; description: string }> = {
  math: {
    label: '수학',
    description: '수와 연산, 도형, 측정',
  },
  science: {
    label: '과학',
    description: '물질, 생명, 에너지, 지구',
  },
  korean: {
    label: '국어',
    description: '문법, 읽기, 어휘',
  },
  social: {
    label: '사회',
    description: '지리, 역사, 경제, 공동체',
  },
};

export function subjectLabel(subject: Subject): string {
  return SUBJECTS[subject]?.label ?? subject;
}

export function subjectForConceptTag(tag: string): Subject | null {
  if (!(tag in CONCEPTS)) return null;
  if (tag.startsWith('science-')) return 'science';
  if (tag.startsWith('korean-')) return 'korean';
  if (tag.startsWith('social-')) return 'social';
  return 'math';
}

export function conceptEntriesForSubject(subject: Subject): Array<[string, string]> {
  return Object.entries(CONCEPTS).filter(([tag]) => subjectForConceptTag(tag) === subject);
}

export const CONCEPTS: Record<string, string> = {
  'fraction-meaning': '분수의 의미',
  'fraction-compare': '분수의 크기 비교',
  'fraction-add-same': '분모가 같은 분수의 덧셈',
  'fraction-add-diff': '분모가 다른 분수의 덧셈',
  'fraction-sub': '분수의 뺄셈',
  'fraction-of-quantity': '전체의 분수만큼 구하기',
  'fraction-division': '분수의 나눗셈',
  'multiplication': '곱셈',
  'division': '나눗셈',
  'length': '길이 재기',
  'time': '시간 계산',
  'decimal-meaning': '소수의 의미',
  'decimal-place-value': '소수의 자릿값',
  'decimal-compare': '소수의 크기 비교',
  'decimal-add': '소수의 덧셈',
  'decimal-sub': '소수의 뺄셈',
  'decimal-mult': '소수의 곱셈',
  'decimal-division': '소수의 나눗셈',
  'word-problem': '문장제 이해',
  'perimeter': '도형의 둘레',
  'area': '도형의 넓이',
  'average': '평균',
  'ratio': '비와 비율',
  'speed': '속력',
  'science-sound': '소리의 성질',
  'science-animal': '동물의 생활',
  'science-state': '물의 상태 변화',
  'science-magnet': '자석의 이용',
  'science-electricity': '전기의 이용',
  'science-plant': '식물의 생활',
  'science-dissolve': '용해와 용액',
  'science-light': '빛의 이용',
  'science-ecosystem': '생태계와 환경',
  'science-earth': '지구와 달',
  'korean-vocabulary': '어휘',
  'korean-spelling': '맞춤법',
  'korean-sentence': '문장 성분',
  'korean-honorific': '높임 표현',
  'korean-reading': '읽기·중심 생각',
  'social-geography': '지리',
  'social-history': '역사',
  'social-economy': '경제',
  'social-civics': '공동체와 시민',
  'social-data': '자료 해석',
};

export function conceptLabel(tag: string): string {
  return CONCEPTS[tag] ?? tag;
}

export function errorLabel(type: ErrorType): string {
  return ERROR_TYPES[type]?.label ?? type;
}

export function studentErrorLabel(type: ErrorType): string {
  return ERROR_TYPES[type]?.studentLabel ?? type;
}

export function confidenceBand(confidence: number): {
  key: 'high' | 'medium' | 'low';
  label: string;
  studentLabel: string;
} {
  if (confidence >= 0.8) return { key: 'high', label: '높음', studentLabel: '오미가 찾은 원인' };
  if (confidence >= 0.6) return { key: 'medium', label: '보통', studentLabel: '가능성이 높은 원인' };
  return { key: 'low', label: '낮음', studentLabel: '추가 확인이 필요한 부분' };
}

export function gradeMode(grade: 3 | 4 | 5 | 6): {
  name: string;
  questions: string;
  depth: string;
} {
  if (grade === 3 || grade === 4) {
    return { name: '기본 스캔', questions: '2~3개', depth: '개념 · 계산 · 부주의' };
  }
  if (grade === 5) return { name: '정밀 스캔', questions: '3개', depth: '절차 · 독해까지' };
  return { name: '심층 스캔', questions: '3~4개', depth: '선수 개념 · 전이까지' };
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    intake: '입력 중',
    scanning: '스캔 중',
    diagnosed: '원인 발견',
    prescribed: '처방 준비',
    retest: '회복 확인 중',
    recovered: '회복',
    report: '리포트 완료',
    paused: '잠시 멈춤',
  };
  return labels[status] ?? status;
}
