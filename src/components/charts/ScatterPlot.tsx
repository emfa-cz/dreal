import { useId, useMemo, useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import { clamp, cn, formatMediumDate, formatScale, hashString } from '../../lib/format';
import {
  AXIS_SHORT_LABELS,
  CORRELATION_METRIC_ORDER,
  METRIC_LABELS,
  isDiscreteMetric,
  metricTickValues,
  scatterMetricValue,
} from '../../lib/insightMeta';
import type { CorrelationMetric, ScatterPoint } from '../../lib/types';

interface ScatterPlotProps {
  points: ScatterPoint[];
}

const CHART_HEIGHT = 300;
const MARGIN = { top: 18, right: 16, bottom: 40, left: 42 };

interface Domain {
  min: number;
  max: number;
  ticks: number[];
}

function buildDomain(metric: CorrelationMetric, values: number[]): Domain {
  if (isDiscreteMetric(metric)) {
    return { min: 1, max: 5, ticks: [1, 2, 3, 4, 5] };
  }
  const highest = values.length > 0 ? Math.max(...values) : 8;
  const upper = Math.max(6, Math.ceil((highest + 0.5) / 2) * 2);
  const ticks = metricTickValues(metric, values).filter((tick) => tick <= upper);
  return { min: 0, max: upper, ticks };
}

function formatMetricValue(metric: CorrelationMetric, value: number): string {
  if (isDiscreteMetric(metric)) return `${formatScale(value, 1)} / 5`;
  return `${formatScale(value, 1)} h`;
}

function jitterFor(seed: string): number {
  const hash = hashString(seed);
  const unit = (hash % 1000) / 999;
  return (unit - 0.5) * 0.42;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += xs[i]!;
    sumY += ys[i]!;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx <= 1e-12 || syy <= 1e-12) return null;
  return clamp(sxy / Math.sqrt(sxx * syy), -1, 1);
}

export function ScatterPlot({ points }: ScatterPlotProps) {
  const [xMetric, setXMetric] = useState<CorrelationMetric>('sleepHours');
  const [yMetric, setYMetric] = useState<CorrelationMetric>('mood');
  const [hover, setHover] = useState<number | null>(null);
  const [ref, measuredWidth] = useElementWidth<HTMLDivElement>(320);
  const gradientId = `g${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const width = Math.max(measuredWidth, 280);
  const innerWidth = Math.max(10, width - MARGIN.left - MARGIN.right);
  const innerHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;

  const pairs = useMemo(() => {
    const result: Array<{
      point: ScatterPoint;
      x: number;
      y: number;
      rawX: number;
      rawY: number;
    }> = [];
    for (const point of points) {
      const rawX = scatterMetricValue(point, xMetric);
      const rawY = scatterMetricValue(point, yMetric);
      if (rawX === null || rawY === null) continue;
      const jx = isDiscreteMetric(xMetric) ? jitterFor(`${point.date}:${xMetric}`) : 0;
      const jy = isDiscreteMetric(yMetric) ? jitterFor(`${point.date}:${yMetric}:y`) : 0;
      const jitteredX = isDiscreteMetric(xMetric) ? clamp(rawX + jx, 1, 5) : rawX;
      const jitteredY = isDiscreteMetric(yMetric) ? clamp(rawY + jy, 1, 5) : rawY;
      result.push({ point, x: jitteredX, y: jitteredY, rawX, rawY });
    }
    return result;
  }, [points, xMetric, yMetric]);

  const xDomain = useMemo(() => buildDomain(xMetric, pairs.map((pair) => pair.rawX)), [xMetric, pairs]);
  const yDomain = useMemo(() => buildDomain(yMetric, pairs.map((pair) => pair.rawY)), [yMetric, pairs]);

  const xFor = (value: number) =>
    MARGIN.left + ((value - xDomain.min) / Math.max(1e-9, xDomain.max - xDomain.min)) * innerWidth;
  const yFor = (value: number) =>
    MARGIN.top + innerHeight * (1 - (value - yDomain.min) / Math.max(1e-9, yDomain.max - yDomain.min));

  const stats = useMemo(() => {
    const xs = pairs.map((pair) => pair.rawX);
    const ys = pairs.map((pair) => pair.rawY);
    const r = pearson(xs, ys);
    let regression: { x1: number; y1: number; x2: number; y2: number } | null = null;
    if (r !== null && pairs.length >= 3) {
      const n = pairs.length;
      const meanX = xs.reduce((a, b) => a + b, 0) / n;
      const meanY = ys.reduce((a, b) => a + b, 0) / n;
      let sxx = 0;
      let sxy = 0;
      for (let i = 0; i < n; i += 1) {
        const dx = xs[i]! - meanX;
        sxx += dx * dx;
        sxy += dx * (ys[i]! - meanY);
      }
      if (sxx > 1e-12) {
        const slope = sxy / sxx;
        const intercept = meanY - slope * meanX;
        const yAtMin = clamp(intercept + slope * xDomain.min, yDomain.min, yDomain.max);
        const yAtMax = clamp(intercept + slope * xDomain.max, yDomain.min, yDomain.max);
        regression = { x1: xDomain.min, y1: yAtMin, x2: xDomain.max, y2: yAtMax };
      }
    }
    return { r, n: pairs.length, regression };
  }, [pairs, xDomain, yDomain]);

  const hoveredPair = hover !== null ? pairs[hover] : undefined;

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="field min-w-[130px] flex-1">
          <span className="field-label">Horizontal axis</span>
          <select
            className="select input-sm"
            value={xMetric}
            onChange={(event) => {
              const next = event.target.value as CorrelationMetric;
              setXMetric(next);
              setHover(null);
            }}
          >
            {CORRELATION_METRIC_ORDER.map((metric) => (
              <option key={metric} value={metric}>
                {METRIC_LABELS[metric]}
              </option>
            ))}
          </select>
        </label>
        <label className="field min-w-[130px] flex-1">
          <span className="field-label">Vertical axis</span>
          <select
            className="select input-sm"
            value={yMetric}
            onChange={(event) => {
              const next = event.target.value as CorrelationMetric;
              setYMetric(next);
              setHover(null);
            }}
          >
            {CORRELATION_METRIC_ORDER.map((metric) => (
              <option key={metric} value={metric}>
                {METRIC_LABELS[metric]}
              </option>
            ))}
          </select>
        </label>
        <div className="mb-0.5 min-w-0 flex-1 basis-full sm:basis-auto sm:text-right">
          <div className="text-[0.78rem] font-semibold tabular-nums text-ink">
            {hoveredPair ? (
              <span className="font-medium text-ink-2">
                {formatMediumDate(hoveredPair.point.date)}
              </span>
            ) : stats.n > 0 ? (
              <>
                n = {stats.n} paired {stats.n === 1 ? 'dream' : 'dreams'}
                {stats.r !== null ? (
                  <>
                    {' '}
                    · r = <span className="text-accent">{stats.r.toFixed(2)}</span>
                  </>
                ) : (
                  ' · r needs 3+ dreams'
                )}
              </>
            ) : (
              'No paired data'
            )}
          </div>
          {hoveredPair ? (
            <div className="text-[0.73rem] text-ink-3">
              {AXIS_SHORT_LABELS[xMetric]} {formatMetricValue(xMetric, hoveredPair.rawX)} ·{' '}
              {AXIS_SHORT_LABELS[yMetric]} {formatMetricValue(yMetric, hoveredPair.rawY)}
            </div>
          ) : null}
        </div>
      </div>

      <div ref={ref} className="relative mt-3 w-full select-none" style={{ height: CHART_HEIGHT }}>
        {pairs.length === 0 ? (
          <div className="grid h-full place-items-center rounded-xl border border-dashed border-line bg-field/50 px-4 text-center">
            <div>
              <p className="text-sm font-semibold text-ink-2">
                No dreams have both of these ratings yet.
              </p>
              <p className="mt-1 text-xs text-ink-3">
                Try another pair, or log a few more dreams. Dream control only exists on lucid dreams.
              </p>
            </div>
          </div>
        ) : (
          <svg
            width={width}
            height={CHART_HEIGHT}
            viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
            role="img"
            aria-label={`Scatter plot of ${METRIC_LABELS[xMetric]} against ${METRIC_LABELS[yMetric]} across ${stats.n} dreams`}
            className="block overflow-visible"
          >
            <defs>
              <radialGradient id={gradientId} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.98" />
                <stop offset="100%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.52" />
              </radialGradient>
            </defs>

            {/* Y grid */}
            {yDomain.ticks.map((tick) => {
              const y = yFor(tick);
              return (
                <g key={`y-${tick}`}>
                  <line
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={y}
                    y2={y}
                    stroke="var(--line)"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={MARGIN.left - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize={10}
                    fontWeight={600}
                    fill="var(--ink-4)"
                  >
                    {isDiscreteMetric(yMetric) ? tick : `${tick}h`}
                  </text>
                </g>
              );
            })}

            {/* X grid */}
            {xDomain.ticks.map((tick) => {
              const x = xFor(tick);
              return (
                <g key={`x-${tick}`}>
                  <line
                    x1={x}
                    x2={x}
                    y1={MARGIN.top}
                    y2={MARGIN.top + innerHeight}
                    stroke="var(--line)"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={x}
                    y={MARGIN.top + innerHeight + 16}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill="var(--ink-4)"
                  >
                    {isDiscreteMetric(xMetric) ? tick : `${tick}h`}
                  </text>
                </g>
              );
            })}

            {/* Axis titles */}
            <text
              x={MARGIN.left + innerWidth / 2}
              y={CHART_HEIGHT - 6}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              letterSpacing="0.08em"
              fill="var(--ink-3)"
            >
              {AXIS_SHORT_LABELS[xMetric].toUpperCase()}
            </text>
            <text
              x={12}
              y={MARGIN.top + innerHeight / 2}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              letterSpacing="0.08em"
              fill="var(--ink-3)"
              transform={`rotate(-90 12 ${MARGIN.top + innerHeight / 2})`}
            >
              {AXIS_SHORT_LABELS[yMetric].toUpperCase()}
            </text>

            {/* Regression line */}
            {stats.regression ? (
              <line
                x1={xFor(stats.regression.x1)}
                y1={yFor(stats.regression.y1)}
                x2={xFor(stats.regression.x2)}
                y2={yFor(stats.regression.y2)}
                stroke="rgb(var(--accent-rgb))"
                strokeOpacity={0.5}
                strokeWidth={1.6}
                strokeDasharray="5 5"
              />
            ) : null}

            {/* Points */}
            {pairs.map((pair, index) => {
              const active = hover === index;
              return (
                <circle
                  key={`${pair.point.date}-${index}`}
                  cx={xFor(pair.x)}
                  cy={yFor(pair.y)}
                  r={active ? 7 : 4.8}
                  fill={`url(#${gradientId})`}
                  stroke={active ? 'var(--ink)' : 'rgb(var(--accent-rgb))'}
                  strokeWidth={active ? 2 : 1.1}
                  style={{ cursor: 'pointer', transition: 'r 0.1s ease' }}
                  onMouseEnter={() => setHover(index)}
                  onMouseLeave={() => setHover((current) => (current === index ? null : current))}
                />
              );
            })}

            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={innerWidth}
              height={innerHeight}
              fill="transparent"
              pointerEvents="all"
              onMouseLeave={() => setHover(null)}
              onPointerMove={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                const px = event.clientX - rect.left + MARGIN.left;
                const py = event.clientY - rect.top + MARGIN.top;
                let best = -1;
                let bestDistance = Infinity;
                pairs.forEach((pair, index) => {
                  const dx = xFor(pair.x) - px;
                  const dy = yFor(pair.y) - py;
                  const distance = dx * dx + dy * dy;
                  if (distance < bestDistance) {
                    bestDistance = distance;
                    best = index;
                  }
                });
                setHover(bestDistance <= 16 * 16 ? best : null);
              }}
            />
          </svg>
        )}
      </div>
      <p className="mt-2.5 text-[0.72rem] leading-relaxed text-ink-4">
        Each dot is one dream. Ratings sit on 1–5 scales and are slightly offset so overlapping nights
        stay visible.{' '}
        <span className={cn('font-semibold', stats.r !== null ? 'text-ink-3' : 'text-ink-4')}>
          {xMetric === yMetric ? 'Pick two different metrics to compare.' : ''}
        </span>
      </p>
    </div>
  );
}
