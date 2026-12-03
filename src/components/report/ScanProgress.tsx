import { cn } from '../../lib/utils';
import { Icon } from '../Icon';

const STEPS = [
  { label: '문제 이해', icon: 'book', hint: '무엇을 구하는지' },
  { label: '풀이 과정', icon: 'route', hint: '어떻게 생각했는지' },
  { label: '원인 찾기', icon: 'target', hint: '어디서 끊겼는지' },
  { label: '처방', icon: 'spark', hint: '한 조각으로 회복' },
] as const;

export function ScanProgress({
  current,
  className,
  compact = false,
}: {
  current: 1 | 2 | 3 | 4;
  className?: string;
  compact?: boolean;
}) {
  return (
    <ol className={cn('scan-progress', compact && 'scan-progress--compact', className)} aria-label="스캔 진행 단계">
      {STEPS.map((step, index) => {
        const number = index + 1;
        const state = number < current ? 'done' : number === current ? 'active' : 'todo';
        return (
          <li
            key={step.label}
            className={cn('scan-progress__step', `is-${state}`)}
            aria-current={state === 'active' ? 'step' : undefined}
          >
            <span className="scan-progress__marker" aria-hidden="true">
              {state === 'done' ? <Icon name="check" size={14} /> : <Icon name={step.icon} size={15} />}
            </span>
            <span className="scan-progress__text">
              <span className="scan-progress__label">
                <span className="scan-progress__num">{number}</span>
                {step.label}
              </span>
              {!compact ? <span className="scan-progress__hint">{step.hint}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
