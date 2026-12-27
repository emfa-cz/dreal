import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ListFilter,
  NotebookPen,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useToast } from '../contexts/ToastContext';
import { api, errorMessage } from '../lib/api';
import { cn, pluralize } from '../lib/format';
import { DREAM_TYPE_META, DREAM_TYPE_ORDER } from '../lib/dreamMeta';
import type { DreamListResponse, DreamListItem, DreamSort, DreamType } from '../lib/types';
import { DreamCard } from '../components/DreamCard';
import { PageHeader } from '../components/PageHeader';

const PAGE_SIZE = 12;
const SORT_OPTIONS: Array<{ value: DreamSort; label: string }> = [
  { value: 'new', label: 'Newest first' },
  { value: 'old', label: 'Oldest first' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'mood', label: 'Highest mood' },
  { value: 'clarity', label: 'Clearest dreams' },
];
const SORTS = new Set<DreamSort>(['new', 'old', 'title', 'mood', 'clarity']);

function parseSort(value: string | null): DreamSort {
  return value && SORTS.has(value as DreamSort) ? (value as DreamSort) : 'new';
}

function parseTypes(value: string | null): DreamType[] {
  if (!value) return [];
  const selected = new Set(value.split(','));
  return DREAM_TYPE_ORDER.filter((type) => selected.has(type));
}

function JournalSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((item) => (
        <div key={item} className="panel grid min-h-[250px] gap-3 p-5">
          <div className="skeleton h-3 w-28" />
          <div className="skeleton h-6 w-3/4" />
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-5/6" />
          <div className="mt-auto flex gap-2">
            <div className="skeleton h-6 w-20" />
            <div className="skeleton h-6 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function JournalPage() {
  useDocumentTitle('My dreams');
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const qParam = searchParams.get('q') ?? '';
  const typeParam = searchParams.get('types') ?? '';
  const tag = searchParams.get('tag') ?? '';
  const favorite = searchParams.get('favorite') === 'true';
  const sort = parseSort(searchParams.get('sort'));
  const pageRaw = Number(searchParams.get('page') ?? '1');
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const selectedTypes = useMemo(() => parseTypes(typeParam), [typeParam]);

  const [searchInput, setSearchInput] = useState(qParam);
  const debouncedSearch = useDebouncedValue(searchInput, 320);
  const [data, setData] = useState<DreamListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const mutateParams = useCallback(
    (updater: (params: URLSearchParams) => void, replace = false) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          updater(next);
          return next;
        },
        { replace },
      );
    },
    [setSearchParams],
  );

  // Keep the search box in sync when the URL changes from elsewhere (back/forward, clear).
  useEffect(() => {
    setSearchInput((current) => (current.trim() === qParam ? current : qParam));
  }, [qParam]);

  useEffect(() => {
    const normalized = debouncedSearch.trim();
    if (normalized === qParam) return;
    mutateParams((params) => {
      if (normalized) params.set('q', normalized);
      else params.delete('q');
      params.delete('page');
    }, true);
  }, [debouncedSearch, qParam, mutateParams]);

  // Fetch list for current URL filters.
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (qParam) query.set('q', qParam);
    if (selectedTypes.length > 0) query.set('types', selectedTypes.join(','));
    if (tag) query.set('tag', tag);
    if (favorite) query.set('favorite', 'true');
    query.set('sort', sort);
    query.set('page', String(page));
    query.set('pageSize', String(PAGE_SIZE));

    setLoading(true);
    setError(null);
    api<DreamListResponse>(`/api/dreams?${query.toString()}`, { signal: controller.signal })
      .then((response) => {
        setData(response);
        if (response.items.length === 0 && response.total > 0 && page > 1) {
          const lastPage = Math.max(1, Math.ceil(response.total / response.pageSize));
          mutateParams((params) => {
            if (lastPage <= 1) params.delete('page');
            else params.set('page', String(lastPage));
          }, true);
        }
      })
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setError(errorMessage(caught, 'Could not load your dreams.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [qParam, selectedTypes, tag, favorite, sort, page, reloadKey, mutateParams]);

  function toggleType(type: DreamType) {
    const next = selectedTypes.includes(type)
      ? selectedTypes.filter((item) => item !== type)
      : DREAM_TYPE_ORDER.filter((item) => item === type || selectedTypes.includes(item));
    mutateParams((params) => {
      if (next.length > 0) params.set('types', next.join(','));
      else params.delete('types');
      params.delete('page');
    });
  }

  function clearFilters() {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  }

  function selectTag(nextTag: string) {
    mutateParams((params) => {
      if (tag === nextTag) params.delete('tag');
      else params.set('tag', nextTag);
      params.delete('page');
    });
  }

  function goToPage(nextPage: number) {
    mutateParams((params) => {
      if (nextPage <= 1) params.delete('page');
      else params.set('page', String(nextPage));
    });
    window.requestAnimationFrame(() => {
      listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  async function toggleFavorite(dream: DreamListItem) {
    setFavoriteBusyId(dream.id);
    const nextFavorite = !dream.favorite;
    setData((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) =>
              item.id === dream.id ? { ...item, favorite: nextFavorite } : item,
            ),
          }
        : current,
    );
    try {
      await api<{ id: string; favorite: boolean }>(`/api/dreams/${dream.id}/favorite`, {
        method: 'PATCH',
        body: { favorite: nextFavorite },
      });
      if (favorite && !nextFavorite) {
        // The card drops out of the favorites filter on the next refresh.
        setReloadKey((key) => key + 1);
      }
    } catch (caught) {
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === dream.id ? { ...item, favorite: dream.favorite } : item,
              ),
            }
          : current,
      );
      toast({
        tone: 'error',
        title: 'Could not update favorite',
        description: errorMessage(caught),
      });
    } finally {
      setFavoriteBusyId(null);
    }
  }

  const hasActiveFilters =
    Boolean(qParam) || selectedTypes.length > 0 || Boolean(tag) || favorite;
  const total = data?.total ?? 0;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const firstItem = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastItem = Math.min(total, page * PAGE_SIZE);

  return (
    <div>
      <PageHeader
        eyebrow="Your journal"
        title="My dreams"
        description="Every night you’ve kept. Search by title, filter by feeling, or revisit a favourite."
        actions={
          <Link to="/journal/new" className="btn btn-primary">
            <Plus size={17} aria-hidden="true" />
            New dream
          </Link>
        }
      />

      <section className="panel mb-6 grid gap-4 p-4 sm:p-5" aria-label="Search and filter dreams">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="input-icon-wrap min-w-0 flex-1">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              className="input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search titles, descriptions, tags…"
              aria-label="Search dreams"
              maxLength={100}
            />
            {searchInput ? (
              <button
                type="button"
                className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-ink-4 transition-colors hover:bg-surface-3 hover:text-ink"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={cn('chip', favorite && 'chip-active')}
              aria-pressed={favorite}
              onClick={() =>
                mutateParams((params) => {
                  if (favorite) params.delete('favorite');
                  else params.set('favorite', 'true');
                  params.delete('page');
                })
              }
            >
              <Star size={13} className={favorite ? 'fill-current' : ''} aria-hidden="true" />
              Favorites
            </button>

            <label className="sr-only" htmlFor="journal-sort">
              Sort dreams
            </label>
            <select
              id="journal-sort"
              className="select input-sm !w-auto min-w-[148px]"
              value={sort}
              onChange={(event) =>
                mutateParams((params) => {
                  const next = event.target.value as DreamSort;
                  if (next === 'new') params.delete('sort');
                  else params.set('sort', next);
                  params.delete('page');
                })
              }
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-ink-4">
            <ListFilter size={12} aria-hidden="true" />
            Dream type
          </span>
          {DREAM_TYPE_ORDER.map((type) => {
            const meta = DREAM_TYPE_META[type];
            const Icon = meta.icon;
            const active = selectedTypes.includes(type);
            return (
              <button
                key={type}
                type="button"
                className={cn('chip', active && 'chip-active')}
                aria-pressed={active}
                onClick={() => toggleType(type)}
                title={meta.description}
              >
                <Icon size={13} className={active ? '' : meta.tone} aria-hidden="true" />
                {meta.label}
              </button>
            );
          })}
        </div>

        {(tag || hasActiveFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2 text-[0.76rem] text-ink-3">
              <span>
                {data
                  ? total === 0
                    ? 'No dreams match'
                    : `Showing ${firstItem}–${lastItem} of ${pluralize(total, 'dream')}`
                  : 'Loading…'}
              </span>
              {tag ? (
                <button
                  type="button"
                  className="chip chip-active"
                  onClick={() =>
                    mutateParams((params) => {
                      params.delete('tag');
                      params.delete('page');
                    })
                  }
                  title="Remove tag filter"
                >
                  #{tag}
                  <X size={12} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {hasActiveFilters ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                <X size={13} aria-hidden="true" />
                Clear filters
              </button>
            ) : null}
          </div>
        )}
      </section>

      <div ref={listTopRef} className="scroll-mt-24" />

      {error && !data ? (
        <div className="panel grid place-items-center gap-3 p-10 text-center">
          <div className="empty-orb">
            <CircleAlert size={25} aria-hidden="true" />
          </div>
          <h2 className="display text-[1.5rem]">Your dreams didn’t come through</h2>
          <p className="lede max-w-md text-[0.86rem]">{error}</p>
          <button type="button" className="btn btn-secondary mt-2" onClick={() => setReloadKey((key) => key + 1)}>
            Try again
          </button>
        </div>
      ) : loading && !data ? (
        <JournalSkeleton />
      ) : data && data.items.length === 0 ? (
        hasActiveFilters ? (
          <div className="panel grid place-items-center gap-3 p-10 text-center">
            <div className="empty-orb">
              <Search size={25} aria-hidden="true" />
            </div>
            <h2 className="display text-[1.5rem]">No dreams match these filters</h2>
            <p className="lede max-w-md text-[0.86rem]">
              Try a different word, type or tag — or clear the filters to see the whole journal.
            </p>
            <button type="button" className="btn btn-secondary mt-2" onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        ) : (
          <div className="panel grid place-items-center gap-3 p-12 text-center">
            <div className="empty-orb">
              <NotebookPen size={25} aria-hidden="true" />
            </div>
            <h2 className="display text-[1.6rem]">Your journal is waiting</h2>
            <p className="lede max-w-md text-[0.88rem]">
              Write down the first dream you remember. You can always edit it later — details sharpen with
              practice.
            </p>
            <Link to="/journal/new" className="btn btn-primary mt-2">
              <Plus size={16} aria-hidden="true" />
              Record a dream
            </Link>
          </div>
        )
      ) : data ? (
        <>
          <div
            className={cn(
              'grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3',
              loading && 'pointer-events-none opacity-55',
            )}
            aria-busy={loading}
          >
            {data.items.map((dream) => (
              <DreamCard
                key={dream.id}
                dream={dream}
                onToggleFavorite={toggleFavorite}
                onSelectTag={selectTag}
                favoriteBusy={favoriteBusyId === dream.id}
              />
            ))}
          </div>

          {totalPages > 1 ? (
            <nav className="mt-7 flex items-center justify-between gap-3" aria-label="Pagination">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1 || loading}
              >
                <ChevronLeft size={15} aria-hidden="true" />
                Previous
              </button>
              <span className="text-[0.78rem] font-semibold text-ink-3">
                Page <span className="text-ink">{page}</span> of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => goToPage(page + 1)}
                disabled={!data.hasMore || loading}
              >
                Next
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </nav>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
