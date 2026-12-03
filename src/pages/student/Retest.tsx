import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import type {
  DiagnosticSession,
  MRIReport,
  Problem,
  RetestResponse,
} from '../../../shared/contracts';
import { api } from '../../lib/api';
import {
  caseLabel,
  cn,
  formatTime,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Omi } from '../../components/Omi';
import { StatusChip } from '../../components/Chips';
import { Button, buttonClass } from '../../components/ui/Button';
import { RecoveryStamp } from '../../components/report/MRIReport';
import { useStudentData } from '../../components/ui/Shell';

interface SessionDetail {
  session: DiagnosticSession;
  report: MRIReport | null;
  problem: Problem;
}

function RetestShell({ children }: { children: ReactNode }) {
  return <div className="container page retest-page">{children}</div>;
}

export default function Retest() {
  useDocumentTitle('회복 확인');
  const { sessionId } = useParams<{ sessionId: string }>();
  const { reload: reloadStudentData } = useStudentData();
  const { data, loading, error } = useApiQuery<SessionDetail>(
    sessionId ? `/sessions/${sessionId}` : null,
  );
  const [localSession, setLocalSession] = useState<DiagnosticSession | null>(null);
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RetestResponse | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.session) setLocalSession(data.session);
  }, [data]);

  if (loading) {
    return (
      <RetestShell>
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          회복 확인을 준비하는 중…
        </div>
      </RetestShell>
    );
  }

  if (error || !data) {
    return (
      <RetestShell>
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>회복 확인을 불러오지 못했어요</h1>
          <p>{error ?? '스캔을 찾을 수 없어요.'}</p>
          <Link to="/student" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            홈으로
          </Link>
        </div>
      </RetestShell>
    );
  }

  const session = localSession ?? data.session;
  const report = data.report;
  const retest = session.retest;
  const attempts = retest?.attempts ?? [];
  const recovered = session.status === 'recovered' || result?.recovered;
  const needsHelp = result?.nextAction === 'teacher_help' || session.status === 'paused';
  const distressed = session.flags.includes('student_distress');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!sessionId) return;
    setFormError(null);
    if (!answer.trim()) {
      setFormError('답을 적어 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api<RetestResponse>('/scan/retest', {
        method: 'POST',
        body: { sessionId, answer: answer.trim() },
      });
      setResult(response);
      setLocalSession(response.session);
      setAnswer('');
      if (response.recovered || response.nextAction === 'teacher_help') {
        reloadStudentData();
      }
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '답을 제출하지 못했어요.');
    } finally {
      setSubmitting(false);
    }
  }

  if (recovered) {
    const revealed = session.retest?.revealedAnswer;
    return (
      <RetestShell>
        <div className="scan-state-card panel panel--paper retest-recovered">
          <RecoveryStamp size="lg" date={session.completedAt} />
          <span className="eyebrow">회복 확인</span>
          <h1>스스로 풀어냈어요.</h1>
          <p>
            {result?.feedback ??
              report?.studentMessage ??
              '이번 유사문제를 내 힘으로 풀었어요. 회복은 완벽히 이해했다는 뜻이 아니라, 이번 문제를 스스로 해냈다는 뜻이에요.'}
          </p>
          {revealed ? (
            <div className="retest-recovered__answer">
              <span className="mono-label">내가 고른 답</span>
              <strong className="mono">{revealed}</strong>
              <span className="retest-recovered__correct">
                <Icon name="check-circle" size={15} /> 정답
              </span>
            </div>
          ) : null}
          <div className="scan-state-card__actions">
            <Link
              to={`/student/report/${session.id}`}
              className={buttonClass({ variant: 'primary', size: 'lg', pulse: true })}
            >
              MRI 리포트 보기
              <Icon name="arrow-right" size={17} />
            </Link>
            <Link to="/student/history" className={buttonClass({ variant: 'secondary', size: 'md' })}>
              내 기록 보기
            </Link>
            <Link to="/student" className={buttonClass({ variant: 'ghost', size: 'md' })}>
              홈으로
            </Link>
          </div>
        </div>
      </RetestShell>
    );
  }

  if (needsHelp) {
    return (
      <RetestShell>
        <div className="scan-state-card panel panel--paper">
          <Omi expression="careful" size={150} float />
          <span className="eyebrow">{distressed ? '잠시 멈춤' : '선생님과 함께'}</span>
          <h1>
            {distressed ? '잠시 쉬어 가도 괜찮아요.' : '두 번의 연습 끝에, 함께 볼 시간이에요.'}
          </h1>
          <p>
            {distressed
              ? '오미가 스캔을 멈추고 선생님께 알려드렸어요. 준비되면 선생님과 함께 천천히 다시 볼 수 있어요.'
              : result?.feedback ??
                '한 번 더 연습해 볼 수 있어요. 이번엔 선생님과 함께 천천히 확인해 볼까요?'}
          </p>
          <div className="scan-state-card__actions">
            <Link to={`/student/report/${session.id}`} className={buttonClass({ variant: 'primary', size: 'md' })}>
              리포트 보기
            </Link>
            <Link to="/student" className={buttonClass({ variant: 'secondary', size: 'md' })}>
              홈으로
            </Link>
          </div>
        </div>
      </RetestShell>
    );
  }

  if (session.status !== 'retest' || !retest) {
    return (
      <RetestShell>
        <div className="scan-state-card panel panel--paper">
          <Omi expression={session.status === 'scanning' ? 'scanning' : 'thinking'} size={140} float />
          <span className="eyebrow">회복 확인</span>
          <h1>
            {session.status === 'scanning'
              ? '아직 스캔이 진행 중이에요.'
              : '지금은 회복 확인을 할 수 없어요.'}
          </h1>
          <p>
            {session.status === 'scanning'
              ? '오미와의 대화를 마치면 유사문제가 열려요.'
              : '리포트에서 현재 상태를 확인해 주세요.'}
          </p>
          <div className="scan-state-card__actions">
            <Link
              to={
                session.status === 'scanning'
                  ? `/student/scan/${session.id}`
                  : `/student/report/${session.id}`
              }
              className={buttonClass({ variant: 'primary', size: 'md', pulse: true })}
            >
              {session.status === 'scanning' ? '스캔 이어서' : '리포트 보기'}
            </Link>
            <Link to="/student" className={buttonClass({ variant: 'ghost', size: 'md' })}>
              홈으로
            </Link>
          </div>
        </div>
      </RetestShell>
    );
  }

  const attemptNumber = Math.min(attempts.length + 1, 2);

  return (
    <RetestShell>
      <div className="retest-topbar">
        <Link to={`/student/report/${session.id}`} className="text-link">
          <Icon name="arrow-left" size={15} />
          MRI 리포트
        </Link>
        <div className="retest-topbar__case">
          <span className="mono">{caseLabel(session.caseNumber)}</span>
          <StatusChip status={session.status} />
        </div>
        <span className="retest-topbar__attempt">
          {attemptNumber}번째 시도 <span>/ 2</span>
        </span>
      </div>

      <header className="retest-head">
        <span className="eyebrow">회복 확인</span>
        <h1>비슷한 문제로 확인해 볼까요?</h1>
        <p>
          처방을 한 번 더 떠올리고, 같은 개념의 새 문제를 풀어 보세요. 정답은 제출한 뒤에
          함께 확인해요.
        </p>
      </header>

      <div className="retest-layout">
        <div className="retest-main">
          <article className="retest-problem">
            <div className="retest-problem__head">
              <span className="mono-label">유사문제 · {attemptNumber}번째</span>
              <span className="retest-problem__concept">
                {attempts.length > 0 ? '한 번 더' : '회복 확인'}
              </span>
            </div>
            <h2>{retest.text}</h2>
            <p className="retest-problem__note">
              <Icon name="lightbulb" size={15} />
              {session.prescription?.title
                ? `‘${session.prescription.title}’만 기억하고 풀어 보세요.`
                : '리포트의 한 조각 처방을 먼저 떠올려 보세요.'}
            </p>
          </article>

          {result && result.nextAction === 'try_again' ? (
            <div className="retest-feedback retest-feedback--retry" role="status">
              <Icon name="refresh" size={18} />
              <div>
                <strong>한 번 더 볼까요?</strong>
                <p>{result.feedback}</p>
              </div>
            </div>
          ) : null}

          <form className="retest-form panel panel--paper" onSubmit={handleSubmit}>
            <label className="field">
              <span className="field__label">내 답</span>
              <span className="field__input-wrap">
                <Icon name="calculator" size={18} />
                <input
                  className="input"
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  placeholder="답을 적어 주세요."
                  maxLength={80}
                  autoComplete="off"
                  autoFocus
                />
              </span>
            </label>
            {formError ? (
              <div className="form-error" role="alert">
                <Icon name="alert" size={16} />
                <span>{formError}</span>
              </div>
            ) : null}
            <div className="retest-form__actions">
              <span className="retest-form__hint">
                <Icon name="lock" size={14} />
                제출한 뒤 정답을 함께 확인해요
              </span>
              <Button
                type="submit"
                size="lg"
                pulse
                loading={submitting}
                iconRight="arrow-right"
              >
                제출
              </Button>
            </div>
          </form>

          {attempts.length > 0 ? (
            <div className="retest-attempts">
              <div className="retest-attempts__head">
                <span className="mono-label">시도 기록</span>
                <span>{attempts.length}번 시도</span>
              </div>
              <ul>
                {attempts.map((attempt, index) => (
                  <li key={`${attempt.attemptedAt}-${index}`}>
                    <span className="retest-attempts__num mono">{index + 1}</span>
                    <span className="retest-attempts__answer mono">{attempt.answer}</span>
                    <span
                      className={cn(
                        'retest-attempts__result',
                        attempt.correct ? 'is-correct' : 'is-retry',
                      )}
                    >
                      {attempt.correct ? (
                        <>
                          <Icon name="check-circle" size={14} /> 회복
                        </>
                      ) : (
                        <>
                          <Icon name="refresh" size={14} /> 한 번 더
                        </>
                      )}
                    </span>
                    <span className="retest-attempts__time">{formatTime(attempt.attemptedAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <aside className="retest-side">
          <div className={cn('retest-rx', attempts.length > 0 && 'is-highlighted')}>
            <div className="retest-rx__head">
              <span className="mono-label">한 조각 처방</span>
              <Icon name="spark" size={18} />
            </div>
            <h2>{session.prescription?.title ?? '처방을 다시 봐요'}</h2>
            <p>{session.prescription?.body}</p>
            {session.prescription?.example ? (
              <div className="retest-rx__example">{session.prescription.example}</div>
            ) : null}
            {session.prescription?.nextQuestion ? (
              <div className="retest-rx__next">
                <Icon name="lightbulb" size={14} />
                {session.prescription.nextQuestion}
              </div>
            ) : null}
          </div>

          <div className="retest-side__omi">
            <Omi expression={attempts.length > 0 ? 'thinking' : 'curious'} size={112} float />
            <p>
              {attempts.length > 0
                ? '괜찮아요. 한 번 더 천천히 생각해 볼까요?'
                : '정답을 서두르지 않아도 괜찮아요. 내가 아는 것부터 적용해 봐요.'}
            </p>
          </div>

          <div className="retest-side__links">
            <Link to={`/student/report/${session.id}`} className="text-link">
              <Icon name="file" size={15} />
              MRI 리포트 다시 보기
            </Link>
            <Link to="/student" className="text-link">
              <Icon name="home" size={15} />
              홈으로
            </Link>
          </div>
        </aside>
      </div>
    </RetestShell>
  );
}
