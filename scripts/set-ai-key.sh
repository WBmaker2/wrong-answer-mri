#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
PROJECT="${FIREBASE_PROJECT:-wrong-answer-mri-wbmaker2}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js가 필요합니다." >&2
  exit 1
fi

printf 'OpenCode API 키 (입력 내용은 화면에 보이지 않아요): '
read -r -s API_KEY
printf '\n'

if [[ -z "${API_KEY}" ]]; then
  echo "키가 비어 있어요." >&2
  exit 1
fi

# .env.local에 키를 넣거나 기존 값을 바꿉니다. 파일 권한은 600으로 둡니다.
API_KEY="$API_KEY" node - <<'NODE'
const fs = require('fs');
const key = process.env.API_KEY;
const file = '.env.local';
const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
let found = false;
const next = lines.map((line) => {
  if (line.startsWith('OPENCODE_API_KEY=')) {
    found = true;
    return `OPENCODE_API_KEY=${key}`;
  }
  return line;
});
if (!found) {
  if (next.length && next[next.length - 1] === '') next.pop();
  next.push(`OPENCODE_API_KEY=${key}`, '');
}
fs.writeFileSync(file, next.join('\n'), { mode: 0o600 });
NODE
chmod 600 .env.local
echo "로컬 .env.local에 키를 저장했어요. 개발 서버를 다시 시작하세요: npm run dev"

read -r -p "Firebase Functions에도 같은 키를 등록할까요? (y/N) " REGISTER
if [[ "${REGISTER}" =~ ^[Yy]$ ]]; then
  printf '%s' "$API_KEY" | firebase functions:secrets:set OPENCODE_API_KEY --project "$PROJECT" --data-file -
  node - <<'NODE'
const fs = require('fs');
const file = 'functions/.env';
let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (/^MRI_ENABLE_AI=/m.test(text)) {
  text = text.replace(/^MRI_ENABLE_AI=.*$/m, 'MRI_ENABLE_AI=1');
} else {
  text = `${text.trimEnd()}\nMRI_ENABLE_AI=1\n`;
}
fs.writeFileSync(file, text, { mode: 0o600 });
NODE
  echo "functions/.env의 MRI_ENABLE_AI=1로 바꿨어요."
  echo "배포: npm run deploy:functions"
  echo "확인: curl -s https://${PROJECT}.web.app/api/health"
fi

unset API_KEY
echo "완료. 키를 채팅이나 코드에 직접 붙여 넣지 마세요."
