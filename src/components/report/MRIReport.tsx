import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type {
  DiagnosticSession,
  MRIReport,
  Prescription,
} from '../../../shared/contracts';
import { ERROR_TYPES, conceptLabel, confidenceBand } from '../../../shared/concepts';
import { effectiveConceptTag, effectiveErrorType } from '../../../shared/badges';
import { cn, confidencePercent, formatDate, statusMeta } from '../../lib/utils';
import { Icon } from '../Icon';
import { ConfidenceBadge, ErrorTypeChip, StatusChip, TeacherReviewedChip } from '../Chips';

export function LayerCard({
  index,
  label,
  title,
  icon,
  children,
  defaultOpen = true,
  forceOpen,
  tone = 'paper',
}: {
  index: number;
  label: string;
  title: ReactNode;
  icon: string;
  children: ReactNode;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  tone?: 'paper' | 'navy' | 'cyan' | 'coral' | 'sun' | 'success';
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  useEffect(() => {
    if (forceOpen !== undefined) setOpen(forceOpen);
  }, [forceOpen]);

  return (
    <section className={cn('layer-card', `layer-card--${tone}`, open && 'is-open')}>
      <button
        type="button"
        className="layer-card__head"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="layer-card__index" aria-hidden="true">
          {String(index).padStart(2, '0')}
        </span>
        <span className="layer-card__icon" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        <span className="layer-card__titles">
          <span className="layer-card__label">{label}</span>
          <span className="layer-card__title">{title}</span>
        </span>
        <Icon name="chevron-down" size={18} className="layer-card__chevron" />
      </button>
      {open ? (
        <div className="layer-card__body" id={contentId}>
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function EvidenceQuote({ quote, index }: { quote: string; index?: number }) {
  return (
    <blockquote className="evidence-quote">
      <span className="evidence-quote__mark" aria-hidden="true">
        <Icon name="quote" size={16} />
      </span>
      <p>“{quote}”</p>
      {index !== undefined ? <span className="evidence-quote__label">근거 {index + 1}</span> : null}
    </blockquote>
  );
}

export function PrescriptionCard({ prescription }: { prescription: Prescription }) {
  return (
    <div className="prescription-card">
      <div className="prescription-card__head">
        <span className="prescription-card__badge">
          <Icon name="spark" size={15} />
          한 조각 처방
        </span>
        <span className="prescription-card__rule">개념 1 · 예시 1</span>
      </div>
      <h3>{prescription.title}</h3>
      <p className="prescription-card__body">{prescription.body}</p>
      <div className="prescription-card__example">
        <span className="prescription-card__example-label">예시</span>
        <p>{prescription.example}</p>
      </div>
      {prescription.nextQuestion ? (
        <div className="prescription-card__next">
          <Icon name="lightbulb" size={15} />
          <span>{prescription.nextQuestion}</span>
        </div>
      ) : null}
    </div>
  );
}

export function RecoveryStamp({
  size = 'md',
  label = '회복',
  sublabel = 'RECOVERED',
  date,
  animate = true,
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  sublabel?: string;
  date?: string;
  animate?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'recovery-stamp',
        `recovery-stamp--${size}`,
        animate && 'recovery-stamp--animate',
        className,
      )}
      role="img"
      aria-label={`${label} 스탬프${date ? `, ${formatDate(date)}` : ''}`}
    >
      <span className="recovery-stamp__ring" aria-hidden="true" />
      <span className="recovery-stamp__inner">
        <span className="recovery-stamp__star" aria-hidden="true">
          <Icon name="spark" size={size === 'lg' ? 20 : 14} />
        </span>
        <span className="recovery-stamp__label">{label}</span>
        <span className="recovery-stamp__sub">{sublabel}</span>
        {date ? <span className="recovery-stamp__date">{formatDate(date)}</span> : null}
      </span>
    </div>
  );
}

function RetestLayer({
  report,
  session,
  retestHref,
  teacher,
}: {
  report: MRIReport;
  session?: DiagnosticSession;
  retestHref?: string;
  teacher?: boolean;
}) {
  const retest = report.retest;
  const sessionRetest = session?.retest;
  const problemText = retest?.problem ?? sessionRetest?.text;
  const attempts = sessionRetest?.attempts.length ?? 0;
  const recovered = Boolean(retest?.recovered || session?.status === 'recovered');
  const revealedAnswer = retest?.answer ?? sessionRetest?.revealedAnswer;
  const pending = !recovered && session?.status === 'retest';
  const needsHelp = session?.flags.includes('needs_teacher_help');

  return (
    <div className="retest-layer">
      {problemText ? (
        <>
          <div className="retest-layer__problem">
            <span className="mono-label">유사문제</span>
            <p>{problemText}</p>
          </div>
          <div className="retest-layer__status">
            {recovered ? (
              <>
                <RecoveryStamp size="sm" date={session?.completedAt} />
                <div>
                  <strong>스스로 풀어냈어요</strong>
                  <p>
                    {revealedAnswer ? (
                      <>
                        정답 <span className="mono">{revealedAnswer}</span> · 회복 확인 완료
                      </>
                    ) : (
                      '회복 확인 완료'
                    )}
                  </p>
                </div>
              </>
            ) : (
              <>
                <span className="retest-layer__icon">
                  <Icon name={needsHelp ? 'users' : 'refresh'} size={20} />
                </span>
                <div>
                  <strong>
                    {needsHelp
                      ? '선생님과 함께 확인해요'
                      : attempts > 0
                        ? `${attempts}번째 시도 · 한 번 더`
                        : '아직 회복 확인 전이에요'}
                  </strong>
                  <p>
                    {needsHelp
                      ? '두 번의 연습 끝에 교사 확인이 필요한 상태로 표시했어요.'
                      : '처방을 한 번 더 읽고, 비슷한 문제로 확인해 볼 수 있어요.'}
                  </p>
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <div className="retest-layer__status">
          <span className="retest-layer__icon">
            <Icon name="clock" size={20} />
          </span>
          <div>
            <strong>회복 확인을 준비하고 있어요</strong>
            <p>리포트를 읽은 뒤 유사문제로 회복을 확인해요.</p>
          </div>
        </div>
      )}

      {!teacher && pending && retestHref ? (
        <Link className="btn btn--primary btn--md btn-pulse retest-layer__cta" to={retestHref}>
          <span className="btn__label">{attempts > 0 ? '한 번 더 풀기' : '회복 확인'}</span>
          <Icon name="arrow-right" size={17} />
        </Link>
      ) : null}
    </div>
  );
}

export function MRIReportView({
  report,
  session,
  teacher = false,
  retestHref,
  className,
}: {
  report: MRIReport;
  session?: DiagnosticSession;
  teacher?: boolean;
  retestHref?: string;
  className?: string;
}) {
  const [expandAll, setExpandAll] = useState<boolean | undefined>(undefined);
  const finalErrorType = (session ? effectiveErrorType(session) : undefined) ?? report.diagnosis.errorType;
  const finalConceptTag = (session ? effectiveConceptTag(session) : undefined) ?? report.diagnosis.conceptTag;
  const errorType = teacher ? report.diagnosis.errorType : finalErrorType;
  const conceptTag = teacher ? report.diagnosis.conceptTag : finalConceptTag;
  const meta = ERROR_TYPES[errorType];
  const band = confidenceBand(report.diagnosis.confidence);
  const override = session?.teacherOverride;
  const status = session?.status;
  const statusInfo = status ? statusMeta(status) : null;
  const causeTitle = `${meta?.label ?? errorType} · ${conceptLabel(conceptTag)}`;

  return (
    <article className={cn('mri-report', teacher && 'mri-report--teacher', className)}>
      <header className="mri-report__header">
        <div className="mri-report__brand">
          <span className="mono-label">MRI REPORT</span>
          <span className="mono mri-report__case">
            CASE #{String(report.caseNumber).padStart(3, '0')}
          </span>
        </div>
        <div className="mri-report__meta">
          <span>{formatDate(report.createdAt)}</span>
          <span className="mri-report__divider" aria-hidden="true" />
          <span>{teacher ? '교사용' : '탐구자용'}</span>
        </div>
        <div className="mri-report__stamp">
          {status === 'recovered' ? (
            <RecoveryStamp size="sm" date={session?.completedAt} />
          ) : status === 'paused' ? (
            <span className="report-stamp report-stamp--help">
              <Icon name="users" size={14} />
              교사 확인
            </span>
          ) : (
            <span className="report-stamp report-stamp--pending">
              <Icon name="clock" size={14} />
              회복 전
            </span>
          )}
        </div>
      </header>

      <div className="mri-report__intro">
        <div>
          <h2>표면 아래, 일곱 겹의 생각</h2>
          <p>답이 아니라 사고의 층을 따라가며 찾은 스캔 기록이에요.</p>
        </div>
        <div className="mri-report__intro-badges">
          <StatusChip status={status ?? (report.retest?.recovered ? 'recovered' : 'retest')} />
          {report.teacherReviewed ? <TeacherReviewedChip /> : null}
        </div>
      </div>

      <div className="mri-report__toolbar">
        <button type="button" className="text-btn" onClick={() => setExpandAll(true)}>
          <Icon name="chevron-down" size={15} />
          모두 펼치기
        </button>
        <button type="button" className="text-btn" onClick={() => setExpandAll(false)}>
          <Icon name="chevron-up" size={15} />
          모두 접기
        </button>
      </div>

      <div className="mri-report__layers">
        <LayerCard
          index={1}
          label="표면"
          title={
            <span className="report-answer">
              <span className="mono">{report.studentAnswer}</span>
              <span className={cn('report-answer__tag', report.surface === '오답' ? 'is-wrong' : 'is-right')}>
                {report.surface}
              </span>
            </span>
          }
          icon="scan"
          tone="navy"
          forceOpen={expandAll}
        >
          <div className="report-surface">
            <div>
              <span className="mono-label">내가 쓴 답</span>
              <p className="report-surface__answer mono">{report.studentAnswer}</p>
            </div>
            <div>
              <span className="mono-label">스캔 결과</span>
              <p className="report-surface__result">{report.surface}</p>
            </div>
          </div>
          <p className="report-note">
            {report.surface === '오답'
              ? '답이 달랐던 지점부터 표면이에요. 이제 아래층의 생각을 봐요.'
              : '답은 맞았어요. 설명의 연결까지 확인한 스캔이에요.'}
          </p>
        </LayerCard>

        <LayerCard
          index={2}
          label={teacher ? '풀이 과정' : '내 생각의 흐름'}
          title="내가 들려준 풀이"
          icon="route"
          forceOpen={expandAll}
        >
          <blockquote className="reasoning-quote">“{report.studentReasoning}”</blockquote>
          <p className="report-note">
            학생이 직접 쓴 설명이에요. 오미는 이 말에서 원인을 찾았어요.
          </p>
        </LayerCard>

        <LayerCard
          index={3}
          label={teacher ? 'AI 진단' : '끊긴 부분'}
          title={causeTitle}
          icon={meta?.icon ?? 'target'}
          tone="cyan"
          forceOpen={expandAll}
        >
          <div className="cause-grid">
            <div>
              <span className="mono-label">오류 유형</span>
              <ErrorTypeChip type={errorType} />
            </div>
            <div>
              <span className="mono-label">개념 태그</span>
              <p>{conceptLabel(conceptTag)}</p>
            </div>
            <div>
              <span className="mono-label">오미의 확신</span>
              <ConfidenceBadge
                confidence={report.diagnosis.confidence}
                audience={teacher ? 'teacher' : 'student'}
              />
            </div>
            <div>
              <span className="mono-label">선수 개념</span>
              <p>{report.diagnosis.prerequisite}</p>
            </div>
          </div>
          <p className="cause-summary">{report.diagnosis.summary}</p>
          {report.diagnosis.secondary ? (
            <p className="cause-secondary">
              함께 살펴볼 가능성 · {ERROR_TYPES[report.diagnosis.secondary.errorType]?.label} /{' '}
              {conceptLabel(report.diagnosis.secondary.conceptTag)}
            </p>
          ) : null}
          {band.key === 'low' ? (
            <p className="cause-caution">
              <Icon name="info" size={15} />
              오미의 확신이 높지 않아요. 선생님과 한 번 더 확인하면 더 정확해져요.
            </p>
          ) : null}
          {override ? (
            <div className="teacher-override">
              <div className="teacher-override__head">
                <TeacherReviewedChip />
                <span>{teacher ? '선생님이 확인한 원인' : '선생님이 확인했어요'}</span>
              </div>
              {teacher ? (
                <div className="teacher-override__labels">
                  <ErrorTypeChip type={override.errorType} size="sm" />
                  <span>{conceptLabel(override.conceptTag)}</span>
                </div>
              ) : null}
              {override.note ? <p>{override.note}</p> : null}
            </div>
          ) : null}
        </LayerCard>

        <LayerCard
          index={4}
          label={teacher ? '근거' : '오미가 찾은 근거'}
          title="학생 발화에서 정확히 인용했어요"
          icon="quote"
          forceOpen={expandAll}
        >
          <div className="evidence-list">
            {report.evidence.map((quote, index) => (
              <EvidenceQuote key={`${quote}-${index}`} quote={quote} index={index} />
            ))}
          </div>
          {report.evidence.length === 0 ? (
            <p className="report-note">아직 인용할 만큼의 설명이 없어요.</p>
          ) : null}
        </LayerCard>

        <LayerCard
          index={5}
          label={teacher ? '처방' : '한 조각 처방'}
          title={report.prescription.title}
          icon="spark"
          tone="sun"
          forceOpen={expandAll}
        >
          <PrescriptionCard prescription={report.prescription} />
        </LayerCard>

        <LayerCard
          index={6}
          label={teacher ? '재검사' : '회복 확인'}
          title={report.retest?.problem ?? session?.retest?.text ?? '유사문제로 회복을 확인해요'}
          icon="stamp"
          tone="success"
          forceOpen={expandAll}
        >
          <RetestLayer
            report={report}
            session={session}
            retestHref={retestHref}
            teacher={teacher}
          />
        </LayerCard>

        <LayerCard
          index={7}
          label="기록"
          title={statusInfo ? statusInfo.label : '스캔 기록'}
          icon="notebook"
          defaultOpen={false}
          forceOpen={expandAll}
        >
          <dl className="record-grid">
            <div>
              <dt>케이스</dt>
              <dd className="mono">CASE #{String(report.caseNumber).padStart(3, '0')}</dd>
            </div>
            <div>
              <dt>스캔 날짜</dt>
              <dd>{formatDate(report.createdAt)}</dd>
            </div>
            <div>
              <dt>회복 상태</dt>
              <dd>{report.retest?.recovered ? '회복 확인' : statusInfo?.label ?? '진행 중'}</dd>
            </div>
            <div>
              <dt>교사 확인</dt>
              <dd>{report.teacherReviewed ? '확인함' : '확인 전'}</dd>
            </div>
          </dl>
          <p className="report-note">
            이 리포트는 스캔 시점의 기록이에요. 회복은 ‘이번 유사문제를 스스로 풀었다’는 뜻이에요.
          </p>
        </LayerCard>
      </div>

      <footer className="mri-report__footer">
        <span className="mri-report__message">
          <Icon name="heart" size={15} />
          {report.studentMessage}
        </span>
        <span className="mri-report__confidence">
          {teacher
            ? `오미의 진단은 교사가 확인할 수 있어요 · 신뢰도 ${confidencePercent(report.diagnosis.confidence)}`
            : '오미의 진단은 교사가 확인할 수 있어요'}
        </span>
      </footer>
    </article>
  );
}
