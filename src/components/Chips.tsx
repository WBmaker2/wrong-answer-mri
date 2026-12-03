import type { ErrorType } from '../../shared/contracts';
import { ERROR_TYPES, confidenceBand } from '../../shared/concepts';
import { cn, confidencePercent, errorTone, statusMeta } from '../lib/utils';
import { Icon } from './Icon';

export function ErrorTypeChip({
  type,
  size = 'md',
  className,
  soft = false,
}: {
  type: ErrorType;
  size?: 'sm' | 'md';
  className?: string;
  soft?: boolean;
}) {
  const meta = ERROR_TYPES[type];
  if (!meta) return null;
  return (
    <span
      className={cn(
        'type-chip',
        `type-chip--${errorTone(type)}`,
        `type-chip--${size}`,
        soft && 'type-chip--soft',
        className,
      )}
    >
      <Icon name={meta.icon} size={size === 'sm' ? 13 : 15} />
      <span>{meta.label}</span>
    </span>
  );
}

export function ConfidenceBadge({
  confidence,
  audience = 'teacher',
  className,
}: {
  confidence: number | undefined;
  audience?: 'student' | 'teacher';
  className?: string;
}) {
  if (confidence === undefined) return null;
  const band = confidenceBand(confidence);
  if (audience === 'student') {
    return (
      <span className={cn('confidence', `confidence--${band.key}`, className)}>
        <Icon name="target" size={13} />
        <span>{band.studentLabel}</span>
      </span>
    );
  }
  return (
    <span
      className={cn('confidence', `confidence--${band.key}`, className)}
      title={`오미 진단 신뢰도 ${confidencePercent(confidence)}`}
    >
      <span className="confidence__dot" aria-hidden="true" />
      <span>
        신뢰도 {band.label} · {confidencePercent(confidence)}
      </span>
    </span>
  );
}

export function StatusChip({
  status,
  className,
  withDot = true,
}: {
  status: string;
  className?: string;
  withDot?: boolean;
}) {
  const meta = statusMeta(status);
  return (
    <span className={cn('status-chip', `status-chip--${meta.tone}`, className)}>
      {withDot ? <span className="status-chip__dot" aria-hidden="true" /> : null}
      {meta.label}
    </span>
  );
}

export function TeacherReviewedChip({ className }: { className?: string }) {
  return (
    <span className={cn('review-chip', className)}>
      <Icon name="check-circle" size={13} />
      교사 확인
    </span>
  );
}

export function SampleChip({ className }: { className?: string }) {
  return <span className={cn('sample-chip', className)}>체험 예시</span>;
}
