import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PublicFooter, PublicHeader } from '../components/ui/Shell';
import { Button, buttonClass } from '../components/ui/Button';
import { Icon } from '../components/Icon';
import { api, setSession } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  firebaseAuthErrorCode,
  firebaseConfigured,
  firebaseIdToken,
  signInTeacherWithGoogle,
  signOutFirebase,
} from '../lib/firebase';
import { useDocumentTitle, useScrollTop } from '../lib/utils';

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
  const firebaseReady = firebaseConfigured();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!code.trim()) {
      setError('교사 확인 코드를 입력해 주세요.');
      return;
    }
    setLoading(true);
    try {
      const response = await api<{ token: string }>('/teacher/login', {
        method: 'POST',
        body: { code: code.trim() },
        token: null,
      });
      enterTeacher(response.token);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '로그인하지 못했어요.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setLoading(true);
    try {
      await signInTeacherWithGoogle();
      const idToken = await firebaseIdToken(true);
      if (!idToken) {
        throw new Error('로그인 정보를 가져오지 못했어요. 다시 시도해 주세요.');
      }
      const response = await api<{ token: string }>('/teacher/firebase-login', {
        method: 'POST',
        token: idToken,
        body: {},
      });
      enterTeacher(response.token);
    } catch (caught) {
      const authCode = firebaseAuthErrorCode(caught);
      if (authCode === 'auth/popup-closed-by-user' || authCode === 'auth/cancelled-popup-request') {
        setError('로그인을 취소했어요.');
      } else if (authCode === 'auth/operation-not-allowed') {
        setError('Google 로그인이 Firebase 콘솔에서 켜져 있는지 확인해 주세요.');
      } else if (authCode === 'auth/popup-blocked') {
        setError('브라우저가 로그인 창을 막았어요. 팝업을 허용한 뒤 다시 눌러 주세요.');
      } else if (authCode) {
        setError('Google 로그인에 실패했어요. 잠시 뒤 다시 시도해 주세요.');
      } else {
        setError(caught instanceof Error ? caught.message : 'Google 로그인에 실패했어요.');
      }
      void signOutFirebase();
    } finally {
      setLoading(false);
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
                {firebaseReady
                  ? '승인된 Google 계정으로 들어가면 학급 대시보드, 문제 은행, 학생 스캔을 볼 수 있어요.'
                  : '교사 확인 코드로 들어가면 학급 대시보드, 문제 은행, 학생 스캔을 볼 수 있어요. 체험용 학급과 수학·과학·국어·사회 문제 62개가 준비되어 있습니다.'}
              </p>
            </div>

            {firebaseReady ? (
              <div className="firebase-login">
                <Button
                  size="lg"
                  full
                  pulse
                  loading={loading}
                  icon="user"
                  onClick={handleGoogleLogin}
                >
                  Google 계정으로 로그인
                </Button>
                {error ? (
                  <div className="form-error" role="alert">
                    <Icon name="alert" size={17} />
                    <span>{error}</span>
                  </div>
                ) : null}
                <p className="firebase-login__note">
                  <Icon name="shield" size={14} />
                  승인된 교사만 들어갈 수 있어요. Gemini API 키는 로그인한 뒤 설정 화면에서
                  연결해요.
                </p>
              </div>
            ) : (
              <form className="login-form" onSubmit={handleSubmit} noValidate>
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

                {error ? (
                  <div className="form-error" role="alert">
                    <Icon name="alert" size={17} />
                    <span>{error}</span>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  size="lg"
                  full
                  pulse
                  loading={loading}
                  iconRight="arrow-right"
                >
                  교사실 들어가기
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
            )}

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
              {firebaseReady
                ? '교사 계정은 Google 로그인과 교사 허용 목록으로 확인해요.'
                : '교사 확인 코드는 체험용이에요. 배포 환경에서는 승인된 Google 계정으로 들어가요.'}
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
                  {firebaseReady ? '교사 로그인' : '체험용 교사실'}
                </span>
                <p>{firebaseReady ? 'Google 계정 · 허용 목록' : '3학년 1반 · 4학년 3반 · 5학년 2반 · 6학년 1반'}</p>
              </div>
              <div>
                <span className="mono-label">준비된 것</span>
                <p>
                  {firebaseReady
                    ? '학급 대시보드 · 문제 은행 · 회복 기록'
                    : '수학·과학·국어·사회 문제 62개 · 예시 스캔 8개 · 회복 기록'}
                </p>
              </div>
            </div>
          </aside>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
