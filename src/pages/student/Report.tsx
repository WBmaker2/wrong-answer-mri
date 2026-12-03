import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { DiagnosticSession, MRIReport, Problem } from '../../../shared/contracts';
import {
  caseLabel,
  cn,
  formatDate,
  gradeLabel,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Omi } from '../../components/Omi';
import { ProblemMediaView } from '../../components/ProblemMedia';
import { StatusChip } from '../../components/Chips';
import { Button, buttonClass } from '../../components/ui/Button';
import { MRIReportView, RecoveryStamp } from '../../components/report/MRIReport';
import { useToast } from '../../components/ui/Toast';

interface SessionDetail {
  session: DiagnosticSession;
  report: MRIReport | null;
  problem: Problem;
}

function ReportPending({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: ReactNode;
}) {
  return (
    <div className="container page scan-state-page">
      <div className="scan-state-card panel panel--paper">
        <Omi expression="thinking" size={140} float />
        <span className="eyebrow">MRI 리포트</span>
        <h1>{title}</h1>
        <p>{body}</p>
        <div className="scan-state-card__actions">{action}</div>
      </div>
    </div>
  );
}

export default function Report() {
  useDocumentTitle('MRI 리포트');
  const { sessionId } = useParams<{ sessionId: string }>();
  const { data, loading, error } = useApiQuery<SessionDetail>(
    sessionId ? `/sessions/${sessionId}` : null,
  );
  const { showToast } = useToast();

  if (loading) {
    return (
      <div className="container page">
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          리포트를 불러오는 중…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container page">
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>리포트를 불러오지 못했어요</h1>
          <p>{error ?? '리포트를 찾을 수 없어요.'}</p>
          <Link to="/student/history" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            내 기록으로
          </Link>
        </div>
      </div>
    );
  }

  const { session, report, problem } = data;

  if (session.status === 'scanning') {
    return (
      <ReportPending
        title="아직 스캔이 진행 중이에요."
        body="오미와의 대화를 마치면 이곳에 MRI 리포트가 만들어져요."
        action={
          <Link
            to={`/student/scan/${session.id}`}
            className={buttonClass({ variant: 'primary', size: 'md', pulse: true })}
          >
            스캔 이어서
            <Icon name="arrow-right" size={16} />
          </Link>
        }
      />
    );
  }

  if (!report) {
    if (session.status === 'paused') {
      return (
        <ReportPending
          title="잠시 쉬어 가는 중이에요."
          body="오미가 스캔을 멈추고 선생님께 알려드렸어요. 준비되면 선생님과 함께 다시 볼 수 있어요."
          action={
            <Link to="/student" className={buttonClass({ variant: 'primary', size: 'md' })}>
              홈으로
            </Link>
          }
        />
      );
    }
    return (
      <ReportPending
        title="리포트를 준비하고 있어요."
        body="스캔을 마치면 원인과 처방을 정리한 리포트가 나타나요."
        action={
          <Link to="/student" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            홈으로
          </Link>
        }
      />
    );
  }

  const recovered = session.status === 'recovered';
  const pendingRetest = session.status === 'retest';

  return (
    <div className="container page report-page">
      <div className="report-topbar">
        <Link to="/student/history" className="text-link">
          <Icon name="arrow-left" size={15} />
          내 기록
        </Link>
        <div className="report-topbar__case">
          <span className="mono">{caseLabel(session.caseNumber)}</span>
          <StatusChip status={session.status} />
        </div>
        <span className="report-topbar__date">{formatDate(session.createdAt)}</span>
      </div>

      <header className="report-page__head">
        <div>
          <span className="eyebrow">MRI 리포트</span>
          <h1>
            {problem.unit}
            <span className="report-page__grade">{gradeLabel(problem.grade)}</span>
          </h1>
          <p>답이 아니라 사고의 층을 따라가며 찾은 스캔 기록이에요.</p>
          <ProblemMediaView media={problem.media} />
        </div>
        <div className="report-page__actions">
          <Button
            variant="quiet"
            size="sm"
            icon="print"
            onClick={() => {
              showToast('인쇄 화면을 열게요. 리포트를 종이로도 볼 수 있어요.');
              window.setTimeout(() => window.print(), 180);
            }}
          >
            인쇄
          </Button>
          <Link to="/student/history" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            내 기록
          </Link>
        </div>
      </header>

      <MRIReportView
        report={report}
        session={session}
        retestHref={pendingRetest ? `/student/retest/${session.id}` : undefined}
      />

      <div className={cn('report-actions', recovered && 'report-actions--recovered')}>
        {recovered ? (
          <div className="report-actions__recovered">
            <RecoveryStamp size="md" date={session.completedAt} />
            <div>
              <strong>회복 확인까지 끝냈어요.</strong>
              <p>이번 유사문제를 스스로 풀었다는 뜻이에요. 기록에 회복으로 남겨 두었어요.</p>
            </div>
          </div>
        ) : pendingRetest ? (
          <div className="report-actions__pending">
            <Icon name="stamp" size={20} />
            <div>
              <strong>이제 회복을 확인해 볼까요?</strong>
              <p>처방을 읽었다면, 같은 개념의 유사문제를 풀어 볼 수 있어요.</p>
            </div>
          </div>
        ) : null}
        <div className="report-actions__buttons">
          {pendingRetest ? (
            <Link
              to={`/student/retest/${session.id}`}
              className={buttonClass({ variant: 'primary', size: 'lg', pulse: true })}
            >
              회복 확인
              <Icon name="arrow-right" size={18} />
            </Link>
          ) : recovered ? (
            <Link
              to="/student/history"
              className={buttonClass({ variant: 'primary', size: 'lg', pulse: true })}
            >
              내 기록 보기
              <Icon name="arrow-right" size={18} />
            </Link>
          ) : (
            <Link to="/student" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              홈으로
            </Link>
          )}
          <Link
            to={`/student/intake/${problem.id}`}
            className={buttonClass({ variant: 'ghost', size: 'md' })}
          >
            이 문제 다시 스캔
          </Link>
          <Link to="/student/problems" className={buttonClass({ variant: 'ghost', size: 'md' })}>
            다른 문제
          </Link>
        </div>
      </div>

      <p className="report-page__note">
        <Icon name="shield" size={14} />
        이 리포트는 스캔 시점의 기록이에요. 회복은 ‘이번 유사문제를 스스로 풀었다’는 뜻이며,
        점수나 성적이 아니에요.
      </p>
    </div>
  );
}
