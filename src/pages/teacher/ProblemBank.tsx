import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ProblemWithKey, Subject } from '../../../shared/contracts';
import { conceptLabel, subjectLabel } from '../../../shared/concepts';
import { api, apiBlob, downloadBlob } from '../../lib/api';
import {
  cn,
  difficultyLabel,
  formatDate,
  gradeLabel,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Dialog } from '../../components/ui/Dialog';
import { Button, buttonClass } from '../../components/ui/Button';
import { EmptyState, PageHeader, useTeacherData } from '../../components/ui/Shell';
import { useToast } from '../../components/ui/Toast';

function problemStatusLabel(status: string): { label: string; tone: string } {
  if (status === 'published') return { label: '공개', tone: 'success' };
  if (status === 'archived') return { label: '보관', tone: 'muted' };
  return { label: '초안', tone: 'sun' };
}

export default function ProblemBank() {
  useDocumentTitle('문제 은행');
  const { data: teacherData } = useTeacherData();
  const { data, loading, error, reload } = useApiQuery<{ problems: ProblemWithKey[] }>(
    '/teacher/problems',
  );
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState<'all' | Subject>('all');
  const [grade, setGrade] = useState<'all' | 3 | 4 | 5 | 6>('all');
  const [status, setStatus] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [assignProblem, setAssignProblem] = useState<ProblemWithKey | null>(null);
  const [assignCodes, setAssignCodes] = useState<string[]>([]);
  const [assignSaving, setAssignSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const problems = data?.problems ?? [];

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return problems.filter((problem) => {
      if (subject !== 'all' && problem.subject !== subject) return false;
      if (grade !== 'all' && problem.grade !== grade) return false;
      if (status !== 'all' && problem.status !== status) return false;
      if (!keyword) return true;
      return (
        problem.text.toLowerCase().includes(keyword) ||
        problem.unit.toLowerCase().includes(keyword) ||
        problem.conceptTags.some((tag) => conceptLabel(tag).toLowerCase().includes(keyword))
      );
    });
  }, [problems, search, subject, grade, status]);

  const counts = useMemo(
    () => ({
      total: problems.length,
      published: problems.filter((problem) => problem.status === 'published').length,
      draft: problems.filter((problem) => problem.status === 'draft').length,
      assigned: problems.filter((problem) => problem.assignedClassrooms.length > 0).length,
    }),
    [problems],
  );

  const classroomName = (code: string) =>
    teacherData.classrooms.find((classroom) => classroom.code === code)?.name ?? code;

  async function handlePublish(problem: ProblemWithKey) {
    setBusyId(problem.id);
    try {
      const nextStatus = problem.status === 'published' ? 'draft' : 'published';
      await api(`/teacher/problems/${problem.id}/publish`, {
        method: 'POST',
        body: { status: nextStatus },
      });
      showToast(
        nextStatus === 'published' ? '문제를 공개했어요.' : '문제를 초안으로 돌렸어요.',
        'success',
      );
      reload();
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '상태를 바꾸지 못했어요.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(problem: ProblemWithKey) {
    setBusyId(problem.id);
    try {
      await api(`/teacher/problems/${problem.id}/duplicate`, { method: 'POST' });
      showToast('문제를 복제했어요. 초안으로 저장됐어요.', 'success');
      reload();
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '문제를 복제하지 못했어요.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function openAssign(problem: ProblemWithKey) {
    setAssignProblem(problem);
    setAssignCodes(problem.assignedClassrooms);
  }

  async function handleAssignSave() {
    if (!assignProblem) return;
    setAssignSaving(true);
    try {
      await api(`/teacher/problems/${assignProblem.id}/assign`, {
        method: 'POST',
        body: { classroomCodes: assignCodes },
      });
      showToast('학급 배정을 저장했어요.', 'success');
      setAssignProblem(null);
      reload();
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '배정을 저장하지 못했어요.', 'error');
    } finally {
      setAssignSaving(false);
    }
  }

  async function handleExportJson() {
    setExporting(true);
    try {
      const blob = await apiBlob('/teacher/problems/export');
      downloadBlob(blob, `wrong-answer-mri-problems-${new Date().toISOString().slice(0, 10)}.json`);
      showToast('문제 은행 JSON을 내려받았어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : 'JSON을 내보내지 못했어요.', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function handleImportFile(file: File | undefined) {
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const problems = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { problems?: unknown }).problems)
          ? (parsed as { problems: unknown[] }).problems
          : null;
      if (!problems || problems.length === 0) {
        throw new Error('가져올 문제 목록을 찾지 못했어요.');
      }
      const response = await api<{ imported: number }>('/teacher/problems/import', {
        method: 'POST',
        body: { problems },
      });
      showToast(`${response.imported}개 문제를 초안으로 가져왔어요.`, 'success');
      reload();
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : '문제를 가져오지 못했어요.', 'error');
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  }

  return (
    <div className="container page problem-bank">
      <PageHeader
        eyebrow="문제 은행"
        title="문제와 답안 키를 관리해요."
        description={`기본 문제 ${data?.problems.length ?? 0}개가 준비되어 있어요. 복제해서 우리 반 문제로 다듬거나, 새 문제를 만들 수 있어요.`}
        actions={
          <>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => void handleImportFile(event.target.files?.[0])}
              aria-label="문제 JSON 파일 선택"
            />
            <Button
              variant="quiet"
              size="sm"
              icon="download"
              loading={exporting}
              disabled={exporting || importing}
              onClick={() => void handleExportJson()}
            >
              JSON 내보내기
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="upload"
              loading={importing}
              disabled={exporting || importing}
              onClick={() => importInputRef.current?.click()}
            >
              JSON 가져오기
            </Button>
            <Link
              to="/teacher/problems/new"
              className={buttonClass({ variant: 'primary', size: 'md' })}
            >
              <Icon name="plus" size={16} />
              새 문제 만들기
            </Link>
          </>
        }
      />

      <div className="bank-summary">
        <span>
          전체 <strong>{counts.total}</strong>
        </span>
        <span>
          공개 <strong>{counts.published}</strong>
        </span>
        <span>
          초안 <strong>{counts.draft}</strong>
        </span>
        <span>
          학급 배정됨 <strong>{counts.assigned}</strong>
        </span>
        <span className="bank-summary__note">
          <Icon name="lock" size={14} />
          답안 키는 학생에게 직접 공개되지 않아요.
        </span>
      </div>

      <div className="bank-toolbar">
        <div className="bank-toolbar__search">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="문제, 단원, 개념 검색"
            aria-label="문제 검색"
          />
        </div>
        <div className="bank-toolbar__filters" role="group" aria-label="과목 필터">
          <button
            type="button"
            className={cn('filter-chip', subject === 'all' && 'is-active')}
            aria-pressed={subject === 'all'}
            onClick={() => setSubject('all')}
          >
            전체
          </button>
          {(['math', 'science', 'korean', 'social'] as Subject[]).map((value) => (
            <button
              key={value}
              type="button"
              className={cn('filter-chip', subject === value && 'is-active')}
              aria-pressed={subject === value}
              onClick={() => setSubject(value)}
            >
              {subjectLabel(value)}
            </button>
          ))}
        </div>
        <div className="bank-toolbar__filters" role="group" aria-label="학년 필터">
          <button
            type="button"
            className={cn('filter-chip', grade === 'all' && 'is-active')}
            aria-pressed={grade === 'all'}
            onClick={() => setGrade('all')}
          >
            전체
          </button>
          {[3, 4, 5, 6].map((value) => (
            <button
              key={value}
              type="button"
              className={cn('filter-chip', grade === value && 'is-active')}
              aria-pressed={grade === value}
              onClick={() => setGrade(value as 3 | 4 | 5 | 6)}
            >
              {value}학년
            </button>
          ))}
        </div>
        <label className="bank-toolbar__select">
          <span className="sr-only">공개 상태</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
          >
            <option value="all">모든 상태</option>
            <option value="published">공개</option>
            <option value="draft">초안</option>
            <option value="archived">보관</option>
          </select>
          <Icon name="chevron-down" size={15} />
        </label>
      </div>

      {loading && problems.length === 0 ? (
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          문제 은행을 불러오는 중…
        </div>
      ) : error ? (
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h2>문제 은행을 불러오지 못했어요</h2>
          <p>{error}</p>
          <Button variant="secondary" onClick={reload}>
            다시 시도
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="file"
          title="조건에 맞는 문제가 없어요"
          description="검색어나 필터를 바꾸거나, 새 문제를 만들어 보세요."
          action={
            <Link to="/teacher/problems/new" className={buttonClass({ variant: 'primary', size: 'md' })}>
              새 문제 만들기
            </Link>
          }
        />
      ) : (
        <div className="admin-problem-list">
          {filtered.map((problem, index) => {
            const statusInfo = problemStatusLabel(problem.status);
            const busy = busyId === problem.id;
            return (
              <article key={problem.id} className="admin-problem">
                <div className="admin-problem__index mono">{String(index + 1).padStart(2, '0')}</div>
                <div className="admin-problem__main">
                  <div className="admin-problem__top">
                    <span className="admin-problem__grade">
                      {gradeLabel(problem.grade)} · {subjectLabel(problem.subject)}
                    </span>
                    <span className="admin-problem__unit">{problem.unit}</span>
                    <span className={`problem-status problem-status--${statusInfo.tone}`}>
                      {statusInfo.label}
                    </span>
                    <span className="admin-problem__difficulty">
                      {difficultyLabel(problem.difficulty)}
                    </span>
                  </div>
                  <h2>{problem.text}</h2>
                  <div className="admin-problem__meta">
                    <span className="admin-problem__kind">
                      {problem.kind === 'choice' ? '객관식' : problem.kind === 'essay' ? '서술형' : '단답형'}
                    </span>
                    {problem.conceptTags.map((tag) => (
                      <span key={tag} className="concept-chip">
                        {conceptLabel(tag)}
                      </span>
                    ))}
                  </div>
                  <div className="admin-problem__assign">
                    <Icon name="class" size={14} />
                    {problem.assignedClassrooms.length > 0
                      ? problem.assignedClassrooms.map(classroomName).join(' · ')
                      : '아직 학급에 배정되지 않았어요'}
                    <span className="admin-problem__updated">{formatDate(problem.updatedAt)} 수정</span>
                  </div>
                </div>
                <div className="admin-problem__actions">
                  <Link
                    to={`/teacher/problems/${problem.id}`}
                    className={buttonClass({ variant: 'secondary', size: 'sm' })}
                  >
                    <Icon name="edit" size={14} />
                    편집
                  </Link>
                  <button
                    type="button"
                    className={buttonClass({ variant: 'quiet', size: 'sm' })}
                    onClick={() => openAssign(problem)}
                  >
                    <Icon name="class" size={14} />
                    배정
                  </button>
                  <button
                    type="button"
                    className={buttonClass({ variant: 'quiet', size: 'sm' })}
                    onClick={() => handleDuplicate(problem)}
                    disabled={busy}
                  >
                    <Icon name="copy" size={14} />
                    복제
                  </button>
                  <button
                    type="button"
                    className={buttonClass({
                      variant: problem.status === 'published' ? 'ghost' : 'primary',
                      size: 'sm',
                      pulse: problem.status !== 'published',
                    })}
                    onClick={() => handlePublish(problem)}
                    disabled={busy}
                  >
                    <Icon name={problem.status === 'published' ? 'eye' : 'check-circle'} size={14} />
                    {problem.status === 'published' ? '초안으로' : '문제 공개'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(assignProblem)}
        onClose={() => setAssignProblem(null)}
        title="문제를 학급에 배정해요"
        description="배정된 학급의 학생만 이 문제를 스캔할 수 있어요."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignProblem(null)}>
              취소
            </Button>
            <Button onClick={handleAssignSave} loading={assignSaving} icon="check">
              배정 저장
            </Button>
          </>
        }
      >
        {assignProblem ? (
          <div className="assign-dialog">
            <p className="assign-dialog__problem">{assignProblem.text}</p>
            <div className="assign-dialog__classes">
              {teacherData.classrooms.map((classroom) => {
                const checked = assignCodes.includes(classroom.code);
                return (
                  <label key={classroom.code} className={cn('assign-class', checked && 'is-checked')}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssignCodes((current) =>
                          current.includes(classroom.code)
                            ? current.filter((code) => code !== classroom.code)
                            : [...current, classroom.code],
                        )
                      }
                    />
                    <span className="assign-class__body">
                      <strong>{classroom.name}</strong>
                      <span className="mono">{classroom.code}</span>
                    </span>
                    <span className="assign-class__check" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="assign-dialog__note">
              <Icon name="info" size={14} />
              배정을 해제해도 이미 시작된 스캔은 그대로 남아요.
            </p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
