import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

export function Logo({
  to = '/',
  compact = false,
  className,
  light = false,
}: {
  to?: string;
  compact?: boolean;
  className?: string;
  light?: boolean;
}) {
  return (
    <Link
      to={to}
      className={cn('logo', light && 'logo--light', compact && 'logo--compact', className)}
      aria-label="생각 MRI 연구소 홈"
    >
      <span className="logo__mark" aria-hidden="true">
        <svg viewBox="0 0 40 40" width="38" height="38" fill="none">
          <rect width="40" height="40" rx="12" fill="#152238" />
          <path
            d="M11 16v-3.5A1.5 1.5 0 0 1 12.5 11H16M24 11h3.5a1.5 1.5 0 0 1 1.5 1.5V16M29 24v3.5a1.5 1.5 0 0 1-1.5 1.5H24M16 29h-3.5a1.5 1.5 0 0 1-1.5-1.5V24"
            stroke="#38BDF8"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="20" cy="20" r="5.2" stroke="#5EEAD4" strokeWidth="2" />
          <circle cx="20" cy="20" r="1.8" fill="#5EEAD4" />
          <path d="M20 9v3M20 28v3M9 20h3M28 20h3" stroke="#38BDF8" strokeWidth="1.4" opacity=".55" />
        </svg>
      </span>
      <span className="logo__text">
        <span className="logo__title">
          생각 <span className="logo__accent">MRI</span>
        </span>
        {!compact && <span className="logo__sub">오답 진단 연구소</span>}
      </span>
    </Link>
  );
}
