import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GeminiKeyVerifyResponse } from '../../shared/contracts';
import { PublicFooter, PublicHeader } from '../components/ui/Shell';
import { Button, buttonClass } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { Icon } from '../components/Icon';
import { api, setSession } from '../lib/api';
import { useAuth } from '../lib/auth';
import { firebaseConfigured } from '../lib/firebase';
import { useDocumentTitle, useScrollTop } from '../lib/utils';

const AI_STUDIO_KEY_URL = 'https://aistudio.google.com/app/apikey';

const FEATURES = [
  {
    icon: 'chart',
    title: '학급 대시보드',
    body: '스캔 완료율, 회복률, 평균 신뢰도, 교사 수정률을 한 화면에서 봐요.',
  },
  {
    icon: 'grid',
    title: '개념 × 오류 히트맵',
    body: '어느 개념에서 어떤 오류가 겹치는지 숫자와 색으로 확인해요.',
  },
  {
    icon: 'edit',
    title: 'AI 라벨 확인·수정',
    body: '근거와 신뢰도를 보고 교사가 최종 원인 라벨을 정해요.',
  },
  {
    icon: 'download',
    title: '회복 기록 CSV',
    body: '학생별 회복 여부와 오류 유형을 내려받아 다음 수업에 써요.',
  },
];

export default function TeacherLogin() {
  useDocumentTitle('교사실 들어가기');
  useScrollTop();
  const localMode = !firebaseConfigured();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyLoading, setKeyLoading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<GeminiKeyVerifyResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const { refresh } = useAuth();
  const navigate = useNavigate();

  function enterTeacher(token: string) {
    try {
      sessionStorage.removeItem('mri.classFilter');
    } catch {
      // ignore
    }
    setSession(token, 'teacher');
    refresh();
    navigate('/teacher');
  }

  function openKeyDialog() {
    setKeyError(null);
    setVerifyResult(null);
    setVerifyError(null);
    setKeyDialogOpen(true);
  }

  function closeKeyDialog() {
    if (!keyLoading && !verifyLoading) setKeyDialogOpen(false);
  }

  function handleGeminiKeyChange(next: string) {
    setGeminiKey(next);
    setKeyError(null);
    setVerifyResult(null);
    setVerifyError(null);
  }

  async function handleVerifyKey() {
    setKeyError(null);
    setVerifyResult(null);
    setVerifyError(null);
    const apiKey = geminiKey.trim();
    if (apiKey.length < 8) {
      setVerifyError('제미나이 API key를 입력해 주세요.');
      return;
    }
    setVerifyLoading(true);
    try {
      const response = await api<GeminiKeyVerifyResponse>('/teacher/gemini-key/verify', {
        method: 'POST',
        body: { apiKey },
        token: null,
      });
      setVerifyResult(response);
    } catch (caught) {
      setVerifyError(
        caught instanceof Error ? caught.message : '제미나이 API key 연결을 확인하지 못했어요.',
      );
    } finally {
      setVerifyLoading(false);
    }
  }

  async function handleGeminiLogin(event: FormEvent) {
    event.preventDefault();
    setKeyError(null);
    const apiKey = geminiKey.trim();
    if (apiKey.length < 8) {
      setKeyError('제미나이 API key를 입력해 주세요.');
      return;
    }
    setKeyLoading(true);
    try {
      const response = await api<{ token: string }>('/teacher/gemini-login', {
        method: 'POST',
        body: { apiKey },
        token: null,
      });
      setGeminiKey('');
      setVerifyResult(null);
      setVerifyError(null);
      setKeyDialogOpen(false);
      enterTeacher(response.token);
    } catch (caught) {
      setKeyError(
        caught instanceof Error ? caught.message : '제미나이 API key를 확인하지 못했어요.',
      );
    } finally {
      setKeyLoading(false);
    }
  }

  async function handleCodeSubmit(event: FormEvent) {
    event.preventDefault();
    setCodeError(null);
    if (!code.trim()) {
      setCodeError('교사 확인 코드를 입력해 주세요.');
      return;
    }
    setCodeLoading(true);
    try {
      const response = await api<{ token: string }>('/teacher/login', {
        method: 'POST',
        body: { code: code.trim() },
        token: null,
      });
      enterTeacher(response.token);
    } catch (caught) {
      setCodeError(caught instanceof Error ? caught.message : '로그인하지 못했어요.');
    } finally {
      setCodeLoading(false);
    }
  }

  return (
    <div className="public-page">
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <PublicHeader />
      <main id="main" tabIndex={-1} className="public-main">
        <div className="container teacher-login-layout">
          <section className="login-card panel panel--paper">
            <div className="login-card__head">
              <span className="eyebrow">교사실</span>
              <h1>우리 반의 오류 지도를 펼쳐 보세요.</h1>
              <p>
                제미나이 API key를 입력하면 학급 대시보드, 문제 은행, 학생 스캔을 볼 수
                있어요. 키는 Google AI Studio에서 발급받고, 이 반 학생들의 AI 질문·진단에
                사용돼요.
              </p>
            </div>

            <div className="gemini-login">
              <Button size="lg" full pulse icon="key" onClick={openKeyDialog}>
                제미나이 API key 입력
              </Button>
              <p className="firebase-login__note">
                <Icon name="shield" size={14} />
                키는 서버에 안전하게 보관되고 학생 화면에는 보이지 않아요. 키가 없어도
                스캔·리포트·재검사는 규칙 기반으로 동작해요.
              </p>
            </div>

            {localMode ? (
              <>
                <div className="login-card__divider">
                  <span>로컬 체험용</span>
                </div>
                <form className="login-form login-form--compact" onSubmit={handleCodeSubmit} noValidate>
                  <label className="field">
                    <span className="field__label">교사 확인 코드</span>
                    <span className="field__input-wrap field__input-wrap--code">
                      <Icon name="lock" size={18} />
                      <input
                        type="password"
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        placeholder="교사 확인 코드"
                        autoComplete="current-password"
                        aria-describedby="teacher-code-help"
                      />
                    </span>
                    <span id="teacher-code-help" className="field__hint">
                      체험용 코드는 <code>MRI-TEACHER</code>예요.
                    </span>
                  </label>

                  {codeError ? (
                    <div className="form-error" role="alert">
                      <Icon name="alert" size={17} />
                      <span>{codeError}</span>
                    </div>
                  ) : null}

                  <Button
                    type="submit"
                    variant="secondary"
                    size="md"
                    full
                    loading={codeLoading}
                    iconRight="arrow-right"
                  >
                    교사 확인 코드로 입장
                  </Button>

                  <button
                    type="button"
                    className="demo-code-fill"
                    onClick={() => setCode('MRI-TEACHER')}
                  >
                    <Icon name="wand" size={15} />
                    체험용 코드 채우기
                  </button>
                </form>
              </>
            ) : null}

            <div className="login-card__divider">
              <span>학생으로 입장하려면</span>
            </div>
            <Link
              to="/join"
              className={buttonClass({ variant: 'secondary', size: 'md', full: true })}
            >
              <Icon name="key" size={17} />
              학급 코드로 입장
            </Link>

            <p className="login-card__note">
              <Icon name="shield" size={14} />
              제미나이 API key는 Google AI Studio에서 무료로 발급받을 수 있어요. AI 응답이
              실패하면 규칙 기반 진단으로 자동 전환해요.
            </p>
          </section>

          <aside className="teacher-login-side">
            <div className="teacher-login-side__intro">
              <span className="eyebrow eyebrow--light">교사용 도구</span>
              <h2>스캔이 쌓이면, 다음 수업이 보입니다.</h2>
              <p>
                개별 학생의 회복 기록과 학급 전체의 오류 분포를 함께 봐요. AI는 진단
                보조, 최종 확인은 선생님 몫이에요.
              </p>
            </div>
            <div className="teacher-feature-grid">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="teacher-feature">
                  <span className="teacher-feature__icon">
                    <Icon name={feature.icon} size={19} />
                  </span>
                  <h3>{feature.title}</h3>
                  <p>{feature.body}</p>
                </div>
              ))}
            </div>
            <div className="teacher-login-side__demo">
              <div>
                <span className="mono-label">
                  {localMode ? '체험용 교사실' : '교사 입장'}
                </span>
                <p>
                  {localMode
                    ? '3학년 1반 · 4학년 3반 · 5학년 2반 · 6학년 1반'
                    : '제미나이 API key · BYOK'}
                </p>
              </div>
              <div>
                <span className="mono-label">준비된 것</span>
                <p>
                  {localMode
                    ? '수학·과학·국어·사회 문제 62개 · 예시 스캔 8개 · 회복 기록'
                    : '학급 대시보드 · 문제 은행 · 회복 기록'}
                </p>
              </div>
            </div>
          </aside>
        </div>
      </main>
      <PublicFooter />

      <Dialog
        open={keyDialogOpen}
        onClose={closeKeyDialog}
        title="제미나이 API key를 입력해 주세요"
        description="Google AI Studio에서 발급받은 Gemini API 키를 넣으면 교사실로 들어가고, 이 반 학생 스캔의 AI 질문·진단에 바로 사용돼요."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={closeKeyDialog}
              disabled={keyLoading || verifyLoading}
            >
              닫기
            </Button>
            <Button
              type="submit"
              form="gemini-login-form"
              pulse
              loading={keyLoading}
              disabled={verifyLoading}
              icon="key"
            >
              이 key로 교사실 들어가기
            </Button>
          </>
        }
      >
        <div className="gemini-key-dialog">
          <div className="gemini-key-dialog__guide">
            <strong>아직 제미나이 API key가 없나요?</strong>
            <p>
              아래 버튼을 누르면 Google AI Studio의 API 키 발급 페이지가 새 탭에서 열려요.{' '}
              <b>Create API key</b>를 눌러 키를 만든 뒤 복사해 주세요.
            </p>
            <a
              href={AI_STUDIO_KEY_URL}
              target="_blank"
              rel="noreferrer"
              className={buttonClass({ variant: 'secondary', size: 'md', full: true })}
            >
              <Icon name="external" size={16} />
              AI Studio에서 제미나이 API key 발급받기
            </a>
          </div>
          <form
            id="gemini-login-form"
            className="gemini-key-dialog__form"
            onSubmit={handleGeminiLogin}
            noValidate
          >
            <label className="field" htmlFor="login-gemini-key">
              <span className="field__label">제미나이 API key</span>
              <span className="field__input-wrap">
                <Icon name="key" size={18} />
                <input
                  id="login-gemini-key"
                  type="password"
                  value={geminiKey}
                  onChange={(event) => handleGeminiKeyChange(event.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={300}
                  aria-describedby="login-gemini-key-help"
                />
              </span>
              <span id="login-gemini-key-help" className="field__hint">
                입력한 키는 Google Gemini API에서 확인한 뒤 저장돼요. 잘못된 키는 저장되지
                않아요.
              </span>
            </label>
            <div className="gemini-key-dialog__verify">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon="check-circle"
                loading={verifyLoading}
                disabled={keyLoading || geminiKey.trim().length < 8}
                onClick={() => void handleVerifyKey()}
              >
                연결 확인
              </Button>
              <span className="gemini-key-dialog__verify-hint">
                저장하기 전에 키가 Gemini API에 잘 연결되는지 먼저 확인해요.
              </span>
            </div>
            {verifyResult ? (
              <div className="gemini-key-verify-result" role="status" aria-live="polite">
                <Icon name="check-circle" size={17} />
                <span>
                  연결됐어요 · <b className="mono">{verifyResult.model}</b> 사용 가능 (키
                  끝자리 <b className="mono">{verifyResult.keyHint}</b>)
                </span>
              </div>
            ) : null}
            {verifyError ? (
              <div className="form-error" role="alert">
                <Icon name="alert" size={17} />
                <span>{verifyError}</span>
              </div>
            ) : null}
            {keyError ? (
              <div className="form-error" role="alert">
                <Icon name="alert" size={17} />
                <span>{keyError}</span>
              </div>
            ) : null}
          </form>
        </div>
      </Dialog>
    </div>
  );
}
