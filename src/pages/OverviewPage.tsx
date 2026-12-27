import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChartSpline,
  CircleAlert,
  Compass,
  Flame,
  MoonStar,
  NotebookPen,
  Plus,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { api, errorMessage } from '../lib/api';
import { dateParts, formatScale, greetingFor, pluralize, todayLongLabel } from '../lib/format';
import type { DreamListResponse, Insights, SharedListResponse } from '../lib/types';
import { Avatar } from '../components/Avatar';
import { DotScale } from '../components/ui/DotScale';
import { TypeBadge } from '../components/ui/TypeBadge';
import { TrendChart } from '../components/charts/TrendChart';

interface OverviewData {
  recent: DreamListResponse;
  insights: Insights;
  shared: SharedListResponse;
}

function OverviewSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading overview">
      <div className="grid gap-3">
        <div className="skeleton h-3 w-40" />
        <div className="skeleton h-12 w-2/3 max-w-lg" />
        <div className="skeleton h-4 w-1/2 max-w-md" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="panel h-[124px] p-4">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton mt-4 h-8 w-24" />
            <div className="skeleton mt-3 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="panel h-[420px] p-5">
          <div className="skeleton h-4 w-32" />
          <div className="skeleton mt-4 h-[320px] w-full" />
        </div>
        <div className="grid gap-5">
          <div className="panel h-[200px] p-5">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton mt-4 h-[120px] w-full" />
          </div>
          <div className="panel h-[200px] p-5">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton mt-4 h-[120px] w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function OverviewPage() {
  useDocumentTitle(null);
  const { user, meta } = useAuth();
  const multiUser = meta?.multiUser ?? false;
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    Promise.all([
      api<DreamListResponse>('/api/dreams?sort=new&page=1&pageSize=5', { signal: controller.signal }),
      api<{ insights: Insights }>('/api/insights?range=30', { signal: controller.signal }),
      api<SharedListResponse>('/api/shared?sort=new&page=1&pageSize=3', { signal: controller.signal }),
    ])
      .then(([recent, insights, shared]) => {
        setData({ recent, insights: insights.insights, shared });
      })
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setError(errorMessage(caught, 'Could not load your overview.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  if (loading && !data) return <OverviewSkeleton />;

  if (error && !data) {
    return (
      <div className="panel mx-auto mt-8 grid max-w-lg place-items-center gap-3 p-8 text-center">
        <div className="empty-orb">
          <CircleAlert size={24} aria-hidden="true" />
        </div>
        <h1 className="display text-[1.6rem]">The night sky is cloudy</h1>
        <p className="lede text-[0.88rem]">{error}</p>
        <button type="button" className="btn btn-secondary mt-2" onClick={() => setReloadKey((key) => key + 1)}>
          Try again
        </button>
      </div>
    );
  }

  if (!data || !user) return null;

  const { recent, insights, shared } = data;
  const { summary, averages, lucid } = insights;
  const firstName = user.displayName.trim().split(/\s+/)[0] || user.displayName;
  const greeting = greetingFor();
  const hasDreams = summary.allTimeCount > 0;

  const stats = [
    {
      label: 'Dreams recorded',
      value: String(summary.allTimeCount),
      icon: NotebookPen,
      note: summary.count > 0 ? `${pluralize(summary.count, 'dream')} in the last 30 nights` : 'Start with tonight',
    },
    {
      label: 'Current streak',
      value: String(summary.currentStreak),
      suffix: summary.currentStreak === 1 ? 'day' : 'days',
      icon: Flame,
      note: summary.longestStreak > 0 ? `Longest streak: ${pluralize(summary.longestStreak, 'day')}` : 'Log a dream to begin',
    },
    {
      label: 'Average mood',
      value: averages.mood === null ? '—' : formatScale(averages.mood, 2),
      suffix: averages.mood === null ? undefined : '/ 5',
      icon: Sparkles,
      note:
        averages.sleepQuality === null
          ? 'No ratings yet'
          : `Sleep quality averages ${formatScale(averages.sleepQuality, 2)} / 5`,
    },
    {
      label: 'Lucid rate',
      value: `${formatScale(summary.lucidRate, 0)}%`,
      icon: Compass,
      note: `Across the last ${pluralize(summary.count, 'dream')}`,
    },
  ];

  return (
    <div className="grid gap-7">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div className="min-w-0 max-w-2xl">
          <p className="eyebrow eyebrow-dot mb-3">{todayLongLabel()}</p>
          <h1 className="display text-balance text-[2.35rem] leading-[1.04] sm:text-[3rem]">
            {greeting}, {firstName}.
          </h1>
          <p className="lede mt-3 max-w-xl">
            {hasDreams
              ? 'A quiet look at what your nights have been holding lately. Pick up a thread or begin a new entry.'
              : 'Your journal is a blank sky. Record the first dream you remember — even a fragment is worth keeping.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/insights" className="btn btn-secondary">
            <ChartSpline size={16} aria-hidden="true" />
            Explore insights
          </Link>
          <Link to="/journal/new" className="btn btn-primary">
            <Plus size={17} aria-hidden="true" />
            New dream
          </Link>
        </div>
      </header>

      <section aria-label="Journal at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="panel stat-card rise-in"
              style={{ animationDelay: `${index * 45}ms` }}
            >
              <span className="stat-icon" aria-hidden="true">
                <Icon size={16} strokeWidth={1.9} />
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-3">{stat.label}</span>
              <span className="flex items-baseline gap-1.5">
                <span className="stat-value">{stat.value}</span>
                {stat.suffix ? (
                  <span className="text-[0.8rem] font-semibold text-ink-3">{stat.suffix}</span>
                ) : null}
              </span>
              <span className="text-[0.75rem] leading-snug text-ink-3">{stat.note}</span>
            </div>
          );
        })}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Recent dreams */}
        <section className="panel overflow-hidden" aria-label="Recent dreams">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <p className="eyebrow">From your journal</p>
              <h2 className="display mt-1 text-[1.55rem]">Recent dreams</h2>
            </div>
            {hasDreams ? (
              <Link to="/journal" className="btn btn-ghost btn-sm">
                View all
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : null}
          </div>

          {recent.items.length === 0 ? (
            <div className="grid place-items-center gap-4 px-6 py-12 text-center">
              <div className="empty-orb">
                <MoonStar size={26} strokeWidth={1.6} aria-hidden="true" />
              </div>
              <div className="max-w-sm">
                <h3 className="display text-[1.45rem]">Nothing written yet</h3>
                <p className="mt-1.5 text-[0.86rem] leading-relaxed text-ink-3">
                  Begin with whatever stayed with you — a place, an image, a feeling. Even a few lines help
                  recall grow.
                </p>
              </div>
              <Link to="/journal/new" className="btn btn-primary">
                <Plus size={16} aria-hidden="true" />
                Record your first dream
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {recent.items.map((dream) => {
                const parts = dateParts(dream.dreamDate);
                return (
                  <li key={dream.id}>
                    <Link
                      to={`/journal/${dream.id}`}
                      className="group flex items-start gap-3.5 px-4 py-4 transition-colors hover:bg-surface-2 sm:gap-4 sm:px-6"
                    >
                      <span className="date-tile">
                        <span className="date-tile-month">{parts.month}</span>
                        <span className="date-tile-day">{parts.day}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="display text-[1.22rem] leading-tight transition-colors group-hover:text-accent">
                            {dream.title}
                          </span>
                          {dream.favorite ? (
                            <Star size={13} className="fill-warn text-warn" aria-label="Favorite" />
                          ) : null}
                        </span>
                        {dream.excerpt ? (
                          <span className="mt-1 line-clamp-2 block text-[0.82rem] leading-relaxed text-ink-3">
                            {dream.excerpt}
                          </span>
                        ) : null}
                        <span className="mt-2 flex flex-wrap items-center gap-1.5">
                          {dream.types.slice(0, 2).map((type) => (
                            <TypeBadge key={type} type={type} />
                          ))}
                          <span className="ml-0.5 inline-flex items-center gap-1.5 text-[0.72rem] text-ink-3">
                            <DotScale value={dream.mood} label="Mood" />
                            <span>mood</span>
                          </span>
                        </span>
                      </span>
                      <ArrowRight
                        size={16}
                        className="mt-2 hidden shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-accent sm:block"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Side column */}
        <div className="grid gap-5">
          <section className="panel p-5" aria-label="Mood over the last 30 nights">
            <div className="mb-1 flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Last 30 nights</p>
                <h2 className="display mt-1 text-[1.4rem]">Mood drift</h2>
              </div>
              <span className="badge badge-accent tabular-nums">
                {averages.mood === null ? 'No data' : `avg ${formatScale(averages.mood, 2)} / 5`}
              </span>
            </div>
            <TrendChart points={insights.trend} range="30" metric="avgMood" height={182} />
          </section>

          <section className="panel overflow-hidden" aria-label="Lucid dreaming snapshot">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg border border-accent/20 bg-accent/10 text-accent">
                  <Compass size={14} aria-hidden="true" />
                </span>
                <h2 className="text-[0.86rem] font-bold text-ink">Lucid snapshot</h2>
              </div>
              <span className="text-[0.72rem] font-semibold text-ink-3">last 30 days</span>
            </div>
            {lucid.count === 0 ? (
              <p className="px-5 py-4 text-[0.82rem] leading-relaxed text-ink-3">
                No lucid dreams in this window yet. Reality checks during the day can make lucidity more
                likely at night.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-3 px-5 py-4">
                <div>
                  <div className="stat-value !text-[1.65rem]">{formatScale(lucid.rate, 0)}%</div>
                  <div className="mt-1 text-[0.7rem] font-semibold text-ink-3">
                    {lucid.count} of {summary.count} dreams
                  </div>
                </div>
                <div>
                  <div className="stat-value !text-[1.65rem]">{formatScale(lucid.avgLucidity, 2)}</div>
                  <div className="mt-1 text-[0.7rem] font-semibold text-ink-3">Avg lucidity</div>
                </div>
                <div>
                  <div className="stat-value !text-[1.65rem]">{formatScale(lucid.avgControl, 2)}</div>
                  <div className="mt-1 text-[0.7rem] font-semibold text-ink-3">Avg control</div>
                </div>
              </div>
            )}
          </section>

          {multiUser ? (
            <section className="panel overflow-hidden" aria-label="Dreams shared with you">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-2 text-ink-2">
                    <Users size={14} aria-hidden="true" />
                  </span>
                  <h2 className="text-[0.86rem] font-bold text-ink">Shared with you</h2>
                </div>
                {shared.total > 0 ? (
                  <Link to="/shared" className="link text-[0.76rem]">
                    See all
                  </Link>
                ) : null}
              </div>
              {shared.items.length === 0 ? (
                <p className="px-5 py-4 text-[0.82rem] leading-relaxed text-ink-3">
                  When someone shares a dream with you, it will appear here.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {shared.items.map((dream) => (
                    <li key={dream.id}>
                      <Link
                        to={`/journal/${dream.id}`}
                        className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2"
                      >
                        <Avatar name={dream.owner.displayName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.83rem] font-bold text-ink transition-colors group-hover:text-accent">
                            {dream.title}
                          </span>
                          <span className="mt-0.5 block truncate text-[0.71rem] text-ink-3">
                            {dream.owner.displayName} · {partsLabel(dream.dreamDate)}
                          </span>
                        </span>
                        <ArrowRight size={14} className="shrink-0 text-ink-4" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function partsLabel(iso: string): string {
  const parts = dateParts(iso);
  return `${parts.month} ${parts.day}`;
}
