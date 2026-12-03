import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  DiagnosticSession,
  MRIReport,
  Problem,
  ScanFinishResponse,
  ScanReplyResponse,
} from '../../../shared/contracts';
import { conceptLabel } from '../../../shared/concepts';
import { api } from '../../lib/api';
import { ProblemMediaView } from '../../components/ProblemMedia';
import {
  caseLabel,
  cn,
  difficultyLabel,
  formatTime,
  gradeLabel,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Omi } from '../../components/Omi';
import { StatusChip } from '../../components/Chips';
import { Button, buttonClass } from '../../components/ui/Button';
import { ScanProgress } from '../../components/report/ScanProgress';
import { RecoveryStamp } from '../../components/report/MRIReport';
import { useStudentData } from '../../components/ui/Shell';

interface SessionDetail {
  session: DiagnosticSession;
  report: MRIReport | null;
  problem: Problem;
}

function ScanPaused({
  session,
  report,
}: {
  session: DiagnosticSession;
  report: MRIReport | null;
}) {
  const lastSystem = [...session.turns].reverse().find((turn) => turn.role === 'system');
  return (
    <div className="container page scan-state-page">
      <div className="scan-state-card panel panel--paper">
        <Omi expression="careful" size={150} float />
        <span className="eyebrow">잠시 멈춤</span>
        <h1>잠시 쉬어 가도 괜찮아요.</h1>
        <p>
          오미가 스캔을 멈추고 선생님께 알려드렸어요. 준비되면 선생님과 함께 천천히 다시
          볼 수 있어요.
        </p>
        {lastSystem ? <blockquote>“{lastSystem.text}”</blockquote> : null}
        <div className="scan-state-card__actions">
          <Link to="/student" className={buttonClass({ variant: 'primary', size: 'md' })}>
            홈으로
          </Link>
          {report ? (
            <Link
              to={`/student/report/${session.id}`}
              className={buttonClass({ variant: 'secondary', size: 'md' })}
            >
              리포트 보기
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ScanDone({ session, report }: { session: DiagnosticSession; report: MRIReport | null }) {
  const recovered = session.status === 'recovered';
  const target = recovered || report ? `/student/report/${session.id}` : `/student`;
  return (
    <div className="container page scan-state-page">
      <div className="scan-state-card panel panel--paper">
        {recovered ? (
          <RecoveryStamp size="lg" date={session.completedAt} />
        ) : (
          <Omi expression="aha" size={140} float />
        )}
        <span className="eyebrow">{recovered ? '회복 확인' : '스캔 완료'}</span>
        <h1>{recovered ? '스스로 풀어냈어요.' : '생각 스캔이 끝났어요.'}</h1>
        <p>
          {recovered
            ? '이번 유사문제를 스스로 풀었어요. 회복은 완벽히 이해했다는 뜻이 아니라, 이번 문제를 내 힘으로 풀었다는 뜻이에요.'
            : '오미가 끊긴 부분을 찾았어요. 리포트에서 원인과 한 조각 처방을 확인해 볼까요?'}
        </p>
        <div className="scan-state-card__actions">
          <Link to={target} className={buttonClass({ variant: 'primary', size: 'md', pulse: true })}>
            {recovered ? '내 기록 보기' : 'MRI 리포트 보기'}
            <Icon name="arrow-right" size={16} />
          </Link>
          <Link to="/student" className={buttonClass({ variant: 'ghost', size: 'md' })}>
            홈으로
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Scan() {
  useDocumentTitle('생각 스캔');
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { reload: reloadStudentData } = useStudentData();
  const { data, loading, error } = useApiQuery<SessionDetail>(
    sessionId ? `/sessions/${sessionId}` : null,
  );
  const [session, setSession] = useState<DiagnosticSession | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [shouldFinish, setShouldFinish] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'problem' | 'omi'>('omi');
  const transcriptRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (data?.session) {
      setSession(data.session);
      const lastOmi = [...data.session.turns].reverse().find((turn) => turn.role === 'omi');
      setShouldFinish(
        data.session.turnCount >= 4 ||
          Boolean(lastOmi?.text.includes('생각을 충분히 들었어요')),
      );
    }
  }, [data]);

  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [session?.turns.length, sending]);

  useEffect(() => {
    if (session?.status === 'scanning' && !sending) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 200);
      return () => window.clearTimeout(timer);
    }
  }, [session?.status, sending]);

  if (loading) {
    return (
      <div className="container page">
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          스캔 기록을 불러오는 중…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container page">
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>스캔을 불러오지 못했어요</h1>
          <p>{error ?? '스캔을 찾을 수 없어요.'}</p>
          <Link to="/student" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            홈으로
          </Link>
        </div>
      </div>
    );
  }

  const current = session ?? data.session;
  const problem = data.problem;
  const report = data.report;

  if (current.status === 'paused') return <ScanPaused session={current} report={report} />;
  if (current.status !== 'scanning') return <ScanDone session={current} report={report} />;

  const studentTurns = current.turns.filter((turn) => turn.role === 'student').length;
  const finishEnabled = studentTurns >= 2;
  const step: 1 | 2 | 3 | 4 = finishing
    ? 4
    : shouldFinish || studentTurns >= 2
      ? 3
      : studentTurns >= 1
        ? 2
        : 1;
  const lastOmiTurn = [...current.turns].reverse().find((turn) => turn.role === 'omi');
  const expression = sending ? 'scanning' : shouldFinish ? 'aha' : studentTurns >= 1 ? 'thinking' : 'curious';

  async function handleSend(event?: FormEvent) {
    event?.preventDefault();
    if (!sessionId || sending || !message.trim()) return;
    if (message.trim().length < 2) {
      setFormError('두 글자 이상으로 들려주세요.');
      return;
    }
    setFormError(null);
    setNotice(null);
    const text = message.trim();
    const localTurnId = `local-${Date.now()}`;
    setMessage('');
    setSending(true);
    setMobileTab('omi');
    setSession((previous) =>
      previous
        ? {
            ...previous,
            turns: [
              ...previous.turns,
              {
                id: localTurnId,
                role: 'student',
                text,
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : previous,
    );
    try {
      const response = await api<ScanReplyResponse>('/scan/reply', {
        method: 'POST',
        body: { sessionId, message: text },
      });
      setShouldFinish(response.shouldFinish);
      setSession((previous) =>
        previous
          ? {
              ...previous,
              status: response.status,
              turnCount: response.turnCount,
              turns: [
                ...previous.turns,
                {
                  id: `omi-${Date.now()}`,
                  role: 'omi',
                  text: response.omi.message,
                  probeType: response.omi.probeType,
                  hypothesis: response.omi.hypothesis,
                  evidence: response.omi.evidence,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : previous,
      );
      if (response.omi.paused || response.status === 'paused') {
        setSession((previous) => (previous ? { ...previous, status: 'paused' } : previous));
        reloadStudentData();
      }
    } catch (caught) {
      setMessage(text);
      setSession((previous) =>
        previous
          ? {
              ...previous,
              turns: previous.turns.filter((turn) => turn.id !== localTurnId),
            }
          : previous,
      );
      setFormError(caught instanceof Error ? caught.message : '답변을 보내지 못했어요.');
    } finally {
      setSending(false);
    }
  }

  async function handleFinish() {
    if (!sessionId || finishing || !finishEnabled) return;
    setFormError(null);
    setFinishing(true);
    try {
      await api<ScanFinishResponse>('/scan/finish', {
        method: 'POST',
        body: { sessionId },
      });
      reloadStudentData();
      navigate(`/student/report/${sessionId}`);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '리포트를 만들지 못했어요.');
      setFinishing(false);
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSend();
    }
  }

  const quickReplies = ['모르겠어요', '다시 생각해 볼게요', '이 부분이 헷갈려요'];

  return (
    <div className="container scan-page">
      <div className="scan-topbar">
        <Link to="/student/problems" className="text-link">
          <Icon name="arrow-left" size={15} />
          문제 목록
        </Link>
        <div className="scan-topbar__case">
          <span className="mono">{caseLabel(current.caseNumber)}</span>
          <StatusChip status={current.status} />
        </div>
        <span className="scan-topbar__hint">
          <Icon name="clock" size={15} />
          5~10분
        </span>
      </div>

      <ScanProgress current={step} />

      <div className="scan-mobile-tabs" role="group" aria-label="스캔 화면 전환">
        <button
          type="button"
          aria-pressed={mobileTab === 'problem'}
          className={cn('scan-mobile-tabs__btn', mobileTab === 'problem' && 'is-active')}
          onClick={() => setMobileTab('problem')}
        >
          <Icon name="file" size={16} />
          문제와 내 풀이
        </button>
        <button
          type="button"
          aria-pressed={mobileTab === 'omi'}
          className={cn('scan-mobile-tabs__btn', mobileTab === 'omi' && 'is-active')}
          onClick={() => setMobileTab('omi')}
        >
          <Icon name="scan" size={16} />
          오미와 스캔
        </button>
      </div>

      <div className="scan-console">
        <section
          className={cn(
            'scan-console__problem',
            mobileTab === 'omi' && 'is-hidden-mobile',
          )}
          aria-label="문제와 내 풀이"
        >
          <article className="scan-problem-card">
            <div className="scan-problem-card__meta">
              <span className="scan-problem-card__grade">{gradeLabel(problem.grade)}</span>
              <span>{problem.unit}</span>
              <span className="scan-problem-card__difficulty">
                {difficultyLabel(problem.difficulty)}
              </span>
            </div>
            <h1>{problem.text}</h1>
            <ProblemMediaView media={problem.media} />
            <div className="scan-problem-card__concepts">
              {problem.conceptTags.map((tag) => (
                <span key={tag} className="concept-chip">
                  {conceptLabel(tag)}
                </span>
              ))}
            </div>
          </article>

          <div className="scan-my-answer">
            <div className="scan-my-answer__block">
              <span className="mono-label">내가 쓴 답</span>
              <p className="mono">{current.studentAnswer}</p>
            </div>
            <div className="scan-my-answer__block">
              <span className="mono-label">내 풀이</span>
              <p>{current.studentReasoning}</p>
            </div>
            {current.stuckStep ? (
              <div className="scan-my-answer__stuck">
                <Icon name="flag" size={14} />
                막힌 단계 · {current.stuckStep}
              </div>
            ) : null}
          </div>

          <div className="scan-answer-note">
            <Icon name="lock" size={16} />
            <p>
              정답은 리포트에서 함께 봐요. 지금은 내가 고른 이유를 들려주는 게 먼저예요.
            </p>
          </div>

          <div className="scan-transcript scan-transcript--mobile-preview">
            <div className="scan-transcript__head">
              <span className="mono-label">오미와의 대화</span>
              <span>{current.turns.filter((turn) => turn.role === 'omi').length}번의 질문</span>
            </div>
            <div className="scan-transcript__preview">
              {lastOmiTurn ? (
                <>
                  <span className="scan-transcript__preview-avatar">
                    <Omi expression={expression} size={40} />
                  </span>
                  <p>{lastOmiTurn.text}</p>
                </>
              ) : null}
            </div>
          </div>
        </section>

        <section
          className={cn('scan-console__omi', mobileTab === 'problem' && 'is-hidden-mobile')}
          aria-label="오미와의 스캔 대화"
        >
          <div className="scan-console__grid" aria-hidden="true" />
          <header className="omi-panel__head">
            <div className="omi-panel__identity">
              <span className="omi-panel__avatar">
                <Omi expression={expression} size={68} />
              </span>
              <div>
                <strong>오미</strong>
                <span>생각 스캔 로봇</span>
              </div>
            </div>
            <span className={cn('omi-panel__status', sending && 'is-thinking')}>
              <i aria-hidden="true" />
              {sending ? '생각을 읽는 중' : shouldFinish ? '스캔 완료' : '스캔 중'}
            </span>
          </header>

          <div
            className="scan-transcript"
            ref={transcriptRef}
            role="log"
            aria-live="polite"
            aria-label="오미와의 대화"
            tabIndex={0}
          >
            {current.turns.map((turn, index) => {
              if (turn.role === 'system') {
                return (
                  <div key={turn.id} className="scan-system">
                    <Icon name="info" size={14} />
                    <span>{turn.text}</span>
                  </div>
                );
              }
              const isLastOmi =
                turn.role === 'omi' &&
                !current.turns.slice(index + 1).some((next) => next.role === 'omi');
              return (
                <div
                  key={turn.id}
                  className={cn(
                    'scan-bubble-row',
                    turn.role === 'omi' ? 'scan-bubble-row--omi' : 'scan-bubble-row--student',
                  )}
                >
                  {turn.role === 'omi' ? (
                    <span className="scan-bubble__avatar" aria-hidden="true">
                      <Omi
                        expression={isLastOmi ? expression : 'curious'}
                        size={40}
                      />
                    </span>
                  ) : null}
                  <div className="scan-bubble-wrap">
                    <span className="scan-bubble__who">
                      {turn.role === 'omi' ? '오미' : '나'}
                      <span className="scan-bubble__time">{formatTime(turn.createdAt)}</span>
                    </span>
                    <div
                      className={cn(
                        'scan-bubble',
                        turn.role === 'omi' ? 'scan-bubble--omi' : 'scan-bubble--student',
                        isLastOmi && 'is-current',
                      )}
                    >
                      {turn.text}
                    </div>
                  </div>
                </div>
              );
            })}
            {sending ? (
              <div className="scan-bubble-row scan-bubble-row--omi">
                <span className="scan-bubble__avatar" aria-hidden="true">
                  <Omi expression="scanning" size={40} />
                </span>
                <div className="scan-bubble scan-bubble--omi scan-bubble--typing" aria-label="오미가 생각 중">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            ) : null}
          </div>

          {notice ? (
            <div className="scan-notice" role="status">
              <Icon name="info" size={16} />
              <p>{notice}</p>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setNotice(null)}
                aria-label="안내 닫기"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
          ) : null}

          {shouldFinish ? (
            <div className="scan-finish-banner">
              <div>
                <span className="mono-label">스캔 완료</span>
                <strong>생각을 충분히 들었어요.</strong>
                <p>이제 끊긴 부분을 정리한 MRI 리포트를 볼까요?</p>
              </div>
              <Button
                size="md"
                pulse
                loading={finishing}
                onClick={handleFinish}
                iconRight="arrow-right"
              >
                MRI 리포트 보기
              </Button>
            </div>
          ) : (
            <form className="scan-reply" onSubmit={handleSend}>
              <label className="sr-only" htmlFor="scan-message">
                오미에게 보낼 답변
              </label>
              <textarea
                id="scan-message"
                ref={inputRef}
                className="scan-reply__input"
                rows={3}
                value={message}
                onChange={(event) => setMessage(event.target.value.slice(0, 500))}
                onKeyDown={handleTextareaKeyDown}
                placeholder="오미에게 내 생각을 들려주세요."
                maxLength={500}
                disabled={sending}
                aria-describedby="scan-reply-help"
              />
              <div className="scan-reply__meta" id="scan-reply-help">
                <span>정답을 몰라도 괜찮아요. 지금 든 생각을 적어 주세요.</span>
                <span className="mono">{message.length}/500</span>
              </div>
              <div className="scan-reply__quick">
                {quickReplies.map((reply) => (
                  <button
                    key={reply}
                    type="button"
                    className="scan-quick"
                    onClick={() => {
                      setMessage(reply);
                      inputRef.current?.focus();
                    }}
                    disabled={sending}
                  >
                    {reply}
                  </button>
                ))}
              </div>
              <div className="scan-reply__actions">
                <span className="scan-reply__shortcut">
                  <Icon name="key" size={13} />
                  Ctrl/Cmd + Enter
                </span>
                <Button
                  type="submit"
                  size="md"
                  pulse
                  loading={sending}
                  disabled={!message.trim()}
                  iconRight="send"
                >
                  답변 보내기
                </Button>
              </div>
            </form>
          )}

          {formError ? (
            <div className="form-error form-error--dark" role="alert">
              <Icon name="alert" size={16} />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="scan-console__footer">
            <button
              type="button"
              className="text-btn text-btn--light"
              onClick={() =>
                setNotice(
                  '정답은 스캔을 마친 뒤에 함께 볼까요? 지금은 그 답을 고른 이유가 더 궁금해요.',
                )
              }
            >
              <Icon name="lock" size={14} />
              정답 알려줘
            </button>
            {!shouldFinish ? (
              <button
                type="button"
                className={cn('text-btn text-btn--light', !finishEnabled && 'is-disabled')}
                onClick={handleFinish}
                disabled={!finishEnabled || finishing}
                title={
                  finishEnabled
                    ? '지금까지의 대화로 리포트를 만들어요.'
                    : '두 번 이상 답하면 리포트를 만들 수 있어요.'
                }
              >
                <Icon name="file" size={14} />
                스캔 마치기
              </button>
            ) : (
              <span className="scan-console__finish-hint">
                <Icon name="check-circle" size={14} />
                리포트를 만들 준비가 됐어요
              </span>
            )}
          </div>

          {finishing ? (
            <div className="scan-finishing" role="status">
              <Omi expression="scanning" size={128} float />
              <strong>MRI 리포트를 만들고 있어요</strong>
              <p>대화에서 근거를 모으고, 한 조각 처방을 준비하는 중이에요.</p>
              <span className="scan-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
