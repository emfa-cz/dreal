import { useId, useMemo, useState, type PointerEvent } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import {
  clamp,
  formatLongDate,
  formatMediumDate,
  formatMonthShort,
  formatMonthYear,
  formatScale,
  formatShortDate,
  pluralize,
} from '../../lib/format';
import type { InsightRange, TrendPoint } from '../../lib/types';

export type TrendMetric =
  | 'avgMood'
  | 'avgSleepQuality'
  | 'avgClarity'
  | 'avgRecall'
  | 'avgSleepHours'
  | 'count';

export const TREND_METRIC_OPTIONS: Array<{
  id: TrendMetric;
  label: string;
  kind: 'rating' | 'hours' | 'count';
}> = [
  { id: 'avgMood', label: 'Mood', kind: 'rating' },
  { id: 'avgSleepQuality', label: 'Sleep quality', kind: 'rating' },
  { id: 'avgClarity', label: 'Clarity', kind: 'rating' },
  { id: 'avgRecall', label: 'Recall', kind: 'rating' },
  { id: 'avgSleepHours', label: 'Hours slept', kind: 'hours' },
  { id: 'count', label: 'Dreams logged', kind: 'count' },
];

export function trendMetricKind(metric: TrendMetric): 'rating' | 'hours' | 'count' {
  return TREND_METRIC_OPTIONS.find((option) => option.id === metric)?.kind ?? 'rating';
}

export function trendMetricLabel(metric: TrendMetric): string {
  return TREND_METRIC_OPTIONS.find((option) => option.id === metric)?.label ?? 'Mood';
}

function grainForRange(range: InsightRange): 'day' | 'week' | 'month' {
  if (range === '30') return 'day';
  if (range === '90') return 'week';
  return 'month';
}

function shortBucketLabel(point: TrendPoint, grain: 'day' | 'week' | 'month'): string {
  if (grain === 'month') {
    const [year, month] = point.key.split('-').map(Number);
    const monthShort = formatMonthShort(`${point.key}-01`);
    return `${monthShort} ’${String(year ?? 0).slice(2)}`;
  }
  return formatShortDate(point.key);
}

function fullBucketLabel(point: TrendPoint, grain: 'day' | 'week' | 'month'): string {
  if (grain === 'month') return formatMonthYear(point.start);
  if (grain === 'week') return `Week of ${formatMediumDate(point.start)}`;
  return formatLongDate(point.key);
}

function formatMetricValue(metric: TrendMetric, value: number | null): string {
  if (value === null || value === undefined) return 'No entry';
  const kind = trendMetricKind(metric);
  if (kind === 'count') return pluralize(value, 'dream');
  if (kind === 'hours') return `${formatScale(value, 1)} h`;
  return `${formatScale(value, 2)} / 5`;
}

function smoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  const first = coords[0]!;
  if (coords.length === 1) return `M ${first.x} ${first.y}`;
  let path = `M ${first.x} ${first.y}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)]!;
    const p1 = coords[i]!;
    const p2 = coords[i + 1]!;
    const p3 = coords[Math.min(coords.length - 1, i + 2)]!;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return path;
}

interface TrendChartProps {
  points: TrendPoint[];
  range: InsightRange;
  metric: TrendMetric;
  height?: number;
}

const MARGIN = { top: 16, right: 14, bottom: 28, left: 34 };

export function TrendChart({ points, range, metric, height = 270 }: TrendChartProps) {
  const [ref, measuredWidth] = useElementWidth<HTMLDivElement>(320);
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = `g${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const clipId = `${gradientId}-clip`;

  const grain = grainForRange(range);
  const kind = trendMetricKind(metric);
  const width = Math.max(measuredWidth, 280);
  const innerWidth = Math.max(10, width - MARGIN.left - MARGIN.right);
  const innerHeight = Math.max(10, height - MARGIN.top - MARGIN.bottom);

  const values = useMemo(
    () =>
      points.map((point) => {
        const raw = point[metric];
        return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
      }),
    [points, metric],
  );

  const totalCount = useMemo(() => points.reduce((sum, point) => sum + point.count, 0), [points]);

  // Y scale and ticks
  let yMin = 0;
  let yMax = 1;
  let ticks: number[] = [0, 1];
  const numericValues = values.filter((value): value is number => value !== null);

  if (kind === 'rating') {
    yMin = 1;
    yMax = 5;
    ticks = [1, 2, 3, 4, 5];
  } else if (kind === 'hours') {
    const highest = numericValues.length > 0 ? Math.max(...numericValues) : 8;
    yMax = Math.max(8, Math.ceil((highest + 0.25) / 2) * 2);
    yMin = 0;
    ticks = [];
    for (let tick = 0; tick <= yMax; tick += 2) ticks.push(tick);
  } else {
    const highest = Math.max(0, ...numericValues);
    const step = highest <= 4 ? 1 : Math.max(1, Math.ceil(highest / 4));
    yMax = Math.max(1, Math.ceil(highest / step) * step);
    yMin = 0;
    ticks = [];
    for (let tick = 0; tick <= yMax; tick += step) ticks.push(tick);
  }

  const yFor = (value: number) =>
    MARGIN.top + innerHeight * (1 - (value - yMin) / Math.max(1e-9, yMax - yMin));

  const n = points.length;
  const xFor = (index: number) =>
    n <= 1 ? MARGIN.left + innerWidth / 2 : MARGIN.left + (index / (n - 1)) * innerWidth;
  const bandWidth = innerWidth / Math.max(1, n);
  const xCenterFor = (index: number) => MARGIN.left + bandWidth * (index + 0.5);

  const linePoints = useMemo(() => {
    const result: Array<{ index: number; x: number; y: number; value: number }> = [];
    if (kind === 'count') return result;
    values.forEach((value, index) => {
      if (value === null) return;
      result.push({ index, x: xFor(index), y: yFor(value), value });
    });
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, kind, n, innerWidth, innerHeight, yMin, yMax]);

  const linePath = useMemo(() => smoothPath(linePoints), [linePoints]);
  const areaPath = useMemo(() => {
    if (linePoints.length < 2) return '';
    const first = linePoints[0]!;
    const last = linePoints[linePoints.length - 1]!;
    const baseline = MARGIN.top + innerHeight;
    return `${linePath} L ${last.x.toFixed(2)} ${baseline} L ${first.x.toFixed(2)} ${baseline} Z`;
  }, [linePath, linePoints, innerHeight]);

  const labelIndices = useMemo(() => {
    if (n === 0) return [];
    if (n <= 6) return points.map((_, index) => index);
    const count = width < 480 ? 4 : 6;
    const indices = new Set<number>();
    for (let step = 0; step < count; step += 1) {
      indices.add(Math.round((step * (n - 1)) / (count - 1)));
    }
    return [...indices].sort((a, b) => a - b);
  }, [n, points, width]);

  function handlePointerMove(event: PointerEvent<SVGRectElement>) {
    if (n === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relativeX = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1) * innerWidth;
    const rawIndex =
      kind === 'count'
        ? Math.floor(relativeX / Math.max(1e-9, bandWidth))
        : n <= 1
          ? 0
          : Math.round((relativeX / innerWidth) * (n - 1));
    setHover(clamp(rawIndex, 0, n - 1));
  }

  const hoveredPoint = hover !== null ? points[hover] : undefined;
  const hoveredValue = hover !== null ? (values[hover] ?? null) : null;
  const hoveredX =
    hover !== null ? (kind === 'count' ? xCenterFor(hover) : xFor(hover)) : 0;
  const hoveredBarWidth = clamp(bandWidth * 0.58, 3, 22);

  let tooltipTop = MARGIN.top + 12;
  if (hover !== null) {
    if (kind === 'count') {
      const value = values[hover] ?? 0;
      tooltipTop = Math.max(MARGIN.top + 6, yFor(value) - 10);
    } else if (hoveredValue !== null) {
      tooltipTop = Math.max(MARGIN.top + 6, yFor(hoveredValue) - 12);
    }
  }

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {n === 0 || totalCount === 0 ? (
        <div className="grid h-full place-items-center rounded-xl border border-dashed border-line bg-field/50 text-center">
          <div className="px-4">
            <p className="text-sm font-semibold text-ink-2">No dreams logged in this range yet.</p>
            <p className="mt-1 text-xs text-ink-3">The chart will fill in as you record your nights.</p>
          </div>
        </div>
      ) : (
        <>
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${trendMetricLabel(metric)} over time. ${totalCount} dreams in view.`}
            className="block overflow-visible"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.34" />
                <stop offset="100%" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.02" />
              </linearGradient>
              <clipPath id={clipId}>
                <rect
                  x={MARGIN.left - 4}
                  y={MARGIN.top - 4}
                  width={innerWidth + 8}
                  height={innerHeight + 8}
                />
              </clipPath>
            </defs>

            {/* Horizontal grid + Y labels */}
            {ticks.map((tick) => {
              const y = yFor(tick);
              return (
                <g key={tick}>
                  <line
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={y}
                    y2={y}
                    stroke="var(--line)"
                    strokeWidth={1}
                    strokeDasharray={kind === 'count' ? undefined : '2 4'}
                  />
                  <text
                    x={MARGIN.left - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize={10}
                    fontWeight={600}
                    fill="var(--ink-4)"
                  >
                    {kind === 'hours' ? `${tick}h` : tick}
                  </text>
                </g>
              );
            })}

            {/* X labels */}
            {labelIndices.map((index) => {
              const point = points[index];
              if (!point) return null;
              const x = kind === 'count' ? xCenterFor(index) : xFor(index);
              const anchor = x < MARGIN.left + 12 ? 'start' : x > width - MARGIN.right - 12 ? 'end' : 'middle';
              return (
                <text
                  key={`${point.key}-${index}`}
                  x={x}
                  y={height - 8}
                  textAnchor={anchor}
                  fontSize={10}
                  fontWeight={600}
                  fill="var(--ink-4)"
                >
                  {shortBucketLabel(point, grain)}
                </text>
              );
            })}

            {kind === 'count' ? (
              <g clipPath={`url(#${clipId})`}>
                {values.map((value, index) => {
                  const numeric = value ?? 0;
                  if (numeric <= 0) return null;
                  const y = yFor(numeric);
                  const barHeight = Math.max(2, MARGIN.top + innerHeight - y);
                  const x = xCenterFor(index) - hoveredBarWidth / 2;
                  const active = hover === index;
                  return (
                    <rect
                      key={index}
                      x={x}
                      y={y}
                      width={hoveredBarWidth}
                      height={barHeight}
                      rx={Math.min(4, hoveredBarWidth / 2)}
                      fill={
                        active
                          ? 'rgb(var(--accent-rgb))'
                          : 'rgb(var(--accent-rgb) / 0.56)'
                      }
                    />
                  );
                })}
              </g>
            ) : (
              <>
                {areaPath ? (
                  <path
                    d={areaPath}
                    fill={`url(#${gradientId})`}
                    clipPath={`url(#${clipId})`}
                    aria-hidden="true"
                  />
                ) : null}
                {linePath ? (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="rgb(var(--accent-rgb))"
                    strokeWidth={2.3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    clipPath={`url(#${clipId})`}
                  />
                ) : null}
                {linePoints.length <= 31
                  ? linePoints.map((point) => (
                      <circle
                        key={point.index}
                        cx={point.x}
                        cy={point.y}
                        r={hover === point.index ? 0 : 2.6}
                        fill="var(--surface)"
                        stroke="rgb(var(--accent-rgb))"
                        strokeWidth={1.7}
                      />
                    ))
                  : null}
                {linePoints.length === 1 ? (
                  <circle
                    cx={linePoints[0]!.x}
                    cy={linePoints[0]!.y}
                    r={5}
                    fill="rgb(var(--accent-rgb))"
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                ) : null}
              </>
            )}

            {/* Hover guide */}
            {hover !== null ? (
              <g pointerEvents="none">
                {kind === 'count' ? (
                  <rect
                    x={xCenterFor(hover) - Math.max(hoveredBarWidth / 2 + 3, bandWidth * 0.36)}
                    y={MARGIN.top}
                    width={Math.max(hoveredBarWidth + 6, bandWidth * 0.72)}
                    height={innerHeight}
                    rx={5}
                    fill="rgb(var(--accent-rgb) / 0.07)"
                  />
                ) : (
                  <>
                    <line
                      x1={xFor(hover)}
                      x2={xFor(hover)}
                      y1={MARGIN.top}
                      y2={MARGIN.top + innerHeight}
                      stroke="var(--line-strong)"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    {hoveredValue !== null ? (
                      <>
                        <circle
                          cx={xFor(hover)}
                          cy={yFor(hoveredValue)}
                          r={8}
                          fill="rgb(var(--accent-rgb) / 0.18)"
                        />
                        <circle
                          cx={xFor(hover)}
                          cy={yFor(hoveredValue)}
                          r={4.5}
                          fill="rgb(var(--accent-rgb))"
                          stroke="var(--surface)"
                          strokeWidth={2}
                        />
                      </>
                    ) : null}
                  </>
                )}
              </g>
            ) : null}

            {/* Pointer capture overlay */}
            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={innerWidth}
              height={innerHeight}
              fill="transparent"
              onPointerMove={handlePointerMove}
              onPointerDown={handlePointerMove}
              onPointerLeave={() => setHover(null)}
              style={{ touchAction: 'pan-y', cursor: 'crosshair' }}
            />
          </svg>

          {hover !== null && hoveredPoint ? (
            <div
              className="chart-tooltip"
              style={{ left: clamp(hoveredX, 76, width - 76), top: tooltipTop }}
            >
              <strong>{fullBucketLabel(hoveredPoint, grain)}</strong>
              <div>
                {trendMetricLabel(metric)}: {formatMetricValue(metric, hoveredValue)}
              </div>
              <div className="text-ink-3">{pluralize(hoveredPoint.count, 'dream')} logged</div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
