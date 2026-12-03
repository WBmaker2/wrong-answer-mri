import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Problem, ScanStartResponse } from '../../../shared/contracts';
import { conceptLabel } from '../../../shared/concepts';
import { api } from '../../lib/api';
import { cn, difficultyLabel, gradeLabel, useApiQuery, useDocumentTitle } from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Omi } from '../../components/Omi';
import { ProblemMediaView } from '../../components/ProblemMedia';
import { StatusChip } from '../../components/Chips';
import { Button, buttonClass } from '../../components/ui/Button';
import { ScanProgress } from '../../components/report/ScanProgress';
import { useStudentData } from '../../components/ui/Shell';

const STUCK_STEPS = ['문제 읽기', '식을 세우기', '계산하기', '답 쓰기', '검토하기'];

export default function Intake() {
  const { problemId } = useParams<{ problemId: string }>();
  const { data: studentData } = useStudentData();
  const { data, loading, error } = useApiQuery<{ problem: Problem }>(
    problemId ? `/problems/${problemId}` : null,
  );
  const navigate = useNavigate();
  const [answer, setAnswer] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [stuckStep, setStuckStep] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  useDocumentTitle('오답 입력');

  const existing = data
    ? studentData.sessions.find((session) => session.problemId === data.problem.id)
    : undefined;

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (!data) return;
    setFormError(null);
    if (!answer.trim()) {
      setFormError('내가 고른 답을 먼저 적어 주세요.');
      return;
    }
    if (reasoning.trim().length < 10) {
      setFormError('풀이 과정을 10자 이상 들려주세요. 오미가 원인을 찾는 데 필요해요.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api<ScanStartResponse>('/scan/start', {
        method: 'POST',
        body: {
          problemId: data.problem.id,
          studentAnswer: answer.trim(),
          studentReasoning: reasoning.trim(),
          stuckStep: stuckStep || undefined,
        },
      });
      navigate(`/student/scan/${response.session.id}`);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '스캔을 시작하지 못했어요.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSubmit();
    }
  }

  if (loading) {
    return (
      <div className="container page">
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          문제를 불러오는 중…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container page">
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>문제를 불러오지 못했어요</h1>
          <p>{error ?? '문제를 찾을 수 없어요.'}</p>
          <Link to="/student/problems" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            문제 목록으로
          </Link>
        </div>
      </div>
    );
  }

  const problem = data.problem;

  return (
    <div className="container page intake-page">
      <div className="intake-head">
        <Link to="/student/problems" className="text-link">
          <Icon name="arrow-left" size={15} />
          문제 목록
        </Link>
        <div className="intake-head__title">
          <span className="eyebrow">오답 입력</span>
          <h1>어떻게 생각했는지 들려주세요.</h1>
          <p>정답은 스캔을 마친 뒤에 함께 봐요. 지금은 내 풀이가 더 중요해요.</p>
        </div>
        {existing ? (
          <div className="existing-scan">
            <StatusChip status={existing.status} />
            <span>이 문제로 진행 중인 스캔이 있어요.</span>
            <Link
              to={
                existing.status === 'retest'
                  ? `/student/retest/${existing.id}`
                  : existing.status === 'scanning'
                    ? `/student/scan/${existing.id}`
                    : `/student/report/${existing.id}`
              }
              className="text-link"
            >
              이어서 보기
              <Icon name="arrow-right" size={14} />
            </Link>
          </div>
        ) : null}
      </div>

      <div className="intake-layout">
        <div className="intake-main">
          <article className="panel panel--paper problem-detail">
            <div className="problem-detail__meta">
              <span className="problem-detail__grade">{gradeLabel(problem.grade)}</span>
              <span>{problem.unit}</span>
              <span className="problem-detail__difficulty">{difficultyLabel(problem.difficulty)}</span>
            </div>
            <h2>{problem.text}</h2>
            <ProblemMediaView media={problem.media} />
            <div className="problem-detail__concepts">
              {problem.conceptTags.map((tag) => (
                <span key={tag} className="concept-chip">
                  {conceptLabel(tag)}
                </span>
              ))}
            </div>
          </article>

          <form className="panel panel--paper intake-form" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
            <fieldset className="intake-fieldset">
              <legend className="intake-legend">
                <span className="intake-legend__num mono">01</span>
                내가 고른 답
              </legend>
              {problem.kind === 'choice' && problem.options ? (
                <div className="choice-grid">
                  {problem.options.map((option, index) => (
                    <label
                      key={option}
                      className={cn('choice-card', answer === option && 'is-selected')}
                    >
                      <input
                        type="radio"
                        name="student-answer"
                        value={option}
                        checked={answer === option}
                        onChange={() => setAnswer(option)}
                      />
                      <span className="choice-card__letter">{String.fromCharCode(65 + index)}</span>
                      <span className="choice-card__text mono">{option}</span>
                      <span className="choice-card__check" aria-hidden="true">
                        <Icon name="check" size={14} />
                      </span>
                    </label>
                  ))}
                </div>
              ) : problem.kind === 'essay' ? (
                <textarea
                  className="input input--area"
                  rows={3}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  placeholder="내가 고른 답이나 생각을 적어 주세요."
                  maxLength={120}
                  aria-label="내가 고른 답"
                />
              ) : (
                <div className="input-wrap">
                  <input
                    className="input"
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder="답을 적어 주세요. 예: 1/4, 26cm"
                    maxLength={120}
                    autoComplete="off"
                    aria-label="내가 고른 답"
                  />
                  <span className="input-wrap__suffix">
                    <Icon name="calculator" size={16} />
                  </span>
                </div>
              )}
            </fieldset>

            <fieldset className="intake-fieldset">
              <legend className="intake-legend">
                <span className="intake-legend__num mono">02</span>
                이렇게 풀었어요
              </legend>
              <p className="intake-help">
                계산 과정만 쓰지 말고, 왜 그렇게 생각했는지도 함께 적어 보세요.
                <span>최소 10자</span>
              </p>
              <textarea
                className="input input--area reasoning-input"
                rows={5}
                value={reasoning}
                onChange={(event) => setReasoning(event.target.value.slice(0, 500))}
                placeholder="예: 분모가 더 크면 숫자가 더 커 보여서 1/8을 골랐어요."
                maxLength={500}
                aria-describedby="reasoning-count"
                aria-label="풀이 과정"
              />
              <div className="intake-counter" id="reasoning-count">
                <span className={reasoning.trim().length < 10 ? 'is-short' : 'is-ok'}>
                  {reasoning.trim().length < 10
                    ? `조금 더 들려주세요 (${reasoning.trim().length}/10)`
                    : '오미가 읽을 준비가 됐어요'}
                </span>
                <span className="mono">{reasoning.length}/500</span>
              </div>
            </fieldset>

            <fieldset className="intake-fieldset">
              <legend className="intake-legend">
                <span className="intake-legend__num mono">03</span>
                이 단계에서 막혔어요
                <span className="intake-legend__optional">선택</span>
              </legend>
              <div className="stuck-options">
                {STUCK_STEPS.map((step) => (
                  <button
                    key={step}
                    type="button"
                    className={cn('stuck-chip', stuckStep === step && 'is-selected')}
                    aria-pressed={stuckStep === step}
                    onClick={() => setStuckStep(stuckStep === step ? '' : step)}
                  >
                    {stuckStep === step ? <Icon name="check" size={14} /> : null}
                    {step}
                  </button>
                ))}
              </div>
            </fieldset>

            {formError ? (
              <div className="form-error" role="alert">
                <Icon name="alert" size={17} />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="intake-submit">
              <Button
                type="submit"
                size="lg"
                pulse
                loading={submitting}
                iconRight="arrow-right"
              >
                스캔 시작
              </Button>
              <span className="intake-submit__hint">
                <Icon name="key" size={14} />
                Ctrl/Cmd + Enter
              </span>
            </div>
          </form>
        </div>

        <aside className="intake-side">
          <div className="scan-side-panel">
            <div className="scan-side-panel__grid" aria-hidden="true" />
            <div className="scan-side-panel__omi">
              <Omi expression="curious" size={128} float />
              <span className="mono-label">오미 · 생각 스캔 로봇</span>
            </div>
            <div className="scan-side-panel__bubble">
              <p>정답을 알려주기보다, 탐구자님이 스스로 찾도록 도울게요.</p>
            </div>
            <div className="scan-side-panel__rules">
              <div>
                <Icon name="lock" size={15} />
                <span>정답은 스캔 뒤에 함께 봐요</span>
              </div>
              <div>
                <Icon name="quote" size={15} />
                <span>한 번에 질문 하나만</span>
              </div>
              <div>
                <Icon name="clock" size={15} />
                <span>5~10분이면 충분해요</span>
              </div>
            </div>
          </div>

          <div className="panel panel--paper intake-progress-card">
            <span className="mono-label">스캔 순서</span>
            <ScanProgress current={1} compact />
            <p>답과 풀이를 넣으면 오미의 첫 질문이 시작돼요.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
