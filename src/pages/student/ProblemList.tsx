import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Problem, Subject } from '../../../shared/contracts';
import { conceptLabel, subjectLabel } from '../../../shared/concepts';
import { cn, difficultyLabel, gradeLabel, useDocumentTitle } from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { ErrorTypeChip, StatusChip } from '../../components/Chips';
import { buttonClass } from '../../components/ui/Button';
import { EmptyState, PageHeader, useStudentData } from '../../components/ui/Shell';

function DifficultyDots({ value }: { value: number }) {
  return (
    <span className="difficulty-dots" aria-label={`난이도 ${difficultyLabel(value)}`}>
      {[1, 2, 3].map((dot) => (
        <i key={dot} className={dot <= value ? 'is-on' : undefined} />
      ))}
    </span>
  );
}

function ProblemCard({ problem }: { problem: Problem }) {
  const { data } = useStudentData();
  const existing = data.sessions.find((session) => session.problemId === problem.id);
  const href =
    existing?.status === 'scanning'
      ? `/student/scan/${existing.id}`
      : existing?.status === 'retest'
        ? `/student/retest/${existing.id}`
        : `/student/intake/${problem.id}`;
  const cta =
    existing?.status === 'scanning'
      ? '스캔 이어서'
      : existing?.status === 'retest'
        ? '회복 확인'
        : existing?.status === 'recovered'
          ? '다시 스캔'
          : '이 문제 스캔';

  return (
    <article className="problem-card">
      <div className="problem-card__top">
        <div className="problem-card__tags">
          <span className="problem-card__grade">
            {gradeLabel(problem.grade)} · {subjectLabel(problem.subject)}
          </span>
          <span className="problem-card__unit">{problem.unit}</span>
          {problem.media ? <span className="problem-card__media">자료</span> : null}
        </div>
        <DifficultyDots value={problem.difficulty} />
      </div>
      <h2 className="problem-card__text">{problem.text}</h2>
      <div className="problem-card__concepts">
        {problem.conceptTags.slice(0, 3).map((tag) => (
          <span key={tag} className="concept-chip">
            {conceptLabel(tag)}
          </span>
        ))}
      </div>
      <div className="problem-card__foot">
        <div className="problem-card__state">
          {existing ? (
            <>
              <StatusChip status={existing.status} withDot={false} />
              {existing.errorType ? <ErrorTypeChip type={existing.errorType} size="sm" /> : null}
            </>
          ) : (
            <span className="problem-card__new">
              <Icon name="spark" size={14} />
              아직 스캔 전
            </span>
          )}
        </div>
        <Link to={href} className={buttonClass({ variant: 'primary', size: 'sm' })}>
          {cta}
          <Icon name="arrow-right" size={15} />
        </Link>
      </div>
    </article>
  );
}

export default function ProblemList() {
  useDocumentTitle('문제 선택');
  const { data } = useStudentData();
  const [subject, setSubject] = useState<'all' | Subject>('all');
  const [grade, setGrade] = useState<'all' | 3 | 4 | 5 | 6>('all');
  const [unit, setUnit] = useState('all');
  const [query, setQuery] = useState('');

  const units = useMemo(
    () => Array.from(new Set(data.problems.map((problem) => problem.unit))),
    [data.problems],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return data.problems.filter((problem) => {
      if (subject !== 'all' && problem.subject !== subject) return false;
      if (grade !== 'all' && problem.grade !== grade) return false;
      if (unit !== 'all' && problem.unit !== unit) return false;
      if (!keyword) return true;
      return (
        problem.text.toLowerCase().includes(keyword) ||
        problem.unit.toLowerCase().includes(keyword) ||
        problem.conceptTags.some((tag) => conceptLabel(tag).toLowerCase().includes(keyword))
      );
    });
  }, [data.problems, subject, grade, unit, query]);

  const gradeCounts = useMemo(() => {
    const counts: Record<number, number> = { 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const problem of data.problems) {
      if (subject !== 'all' && problem.subject !== subject) continue;
      counts[problem.grade] += 1;
    }
    return counts;
  }, [data.problems, subject]);

  const subjectCounts = useMemo(() => {
    const counts: Record<Subject, number> = { math: 0, science: 0, korean: 0, social: 0 };
    for (const problem of data.problems) counts[problem.subject] += 1;
    return counts;
  }, [data.problems]);

  return (
    <div className="container page">
      <PageHeader
        eyebrow="문제 은행"
        title="오늘 스캔할 문제를 골라요."
        description="선생님이 배정한 문제예요. 정답보다 내 풀이를 들려주는 것이 먼저예요."
        actions={
          <Link to="/student" className={buttonClass({ variant: 'ghost', size: 'md' })}>
            <Icon name="home" size={16} />
            홈으로
          </Link>
        }
      />

      <div className="problem-toolbar">
        <div className="problem-toolbar__search">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="문제, 단원, 개념으로 찾아보기"
            aria-label="문제 검색"
          />
          {query ? (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setQuery('')}
              aria-label="검색어 지우기"
            >
              <Icon name="x" size={16} />
            </button>
          ) : null}
        </div>
        <div className="problem-toolbar__filters" role="group" aria-label="과목 필터">
          <button
            type="button"
            className={cn('filter-chip', subject === 'all' && 'is-active')}
            onClick={() => setSubject('all')}
            aria-pressed={subject === 'all'}
          >
            전체 <span>{data.problems.length}</span>
          </button>
          {(['math', 'science', 'korean', 'social'] as Subject[]).map((value) => (
            <button
              key={value}
              type="button"
              className={cn('filter-chip', subject === value && 'is-active')}
              onClick={() => setSubject(value)}
              aria-pressed={subject === value}
            >
              {subjectLabel(value)} <span>{subjectCounts[value]}</span>
            </button>
          ))}
        </div>
        <div className="problem-toolbar__filters" role="group" aria-label="학년 필터">
          <button
            type="button"
            className={cn('filter-chip', grade === 'all' && 'is-active')}
            onClick={() => setGrade('all')}
            aria-pressed={grade === 'all'}
          >
            전체 <span>{filtered.length}</span>
          </button>
          {[3, 4, 5, 6].map((value) => (
            <button
              key={value}
              type="button"
              className={cn('filter-chip', grade === value && 'is-active')}
              onClick={() => setGrade(value as 3 | 4 | 5 | 6)}
              aria-pressed={grade === value}
            >
              {value}학년 <span>{gradeCounts[value] ?? 0}</span>
            </button>
          ))}
        </div>
        <label className="problem-toolbar__select">
          <span className="sr-only">단원 선택</span>
          <select value={unit} onChange={(event) => setUnit(event.target.value)}>
            <option value="all">전체 단원</option>
            {units.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <Icon name="chevron-down" size={15} />
        </label>
      </div>

      <div className="problem-results">
        <p>
          <strong>{filtered.length}</strong>개의 문제
          {subject !== 'all' || grade !== 'all' || unit !== 'all' || query ? (
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setSubject('all');
                setGrade('all');
                setUnit('all');
                setQuery('');
              }}
            >
              필터 초기화
            </button>
          ) : null}
        </p>
        <span className="problem-results__hint">
          <Icon name="info" size={14} />
          문제를 누르면 답과 풀이를 입력할 수 있어요.
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="search"
          title="조건에 맞는 문제가 없어요"
          description="검색어나 필터를 바꿔서 다시 찾아볼까요?"
          action={
            <button
              type="button"
              className={buttonClass({ variant: 'secondary', size: 'md' })}
              onClick={() => {
                setSubject('all');
                setGrade('all');
                setUnit('all');
                setQuery('');
              }}
            >
              전체 문제 보기
            </button>
          }
        />
      ) : (
        <div className="problem-grid">
          {filtered.map((problem) => (
            <ProblemCard key={problem.id} problem={problem} />
          ))}
        </div>
      )}

      <aside className="problem-tip">
        <span className="problem-tip__icon">
          <Icon name="lightbulb" size={20} />
        </span>
        <div>
          <h2>스캔 전에 한 가지만 기억해요</h2>
          <p>
            “이렇게 풀었어요”에는 계산 과정만 쓰지 말고, 왜 그렇게 생각했는지도 함께 적어
            보세요. 오미가 원인을 찾는 데 가장 중요한 단서가 돼요.
          </p>
        </div>
      </aside>
    </div>
  );
}
