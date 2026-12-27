import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  CircleAlert,
  Compass,
  Flame,
  Layers,
  MoonStar,
  NotebookPen,
  Plus,
  Sparkles,
  Star,
  Tag,
} from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { api, errorMessage } from '../lib/api';
import {
  SCALE_DEFINITIONS,
  cn,
  formatMediumDate,
  formatScale,
  pluralize,
  type ScaleDefinition,
} from '../lib/format';
import { DREAM_TYPE_META } from '../lib/dreamMeta';
import type { InsightRange, Insights } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { Heatmap } from '../components/charts/Heatmap';
import { CorrelationMatrix } from '../components/charts/CorrelationMatrix';
import { ScatterPlot } from '../components/charts/ScatterPlot';
import {
  TREND_METRIC_OPTIONS,
  TrendChart,
  type TrendMetric,
} from '../components/charts/TrendChart';

const RANGE_OPTIONS: Array<{ id: InsightRange; label: string }> = [
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: '180', label: '6 months' },
  { id: '365', label: '12 months' },
  { id: 'all', label: 'All time' },
];

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function isInsightRange(value: string | null): value is InsightRange {
  return RANGE_OPTIONS.some((option) => option.id === value);
}

function InsightsSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading insights">
      <div className="grid gap-3">
        <div className="skeleton h-3 w-36" />
        <div className="skeleton h-11 w-56" />
        <div className="skeleton h-4 w-2/3 max-w-md" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="panel h-[124px] p-4">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton mt-4 h-8 w-24" />
            <div className="skeleton mt-3 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="panel h-[390px] p-5">
        <div className="skeleton h-5 w-48" />
        <div className="skeleton mt-5 h-[290px] w-full" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="panel h-[320px] p-5">
          <div className="skeleton h-5 w-40" />
          <div className="skeleton mt-5 h-[220px] w-full" />
        </div>
        <div className="panel h-[320px] p-5">
          <div className="skeleton h-5 w-40" />
          <div className="skeleton mt-5 h-[220px] w-full" />
        </div>
      </div>
    </div>
  );
}

function DistributionBars({
  title,
  description,
  counts,
  def,
}: {
  title: string;
  description: string;
  counts: number[];
  def: ScaleDefinition;
}) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const max = Math.max(1, ...counts);

  return (
    <section className="panel flex flex-col p-5" aria-label={title}>
      <div>
        <h3 className="display text-[1.32rem]">{title}</h3>
        <p className="mt-1 text-[0.77rem] leading-relaxed text-ink-3">{description}</p>
      </div>
      <div className="mt-4 grid flex-1 content-center gap-2.5">
        {[5, 4, 3, 2, 1].map((rating) => {
          const count = counts[rating - 1] ?? 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return (
            <div
              key={rating}
              className="grid grid-cols-[76px_minmax(0,1fr)_58px] items-center gap-2.5"
              title={`${rating} · ${def.values[rating - 1]}: ${pluralize(count, 'dream')} (${pct}%)`}
            >
              <span className="truncate text-right text-[0.73rem] font-semibold text-ink-2">
                {def.values[rating - 1]}
              </span>
              <div className="h-2.5 overflow-hidden rounded-full border border-line bg-field">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-500',
                    rating === 5 || rating === 4
                      ? 'bg-accent'
                      : rating === 3
                        ? 'bg-accent/60'
                        : 'bg-accent/30',
                  )}
                  style={{ width: count > 0 ? `${Math.max(5, (count / max) * 100)}%` : '0%' }}
                />
              </div>
              <span className="text-right text-[0.72rem] font-semibold tabular-nums text-ink-3">
                {count} <span className="text-ink-4">· {pct}%</span>
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ink-4">
        {pluralize(total, 'dream')} rated 1–5
      </p>
    </section>
  );
}

function WeekdayBars({ data }: { data: Insights['weekdayDistribution'] }) {
  const total = data.reduce((sum, day) => sum + day.count, 0);
  const max = Math.max(1, ...data.map((day) => day.count));

  return (
    <div>
      <div className="mb-2.5 flex items-center gap-4 text-[0.71rem] font-semibold text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-accent/30" aria-hidden="true" />
          All dreams
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          Lucid
        </span>
        <span className="ml-auto text-[0.69rem] font-medium text-ink-4">
          {pluralize(total, 'dream')} across the week
        </span>
      </div>
      <div
        className="grid grid-cols-7 gap-1.5 sm:gap-3"
        role="img"
        aria-label={`Dreams by weekday. ${data
          .map(
            (day) =>
              `${WEEKDAY_LABELS[day.weekday]}: ${pluralize(day.count, 'dream')}, ${day.lucidCount} lucid`,
          )
          .join('. ')}.`}
      >
        {data.map((day) => {
          const heightPct = day.count > 0 ? Math.max(4, (day.count / max) * 100) : 0;
          const lucidPct = day.count > 0 ? (day.lucidCount / day.count) * 100 : 0;
          const label = WEEKDAY_LABELS[day.weekday] ?? '';
          return (
            <div
              key={day.weekday}
              className="flex h-[188px] min-w-0 flex-col items-center justify-end gap-1.5"
              title={`${label}: ${pluralize(day.count, 'dream')} · ${day.lucidCount} lucid${
                day.avgMood !== null ? ` · avg mood ${formatScale(day.avgMood, 2)}` : ''
              }`}
            >
              <span className="text-[0.7rem] font-bold tabular-nums text-ink-2">
                {day.count > 0 ? day.count : '·'}
              </span>
              <div className="flex min-h-[112px] w-full flex-1 items-end justify-center">
                <div
                  className="relative w-full max-w-[38px] overflow-hidden rounded-t-[7px] border border-b-0 border-line bg-accent/25 transition-[height] duration-500"
                  style={{ height: `${heightPct}%` }}
                >
                  {day.lucidCount > 0 ? (
                    <div
                      className="absolute inset-x-0 top-0 bg-accent"
                      style={{ height: `${lucidPct}%` }}
                    />
                  ) : null}
                </div>
              </div>
              <span className="border-t border-line pt-1.5 text-[0.72rem] font-bold text-ink-2">
                {label}
              </span>
              <span className="text-[0.66rem] font-semibold tabular-nums text-ink-4">
                {day.avgMood !== null ? `mood ${formatScale(day.avgMood, 1)}` : '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InsightsPage() {
  useDocumentTitle('Insights');
  const [searchParams, setSearchParams] = useSearchParams();
  const rangeParam = searchParams.get('range');
  const range: InsightRange = isInsightRange(rangeParam) ? rangeParam : '90';

  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('avgMood');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<{ insights: Insights }>(`/api/insights?range=${range}`, { signal: controller.signal })
      .then((response) => setData(response.insights))
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setError(errorMessage(caught, 'Could not load your insights.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [range, reloadKey]);

  function setRange(next: InsightRange) {
    if (next === range) return;
    const params = new URLSearchParams(searchParams);
    if (next === '90') params.delete('range');
    else params.set('range', next);
    setSearchParams(params, { replace: true });
  }

  const notes = useMemo(() => {
    if (!data) return null;
    const week = data.weekdayDistribution;
    const busiest = [...week].sort((a, b) => b.count - a.count)[0];
    const happiest = [...week]
      .filter((day) => day.count > 0 && day.avgMood !== null)
      .sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0))[0];
    const mostLucid = [...week].sort((a, b) => b.lucidCount - a.lucidCount)[0];
    const brightest = [...week]
      .filter((day) => day.count > 0)
      .sort((a, b) => b.count - a.count || (b.lucidCount ?? 0) - (a.lucidCount ?? 0))[0];
    return { busiest, happiest, mostLucid, brightest };
  }, [data]);

  if (loading && !data) return <InsightsSkeleton />;

  if (error && !data) {
    return (
      <div className="panel mx-auto mt-8 grid max-w-lg place-items-center gap-3 p-8 text-center">
        <div className="empty-orb">
          <CircleAlert size={24} aria-hidden="true" />
        </div>
        <h1 className="display text-[1.6rem]">Insights couldn’t be drawn</h1>
        <p className="lede text-[0.88rem]">{error}</p>
        <button type="button" className="btn btn-secondary mt-2" onClick={() => setReloadKey((key) => key + 1)}>
          Try again
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { summary, averages, lucid, topTags, typeDistribution, trend } = data;
  const rangeLabel = RANGE_OPTIONS.find((option) => option.id === data.range)?.label ?? '90 days';
  const hasAnyDreams = summary.allTimeCount > 0;
  const rangeEmpty = summary.count === 0;
  const typeTotal = typeDistribution.reduce((sum, item) => sum + item.count, 0);
  const maxTypeCount = Math.max(1, ...typeDistribution.map((item) => item.count));
  const maxTagCount = Math.max(1, ...topTags.map((item) => item.count));

  const grainNote =
    data.range === '30'
      ? 'Daily averages for the last 30 days.'
      : data.range === '90'
        ? 'Weekly averages, grouped from Monday, for the last 90 days.'
        : data.range === '180'
          ? 'Monthly averages over the last six months.'
          : data.range === '365'
            ? 'Monthly averages over the last twelve months.'
            : 'Monthly averages across your whole journal.';

  const statTiles = [
    {
      label: 'Dreams in view',
      value: String(summary.count),
      note:
        data.range === 'all'
          ? `${pluralize(summary.activeDays, 'active day')} on record`
          : `${pluralize(summary.allTimeCount, 'dream')} all time`,
      icon: NotebookPen,
    },
    {
      label: 'Average mood',
      value: averages.mood === null ? '—' : formatScale(averages.mood, 2),
      suffix: averages.mood === null ? undefined : '/ 5',
      note:
        averages.sleepQuality === null
          ? 'No dreams in this range'
          : `Sleep quality averages ${formatScale(averages.sleepQuality, 2)} / 5`,
      icon: Sparkles,
    },
    {
      label: 'Lucid rate',
      value: `${formatScale(lucid.rate, 1)}%`,
      note: `${lucid.count} lucid of ${pluralize(summary.count, 'dream')}`,
      icon: Compass,
    },
    {
      label: 'Current streak',
      value: String(summary.currentStreak),
      suffix: summary.currentStreak === 1 ? 'day' : 'days',
      note:
        summary.longestStreak > 0
          ? `Longest streak: ${pluralize(summary.longestStreak, 'day')}`
          : 'No streak yet',
      icon: Flame,
    },
  ];

  return (
    <div className={cn('transition-opacity', loading && 'opacity-70')} aria-busy={loading}>
      <PageHeader
        eyebrow="Patterns over time"
        title="Insights"
        description="Gentle patterns from your own dreams — how you’ve been sleeping, feeling and noticing."
        actions={
          <div className="segmented max-w-full overflow-x-auto" role="group" aria-label="Insights range">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={range === option.id}
                onClick={() => setRange(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      />

      <p className="-mt-4 mb-6 text-[0.76rem] font-medium text-ink-3">
        Showing{' '}
        <span className="font-semibold text-ink-2">
          {data.from ? `${formatMediumDate(data.from)} – ${formatMediumDate(data.to)}` : `all time up to ${formatMediumDate(data.to)}`}
        </span>{' '}
        · {rangeLabel}
      </p>

      {!hasAnyDreams ? (
        <div className="panel grid place-items-center gap-3 p-12 text-center">
          <div className="empty-orb">
            <MoonStar size={26} strokeWidth={1.6} aria-hidden="true" />
          </div>
          <h2 className="display text-[1.7rem]">Your patterns will appear here</h2>
          <p className="lede max-w-md text-[0.88rem]">
            Log a few dreams with their ratings and Dreal will start drawing out your trends, streaks,
            lucid moments and the things that move together.
          </p>
          <Link to="/journal/new" className="btn btn-primary mt-2">
            <Plus size={16} aria-hidden="true" />
            Record your first dream
          </Link>
        </div>
      ) : (
        <div className="grid gap-6">
          {rangeEmpty ? (
            <div className="callout callout-accent flex-wrap items-center">
              <CircleAlert size={16} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="flex-1">
                No dreams fall inside this {rangeLabel.toLowerCase()} window. Your all-time journal still
                has {pluralize(summary.allTimeCount, 'dream')}.
              </span>
              <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={() => setRange('all')}>
                Show all time
              </button>
            </div>
          ) : null}

          {/* Key figures */}
          <section aria-label="Key figures" className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {statTiles.map((tile, index) => {
                const Icon = tile.icon;
                return (
                  <div
                    key={tile.label}
                    className="panel stat-card rise-in"
                    style={{ animationDelay: `${index * 40}ms` }}
                  >
                    <span className="stat-icon" aria-hidden="true">
                      <Icon size={16} strokeWidth={1.9} />
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-3">
                      {tile.label}
                    </span>
                    <span className="flex flex-wrap items-baseline gap-1.5">
                      <span className="stat-value">{tile.value}</span>
                      {tile.suffix ? (
                        <span className="text-[0.8rem] font-semibold text-ink-3">{tile.suffix}</span>
                      ) : null}
                    </span>
                    <span className="text-[0.75rem] leading-snug text-ink-3">{tile.note}</span>
                  </div>
                );
              })}
            </div>

            <div className="panel flex flex-wrap items-center gap-x-6 gap-y-2.5 px-4 py-3 text-[0.76rem] text-ink-3 sm:px-5">
              <span className="inline-flex items-center gap-2">
                <Activity size={14} className="text-accent" aria-hidden="true" />
                <span className="font-semibold text-ink-2">{summary.activeDays}</span> active{' '}
                {summary.activeDays === 1 ? 'day' : 'days'}
              </span>
              <span className="inline-flex items-center gap-2">
                <BookOpen size={14} className="text-accent" aria-hidden="true" />
                <span className="font-semibold text-ink-2">{summary.totalWords.toLocaleString('en-US')}</span>{' '}
                words written
              </span>
              <span className="inline-flex items-center gap-2">
                <Layers size={14} className="text-accent" aria-hidden="true" />
                <span className="font-semibold text-ink-2">{summary.avgWordsPerDream}</span> words per dream
              </span>
              <span className="inline-flex items-center gap-2">
                <Star size={14} className="text-warn" aria-hidden="true" />
                <span className="font-semibold text-ink-2">{summary.favoriteCount}</span>{' '}
                {summary.favoriteCount === 1 ? 'favorite' : 'favorites'}
              </span>
            </div>
          </section>

          {/* Trend */}
          <section className="panel p-5 sm:p-6" aria-labelledby="trend-title">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-xl">
                <p className="eyebrow">The long view</p>
                <h2 id="trend-title" className="display mt-1 text-[1.65rem]">
                  Your nights over time
                </h2>
                <p className="mt-1.5 text-[0.82rem] leading-relaxed text-ink-3">
                  {grainNote} Lines connect buckets that have entries — quiet gaps stay quiet.
                </p>
              </div>
              <div
                className="flex flex-wrap gap-1 lg:max-w-[430px] lg:justify-end"
                role="group"
                aria-label="Trend metric"
              >
                {TREND_METRIC_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="metric-tab"
                    aria-pressed={trendMetric === option.id}
                    onClick={() => setTrendMetric(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-5">
              <TrendChart points={trend} range={data.range} metric={trendMetric} height={286} />
            </div>
          </section>

          {/* Averages + type mix */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <section className="panel p-5 sm:p-6" aria-labelledby="averages-title">
              <p className="eyebrow">In this window</p>
              <h2 id="averages-title" className="display mt-1 text-[1.55rem]">
                Average ratings
              </h2>
              <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink-3">
                Where your nights have settled on each 1–5 scale.
              </p>

              <div className="mt-5 grid gap-3.5">
                {(
                  [
                    ['Mood', averages.mood],
                    ['Sleep quality', averages.sleepQuality],
                    ['Dream clarity', averages.clarity],
                    ['Realism', averages.realism],
                    ['Dream awareness', averages.awareness],
                    ['Recall', averages.recall],
                  ] as Array<[string, number | null]>
                ).map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[118px_minmax(0,1fr)_44px] items-center gap-3">
                    <span className="text-[0.79rem] font-semibold text-ink-2">{label}</span>
                    <div className="h-2.5 overflow-hidden rounded-full border border-line bg-field">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-500"
                        style={{ width: value === null ? '0%' : `${(value / 5) * 100}%` }}
                      />
                    </div>
                    <span className="text-right text-[0.79rem] font-bold tabular-nums text-ink">
                      {value === null ? '—' : formatScale(value, 2)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
                <div>
                  <div className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-4">
                    Avg sleep
                  </div>
                  <div className="mt-0.5 text-[1.05rem] font-bold tabular-nums text-ink">
                    {averages.sleepHours === null ? '—' : `${formatScale(averages.sleepHours, 1)} h`}
                  </div>
                </div>
                <div>
                  <div className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-4">
                    Avg lucidity
                  </div>
                  <div className="mt-0.5 text-[1.05rem] font-bold tabular-nums text-ink">
                    {averages.lucidity === null ? '—' : `${formatScale(averages.lucidity, 2)} / 5`}
                  </div>
                </div>
                <div>
                  <div className="text-[0.66rem] font-bold uppercase tracking-[0.12em] text-ink-4">
                    Avg control
                  </div>
                  <div className="mt-0.5 text-[1.05rem] font-bold tabular-nums text-ink">
                    {averages.control === null ? '—' : `${formatScale(averages.control, 2)} / 5`}
                  </div>
                </div>
              </div>
            </section>

            <section className="panel p-5 sm:p-6" aria-labelledby="types-title">
              <p className="eyebrow">Flavours of night</p>
              <h2 id="types-title" className="display mt-1 text-[1.55rem]">
                Dream type mix
              </h2>
              <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink-3">
                A dream can carry several types, so shares can add up to more than {summary.count}.
              </p>

              {typeDistribution.length === 0 ? (
                <p className="mt-6 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[0.82rem] text-ink-3">
                  No typed dreams in this window yet.
                </p>
              ) : (
                <ul className="mt-5 grid gap-3">
                  {typeDistribution.map((item) => {
                    const meta = DREAM_TYPE_META[item.type];
                    const Icon = meta.icon;
                    const pct = summary.count > 0 ? Math.round((item.count / summary.count) * 100) : 0;
                    const typePct = typeTotal > 0 ? Math.round((item.count / typeTotal) * 100) : 0;
                    return (
                      <li
                        key={item.type}
                        className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3"
                        title={`${meta.label}: ${pluralize(item.count, 'dream')} (${pct}% of dreams)`}
                      >
                        <span className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-field">
                          <Icon size={14} className={meta.tone} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[0.79rem] font-semibold text-ink-2">
                              {meta.label}
                            </span>
                            <span className="text-[0.68rem] font-semibold tabular-nums text-ink-4">
                              {pct}% of dreams
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-field">
                            <div
                              className="h-full rounded-full bg-accent/75 transition-[width] duration-500"
                              style={{ width: `${Math.max(4, (item.count / maxTypeCount) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <span className="w-8 text-right text-[0.8rem] font-bold tabular-nums text-ink">
                          {item.count}
                        </span>
                        <span className="sr-only">{typePct}% of all type tags</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Distributions */}
          <div className="grid gap-5 md:grid-cols-3">
            <DistributionBars
              title="Mood spread"
              description="Which moods your dreams land on most often."
              counts={data.moodDistribution}
              def={SCALE_DEFINITIONS.mood}
            />
            <DistributionBars
              title="Sleep quality"
              description="How rested the nights behind your dreams felt."
              counts={data.sleepQualityDistribution}
              def={SCALE_DEFINITIONS.sleepQuality}
            />
            <DistributionBars
              title="Dream recall"
              description="How much of each dream stayed with you."
              counts={data.recallDistribution}
              def={SCALE_DEFINITIONS.recall}
            />
          </div>

          {/* Weekday rhythm */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <section className="panel p-5 sm:p-6" aria-labelledby="weekday-title">
              <p className="eyebrow">Weekly rhythm</p>
              <h2 id="weekday-title" className="display mt-1 text-[1.55rem]">
                Which nights hold your dreams?
              </h2>
              <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink-3">
                Dream counts by the night they belong to, with lucid dreams highlighted.
              </p>
              <div className="mt-5 overflow-x-auto">
                <div className="min-w-[430px]">
                  <WeekdayBars data={data.weekdayDistribution} />
                </div>
              </div>
            </section>

            <section className="panel p-5 sm:p-6" aria-labelledby="week-notes-title">
              <p className="eyebrow">Reading the week</p>
              <h2 id="week-notes-title" className="display mt-1 text-[1.55rem]">
                Small observations
              </h2>
              {rangeEmpty || !notes ? (
                <p className="mt-5 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[0.82rem] text-ink-3">
                  Log a dream in this window to see weekday notes.
                </p>
              ) : (
                <ul className="mt-5 grid gap-3">
                  <li className="rounded-xl border border-line bg-field p-3.5">
                    <div className="text-[0.67rem] font-bold uppercase tracking-[0.13em] text-ink-4">
                      Busiest night
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-3">
                      <span className="display text-[1.3rem]">
                        {notes.busiest && notes.busiest.count > 0
                          ? WEEKDAY_LABELS[notes.busiest.weekday]
                          : '—'}
                      </span>
                      <span className="text-[0.75rem] font-semibold tabular-nums text-ink-3">
                        {notes.busiest ? pluralize(notes.busiest.count, 'dream') : 'No dreams yet'}
                      </span>
                    </div>
                  </li>
                  <li className="rounded-xl border border-line bg-field p-3.5">
                    <div className="text-[0.67rem] font-bold uppercase tracking-[0.13em] text-ink-4">
                      Brightest mood
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-3">
                      <span className="display text-[1.3rem]">
                        {notes.happiest ? WEEKDAY_LABELS[notes.happiest.weekday] : '—'}
                      </span>
                      <span className="text-[0.75rem] font-semibold tabular-nums text-ink-3">
                        {notes.happiest?.avgMood !== null && notes.happiest?.avgMood !== undefined
                          ? `avg mood ${formatScale(notes.happiest.avgMood, 2)}`
                          : 'Not enough data'}
                      </span>
                    </div>
                  </li>
                  <li className="rounded-xl border border-line bg-field p-3.5">
                    <div className="text-[0.67rem] font-bold uppercase tracking-[0.13em] text-ink-4">
                      Most lucid nights
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-3">
                      <span className="display text-[1.3rem]">
                        {notes.mostLucid && notes.mostLucid.lucidCount > 0
                          ? WEEKDAY_LABELS[notes.mostLucid.weekday]
                          : '—'}
                      </span>
                      <span className="text-[0.75rem] font-semibold tabular-nums text-ink-3">
                        {notes.mostLucid && notes.mostLucid.lucidCount > 0
                          ? pluralize(notes.mostLucid.lucidCount, 'lucid dream')
                          : 'None in this range'}
                      </span>
                    </div>
                  </li>
                </ul>
              )}
            </section>
          </div>

          {/* Heatmap */}
          <section className="panel p-5 sm:p-6" aria-labelledby="heatmap-title">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="eyebrow">A year of nights</p>
                <h2 id="heatmap-title" className="display mt-1 text-[1.55rem]">
                  Your dream calendar
                </h2>
                <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink-3">
                  Each square is a day. Darker squares hold more dreams.
                </p>
              </div>
              <span className="text-[0.7rem] font-medium text-ink-4">
                Always shows the last 12 months
              </span>
            </div>
            <div className="mt-5">
              <Heatmap days={data.heatmap} />
            </div>
          </section>

          {/* Lucid + tags */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="panel p-5 sm:p-6" aria-labelledby="lucid-title">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="eyebrow !text-accent">Lucid dreaming</p>
                  <h2 id="lucid-title" className="display mt-1 text-[1.55rem]">
                    Nights you knew
                  </h2>
                </div>
                <span className="grid h-9 w-9 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
                  <Compass size={17} aria-hidden="true" />
                </span>
              </div>

              {lucid.count === 0 ? (
                <p className="mt-5 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[0.82rem] leading-relaxed text-ink-3">
                  No lucid dreams in this window. Reality checks during the day — counting fingers,
                  re-reading text — can help you notice one at night.
                </p>
              ) : (
                <>
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-line bg-field p-3">
                      <div className="stat-value !text-[1.65rem]">{formatScale(lucid.rate, 1)}%</div>
                      <div className="mt-1 text-[0.68rem] font-semibold text-ink-3">Lucid rate</div>
                    </div>
                    <div className="rounded-xl border border-line bg-field p-3">
                      <div className="stat-value !text-[1.65rem]">{lucid.count}</div>
                      <div className="mt-1 text-[0.68rem] font-semibold text-ink-3">Lucid dreams</div>
                    </div>
                    <div className="rounded-xl border border-line bg-field p-3">
                      <div className="stat-value !text-[1.65rem]">{formatScale(lucid.avgLucidity, 2)}</div>
                      <div className="mt-1 text-[0.68rem] font-semibold text-ink-3">Avg lucidity</div>
                    </div>
                    <div className="rounded-xl border border-line bg-field p-3">
                      <div className="stat-value !text-[1.65rem]">{formatScale(lucid.avgControl, 2)}</div>
                      <div className="mt-1 text-[0.68rem] font-semibold text-ink-3">Avg control</div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.77rem] text-ink-3">
                    <span>
                      Avg awareness in lucid dreams:{' '}
                      <strong className="font-bold text-ink">{formatScale(lucid.avgAwareness, 2)} / 5</strong>
                    </span>
                  </div>

                  <div className="mt-5 border-t border-line pt-4">
                    <h3 className="mb-2.5 text-[0.7rem] font-bold uppercase tracking-[0.13em] text-ink-4">
                      Reality checks you use
                    </h3>
                    {lucid.topRealityChecks.length === 0 ? (
                      <p className="text-[0.79rem] text-ink-3">
                        None recorded yet. Add one when you log your next lucid dream.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {lucid.topRealityChecks.map((check) => (
                          <span
                            key={check.name}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-field px-2.5 py-1.5 text-[0.76rem] font-semibold text-ink-2"
                          >
                            {check.name}
                            <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[0.66rem] font-bold tabular-nums text-accent">
                              {check.count}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>

            <section className="panel p-5 sm:p-6" aria-labelledby="tags-title">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Recurring threads</p>
                  <h2 id="tags-title" className="display mt-1 text-[1.55rem]">
                    Top tags
                  </h2>
                </div>
                <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-surface-2 text-ink-2">
                  <Tag size={16} aria-hidden="true" />
                </span>
              </div>

              {topTags.length === 0 ? (
                <p className="mt-5 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[0.82rem] leading-relaxed text-ink-3">
                  No tags in this window yet. Add a few to your dreams to see which people, places and
                  feelings keep returning.
                </p>
              ) : (
                <ol className="mt-5 grid gap-2.5">
                  {topTags.slice(0, 8).map((tag, index) => (
                    <li key={tag.name} className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-2.5">
                      <span className="text-[0.7rem] font-bold tabular-nums text-ink-4">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/journal?tag=${encodeURIComponent(tag.name)}`}
                            className="truncate text-[0.81rem] font-bold text-ink transition-colors hover:text-accent"
                            title={`See dreams tagged #${tag.name}`}
                          >
                            <span className="text-ink-4">#</span>
                            {tag.name}
                          </Link>
                          <span className="shrink-0 text-[0.68rem] font-semibold tabular-nums text-ink-4">
                            avg mood {formatScale(tag.avgMood, 1)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-field">
                          <div
                            className="h-full rounded-full bg-accent/75 transition-[width] duration-500"
                            style={{ width: `${Math.max(5, (tag.count / maxTagCount) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <span className="w-7 text-right text-[0.78rem] font-bold tabular-nums text-ink">
                        {tag.count}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          {/* Correlations */}
          <section className="panel p-5 sm:p-6" aria-labelledby="correlations-title">
            <div className="max-w-2xl">
              <p className="eyebrow">What moves together</p>
              <h2 id="correlations-title" className="display mt-1 text-[1.65rem]">
                Correlations between ratings
              </h2>
              <p className="mt-1.5 text-[0.82rem] leading-relaxed text-ink-3">
                Pearson’s r compares two ratings across all your dreams in this window. Blue means they
                rise together; rose means one tends to rise as the other dips.
              </p>
            </div>
            <div className="mt-6">
              <CorrelationMatrix
                metrics={data.correlations.metrics}
                matrix={data.correlations.matrix}
                highlights={data.correlations.highlights}
              />
            </div>
          </section>

          {/* Scatter */}
          <section className="panel p-5 sm:p-6" aria-labelledby="scatter-title">
            <div className="max-w-2xl">
              <p className="eyebrow">One dream, one dot</p>
              <h2 id="scatter-title" className="display mt-1 text-[1.65rem]">
                See the shape of a relationship
              </h2>
              <p className="mt-1.5 text-[0.82rem] leading-relaxed text-ink-3">
                Pick any two metrics to plot your dreams against each other. A dashed line shows the
                overall direction when there are enough pairs.
              </p>
            </div>
            <div className="mt-5">
              <ScatterPlot points={data.scatter} />
            </div>
          </section>

          <p className="px-1 text-center text-[0.72rem] leading-relaxed text-ink-4">
            Insights are calculated only from your own dreams in the selected window. Correlations are
            patterns to reflect on, not diagnoses.
          </p>
        </div>
      )}
    </div>
  );
}
