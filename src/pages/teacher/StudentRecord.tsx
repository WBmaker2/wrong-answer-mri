import { Link, useParams } from 'react-router-dom';
import type { Badge, Classroom, ErrorType, SessionSummary, StudentProfile, StudentStats } from '../../../shared/contracts';
import { ERROR_TYPES } from '../../../shared/concepts';
import {
  caseLabel,
  formatDate,
  formatMinutes,
  relativeDay,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import {
  ConfidenceBadge,
  ErrorTypeChip,
  SampleChip,
  StatusChip,
  TeacherReviewedChip,
} from '../../components/Chips';
import { MetricGrid, StatCard } from '../../components/teacher/StatCard';
import { buttonClass } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/Shell';

interface StudentRecordData {
  student: StudentProfile;
  classroom: Classroom;
  sessions: SessionSummary[];
  badges: Badge[];
  stats: StudentStats;
  errorDistribution: Array<{ errorType: ErrorType; count: number }>;
}

export default function StudentRecord() {
  useDocumentTitle('학생 기록');
  const { uid } = useParams<{ uid: string }>();
  const { data, loading, error } = useApiQuery<StudentRecordData>(
    uid ? `/teacher/students/${uid}` : null,
  );

  if (loading) {
    return (
      <div className="container page">
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          학생 기록을 불러오는 중…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container page">
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>학생 기록을 불러오지 못했어요</h1>
          <p>{error ?? '학생을 찾을 수 없어요.'}</p>
          <Link to="/teacher" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            대시보드로
          </Link>
        </div>
      </div>
    );
  }

  const { student, classroom, sessions, badges, stats, errorDistribution } = data;
  const maxError = Math.max(1, ...errorDistribution.map((entry) => entry.count));

  return (
    <div className="container page student-record">
      <div className="student-record-topbar">
        <Link to="/teacher/scans" className="text-link">
          <Icon name="arrow-left" size={15} />
          스캔 목록
        </Link>
        <Link to="/teacher" className="text-link">
          <Icon name="chart" size={15} />
          대시보드
        </Link>
      </div>

      <header className="student-record-head">
        <div className="student-record-identity">
          <span className="student-record-avatar">{student.label.slice(0, 1)}</span>
          <div>
            <span className="eyebrow">학생 기록</span>
            <h1>{student.label}</h1>
            <p>
              {classroom.name} · 마지막 활동 {relativeDay(student.lastSeenAt)} ·{' '}
              {formatDate(student.createdAt)}부터 기록
            </p>
          </div>
        </div>
        <div className="student-record-head__actions">
          <Link to="/teacher/scans" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            <Icon name="scan" size={15} />
            스캔 확인
          </Link>
        </div>
      </header>

      <MetricGrid>
        <StatCard
          label="스캔 시작"
          value={stats.started}
          unit="회"
          hint="이 학생이 시작한 스캔"
          icon="scan"
          tone="cyan"
        />
        <StatCard
          label="리포트 완료"
          value={stats.completed}
          unit="회"
          hint={`시작 대비 ${stats.started > 0 ? Math.round((stats.completed / stats.started) * 100) : 0}%`}
          icon="file"
          tone="navy"
        />
        <StatCard
          label="회복"
          value={stats.recovered}
          unit="회"
          hint={`회복률 ${stats.recoveryRate}%`}
          icon="stamp"
          tone="mint"
        />
        <StatCard
          label="평균 소요"
          value={formatMinutes(stats.scanMinutes)}
          hint="스캔 시작부터 리포트까지"
          icon="clock"
          tone="sun"
        />
      </MetricGrid>

      <div className="student-record-grid">
        <section className="panel panel--paper">
          <div className="panel__head">
            <div>
              <span className="eyebrow">오류 유형</span>
              <h2>이 학생이 자주 만난 지점</h2>
            </div>
            <span className="panel__hint">{sessions.length}개 스캔 기준</span>
          </div>
          {errorDistribution.length === 0 ? (
            <p className="muted">아직 진단된 스캔이 없어요.</p>
          ) : (
            <div className="student-error-bars">
              {[...errorDistribution]
                .sort((a, b) => b.count - a.count)
                .map((entry) => {
                  const meta = ERROR_TYPES[entry.errorType];
                  return (
                    <div key={entry.errorType} className="student-error-bar">
                      <span className="student-error-bar__label">
                        <Icon name={meta.icon} size={15} />
                        {meta.label}
                      </span>
                      <span className="student-error-bar__track" aria-hidden="true">
                        <span
                          className="student-error-bar__fill"
                          style={{ width: `${Math.max(8, (entry.count / maxError) * 100)}%` }}
                        />
                      </span>
                      <span className="mono">{entry.count}</span>
                    </div>
                  );
                })}
            </div>
          )}
        </section>

        <section className="panel panel--paper">
          <div className="panel__head">
            <div>
              <span className="eyebrow">배지</span>
              <h2>회복한 기록</h2>
            </div>
            <span className="panel__hint">{badges.length}개</span>
          </div>
          {badges.length === 0 ? (
            <p className="muted">아직 회복 배지가 없어요.</p>
          ) : (
            <div className="student-badge-list">
              {badges.map((badge) => (
                <div key={badge.id} className="student-badge">
                  <span className="student-badge__icon">
                    <Icon name={badge.icon} size={19} />
                  </span>
                  <div>
                    <strong>{badge.name}</strong>
                    <p>{badge.description}</p>
                    {badge.earnedAt ? <span>{formatDate(badge.earnedAt)}</span> : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="panel panel--paper">
        <div className="panel__head">
          <div>
            <span className="eyebrow">스캔 기록</span>
            <h2>이 학생의 생각 스캔</h2>
          </div>
          <span className="panel__hint">최근 순</span>
        </div>
        {sessions.length === 0 ? (
          <EmptyState
            icon="scan"
            title="아직 스캔 기록이 없어요"
            description="학생이 문제를 스캔하면 이곳에 기록이 쌓여요."
          />
        ) : (
          <>
          <p className="table-scroll-hint">표를 옆으로 넘겨서 볼 수 있어요.</p>
          <div className="table-wrap">
            <table className="data-table">
              <caption className="sr-only">학생 스캔 기록</caption>
              <thead>
                <tr>
                  <th scope="col">CASE</th>
                  <th scope="col">문제</th>
                  <th scope="col">오류 유형</th>
                  <th scope="col">신뢰도</th>
                  <th scope="col">상태</th>
                  <th scope="col">확인</th>
                  <th scope="col">날짜</th>
                  <th scope="col">
                    <span className="sr-only">열기</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <Link to={`/teacher/scans/${session.id}`} className="mono table-case">
                        {caseLabel(session.caseNumber)}
                      </Link>
                    </td>
                    <td>
                      <span className="table-problem">
                        {session.problemText.slice(0, 40)}
                        {session.problemText.length > 40 ? '…' : ''}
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
                      <ConfidenceBadge confidence={session.confidence} />
                    </td>
                    <td>
                      <div className="table-status">
                        <StatusChip status={session.status} withDot={false} />
                        {session.isSample ? <SampleChip /> : null}
                      </div>
                    </td>
                    <td>
                      {session.teacherReviewed ? <TeacherReviewedChip /> : <span className="muted">—</span>}
                    </td>
                    <td className="table-date">{formatDate(session.updatedAt)}</td>
                    <td>
                      <Link to={`/teacher/scans/${session.id}`} className="table-link" aria-label="스캔 열기">
                        <Icon name="chevron-right" size={16} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <p className="teacher-scans__foot">
        <Icon name="shield" size={14} />
        학생은 별명으로만 표시돼요. 이 기록은 우리 학급 학습 지원을 위해서만 사용해 주세요.
      </p>
    </div>
  );
}
