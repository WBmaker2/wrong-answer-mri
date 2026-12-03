import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { PublicFooter, PublicHeader } from '../components/ui/Shell';
import { buttonClass } from '../components/ui/Button';
import { Icon } from '../components/Icon';
import { Omi } from '../components/Omi';
import { RecoveryStamp } from '../components/report/MRIReport';
import { useDocumentTitle } from '../lib/utils';

const TRUST = [
  'AI는 정답을 먼저 말하지 않아요',
  '원인은 교사가 확인해요',
  '회복은 유사문제로 확인해요',
];

const LAYERS = [
  { n: '01', label: '표면', icon: 'scan', body: '내가 쓴 답과 정답 여부를 확인해요.' },
  { n: '02', label: '과정', icon: 'route', body: '내가 들려준 풀이의 흐름을 모아요.' },
  { n: '03', label: '원인', icon: 'target', body: '개념·절차·계산·독해 중 어디서 끊겼는지 찾아요.' },
  { n: '04', label: '근거', icon: 'quote', body: '내가 한 말에서 근거를 정확히 인용해요.' },
  { n: '05', label: '처방', icon: 'spark', body: '개념 1개, 예시 1개만 처방해요.' },
  { n: '06', label: '재검사', icon: 'stamp', body: '비슷한 문제로 회복을 확인해요.' },
  { n: '07', label: '기록', icon: 'notebook', body: '회복한 오류를 내 기록에 쌓아요.' },
];

const CLASS_FLOW = [
  { time: '5분', title: '오늘의 오답 공개', body: '“틀린 이유를 찾아보자”로 시작해요.', icon: 'flag' },
  { time: '10분', title: '개인별 오답 스캔', body: '문제·답·풀이를 넣고 3~4개의 질문에 답해요.', icon: 'scan' },
  { time: '10분', title: 'MRI 리포트 읽기', body: '끊긴 부분과 한 조각 처방을 확인해요.', icon: 'file' },
  { time: '10분', title: '유사문제 재검사', body: '같은 개념의 새 문제로 회복을 확인해요.', icon: 'refresh' },
  { time: '5분', title: '회복 결과 나누기', body: '점수 대신 “어디가 이어졌는지”를 이야기해요.', icon: 'users' },
];

const DO = [
  '학생이 쓴 말을 인용해 질문해요',
  '한 번에 질문 하나만 해요',
  '정답 대신 생각의 순서를 물어요',
  '원인 1개, 처방 1개로 끝내요',
  '교사가 최종 라벨을 확인해요',
];

const DONT = [
  '정답을 먼저 알려주지 않아요',
  '“틀렸다”고 단정하지 않아요',
  '점수와 학급 순위를 만들지 않아요',
  '의료·심리 진단처럼 말하지 않아요',
  '학생 풀이를 AI가 대신 완성하지 않아요',
];

const HEATMAP_ROWS = [
  { label: '분수의 크기 비교', counts: [3, 0, 0, 0, 1, 1, 0], total: 5 },
  { label: '분모가 다른 덧셈', counts: [1, 2, 1, 0, 0, 0, 0], total: 4 },
  { label: '소수의 크기 비교', counts: [2, 0, 0, 1, 0, 0, 1], total: 4 },
  { label: '문장제 · 남은 거리', counts: [0, 0, 1, 2, 0, 1, 0], total: 4 },
];

export default function Landing() {
  useDocumentTitle('틀린 답이 아니라, 틀린 생각을 찾습니다');

  return (
    <div className="landing">
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <PublicHeader landing />
      <main id="main" tabIndex={-1}>
        <section className="hero">
          <div className="hero__grid" aria-hidden="true" />
          <div className="hero__cross hero__cross--tl" aria-hidden="true" />
          <div className="hero__cross hero__cross--br" aria-hidden="true" />
          <div className="container hero__inner">
            <div className="hero__copy">
              <span className="eyebrow eyebrow--tape">초등 3~6학년 수학·과학·국어·사회 · 생각 스캔</span>
              <h1 className="hero__title">
                틀린 답이 아니라,
                <br />
                <span className="marker-underline">틀린 생각</span>을 찾습니다.
              </h1>
              <p className="hero__lede">
                내 풀이를 들려주면, 오미가 질문으로 사고 과정을 스캔해요.
                <br />
                정답을 먼저 말하지 않고, 끊긴 부분과 한 조각 처방을 찾아 줍니다.
              </p>
              <div className="hero__actions">
                <Link
                  to="/login"
                  className={buttonClass({ variant: 'primary', size: 'lg', pulse: true })}
                >
                  우리 반 MRI 연구소 만들기
                  <Icon name="arrow-right" size={19} />
                </Link>
                <Link to="/join" className={buttonClass({ variant: 'ghost', size: 'lg' })}>
                  학급 코드로 입장
                </Link>
              </div>
              <ul className="trust-list">
                {TRUST.map((item) => (
                  <li key={item}>
                    <span className="trust-list__check" aria-hidden="true">
                      <Icon name="check" size={13} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
              <dl className="hero__facts">
                <div>
                  <dt>스캔 질문</dt>
                  <dd>3~4개</dd>
                </div>
                <div>
                  <dt>한 번의 스캔</dt>
                  <dd>5~10분</dd>
                </div>
                <div>
                  <dt>처방</dt>
                  <dd>개념 1 · 예시 1</dd>
                </div>
              </dl>
            </div>

            <div className="hero__art">
              <div className="hero-scan" aria-label="예시 MRI 리포트 화면">
                <div className="hero-scan__grid" aria-hidden="true" />
                <div className="hero-scan__top">
                  <span className="mono">MRI REPORT</span>
                  <span className="mono">CASE #012</span>
                  <span className="hero-scan__status">
                    <i aria-hidden="true" /> 회복
                  </span>
                </div>
                <div className="hero-scan__body">
                  <p className="hero-scan__problem">1/4과 1/8 중 더 큰 분수는?</p>
                  <div className="hero-scan__row">
                    <span>표면</span>
                    <strong className="mono">1/8</strong>
                    <em>오답</em>
                  </div>
                  <div className="hero-scan__row">
                    <span>원인</span>
                    <strong>개념 이해 부족</strong>
                    <em>분수의 크기 비교</em>
                  </div>
                  <div className="hero-scan__quote">“분모가 더 크면 숫자가 더 커 보여서”</div>
                  <div className="hero-scan__rx">
                    <span className="hero-scan__rx-label">처방</span>
                    <p>분모는 전체를 몇 조각으로 나눴는지 알려 줘요.</p>
                  </div>
                </div>
                <div className="hero-scan__scanline" aria-hidden="true" />
                <div className="hero-scan__omi">
                  <Omi expression="aha" size={110} float />
                </div>
                <div className="hero-scan__stamp">
                  <RecoveryStamp size="sm" animate={false} />
                </div>
                <span className="hero-scan__caption">예시 스캔 · 실제 화면과 비슷해요</span>
              </div>
              <div className="hero-chip hero-chip--q">
                <Icon name="quote" size={14} />
                질문 3개
              </div>
            </div>
          </div>
        </section>

        <section className="section section--flow" id="flow">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">스캔 흐름</span>
              <h2>
                오답을 넣고, 질문에 답하면
                <br />
                <span className="marker-underline marker-underline--mint">회복</span>까지 이어져요.
              </h2>
              <p>
                정답을 맞히는 앱이 아니라, 왜 그렇게 생각했는지 드러내는 앱이에요.
                한 번의 스캔은 5~10분이면 충분해요.
              </p>
            </div>

            <div className="flow-grid">
              <article className="flow-card">
                <div className="flow-card__head">
                  <span className="flow-card__num mono">01</span>
                  <span className="flow-card__icon">
                    <Icon name="edit" size={20} />
                  </span>
                  <h3>오답과 풀이를 넣어요</h3>
                </div>
                <p>내가 고른 답과 “이렇게 풀었어요”를 두세 문장으로 적어요.</p>
                <div className="mini-intake">
                  <div className="mini-intake__line">
                    <span>내 답</span>
                    <strong className="mono">1/8</strong>
                  </div>
                  <div className="mini-intake__line">
                    <span>내 풀이</span>
                    <strong>분모가 더 크면 숫자가 더 커 보여서</strong>
                  </div>
                  <span className="mini-intake__hint">
                    <Icon name="lock" size={13} /> 정답은 스캔 뒤에
                  </span>
                </div>
              </article>

              <article className="flow-card flow-card--scan">
                <div className="flow-card__head">
                  <span className="flow-card__num mono">02</span>
                  <span className="flow-card__icon">
                    <Icon name="scan" size={20} />
                  </span>
                  <h3>오미의 질문에 답해요</h3>
                </div>
                <p>한 번에 하나씩, 내 말을 되받아 확인하는 질문이 이어져요.</p>
                <div className="mini-chat">
                  <div className="mini-chat__omi">
                    <span className="mini-chat__avatar">
                      <Omi expression="curious" size={34} />
                    </span>
                    <p>분모는 무엇을 나타내나요?</p>
                  </div>
                  <div className="mini-chat__student">
                    <p>전체를 몇 조각으로 나눈 수요.</p>
                  </div>
                  <div className="mini-chat__omi">
                    <span className="mini-chat__avatar">
                      <Omi expression="thinking" size={34} />
                    </span>
                    <p>그럼 8조각 중 1조각과 4조각 중 1조각은 어느 쪽이 클까요?</p>
                  </div>
                </div>
              </article>

              <article className="flow-card flow-card--recover">
                <div className="flow-card__head">
                  <span className="flow-card__num mono">03</span>
                  <span className="flow-card__icon">
                    <Icon name="stamp" size={20} />
                  </span>
                  <h3>유사문제로 회복을 확인해요</h3>
                </div>
                <p>처방을 읽고, 같은 개념의 새 문제를 스스로 풀어요.</p>
                <div className="mini-retest">
                  <span className="mini-retest__label">유사문제</span>
                  <p>1/3과 1/6 중 더 큰 분수는?</p>
                  <div className="mini-retest__answer">
                    <span className="mono">1/3</span>
                    <span className="mini-retest__correct">
                      <Icon name="check" size={13} /> 정답
                    </span>
                  </div>
                  <RecoveryStamp size="sm" animate={false} />
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="section section--report" id="report">
          <div className="container">
            <div className="section-head section-head--row">
              <div>
                <span className="eyebrow">MRI 리포트</span>
                <h2>
                  표면 아래,
                  <br />
                  일곱 겹의 생각을 봐요.
                </h2>
                <p>
                  점수 대신 원인과 근거, 처방과 회복을 보여줘요. 학생에게는 “끊긴 부분”,
                  교사에게는 진단 라벨과 신뢰도를 함께 보여줍니다.
                </p>
              </div>
              <div className="report-principles">
                <div>
                  <span className="mono-label">원칙 01</span>
                  <strong>점수 대신 회복</strong>
                  <p>회복 스탬프와 오류 유형 배지만 쌓아요.</p>
                </div>
                <div>
                  <span className="mono-label">원칙 02</span>
                  <strong>한 번에 하나만</strong>
                  <p>개념 1개, 예시 1개, 유사문제 1개.</p>
                </div>
                <div>
                  <span className="mono-label">원칙 03</span>
                  <strong>교사가 최종 확인</strong>
                  <p>AI 라벨을 교사가 고칠 수 있어요.</p>
                </div>
              </div>
            </div>

            <div className="layer-grid">
              {LAYERS.map((layer) => (
                <article key={layer.n} className="layer-preview">
                  <span className="layer-preview__num mono">{layer.n}</span>
                  <span className="layer-preview__icon">
                    <Icon name={layer.icon} size={19} />
                  </span>
                  <h3>{layer.label}</h3>
                  <p>{layer.body}</p>
                </article>
              ))}
              <div className="layer-grid__note">
                <Omi expression="thinking" size={92} />
                <p>
                  “정답을 알려주기보다,
                  <br />
                  탐구자님이 스스로 찾도록 도울게요.”
                </p>
                <span>오미 · 생각 스캔 로봇</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section section--teachers" id="teachers">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">교사용</span>
              <h2>한 학급의 오류를 한 장의 지도로.</h2>
              <p>
                스캔이 쌓이면 개념별·오류 유형별 히트맵이 만들어져요. 다음 수업에서 어디를
                다시 짚을지 바로 보입니다.
              </p>
            </div>

            <div className="teacher-grid">
              <div className="teacher-heatmap panel panel--paper">
                <div className="teacher-heatmap__head">
                  <div>
                    <span className="mono-label">오류 히트맵 · 예시 화면</span>
                    <h3>5학년 2반 · 최근 스캔</h3>
                  </div>
                  <span className="teacher-heatmap__legend">
                    <i /> 적음 <i /> 많음
                  </span>
                </div>
                <div className="teacher-heatmap__scroll">
                  <table className="teacher-heatmap__table">
                    <thead>
                      <tr>
                        <th scope="col">개념 \ 오류</th>
                        <th scope="col">개념</th>
                        <th scope="col">절차</th>
                        <th scope="col">계산</th>
                        <th scope="col">독해</th>
                        <th scope="col">선수</th>
                        <th scope="col">부주의</th>
                        <th scope="col">전이</th>
                        <th scope="col">합계</th>
                      </tr>
                    </thead>
                    <tbody>
                      {HEATMAP_ROWS.map((row) => (
                        <tr key={row.label}>
                          <th scope="row">{row.label}</th>
                          {row.counts.map((count, index) => (
                            <td
                              key={index}
                              className={count > 0 ? 'has-value' : undefined}
                              style={{ '--heat': count / 3 } as CSSProperties}
                            >
                              {count > 0 ? count : '·'}
                            </td>
                          ))}
                          <td className="teacher-heatmap__total">{row.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="teacher-heatmap__note">
                  색과 숫자를 함께 봐요. 색만으로 구분하지 않습니다.
                </p>
              </div>

              <div className="teacher-tools">
                <div className="teacher-tool">
                  <span className="teacher-tool__icon">
                    <Icon name="grid" size={20} />
                  </span>
                  <div>
                    <h3>개념 × 오류 유형 히트맵</h3>
                    <p>어느 개념에서 어떤 오류가 겹치는지 한눈에 봐요.</p>
                  </div>
                </div>
                <div className="teacher-tool">
                  <span className="teacher-tool__icon">
                    <Icon name="edit" size={20} />
                  </span>
                  <div>
                    <h3>AI 라벨 확인·수정</h3>
                    <p>신뢰도와 근거를 보고 교사가 최종 라벨을 정해요.</p>
                  </div>
                </div>
                <div className="teacher-tool">
                  <span className="teacher-tool__icon">
                    <Icon name="download" size={20} />
                  </span>
                  <div>
                    <h3>회복 기록 CSV</h3>
                    <p>학생별 회복 여부와 오류 유형을 내려받아요.</p>
                  </div>
                </div>
                <Link
                  to="/login"
                  className={buttonClass({ variant: 'primary', size: 'lg', pulse: true })}
                >
                  우리 반 MRI 연구소 만들기
                  <Icon name="arrow-right" size={18} />
                </Link>
                <p className="teacher-tools__note">
                  체험용 교사 코드로 바로 둘러볼 수 있어요. 기본 학급 4개와 문제 62개가
                  준비되어 있습니다.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="section section--principles">
          <div className="container">
            <div className="principles-card">
              <div className="principles-card__intro">
                <span className="eyebrow eyebrow--light">AI 원칙</span>
                <h2>
                  AI는 정답을 먼저
                  <br />
                  말하지 않습니다.
                </h2>
                <p>
                  오미는 채점자가 아니라 진단 보조예요. 학생이 자기 생각을 말하게 하고,
                  교사가 마지막에 확인합니다.
                </p>
                <div className="principles-card__badge">
                  <Icon name="shield" size={17} />
                  의료 진단이 아닌 ‘생각 스캔’ 비유예요
                </div>
              </div>
              <div className="principles-columns">
                <div className="principles-col principles-col--do">
                  <h3>
                    <Icon name="check-circle" size={18} /> 오미가 하는 일
                  </h3>
                  <ul>
                    {DO.map((item) => (
                      <li key={item}>
                        <Icon name="check" size={14} />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="principles-col principles-col--dont">
                  <h3>
                    <Icon name="x" size={18} /> 하지 않는 일
                  </h3>
                  <ul>
                    {DONT.map((item) => (
                      <li key={item}>
                        <Icon name="x" size={13} />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section section--classflow">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">40분 수업</span>
              <h2>한 차시 안에 스캔과 회복까지.</h2>
              <p>개별 학습 시간에는 한 명이 5~10분에 한 번의 스캔을 끝낼 수 있어요.</p>
            </div>
            <ol className="classflow">
              {CLASS_FLOW.map((item) => (
                <li key={item.time} className="classflow__item">
                  <span className="classflow__time mono">{item.time}</span>
                  <span className="classflow__icon">
                    <Icon name={item.icon} size={19} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="section section--cta">
          <div className="container">
            <div className="cta-panel">
              <div className="cta-panel__grid" aria-hidden="true" />
              <Omi expression="curious" size={128} className="cta-panel__omi" float />
              <div className="cta-panel__copy">
                <span className="eyebrow eyebrow--light">생각 MRI 연구소</span>
                <h2>
                  틀린 생각을 찾으면,
                  <br />
                  다음 문제가 달라집니다.
                </h2>
                <p>학급 코드로 입장하거나, 교사실에서 우리 반 연구소를 만들어 보세요.</p>
                <div className="cta-panel__actions">
                  <Link
                    to="/join"
                    className={buttonClass({ variant: 'gold', size: 'lg', pulse: true })}
                  >
                    학급 코드로 입장
                    <Icon name="arrow-right" size={18} />
                  </Link>
                  <Link
                    to="/login"
                    className={buttonClass({ variant: 'secondary', size: 'lg', className: 'btn--on-dark' })}
                  >
                    교사실 둘러보기
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
