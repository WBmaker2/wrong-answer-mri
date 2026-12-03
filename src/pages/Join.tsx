import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { Classroom } from '../../shared/contracts';
import { PublicFooter, PublicHeader } from '../components/ui/Shell';
import { Button, buttonClass } from '../components/ui/Button';
import { Icon } from '../components/Icon';
import { Omi } from '../components/Omi';
import { api, setSession } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  firebaseAuthErrorCode,
  firebaseConfigured,
  firebaseIdToken,
  signInStudentAnonymously,
} from '../lib/firebase';
import { useApiQuery, useDocumentTitle, useScrollTop } from '../lib/utils';

interface PublicClassroom {
  code: string;
  name: string;
  grade: number;
}

const JOIN_STEPS = [
  { icon: 'grid', title: '문제를 골라요', body: '선생님이 배정한 오답이나 오늘의 문제를 열어요.' },
  { icon: 'scan', title: '생각을 스캔해요', body: '내 답과 풀이를 넣고 오미의 질문에 답해요.' },
  { icon: 'stamp', title: '회복을 확인해요', body: '비슷한 문제를 풀고 회복 스탬프를 받아요.' },
];

export default function Join() {
  useDocumentTitle('학급 코드로 입장');
  useScrollTop();
  const [searchParams] = useSearchParams();
  const firebaseReady = firebaseConfigured();
  const [code, setCode] = useState((searchParams.get('code') ?? '').toUpperCase());
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const { data: classroomData } = useApiQuery<{ classrooms: PublicClassroom[] }>(
    '/public/classrooms',
  );

  const classrooms: PublicClassroom[] = classroomData?.classrooms ?? [];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (code.trim().length < 3) {
      setError('학급 코드를 확인해 주세요.');
      return;
    }
    if (nickname.trim().length < 1) {
      setError('별명을 입력해 주세요.');
      return;
    }
    setLoading(true);
    try {
      let authToken: string | null = null;
      if (firebaseReady) {
        await signInStudentAnonymously();
        authToken = await firebaseIdToken(true);
        if (!authToken) {
          throw new Error('학생 로그인 정보를 가져오지 못했어요. 다시 시도해 주세요.');
        }
      }
      const response = await api<{ token: string; classroom: Classroom }>('/join', {
        method: 'POST',
        body: { code: code.trim().toUpperCase(), nickname: nickname.trim() },
        token: authToken,
      });
      setSessionAndGo(response.token);
    } catch (caught) {
      const authCode = firebaseAuthErrorCode(caught);
      if (authCode === 'auth/operation-not-allowed') {
        setError('익명 로그인이 Firebase 콘솔에서 켜져 있는지 확인해 주세요.');
      } else {
        setError(caught instanceof Error ? caught.message : '입장하지 못했어요. 다시 시도해 주세요.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleDemo() {
    setError(null);
    setDemoLoading(true);
    try {
      const response = await api<{ token: string }>('/demo/student', {
        method: 'POST',
        token: null,
      });
      setSessionAndGo(response.token);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '체험 학생으로 입장하지 못했어요.');
    } finally {
      setDemoLoading(false);
    }
  }

  function setSessionAndGo(token: string) {
    setSession(token, 'student');
    refresh();
    navigate('/student');
  }

  return (
    <div className="public-page">
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <PublicHeader />
      <main id="main" tabIndex={-1} className="public-main">
        <div className="container join-layout">
          <section className="join-card panel panel--paper">
            <div className="join-card__head">
              <span className="eyebrow">탐구자 입장</span>
              <h1>생각 MRI 연구소에 오신 것을 환영해요.</h1>
              <p>
                선생님이 알려 준 학급 코드와 별명만 있으면 시작할 수 있어요. 실명은 필요
                없어요.
              </p>
            </div>

            <form className="join-form" onSubmit={handleSubmit} noValidate>
              <label className="field">
                <span className="field__label">학급 코드</span>
                <span className="field__input-wrap field__input-wrap--code">
                  <Icon name="key" size={18} />
                  <input
                    type="text"
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase().replace(/\s+/g, ''))}
                    placeholder="예: MRI-5-2"
                    maxLength={12}
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby="code-help"
                  />
                </span>
                <span id="code-help" className="field__hint">
                  선생님께 받은 코드를 그대로 입력해요. (예: MRI-5-2)
                </span>
              </label>

              <label className="field">
                <span className="field__label">별명</span>
                <span className="field__input-wrap">
                  <Icon name="user" size={18} />
                  <input
                    type="text"
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value.slice(0, 12))}
                    placeholder="예: 분수탐정"
                    maxLength={12}
                    autoComplete="off"
                    aria-describedby="nickname-help"
                  />
                </span>
                <span id="nickname-help" className="field__hint">
                  선생님과 친구들이 알아볼 수 있는 별명이면 충분해요. 12자까지.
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
                MRI 연구소 입장
              </Button>
            </form>

            {firebaseReady ? (
              <p className="join-note">
                <Icon name="shield" size={14} />
                별명만 사용하고, Firebase 익명 계정으로 참여해요. 실명은 필요 없어요.
              </p>
            ) : (
              <>
                <div className="join-divider">
                  <span>또는</span>
                </div>

                <Button
                  variant="secondary"
                  size="md"
                  full
                  icon="play"
                  loading={demoLoading}
                  onClick={handleDemo}
                >
                  예시 기록이 있는 체험 학생으로 둘러보기
                </Button>

                <p className="join-note">
                  <Icon name="info" size={14} />
                  체험 학생 ‘모리’는 지난 스캔 3개와 회복 기록을 가지고 있어요.
                </p>
              </>
            )}
          </section>

          <aside className="join-side">
            <div className="join-side__omi">
              <Omi expression="curious" size={142} float />
              <div className="join-side__bubble">
                <span>오미</span>
                <p>이 문제에서 무엇을 구해야 했는지 먼저 들려줄 수 있나요?</p>
              </div>
            </div>

            <div className="join-side__steps">
              <h2>입장하면 이렇게 진행돼요</h2>
              <ol>
                {JOIN_STEPS.map((step, index) => (
                  <li key={step.title}>
                    <span className="join-side__num mono">0{index + 1}</span>
                    <span className="join-side__icon">
                      <Icon name={step.icon} size={18} />
                    </span>
                    <div>
                      <strong>{step.title}</strong>
                      <p>{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {!firebaseReady ? (
              <div className="join-side__classes">
                <div className="join-side__classes-head">
                  <h2>체험용 학급</h2>
                  <span>클릭하면 코드가 채워져요</span>
                </div>
                <div className="class-code-list">
                  {classrooms.map((classroom) => (
                    <button
                      key={classroom.code}
                      type="button"
                      className="class-code"
                      onClick={() => setCode(classroom.code)}
                    >
                      <span className="class-code__name">{classroom.name}</span>
                      <span className="class-code__code mono">{classroom.code}</span>
                      <Icon name="arrow-up-right" size={15} />
                    </button>
                  ))}
                  {classrooms.length === 0 ? (
                    <p className="muted">학급 목록을 불러오는 중이에요.</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            <p className="join-side__teacher">
              선생님이신가요?{' '}
              <Link to="/login" className={buttonClass({ variant: 'quiet', size: 'sm' })}>
                교사실 들어가기
              </Link>
            </p>
          </aside>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
