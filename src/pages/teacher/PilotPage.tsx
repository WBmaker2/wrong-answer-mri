import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type {
  ErrorType,
  EvalSubject,
  PilotAnalytics,
  PilotCalibrationBand,
  PilotErrorTypePair,
  PilotErrorTypeStat,
  PilotSubjectStats,
  TeacherEvalItem,
  TeacherEvalResponse,
} from '../../../shared/contracts';
import {
  ERROR_ORDER,
  ERROR_TYPES,
  conceptEntriesForSubject,
  conceptLabel,
  subjectLabel,
} from '../../../shared/concepts';
import { api, apiBlob, downloadBlob } from '../../lib/api';
import { cn, formatDate, useApiQuery, useDocumentTitle } from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { ErrorTypeChip } from '../../components/Chips';
import { MetricGrid, StatCard } from '../../components/teacher/StatCard';
import { Button, buttonClass } from '../../components/ui/Button';
import { EmptyState, PageHeader, useTeacherData } from '../../components/ui/Shell';
import { useToast } from '../../components/ui/Toast';

type Tab = 'analytics' | 'labels';

function latency(value: number | null): string {
  if (value === null) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(1)}초`;
  return `${value}ms`;
}

function money(value: number | null): string {
  if (value === null) return '—';
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function rateLabel(value: number | null): string {
  return value === null ? '표본 없음' : `${Math.round(value * 100)}%`;
}

function StatTableRow({ stats }: { stats: PilotSubjectStats }) {
  return (
    <tr>
      <th scope="row">{stats.label}</th>
      <td className="mono">{stats.scans}</td>
      <td className="mono">{stats.aiDiagnosed}</td>
      <td className="mono">{stats.teacherLabeled}</td>
      <td className="mono">{rateLabel(stats.ai.exactAgreement)}</td>
      <td className="mono">{rateLabel(stats.ai.errorTypeAgreement)}</td>
      <td className="mono">{rateLabel(stats.ai.conceptAgreement)}</td>
      <td className="mono">{stats.corrected}건</td>
      <td className="mono">{latency(stats.diagnosisAvgLatencyMs)}</td>
      <td className="mono">{stats.inputTokens.toLocaleString()}</td>
      <td className="mono">{stats.outputTokens.toLocaleString()}</td>
      <td className="mono">{money(stats.estimatedCostUsd)}</td>
    </tr>
  );
}

function CalibrationPanel({ rows }: { rows: PilotCalibrationBand[] }) {
  return (
    <div className="pilot-quality__block">
      <div className="pilot-quality__head">
        <span className="mono-label">신뢰도 보정</span>
        <Icon name="target" size={16} />
      </div>
      <p className="pilot-quality__hint">
        AI가 말한 신뢰도가 실제 교사 라벨 일치와 맞는지 봐요.
      </p>
      <table className="pilot-mini-table">
        <thead>
          <tr>
            <th scope="col">신뢰도</th>
            <th scope="col">비교</th>
            <th scope="col">정확 일치</th>
            <th scope="col">일치율</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.band}>
              <th scope="row">{row.label}</th>
              <td className="mono">{row.comparedSessions}</td>
              <td className="mono">{row.exactMatches}</td>
              <td className="mono">{rateLabel(row.exactAgreement)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ErrorTypePanel({ rows }: { rows: PilotErrorTypeStat[] }) {
  return (
    <div className="pilot-quality__block">
      <div className="pilot-quality__head">
        <span className="mono-label">교사 라벨별 일치</span>
        <Icon name="layers" size={16} />
      </div>
      <p className="pilot-quality__hint">
        교사가 정한 오류 유형마다 AI가 얼마나 맞았는지 봐요.
      </p>
      {rows.length === 0 ? (
        <p className="muted">교사 라벨이 쌓이면 나타나요.</p>
      ) : (
        <ul className="pilot-quality__list">
          {rows.map((row) => (
            <li key={row.errorType}>
              <ErrorTypeChip type={row.errorType} size="sm" />
              <span className="mono">{row.total}건</span>
              <strong className="mono">{rateLabel(row.aiExactAgreement)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ErrorPairPanel({ rows }: { rows: PilotErrorTypePair[] }) {
  return (
    <div className="pilot-quality__block">
      <div className="pilot-quality__head">
        <span className="mono-label">오류 유형 혼동</span>
        <Icon name="shuffle" size={16} />
      </div>
      <p className="pilot-quality__hint">
        AI 라벨과 교사 라벨의 오류 유형이 달라진 조합이에요.
      </p>
      {rows.length === 0 ? (
        <p className="muted">아직 오류 유형이 어긋난 사례가 없어요.</p>
      ) : (
        <ul className="pilot-quality__pairs">
          {rows.map((row) => (
            <li key={`${row.aiErrorType}-${row.teacherErrorType}`}>
              <ErrorTypeChip type={row.aiErrorType} size="sm" />
              <Icon name="arrow-right" size={13} />
              <ErrorTypeChip type={row.teacherErrorType} size="sm" />
              <strong className="mono">{row.count}건</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EvalLabelCard({
  item,
  saving,
  resetting,
  onSave,
  onReset,
}: {
  item: TeacherEvalItem;
  saving: boolean;
  resetting: boolean;
  onSave: (value: { errorType: ErrorType; conceptTag: string; note: string }) => void;
  onReset: () => void;
}) {
  const [errorType, setErrorType] = useState<ErrorType>(
    item.label?.errorType ?? item.proposedErrorType,
  );
  const [conceptTag, setConceptTag] = useState(
    item.label?.conceptTag ?? item.proposedConceptTag,
  );
  const [note, setNote] = useState(item.label?.note ?? '');
  const concepts = conceptEntriesForSubject(item.subject);

  useEffect(() => {
    setErrorType(item.label?.errorType ?? item.proposedErrorType);
    setConceptTag(item.label?.conceptTag ?? item.proposedConceptTag);
    setNote(item.label?.note ?? '');
  }, [item.id, item.label?.labeledAt, item.label?.errorType, item.label?.conceptTag, item.proposedErrorType, item.proposedConceptTag]);

  const changed =
    errorType !== item.proposedErrorType || conceptTag !== item.proposedConceptTag;

  return (
    <article className="eval-card" id={`eval-${item.id}`}>
      <div className="eval-card__head">
        <div>
          <span className="eval-card__meta">
            {subjectLabel(item.subject)} · {item.grade}학년 · {item.unit}
          </span>
          <h3>{item.prompt}</h3>
        </div>
        <span className={cn('eval-status', item.label ? 'is-confirmed' : 'is-proposed')}>
          <Icon name={item.label ? 'check-circle' : 'edit'} size={14} />
          {item.label ? '교사 확정' : '제안 라벨'}
        </span>
      </div>

      <div className="eval-card__sample">
        <div>
          <span className="mono-label">학생 답</span>
          <p>{item.answer}</p>
        </div>
        <div>
          <span className="mono-label">학생 풀이</span>
          <p>{item.reasoning}</p>
        </div>
      </div>

      <details className="eval-card__transcript">
        <summary>
          <span>스캔 대화 {item.replies.length}개</span>
          <Icon name="chevron-down" size={15} />
        </summary>
        <ol>
          {item.replies.map((reply, index) => (
            <li key={`${item.id}-reply-${index}`}>
              <span className="mono">{index + 1}</span>
              <span>{reply}</span>
            </li>
          ))}
        </ol>
      </details>

      <div className="eval-card__proposal">
        <Icon name="info" size={14} />
        <span>
          제안: <ErrorTypeChip type={item.proposedErrorType} size="sm" />{' '}
          {conceptLabel(item.proposedConceptTag)}
          {changed ? ' · 교사 라벨을 수정 중이에요.' : ''}
        </span>
      </div>

      <div className="field-grid field-grid--3">
        <label className="field">
          <span className="field__label">최종 오류 유형</span>
          <select
            className="input"
            value={errorType}
            onChange={(event) => setErrorType(event.target.value as ErrorType)}
          >
            {ERROR_ORDER.map((type) => (
              <option key={type} value={type}>
                {ERROR_TYPES[type].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">최종 개념 태그</span>
          <select
            className="input"
            value={conceptTag}
            onChange={(event) => setConceptTag(event.target.value)}
          >
            {concepts.map(([tag, label]) => (
              <option key={tag} value={tag}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">메모 (선택)</span>
          <input
            className="input"
            value={note}
            onChange={(event) => setNote(event.target.value.slice(0, 300))}
            placeholder="라벨을 정한 이유"
            maxLength={300}
          />
        </label>
      </div>

      <div className="eval-card__actions">
        {item.label ? (
          <span className="eval-card__stamp">
            {item.label.labeledBy} · {formatDate(item.label.labeledAt)} 확정
          </span>
        ) : (
          <span className="eval-card__stamp">확정해야 평가 기준에 포함돼요.</span>
        )}
        <div>
          {item.label ? (
            <Button
              variant="quiet"
              size="sm"
              icon="refresh"
              loading={resetting}
              disabled={saving || resetting}
              onClick={onReset}
            >
              라벨 초기화
            </Button>
          ) : null}
          <Button
            size="sm"
            icon="check"
            loading={saving}
            disabled={saving || resetting}
            onClick={() => onSave({ errorType, conceptTag, note })}
          >
            교사 라벨 저장
          </Button>
        </div>
      </div>
    </article>
  );
}

export default function PilotPage() {
  useDocumentTitle('파일럿 분석');
  const { classFilter } = useTeacherData();
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('analytics');
  const [evalSubject, setEvalSubject] = useState<'all' | EvalSubject>('all');
  const [unlabeledOnly, setUnlabeledOnly] = useState(true);
  const [includeSamples, setIncludeSamples] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (classFilter) params.set('classroom', classFilter);
    if (includeSamples) params.set('samples', '1');
    return params.toString() ? `?${params.toString()}` : '';
  }, [classFilter, includeSamples]);
  const { data: analytics, loading, error, reload } = useApiQuery<PilotAnalytics>(
    `/teacher/pilot${query}`,
  );
  const {
    data: evalData,
    loading: evalLoading,
    error: evalError,
    setData: setEvalData,
    reload: reloadEval,
  } = useApiQuery<TeacherEvalResponse>('/teacher/eval');

  const filteredEval = useMemo(() => {
    const scenarios = evalData?.scenarios ?? [];
    return scenarios.filter((scenario) => {
      if (evalSubject !== 'all' && scenario.subject !== evalSubject) return false;
      if (unlabeledOnly && scenario.label) return false;
      return true;
    });
  }, [evalData, evalSubject, unlabeledOnly]);

  const nextUnlabeled = useMemo(
    () => filteredEval.find((item) => !item.label) ?? null,
    [filteredEval],
  );

  function scrollToNextUnlabeled() {
    if (!nextUnlabeled) return;
    document.getElementById(`eval-${nextUnlabeled.id}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  async function handleCsv() {
    try {
      const blob = await apiBlob(`/teacher/pilot.csv${query}`);
      downloadBlob(blob, `wrong-answer-mri-pilot-${new Date().toISOString().slice(0, 10)}.csv`);
      showToast('과목별 파일럿 CSV를 내려받았어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : 'CSV를 내려받지 못했어요.', 'error');
    }
  }

  async function handleExportLabels() {
    try {
      const blob = await apiBlob('/teacher/eval/export');
      downloadBlob(blob, 'teacher-labels.json');
      showToast('교사 라벨 JSON을 내려받았어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '라벨을 내보내지 못했어요.', 'error');
    }
  }

  async function handleSaveLabel(
    item: TeacherEvalItem,
    value: { errorType: ErrorType; conceptTag: string; note: string },
  ) {
    setSavingId(item.id);
    try {
      const response = await api<{ eval: TeacherEvalResponse }>('/teacher/eval/labels', {
        method: 'POST',
        body: { scenarioId: item.id, ...value },
      });
      setEvalData(response.eval);
      reload();
      showToast('교사 라벨을 확정했어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '라벨을 저장하지 못했어요.', 'error');
    } finally {
      setSavingId(null);
    }
  }

  async function handleResetLabel(item: TeacherEvalItem) {
    setResettingId(item.id);
    try {
      const response = await api<{ eval: TeacherEvalResponse }>(
        `/teacher/eval/labels/${encodeURIComponent(item.id)}`,
        { method: 'DELETE' },
      );
      setEvalData(response.eval);
      reload();
      showToast('교사 라벨을 초기화했어요.', 'info');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '라벨을 초기화하지 못했어요.', 'error');
    } finally {
      setResettingId(null);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: Tab = tab === 'analytics' ? 'labels' : 'analytics';
    setTab(next);
    document.getElementById(`pilot-tab-${next}`)?.focus();
  }

  const summary = analytics?.summary;
  const subjectRows = analytics?.subjects ?? [];
  const evalCounts = evalData?.counts;

  return (
    <div className="container page pilot-page">
      <PageHeader
        eyebrow="파일럿"
        title="AI 라벨이 교사 라벨과 얼마나 맞았나요?"
        description="과목별 일치율·지연·토큰을 보고, 과학·국어·사회 평가 시나리오의 교사 라벨을 확정해요."
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              새로고침
            </Button>
            <Button variant="secondary" size="sm" icon="download" onClick={handleCsv}>
              파일럿 CSV
            </Button>
          </>
        }
      />

      <div className="pilot-tabs" role="tablist" aria-label="파일럿 화면" onKeyDown={handleTabKeyDown}>
        <button
          type="button"
          id="pilot-tab-analytics"
          role="tab"
          aria-selected={tab === 'analytics'}
          aria-controls="pilot-panel-analytics"
          tabIndex={tab === 'analytics' ? 0 : -1}
          className={cn('pilot-tab', tab === 'analytics' && 'is-active')}
          onClick={() => setTab('analytics')}
        >
          <Icon name="chart" size={16} />
          파일럿 분석
        </button>
        <button
          type="button"
          id="pilot-tab-labels"
          role="tab"
          aria-selected={tab === 'labels'}
          aria-controls="pilot-panel-labels"
          tabIndex={tab === 'labels' ? 0 : -1}
          className={cn('pilot-tab', tab === 'labels' && 'is-active')}
          onClick={() => setTab('labels')}
        >
          <Icon name="edit" size={16} />
          교사 라벨 평가
          {evalCounts ? (
            <span className="pilot-tab__count">
              {evalCounts.labeled}/{evalCounts.total}
            </span>
          ) : null}
        </button>
      </div>

      {tab === 'analytics' ? (
        <div id="pilot-panel-analytics" role="tabpanel" aria-labelledby="pilot-tab-analytics">
          {loading && !analytics ? (
            <div className="inline-loader" role="status">
              <span className="inline-loader__dot" />
              파일럿 분석을 불러오는 중…
            </div>
          ) : error ? (
            <div className="panel panel--paper error-panel">
              <Icon name="alert" size={24} />
              <h2>파일럿 분석을 불러오지 못했어요</h2>
              <p>{error}</p>
              <Button variant="secondary" onClick={reload}>
                다시 시도
              </Button>
            </div>
          ) : analytics && summary ? (
            <>
              <div className="pilot-note">
                <span className={`ai-mode-chip ai-mode-chip--${analytics.aiMode}`}>
                  <Icon name={analytics.aiMode === 'ai' ? 'spark' : 'shield'} size={14} />
                  {analytics.aiMode === 'ai' ? 'AI 연결됨' : '규칙 기반'}
                </span>
                <span>모델 {analytics.model}</span>
                <span>
                  교사 라벨 {analytics.eval.labeled}/{analytics.eval.total} 확정
                </span>
                <label className="pilot-sample-toggle">
                  <input
                    type="checkbox"
                    checked={includeSamples}
                    onChange={(event) => setIncludeSamples(event.target.checked)}
                  />
                  예시 스캔 포함
                </label>
                {!includeSamples && analytics.excludedSamples > 0 ? (
                  <span className="pilot-note__warn">
                    <Icon name="info" size={14} />
                    예시 {analytics.excludedSamples}건은 측정에서 제외했어요.
                  </span>
                ) : null}
                {!analytics.pricing.configured ? (
                  <span className="pilot-note__warn">
                    <Icon name="info" size={14} />
                    토큰 단가가 설정되지 않아 비용은 계산하지 않아요.
                  </span>
                ) : null}
              </div>

              <MetricGrid>
                <StatCard
                  label="교사 라벨 비교"
                  value={summary.ai.comparedSessions}
                  unit="건"
                  hint={`AI 진단 적용 ${summary.aiDiagnosed}건 중 교사 확정`}
                  icon="check-circle"
                  tone="cyan"
                />
                <StatCard
                  label="AI 정확 일치"
                  value={summary.ai.exactAgreement === null ? '—' : Math.round(summary.ai.exactAgreement * 100)}
                  unit={summary.ai.exactAgreement === null ? undefined : '%'}
                  hint="오류 유형과 개념이 모두 같은 비율"
                  icon="target"
                  tone="mint"
                />
                <StatCard
                  label="평균 진단 지연"
                  value={summary.diagnosisAvgLatencyMs === null ? '—' : (summary.diagnosisAvgLatencyMs / 1000).toFixed(1)}
                  unit={summary.diagnosisAvgLatencyMs === null ? undefined : '초'}
                  hint={`진단 호출 ${summary.diagnosisCalls}회`}
                  icon="clock"
                  tone="navy"
                />
                <StatCard
                  label="예상 비용"
                  value={summary.estimatedCostUsd === null ? '—' : money(summary.estimatedCostUsd).replace('$', '')}
                  unit={summary.estimatedCostUsd === null ? undefined : 'USD'}
                  hint={`입력 ${summary.inputTokens.toLocaleString()} · 출력 ${summary.outputTokens.toLocaleString()} 토큰`}
                  icon="calculator"
                  tone="sun"
                />
              </MetricGrid>

              {summary.scans === 0 ? (
                <EmptyState
                  icon="scan"
                  title="아직 학급 스캔이 없어요"
                  description={
                    analytics.excludedSamples > 0
                      ? '실제 학급 스캔이 아직 없어요. 위의 ‘예시 스캔 포함’을 켜면 예시 기록으로 화면을 미리 볼 수 있어요.'
                      : '학생이 문제를 스캔하고 교사가 스캔 상세에서 라벨을 저장하면 과목별 일치율이 쌓여요.'
                  }
                  action={null}
                />
              ) : (
                <section className="panel panel--paper pilot-table-panel">
                  <div className="panel__head">
                    <div>
                      <span className="eyebrow">과목별</span>
                      <h2>AI 라벨과 교사 라벨 비교</h2>
                      <p>AI 진단이 적용된 스캔만 AI 일치율에 들어가요. 폴백은 규칙 기준선으로 따로 셉니다.</p>
                    </div>
                    <span className="panel__hint">스캔 {summary.scans}건</span>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table pilot-table">
                      <caption className="sr-only">과목별 AI 라벨 일치율과 지연, 토큰</caption>
                      <thead>
                        <tr>
                          <th scope="col">과목</th>
                          <th scope="col">스캔</th>
                          <th scope="col">AI 진단</th>
                          <th scope="col">교사 라벨</th>
                          <th scope="col">정확 일치</th>
                          <th scope="col">오류 유형</th>
                          <th scope="col">개념</th>
                          <th scope="col">수정</th>
                          <th scope="col">진단 지연</th>
                          <th scope="col">입력 토큰</th>
                          <th scope="col">출력 토큰</th>
                          <th scope="col">비용</th>
                        </tr>
                      </thead>
                      <tbody>
                        {subjectRows.map((stats) => (
                          <StatTableRow key={stats.subject} stats={stats} />
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row">전체</th>
                          <td className="mono">{summary.scans}</td>
                          <td className="mono">{summary.aiDiagnosed}</td>
                          <td className="mono">{summary.teacherLabeled}</td>
                          <td className="mono">{rateLabel(summary.ai.exactAgreement)}</td>
                          <td className="mono">{rateLabel(summary.ai.errorTypeAgreement)}</td>
                          <td className="mono">{rateLabel(summary.ai.conceptAgreement)}</td>
                          <td className="mono">{summary.corrected}건</td>
                          <td className="mono">{latency(summary.diagnosisAvgLatencyMs)}</td>
                          <td className="mono">{summary.inputTokens.toLocaleString()}</td>
                          <td className="mono">{summary.outputTokens.toLocaleString()}</td>
                          <td className="mono">{money(summary.estimatedCostUsd)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className="panel__footnote">
                    <Icon name="info" size={14} />
                    질문 지연은 {latency(summary.replyAvgLatencyMs)}이고, 규칙 기반 오류 유형 일치율은{' '}
                    {rateLabel(summary.rules.errorTypeAgreement)}예요. 교사가 AI 라벨을 실제로
                    바꾼 건수는 {summary.corrected}건이에요.
                  </p>
                </section>
              )}

              <div className="pilot-lower">
                <section className="panel panel--paper">
                  <div className="panel__head">
                    <div>
                      <span className="eyebrow">교사 수정</span>
                      <h2>AI 라벨 → 교사 라벨</h2>
                    </div>
                  </div>
                  {analytics.corrections.length === 0 ? (
                    <p className="muted">아직 AI 라벨을 수정한 기록이 없어요.</p>
                  ) : (
                    <ul className="pilot-corrections">
                      {analytics.corrections.map((correction, index) => (
                        <li key={`${correction.subject}-${index}`}>
                          <span className="pilot-corrections__subject">
                            {subjectLabel(correction.subject)}
                          </span>
                          <span className="pilot-corrections__pair">
                            <ErrorTypeChip type={correction.fromErrorType} size="sm" />
                            <span>{conceptLabel(correction.fromConceptTag)}</span>
                            <Icon name="arrow-right" size={14} />
                            <ErrorTypeChip type={correction.toErrorType} size="sm" />
                            <span>{conceptLabel(correction.toConceptTag)}</span>
                          </span>
                          <strong className="mono">{correction.count}건</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="panel panel--paper pilot-explainer">
                  <div className="panel__head">
                    <div>
                      <span className="eyebrow">읽는 법</span>
                      <h2>숫자를 해석할 때</h2>
                    </div>
                  </div>
                  <ul>
                    <li>
                      <strong>정확 일치</strong>는 오류 유형과 개념 태그가 모두 같은 경우예요.
                    </li>
                    <li>
                      <strong>수정</strong>은 교사가 AI 라벨을 다른 라벨로 바꾼 건수예요.
                    </li>
                    <li>
                      <strong>폴백</strong>은 AI 응답이 검증을 통과하지 못해 규칙 기반으로 대체된 스캔이에요.
                    </li>
                    <li>표본이 적을 때는 비율보다 개별 스캔의 근거를 함께 봐 주세요.</li>
                  </ul>
                  <Link to="/teacher/scans" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                    스캔 확인하기
                    <Icon name="arrow-right" size={15} />
                  </Link>
                </section>
              </div>

              <section className="panel panel--paper pilot-quality">
                <div className="panel__head">
                  <div>
                    <span className="eyebrow">평가 품질</span>
                    <h2>신뢰도가 실제 일치와 맞나요?</h2>
                    <p>
                      AI 진단이 적용된 스캔 중 교사 라벨이 있는 것만 계산해요. 표본 수와 함께
                      해석해 주세요.
                    </p>
                  </div>
                  <span className="panel__hint">AI 비교 {summary.ai.comparedSessions}건</span>
                </div>
                <div className="pilot-quality__grid">
                  <CalibrationPanel rows={analytics.calibration} />
                  <ErrorTypePanel rows={analytics.errorTypeStats} />
                  <ErrorPairPanel rows={analytics.errorTypePairs} />
                </div>
              </section>
            </>
          ) : null}
        </div>
      ) : (
        <div id="pilot-panel-labels" role="tabpanel" aria-labelledby="pilot-tab-labels">
          <section className="panel panel--paper pilot-label-head">
            <div className="panel__head">
              <div>
                <span className="eyebrow">교사 라벨 평가</span>
                <h2>과학·국어·사회 30개 시나리오</h2>
                <p>
                  학생 답과 풀이를 읽고 최종 오류 유형·개념을 확정해요. 저장한 라벨만 AI 평가 기준으로
                  쓰여요.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={handleExportLabels}
                disabled={!evalCounts || evalCounts.labeled === 0}
              >
                라벨 JSON 내보내기
              </Button>
            </div>
            {evalCounts ? (
              <div className="pilot-progress">
                <div className="pilot-progress__bar" aria-hidden="true">
                  <span style={{ width: `${(evalCounts.labeled / evalCounts.total) * 100}%` }} />
                </div>
                <div className="pilot-progress__meta">
                  <strong>
                    {evalCounts.labeled} / {evalCounts.total} 확정
                  </strong>
                  <span>미확정 {evalCounts.total - evalCounts.labeled}개</span>
                  {(['science', 'korean', 'social'] as EvalSubject[]).map((subject) => (
                    <span key={subject}>
                      {subjectLabel(subject)} {evalCounts.bySubject[subject].labeled}/
                      {evalCounts.bySubject[subject].total}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="pilot-eval-tools">
              <div className="bank-toolbar__filters" role="group" aria-label="평가 과목 필터">
                <button
                  type="button"
                  className={cn('filter-chip', evalSubject === 'all' && 'is-active')}
                  aria-pressed={evalSubject === 'all'}
                  onClick={() => setEvalSubject('all')}
                >
                  전체
                </button>
                {(['science', 'korean', 'social'] as EvalSubject[]).map((subject) => (
                  <button
                    key={subject}
                    type="button"
                    className={cn('filter-chip', evalSubject === subject && 'is-active')}
                    aria-pressed={evalSubject === subject}
                    onClick={() => setEvalSubject(subject)}
                  >
                    {subjectLabel(subject)}
                  </button>
                ))}
              </div>
              <label className="pilot-sample-toggle">
                <input
                  type="checkbox"
                  checked={unlabeledOnly}
                  onChange={(event) => setUnlabeledOnly(event.target.checked)}
                />
                미확정만 보기
              </label>
              <Button
                variant="secondary"
                size="sm"
                icon="arrow-right"
                disabled={!nextUnlabeled}
                onClick={scrollToNextUnlabeled}
              >
                다음 미확정
              </Button>
              <p className="pilot-eval-tools__hint">
                <Icon name="key" size={14} />
                내보낸 뒤 <code>npm run ai:eval -- --labels=teacher-labels.json --set=teacher</code>
              </p>
            </div>
          </section>

          {evalLoading && !evalData ? (
            <div className="inline-loader" role="status">
              <span className="inline-loader__dot" />
              평가 시나리오를 불러오는 중…
            </div>
          ) : evalError ? (
            <div className="panel panel--paper error-panel">
              <Icon name="alert" size={24} />
              <h2>평가 시나리오를 불러오지 못했어요</h2>
              <p>{evalError}</p>
              <Button variant="secondary" onClick={reloadEval}>
                다시 시도
              </Button>
            </div>
          ) : filteredEval.length === 0 ? (
            <EmptyState
              icon="check-circle"
              title={unlabeledOnly ? '미확정 시나리오가 없어요' : '조건에 맞는 시나리오가 없어요'}
              description={
                unlabeledOnly
                  ? '이 과목의 라벨을 모두 확정했어요. 전체 보기를 켜면 확정한 라벨을 다시 볼 수 있어요.'
                  : '과목 필터를 바꾸거나 미확정 보기를 해제해 보세요.'
              }
              action={null}
            />
          ) : (
            <div className="eval-list">
              {filteredEval.map((item) => (
                <EvalLabelCard
                  key={item.id}
                  item={item}
                  saving={savingId === item.id}
                  resetting={resettingId === item.id}
                  onSave={(value) => void handleSaveLabel(item, value)}
                  onReset={() => void handleResetLabel(item)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
