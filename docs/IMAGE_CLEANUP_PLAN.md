# 이미지 고아 파일 정리 계획

> 작성일: 2026-12-03
> 대상: 생각 MRI 연구소 `0.3.3`
> 목표: 문제에서 사용하지 않는 업로드 이미지를 안전하게 찾아 보여 주고, 교사 확인 후에만 삭제한다.

## 1. 배경

문제 편집기에서 이미지를 올린 뒤 저장하지 않거나 다른 이미지로 교체하면 Storage에 사용하지 않는 파일이 남을 수 있습니다. 시간이 지나면 저장 비용과 개인정보 관리 부담이 커집니다.

하지만 다음 위험이 있으므로 자동 삭제를 바로 켜지 않습니다.

- 문제 편집 중인데 아직 저장하지 않은 이미지를 삭제할 수 있음
- 여러 문제가 같은 이미지를 참조할 수 있음
- 초안·보관 문제의 이미지를 사용 중이 아닌 것으로 오해할 수 있음
- 기본 예시 이미지(`public/materials`)와 업로드 이미지를 혼동할 수 있음

## 2. 정리 규칙

### 고아 파일의 정의

다음 조건을 모두 만족하는 파일만 고아 파일로 봅니다.

1. 저장 위치가 `problem-media/` 또는 로컬 `.data/uploads/`이다.
2. 현재 데이터베이스의 **모든 문제**(초안·공개·보관 포함)에서 `media.url`로 참조하지 않는다.
3. 업로드된 지 **24시간 이상** 지났다.

### 절대 삭제하지 않는 것

- `public/materials/`의 기본 이미지
- 어떤 문제에서든 참조 중인 이미지
- 업로드 후 24시간이 지나지 않은 이미지
- 외부 `https://` 이미지 URL

### 안전장치

- 기본 동작은 **dry-run**: 후보 목록만 보여 준다.
- 실제 삭제는 교사가 확인 체크 후 버튼을 눌렀을 때만 실행한다.
- 삭제 직전에 후보를 다시 계산한다.
- 삭제 결과는 감사 로그에 기록한다.
- 자동 정리는 기본 비활성이며, 서버 환경에서 명시적으로 켜야 한다.
- 자동 정리도 24시간 유예를 적용한다.

## 3. 데이터 모델

```ts
interface UploadObject {
  name: string;        // 로컬 파일명 또는 Firebase object path
  size: number;
  createdAt: string;
}

interface OrphanImageInfo {
  name: string;
  size: number;
  createdAt: string;
  ageHours: number;
}

interface ImageCleanupPreview {
  generatedAt: string;
  graceHours: number;
  totalUploads: number;
  referencedUploads: number;
  orphanUploads: number;
  recentProtected: number;
  candidates: OrphanImageInfo[];
}

interface ImageCleanupResult {
  deleted: number;
  failed: number;
  failedNames: string[];
}
```

## 4. API

| 메서드 | 경로 | 역할 |
|---|---|---|
| `GET` | `/api/teacher/images/orphans?graceHours=24` | 삭제 후보 미리보기 |
| `POST` | `/api/teacher/images/orphans/cleanup` | 확인 후 후보 삭제 |

- `graceHours`는 1~720시간으로 제한한다.
- 정리 API는 `{ confirm: true }`가 없으면 거부한다.
- 교사 인증이 필요하다.
- 저장소가 목록 조회를 지원하지 않으면 501을 반환한다.

## 5. 저장소 어댑터

### 로컬

- `.data/uploads/` 파일 목록과 수정 시각을 읽는다.
- 참조 URL `/api/uploads/<name>`과 파일명을 비교한다.
- 삭제는 파일 하나만 unlink한다.

### Firebase Storage

- `problem-media/` prefix로 객체를 나열한다.
- 다운로드 URL에서 object path를 추출해 참조 여부를 비교한다.
- 삭제는 Admin SDK `file.delete({ ignoreNotFound: true })`를 사용한다.

## 6. 교사 화면

`/teacher/settings`에 **이미지 자료** 섹션을 추가한다.

- `사용하지 않는 이미지 확인` 버튼
- 다이얼로그
  - 전체 업로드
  - 사용 중
  - 최근 업로드로 보호됨
  - 삭제 후보
  - 유예 시간 선택(24시간·3일·7일)
  - 후보 파일명·크기·경과 시간
  - 후보가 0개면 삭제 버튼 비활성
  - “후보를 확인했고 삭제합니다” 체크 후에만 삭제 가능
- 삭제 후 결과와 남은 후보를 다시 보여 준다.

## 7. 자동 정리

- 기본 비활성
- `MRI_AUTO_CLEANUP_ORPHAN_IMAGES=1`일 때만 매일 03:30(서울) 실행
- `MRI_ORPHAN_GRACE_HOURS` 기본 24시간
- 실행 결과를 로그와 감사 로그에 남긴다.

## 8. 테스트

- 참조 중인 이미지는 후보에서 제외
- 최근 이미지는 유예 시간으로 보호
- 오래된 고아 파일만 삭제
- Firebase URL의 object path 추출
- 로컬 파일명 참조 추출
- 삭제 실패가 있어도 나머지 후보는 처리
- API가 `confirm` 없이 삭제를 거부
- 설정 화면에서 후보 0개일 때 삭제 버튼 비활성

## 9. 운영 순서

1. `/teacher/settings`에서 미리보기 실행
2. 후보 0개면 종료
3. 후보가 있으면 파일명·크기·경과 시간 확인
4. 필요한 경우 유예 시간을 3일·7일로 늘림
5. 확인 체크 후 삭제
6. 자동 정리는 파일럿 운영이 안정된 뒤 명시적으로 활성화

## 10. 제외 범위

- 이미지 내용 기반 중복 탐지
- 이미지 안의 개인정보 자동 마스킹
- 외부 https 이미지 삭제
- 여러 교사 간 저장소 소유권 분리
