import { useEffect, useState, type ReactNode } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
  useSearchParams,
} from 'react-router-dom';
import type { StudentBootstrap, TeacherBootstrap } from '../../../shared/contracts';
import { useAuth } from '../../lib/auth';
import { cn, useApiQuery } from '../../lib/utils';
import { Icon } from '../Icon';
import { Logo } from '../Logo';
import { Omi } from '../Omi';
import { Button, buttonClass } from './Button';
import { UpdateLogButton } from './UpdateLogButton';

const FONT_SIZES = [
  { key: 'md', label: '가', title: '기본 글자 크기' },
  { key: 'lg', label: '가+', title: '글자 크기 115%' },
  { key: 'xl', label: '가++', title: '글자 크기 130%' },
] as const;

type FontSize = (typeof FONT_SIZES)[number]['key'];

function FontSizeToggle() {
  const [size, setSize] = useState<FontSize>(() => {
    try {
      const saved = localStorage.getItem('mri.font');
      return saved === 'lg' || saved === 'xl' ? saved : 'md';
    } catch {
      return 'md';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.font = size;
    try {
      localStorage.setItem('mri.font', size);
    } catch {
      // ignore
    }
  }, [size]);

  return (
    <div className="font-toggle" role="group" aria-label="글자 크기">
      {FONT_SIZES.map((item) => (
        <button
          key={item.key}
          type="button"
          className={cn('font-toggle__btn', size === item.key && 'is-active')}
          aria-pressed={size === item.key}
          title={item.title}
          onClick={() => setSize(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function PublicHeader({ landing = false }: { landing?: boolean }) {
  return (
    <header className={cn('site-header', landing && 'site-header--landing')}>
      <div className="container site-header__inner">
        <Logo />
        <nav className="site-nav" aria-label="주요 메뉴">
          <a href="/#flow">수업 흐름</a>
          <a href="/#report">리포트</a>
          <a href="/#teachers">교사용</a>
        </nav>
        <div className="site-header__actions">
          <Link className="site-header__teacher" to="/login">
            교사 로그인
          </Link>
          <Link to="/join" className={buttonClass({ variant: 'primary', size: 'sm' })}>
            학급 코드로 입장
          </Link>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer__grid">
        <div className="site-footer__brand">
          <Logo />
          <p>
            틀린 답이 아니라, 틀린 생각을 찾습니다.
            <br />
            질문으로 사고 과정을 스캔하고, 유사문제로 회복을 확인해요.
          </p>
          <p className="site-footer__note">
            ‘MRI’는 생각을 들여다본다는 비유예요. 의료 진단이 아닙니다.
          </p>
        </div>
        <div className="site-footer__col">
          <h2>학생</h2>
          <Link to="/join">학급 코드로 입장</Link>
          <a href="/#flow">스캔 흐름</a>
          <a href="/#report">MRI 리포트</a>
        </div>
        <div className="site-footer__col">
          <h2>교사</h2>
          <Link to="/login">교사실 들어가기</Link>
          <a href="/#teachers">오류 히트맵</a>
          <a href="/#teachers">수업 활용</a>
        </div>
        <div className="site-footer__col">
          <h2>앱</h2>
          <UpdateLogButton />
          <Link to="/login">교사용 안내</Link>
          <span className="site-footer__quiet">AI는 진단 보조 · 교사가 최종 확인</span>
        </div>
      </div>
      <div className="container site-footer__bottom">
        <span>© 2026 생각 MRI 연구소</span>
        <span>초등 3~6학년 수학·과학·국어·사회 · 파일럿 버전</span>
      </div>
    </footer>
  );
}

export function AppFooter() {
  return (
    <footer className="app-footer">
      <div className="container app-footer__inner">
        <p>
          생각 MRI 연구소 · ‘MRI’는 생각 스캔을 뜻하는 비유예요. AI는 진단 보조, 교사가 최종
          확인합니다.
        </p>
        <UpdateLogButton />
      </div>
    </footer>
  );
}

function AppLoading({ label }: { label: string }) {
  return (
    <div className="app-loading" role="status">
      <Omi expression="scanning" size={126} float />
      <p>{label}</p>
      <span className="scan-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

function AppError({
  message,
  onRetry,
  onLogout,
}: {
  message: string | null;
  onRetry: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="app-error container">
      <div className="panel panel--paper app-error__panel">
        <span className="app-error__icon">
          <Icon name="alert" size={26} />
        </span>
        <h1>연구소 연결을 확인해 주세요</h1>
        <p>{message ?? '잠시 뒤 다시 시도해 주세요.'}</p>
        <div className="app-error__actions">
          <Button onClick={onRetry} icon="refresh">
            다시 시도
          </Button>
          <Button variant="secondary" onClick={onLogout}>
            처음으로
          </Button>
        </div>
      </div>
    </div>
  );
}

export interface StudentOutletContext {
  data: StudentBootstrap;
  reload: () => void;
  setData: (value: StudentBootstrap | null) => void;
}

export function useStudentData(): StudentOutletContext {
  return useOutletContext<StudentOutletContext>();
}

export function StudentLayout() {
  const { data, loading, error, reload, setData } = useApiQuery<StudentBootstrap>(
    '/student/bootstrap',
  );
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  if (loading && !data) return <AppLoading label="연구소 문을 여는 중…" />;
  if (error || !data) {
    return (
      <AppError
        message={error}
        onRetry={reload}
        onLogout={() => {
          logout();
          navigate('/join');
        }}
      />
    );
  }

  const navItems = [
    { to: '/student', label: '홈', icon: 'home', end: true },
    { to: '/student/problems', label: '문제', icon: 'grid', end: false },
    { to: '/student/history', label: '내 기록', icon: 'notebook', end: false },
  ] as const;
  const focusMode = /^\/student\/(scan|retest)\//.test(location.pathname);

  return (
    <div className={cn('app-shell app-shell--student', focusMode && 'app-shell--focus')}>
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <header className="app-header">
        <div className="container app-header__inner">
          <Logo to="/student" compact />
          <span className="app-header__context">
            <Icon name="class" size={15} />
            <span>{data.classroom.name}</span>
            <span className="mono app-header__code">{data.classroom.code}</span>
          </span>
          <nav className="app-nav" aria-label="학생 메뉴">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn('app-nav__link', isActive && 'is-active')}
              >
                <Icon name={item.icon} size={17} />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="app-header__actions">
            <FontSizeToggle />
            <span className="user-chip" title={`${data.classroom.name} 탐구자`}>
              <Icon name="user" size={15} />
              <span>{data.student.label}</span>
            </span>
            <button
              type="button"
              className="icon-btn"
              title="나가기"
              aria-label="나가기"
              onClick={() => {
                logout();
                navigate('/join');
              }}
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="app-main">
        <Outlet context={{ data, reload, setData } satisfies StudentOutletContext} />
      </main>
      <AppFooter />

      {focusMode ? null : (
        <nav className="bottom-nav" aria-label="학생 메뉴">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => cn('bottom-nav__link', isActive && 'is-active')}
            >
              <Icon name={item.icon} size={21} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

export interface TeacherOutletContext {
  data: TeacherBootstrap;
  reload: () => void;
  setData: (value: TeacherBootstrap | null) => void;
  classFilter: string;
  setClassFilter: (code: string) => void;
}

export function useTeacherData(): TeacherOutletContext {
  return useOutletContext<TeacherOutletContext>();
}

export function TeacherLayout() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlClass = searchParams.get('class') ?? '';
  const [classFilter, setClassFilterState] = useState(() => {
    if (urlClass) return urlClass;
    try {
      return sessionStorage.getItem('mri.classFilter') ?? '';
    } catch {
      return '';
    }
  });
  const query = classFilter ? `?classroom=${encodeURIComponent(classFilter)}` : '';
  const { data, loading, error, reload, setData } =
    useApiQuery<TeacherBootstrap>(`/teacher/bootstrap${query}`);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    if (urlClass && urlClass !== classFilter) {
      setClassFilterState(urlClass);
      try {
        sessionStorage.setItem('mri.classFilter', urlClass);
      } catch {
        // ignore
      }
    }
  }, [urlClass, classFilter]);

  const setClassFilter = (code: string) => {
    setClassFilterState(code);
    try {
      sessionStorage.setItem('mri.classFilter', code);
    } catch {
      // ignore
    }
    const next = new URLSearchParams(searchParams);
    if (code) next.set('class', code);
    else next.delete('class');
    setSearchParams(next, { replace: true });
  };

  if (loading && !data) return <AppLoading label="교사실을 준비하는 중…" />;
  if (error || !data) {
    return (
      <AppError
        message={error}
        onRetry={reload}
        onLogout={() => {
          logout();
          navigate('/login');
        }}
      />
    );
  }

  const navItems = [
    { to: '/teacher', label: '대시보드', icon: 'chart', end: true },
    { to: '/teacher/problems', label: '문제 은행', icon: 'file', end: false },
    { to: '/teacher/scans', label: '스캔', icon: 'scan', end: false },
    { to: '/teacher/pilot', label: '파일럿', icon: 'target', end: false },
    { to: '/teacher/settings', label: '설정', icon: 'settings', end: false },
  ] as const;

  return (
    <div className="app-shell app-shell--teacher">
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <header className="app-header app-header--teacher">
        <div className="container app-header__inner">
          <Logo to="/teacher" compact />
          <span className="app-header__context app-header__context--teacher">
            <span className="teacher-tag">교사실</span>
            <span>{data.teacher.name} 선생님</span>
          </span>
          <nav className="app-nav" aria-label="교사 메뉴">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn('app-nav__link', isActive && 'is-active')}
              >
                <Icon name={item.icon} size={17} />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="app-header__actions">
            <label className="class-select">
              <span className="sr-only">학급 선택</span>
              <select
                value={classFilter}
                onChange={(event) => setClassFilter(event.target.value)}
                aria-label="학급 선택"
              >
                <option value="">전체 학급</option>
                {data.classrooms.map((classroom) => (
                  <option key={classroom.code} value={classroom.code}>
                    {classroom.name}
                  </option>
                ))}
              </select>
            </label>
            <FontSizeToggle />
            <button
              type="button"
              className="icon-btn"
              title="로그아웃"
              aria-label="로그아웃"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="app-main">
        <Outlet
          context={{ data, reload, setData, classFilter, setClassFilter } satisfies TeacherOutletContext}
        />
      </main>
      <AppFooter />

      <nav className="bottom-nav bottom-nav--teacher" aria-label="교사 메뉴">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => cn('bottom-nav__link', isActive && 'is-active')}
          >
            <Icon name={item.icon} size={21} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('page-header', className)}>
      <div className="page-header__copy">
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon = 'scan',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon">
        <Icon name={icon} size={28} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}
