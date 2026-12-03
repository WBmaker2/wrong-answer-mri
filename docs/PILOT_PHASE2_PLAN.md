# 파일럿 2단계 구현 계획 — 교사 라벨 평가 · 과목별 측정 · 이미지 자료

> 작성일: 2026-12-03
> 대상: 생각 MRI 연구소 `0.3.0`
> 목표: 교사가 확인한 라벨을 평가의 기준으로 삼고, 실제 학급 파일럿의 AI 품질·지연·비용을 과목별로 측정하며, 이미지 자료 문제를 안전하게 운영한다.

## 구현 상태 (2026-12-03)

- [x] 과학·국어·사회 교사 라벨 평가 시나리오 30개
- [x] `/teacher/pilot` 교사 라벨 확정 화면과 JSON 내보내기
- [x] `npm run ai:eval -- --set=teacher` 및 `--labels` 지원
- [x] 과목별 AI-교사 라벨 일치율·폴백·지연·토큰·예상 비용 분석
- [x] 신뢰도 보정·교사 라벨별 일치·오류 유형 혼동 분석
- [x] 미확정만 보기·다음 미확정 이동 라벨 검토 UX
- [x] 스캔별 AI 진단 출처와 폴백 사유 기록
- [x] 이미지 업로드(로컬 저장소 + Firebase Storage)와 미리보기
- [x] 이미지 자료 문제 6개, 문제 은행 62개
- [x] 이미지 URL·형식·크기 검증과 Storage 규칙
- [x] AI 하루 호출·토큰·월 예산 한도와 규칙 기반 자동 전환
- [x] 문제 은행 JSON 내보내기·가져오기(초안 저장)
- [x] 이미지 고아 파일 dry-run·확인 삭제·선택적 자동 정리
- [x] 자동 테스트 68개, Functions 빌드·Vite 빌드 확인
- [ ] 실제 교사가 30개 라벨 확정 후 교사 라벨 평가 실행
- [ ] 실제 학급 파일럿 데이터로 과목별 비율 확인
- [ ] 토큰 단가 설정 후 예상 비용 확인

## 1. 배경

현재 `0.2.0`은 수학 20개와 과학·국어·사회 각 5개, 총 35개 시나리오를 개발자가 정한 예상 라벨로 평가합니다. 실제 교사가 독립적으로 라벨링한 데이터가 아니므로 다음 한계가 있습니다.

- AI 라벨이 정답인지 판단하는 기준이 개발자 가설에 머뭅니다.
- 실제 학급에서 교사가 라벨을 수정한 비율과 AI 일치율을 같은 화면에서 볼 수 없습니다.
- 질문·진단의 지연과 토큰 사용량이 과목별로 분리되지 않습니다.
- 문제 자료가 글 또는 외부 https 이미지 URL뿐이라 교사가 직접 촬영·제작한 자료를 올리기 어렵습니다.

이번 단계는 위 네 가지를 한 번에 해결합니다.

## 2. 작업 범위

### 2.1 교사 라벨 평가 세트 (과학·국어·사회)

- 과학·국어·사회 각 10개, 총 30개의 평가 시나리오를 추가합니다.
- 각 시나리오에는 문제, 학생 답, 학생 풀이, 스캔 대화, 교사가 검토할 제안 라벨을 넣습니다.
- 교사는 새 화면 `/teacher/pilot`의 **교사 라벨 평가** 탭에서 시나리오별 최종 오류 유형·개념 태그를 확인·수정·저장합니다.
- 교사 라벨은 `evalLabels`에 저장하고, `confirmed` 상태만 평가 기준으로 사용합니다.
- `npm run ai:eval`은 개발자 라벨 세트와 교사 라벨 세트를 함께 실행할 수 있습니다.
  - `--set=dev` : 기존 개발자 라벨
  - `--set=teacher` : 교사가 확정한 라벨
  - `--set=all` : 둘 다(기본값)
  - `--labels=<json>` : 배포 환경에서 내려받은 교사 라벨 JSON 사용
- 교사 라벨이 하나도 없으면 개발자 세트만 실행하고, 결과에 `teacherLabels: 0`을 남깁니다.

### 2.2 실제 학급 파일럿 측정

교사 화면 `/teacher/pilot`의 **파일럿 분석** 탭에서 다음을 과목별로 봅니다.

- 스캔 수, 진단 완료 수, 교사 라벨 수
- AI 진단이 적용된 스캔 수와 규칙 기반 폴백 수
- AI 라벨 vs 교사 라벨
  - 오류 유형 일치율
  - 개념 태그 일치율
  - 둘 다 일치하는 정확 일치율
  - 교사가 AI 라벨을 바꾼 비율
- 질문(`scan.reply`)·진단(`scan.finish`) 평균 지연
- 입력·출력 토큰과 예상 비용(단가 설정 시)
- AI 라벨 → 교사 라벨 수정 빈도 상위 목록
- 전체 요약과 과목별 표, CSV 내려받기
- 실제 측정에서는 체험용 예시 스캔을 기본 제외하고, 필요할 때만 화면에서 포함

측정을 위해 다음 필드를 추가합니다.

- `DiagnosticSession.diagnosisSource: 'ai' | 'rules'`
- `DiagnosticSession.aiFallbackReason?: string`
- `AiUsageRecord.subject`, `classroomCode`, `outcome`, `totalLatencyMs`, `sessionId`
- AI 호출 래퍼의 `onAttempt` 콜백: 성공·거절·재시도 모든 호출의 토큰과 지연을 기록

비용은 `OPENCODE_INPUT_COST_PER_MTOK`, `OPENCODE_OUTPUT_COST_PER_MTOK`(USD/100만 토큰)로 계산합니다. 단가가 비어 있으면 토큰만 보여 주고 비용은 `—`로 표시합니다.

### 2.3 이미지 업로드 저장소와 이미지 자료 문제

- 교사 문제 편집기에 **이미지 업로드**를 추가합니다.
  - PNG·JPEG·WebP만 허용
  - 브라우저에서 긴 변 1600px, 1.2MB 이하로 자동 축소
  - 업로드 즉시 미리보기
- 저장소는 실행 환경에 따라 나눕니다.
  - 로컬: `.data/uploads/`에 저장하고 `/api/uploads/<id>`로 제공
  - 배포: Firebase Storage `problem-media/`에 저장하고 다운로드 토큰 URL 사용
- 직접 만든 이미지 자료 문제 6개를 추가합니다.
  - 과학 2개: 식물 관찰, 달의 모양
  - 국어 2개: 안내문 읽기, 문장 카드
  - 사회 2개: 지도 축척, 계절 그래프
- 정적 예시 이미지는 `public/materials/*.svg`로 넣고, 시드 문제에서는 `/materials/...` 상대 경로를 사용합니다.
- 이미지 URL 허용 범위
  - `https://`
  - `/api/uploads/...`
  - `/materials/...`
  - `javascript:`, `data:`, `file:`, `..` 경로는 차단

### 2.4 교사 수정 라벨과 AI 라벨 일치율 분석

- 교사가 스캔 상세에서 저장한 `teacherOverride`를 최종 라벨로 간주합니다.
- AI 진단이 실제로 적용된 스캔만 AI 라벨 비교 대상에 넣습니다.
- 규칙 기반 폴백 스캔은 별도 기준선으로 집계합니다.
- 기존 `교사 수정률`은 "라벨이 실제로 달라진 비율"로 바로잡습니다.
- 과목별·전체 일치율과 수정 빈도를 API와 화면에 제공합니다.

## 3. 데이터 모델

### 3.1 평가 시나리오

```ts
interface EvalScenario {
  id: string;
  problemId: string;
  subject: 'science' | 'korean' | 'social';
  grade: 3 | 4 | 5 | 6;
  unit: string;
  prompt: string;
  answer: string;
  reasoning: string;
  replies: string[];
  proposedErrorType: ErrorType;
  proposedConceptTag: string;
  note?: string;
}
```

### 3.2 교사 라벨

```ts
interface TeacherEvalLabel {
  scenarioId: string;
  errorType: ErrorType;
  conceptTag: string;
  note: string;
  labeledBy: string;
  labeledAt: string;
  status: 'confirmed';
}
```

`Database.evalLabels: TeacherEvalLabel[]`에 저장합니다. Firestore에서는 `evalLabels` 컬렉션을 사용합니다.

### 3.3 AI 사용 기록

```ts
interface AiUsageRecord {
  id: string;
  date: string;
  uid: string;
  role: 'student' | 'teacher';
  task: 'scan.reply' | 'scan.finish' | string;
  subject?: Subject;
  classroomCode?: string;
  sessionId?: string;
  outcome: 'accepted' | 'rejected';
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalLatencyMs: number;
  createdAt: string;
}
```

### 3.4 세션 진단 출처

```ts
interface DiagnosticSession {
  diagnosisSource?: 'ai' | 'rules';
  aiFallbackReason?: string;
}
```

## 4. API

| 메서드 | 경로 | 역할 |
|---|---|---|
| `GET` | `/api/teacher/pilot` | 과목별 파일럿 분석 + 교사 라벨 진행률(예시 스캔 기본 제외) |
| `GET` | `/api/teacher/pilot.csv` | 과목별 요약 CSV |
| `GET` | `/api/teacher/eval` | 30개 시나리오 + 교사 라벨 |
| `POST` | `/api/teacher/eval/labels` | 교사 라벨 저장·수정 |
| `DELETE` | `/api/teacher/eval/labels/:scenarioId` | 교사 라벨 초기화 |
| `GET` | `/api/teacher/eval/export` | 교사 라벨 평가 JSON 내려받기 |
| `POST` | `/api/teacher/uploads` | 이미지 업로드 |
| `GET` | `/api/uploads/:name` | 로컬 이미지 제공 |

모든 교사 API는 기존 교사 토큰과 학급 소유권 검사를 사용합니다. 업로드 본문은 최대 6MB, 디코딩 후 이미지는 최대 3MB로 제한합니다.

## 5. 화면

### `/teacher/pilot`

- 탭 1: 파일럿 분석
  - 전체 KPI 4개(교사 라벨 수, AI 정확 일치율, 평균 진단 지연, 예상 비용)
  - 과목별 표
  - 수정 빈도 상위
  - CSV 버튼
- 탭 2: 교사 라벨 평가
  - 과목 필터, 진행률
  - 시나리오 카드: 문제·학생 답·풀이·대화
  - 오류 유형·개념 태그 선택, 메모, 저장
  - JSON 내보내기
- 접근성: 탭은 `role="tablist"`, 키보드 이동, 상태는 텍스트로 표시

### `/teacher/problems/:id`

- 이미지 파일 선택·업로드·교체·삭제
- 업로드 중 상태와 오류 안내
- 미리보기와 대체 텍스트

## 6. AI 평가 CLI

```bash
npm run ai:eval                         # 개발자 + 교사 라벨
npm run ai:eval -- --set=teacher        # 교사 라벨만
npm run ai:eval -- --labels=teacher-labels.json
```

결과 `docs/AI_EVAL_RESULTS.json`에 다음을 추가합니다.

- `labelSet`: `dev | teacher | all`
- `teacherLabelCount`
- `bySubject`: 과목별 통과·일치·지연·토큰
- `byLabelSource`: 개발자/교사 라벨별 집계

## 7. 테스트

- 문제 은행 62개, 새 이미지 문제 6개의 답안 키·미디어 URL 검증
- 교사 라벨 시나리오 30개, 문제 ID·과목·개념 태그 정합성
- 분석 집계
  - AI 적용 스캔만 AI 일치율에 포함
  - 규칙 기반 폴백 분리
  - 과목별 지연·토큰·비용 계산
  - 라벨이 바뀐 경우만 수정률에 포함
- API
  - 교사 라벨 저장·초기화·내보내기
  - 이미지 업로드 권한·형식·크기·URL 검증
  - 허용하지 않는 이미지 URL 차단
- 기존 테스트 46개 유지 + 신규 테스트

## 8. 운영 순서

1. 교사가 `/teacher/pilot`에서 30개 시나리오 라벨을 확인한다.
2. JSON을 내려받아 `npm run ai:eval -- --labels=... --set=teacher`를 실행한다.
3. 실제 학급에서 스캔을 진행한다.
4. 교사가 스캔 상세에서 최종 라벨을 저장한다.
5. `/teacher/pilot`에서 과목별 일치율·지연·비용을 확인한다.
6. 단가를 설정했다면 예상 비용을 함께 본다.
7. 이미지 문제를 만들 때는 개인정보가 없는 자료만 올린다.

## 9. 제외 범위

- 풀이 사진 OCR·음성 입력
- 이미지 안의 글자를 AI가 직접 읽는 기능
- 학급별 자동 A/B 테스트
- 결제·청구 연동
- 교사 라벨의 다중 교사 합의(Cohen's kappa) 계산
