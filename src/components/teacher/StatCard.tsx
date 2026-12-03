import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';

export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
  tone = 'navy',
  className,
}: {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  icon?: string;
  tone?: 'navy' | 'cyan' | 'mint' | 'sun' | 'coral' | 'muted';
  className?: string;
}) {
  const empty = value === '—' || value === '' || value === undefined;
  return (
    <div className={cn('stat-card', `stat-card--${tone}`, empty && 'is-empty', className)}>
      <div className="stat-card__top">
        <span className="stat-card__label">{label}</span>
        {icon ? (
          <span className="stat-card__icon" aria-hidden="true">
            <Icon name={icon} size={17} />
          </span>
        ) : null}
      </div>
      <div className="stat-card__value-row">
        <span className="stat-card__value">{empty ? '—' : value}</span>
        {unit && !empty ? <span className="stat-card__unit">{unit}</span> : null}
      </div>
      {hint ? <p className="stat-card__hint">{hint}</p> : null}
    </div>
  );
}

export function MetricGrid({ children }: { children: ReactNode }) {
  return <div className="metric-grid">{children}</div>;
}
