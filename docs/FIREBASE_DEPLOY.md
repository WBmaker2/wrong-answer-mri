# Firebase 배포 가이드

이 문서는 로컬 파일럿 앱을 **Firebase Hosting + Functions v2 + Firestore + Firebase Auth + Storage**로 배포하는 절차입니다.

로컬 `npm run dev`는 지금처럼 교사 확인 코드와 체험 학생으로 동작합니다. 배포 환경에서는 다음이 자동으로 바뀝니다.

- 교사: **승인된 Google 계정 로그인** (허용 목록 `system/teacherAllowlist`)
- 학생: **Firebase 익명 로그인 + 학급 코드**
- 교사 확인 코드와 체험 학생 입장: **비활성화**
- 데이터: `.data/mri.json` → **Firestore**
- 정답 키: **Functions의 Admin SDK만 읽음**
- 문제 이미지: `.data/uploads` → **Firebase Storage `problem-media/`**

> 0.3.0의 교사 라벨 평가·파일럿 분석·이미지 업로드는 로컬에서 검증했습니다. 배포에 반영하려면 Storage를 사용 설정하고, 새 이미지 문제를 위해 시드를 다시 실행한 뒤 `npm run deploy`를 실행하세요.

## 현재 배포 상태 (2026-12-20)

- 주소: <https://wrong-answer-mri-wbmaker2.web.app>
- Firebase 프로젝트: `wrong-answer-mri-wbmaker2` (Firestore `asia-northeast3`)
- Functions 런타임: **Node.js 22** (`firebase.json`)
- `/api/health`: `authMode: firebase`, `appCheck: true`, `codeLogin: false`, `demo: false`, `byok: true`
- App Check: reCAPTCHA Enterprise 사이트 키 등록·강제 적용 완료
- AI: 교사별 BYOK Gemini 3.5 Flash-Lite (`/api/health`의 `byok: true`, `aiProvider: gemini`). 교사가 설정에서 자기 키를 연결하면 해당 학급 스캔에 AI가 적용됩니다.
- 보존 정리: `cleanupExpired` 함수가 매일 03:00(서울)에 실행
- 교사 입장(0.4.3부터): `/login`의 **Google 계정으로 로그인** → 서버가 이메일을 허용 목록과 비교
- Gemini API 키만으로 교사실에 들어가던 0.4.1~0.4.2 방식은 제거했습니다. 그 방식으로 만든 교사 세션도 0.4.3 서버에서는 거부됩니다.
- 배포 모드에서는 `/api/public/classrooms`가 빈 목록을 돌려주고, 입장 화면에 학급 코드 목록을 노출하지 않습니다.
- 실제 스모크 확인: 익명 학생 입장 → 스캔 3턴 → 리포트 → 유사문제 회복 → 교사 대시보드 반영
- 스모크 확인 후 테스트 학생·스캔·리포트·토큰은 정리했습니다. 현재 학생 0명, 스캔 0건입니다.

## 구조

```text
[브라우저]
  │ Firebase Auth ID token + App Check token
  ▼
[Firebase Hosting]
  │ /api/** → Functions (asia-northeast3)
  ▼
[mriApi onRequest]
  │ 외부 인증 검증 → 교사/학생 로컬 세션 토큰 발급
  ▼
[Firestore]  ← Admin SDK만 접근 (클라이언트 직접 읽기/쓰기 금지)
```

Firestore 컬렉션:

| 컬렉션 | 내용 |
|---|---|
| `classrooms` | 학급 코드 |
| `teachers` | 교사 프로필 |
| `students` | 학생 별명·익명 UID |
| `tokens` | API 세션 토큰 |
| `problems` | 공개 문제 |
| `problemAnswers` | 비공개 답안 키 |
| `sessions` | 스캔 대화·진단·재검사 |
| `reports` | MRI 리포트 |
| `aiUsage` | AI 사용량 |
| `auditLogs` | 감사 로그 |
| `aiCredentials` | 교사별 암호화된 Gemini API 키 |
| `system/mriMeta` | 케이스 번호·생성일 |
| `system/teacherAllowlist` | 교사실에 들어갈 수 있는 Google 계정 이메일 |

`firestore.rules`는 모든 클라이언트 직접 접근을 거부합니다. 브라우저는 반드시 `/api/**`를 거칩니다.

## 1. Firebase 프로젝트 준비

1. [Firebase Console](https://console.firebase.google.com/)에서 **Blaze 요금제** 프로젝트를 만듭니다. Functions v2 배포에 필요합니다.
2. 개발용과 운영용을 나누는 것을 권장합니다. 예: `wrong-answer-mri-dev`, `wrong-answer-mri-prod`
3. 프로젝트 루트의 `.firebaserc`를 실제 프로젝트 ID로 바꿉니다.

```json
{
  "projects": {
    "default": "wrong-answer-mri-prod",
    "dev": "wrong-answer-mri-dev"
  }
}
```

4. Firebase CLI에 로그인합니다.

```bash
firebase login
```

## 2. 인증 설정

Firebase Console → **Authentication** → **Sign-in method**에서 두 공급자를 켭니다.

- **Google**: 교사 로그인
- **Anonymous**: 학생 입장

> 교사 Google 계정의 이메일은 `system/teacherAllowlist`(또는 `functions/.env`의 `MRI_TEACHER_EMAILS`)에 있어야 합니다. 목록이 비어 있으면 아무도 교사실에 들어갈 수 없습니다. 목록 변경은 최대 5분 안에 적용되고, 이미 로그인한 세션은 유지됩니다.

**Authorized domains**에 Hosting 도메인(`<project>.web.app`, 사용자 도메인)을 추가합니다.

## 3. Firestore

Firebase Console → **Firestore Database**에서 데이터베이스를 만듭니다. 위치는 **asia-northeast3(서울)**을 권장합니다.

규칙과 인덱스는 저장소의 파일을 사용합니다.

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

- `firestore.rules`: 모든 클라이언트 읽기/쓰기 거부
- `firestore.indexes.json`: 현재 복합 인덱스 없음 (API가 Admin SDK로 읽고 정렬)

## 4. 웹 앱 공개 설정

Firebase Console → 프로젝트 설정 → **웹 앱 추가** 후 `firebaseConfig` 값을 확인합니다. 이 값은 비밀 값이 아닙니다.

프로젝트 루트에 `.env.production`(또는 `.env.dev`)을 만들고 채웁니다. 이 파일은 git에 올리지 않습니다.

```dotenv
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=
VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=
```

- 위 값이 없으면 앱은 **로컬 체험 모드**로 빌드됩니다.
- App Check를 켤 때 `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`를 채웁니다. 현재 배포에는 적용되어 있습니다. 9단계 참고.

## 5. Functions 환경 변수와 AI

`functions/.env.example`를 참고해 `functions/.env`를 만듭니다. 이 파일도 git에 올리지 않습니다.

```dotenv
MRI_ALLOW_CODE_LOGIN=0
MRI_ALLOW_DEMO=0
MRI_REQUIRE_FIREBASE_IDENTITY=1
MRI_SEED_SAMPLES=0
MRI_ENFORCE_APP_CHECK=0
MRI_AI_DAILY_CALL_LIMIT=1000
MRI_AI_DAILY_TOKEN_LIMIT=2000000
# MRI_AI_MONTHLY_COST_LIMIT_USD=10
MRI_AUTO_CLEANUP_ORPHAN_IMAGES=0
MRI_ORPHAN_GRACE_HOURS=24
```

- `MRI_ALLOW_CODE_LOGIN=0`, `MRI_ALLOW_DEMO=0`은 Functions 진입점에서도 강제됩니다.
- `MRI_AI_DAILY_CALL_LIMIT`·`MRI_AI_DAILY_TOKEN_LIMIT`·`MRI_AI_MONTHLY_COST_LIMIT_USD`는 AI 안전장치입니다. `0` 또는 빈 값은 해당 한도를 끕니다. 월 비용 한도는 토큰 단가가 설정된 경우에만 동작합니다.
- `MRI_AUTO_CLEANUP_ORPHAN_IMAGES=1`이면 매일 03:30(서울)에 고아 이미지를 자동 정리합니다. 기본은 `0`입니다. 먼저 `/teacher/settings`에서 dry-run 후보를 확인하세요.

AI는 교사가 로그인한 뒤 설정 화면에서 자기 Gemini API 키를 연결하는 BYOK 방식입니다. 서버 공용 AI 키는 두지 않으며, Functions는 교사 키를 암호화해 저장하기 위해 `MRI_CREDENTIAL_SECRET` 시크릿을 사용합니다. 키 연결 방법은 [`AI_SETUP.md`](AI_SETUP.md)를 참고하세요.

```bash
firebase functions:secrets:set MRI_CREDENTIAL_SECRET --project <project>
npm run deploy
```

`MRI_CREDENTIAL_SECRET`이 없으면 Functions 배포 시 secret 오류가 납니다. 교사가 키를 연결하지 않은 학급은 규칙 기반 진단으로 동작합니다.

## 6. Firestore 시드

교사 이메일로 학급·문제 은행을 한 번에 넣습니다.

먼저 Admin SDK가 사용할 수 있는 자격 증명을 준비합니다.

```bash
gcloud auth application-default login
# 또는 서비스 계정 키를 GOOGLE_APPLICATION_CREDENTIALS로 지정
```

그다음 실행합니다.

```bash
npm run seed:cloud -- \
  --project <project-id> \
  --teacher-email teacher@school.example.com \
  --teacher-name "김탐구"
```

추가 이메일을 함께 저장하려면 `--additional-teacher-emails`를 붙일 수 있습니다.

```bash
npm run seed:cloud -- \
  --project <project-id> \
  --teacher-email teacher@example.com \
  --additional-teacher-emails teacher@school.example.com \
  --teacher-name "김탐구"
```

- 기본은 **깨끗한 시드**입니다. 학급 4개, 문제 62개, 답안 키 62개, 교사 1명. 예시 스캔은 없습니다.
- 예시 스캔까지 넣으려면 `--with-samples`를 붙입니다. 화면을 바로 둘러볼 때 유용합니다.
- 기존 컬렉션을 지우고 다시 넣으려면 `--reset`을 붙입니다. **운영 데이터가 있는 프로젝트에서는 주의하세요.**
- 시드하지 않고 첫 API 요청이 들어오면 데모 교사(`teacher-kim`) 기준의 자동 시드가 생성됩니다. 배포 전에 위 시드를 실행해 학급·문제를 준비하는 것을 권장합니다.

### 시드가 하는 일

- 교사 UID를 이메일 기반 결정적 값으로 만듭니다.
- 4개 학급과 62개 문제의 `teacherId`를 그 교사로 바꿉니다.
- `system/mriMeta`에 케이스 번호를, `system/teacherAllowlist`에 교사 이메일을 넣습니다. 다시 실행하면 허용 목록은 명령에 적은 이메일로 바뀝니다.
- 기존 배포에 다시 실행하면 문제·답안 키만 갱신하고 기존 케이스 번호·학생·스캔·교사 라벨은 유지합니다.
- `problemAnswers`는 교사 화면에서도 Functions를 통해서만 읽힙니다.

### 이미지 저장소

- Firebase Console → **Storage**에서 기본 버킷을 사용 설정합니다.
- 기본 버킷 이름이 `<project>.appspot.com`과 다르면 `functions/.env`에 `MRI_STORAGE_BUCKET=<project>.firebasestorage.app`를 지정합니다.
- `storage.rules`는 `problem-media/` 읽기만 허용하고 쓰기는 모두 거부합니다.
- 이미지 업로드는 교사 API가 Firebase Admin SDK로 저장하고, 다운로드 토큰 URL을 문제 자료로 사용합니다.
- `/api/health`의 `imageUpload: true`, `uploadStorage: "firebase-storage"`로 상태를 확인합니다.
- 기존 로컬 이미지(`.data/uploads`)는 배포로 자동 이전되지 않습니다. 배포 환경에서는 문제 편집기에서 다시 올립니다.
- Storage 규칙만 배포하려면 `npm run deploy:storage`를 실행합니다.

### 테스트 데이터 정리

배포 확인용으로 만든 학생과 그 스캔·리포트·토큰을 지웁니다. 기본 대상은 `배포테스트`, `스캔테스트`, `앱체크테스트`입니다.

```bash
npm run cleanup:test -- --project <project-id> --dry-run
npm run cleanup:test -- --project <project-id>
```

- 먼저 `--dry-run`으로 지울 학생·스캔·리포트·토큰 수를 확인하세요.
- 다른 별명을 지우려면 `--labels "별명1,별명2"`를 붙입니다.
- Admin SDK 자격 증명이 필요합니다.

## 7. 빌드와 배포

```bash
npm run deploy
```

이 명령은 다음을 순서대로 실행합니다.

1. `npm run build` — Vite 웹 빌드 (`.env.production` 사용)
2. `npm --prefix functions run build` — `server/`·`shared/`를 Functions로 동기화하고 TypeScript 컴파일
3. Hosting, Firestore 규칙/인덱스, Storage 규칙, Functions 배포

부분 배포:

```bash
npm run deploy:hosting
npm run deploy:functions
npm run deploy:storage
```

배포 후 Hosting 주소: `https://<project>.web.app`

## 8. 배포 확인

1. `GET https://<project>.web.app/api/health`가 아래처럼 보이는지 확인합니다.

```json
{
  "ok": true,
  "authMode": "firebase",
  "codeLogin": false,
  "demo": false,
  "appCheck": true,
  "imageUpload": true,
  "uploadStorage": "firebase-storage",
  "byok": true,
  "aiProvider": "gemini"
}
```

2. `/login`에서 허용 목록에 있는 Google 계정으로 교사실에 들어갑니다. 목록에 없는 계정은 거부되는지도 확인합니다.
3. 대시보드에 시드한 학급 4개와 문제 62개가 보이는지 확인합니다.
4. `/join`에서 학급 코드(`MRI-5-2` 등)와 별명으로 입장합니다.
5. 교사 확인 코드(`/api/teacher/login`)와 체험 학생(`/api/demo/student`)이 403인지 확인합니다.
6. Firestore 콘솔의 컬렉션에 세션·리포트·교사 라벨(`evalLabels`)이 쌓이는지 확인합니다.
7. 브라우저에서 Firestore에 직접 접근할 수 없는지 확인합니다. (규칙이 거부)
8. 문제 편집기에서 이미지를 올리고 미리보기·학생 화면 표시를 확인합니다.

## 9. App Check (현재 적용 중)

1. Firebase Console → **App Check** → 웹 앱에 **reCAPTCHA Enterprise** 공급자를 등록합니다.
2. 사이트 키를 `.env.production`의 `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`에 넣고 Hosting을 다시 배포합니다.
3. `functions/.env`의 `MRI_ENFORCE_APP_CHECK=1`로 바꾸고 Functions를 다시 배포합니다.
4. `/api/health`의 `appCheck`가 `true`인지 확인합니다.
5. App Check 토큰이 없는 요청은 401 `APP_CHECK_REQUIRED`가 됩니다.

> 현재 배포는 1~5를 모두 적용했습니다. 로컬 개발과 에뮬레이터는 App Check를 건너뜁니다. 운영 도메인에서만 SDK가 초기화됩니다.
>
> App Check를 켠 뒤에는 `/join`에서 익명 학생 입장과 `/login`의 Google 교사 로그인을 각각 확인하세요. 토큰 생성이 실패하면 Functions를 `MRI_ENFORCE_APP_CHECK=0`으로 되돌려 먼저 원인을 찾습니다.

## 10. 로컬 에뮬레이터

Firestore 에뮬레이터는 Java가 필요합니다. JDK가 없다면 먼저 설치하세요.

```bash
npm run build:functions
npm run emulators
```

- Hosting: <http://localhost:5000>
- Functions: `http://127.0.0.1:5001/demo-wrong-answer-mri/asia-northeast3/mriApi`
- Auth: `127.0.0.1:9099`
- Firestore: `127.0.0.1:8080`

시드:

```bash
node functions/scripts/seed.mjs \
  --emulator \
  --project demo-wrong-answer-mri \
  --teacher-email teacher@example.com \
  --teacher-name "테스트 선생님" \
  --reset
```

에뮬레이터에서는 Auth 에뮬레이터의 Google 로그인으로, `npm run dev`에서는 로컬 교사 확인 코드로 교사 흐름을 확인할 수 있습니다.

> 이 저장소의 자동 테스트는 Firebase Admin 없이 **인증 브리지 목 어댑터**와 **Firestore 쓰기 계획**을 검증합니다. 실제 에뮬레이터/프로젝트 스모크는 배포 전에 한 번 더 실행하세요.

## 11. 보안·운영 메모

- **답안 키:** `problemAnswers`는 Admin SDK만 읽습니다. 학생·교사 클라이언트 번들에 포함되지 않습니다.
- **세션 토큰:** 교사는 Google 계정과 허용 목록 확인 뒤, 학생은 익명 Firebase ID 토큰 확인 뒤 발급하는 로컬 세션 토큰입니다. 계정당 최근 20개만 유지하고, 발급 후 30일이 지나면 거부합니다. 기존 `expiresAt`이 없는 토큰은 `createdAt` 기준으로 만료를 계산합니다.
- **교사 권한:** Google 계정 허용 목록 확인 + 자기 학급 확인. 교사가 다른 학급 세션을 읽거나 수정할 수 없습니다.
- **학생 권한:** 자기 세션만 읽습니다. 모든 쓰기는 Functions를 통합니다.
- **로그:** 학생 풀이 원문은 로그에 남기지 않습니다. 현재 서버는 오류 이름·상태 코드 중심으로 기록합니다.
- **보존:** 스캔·리포트·AI 사용량은 30일, 감사 로그는 90일 뒤 자동 삭제합니다. `cleanupExpired` 함수가 매일 03:00(서울)에 실행되며, 교사는 스캔 상세에서 즉시 삭제할 수도 있습니다.
- **정리 확인:** Cloud Scheduler의 `firebase-schedule-cleanupExpired-asia-northeast3` 작업을 수동 실행하면 됩니다.
- **AI:** 교사가 설정 화면에서 연결한 Gemini API 키를 서버에서만 암호화해 보관하고, 학생 화면·API 응답·HTML·로그에는 원문을 넣지 않습니다. AI가 정답을 먼저 말하지 않도록 서버에서 검사합니다.

## 12. 문제 해결

| 증상 | 확인 |
|---|---|
| `AI_KEY_INVALID` | 설정에서 입력한 Gemini API 키가 유효한지 확인 |
| `FIREBASE_AUTH_REQUIRED` | Authentication에서 Google·Anonymous 공급자가 켜져 있는지 |
| `TEACHER_NOT_ALLOWED` | 로그인한 Google 이메일이 `system/teacherAllowlist`에 있는지 |
| `APP_CHECK_REQUIRED` | `MRI_ENFORCE_APP_CHECK=1`인데 사이트 키/토큰이 없는지 |
| Functions 배포 실패: secret | `MRI_CREDENTIAL_SECRET` 시크릿을 만들었는지 확인 |
| Functions 배포 실패: runtime | Node.js 20은 2026-10-30 종료. `firebase.json`의 `runtime`을 `nodejs22`로 |
| Hosting에서 401 `request was not authorized` | 앱 토큰을 `Authorization`이 아니라 `x-mri-authorization`으로 보내는지 (Cloud Run이 `Authorization`을 IAM 토큰으로 해석함) |
| POST 본문이 비어 보임 | Functions v2는 JSON 본문을 미리 파싱함. 서버가 `req.body`를 우선 읽는지 |
| Firestore 에뮬레이터 실패 | JDK 설치 여부 |
| 교사 대시보드가 비어 있음 | 배포 전에 `npm run seed:cloud`로 학급·문제를 시드했는지 확인 |
| 학생이 입장하지 못함 | 학급 코드가 시드에 있는지, Anonymous 로그인이 켜져 있는지 |

## 13. 다음 단계

1. 실제 학급 1개 파일럿
2. AI 진단 일치율·비용·지연 실측
3. 풀이 사진 판독, 음성 설명, 교사용 AI 후보 제안
