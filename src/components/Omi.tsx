import { useId } from 'react';
import { cn } from '../lib/utils';

export type OmiExpression = 'curious' | 'thinking' | 'scanning' | 'aha' | 'careful';

interface OmiProps {
  expression?: OmiExpression;
  size?: number;
  className?: string;
  float?: boolean;
  label?: string;
}

export function Omi({
  expression = 'curious',
  size = 160,
  className,
  float = false,
  label,
}: OmiProps) {
  const id = useId().replace(/:/g, '');
  const bodyId = `omi-body-${id}`;
  const screenId = `omi-screen-${id}`;
  const glowId = `omi-glow-${id}`;

  const isThinking = expression === 'thinking';
  const isScanning = expression === 'scanning';
  const isAha = expression === 'aha';
  const isCareful = expression === 'careful';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 160 160"
      fill="none"
      className={cn('omi', `omi--${expression}`, float && 'omi--float', className)}
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      <defs>
        <linearGradient id={bodyId} x1="40" y1="20" x2="120" y2="140" gradientUnits="userSpaceOnUse">
          <stop stopColor="#24405F" />
          <stop offset="1" stopColor="#122036" />
        </linearGradient>
        <linearGradient id={screenId} x1="40" y1="44" x2="120" y2="108" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0A1728" />
          <stop offset="1" stopColor="#0E2238" />
        </linearGradient>
        <radialGradient id={glowId} cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#38BDF8" stopOpacity="0.32" />
          <stop offset="1" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="80" cy="144" rx="38" ry="7" fill="#152238" opacity="0.12" />

      <g className="omi__antenna">
        <path d="M80 27V15" stroke="#5EEAD4" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="80" cy="11" r="4.5" fill="#5EEAD4" />
        <circle cx="80" cy="11" r="8" fill="#5EEAD4" opacity="0.18" className="omi__antenna-pulse" />
      </g>

      <rect x="20" y="60" width="9" height="28" rx="4.5" fill="#0E7490" opacity="0.7" />
      <rect x="131" y="60" width="9" height="28" rx="4.5" fill="#0E7490" opacity="0.7" />

      <rect
        x="24"
        y="25"
        width="112"
        height="108"
        rx="34"
        fill={`url(#${bodyId})`}
        stroke="#38BDF8"
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />

      <rect
        x="37"
        y="42"
        width="86"
        height="68"
        rx="25"
        fill={`url(#${screenId})`}
        stroke="#2B4A6B"
        strokeWidth="1.2"
      />

      <g opacity="0.18" stroke="#38BDF8" strokeWidth="0.8">
        <path d="M37 58h86M37 74h86M37 90h86" />
        <path d="M57 42v68M80 42v68M103 42v68" />
      </g>

      <circle cx="80" cy="74" r="30" fill={`url(#${glowId})`} className="omi__glow" />

      <g className="omi__eye">
        <circle cx="80" cy="74" r="19" stroke="#38BDF8" strokeWidth="2.6" opacity="0.95" />
        <circle cx="80" cy="74" r="13.5" fill="#38BDF8" opacity="0.16" />
        <g className={cn('omi__pupil', isThinking && 'omi__pupil--up', isCareful && 'omi__pupil--small')}>
          <circle cx="80" cy="74" r={isAha ? 8 : 7} fill="#5EEAD4" />
          <circle cx="76.8" cy="70.8" r="2.4" fill="#E6FFFB" />
        </g>
        {isAha ? (
          <path
            d="M80 55l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5z"
            fill="#FDE68A"
            className="omi__spark"
          />
        ) : null}
      </g>

      {isCareful ? (
        <g stroke="#FB7185" strokeWidth="2.2" strokeLinecap="round" opacity="0.9">
          <path d="M60 50l10 4" />
          <path d="M100 50l-10 4" />
        </g>
      ) : (
        <g stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" opacity="0.4">
          <path d="M62 51l8 2" />
          <path d="M98 51l-8 2" />
        </g>
      )}

      {isAha ? (
        <path d="M71 98c4 5 14 5 18 0" stroke="#5EEAD4" strokeWidth="2.4" strokeLinecap="round" />
      ) : isCareful ? (
        <path d="M73 99h14" stroke="#FB7185" strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <path d="M73 98h14" stroke="#5EEAD4" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" />
      )}

      <circle cx="53" cy="94" r="3" fill="#FB7185" opacity="0.35" />
      <circle cx="107" cy="94" r="3" fill="#5EEAD4" opacity="0.3" />

      <g opacity="0.5">
        <circle cx="80" cy="116" r="6.5" stroke="#38BDF8" strokeWidth="1.2" />
        <path d="M80 112v8M76 116h8" stroke="#38BDF8" strokeWidth="1.2" />
      </g>

      {isThinking ? (
        <g fill="#5EEAD4" className="omi__thinking">
          <circle cx="126" cy="45" r="2.6" opacity="0.5" />
          <circle cx="132" cy="37" r="2" opacity="0.7" />
          <circle cx="137" cy="28" r="1.4" opacity="0.9" />
        </g>
      ) : null}

      {isScanning ? (
        <g className="omi__scan-line">
          <rect x="39" y="48" width="82" height="3" rx="1.5" fill="#38BDF8" opacity="0.55" />
          <rect x="39" y="48" width="82" height="1" rx="0.5" fill="#E6FFFB" opacity="0.9" />
        </g>
      ) : null}
    </svg>
  );
}
