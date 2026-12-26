# 생각 MRI 연구소 · 오답 MRI

틀린 답이 아니라, **틀린 생각**을 찾는 초등 3~6학년 수학·과학·국어·사회 오답 진단 웹앱입니다. 학생이 자기 답과 풀이를 들려주면, 오미가 3~4개의 질문으로 사고 과정을 스캔하고 **7겹 MRI 리포트 · 한 조각 처방 · 유사문제 회복 확인**까지 안내합니다.

- 배포 주소: <https://wrong-answer-mri-wbmaker2.web.app>
- 설계 문서: [`docs/DESIGN.md`](docs/DESIGN.md)
- Firebase 배포 가이드: [`docs/FIREBASE_DEPLOY.md`](docs/FIREBASE_DEPLOY.md)
- AI 키 입력 가이드: [`docs/AI_SETUP.md`](docs/AI_SETUP.md)
- AI 평가 결과: [`docs/AI_EVAL.md`](docs/AI_EVAL.md)
- 이미지 정리 계획: [`docs/IMAGE_CLEANUP_PLAN.md`](docs/IMAGE_CLEANUP_PLAN.md)
- 과목 확장 제안: [`docs/SUBJECT_EXPANSION.md`](docs/SUBJECT_EXPANSION.md)
- 파일럿 2단계 계획: [`docs/PILOT_PHASE2_PLAN.md`](docs/PILOT_PHASE2_PLAN.md)
- 업데이트 내역: [`docs/UPDATELOG.md`](docs/UPDATELOG.md)
- 변경 기록: [`CHANGELOG.md`](CHANGELOG.md)
- 버전: `0.4.2` (로그인 팝업 제미나이 API key 연결 확인 추가)

## 지금 동작하는 것

### 학생

- 학급 코드와 별명으로 입장합니다. 실명은 필요 없어요. (배포 환경은 Firebase 익명 로그인)
- 선생님이 배정한 문제를 고르고, 내 답과 풀이를 입력합니다.
- 오미의 3~4개 질문에 답하며 생각을 스캔합니다.
  - 질문 1개씩, 두 문장 이내
  - 정답을 먼저 말하지 않음
  - “정답 알려줘”를 누르면 스캔 뒤에 함께 보자고 안내
  - “모르겠어요”가 반복되면 선수 개념 질문으로 낮춤
  - 힘들어하는 표현이 나오면 스캔을 멈추고 교사에게 알림
- 7겹 MRI 리포트를 확인합니다.
  - 표면 · 과정 · 원인 · 근거 · 처방 · 재검사 · 기록
  - 학생용 표현: “끊긴 부분”, “오미가 찾은 근거”, “한 조각 처방”
  - 교사가 라벨을 확인·수정하면 그 결과와 메모가 리포트에 반영됨
- 유사문제로 회복을 확인합니다.
  - 정답 → 회복 스탬프
  - 오답 → 한 번 더, 두 번 연속 오답 → 교사 확인
- 오류 유형 배지와 내 기록을 봅니다. 점수·학급 순위는 만들지 않습니다.

### 교사

- 배포 환경은 `/login`의 **제미나이 API key 입력** 버튼으로 들어갑니다. 버튼을 누르면 오버레이 팝업이 열리고, AI Studio 발급 페이지 링크와 키 입력 안내를 보여 줍니다. (로컬은 교사 확인 코드도 사용할 수 있어요.)
- 학급 대시보드
  - 스캔 완료율 · 회복률 · 평균 신뢰도 · 교사 수정률 · 확인 필요
  - 개념 × 오류 유형 히트맵
  - 오류 유형 분포와 다음 수업 단서
- 문제 은행 62개 (수학 26 + 과학 12 + 국어 12 + 사회 12)
  - 과학 파일럿: 소리·동물·물의 상태·자석·전기·식물·용해·빛·생태계·지구와 달
  - 국어 파일럿: 어휘·맞춤법·문장 성분·높임 표현·읽기
  - 사회 파일럿: 지리·역사·경제·공동체·자료 해석, 자료/이미지 필드
  - 이미지 자료 6개: 식물 관찰, 달의 모양, 도서관 안내문, 문장 카드, 축척 지도, 계절 그래프
  - 학생·교사 화면에서 과목 필터, 문제 편집기에서 과목 선택
  - 문제·정답·풀이·오개념·유사문제 편집
  - PNG·JPEG·WebP 이미지 업로드와 미리보기(로컬은 `.data/uploads`, 배포는 Firebase Storage)
  - 문제 은행 JSON 내보내기·가져오기(가져온 문제는 초안으로 저장)
  - 사용하지 않는 이미지 dry-run 확인과 확인 후 정리
  - 새 문제 만들기, 복제, 공개/초안 전환, 학급 배정
- 파일럿 분석 `/teacher/pilot`
  - 과목별 AI 라벨 vs 교사 라벨 일치율(오류 유형·개념·정확 일치)  - 실제 측정에서는 예시 스캔을 기본 제외하고, 필요하면 화면에서 포함
  - AI 적용·규칙 폴백 분리, 교사 수정 건수
  - 질문·진단 평균 지연, 입력·출력 토큰, 단가 설정 시 예상 비용
  - AI 하루 호출·토큰·월 예산 한도와 도달 시 규칙 기반 자동 전환
  - AI 라벨 → 교사 라벨 수정 빈도, CSV 내려받기
  - 신뢰도 보정(높음·보통·낮음), 교사 라벨별 AI 일치, 오류 유형 혼동
  - 과학·국어·사회 30개 교사 라벨 평가 세트와 JSON 내보내기
  - 미확정만 보기·다음 미확정 이동으로 라벨 검토 집중
- 학생 스캔
  - 스캔 목록, 상태·오류·확인 필요 필터
  - AI 진단, 신뢰도, 근거 인용, 선수 개념 확인
  - AI 진단 적용 여부와 규칙 폴백 사유 표시
  - 교사 라벨 수정과 메모
  - 답안 키 확인(교사만)
  - 스캔·리포트 삭제
- 학생 기록, 오류 분포, 배지, 스캔 이력
- 학급별 CSV 내보내기
- 설정 > 이미지 자료: 사용하지 않는 이미지 dry-run 확인과 확인 후 정리
- 학급 필터(교사실 안에서 유지)
- 업데이트 내역 모달

### 공통

- 글자 크기 100 / 115 / 130%
- 모바일·태블릿·데스크톱 반응형
- 인쇄용 MRI 리포트
- `prefers-reduced-motion` 대응
- 키보드 포커스, 건너뛰기 링크, `aria-live` 스캔 질문

### 배포 모드 (0.3.0)

- Firebase Hosting + Functions v2(`asia-northeast3`) + Firestore + Firebase Auth + Storage
- 교사: Gemini API key(BYOK) 입력 로그인 + 오버레이 안내 팝업
- 학생: 익명 로그인 + 학급 코드
- 문제 이미지는 Firebase Storage `problem-media/`에 저장하고, 교사 API만 업로드합니다.
- 배포 후 `/api/health`의 `imageUpload: true`, `uploadStorage: firebase-storage`를 확인합니다.
- 배포 환경에서는 교사 확인 코드와 체험 학생 입장이 자동으로 닫힙니다.
- Firestore 클라이언트 직접 접근은 규칙으로 모두 거부하고, Functions의 Admin SDK만 사용합니다.
- App Check(reCAPTCHA Enterprise)를 현재 **강제 적용** 중입니다. `/api/health`의 `appCheck`가 `true`입니다.
- 매일 03:00(서울)에 만료 토큰과 30일 지난 스캔·리포트, 90일 지난 감사 로그를 정리합니다.
- 교사 이메일로 학급·문제 62개를 넣는 Firestore 시드 스크립트가 있습니다.
- 현재 배포: <https://wrong-answer-mri-wbmaker2.web.app> (0.4.2, 2026-12-20)
- AI: 교사별 BYOK Gemini 3.5 Flash-Lite. 교사가 설정 화면에서 자기 Gemini API 키를 연결하면 그 학급 스캔에 AI가 적용되고, 키가 없으면 규칙 기반으로 동작합니다.
- 교사 입장: `/login`에서 **제미나이 API key 입력** → 오버레이 팝업에서 키 입력(또는 AI Studio 발급 페이지로 이동)
- 배포 모드에서는 학급 코드 목록을 공개하지 않습니다. 코드는 선생님이 직접 나눠 줍니다.
- 배포 확인용 학생·스캔은 정리했습니다. 현재 학생 0명, 스캔 0건에서 파일럿을 시작합니다.
- 자세한 절차: [`docs/FIREBASE_DEPLOY.md`](docs/FIREBASE_DEPLOY.md)

## 빠른 시작

```bash
npm install
npm run dev
```

- 기본 주소: <http://localhost:5173>
- 5173 포트가 사용 중이면 Vite가 5174로 실행합니다. 터미널에 표시된 주소를 사용하세요.
- API는 Vite 개발 서버의 `/api/**` 미들웨어로 함께 실행됩니다.

```bash
npm run build            # 타입 검사 + 프로덕션 빌드
npm run preview          # 빌드 결과 + 로컬 API 미리보기
npm test                 # 앱·API·Firestore diff·보존·BYOK·AI 검증 테스트 74개
npm run build:functions  # Firebase Functions + Firestore 어댑터 빌드
```

> `dist`만 정적 호스팅하면 `/api`가 없어 스캔이 동작하지 않습니다. 로컬에서는 `npm run dev` 또는 `npm run preview`, 배포에서는 Firebase Hosting + Functions를 사용하세요. 절차는 [`docs/FIREBASE_DEPLOY.md`](docs/FIREBASE_DEPLOY.md)에 있습니다.

## 체험 계정

| 구분 | 값 |
|---|---|
| 3학년 1반 | `MRI-3-1` |
| 4학년 3반 | `MRI-4-3` |
| 5학년 2반 | `MRI-5-2` |
| 6학년 1반 | `MRI-6-1` |
| 교사 확인 코드 | `MRI-TEACHER` |

- `/join`에서 학급 코드와 별명을 입력하거나, **예시 기록이 있는 체험 학생으로 둘러보기**를 누르면 모리 학생의 지난 스캔·회복 기록을 바로 볼 수 있습니다.
- `/login`에서 체험용 코드를 채우고 교사실에 들어갈 수 있습니다.
- 체험용 학급 4개, 수학·과학·국어·사회 문제 62개, 예시 스캔 8개가 준비되어 있습니다.

## Firebase 배포 (요약)

로컬 체험은 그대로 두고, 배포할 때만 Firebase 모드로 전환합니다.

1. `.firebaserc`에 실제 프로젝트 ID를 넣습니다.
2. `.env.production`에 `VITE_FIREBASE_*` 공개 설정을 넣습니다.
3. `functions/.env`에 배포 플래그와 교사 이메일을 넣습니다.
4. `npm run seed:cloud -- --project <id> --teacher-email <email>`로 학급·문제를 심습니다. (Admin SDK 자격 증명 필요)
   - 기존 배포에 새 이미지 문제 6개를 추가하려면 같은 시드 명령을 다시 실행합니다. 기존 학급·학생·스캔은 덮어쓰지 않고 문제 문서만 갱신됩니다.
   - 배포 확인용 학생을 지우려면 `npm run cleanup:test -- --project <id> --dry-run`으로 대상을 확인한 뒤 `--dry-run`을 빼고 실행합니다.
5. Firebase 콘솔에서 Storage를 사용 설정하고 `npm run deploy`로 Hosting·Firestore 규칙·Storage 규칙·Functions를 배포합니다.
6. App Check는 현재 켜져 있습니다. 새 프로젝트에서는 사이트 키를 넣고 `MRI_ENFORCE_APP_CHECK=1`로 Functions를 배포합니다.

자세한 절차와 문제 해결은 [`docs/FIREBASE_DEPLOY.md`](docs/FIREBASE_DEPLOY.md)를 참고하세요.

## AI 연결 (교사별 BYOK)

AI는 **각 교사가 자기 Gemini 3.5 Flash-Lite API 키를 연결하는 BYOK 방식**으로 동작합니다. 서버 공용 AI 키(이전 OpenCode/DeepSeek 연결)는 제거했습니다. 키가 연결되지 않은 학급은 **규칙 기반 진단**으로 스캔·리포트·재검사가 모두 동작합니다.

AI를 연결하면 오미의 질문 문장과 최종 진단·처방을 Gemini가 다듬습니다. 연결에 실패하거나 응답이 규칙에 맞지 않거나 키가 거부되면 자동으로 규칙 기반 결과를 사용합니다.

1. `/login`에서 **제미나이 API key 입력** 버튼을 누르면 열리는 오버레이 팝업에서 **AI Studio에서 제미나이 API key 발급받기** 링크로 [Google AI Studio](https://aistudio.google.com/app/apikey)에 이동해 키를 만듭니다.
2. 같은 팝업에 키를 붙여 넣고 **연결 확인**을 누르면 저장하기 전에 연결 상태를 간단히 확인할 수 있습니다. 확인 후 **이 key로 교사실 들어가기**를 누르면 키 확인·저장 후 교사실에 들어갑니다. 교사 설정의 **내 Gemini API 키**에서도 키를 넣거나 **키 연결하기**를 누를 수 있습니다.
3. 서버가 Google Gemini API에 연결해 모델 사용 가능 여부를 확인한 뒤 암호화해 저장합니다. 화면에는 키 끝자리만 보입니다.
4. 같은 화면에서 **키 바꾸기**·**연결 해제**를 할 수 있습니다. 연결된 키는 그 교사가 담당한 학급의 학생 스캔에만 쓰입니다.

- AI 호출은 브라우저가 아니라 서버에서만 이루어집니다.
- 키 원문은 API 응답·학생 화면·클라이언트 번들·로그에 넣지 않습니다. 배포 Functions는 `MRI_CREDENTIAL_SECRET`으로 서버 저장 키를 암호화합니다.
- AI가 정답을 먼저 말하지 않도록 서버에서 응답을 검사합니다. 질문·진단·처방·요약에 정답이 섞이면 해당 응답은 버리고 규칙 기반 결과를 사용합니다.
- 교사 설정 화면에서 내 키의 연결 상태, 최근 AI 사용량, 호출·예산 한도를 확인할 수 있습니다.
- `/teacher/pilot`에서 과목별 AI 라벨-교사 라벨 일치율, 질문·진단 지연, 토큰을 확인합니다.
- 하루 AI 호출·토큰과 월 예산 한도를 넘으면 AI를 건너뛰고 규칙 기반으로 자동 전환합니다. 기본값은 하루 호출 1,000회·토큰 2,000,000개이며 한도는 교사별 키 기준으로 계산합니다.
- `GEMINI_INPUT_COST_PER_MTOK`, `GEMINI_OUTPUT_COST_PER_MTOK`를 설정하면 예상 비용도 계산합니다.
- 과학·국어·사회 30개 교사 라벨 평가 세트를 `/teacher/pilot`에서 확정하고 `npm run ai:eval:teacher`로 평가합니다.
- 수학 20개 최종 평가는 전환 전 DeepSeek V4.1 Flash로 측정한 기록이며, 질문·진단 20/20 첫 시도 통과와 예상 오류 유형·개념 20/20 일치를 확인했습니다. 자세한 수치는 [`docs/AI_EVAL.md`](docs/AI_EVAL.md)에 있습니다.
- 키 연결·배포 설정은 [`docs/AI_SETUP.md`](docs/AI_SETUP.md)를 참고하세요.

## 데이터

- 로컬 파일럿은 `.data/mri.json`에 저장합니다. 이 파일을 삭제하면 기본 학급 4개, 문제 62개, 예시 스캔 8개로 다시 채워집니다. 새 시드 문제는 기존 `.data`에 자동으로 추가됩니다.
- 배포 환경은 Firestore를 사용합니다. 엔티티별 컬렉션과 변경분만 쓰는 어댑터(`functions/src/firestoreStore.ts`)를 사용합니다.
- 시드: `npm run seed:cloud -- --project <id> --teacher-email <email>` (자세한 내용은 배포 가이드)
- 답안 키(`problemAnswers`)는 서버에서만 읽고, 학생 화면과 클라이언트 번들에 포함하지 않습니다.
- 이미지 업로드는 로컬에서 `.data/uploads/`, 배포에서 Firebase Storage `problem-media/`에 저장합니다. 3MB 이하 PNG·JPEG·WebP만 허용합니다.
- 이미지 자료에는 학생 얼굴·이름 등 개인정보가 담긴 사진을 올리지 않습니다.
- 교사 라벨 평가는 `evalLabels` 컬렉션에 저장합니다.
- 학생 답·풀이에 전화번호·이메일·주민번호 형태가 있으면 저장 전에 `[개인정보]`로 가립니다.

## 설계와 구현 메모

- **로컬 파일럿:** React 19 + TypeScript + Vite + React Router, Vite 미들웨어 API, JSON 저장소. 교사 확인 코드·체험 학생.
- **배포 구성:** Firebase Hosting + Functions v2(`asia-northeast3`) + Firestore + Storage. 교사 Gemini API key(BYOK) 로그인, 학생 익명 로그인, App Check 경로.
- **이중 모드:** 같은 API가 로컬에서는 토큰·JSON 저장소, 배포에서는 Firebase ID 토큰 확인 후 발급한 세션 토큰·Firestore를 사용합니다. 로컬 체험 흐름은 그대로 유지됩니다.
- **보안:** Firestore 규칙은 클라이언트 직접 접근을 모두 거부합니다. 답안 키는 Functions Admin SDK만 읽습니다. 이미지도 교사 API만 쓰고, Storage 규칙은 `problem-media/` 읽기만 허용합니다.
- **AI:** 교사별 BYOK Gemini 3.5 Flash-Lite를 Google Gemini API로 호출하는 서버 래퍼가 있습니다. 키는 교사별로 암호화해 저장하고, 키가 없거나 응답이 검증을 통과하지 못하면 규칙 기반으로 폴백합니다.
- **측정:** AI 호출 시도마다 토큰·지연·성공/거절을 `aiUsage`에 남기고, 리포트에 실제 적용된 `diagnosisSource`를 기록합니다.
- **범위 제외:** 풀이 사진 판독, 이미지 속 글자 OCR, 음성 입력, 교사용 AI 오개념 후보 자동 생성, 다국어, PWA 설치는 다음 단계입니다.

## 접근성

- WCAG AA를 목표로 본문 대비를 조정했습니다.
- 44px 이상 터치 영역, `:focus-visible` 링, 건너뛰기 링크.
- 스캔 대화는 `role="log"`, `aria-live="polite"`로 새 질문을 안내합니다.
- 오류 유형·상태는 색만으로 구분하지 않고 아이콘·텍스트를 함께 씁니다.
- 글자 크기 토글과 `prefers-reduced-motion`을 지원합니다.
- 리포트는 인쇄용 스타일을 제공합니다.

## 프로젝트 구조

```text
src/
  pages/            학생·교사·공개 화면 (teacher/PilotPage.tsx 포함)
  components/       Omi, 리포트, 스캔 진행, 교사 히트맵, UI
  lib/              API 클라이언트, 인증, 이미지 업로드, 유틸
  styles/           디자인 토큰과 화면별 스타일
server/
  api.ts            API 라우터 (로컬·Functions 공용)
  store.ts          JSON 저장소 + Firestore 어댑터 지점
  analytics.ts      과목별 파일럿 일치율·지연·비용 집계
  aiBudget.ts       하루 호출·토큰·월 예산 한도 가드
  imageCleanup.ts   사용하지 않는 이미지 후보 계산·삭제
  uploads.ts        이미지 업로드 저장소 (로컬·Firebase)
  externalAuth.ts   Firebase 신원 어댑터
  firestoreDiff.ts  Firestore 쓰기 계획
  seed/             학급·문제 62개·예시 스캔·교사 라벨 평가 30개
  ai.ts             Gemini 호출·키 검증·응답 검증·폴백·호출 텔레메트리
  aiKeys.ts         교사별 BYOK 키 암호화 저장·마스킹·상태
  api.test.ts       Firebase 인증·평가 라벨·업로드 통합 테스트
  analytics.test.ts 과목별 일치율·폴백·비용 테스트
  ai.test.ts        AI 응답 검증·정답 누출 차단 테스트
  retention.test.ts 세션 만료·보존 정리 테스트
  firestoreDiff.test.ts
functions/
  src/index.ts      Functions v2 진입점·학생 익명 인증·App Check·정리 스케줄
  src/firestoreStore.ts
  src/storageUploads.ts Firebase Storage 이미지 저장
  src/firestoreDiff.ts
  scripts/seed.mjs  Firestore 시드 (교사 이메일 기준)
  scripts/cleanup-test-data.mjs
scripts/
  ai-eval.mjs        개발자·교사 라벨 AI 평가 CLI (개발자용 GEMINI_API_KEY)
shared/
  contracts.ts      API·데이터 계약
  concepts.ts       오류 유형·개념 태그
  engine.ts         스캔 질문·진단·처방 엔진
  textMatch.ts      분수·소수·비율·단위 답안 매칭
  media.ts          이미지 URL 허용 규칙
  engine.test.ts    회귀 테스트
firebase.json       Hosting·Functions·Firestore·Storage·에뮬레이터
firestore.rules     클라이언트 직접 접근 전면 거부
storage.rules       문제 이미지 읽기만 허용
firestore.indexes.json
public/materials/   이미지 자료 문제 예시 SVG 6개
docs/
  DESIGN.md         설계 문서
  FIREBASE_DEPLOY.md 배포 가이드
  AI_SETUP.md       AI 키 입력 가이드
  AI_EVAL.md        AI 평가 결과·교사 라벨 절차
  PILOT_PHASE2_PLAN.md 파일럿 2단계 구현 계획
  IMAGE_CLEANUP_PLAN.md 이미지 고아 파일 정리 계획
  SUBJECT_EXPANSION.md 과목 확장 제안
  UPDATELOG.md      업데이트 내역
```

## 테스트

```bash
npm test
```

74개 테스트(10개 파일)가 다음을 확인합니다.

- 분수·소수·비율·단위·한국어 분수 답안 매칭
- 분모 오개념 진단, 신뢰도 상한/상승, “모르겠어요” 반복 시 하향
- 정답이지만 설명이 약한 경우의 `fragile_understanding`
- 스캔 질문 순서와 학생 발화 인용
- 3~4턴 종료 조건
- 처방·재검사 피드백, 개인정보 마스킹, 힘들어하는 표현 감지
- 문제 62개와 답안 키 완결성, 이미지 문제 6개의 안전한 URL·대체 텍스트
- 과학·국어·사회 교사 라벨 평가 시나리오 30개의 문제·개념 태그 정합성
- Firebase 인증 브리지: 익명 학생 입장·UID 재사용, Gemini API 키 교사 로그인, 잘못된 키 거부, 앱 토큰
- 배포 모드 스위치: 교사 코드·체험 학생 403, App Check 필수/통과, 학급 코드 목록 비공개
- Cloud Run 뒤에서도 동작하는 앱 전용 인증 헤더와 미리 파싱된 JSON 본문 처리
- 세션 30일 만료, 만료 토큰·30일 지난 스캔/리포트·90일 지난 감사 로그 정리
- AI 응답 검증: 학생 발화 인용, 정답 누출 차단, 잘못된 JSON·유형 거부, Gemini 요청 형식·키 확인
- 교사별 BYOK: 키 암호화 저장·마스킹·교체·해제, 잘못된 키 거부, 연결된 교사 학급 스캔에만 AI 적용, 교사별 사용량·한도
- 과목별 파일럿 집계: AI 적용/규칙 폴백 분리, 일치율, 지연, 토큰, 설정 단가 비용
- 교사 라벨 저장·내보내기·초기화, 과목 불일치 라벨 거부
- 교사별 AI 호출·토큰·월 예산 한도, 한도 도달 시 규칙 기반 전환
- 이미지 고아 후보 계산·유예 시간 보호·확인 후 삭제
- 문제 은행 JSON 내보내기·가져오기, 가져온 문제 초안 저장
- 이미지 업로드 권한·형식·크기·URL 검증, 가짜 이미지 거부
- Firestore 변경분 쓰기: 최초 시드, 토큰 추가, 문서 삭제, 평가 라벨, 메타데이터

에뮬레이터 전체 E2E는 JDK가 필요합니다. 이 저장소의 자동 테스트는 Firebase Admin 없이 동작하도록 인증·업로드 어댑터를 목으로 대체합니다. 실제 배포 프로젝트에서 `/api/health`, Gemini API 키 교사 로그인, 익명 학생 입장, 스캔·회복·교사 대시보드까지 확인했습니다.

## 다음 작업

1. 배포된 앱으로 1개 학급 파일럿과 교사 인터뷰
2. `/teacher/pilot`에서 교사 라벨 30개 확정 후 과목별 AI 일치율·지연·비용 실측
3. 이미지 자료 문제를 학급 수준에 맞게 더 추가하고, 풀이 사진 판독·음성 설명 검토
