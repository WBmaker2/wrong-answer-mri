import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Badge, SessionSummary } from '../../../shared/contracts';
import { conceptLabel } from '../../../shared/concepts';
import {
  caseLabel,
  cn,
  formatDate,
  formatMinutes,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { ErrorTypeChip, StatusChip, TeacherReviewedChip } from '../../components/Chips';
import { buttonClass } from '../../components/ui/Button';
import { EmptyState, PageHeader, useStudentData } from '../../components/ui/Shell';
import { RecoveryStamp } from '../../components/report/MRIReport';

const ALL_BADGES: Array<{
  id: string;
  name: string;
  description: string;
  icon: string;
  condition: string;
}> = [
  {
    id: 'first-scan',
    name: '첫 스캔',
    description: '첫 번째 MRI 리포트를 완성했어요.',
    icon: 'scan',
    condition: '리포트를 처음 완성하면',
  },
  {
    id: 'recovery',
    name: '회복',
    description: '유사문제를 스스로 풀어 회복을 확인했어요.',
    icon: 'stamp',
    condition: '유사문제를 맞히면',
  },
  {
    id: 'concept-detective',
    name: '개념 탐정',
    description: '개념의 연결이 끊긴 곳을 찾고 회복했어요.',
    icon: 'layers',
    condition: '개념 오류를 회복하면',
  },
  {
    id: 'procedure-detective',
    name: '절차 탐정',
    description: '풀이 순서가 어긋난 곳을 찾고 회복했어요.',
    icon: 'route',
    condition: '절차 오류를 회복하면',
  },
  {
    id: 'calculation-detective',
    name: '계산 탐정',
    description: '계산이 미끄러진 곳을 찾고 회복했어요.',
    icon: 'calculator',
    condition: '계산 오류를 회복하면',
  },
  {
    id: 'reading-detective',
    name: '독해 탐정',
    description: '문제를 읽는 방향을 찾고 회복했어요.',
    icon: 'book',
    condition: '독해 오류를 회복하면',
  },
  {
    id: 'prerequisite-detective',
    name: '아래층 탐정',
    description: '먼저 필요한 아래층 개념을 찾고 회복했어요.',
    icon: 'stairs',
    condition: '선수 개념 오류를 회복하면',
  },
  {
    id: 'careless-detective',
    name: '꼼꼼 탐정',
    description: '한 번의 미끄러짐을 찾고 회복했어요.',
    icon: 'alert',
    condition: '부주의 오류를 회복하면',
  },
  {
    id: 'transfer-detective',
    name: '전이 탐정',
    description: '새 상황에 개념을 적용해 회복했어요.',
    icon: 'shuffle',
    condition: '전이 오류를 회복하면',
  },
  {
    id: 'streak',
    name: '연속 회복',
    description: '서로 다른 세 가지 오류를 회복했어요.',
    icon: 'spark',
    condition: '서로 다른 오류 3개를 회복하면',
  },
];

type Filter = 'all' | 'recovered' | 'active';

function sessionHref(session: SessionSummary): string {
  if (session.status === 'retest') return `/student/retest/${session.id}`;
  if (session.status === 'scanning') return `/student/scan/${session.id}`;
  return `/student/report/${session.id}`;
}

export default function History() {
  useDocumentTitle('내 기록');
  const { data } = useStudentData();
  const [filter, setFilter] = useState<Filter>('all');

  const counts = useMemo(
    () => ({
      all: data.sessions.length,
      recovered: data.sessions.filter((session) => session.status === 'recovered').length,
      active: data.sessions.filter((session) =>
        ['scanning', 'retest', 'paused'].includes(session.status),
      ).length,
    }),
    [data.sessions],
  );

  const filtered = useMemo(() => {
    if (filter === 'recovered') {
      return data.sessions.filter((session) => session.status === 'recovered');
    }
    if (filter === 'active') {
      return data.sessions.filter((session) =>
        ['scanning', 'retest', 'paused'].includes(session.status),
      );
    }
    return data.sessions;
  }, [data.sessions, filter]);

  const earned = new Map<string, Badge>(data.badges.map((badge) => [badge.id, badge]));

  return (
    <div className="container page history-page">
      <PageHeader
        eyebrow="내 기록"
        title="점수가 아니라, 회복의 기록이에요."
        description="내가 어떤 오류를 찾고, 어떻게 이어 갔는지 모아 두었어요. 학급 순위는 만들지 않아요."
        actions={
          <Link to="/student/problems" className={buttonClass({ variant: 'primary', size: 'md', pulse: true })}>
            새 스캔 시작
            <Icon name="arrow-right" size={16} />
          </Link>
        }
      />

      <section className="history-stats" aria-label="내 기록 요약">
        <div className="history-stat">
          <span className="history-stat__icon">
            <Icon name="scan" size={19} />
          </span>
          <div>
            <span className="history-stat__label">스캔 시작</span>
            <strong>{data.stats.started}</strong>
          </div>
        </div>
        <div className="history-stat">
          <span className="history-stat__icon">
            <Icon name="file" size={19} />
          </span>
          <div>
            <span className="history-stat__label">리포트 완료</span>
            <strong>{data.stats.completed}</strong>
          </div>
        </div>
        <div className="history-stat history-stat--recovery">
          <span className="history-stat__icon">
            <Icon name="stamp" size={19} />
          </span>
          <div>
            <span className="history-stat__label">회복</span>
            <strong>
              {data.stats.recovered}
              {data.stats.recoveryRate > 0 ? (
                <small>{data.stats.recoveryRate}%</small>
              ) : null}
            </strong>
          </div>
        </div>
        <div className="history-stat">
          <span className="history-stat__icon">
            <Icon name="clock" size={19} />
          </span>
          <div>
            <span className="history-stat__label">평균 소요</span>
            <strong>{formatMinutes(data.stats.scanMinutes)}</strong>
          </div>
        </div>
        <div className="history-stats__stamp">
          <RecoveryStamp size="sm" animate={false} />
        </div>
      </section>

      <section className="history-section">
        <div className="history-section__head">
          <div>
            <span className="eyebrow">배지</span>
            <h2>내가 회복한 것들</h2>
          </div>
          <span className="history-section__count">
            {data.badges.length} / {ALL_BADGES.length}
          </span>
        </div>
        <div className="badge-grid">
          {ALL_BADGES.map((badge) => {
            const owned = earned.get(badge.id);
            return (
              <div
                key={badge.id}
                className={cn('badge-card', owned ? 'is-earned' : 'is-locked')}
              >
                <span className="badge-card__icon">
                  <Icon name={badge.icon} size={23} />
                </span>
                <div className="badge-card__body">
                  <div className="badge-card__title-row">
                    <h3>{badge.name}</h3>
                    {owned ? (
                      <span className="badge-card__earned">
                        <Icon name="check" size={12} /> 획득
                      </span>
                    ) : (
                      <span className="badge-card__locked">아직</span>
                    )}
                  </div>
                  <p>{owned ? badge.description : badge.condition}</p>
                  {owned?.earnedAt ? (
                    <span className="badge-card__date">{formatDate(owned.earnedAt)}</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="history-section">
        <div className="history-section__head">
          <div>
            <span className="eyebrow">스캔 기록</span>
            <h2>지난 생각 스캔</h2>
          </div>
          <div className="history-filters" role="group" aria-label="기록 필터">
            {(
              [
                ['all', '전체'],
                ['recovered', '회복'],
                ['active', '진행 중'],
              ] as Array<[Filter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={cn('filter-chip', filter === key && 'is-active')}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label} <span>{counts[key]}</span>
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon="notebook"
            title={filter === 'all' ? '아직 스캔 기록이 없어요' : '이 조건의 기록이 없어요'}
            description={
              filter === 'all'
                ? '첫 문제를 골라 생각 스캔을 시작해 보세요. 5~10분이면 첫 기록이 생겨요.'
                : '다른 필터를 골라 내 기록을 다시 살펴볼까요?'
            }
            action={
              <Link to="/student/problems" className={buttonClass({ variant: 'primary', size: 'md' })}>
                문제 둘러보기
              </Link>
            }
          />
        ) : (
          <ul className="history-list">
            {filtered.map((session) => (
              <li key={session.id}>
                <Link to={sessionHref(session)} className="history-row">
                  <span className="history-row__case mono">{caseLabel(session.caseNumber)}</span>
                  <span className="history-row__main">
                    <span className="history-row__top">
                      <strong>{session.problemText}</strong>
                      <StatusChip status={session.status} />
                    </span>
                    <span className="history-row__meta">
                      <span>{session.unit}</span>
                      <span>{formatDate(session.updatedAt)}</span>
                      {session.conceptTag ? (
                        <span>{conceptLabel(session.conceptTag)}</span>
                      ) : null}
                    </span>
                  </span>
                  <span className="history-row__types">
                    {session.errorType ? (
                      <ErrorTypeChip type={session.errorType} size="sm" />
                    ) : (
                      <span className="history-row__none">진단 전</span>
                    )}
                    {session.teacherReviewed ? <TeacherReviewedChip /> : null}
                  </span>
                  <span className="history-row__arrow" aria-hidden="true">
                    <Icon name="chevron-right" size={18} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="history-note">
        <Icon name="heart" size={14} />
        기록은 나만 볼 수 있어요. 선생님은 우리 학급의 학습을 돕기 위해 확인할 수 있어요.
      </p>
    </div>
  );
}
