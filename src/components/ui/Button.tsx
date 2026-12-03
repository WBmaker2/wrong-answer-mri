import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from '../Icon';
import { cn } from '../../lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'quiet' | 'danger' | 'scan' | 'gold';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClass(options: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pulse?: boolean;
  full?: boolean;
  className?: string;
} = {}): string {
  const { variant = 'primary', size = 'md', pulse = false, full = false, className } = options;
  return cn(
    'btn',
    `btn--${variant}`,
    `btn--${size}`,
    pulse && 'btn-pulse',
    full && 'btn--full',
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pulse?: boolean;
  full?: boolean;
  icon?: IconName | string;
  iconRight?: IconName | string;
  loading?: boolean;
  children?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  pulse = false,
  full = false,
  icon,
  iconRight,
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, pulse, full, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span className="btn__spinner" aria-hidden="true" />
      ) : icon ? (
        <Icon name={icon} size={size === 'lg' ? 20 : size === 'sm' ? 15 : 17} />
      ) : null}
      {children ? <span className="btn__label">{children}</span> : null}
      {iconRight && !loading ? (
        <Icon name={iconRight} size={size === 'lg' ? 20 : size === 'sm' ? 15 : 17} />
      ) : null}
    </button>
  );
}
