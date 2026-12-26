import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type {
  Classroom,
  Grade,
  ImageCleanupPreview,
  ImageCleanupResult,
  TeacherAiKeyResponse,
} from '../../../shared/contracts';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, useApiQuery, useDocumentTitle } from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Button, buttonClass } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { PageHeader, useTeacherData } from '../../components/ui/Shell';
import { UpdateLogButton } from '../../components/ui/UpdateLogButton';
import { useToast } from '../../components/ui/Toast';

function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}

export default function TeacherSettings() {
  useDocumentTitle('설정');
  const { data, reload } = useTeacherData();
  const {
    data: aiKey,
    reload: reloadAiKey,
    setData: setAiKey,
  } = useApiQuery<TeacherAiKeyResponse>('/teacher/ai-key');
  const { showToast } = useToast();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [className, setClassName] = useState('');
  const [classGrade, setClassGrade] = useState<Grade>(5);
  const [creating, setCreating] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupPreview, setCleanupPreview] = useState<ImageCleanupPreview | null>(null);
  const [cleanupGrace, setCleanupGrace] = useState(24);
  const [cleanupConfirm, setCleanupConfirm] = useState(false);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [connectingAi, setConnectingAi] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnectingAi, setDisconnectingAi] = useState(false);

  const sampleCount = data.sessions.filter((session) => session.isSample).length;
  const aiConnection = aiKey?.connection ?? data.aiConnection;
  const aiConnected = aiConnection?.connected ?? data.aiMode === 'ai';
  const aiBudget = aiKey?.budget;

  async function handleConnectAi(event: FormEvent) {
    event.preventDefault();
    const key = geminiKey.trim();
    if (key.length < 8) {
      showToast('Gemini API 키를 입력해 주세요.', 'error');
      return;
    }
    setConnectingAi(true);
    try {
      const response = await api<TeacherAiKeyResponse>('/teacher/ai-key', {
        method: 'PUT',
        body: { apiKey: key },
      });
      setAiKey(response);
      setGeminiKey('');
      reload();
      showToast('Gemini API 키를 연결했어요. 이제 이 반 스캔에 AI가 적용돼요.', 'success');
    } catch (caught) {
      showToast(
        caught instanceof Error ? caught.message : 'Gemini API 키를 확인하지 못했어요.',
        'error',
      );
      reloadAiKey();
    } finally {
      setConnectingAi(false);
    }
  }

  async function handleDisconnectAi() {
    setDisconnectingAi(true);
    try {
      const response = await api<TeacherAiKeyResponse>('/teacher/ai-key', { method: 'DELETE' });
      setAiKey(response);
      setDisconnectOpen(false);
      reload();
      showToast('Gemini API 키 연결을 해제했어요. 규칙 기반 진단으로 동작해요.', 'success');
    } catch (caught) {
      showToast(
        caught instanceof Error ? caught.message : '연결을 해제하지 못했어요.',
        'error',
      );
    } finally {
      setDisconnectingAi(false);
    }
  }

  async function handleCreateClass(event: FormEvent) {
    event.preventDefault();
    if (className.trim().length < 2) {
      showToast('학급 이름을 2자 이상 입력해 주세요.', 'error');
      return;
    }
    setCreating(true);
    try {
      const response = await api<{ classroom: Classroom }>('/teacher/classrooms', {
        method: 'POST',
        body: { name: className.trim(), grade: classGrade },
      });
      showToast(`학급을 만들었어요. 코드는 ${response.classroom.code}예요.`, 'success');
      setClassName('');
      reload();
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '학급을 만들지 못했어요.', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`${code} 코드를 복사했어요.`, 'success');
    } catch {
      showToast('복사하지 못했어요. 코드를 직접 알려주세요.', 'error');
    }
  }

  async function loadCleanupPreview(graceHours = cleanupGrace) {
    setCleanupLoading(true);
    setCleanupError(null);
    try {
      const preview = await api<ImageCleanupPreview>(
        `/teacher/images/orphans?graceHours=${encodeURIComponent(String(graceHours))}`,
      );
      setCleanupPreview(preview);
    } catch (caught) {
      setCleanupPreview(null);
      setCleanupError(caught instanceof Error ? caught.message : '이미지 목록을 불러오지 못했어요.');
    } finally {
      setCleanupLoading(false);
    }
  }

  function openCleanup() {
    setCleanupOpen(true);
    setCleanupConfirm(false);
    void loadCleanupPreview(cleanupGrace);
  }

  function changeCleanupGrace(next: number) {
    setCleanupGrace(next);
    setCleanupConfirm(false);
    void loadCleanupPreview(next);
  }

  async function handleCleanup() {
    if (!cleanupPreview || cleanupPreview.candidates.length === 0 || !cleanupConfirm) return;
    setCleaning(true);
    try {
      const result = await api<ImageCleanupResult>('/teacher/images/orphans/cleanup', {
        method: 'POST',
        body: { confirm: true, graceHours: cleanupGrace },
      });
      setCleanupConfirm(false);
      if (result.failed > 0) {
        showToast(
          `${result.deleted}개를 삭제했고 ${result.failed}개는 삭제하지 못했어요.`,
          'error',
        );
      } else {
        showToast(`${result.deleted}개 이미지를 정리했어요.`, 'success');
      }
      await loadCleanupPreview(cleanupGrace);
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '이미지를 정리하지 못했어요.', 'error');
    } finally {
      setCleaning(false);
    }
  }

  return (
    <div className="container page teacher-settings">
      <PageHeader
        eyebrow="연구소 설정"
        title="학급과 AI 사용을 관리해요."
        description="학급 코드, 내 Gemini API 키, 보존 기간을 확인해요. 학생에게는 별명과 학급 코드만 필요해요."
        actions={
          <Link to="/teacher" className={buttonClass({ variant: 'ghost', size: 'sm' })}>
            대시보드
          </Link>
        }
      />

      <Dialog
        open={disconnectOpen}
        onClose={() => {
          if (!disconnectingAi) setDisconnectOpen(false);
        }}
        title="Gemini API 키 연결을 해제할까요?"
        description="해제하면 이 반 학생 스캔의 AI 질문·진단이 규칙 기반으로 바뀌어요. 저장된 키는 서버에서 삭제돼요."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDisconnectOpen(false)}
              disabled={disconnectingAi}
            >
              닫기
            </Button>
            <Button
              variant="danger"
              icon="trash"
              loading={disconnectingAi}
              onClick={() => void handleDisconnectAi()}
            >
              연결 해제
            </Button>
          </>
        }
      >
        <p className="settings-ai-note">
          연결된 키 <b className="mono">{aiConnection?.keyHint ?? '••••'}</b>는 다시 복구할 수 없어요. 필요하면 같은 화면에서 새 키를 다시 연결할 수 있어요.
        </p>
      </Dialog>

      <div className="settings-grid">
        <div className="settings-main">
          <section className="panel panel--paper settings-section">
            <div className="panel__head">
              <div>
                <span className="eyebrow">학급</span>
                <h2>우리 반 연구소</h2>
              </div>
              <span className="panel__hint">{data.classrooms.length}개 학급</span>
            </div>
            <ul className="settings-classes">
              {data.classrooms.map((classroom) => {
                const studentCount = data.students.filter(
                  (student) => student.classroomCode === classroom.code,
                ).length;
                return (
                  <li key={classroom.code} className="settings-class">
                    <div className="settings-class__main">
                      <strong>{classroom.name}</strong>
                      <span className="mono">{classroom.code}</span>
                      <span className="settings-class__meta">
                        {classroom.grade}학년 · 학생 {studentCount}명
                      </span>
                    </div>
                    <button
                      type="button"
                      className={buttonClass({ variant: 'quiet', size: 'sm' })}
                      onClick={() => copyCode(classroom.code)}
                    >
                      <Icon name="copy" size={14} />
                      코드 복사
                    </button>
                  </li>
                );
              })}
            </ul>

            <form className="settings-create-class" onSubmit={handleCreateClass}>
              <span className="mono-label">새 학급 만들기</span>
              <div className="settings-create-class__row">
                <input
                  className="input"
                  value={className}
                  onChange={(event) => setClassName(event.target.value)}
                  placeholder="예: 5학년 3반"
                  maxLength={24}
                  aria-label="새 학급 이름"
                />
                <select
                  className="input"
                  value={classGrade}
                  onChange={(event) => setClassGrade(Number(event.target.value) as Grade)}
                  aria-label="새 학급 학년"
                >
                  <option value={3}>3학년</option>
                  <option value={4}>4학년</option>
                  <option value={5}>5학년</option>
                  <option value={6}>6학년</option>
                </select>
                <Button type="submit" pulse loading={creating} icon="plus">
                  학급 만들기
                </Button>
              </div>
              <p className="settings-create-class__hint">
                학급을 만들면 입장 코드가 자동으로 생겨요. 학생에게 코드와 별명만 알려주세요.
              </p>
            </form>
          </section>

          <section className="panel panel--paper settings-section">
            <div className="panel__head">
              <div>
                <span className="eyebrow">AI · BYOK</span>
                <h2>내 Gemini API 키</h2>
              </div>
              <span className={`ai-mode-chip ai-mode-chip--${aiConnected ? 'ai' : 'rules'}`}>
                <Icon name={aiConnected ? 'spark' : 'shield'} size={14} />
                {aiConnected ? 'AI 연결됨' : '규칙 기반'}
              </span>
            </div>
            <div className="settings-ai-status">
              <div>
                <span className="mono-label">모델</span>
                <strong>{aiConnection?.model ?? 'gemini-3.5-flash-lite'}</strong>
              </div>
              <div>
                <span className="mono-label">현재 진단</span>
                <strong>
                  {aiConnected
                    ? 'AI 질문 + 규칙 기반 폴백'
                    : '규칙 기반 진단 + 완전한 리포트'}
                </strong>
              </div>
            </div>
            <p className="settings-ai-note">
              선생님이 연결한 Gemini API 키로 이 반 학생들의 AI 질문과 진단을 만들어요. 키는 연구소 서버에만 저장되고 학생 화면에는 표시되지 않아요. 사용량과 요금은 키를 발급받은 Google 계정에 청구돼요.
            </p>
            <div className="settings-ai-key">
              {aiConnected ? (
                <p className="settings-ai-key__status">
                  <Icon name="check-circle" size={15} />
                  <span>
                    연결됨 · 키 <b className="mono">{aiConnection?.keyHint}</b>
                    {aiConnection?.updatedAt ? ` · ${formatDate(aiConnection.updatedAt)} 연결` : ''}
                  </span>
                </p>
              ) : (
                <p className="settings-ai-key__status settings-ai-key__status--off">
                  <Icon name="info" size={15} />
                  <span>
                    아직 연결된 키가 없어요. 키가 없어도 스캔·리포트·재검사는 규칙 기반으로 모두 동작해요.
                  </span>
                </p>
              )}
              <form className="settings-ai-key__form" onSubmit={handleConnectAi}>
                <label className="mono-label" htmlFor="gemini-api-key">
                  {aiConnected ? '새 Gemini API 키로 바꾸기' : 'Gemini API 키 연결하기'}
                </label>
                <div className="settings-ai-key__row">
                  <input
                    id="gemini-api-key"
                    className="input"
                    type="password"
                    value={geminiKey}
                    onChange={(event) => setGeminiKey(event.target.value)}
                    placeholder="AIza..."
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={300}
                  />
                  <Button type="submit" pulse={!aiConnected} loading={connectingAi} icon="spark">
                    {aiConnected ? '키 바꾸기' : '키 연결하기'}
                  </Button>
                </div>
                <p className="settings-ai-key__hint">
                  저장하기 전에 Google Gemini API에 연결해 모델 사용 가능 여부를 확인해요. 연결한 키는 끝자리만 보여 주고, 언제든 해제할 수 있어요.
                </p>
              </form>
              <div className="settings-ai-key__links">
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google AI Studio에서 Gemini API 키 만들기
                  <Icon name="arrow-right" size={14} />
                </a>
                {aiConnected ? (
                  <Button
                    variant="quiet"
                    size="sm"
                    icon="trash"
                    onClick={() => setDisconnectOpen(true)}
                  >
                    연결 해제
                  </Button>
                ) : null}
              </div>
            </div>
            <Link
              to="/teacher/pilot"
              className={buttonClass({ variant: 'secondary', size: 'sm' })}
            >
              과목별 일치율·지연 보기
              <Icon name="arrow-right" size={15} />
            </Link>
            {aiBudget ? (
              <div className={`settings-budget ${aiBudget.blocked ? 'is-blocked' : ''}`}>
                <div className="settings-budget__head">
                  <span className="mono-label">내 키의 AI 호출·예산 한도</span>
                  <strong>{aiBudget.blocked ? '한도 도달 · 규칙 기반 전환' : '정상 범위'}</strong>
                </div>
                <div className="settings-budget__rows">
                  <span>
                    오늘 호출{' '}
                    <b className="mono">
                      {aiBudget.callsToday.toLocaleString()} /{' '}
                      {aiBudget.dailyCallLimit?.toLocaleString() ?? '무제한'}
                    </b>
                  </span>
                  <span>
                    오늘 토큰{' '}
                    <b className="mono">
                      {aiBudget.tokensToday.toLocaleString()} /{' '}
                      {aiBudget.dailyTokenLimit?.toLocaleString() ?? '무제한'}
                    </b>
                  </span>
                  <span>
                    이번 달 비용{' '}
                    <b className="mono">
                      ${aiBudget.costThisMonthUsd.toFixed(4)} /{' '}
                      {aiBudget.monthlyCostLimitUsd === null
                        ? '한도 없음'
                        : `$${aiBudget.monthlyCostLimitUsd}`}
                    </b>
                  </span>
                </div>
                {aiBudget.blocked ? (
                  <p>한도에 도달하면 AI 질문·진단을 건너뛰고 규칙 기반으로 계속 동작해요.</p>
                ) : (
                  <p>
                    한도는 서버 환경에서 설정하며, 연결된 내 Gemini API 키 기준으로 계산해요. 도달 시 규칙 기반으로 자동 전환해요.
                  </p>
                )}
              </div>
            ) : null}
            <div className="settings-usage">
              <div className="settings-usage__head">
                <span className="mono-label">최근 AI 사용량 (내 키 기준)</span>
                <span>호출 {data.aiUsage.reduce((sum, row) => sum + row.calls, 0)}회</span>
              </div>
              {data.aiUsage.length === 0 ? (
                <p className="muted">아직 AI 호출 기록이 없어요.</p>
              ) : (
                <table className="settings-usage__table">
                  <thead>
                    <tr>
                      <th scope="col">날짜</th>
                      <th scope="col">호출</th>
                      <th scope="col">입력 토큰</th>
                      <th scope="col">출력 토큰</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.aiUsage.map((row) => (
                      <tr key={row.date}>
                        <td>{formatDate(`${row.date}T00:00:00`)}</td>
                        <td className="mono">{row.calls}</td>
                        <td className="mono">{row.inputTokens.toLocaleString()}</td>
                        <td className="mono">{row.outputTokens.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="panel panel--paper settings-section">
            <div className="panel__head">
              <div>
                <span className="eyebrow">이미지 자료</span>
                <h2>사용하지 않는 이미지</h2>
              </div>
              <Icon name="image" size={18} />
            </div>
            <p className="settings-ai-note">
              문제 편집 중 올렸지만 저장하지 않은 이미지가 쌓일 수 있어요. 24시간 이상 지난
              파일만 후보로 보여 주고, 확인 후에만 삭제해요.
            </p>
            <Button variant="secondary" size="sm" icon="search" onClick={openCleanup}>
              사용하지 않는 이미지 확인
            </Button>
          </section>

          <section className="panel panel--paper settings-section">
            <div className="panel__head">
              <div>
                <span className="eyebrow">보존과 개인정보</span>
                <h2>데이터 보존</h2>
              </div>
            </div>
            <div className="settings-retention">
              <div>
                <span className="mono-label">기본 보존</span>
                <strong>30일</strong>
                <p>스캔 대화와 MRI 리포트는 파일럿 기본값으로 30일 보존해요.</p>
              </div>
              <div>
                <span className="mono-label">즉시 삭제</span>
                <strong>교사</strong>
                <p>스캔 상세에서 학생 기록과 리포트를 바로 삭제할 수 있어요.</p>
              </div>
            </div>
            <div className="settings-privacy-list">
              <p>
                <Icon name="check" size={14} />
                학생은 별명과 익명 UID만 사용해요.
              </p>
              <p>
                <Icon name="check" size={14} />
                답안 키는 학생 화면에 직접 공개되지 않아요.
              </p>
              <p>
                <Icon name="check" size={14} />
                AI 프롬프트에는 실명 대신 별명만 넣어요.
              </p>
              <p>
                <Icon name="check" size={14} />
                ‘MRI’는 생각 스캔 비유이며 의료 진단이 아니에요.
              </p>
            </div>
            <Link to="/teacher/scans" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
              스캔 기록 관리
              <Icon name="arrow-right" size={15} />
            </Link>
          </section>
        </div>

        <aside className="settings-side">
          <section className="panel panel--paper settings-account">
            <div className="panel__head">
              <div>
                <span className="eyebrow">계정</span>
                <h2>교사 계정</h2>
              </div>
              {data.teacher.isDemo ? <span className="sample-chip">체험용</span> : null}
            </div>
            <div className="settings-account__identity">
              <span className="settings-account__avatar">{data.teacher.name.slice(0, 1)}</span>
              <div>
                <strong>{data.teacher.name} 선생님</strong>
                <span>{data.teacher.email}</span>
              </div>
            </div>
            <p className="settings-account__note">
              {data.teacher.isDemo
                ? '체험용 교사실이에요. Gemini API key를 연결하면 이 학급 스캔에 AI 진단을 사용할 수 있어요.'
                : 'Gemini API key로 들어온 교사실이에요. 위의 내 Gemini API 키에서 키를 바꾸거나 연결을 해제할 수 있어요.'}
            </p>
            <Button
              variant="secondary"
              size="sm"
              full
              icon="logout"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              로그아웃
            </Button>
          </section>

          <section className="panel panel--paper settings-updatelog">
            <span className="mono-label">앱 기록</span>
            <h2>업데이트 내역</h2>
            <p>앱이 만들어진 날부터 지금까지의 변경 사항을 날짜별로 볼 수 있어요.</p>
            <UpdateLogButton size="md" />
          </section>

          <section className="settings-demo">
            <span className="settings-demo__icon">
              <Icon name="info" size={18} />
            </span>
            <div>
              <strong>체험용 예시 {sampleCount}건</strong>
              <p>
                대시보드와 스캔 목록에 ‘체험 예시’로 표시돼요. 실제 학생 기록과 함께
                보면서 화면을 익힐 수 있어요.
              </p>
            </div>
          </section>

          <section className="settings-help">
            <span className="mono-label">도움말</span>
            <h2>처음이라면</h2>
            <ol>
              <li>문제 은행에서 문제를 학급에 배정해요.</li>
              <li>학생에게 학급 코드와 별명을 알려줘요.</li>
              <li>스캔이 끝나면 AI 라벨과 근거를 확인해요.</li>
              <li>필요하면 라벨을 수정하고 메모를 남겨요.</li>
            </ol>
          </section>
        </aside>
      </div>

      <Dialog
        open={cleanupOpen}
        onClose={() => {
          if (!cleaning) setCleanupOpen(false);
        }}
        title="사용하지 않는 이미지 확인"
        description="문제에서 참조하지 않고 유예 시간이 지난 이미지만 삭제 후보로 보여요."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCleanupOpen(false)} disabled={cleaning}>
              닫기
            </Button>
            <Button
              variant="danger"
              icon="trash"
              loading={cleaning}
              disabled={
                cleaning ||
                cleanupLoading ||
                !cleanupPreview ||
                cleanupPreview.candidates.length === 0 ||
                !cleanupConfirm
              }
              onClick={() => void handleCleanup()}
            >
              후보 {cleanupPreview?.candidates.length ?? 0}개 삭제
            </Button>
          </>
        }
      >
        <div className="image-cleanup">
          <div className="image-cleanup__summary">
            <div>
              <span className="mono-label">전체 업로드</span>
              <strong>{cleanupPreview?.totalUploads ?? 0}</strong>
            </div>
            <div>
              <span className="mono-label">사용 중</span>
              <strong>{cleanupPreview?.referencedUploads ?? 0}</strong>
            </div>
            <div>
              <span className="mono-label">최근 보호</span>
              <strong>{cleanupPreview?.recentProtected ?? 0}</strong>
            </div>
            <div>
              <span className="mono-label">삭제 후보</span>
              <strong className="is-danger">{cleanupPreview?.candidates.length ?? 0}</strong>
            </div>
          </div>

          <label className="field image-cleanup__grace">
            <span className="field__label">유예 시간</span>
            <select
              className="input"
              value={cleanupGrace}
              onChange={(event) => changeCleanupGrace(Number(event.target.value))}
              disabled={cleanupLoading || cleaning}
            >
              <option value={24}>24시간</option>
              <option value={72}>3일</option>
              <option value={168}>7일</option>
            </select>
            <span className="field__hint">
              업로드한 지 이 시간이 지나지 않은 이미지는 안전하게 보호해요.
            </span>
          </label>

          {cleanupLoading ? (
            <div className="inline-loader" role="status">
              <span className="inline-loader__dot" />
              이미지 목록을 확인하는 중…
            </div>
          ) : cleanupError ? (
            <div className="form-error" role="alert">
              <Icon name="alert" size={17} />
              <span>{cleanupError}</span>
            </div>
          ) : cleanupPreview ? (
            cleanupPreview.candidates.length === 0 ? (
              <div className="image-cleanup__empty">
                <Icon name="check-circle" size={24} />
                <strong>삭제할 이미지가 없어요</strong>
                <p>
                  사용하지 않는 이미지가 없거나, 최근 업로드라 유예 시간으로 보호되고 있어요.
                </p>
              </div>
            ) : (
              <>
                <ul className="image-cleanup__list">
                  {cleanupPreview.candidates.map((image) => (
                    <li key={image.name}>
                      <span className="image-cleanup__name mono">{image.name}</span>
                      <span>{fileSize(image.size)}</span>
                      <span>{image.ageHours}시간 경과</span>
                    </li>
                  ))}
                </ul>
                <label className="image-cleanup__confirm">
                  <input
                    type="checkbox"
                    checked={cleanupConfirm}
                    onChange={(event) => setCleanupConfirm(event.target.checked)}
                    disabled={cleaning}
                  />
                  후보 목록을 확인했고, 이 이미지들을 삭제합니다.
                </label>
              </>
            )
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
