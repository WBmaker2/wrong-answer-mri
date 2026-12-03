import type { CSSProperties } from 'react';
import type { ErrorType, HeatmapRow } from '../../../shared/contracts';
import { ERROR_ORDER, ERROR_TYPES } from '../../../shared/concepts';
import { cn } from '../../lib/utils';
import { Icon } from '../Icon';

type HeatStyle = CSSProperties & { '--heat'?: number };

export function ErrorHeatmap({
  rows,
  className,
}: {
  rows: HeatmapRow[];
  className?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className={cn('heatmap-empty', className)}>
        <span className="heatmap-empty__icon">
          <Icon name="grid" size={24} />
        </span>
        <div>
          <strong>아직 히트맵이 비어 있어요</strong>
          <p>학생 스캔이 쌓이면 개념과 오류 유형이 한눈에 보여요.</p>
        </div>
      </div>
    );
  }

  const max = Math.max(
    1,
    ...rows.flatMap((row) => ERROR_ORDER.map((type) => row.counts[type] ?? 0)),
  );

  return (
    <div className={cn('heatmap', className)}>
      <div className="heatmap__scroll">
        <table className="heatmap__table">
          <caption className="sr-only">개념 태그별 오류 유형 히트맵</caption>
          <thead>
            <tr>
              <th scope="col" className="heatmap__corner">
                개념 \ 오류
              </th>
              {ERROR_ORDER.map((type) => (
                <th key={type} scope="col" title={ERROR_TYPES[type].label}>
                  <span className="heatmap__col-icon">
                    <Icon name={ERROR_TYPES[type].icon} size={14} />
                  </span>
                  <span className="heatmap__col-label">{ERROR_TYPES[type].shortLabel}</span>
                </th>
              ))}
              <th scope="col" className="heatmap__total-head">
                합계
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.conceptTag}>
                <th scope="row" className="heatmap__row-label">
                  {row.label}
                </th>
                {ERROR_ORDER.map((type) => {
                  const count = row.counts[type] ?? 0;
                  const heat = count / max;
                  return (
                    <td
                      key={type}
                      className={cn('heatmap__cell', count > 0 && 'has-value')}
                      style={{ '--heat': heat } as HeatStyle}
                      title={`${row.label} · ${ERROR_TYPES[type].label} ${count}건`}
                      aria-label={`${row.label}, ${ERROR_TYPES[type].label}, ${count}건`}
                    >
                      {count > 0 ? count : '·'}
                    </td>
                  );
                })}
                <td className="heatmap__total">{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="heatmap__legend">
        <span className="heatmap__legend-scale" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span>적음</span>
        <span className="heatmap__legend-arrow" aria-hidden="true">
          →
        </span>
        <span>많음</span>
        <span className="heatmap__legend-note">색과 숫자를 함께 봐요.</span>
      </div>
      <p className="heatmap__mobile-hint">표를 옆으로 넘겨서 볼 수 있어요.</p>
    </div>
  );
}

export function ErrorLegend({ counts }: { counts: Record<ErrorType, number> }) {
  return (
    <ul className="error-legend">
      {ERROR_ORDER.map((type) => (
        <li key={type}>
          <Icon name={ERROR_TYPES[type].icon} size={14} />
          <span>{ERROR_TYPES[type].shortLabel}</span>
          <strong>{counts[type] ?? 0}</strong>
        </li>
      ))}
    </ul>
  );
}
