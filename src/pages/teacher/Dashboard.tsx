import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ERROR_TYPES } from '../../../shared/concepts';
import { apiBlob, downloadBlob } from '../../lib/api';
import { formatDate, relativeDay, useDocumentTitle } from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { ErrorTypeChip, SampleChip, StatusChip } from '../../components/Chips';
import { ErrorHeatmap } from '../../components/teacher/ErrorHeatmap';
import { MetricGrid, StatCard } from '../../components/teacher/StatCard';
import { buttonClass } from '../../components/ui/Button';
import { EmptyState, PageHeader, useTeacherData } from '../../components/ui/Shell';
import { useToast } from '../../components/ui/Toast';

export default function TeacherDashboard() {
  useDocumentTitle('교사 대시보드');
  const { data, classFilter } = useTeacherData();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { metrics, heatmap, errorDistribution, sessions, students } = data;
  const selectedClass = data.classrooms.find((classroom) => classroom.code === classFilter);
  const sampleCount = sessions.filter((session) => session.isSample).length;

  const topError = useMemo(
    () => [...errorDistribution].sort((a, b) => b.count - a.count)[0],
    [errorDistribution],
  );
  const topErrorRows = useMemo(
    () =>
      topError
        ? heatmap
            .filter((row) => (row.counts[topError.errorType] ?? 0) > 0)
            .sort(
              (a, b) =>
                (b.counts[topError.errorType] ?? 0) - (a.counts[topError.errorType] ?? 0),
            )
            .slice(0, 3)
        : [],
    [heatmap, topError],
  );
  const recent = sessions.slice(0, 6);
  const topStudents = [...students].sort((a, b) => b.sessions - a.sessions).slice(0, 5);

  async function handleCsv() {
    try {
      const query = classFilter ? `?classroom=${encodeURIComponent(classFilter)}` : '';
      const blob = await apiBlob(`/teacher/export.csv${query}`);
      downloadBlob(blob, `wrong-answer-mri-${new Date().toISOString().slice(0, 10)}.csv`);
      showToast('회복 기록 CSV를 내려받았어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : 'CSV를 내려받지 못했어요.', 'error');
    }
  }

  return (
    <div className="container page teacher-dashboard">
      <PageHeader
        eyebrow={selectedClass ? `${selectedClass.name} · 교사 대시보드` : '교사 대시보드'}
        title="이번 주, 어디에서 연결이 끊겼나요?"
        description={
          selectedClass
            ? `${selectedClass.name}의 스캔과 회복 기록이에요. 다음 수업에서 다시 짚을 지점을 찾아보세요.`
            : '학급 전체의 스캔·회복·오류 분포를 한눈에 봐요. 학급을 바꾸면 그 학급만 볼 수 있어요.'
        }
        actions={
          <>
            <button type="button" className={buttonClass({ variant: 'secondary', size: 'sm' })} onClick={handleCsv}>
              <Icon name="download" size={15} />
              CSV 내려받기
            </button>
            <Link to="/teacher/problems" className={buttonClass({ variant: 'primary', size: 'sm' })}>
              <Icon name="file" size={15} />
              문제 은행
            </Link>
          </>
        }
      />

      <div className="dashboard-note-row">
        <span className={`ai-mode-chip ai-mode-chip--${data.aiMode}`}>
          <Icon name={data.aiMode === 'ai' ? 'spark' : 'shield'} size={14} />
          {data.aiMode === 'ai' ? 'AI 진단 연결됨' : '규칙 기반 진단으로 동작 중'}
        </span>
        {sampleCount > 0 ? (
          <span className="dashboard-note-row__sample">
            <SampleChip /> 예시 스캔 {sampleCount}건이 포함되어 있어요.
          </span>
        ) : null}
        <span className="dashboard-note-row__updated">최근 갱신 · 방금</span>
      </div>

      <MetricGrid>
        <StatCard
          label="스캔 완료율"
          value={metrics.totalSessions > 0 ? metrics.completionRate : '—'}
          unit={metrics.totalSessions > 0 ? '%' : undefined}
          hint={`${metrics.completedSessions} / ${metrics.totalSessions} 스캔 완료`}
          icon="check-circle"
          tone="cyan"
        />
        <StatCard
          label="회복률"
          value={metrics.recoveryRate > 0 ? metrics.recoveryRate : '—'}
          unit={metrics.recoveryRate > 0 ? '%' : undefined}
          hint={`${metrics.recoveredSessions}건의 스캔이 회복됐어요`}
          icon="stamp"
          tone="mint"
        />
        <StatCard
          label="평균 신뢰도"
          value={metrics.averageConfidence > 0 ? Math.round(metrics.averageConfidence * 100) : '—'}
          unit={metrics.averageConfidence > 0 ? '%' : undefined}
          hint="AI 진단의 평균 확신"
          icon="target"
          tone="navy"
        />
        <StatCard
          label="교사 수정률"
          value={metrics.averageConfidence > 0 ? metrics.overrideRate : '—'}
          unit={metrics.averageConfidence > 0 ? '%' : undefined}
          hint="AI 라벨을 교사가 바꾼 비율"
          icon="edit"
          tone="sun"
        />
        <StatCard
          label="확인 필요"
          value={metrics.flaggedSessions}
          unit="건"
          hint={`스캔이 있는 학생 ${metrics.activeStudents}명`}
          icon="flag"
          tone={metrics.flaggedSessions > 0 ? 'coral' : 'muted'}
        />
      </MetricGrid>

      <div className="dashboard-grid">
        <section className="panel panel--paper dashboard-heatmap">
          <div className="panel__head">
            <div>
              <span className="eyebrow">개념 × 오류 유형</span>
              <h2>학급 오류 히트맵</h2>
              <p>어느 개념에서 어떤 오류가 겹치는지 숫자와 색으로 봐요.</p>
            </div>
            <Link to="/teacher/scans" className="text-link">
              스캔 전체
              <Icon name="arrow-right" size={15} />
            </Link>
          </div>
          <ErrorHeatmap rows={heatmap} />
        </section>

        <aside className="dashboard-side">
          <section className="panel panel--paper dashboard-next">
            <div className="panel__head">
              <div>
                <span className="eyebrow">다음 수업 단서</span>
                <h2>이어서 볼 것</h2>
              </div>
            </div>
            {topError ? (
              <>
                <div className="dashboard-next__hero">
                  <span className="mono-label">가장 많이 나온 오류</span>
                  <div className="dashboard-next__error-head">
                    <ErrorTypeChip type={topError.errorType} />
                    <strong>{topError.count}건</strong>
                  </div>
                  <p>이 오류가 나타난 개념</p>
                  <div className="dashboard-next__concepts">
                    {topErrorRows.length > 0 ? (
                      topErrorRows.map((row) => (
                        <span key={row.conceptTag}>
                          {row.label}
                          <b>{row.counts[topError.errorType] ?? 0}</b>
                        </span>
                      ))
                    ) : (
                      <span>개념 정보를 모으는 중이에요</span>
                    )}
                  </div>
                </div>
                <ul className="dashboard-next__list">
                  <li>
                    <Icon name="users" size={15} />
                    <span>
                      확인이 필요한 스캔은 <strong>{metrics.flaggedSessions}건</strong>이에요.
                    </span>
                  </li>
                  <li>
                    <Icon name="target" size={15} />
                    <span>
                      관련 스캔 <strong>{topError.count}건</strong>을 모아 볼 수 있어요.
                    </span>
                  </li>
                  <li>
                    <Icon name="lightbulb" size={15} />
                    <span>다음 수업에서 이 오류가 나타난 개념을 다시 짚어 보세요.</span>
                  </li>
                </ul>
                <Link
                  to={`/teacher/scans?error=${topError.errorType}`}
                  className={buttonClass({ variant: 'secondary', size: 'sm', full: true })}
                >
                  관련 스캔 보기
                  <Icon name="arrow-right" size={15} />
                </Link>
              </>
            ) : (
              <div className="dashboard-onboarding">
                <p>스캔이 쌓이면 다음 수업에서 볼 지점을 알려드려요.</p>
                <ol>
                  <li>
                    <span className="mono">01</span>
                    <Link to="/teacher/problems">문제를 학급에 배정해요</Link>
                  </li>
                  <li>
                    <span className="mono">02</span>
                    <span>학생이 오답과 풀이를 넣어요</span>
                  </li>
                  <li>
                    <span className="mono">03</span>
                    <span>스캔을 확인하고 라벨을 확인해요</span>
                  </li>
                </ol>
              </div>
            )}
          </section>

          <section className="panel panel--paper dashboard-classes">
            <div className="panel__head">
              <div>
                <span className="eyebrow">학급</span>
                <h2>우리 반 코드</h2>
              </div>
            </div>
            <ul className="class-code-mini">
              {data.classrooms.map((classroom) => (
                <li key={classroom.code}>
                  <span>
                    <strong>{classroom.name}</strong>
                    <span className="mono">{classroom.code}</span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    title="학급 코드 복사"
                    aria-label={`${classroom.name} 학급 코드 복사`}
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(classroom.code)
                        .then(() => showToast(`${classroom.code} 코드를 복사했어요.`, 'success'))
                        .catch(() => showToast('복사하지 못했어요. 코드를 직접 알려주세요.', 'error'));
                    }}
                  >
                    <Icon name="copy" size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <div className="dashboard-lower">
        <section className="panel panel--paper dashboard-scans">
          <div className="panel__head">
            <div>
              <span className="eyebrow">최근 스캔</span>
              <h2>학생들의 생각 스캔</h2>
            </div>
            <Link to="/teacher/scans" className="text-link">
              전체 보기
              <Icon name="arrow-right" size={15} />
            </Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              icon="scan"
              title="아직 스캔이 없어요"
              description="학생이 문제를 스캔하면 여기에 나타나요. 문제 은행에서 문제를 배정해 보세요."
              action={
                <Link to="/teacher/problems" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                  문제 은행으로
                </Link>
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <caption className="sr-only">최근 학생 스캔</caption>
                <thead>
                  <tr>
                    <th scope="col">학생</th>
                    <th scope="col">문제</th>
                    <th scope="col">오류 유형</th>
                    <th scope="col">신뢰도</th>
                    <th scope="col">상태</th>
                    <th scope="col">날짜</th>
                    <th scope="col">
                      <span className="sr-only">열기</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((session) => (
                    <tr
                      key={session.id}
                      onClick={() => navigate(`/teacher/scans/${session.id}`)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          navigate(`/teacher/scans/${session.id}`);
                        }
                      }}
                      tabIndex={0}
                      className="is-clickable"
                    >
                      <td>
                        <span className="table-student">
                          <span className="table-avatar">{session.studentLabel.slice(0, 1)}</span>
                          <span>{session.studentLabel}</span>
                        </span>
                      </td>
                      <td>
                        <span className="table-problem">
                          {session.problemText.slice(0, 32)}
                          {session.problemText.length > 32 ? '…' : ''}
                          <span>{session.unit}</span>
                        </span>
                      </td>
                      <td>
                        {session.errorType ? (
                          <ErrorTypeChip type={session.errorType} size="sm" />
                        ) : (
                          <span className="muted">진단 전</span>
                        )}
                      </td>
                      <td>
                        <span className="mono">
                          {session.confidence ? `${Math.round(session.confidence * 100)}%` : '—'}
                        </span>
                      </td>
                      <td>
                        <StatusChip status={session.status} withDot={false} />
                      </td>
                      <td className="table-date">{formatDate(session.updatedAt)}</td>
                      <td>
                        <span className="table-link">
                          <Icon name="chevron-right" size={16} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="dashboard-lower__side">
          <section className="panel panel--paper dashboard-students">
            <div className="panel__head">
              <div>
                <span className="eyebrow">학생</span>
                <h2>최근 활동</h2>
              </div>
            </div>
            {topStudents.length === 0 ? (
              <p className="muted">학생이 입장하면 여기에 나타나요.</p>
            ) : (
              <ul className="student-mini-list">
                {topStudents.map((student) => (
                  <li key={student.uid}>
                    <Link to={`/teacher/students/${student.uid}`}>
                      <span className="student-mini-list__avatar">{student.label.slice(0, 1)}</span>
                      <span className="student-mini-list__body">
                        <strong>{student.label}</strong>
                        <span>
                          스캔 {student.sessions} · 회복 {student.recovered}
                        </span>
                      </span>
                      <Icon name="chevron-right" size={16} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="dashboard-ai-note">
            <span className="dashboard-ai-note__icon">
              <Icon name="shield" size={19} />
            </span>
            <div>
              <strong>AI는 진단 보조예요</strong>
              <p>
                원인 라벨은 교사가 확인·수정할 수 있어요. 점수나 성적을 자동으로 확정하지
                않습니다.
              </p>
              <Link to="/teacher/pilot" className="text-link">
                과목별 일치율·비용 보기
                <Icon name="arrow-right" size={14} />
              </Link>
            </div>
          </section>
        </aside>
      </div>

      <section className="dashboard-errors panel panel--paper">
        <div className="panel__head">
          <div>
            <span className="eyebrow">오류 유형 분포</span>
            <h2>이번 학급에서 많이 보인 오류</h2>
          </div>
          <span className="panel__hint">스캔 {metrics.totalSessions}건 기준</span>
        </div>
        {errorDistribution.length === 0 ? (
          <p className="muted">스캔이 쌓이면 오류 유형 분포가 나타나요.</p>
        ) : (
          <div className="error-bars">
            {[...errorDistribution]
              .sort((a, b) => b.count - a.count)
              .map((entry) => {
                const meta = ERROR_TYPES[entry.errorType];
                const max = Math.max(...errorDistribution.map((item) => item.count), 1);
                return (
                  <div key={entry.errorType} className="error-bar">
                    <span className="error-bar__label">
                      <Icon name={meta.icon} size={16} />
                      {meta.label}
                    </span>
                    <span className="error-bar__track" aria-hidden="true">
                      <span
                        className={`error-bar__fill error-bar__fill--${entry.errorType}`}
                        style={{ width: `${Math.max(6, (entry.count / max) * 100)}%` }}
                      />
                    </span>
                    <span className="error-bar__count mono">{entry.count}</span>
                  </div>
                );
              })}
          </div>
        )}
        <p className="panel__footnote">
          <Icon name="info" size={14} />
          ‘정답이지만 설명 확인’은 히트맵에서 제외하고 별도 지표로 봐요.
        </p>
      </section>

      <p className="teacher-dashboard__foot">
        마지막 활동 {sessions[0] ? relativeDay(sessions[0].updatedAt) : '아직 없음'} ·{' '}
        {topError ? `가장 많이 나온 오류 ${ERROR_TYPES[topError.errorType].label}` : '스캔을 기다리는 중'}
      </p>
    </div>
  );
}
