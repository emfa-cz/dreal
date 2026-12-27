import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowDownRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { clamp, cn } from '../../lib/format';
import {
  METRIC_LABELS,
  METRIC_SHORT_LABELS,
} from '../../lib/insightMeta';
import type {
  CorrelationCell,
  CorrelationHighlight,
  CorrelationMetric,
} from '../../lib/types';

interface CorrelationMatrixProps {
  metrics: CorrelationMetric[];
  matrix: Record<string, Record<string, CorrelationCell>>;
  highlights: CorrelationHighlight[];
}

function formatR(r: number): string {
  if (Math.abs(r) >= 0.995) return r < 0 ? '−1' : '1';
  const fixed = r.toFixed(2);
  return fixed.replace(/^0\./, '.').replace(/^-0\./, '−.');
}

function cellStyle(cell: CorrelationCell | undefined): CSSProperties {
  if (!cell || cell.r === null || !Number.isFinite(cell.r)) {
    return {
      background: 'var(--field)',
      color: 'var(--ink-4)',
      boxShadow: 'inset 0 0 0 1px var(--line)',
    };
  }
  const r = clamp(cell.r, -1, 1);
  const alpha = 0.14 + Math.abs(r) * 0.74;
  if (r >= 0) {
    return {
      background: `rgb(var(--accent-rgb) / ${alpha.toFixed(3)})`,
      color: alpha > 0.5 ? 'var(--accent-contrast)' : 'var(--ink)',
    };
  }
  return {
    background: `rgb(var(--rose-rgb) / ${alpha.toFixed(3)})`,
    color: alpha > 0.5 ? 'var(--rose-contrast)' : 'var(--ink)',
  };
}

function strengthLabel(highlight: CorrelationHighlight): string {
  const strength = highlight.strength.charAt(0).toUpperCase() + highlight.strength.slice(1);
  const direction = highlight.direction === 'positive' ? 'positive' : 'negative';
  return `${strength} ${direction}`;
}

export function CorrelationMatrix({ metrics, matrix, highlights }: CorrelationMatrixProps) {
  const [hovered, setHovered] = useState<{ row: CorrelationMetric; col: CorrelationMetric } | null>(
    null,
  );

  const info = useMemo(() => {
    if (!hovered) return null;
    const cell = matrix[hovered.row]?.[hovered.col];
    return {
      a: METRIC_LABELS[hovered.row],
      b: METRIC_LABELS[hovered.col].toLowerCase(),
      cell,
    };
  }, [hovered, matrix]);

  return (
    <div className="grid gap-7 xl:grid-cols-[minmax(0,1.06fr)_minmax(0,1fr)] xl:gap-8">
      <div>
        <div
          className="corr-grid"
          style={{ gridTemplateColumns: `60px repeat(${metrics.length}, minmax(0, 1fr))` }}
          onMouseLeave={() => setHovered(null)}
        >
          <span aria-hidden="true" />
          {metrics.map((metric) => (
            <span
              key={`head-${metric}`}
              className="flex items-end justify-center pb-0.5 text-center text-[9px] font-bold uppercase leading-tight tracking-[0.04em] text-ink-4"
            >
              {METRIC_SHORT_LABELS[metric]}
            </span>
          ))}

          {metrics.map((rowMetric) => (
            <div key={rowMetric} className="contents">
              <span className="flex items-center pr-1 text-[9px] font-bold uppercase leading-tight tracking-[0.04em] text-ink-4">
                {METRIC_SHORT_LABELS[rowMetric]}
              </span>
              {metrics.map((colMetric) => {
                const cell = matrix[rowMetric]?.[colMetric];
                const r = cell?.r;
                const isHovered =
                  hovered?.row === rowMetric && hovered?.col === colMetric;
                const label =
                  r === null || r === undefined
                    ? 'not enough pairs'
                    : `r = ${r.toFixed(2)} from ${cell?.n ?? 0} paired dreams`;
                return (
                  <div
                    key={colMetric}
                    className={cn('corr-cell', isHovered && 'ring-2 ring-ink/50')}
                    style={cellStyle(cell)}
                    title={`${METRIC_LABELS[rowMetric]} × ${METRIC_LABELS[colMetric].toLowerCase()}: ${label}`}
                    onMouseEnter={() => setHovered({ row: rowMetric, col: colMetric })}
                  >
                    {r === null || r === undefined ? (cell && cell.n > 0 ? '·' : '') : formatR(r)}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-3 text-[0.72rem] text-ink-3">
          <span aria-live="polite" className="min-w-0">
            {info ? (
              <>
                <span className="font-semibold text-ink-2">
                  {info.a} × {info.b}
                </span>{' '}
                —{' '}
                {info.cell?.r === null || info.cell?.r === undefined
                  ? `not enough paired dreams yet (${info.cell?.n ?? 0})`
                  : `r = ${info.cell.r.toFixed(2)} · ${info.cell.n} paired ${info.cell.n === 1 ? 'dream' : 'dreams'}`}
              </>
            ) : (
              'Hover a cell for details. Each cell is Pearson’s r.'
            )}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-2 text-[0.68rem] font-semibold text-ink-4">
          <span>−1 negative</span>
          <span
            className="h-2 flex-1 rounded-full border border-line"
            style={{
              background:
                'linear-gradient(90deg, rgb(var(--rose-rgb) / 0.85), var(--field) 50%, rgb(var(--accent-rgb) / 0.85))',
            }}
            aria-hidden="true"
          />
          <span>positive +1</span>
        </div>
      </div>

      <div className="min-w-0">
        <h3 className="eyebrow mb-3">What moves together</h3>
        {highlights.length === 0 ? (
          <div className="callout">
            <Sparkles size={15} aria-hidden="true" />
            <span>
              Correlations appear once at least six dreams share a pair of ratings. Keep logging — patterns
              will surface here.
            </span>
          </div>
        ) : (
          <ul className="grid gap-2.5">
            {highlights.map((highlight) => {
              const positive = highlight.direction === 'positive';
              const Icon = positive ? ArrowUpRight : ArrowDownRight;
              return (
                <li
                  key={`${highlight.a}-${highlight.b}`}
                  className="flex items-start gap-3 rounded-xl border border-line bg-field p-3"
                >
                  <span
                    className={cn(
                      'mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border',
                      positive
                        ? 'border-accent/25 bg-accent/10 text-accent'
                        : 'border-rose/25 bg-rose/10 text-rose',
                    )}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.84rem] font-semibold leading-snug text-ink">
                      {METRIC_LABELS[highlight.a]} &amp; {METRIC_LABELS[highlight.b].toLowerCase()}
                    </p>
                    <p className="mt-0.5 text-[0.75rem] leading-relaxed text-ink-3">
                      {highlight.direction === 'positive'
                        ? 'They tend to rise and fall together.'
                        : 'When one rises, the other tends to dip.'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className={cn('badge', positive ? 'badge-accent' : 'badge-danger')}>
                        {strengthLabel(highlight)}
                      </span>
                      <span className="text-[0.71rem] font-semibold tabular-nums text-ink-3">
                        r = {highlight.r.toFixed(2)} · {highlight.n} pairs
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-[0.72rem] leading-relaxed text-ink-4">
          Correlation is not causation — these are gentle clues from your own notes, not clinical
          findings. Pairs need at least six dreams to be highlighted.
        </p>
      </div>
    </div>
  );
}
