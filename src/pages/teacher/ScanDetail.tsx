import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  DiagnosticSession,
  ErrorType,
  MRIReport,
  Problem,
  ProblemAnswerKey,
} from '../../../shared/contracts';
import { ALL_ERROR_ORDER, CONCEPTS, ERROR_TYPES, conceptLabel } from '../../../shared/concepts';
import { api } from '../../lib/api';
import {
  caseLabel,
  cn,
  formatDate,
  formatTime,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Omi } from '../../components/Omi';
import {
  ConfidenceBadge,
  ErrorTypeChip,
  SampleChip,
  StatusChip,
  TeacherReviewedChip,
} from '../../components/Chips';
import { EvidenceQuote, MRIReportView, RecoveryStamp } from '../../components/report/MRIReport';
import { Button, buttonClass } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { useTeacherData } from '../../components/ui/Shell';
import { useToast } from '../../components/ui/Toast';

interface SessionDetail {
  session: DiagnosticSession;
  report: MRIReport | null;
  problem: Problem;
  answerKey?: ProblemAnswerKey;
}

const FLAG_INFO: Record<
  string,
  { label: string; body: string; tone: string; icon: string }
> = {  student_distress: {
    label: '돌봄이 필요해요',
    body: '학생이 힘들어하는 표현을 보여 스캔을 멈췄어요. 대화를 확인하고 직접 살펴봐 주세요.',
    tone: 'coral',
    icon: 'heart',
  },
  needs_teacher_help: {
    label: '교사 확인이 필요해요',
    body: '두 번의 연습 후에도 회복되지 않아 표시했어요. 처방을 함께 다시 볼 수 있어요.',
    tone: 'sun',
    icon: 'users',
  },
  low_confidence: {
    label: '신뢰도가 낮아요',
    body: 'AI 진단의 확신이 낮아요. 근거를 확인하고 최종 라벨을 정해 주세요.',
    tone: 'sun',
    icon: 'info',
  },
  personal_info_masked: {
    label: '개인정보를 가렸어요',
    body: '학생 글에서 개인정보로 보이는 부분을 [개인정보]로 바꿔 저장했어요.',
    tone: 'muted',
    icon: 'lock',
  },
};

const AI_FALLBACK_LABELS: Record<string, string> = {
  request_failed: 'AI 응답 시간 초과·연결 실패',
  invalid_json: 'AI 응답 형식 오류',
  message_length: 'AI 질문 길이 검증 실패',
  answer_leak: '정답 노출 검증 실패',
  safety_flag: '안전 표현 검증 실패',
  probe_type: '질문 유형 검증 실패',
  hypothesis_error: '오류 유형 검증 실패',
  concept_tag: '개념 태그 검증 실패',
  concept_not_allowed: '문제에 없는 개념 태그',
  budget_limit: 'AI 호출·예산 한도 도달',
  no_api_key: '선생님 Gemini API 키 미연결',
  evidence: '근거 인용 검증 실패',
  summary: '진단 요약 검증 실패',
  prescription_shape: '처방 형식 검증 실패',
  prescription_length: '처방 길이 검증 실패',
  confidence: '신뢰도 범위 검증 실패',
  error_type: '오류 유형 검증 실패',
};

function roleLabel(role: string): string {
  if (role === 'omi') return '오미';
  if (role === 'student') return '학생';
  return '시스템';
}

function TeacherTranscript({ session }: { session: DiagnosticSession }) {
  return (
    <ol className="teacher-transcript__list">
      {session.turns.map((turn) => (
        <li key={turn.id} className={cn('teacher-turn', `teacher-turn--${turn.role}`)}>
          <span className="teacher-turn__role">{roleLabel(turn.role)}</span>
          <p>{turn.text}</p>
          <time>{formatTime(turn.createdAt)}</time>
        </li>
      ))}
    </ol>
  );
}

export default function ScanDetail() {
  useDocumentTitle('스캔 상세');
  const { sessionId } = useParams<{ sessionId: string }>();
  const { data, loading, error } = useApiQuery<SessionDetail>(
    sessionId ? `/sessions/${sessionId}` : null,
  );
  const { data: teacherData, reload: reloadTeacherData } = useTeacherData();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [localSession, setLocalSession] = useState<DiagnosticSession | null>(null);
  const [localReport, setLocalReport] = useState<MRIReport | null>(null);
  const [overrideType, setOverrideType] = useState<ErrorType>('concept_gap');
  const [overrideConcept, setOverrideConcept] = useState('fraction-compare');
  const [overrideNote, setOverrideNote] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (data) {
      setLocalSession(data.session);
      setLocalReport(data.report);
    }
  }, [data]);

  const session = localSession ?? data?.session;
  const report = localReport ?? data?.report ?? null;

  useEffect(() => {
    if (!session) return;
    const source = session.teacherOverride ?? session.diagnosis;
    if (source) {
      setOverrideType(source.errorType);
      setOverrideConcept(source.conceptTag);
    }
    setOverrideNote(session.teacherOverride?.note ?? '');
  }, [
    session?.id,
    session?.teacherOverride?.updatedAt,
    session?.diagnosis?.errorType,
    session?.diagnosis?.conceptTag,
  ]);

  if (loading) {
    return (
      <div className="container page">
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          스캔을 불러오는 중…
        </div>
      </div>
    );
  }

  if (error || !data || !session) {
    return (
      <div className="container page">
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>스캔을 불러오지 못했어요</h1>
          <p>{error ?? '스캔을 찾을 수 없어요.'}</p>
          <Link to="/teacher/scans" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            스캔 목록으로
          </Link>
        </div>
      </div>
    );
  }

  const problem = data.problem;
  const answerKey = data.answerKey;
  const classroom = teacherData.classrooms.find((item) => item.code === session.classroomCode);
  const diagnosis = session.diagnosis;
  const diagnosisSource =
    session.diagnosisSource ?? (session.aiMode === 'ai' ? 'ai' : 'rules');
  const flags = session.flags.filter((flag) => FLAG_INFO[flag]);

  async function handleOverride() {
    if (!session) return;
    setSavingOverride(true);
    try {
      const response = await api<{ session: DiagnosticSession; report: MRIReport | null }>(
        '/teacher/override',
        {
          method: 'POST',
          body: {
            sessionId: session.id,
            errorType: overrideType,
            conceptTag: overrideConcept,
            note: overrideNote,
          },
        },
      );
      setLocalSession(response.session);
      setLocalReport(response.report);
      reloadTeacherData();
      showToast('교사 확인 라벨을 저장했어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '라벨을 저장하지 못했어요.', 'error');
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleDelete() {
    if (!session) return;
    setDeleting(true);
    try {
      await api(`/teacher/sessions/${session.id}/delete`, { method: 'POST' });
      reloadTeacherData();
      showToast('스캔과 리포트를 삭제했어요.', 'success');
      navigate('/teacher/scans');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '삭제하지 못했어요.', 'error');
      setDeleting(false);
    }
  }

  return (
    <div className="container page scan-detail">
      <div className="detail-topbar">
        <Link to="/teacher/scans" className="text-link">
          <Icon name="arrow-left" size={15} />
          스캔 목록
        </Link>
        <div className="detail-topbar__case">
          <span className="mono">{caseLabel(session.caseNumber)}</span>
          <StatusChip status={session.status} />
          {session.isSample ? <SampleChip /> : null}
        </div>
        <span className="detail-topbar__date">{formatDate(session.createdAt)}</span>
      </div>

      <header className="detail-head">
        <div className="detail-student">
          <span className="detail-student__avatar">{session.studentLabel.slice(0, 1)}</span>
          <div>
            <span className="eyebrow">학생 스캔</span>
            <h1>{session.studentLabel}의 생각 스캔</h1>
            <p>
              {classroom?.name ?? session.classroomCode} · {problem.unit} · {problem.text}
            </p>
          </div>
        </div>
        <div className="detail-head__actions">
          <Link
            to={`/teacher/students/${session.studentUid}`}
            className={buttonClass({ variant: 'secondary', size: 'sm' })}
          >
            <Icon name="user" size={15} />
            학생 기록
          </Link>
          <Button variant="quiet" size="sm" icon="print" onClick={() => window.print()}>
            인쇄
          </Button>
        </div>
      </header>

      {flags.length > 0 ? (
        <div className="detail-flags">
          {flags.map((flag) => {
            const info = FLAG_INFO[flag];
            return (
              <div key={flag} className={cn('detail-flag', `detail-flag--${info.tone}`)}>
                <span className="detail-flag__icon">
                  <Icon name={info.icon} size={17} />
                </span>
                <div>
                  <strong>{info.label}</strong>
                  <p>{info.body}</p>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="detail-layout">
        <div className="detail-main">
          {report ? (
            <>
              <MRIReportView report={report} session={session} teacher />
              <details className="detail-transcript">
                <summary>
                  <span>
                    <Icon name="quote" size={16} />
                    스캔 대화 전체 보기
                  </span>
                  <span>{session.turns.length}턴</span>
                  <Icon name="chevron-down" size={17} />
                </summary>
                <TeacherTranscript session={session} />
              </details>
            </>
          ) : (
            <div className="panel panel--paper detail-no-report">
              <Omi expression="careful" size={132} float />
              <span className="eyebrow">교사 확인 필요</span>
              <h2>아직 리포트가 만들어지지 않았어요.</h2>
              <p>
                스캔이 중단되었거나 진단 전 상태예요. 아래 대화 기록을 확인하고, 필요하면
                라벨을 직접 정해 주세요.
              </p>
              {session.turns.length > 0 ? (
                <div className="detail-no-report__transcript">
                  <span className="mono-label">스캔 대화</span>
                  <TeacherTranscript session={session} />
                </div>
              ) : null}
            </div>
          )}
        </div>

        <aside className="detail-side">
          <section className="panel panel--paper detail-diagnosis">
            <div className="panel__head">
              <div>
                <span className="eyebrow">AI 진단</span>
                <h2>오미가 찾은 원인</h2>
              </div>
              {session.teacherReviewed ? <TeacherReviewedChip /> : null}
            </div>
            {diagnosis ? (
              <>
                <div className="detail-diagnosis__labels">
                  <ErrorTypeChip type={diagnosis.errorType} />
                  <span>{conceptLabel(diagnosis.conceptTag)}</span>
                </div>
                <ConfidenceBadge confidence={diagnosis.confidence} />
                <p className="detail-diagnosis__source">
                  <Icon
                    name={diagnosisSource === 'ai' ? 'spark' : 'shield'}
                    size={14}
                  />
                  {diagnosisSource === 'ai'
                    ? 'AI 진단이 리포트에 적용됐어요.'
                    : session.aiMode === 'ai'
                      ? `규칙 기반으로 대체됐어요${
                          session.aiFallbackReason
                            ? ` · ${AI_FALLBACK_LABELS[session.aiFallbackReason] ?? session.aiFallbackReason}`
                            : ''
                        }`
                      : '규칙 기반 진단이에요.'}
                </p>
                <p className="detail-diagnosis__summary">{diagnosis.summary}</p>
                <dl className="detail-diagnosis__grid">
                  <div>
                    <dt>선수 개념</dt>
                    <dd>{diagnosis.prerequisite}</dd>
                  </div>
                  <div>
                    <dt>보조 가능성</dt>
                    <dd>
                      {diagnosis.secondary
                        ? `${ERROR_TYPES[diagnosis.secondary.errorType]?.label} · ${conceptLabel(
                            diagnosis.secondary.conceptTag,
                          )}`
                        : '없음'}
                    </dd>
                  </div>
                </dl>
                {diagnosis.evidence.length > 0 ? (
                  <div className="detail-diagnosis__evidence">
                    <span className="mono-label">근거 인용</span>
                    {diagnosis.evidence.map((quote, index) => (
                      <EvidenceQuote key={`${quote}-${index}`} quote={quote} />
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="muted">아직 진단이 만들어지지 않았어요.</p>
            )}
          </section>

          <section className="panel panel--paper detail-override">
            <div className="panel__head">
              <div>
                <span className="eyebrow">교사 확인</span>
                <h2>최종 라벨을 정해요</h2>
              </div>
              <Icon name="edit" size={18} />
            </div>
            <p className="detail-override__help">
              AI 라벨을 그대로 두거나, 근거를 보고 더 알맞은 라벨로 바꿀 수 있어요.
            </p>
            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">오류 유형</span>
                <select
                  className="input"
                  value={overrideType}
                  onChange={(event) => setOverrideType(event.target.value as ErrorType)}
                >
                  {ALL_ERROR_ORDER.map((type) => (
                    <option key={type} value={type}>
                      {ERROR_TYPES[type].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">개념 태그</span>
                <select
                  className="input"
                  value={overrideConcept}
                  onChange={(event) => setOverrideConcept(event.target.value)}
                >
                  {Object.entries(CONCEPTS).map(([tag, label]) => (
                    <option key={tag} value={tag}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span className="field__label">교사 메모 (선택)</span>
              <textarea
                className="input input--area"
                rows={3}
                value={overrideNote}
                onChange={(event) => setOverrideNote(event.target.value.slice(0, 300))}
                placeholder="예: 분모를 맞추는 절차보다 분수의 크기 개념이 흔들려 개념으로 수정했어요."
                maxLength={300}
              />
            </label>
            {session.teacherOverride ? (
              <div className="detail-override__current">
                <span className="mono-label">현재 교사 라벨</span>
                <div>
                  <ErrorTypeChip type={session.teacherOverride.errorType} size="sm" />
                  <span>{conceptLabel(session.teacherOverride.conceptTag)}</span>
                </div>
                {session.teacherOverride.note ? <p>{session.teacherOverride.note}</p> : null}
              </div>
            ) : null}
            <Button
              size="md"
              full
              pulse
              loading={savingOverride}
              onClick={handleOverride}
              icon="save"
            >
              스캔 저장
            </Button>
          </section>

          {answerKey ? (
            <details className="panel panel--paper detail-answer-key" open>
              <summary>
                <span>
                  <Icon name="lock" size={15} />
                  답안 키 · 교사만 볼 수 있어요
                </span>
                <Icon name="chevron-down" size={16} />
              </summary>
              <div className="detail-answer-key__body">
                <div className="detail-answer-key__answer">
                  <span className="mono-label">정답</span>
                  <strong className="mono">{answerKey.answer}</strong>
                  {answerKey.acceptableAnswers.length > 1 ? (
                    <span className="detail-answer-key__acceptable">
                      허용 · {answerKey.acceptableAnswers.slice(1).join(', ')}
                    </span>
                  ) : null}
                </div>
                <div className="detail-answer-key__section">
                  <span className="mono-label">풀이 단계</span>
                  <ol>
                    {answerKey.solutionSteps.map((step) => (
                      <li key={step.step}>
                        <span className="mono">{step.step}</span>
                        <span>{step.text}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="detail-answer-key__section">
                  <span className="mono-label">흔한 오개념</span>
                  <div className="detail-misconceptions">
                    {answerKey.misconceptions.map((item) => (
                      <div key={item.id} className="detail-misconception">
                        <ErrorTypeChip type={item.errorType} size="sm" />
                        <strong>{item.statement}</strong>
                        <p>
                          <span>확인 질문</span> {item.probe}
                        </p>
                        <p>
                          <span>처방</span> {item.remediation}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="detail-answer-key__section">
                  <span className="mono-label">유사문제</span>
                  <ul className="detail-similar">
                    {answerKey.similarProblems.map((item) => (
                      <li key={item.id}>
                        <span>{item.text}</span>
                        <span className="mono">정답 {item.answer}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </details>
          ) : null}

          <section className="panel panel--paper detail-retest">
            <div className="panel__head">
              <div>
                <span className="eyebrow">회복 확인</span>
                <h2>유사문제 시도</h2>
              </div>
              {session.status === 'recovered' ? (
                <RecoveryStamp size="sm" date={session.completedAt} />
              ) : null}
            </div>
            {session.retest ? (
              <>
                <p className="detail-retest__problem">{session.retest.text}</p>
                {session.retest.attempts.length === 0 ? (
                  <p className="muted">아직 시도하지 않았어요.</p>
                ) : (
                  <ul className="detail-retest__attempts">
                    {session.retest.attempts.map((attempt, index) => (
                      <li key={`${attempt.attemptedAt}-${index}`}>
                        <span className="mono">{index + 1}</span>
                        <span className="mono">{attempt.answer}</span>
                        <span className={attempt.correct ? 'is-correct' : 'is-retry'}>
                          {attempt.correct ? '회복' : '한 번 더'}
                        </span>
                        <time>{formatDate(attempt.attemptedAt)}</time>
                      </li>
                    ))}
                  </ul>
                )}
                {session.flags.includes('needs_teacher_help') ? (
                  <p className="detail-retest__help">
                    <Icon name="users" size={14} />
                    두 번의 연습 후 교사 확인이 필요한 상태예요.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="muted">유사문제가 아직 준비되지 않았어요.</p>
            )}
          </section>

          <section className="detail-danger">
            <div>
              <strong>스캔 삭제</strong>
              <p>학생 기록과 리포트를 즉시 삭제해요. 되돌릴 수 없어요.</p>
            </div>
            <Button variant="danger" size="sm" icon="trash" onClick={() => setDeleteOpen(true)}>
              삭제
            </Button>
          </section>
        </aside>
      </div>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="스캔을 삭제할까요?"
        description="스캔 대화와 MRI 리포트가 함께 삭제돼요. 이 작업은 되돌릴 수 없어요."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              취소
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleDelete} icon="trash">
              삭제
            </Button>
          </>
        }
      >
        <p className="dialog-confirm-text">
          <strong>{session.studentLabel}</strong> 학생의{' '}
          <strong>{caseLabel(session.caseNumber)}</strong> 스캔을 삭제해요.
        </p>
      </Dialog>
    </div>
  );
}
