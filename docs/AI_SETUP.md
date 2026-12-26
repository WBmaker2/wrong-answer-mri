# AI API 키 연결 가이드 (BYOK)

오답 MRI의 AI는 **각 교사가 자기 Gemini API 키를 연결하는 BYOK(Bring Your Own Key)** 방식으로 동작합니다. 서버에 공용 AI 키를 두지 않습니다. 키가 연결되지 않은 교사 학급은 **규칙 기반 진단**으로 스캔·리포트·재검사가 모두 동작합니다.

- 제공자: Google Gemini API
- 기본 모델: `gemini-3.5-flash-lite` (Gemini 3.5 Flash-Lite)
- 요금·사용량: 키를 발급받은 Google 계정에 청구됩니다.

## 교사가 키 연결하기

1. [Google AI Studio](https://aistudio.google.com/app/apikey)에서 Gemini API 키를 만듭니다.
2. 오답 MRI의 `/login`에서 **제미나이 API key 입력** 버튼을 누릅니다. 오버레이 팝업이 열리면 **AI Studio에서 제미나이 API key 발급받기** 버튼으로 바로 발급 페이지를 열 수 있습니다.
3. 발급받은 Gemini API 키를 팝업 입력창에 붙여 넣습니다. **연결 확인**을 누르면 저장하기 전에 키와 모델 사용 가능 여부를 간단히 확인하고 결과를 보여 줍니다. 확인됐다면 **이 key로 교사실 들어가기**를 누릅니다. (이미 교사실에 들어와 있다면 **설정 → 내 Gemini API 키**에서도 연결·교체·해제할 수 있습니다.)
4. 연구소 서버가 Google Gemini API의 모델 주소를 한 번 확인한 뒤 키를 저장하고 교사실로 들어갑니다. 잘못된 키는 저장되지 않고 오류를 보여 줍니다.

Google 로그인은 없어졌고, 교사실 입장과 AI 키 연결 모두 Gemini API 키로 합니다. 연결되면 대시보드·설정·파일럿 분석에 **AI 연결됨**이 표시되고, 그 교사가 담당한 학급의 학생 스캔에 AI 질문·진단이 적용됩니다. 학생은 별도 키를 입력할 필요가 없습니다.

### 키 바꾸기·해제

- **키 바꾸기:** 같은 화면에서 새 키를 입력해 다시 연결합니다. 기존 키는 새 키로 교체됩니다.
- **연결 해제:** **연결 해제**를 누르고 확인하면 저장된 키가 서버에서 삭제되고, 해당 학급 스캔은 규칙 기반으로 돌아갑니다. 해제한 키는 복구할 수 없습니다.
- 키가 만료·폐기·한도 초과로 실패하면 AI 호출은 자동으로 규칙 기반으로 폴백하고, 스캔 상세에 폴백 사유가 표시됩니다.

## 키 보관과 안전

- 키는 교사가 입력할 때 HTTPS로 서버에 전달되고, 서버에서만 암호화해 저장합니다.
- 키 원문은 어떤 API 응답에도 포함되지 않습니다. 화면과 API에는 끝자리만(`••••AB12`) 표시합니다.
- 학생 화면과 클라이언트 번들에는 키가 들어가지 않습니다.
- AI 호출은 브라우저가 아니라 서버(Functions/로컬 API)에서만 이루어지며, 교사 본인 학급의 스캔에만 그 키를 사용합니다.
- AI 사용량·호출 한도는 교사별 키 기준으로 집계합니다.
- 키를 채팅·이슈·문서에 붙여 넣지 마세요. 노출됐다면 Google AI Studio에서 즉시 폐기하고 새 키를 연결하세요.

## 로컬 개발

로컬에서도 `/login`의 **제미나이 API key 입력** 버튼이나 교사 설정 화면의 **내 Gemini API 키**에서 바로 연결해 시험할 수 있습니다. 로컬 체험용 교사 확인 코드(`MRI-TEACHER`)도 `/login` 아래에 남아 있습니다.

- `.env.local`에 `GEMINI_MODEL`을 바꿔 다른 Gemini 모델을 시험할 수 있습니다. 기본값은 `gemini-3.5-flash-lite`입니다.
- `MRI_CREDENTIAL_SECRET`을 `.env.local`에 넣으면 로컬 저장소의 키도 암호화합니다. 비어 있으면 로컬 개발용 평문 표시와 함께 `.data/mri.json`에 저장됩니다. 배포 환경에는 이 값을 반드시 시크릿으로 등록합니다.
- 예상 비용을 계산하려면 `GEMINI_INPUT_COST_PER_MTOK`, `GEMINI_OUTPUT_COST_PER_MTOK`에 USD/100만 토큰 단가를 넣습니다.

## 배포 환경 설정

Functions는 교사 키를 암호화하기 위해 `MRI_CREDENTIAL_SECRET` 시크릿을 사용합니다. 프로젝트마다 한 번 만듭니다.

```bash
firebase functions:secrets:set MRI_CREDENTIAL_SECRET --project <project-id>
```

그다음 배포합니다.

```bash
npm run deploy
```

확인:

```bash
curl -s https://<project-id>.web.app/api/health
```

응답에 `"byok":true`, `"aiProvider":"gemini"`, `"model":"gemini-3.5-flash-lite"`가 보이면 서버가 BYOK 모드로 준비된 것입니다. 실제 AI 연결 여부는 각 교사가 설정 화면에서 키를 연결한 뒤 **AI 연결됨**으로 확인합니다.

> `MRI_CREDENTIAL_SECRET`을 바꾸면 기존에 저장한 교사 키를 복호화할 수 없습니다. 값을 바꿀 때는 교사들이 설정 화면에서 키를 다시 연결해야 합니다.

### 기존 OpenCode/공용 키 연결 끊기

이전 버전의 서버 공용 `OPENCODE_API_KEY`는 더 이상 사용하지 않습니다. 남아 있다면 정리합니다.

```bash
firebase functions:secrets:destroy OPENCODE_API_KEY --project <project-id>
```

- `.env.local`의 `OPENCODE_*` 값과 `functions/.env`의 `MRI_ENABLE_AI` 값도 지웁니다.
- 이전 배포에서 AI 질문·진단이 `aiMode: ai`로 기록된 스캔은 그대로 남고, 새 스캔부터 교사 키 유무에 따라 `ai` 또는 `rules`로 기록됩니다.

## AI 호출 안전장치

- 하루 호출 `MRI_AI_DAILY_CALL_LIMIT`(기본 1,000회), 하루 토큰 `MRI_AI_DAILY_TOKEN_LIMIT`(기본 2,000,000개), 월 비용 `MRI_AI_MONTHLY_COST_LIMIT_USD`(선택)를 설정할 수 있습니다. `0` 또는 빈 값은 해당 한도를 끕니다.
- 한도는 연결된 교사 키 기준으로 계산하며, 한도에 도달하면 AI를 건너뛰고 규칙 기반으로 자동 전환합니다.
- AI가 정답을 먼저 말하지 않도록 서버에서 응답을 검사합니다. 질문·진단·처방·요약에 정답이 섞이면 해당 응답을 버리고 규칙 기반 결과를 사용합니다.

## 개발자용 AI 평가 CLI

`npm run ai:eval`은 배포 사이트의 교사 키와 별개로, 개발자가 평가용 Gemini 키를 `.env.local`의 `GEMINI_API_KEY`에 넣어 실행합니다. 자세한 내용은 [`AI_EVAL.md`](AI_EVAL.md)를 참고하세요.

## 문제 해결

| 증상 | 확인 |
|---|---|
| 설정 화면에서 계속 `규칙 기반` | 키를 연결했는지, 잘못된 키로 표시되지 않았는지 확인 |
| `AI_KEY_INVALID` | Google AI Studio에서 키가 활성 상태인지, 복사 과정에 공백이 없는지 확인 |
| `AI_MODEL_UNAVAILABLE` | 키가 발급된 프로젝트/계정에서 `gemini-3.5-flash-lite` 모델을 쓸 수 있는지 확인 |
| `AI_KEY_VERIFY_FAILED` | 잠시 뒤 다시 시도. Google Gemini API 장애 여부 확인 |
| 스캔은 되는데 AI가 자주 폴백 | 스캔 상세의 폴백 사유 확인. 일시적 오류·한도 도달·응답 검증 실패가 표시됨 |
| Functions 배포 실패: secret | `MRI_CREDENTIAL_SECRET` 시크릿을 만들었는지 확인 |
