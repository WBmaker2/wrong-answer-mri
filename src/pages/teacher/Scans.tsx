import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { ErrorType, SessionSummary } from '../../../shared/contracts';
import { ERROR_ORDER, ERROR_TYPES, statusLabel } from '../../../shared/concepts';
import { apiBlob, downloadBlob } from '../../lib/api';
import {
  caseLabel,
  cn,
  formatDate,
  relativeDay,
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
import { buttonClass } from '../../components/ui/Button';
import { EmptyState, PageHeader, useTeacherData } from '../../components/ui/Shell';
import { useToast } from '../../components/ui/Toast';

const FLAG_LABELS: Record<string, string> = {
  student_distress: '돌봄',
  needs_teacher_help: '도움',
  low_confidence: '확인',
  personal_info_masked: '마스킹',
};

const STATUS_FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'scanning', label: '스캔 중' },
  { key: 'retest', label: '회복 확인 전' },
  { key: 'recovered', label: '회복' },
  { key: 'paused', label: '잠시 멈춤' },
] as const;

function flagLabel(flag: string): string {
  return FLAG_LABELS[flag] ?? flag;
}

export default function TeacherScans() {
  useDocumentTitle('스캔 목록');
  const { data, classFilter } = useTeacherData();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');

  const statusFilter = searchParams.get('status') ?? 'all';
  const rawError = searchParams.get('error');
  const errorFilter: 'all' | ErrorType =
    rawError && rawError in ERROR_TYPES ? (rawError as ErrorType) : 'all';
  const flaggedOnly = searchParams.get('flagged') === '1';

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: data.sessions.length };
    for (const session of data.sessions) {
      result[session.status] = (result[session.status] ?? 0) + 1;
    }
    return result;
  }, [data.sessions]);

  const flaggedCount = data.sessions.filter((session) => session.flags.length > 0).length;

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return data.sessions.filter((session) => {
      if (statusFilter !== 'all' && session.status !== statusFilter) return false;
      if (errorFilter !== 'all' && session.errorType !== errorFilter) return false;
      if (flaggedOnly && session.flags.length === 0) return false;
      if (!keyword) return true;
      return (
        session.studentLabel.toLowerCase().includes(keyword) ||
        session.problemText.toLowerCase().includes(keyword) ||
        session.unit.toLowerCase().includes(keyword) ||
        String(session.caseNumber).includes(keyword)
      );
    });
  }, [data.sessions, statusFilter, errorFilter, flaggedOnly, search]);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  function resetFilters() {
    const next = new URLSearchParams(searchParams);
    next.delete('status');
    next.delete('error');
    next.delete('flagged');
    setSearchParams(next, { replace: true });
    setSearch('');
  }

  async function handleCsv() {
    try {
      const query = classFilter ? `?classroom=${encodeURIComponent(classFilter)}` : '';
      const blob = await apiBlob(`/teacher/export.csv${query}`);
      downloadBlob(blob, `wrong-answer-mri-${new Date().toISOString().slice(0, 10)}.csv`);
      showToast('스캔 기록 CSV를 내려받았어요.', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : 'CSV를 내려받지 못했어요.', 'error');
    }
  }

  function openSession(session: SessionSummary) {
    navigate(`/teacher/scans/${session.id}`);
  }

  return (
    <div className="container page teacher-scans">
      <PageHeader
        eyebrow="학생 스캔"
        title="스캔을 확인하고, 라벨을 확인해요."
        description="AI 진단과 근거를 보고 교사가 최종 원인 라벨을 정할 수 있어요. 확인이 필요한 스캔은 따로 모아 볼 수 있어요."
        actions={
          <>
            <button type="button" className={buttonClass({ variant: 'secondary', size: 'sm' })} onClick={handleCsv}>
              <Icon name="download" size={15} />
              CSV
            </button>
            <Link to="/teacher" className={buttonClass({ variant: 'ghost', size: 'sm' })}>
              대시보드
            </Link>
          </>
        }
      />

      {flaggedCount > 0 ? (
        <div className="scans-alert">
          <span className="scans-alert__icon">
            <Icon name="flag" size={18} />
          </span>
          <div>
            <strong>확인이 필요한 스캔이 {flaggedCount}건 있어요.</strong>
            <p>돌봄이 필요하거나, 신뢰도가 낮거나, 두 번 연습한 스캔이에요.</p>
          </div>
          <button
            type="button"
            className={buttonClass({
              variant: flaggedOnly ? 'primary' : 'secondary',
              size: 'sm',
            })}
            onClick={() => setParam('flagged', flaggedOnly ? null : '1')}
          >
            {flaggedOnly ? '전체 보기' : '확인 필요만 보기'}
          </button>
        </div>
      ) : null}

      <div className="scans-toolbar">
        <div className="scans-toolbar__search">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="학생, 문제, 단원, CASE 검색"
            aria-label="스캔 검색"
          />
        </div>
        <div className="scans-toolbar__status" role="group" aria-label="상태 필터">
          {STATUS_FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={cn('filter-chip', statusFilter === item.key && 'is-active')}
              aria-pressed={statusFilter === item.key}
              onClick={() => setParam('status', item.key)}
            >
              {item.label} <span>{counts[item.key] ?? 0}</span>
            </button>
          ))}
        </div>
        <label className="scans-toolbar__select">
          <span className="sr-only">오류 유형 필터</span>
          <select
            value={errorFilter}
            onChange={(event) => setParam('error', event.target.value)}
            aria-label="오류 유형 필터"
          >
            <option value="all">모든 오류 유형</option>
            {ERROR_ORDER.map((type) => (
              <option key={type} value={type}>
                {ERROR_TYPES[type].label}
              </option>
            ))}
          </select>
          <Icon name="chevron-down" size={15} />
        </label>
      </div>

      <div className="scans-summary">
        <span>
          <strong>{filtered.length}</strong>개의 스캔
        </span>
        <span className="scans-summary__hint">
          <Icon name="info" size={14} />
          {statusFilter !== 'all' ? `${statusLabel(statusFilter)} · ` : ''}
          {errorFilter !== 'all' ? `${ERROR_TYPES[errorFilter].label} · ` : ''}
          {flaggedOnly ? '확인 필요만 · ' : ''}
          최근 순
        </span>
        {statusFilter !== 'all' || errorFilter !== 'all' || flaggedOnly || search ? (
          <button type="button" className="text-btn" onClick={resetFilters}>
            필터 초기화
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="scan"
          title="조건에 맞는 스캔이 없어요"
          description="필터를 바꾸거나, 학생이 스캔을 시작할 때까지 기다려 주세요."
          action={
            <button type="button" className={buttonClass({ variant: 'secondary', size: 'md' })} onClick={resetFilters}>
              전체 스캔 보기
            </button>
          }
        />
      ) : (
        <>
        <p className="table-scroll-hint">표를 옆으로 넘겨서 볼 수 있어요.</p>
        <div className="table-wrap scans-table-wrap">
          <table className="data-table scans-table">
            <caption className="sr-only">학급 학생 스캔 목록</caption>
            <thead>
              <tr>
                <th scope="col">학생</th>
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
              {filtered.map((session) => (
                <tr
                  key={session.id}
                  tabIndex={0}
                  className="is-clickable"
                  onClick={() => openSession(session)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      openSession(session);
                    }
                  }}
                >
                  <td>
                    <span className="table-student">
                      <span className="table-avatar">{session.studentLabel.slice(0, 1)}</span>
                      <span>{session.studentLabel}</span>
                    </span>
                  </td>
                  <td>
                    <span className="mono table-case">{caseLabel(session.caseNumber)}</span>
                  </td>
                  <td>
                    <span className="table-problem">
                      {session.problemText.slice(0, 34)}
                      {session.problemText.length > 34 ? '…' : ''}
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
                    <div className="table-flags">
                      {session.flags.length > 0 ? (
                        session.flags.map((flag) => (
                          <span key={flag} className={cn('flag-chip', `flag-chip--${flag}`)}>
                            {flagLabel(flag)}
                          </span>
                        ))
                      ) : session.teacherReviewed ? (
                        <TeacherReviewedChip />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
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
        </>
      )}

      <p className="teacher-scans__foot">
        마지막 활동 {data.sessions[0] ? relativeDay(data.sessions[0].updatedAt) : '아직 없음'} · 확인
        필요 {flaggedCount}건 · 전체 {data.sessions.length}건
      </p>
    </div>
  );
}
