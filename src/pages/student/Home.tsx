import { Link } from 'react-router-dom';
import type { SessionSummary } from '../../../shared/contracts';
import { conceptLabel } from '../../../shared/concepts';
import {
  caseLabel,
  difficultyLabel,
  formatDate,
  gradeLabel,
  relativeDay,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Omi } from '../../components/Omi';
import { StatusChip } from '../../components/Chips';
import { EmptyState, useStudentData } from '../../components/ui/Shell';
import { buttonClass } from '../../components/ui/Button';
import { RecoveryStamp } from '../../components/report/MRIReport';

function ActiveScanCard({ session }: { session: SessionSummary }) {
  const isRetest = session.status === 'retest';
  const isPaused = session.status === 'paused';
  const isScanning = session.status === 'scanning';
  const href = isRetest
    ? `/student/retest/${session.id}`
    : isScanning
      ? `/student/scan/${session.id}`
      : `/student/report/${session.id}`;
  const title = isRetest
    ? '회복 확인을 기다리는 스캔이 있어요'
    : isPaused
      ? '잠시 멈춘 스캔이 있어요'
      : '이어서 할 스캔이 있어요';
  const body = isRetest
    ? '처방을 읽고 비슷한 문제를 풀면 회복 스탬프를 받을 수 있어요.'
    : isPaused
      ? '선생님과 함께 다시 볼 수 있도록 표시해 두었어요.'
      : '오미와의 대화가 이어져 있어요. 생각을 조금 더 들려줄까요?';

  return (
    <div className={`active-scan active-scan--${isRetest ? 'retest' : isPaused ? 'paused' : 'scanning'}`}>
      <div className="active-scan__top">
        <span className="mono">{caseLabel(session.caseNumber)}</span>
        <StatusChip status={session.status} />
      </div>
      <div className="active-scan__body">
        <div>
          <h2>{title}</h2>
          <p className="active-scan__problem">{session.problemText}</p>
          <p className="active-scan__unit">
            {gradeLabel(session.grade)} · {session.unit}
          </p>
        </div>
        <Omi expression={isPaused ? 'careful' : isRetest ? 'aha' : 'scanning'} size={92} />
      </div>
      <p className="active-scan__body-text">{body}</p>
      <div className="active-scan__actions">
        {isPaused ? (
          <Link to={href} className={buttonClass({ variant: 'secondary', size: 'md' })}>
            리포트 확인
          </Link>
        ) : (
          <Link
            to={href}
            className={buttonClass({
              variant: 'primary',
              size: 'md',
              pulse: isRetest,
            })}
          >
            {isRetest ? '회복 확인' : isScanning ? '스캔 이어서' : '리포트 보기'}
            <Icon name="arrow-right" size={16} />
          </Link>
        )}
        <span className="active-scan__hint">
          {isRetest ? '유사문제 1개 · 3분' : '오미와 대화 중'}
        </span>
      </div>
    </div>
  );
}

export default function StudentHome() {
  useDocumentTitle('내 연구소');
  const { data } = useStudentData();
  const active =
    data.sessions.find((session) => session.status === 'retest') ??
    data.sessions.find((session) => session.status === 'scanning') ??
    data.sessions.find((session) => session.status === 'paused');

  const recent = data.sessions.slice(0, 3);
  const scannedProblemIds = new Set(
    data.sessions.filter((session) => session.status !== 'paused').map((session) => session.problemId),
  );
  const todayProblems = data.problems
    .filter((problem) => !scannedProblemIds.has(problem.id))
    .slice(0, 3);
  const fallbackProblems = todayProblems.length > 0 ? todayProblems : data.problems.slice(0, 3);

  return (
    <div className="container student-home">
      <section className="student-hero">
        <div className="student-hero__copy">
          <span className="eyebrow">오늘의 연구소</span>
          <h1>
            {data.student.label} 탐구자님,
            <br />
            오늘은 어떤 생각을 스캔해 볼까요?
          </h1>
          <p>
            정답을 맞히는 곳이 아니에요. 내가 어떻게 생각했는지 들려주면, 오미가 끊긴
            부분을 찾아 줘요.
          </p>
          <div className="student-hero__actions">
            {fallbackProblems[0] ? (
              <Link
                to={`/student/intake/${fallbackProblems[0].id}`}
                className={buttonClass({ variant: 'primary', size: 'lg', pulse: true })}
              >
                스캔 시작
                <Icon name="arrow-right" size={18} />
              </Link>
            ) : null}
            <Link to="/student/problems" className={buttonClass({ variant: 'ghost', size: 'lg' })}>
              문제 둘러보기
            </Link>
          </div>
          <ul className="student-hero__facts">
            <li>
              <Icon name="clock" size={15} />
              5~10분
            </li>
            <li>
              <Icon name="quote" size={15} />
              질문 3~4개
            </li>
            <li>
              <Icon name="lock" size={15} />
              정답은 스캔 뒤에
            </li>
          </ul>
        </div>
        <div className="student-hero__art">
          <div className="student-hero__omi">
            <Omi expression="curious" size={156} float />
            <div className="student-hero__bubble">
              <span>오미</span>
              <p>이 문제에서 무엇을 구해야 했는지 먼저 들려줄 수 있나요?</p>
            </div>
          </div>
          <div className="student-hero__case">
            <span className="mono-label">오늘의 스캔</span>
            <strong>새 스캔</strong>
            <span>질문 3~4개</span>
          </div>
        </div>
      </section>

      {active ? <ActiveScanCard session={active} /> : null}

      <section className="student-stats" aria-label="내 기록 요약">
        <div className="student-stat">
          <span className="student-stat__icon">
            <Icon name="scan" size={19} />
          </span>
          <div>
            <span className="student-stat__label">완료한 스캔</span>
            <strong>
              {data.stats.completed}
              <small>회</small>
            </strong>
          </div>
        </div>
        <div className="student-stat student-stat--recovery">
          <span className="student-stat__icon">
            <Icon name="stamp" size={19} />
          </span>
          <div>
            <span className="student-stat__label">회복</span>
            <strong>
              {data.stats.recovered}
              <small>번</small>
            </strong>
          </div>
        </div>
        <div className="student-stat student-stat--badge">
          <span className="student-stat__icon">
            <Icon name="star" size={19} />
          </span>
          <div>
            <span className="student-stat__label">모은 배지</span>
            <strong>
              {data.badges.length}
              <small>개</small>
            </strong>
          </div>
        </div>
        <Link to="/student/history" className="student-stats__link">
          내 기록 보기
          <Icon name="arrow-right" size={16} />
        </Link>
      </section>

      <div className="student-home__grid">
        <section className="student-section">
          <div className="student-section__head">
            <div>
              <span className="eyebrow">오늘의 오답</span>
              <h2>이 문제로 스캔해 볼까요?</h2>
            </div>
            <Link to="/student/problems" className="text-link">
              전체 문제
              <Icon name="arrow-right" size={15} />
            </Link>
          </div>

          {fallbackProblems.length === 0 ? (
            <EmptyState
              icon="file"
              title="아직 배정된 문제가 없어요"
              description="선생님이 문제를 배정하면 여기에 나타나요."
            />
          ) : (
            <div className="today-problems">
              {fallbackProblems.map((problem) => (
                <Link
                  key={problem.id}
                  to={`/student/intake/${problem.id}`}
                  className="today-problem"
                >
                  <div className="today-problem__top">
                    <span className="today-problem__grade">{gradeLabel(problem.grade)}</span>
                    <span className="today-problem__difficulty">
                      {difficultyLabel(problem.difficulty)}
                    </span>
                  </div>
                  <h3>{problem.text}</h3>
                  <div className="today-problem__meta">
                    <span>{problem.unit}</span>
                    <span className="today-problem__cta">
                      스캔하기
                      <Icon name="arrow-right" size={15} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside className="student-home__side">
          <section className="student-section student-section--compact">
            <div className="student-section__head">
              <div>
                <span className="eyebrow">최근 기록</span>
                <h2>지난 스캔</h2>
              </div>
              <Link to="/student/history" className="text-link">
                전체
              </Link>
            </div>
            {recent.length === 0 ? (
              <div className="mini-empty">
                <Icon name="notebook" size={22} />
                <p>첫 스캔을 마치면 여기에 기록이 쌓여요.</p>
              </div>
            ) : (
              <ul className="recent-list">
                {recent.map((session) => (
                  <li key={session.id}>
                    <Link to={session.status === 'retest' ? `/student/retest/${session.id}` : `/student/report/${session.id}`}>
                      <span className="recent-list__case mono">
                        #{String(session.caseNumber).padStart(3, '0')}
                      </span>
                      <span className="recent-list__body">
                        <strong>{session.unit || '문제 스캔'}</strong>
                        <span>
                          {relativeDay(session.updatedAt)} · {session.problemText.slice(0, 24)}
                          {session.problemText.length > 24 ? '…' : ''}
                        </span>
                      </span>
                      <StatusChip status={session.status} withDot={false} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="student-section student-section--compact">
            <div className="student-section__head">
              <div>
                <span className="eyebrow">배지</span>
                <h2>내가 회복한 것들</h2>
              </div>
              <Link to="/student/history" className="text-link">
                전체
              </Link>
            </div>
            {data.badges.length === 0 ? (
              <div className="mini-empty">
                <Icon name="star" size={22} />
                <p>유사문제를 맞히면 회복 배지가 생겨요.</p>
              </div>
            ) : (
              <div className="badge-mini-row">
                {data.badges.slice(0, 4).map((badge) => (
                  <div key={badge.id} className="badge-mini" title={badge.description}>
                    <span className="badge-mini__icon">
                      <Icon name={badge.icon} size={20} />
                    </span>
                    <span>{badge.name}</span>
                  </div>
                ))}
                {data.badges.length > 4 ? (
                  <span className="badge-mini badge-mini--more">+{data.badges.length - 4}</span>
                ) : null}
              </div>
            )}
          </section>
        </aside>
      </div>

      <section className="home-flow-strip">
        <div className="home-flow-strip__head">
          <span className="eyebrow">스캔 안내</span>
          <h2>오미와 함께하는 세 단계</h2>
        </div>
        <ol>
          <li>
            <span className="mono">01</span>
            <Icon name="edit" size={19} />
            <strong>답과 풀이를 넣어요</strong>
            <p>정답보다 ‘어떻게 생각했는지’가 중요해요.</p>
          </li>
          <li>
            <span className="mono">02</span>
            <Icon name="scan" size={19} />
            <strong>질문에 답해요</strong>
            <p>한 번에 하나씩, 내 말을 되받아 확인해요.</p>
          </li>
          <li>
            <span className="mono">03</span>
            <Icon name="stamp" size={19} />
            <strong>회복을 확인해요</strong>
            <p>비슷한 문제를 풀고 회복 스탬프를 받아요.</p>
          </li>
        </ol>
        <RecoveryStamp size="sm" animate={false} className="home-flow-strip__stamp" />
      </section>

      <p className="student-home__footnote">
        <Icon name="info" size={14} />
        {data.sessions[0]
          ? `최근 스캔 ${formatDate(data.sessions[0].updatedAt)} · ${
              conceptLabel(data.sessions[0].conceptTag ?? '') || '생각 스캔'
            } 기록이 있어요.`
          : '첫 스캔을 시작하면 내 기록이 여기에 쌓여요.'}
      </p>
    </div>
  );
}
