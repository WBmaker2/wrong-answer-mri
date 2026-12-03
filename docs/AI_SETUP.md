# AI API 키 입력 가이드

OpenCode API 키는 **앱 화면에 입력하는 값이 아닙니다.** 브라우저에 노출되지 않도록 서버 환경 변수(로컬) 또는 Firebase Secret Manager(배포)에만 넣습니다.

## 가장 빠른 방법

프로젝트 루트에서:

```bash
npm run ai:key
```

1. `OpenCode API 키:` 프롬프트가 나오면 키를 붙여 넣습니다. 입력 내용은 화면에 보이지 않습니다.
2. `.env.local`에 키가 저장됩니다. (git 제외, 파일 권한 600)
3. `Firebase Functions에도 같은 키를 등록할까요? (y/N)`에서 `y`를 누르면 Secret Manager에 등록하고 `functions/.env`의 `MRI_ENABLE_AI=1`까지 바꿉니다.
4. 배포에 반영합니다.

```bash
npm run deploy:functions
```

로컬 개발 서버를 이미 켜 두었다면 키를 읽도록 한 번 재시작합니다.

```bash
npm run dev
```

## 직접 입력하는 방법

### 로컬 개발

```bash
cp .env.example .env.local
```

`.env.local`을 열어 아래 한 줄을 채웁니다.

```dotenv
OPENCODE_API_KEY=여기에_키
OPENCODE_BASE_URL=https://opencode.ai/inference/go
OPENCODE_MODEL=deepseek-v4.1-flash
OPENCODE_MOCK=0
```

그다음:

```bash
npm run dev
curl -s http://localhost:5174/api/health
```

`"aiMode":"ai"`가 나오면 연결된 것입니다. (`5174` 대신 실제 개발 서버 포트를 사용하세요.)

### 배포 환경

1. Secret Manager에 키를 넣습니다. 프롬프트에 키를 붙여 넣으면 됩니다.

```bash
firebase functions:secrets:set OPENCODE_API_KEY --project wrong-answer-mri-wbmaker2
```

2. `functions/.env`에서 AI 바인딩을 켭니다.

```dotenv
MRI_ENABLE_AI=1
```

3. Functions를 배포합니다.

```bash
npm run deploy:functions
```

4. 배포 상태를 확인합니다.

```bash
curl -s https://wrong-answer-mri-wbmaker2.web.app/api/health
```

`"aiMode":"ai"`가 나오면 됩니다. 교사 설정 화면에서도 **AI 연결됨**으로 표시됩니다.

> `firebase functions:secrets:set`이 권한 오류를 내면 Firebase CLI 로그인 계정에 Secret Manager Admin 권한이 필요합니다. 프로젝트 소유자에게 `roles/secretmanager.admin`을 요청하세요.

## 키를 바꾸거나 끄기

- 키 교체: `npm run ai:key`를 다시 실행하거나 `firebase functions:secrets:set`을 다시 실행한 뒤 Functions를 재배포합니다.
- AI 끄기: `functions/.env`의 `MRI_ENABLE_AI=0`으로 바꾸고 Functions를 재배포합니다. 로컬은 `.env.local`의 키를 비우거나 `OPENCODE_MOCK=1`로 바꿉니다.
- 키가 노출됐다면 즉시 OpenCode에서 키를 폐기·재발급하고 Secret Manager 값을 교체합니다.

## 확인할 것

- 키는 `VITE_`로 시작하는 변수에 넣지 않습니다. `VITE_*`는 브라우저 번들에 포함됩니다.
- `.env.local`, `functions/.env`, `.secrets/`는 git에 올리지 않습니다.
- AI 호출이 실패하거나 응답이 규칙에 맞지 않으면 자동으로 규칙 기반 진단으로 돌아갑니다.
- AI 사용량은 교사 설정 화면의 **최근 AI 사용량**에서 확인할 수 있습니다.
- AI가 정답을 먼저 말하지 않도록 서버에서 검사합니다. 처방·요약에 정답이 섞이면 해당 응답은 버리고 규칙 기반 결과를 사용합니다.

## 문제 해결

| 증상 | 확인 |
|---|---|
| 계속 `aiMode: rules` | 개발 서버 재시작, `OPENCODE_API_KEY` 존재, `OPENCODE_MOCK=0` |
| 배포만 `aiMode: rules` | `functions/.env`의 `MRI_ENABLE_AI=1`, Secret 등록, Functions 재배포 |
| Secret 설정 권한 오류 | `roles/secretmanager.admin` 또는 Secret Manager API 활성화 |
| AI 응답이 자주 규칙 기반으로 폴백 | 서버 로그의 `[mri-ai]` 경고, 모델명·Base URL 확인 |
| 비용이 걱정됨 | `MRI_ENABLE_AI=0`으로 끄면 규칙 기반으로 완전히 동작 |
