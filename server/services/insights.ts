import type { DrealDb } from '../db.js';
import { DREAM_TYPES } from '../lib/constants.js';
import { addDaysIso, monthKey, todayIsoUtc, weekStartIso, weekdayIndex } from '../lib/dates.js';
import { canonicalTypes, type DreamType } from '../lib/models.js';

export const INSIGHT_RANGES = ['30', '90', '180', '365', 'all'] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

export const CORRELATION_METRICS = [
  'mood',
  'sleepQuality',
  'clarity',
  'realism',
  'awareness',
  'recall',
  'sleepHours',
  'control',
] as const;
export type CorrelationMetric = (typeof CORRELATION_METRICS)[number];

export interface InsightDream {
  id: string;
  title: string;
  dreamDate: string;
  dreamTime: string | null;
  types: DreamType[];
  tags: string[];
  mood: number;
  sleepQuality: number;
  clarity: number;
  realism: number;
  awareness: number;
  recall: number;
  sleepHours: number | null;
  lucidity: number | null;
  control: number | null;
  realityCheck: string | null;
  favorite: boolean;
  wordCount: number;
  createdAt: string;
}

interface InsightDreamRow {
  id: string;
  title: string;
  dream_date: string;
  dream_time: string | null;
  mood: number;
  sleep_quality: number;
  clarity: number;
  realism: number;
  awareness: number;
  recall: number;
  sleep_hours: number | null;
  lucidity: number | null;
  control: number | null;
  reality_check: string | null;
  favorite: number;
  word_count: number;
  created_at: string;
}

export function loadInsightDreams(db: DrealDb, userId: string): InsightDream[] {
  const rows = db.all<InsightDreamRow>(
    `SELECT id, title, dream_date, dream_time, mood, sleep_quality, clarity, realism, awareness,
            recall, sleep_hours, lucidity, control, reality_check, favorite, word_count, created_at
     FROM dreams
     WHERE user_id = ?
     ORDER BY dream_date DESC, COALESCE(dream_time, '00:00') DESC, created_at DESC`,
    userId,
  );
  if (rows.length === 0) return [];

  const placeholders = rows.map(() => '?').join(', ');
  const ids = rows.map((row) => row.id);

  const typesByDream = new Map<string, string[]>();
  for (const row of db.all<{ dream_id: string; type: string }>(
    `SELECT dream_id, type FROM dream_types WHERE dream_id IN (${placeholders})`,
    ...ids,
  )) {
    const list = typesByDream.get(row.dream_id) ?? [];
    list.push(row.type);
    typesByDream.set(row.dream_id, list);
  }

  const tagsByDream = new Map<string, string[]>();
  for (const row of db.all<{ dream_id: string; name: string }>(
    `SELECT dt.dream_id, t.name
     FROM dream_tags dt JOIN tags t ON t.id = dt.tag_id
     WHERE dt.dream_id IN (${placeholders})
     ORDER BY t.name COLLATE NOCASE ASC`,
    ...ids,
  )) {
    const list = tagsByDream.get(row.dream_id) ?? [];
    list.push(row.name);
    tagsByDream.set(row.dream_id, list);
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    dreamDate: row.dream_date,
    dreamTime: row.dream_time,
    types: canonicalTypes(typesByDream.get(row.id) ?? []),
    tags: tagsByDream.get(row.id) ?? [],
    mood: Number(row.mood),
    sleepQuality: Number(row.sleep_quality),
    clarity: Number(row.clarity),
    realism: Number(row.realism),
    awareness: Number(row.awareness),
    recall: Number(row.recall),
    sleepHours: row.sleep_hours === null ? null : Number(row.sleep_hours),
    lucidity: row.lucidity === null ? null : Number(row.lucidity),
    control: row.control === null ? null : Number(row.control),
    realityCheck: row.reality_check,
    favorite: row.favorite === 1,
    wordCount: Number(row.word_count),
    createdAt: row.created_at,
  }));
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function average(values: Array<number | null | undefined>): number | null {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count === 0 ? null : round(sum / count, 2);
}

function rangeStart(range: InsightRange, today: string): string | null {
  switch (range) {
    case '30':
      return addDaysIso(today, -29);
    case '90':
      return addDaysIso(today, -89);
    case '180':
      return addDaysIso(today, -179);
    case '365':
      return addDaysIso(today, -364);
    default:
      return null;
  }
}

function addMonths(monthKeyValue: string, delta: number): string {
  const [year, month] = monthKeyValue.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function monthsBetween(startKey: string, endKey: string): string[] {
  const result: string[] = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endKey && guard < 600) {
    result.push(cursor);
    cursor = addMonths(cursor, 1);
    guard += 1;
  }
  return result;
}

interface BucketDefinition {
  key: string;
  start: string;
}

function buildBuckets(
  range: InsightRange,
  from: string | null,
  today: string,
  filtered: InsightDream[],
): BucketDefinition[] {
  if (range === '30') {
    const buckets: BucketDefinition[] = [];
    const start = from ?? addDaysIso(today, -29);
    let cursor = start;
    let guard = 0;
    while (cursor <= today && guard < 400) {
      buckets.push({ key: cursor, start: cursor });
      cursor = addDaysIso(cursor, 1);
      guard += 1;
    }
    return buckets;
  }

  if (range === '90') {
    const buckets: BucketDefinition[] = [];
    const rangeFrom = from ?? addDaysIso(today, -89);
    let cursor = weekStartIso(rangeFrom);
    let guard = 0;
    while (cursor <= today && guard < 400) {
      buckets.push({ key: cursor, start: cursor });
      cursor = addDaysIso(cursor, 7);
      guard += 1;
    }
    return buckets;
  }

  if (range === 'all') {
    if (filtered.length === 0) return [];
    const dates = filtered.map((dream) => dream.dreamDate).sort();
    const earliest = dates[0];
    if (!earliest) return [];
    return monthsBetween(monthKey(earliest), monthKey(today)).map((key) => ({
      key,
      start: `${key}-01`,
    }));
  }

  const rangeFrom = from ?? addDaysIso(today, -29);
  return monthsBetween(monthKey(rangeFrom), monthKey(today)).map((key) => ({
    key,
    start: `${key}-01`,
  }));
}

function bucketKeyFor(range: InsightRange, dreamDate: string): string {
  if (range === '30') return dreamDate;
  if (range === '90') return weekStartIso(dreamDate);
  return monthKey(dreamDate);
}

interface TrendPoint {
  key: string;
  start: string;
  count: number;
  lucidCount: number;
  avgMood: number | null;
  avgSleepQuality: number | null;
  avgClarity: number | null;
  avgRecall: number | null;
  avgSleepHours: number | null;
}

function computeTrend(range: InsightRange, from: string | null, today: string, filtered: InsightDream[]): TrendPoint[] {
  const buckets = buildBuckets(range, from, today, filtered);
  const grouped = new Map<string, InsightDream[]>();
  for (const dream of filtered) {
    const key = bucketKeyFor(range, dream.dreamDate);
    const list = grouped.get(key) ?? [];
    list.push(dream);
    grouped.set(key, list);
  }

  return buckets.map((bucket) => {
    const list = grouped.get(bucket.key) ?? [];
    return {
      key: bucket.key,
      start: bucket.start,
      count: list.length,
      lucidCount: list.filter((dream) => dream.types.includes('lucid')).length,
      avgMood: average(list.map((dream) => dream.mood)),
      avgSleepQuality: average(list.map((dream) => dream.sleepQuality)),
      avgClarity: average(list.map((dream) => dream.clarity)),
      avgRecall: average(list.map((dream) => dream.recall)),
      avgSleepHours: average(list.map((dream) => dream.sleepHours)),
    };
  });
}

function computeStreaks(activeDates: Set<string>, today: string): { current: number; longest: number } {
  let current = 0;
  let cursor = activeDates.has(today) ? today : addDaysIso(today, -1);
  let guard = 0;
  while (activeDates.has(cursor) && guard < 5000) {
    current += 1;
    cursor = addDaysIso(cursor, -1);
    guard += 1;
  }

  const sorted = [...activeDates].filter((date) => date <= today).sort();
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of sorted) {
    if (previous && addDaysIso(previous, 1) === date) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    previous = date;
  }

  return { current, longest };
}

function metricValue(dream: InsightDream, metric: CorrelationMetric): number | null {
  switch (metric) {
    case 'mood':
      return dream.mood;
    case 'sleepQuality':
      return dream.sleepQuality;
    case 'clarity':
      return dream.clarity;
    case 'realism':
      return dream.realism;
    case 'awareness':
      return dream.awareness;
    case 'recall':
      return dream.recall;
    case 'sleepHours':
      return dream.sleepHours;
    case 'control':
      return dream.control;
  }
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3 || ys.length !== n) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += xs[i] ?? 0;
    sumY += ys[i] ?? 0;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (xs[i] ?? 0) - meanX;
    const dy = (ys[i] ?? 0) - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx <= 1e-12 || syy <= 1e-12) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  return Math.max(-1, Math.min(1, r));
}

interface CorrelationCell {
  r: number | null;
  n: number;
}

function computeCorrelations(filtered: InsightDream[]): {
  metrics: readonly CorrelationMetric[];
  matrix: Record<string, Record<string, CorrelationCell>>;
  highlights: Array<{
    a: CorrelationMetric;
    b: CorrelationMetric;
    r: number;
    n: number;
    strength: 'strong' | 'moderate' | 'weak';
    direction: 'positive' | 'negative';
  }>;
} {
  const matrix: Record<string, Record<string, CorrelationCell>> = {};
  const pairs: Array<{ a: CorrelationMetric; b: CorrelationMetric; r: number; n: number }> = [];

  for (const metric of CORRELATION_METRICS) {
    matrix[metric] = {};
  }

  for (let i = 0; i < CORRELATION_METRICS.length; i += 1) {
    const a = CORRELATION_METRICS[i];
    if (!a) continue;
    for (let j = 0; j < CORRELATION_METRICS.length; j += 1) {
      const b = CORRELATION_METRICS[j];
      if (!b) continue;
      if (i === j) {
        matrix[a][b] = { r: 1, n: filtered.length };
        continue;
      }
      if (j < i) {
        const existing = matrix[a]?.[b];
        if (existing) matrix[a][b] = existing;
        continue;
      }
      const xs: number[] = [];
      const ys: number[] = [];
      for (const dream of filtered) {
        const xv = metricValue(dream, a);
        const yv = metricValue(dream, b);
        if (xv !== null && yv !== null) {
          xs.push(xv);
          ys.push(yv);
        }
      }
      const raw = pearson(xs, ys);
      const cell: CorrelationCell = {
        r: raw === null ? null : round(raw, 3),
        n: xs.length,
      };
      matrix[a][b] = cell;
      matrix[b][a] = cell;
      if (cell.r !== null && xs.length >= 6) {
        pairs.push({ a, b, r: cell.r, n: xs.length });
      }
    }
  }

  const highlights = pairs
    .filter((pair) => Math.abs(pair.r) >= 0.2)
    .sort((left, right) => Math.abs(right.r) - Math.abs(left.r))
    .slice(0, 4)
    .map((pair) => {
      const absolute = Math.abs(pair.r);
      return {
        ...pair,
        strength: absolute >= 0.7 ? ('strong' as const) : absolute >= 0.4 ? ('moderate' as const) : ('weak' as const),
        direction: pair.r >= 0 ? ('positive' as const) : ('negative' as const),
      };
    });

  // Present highlights in a stable, readable order (strongest first, then alphabetically).
  highlights.sort((left, right) => {
    const diff = Math.abs(right.r) - Math.abs(left.r);
    return diff !== 0 ? diff : `${left.a}${left.b}`.localeCompare(`${right.a}${right.b}`);
  });

  return { metrics: CORRELATION_METRICS, matrix, highlights };
}

export function computeInsights(dreams: InsightDream[], range: InsightRange, today = todayIsoUtc()) {
  const from = rangeStart(range, today);
  const filtered = dreams
    .filter((dream) => dream.dreamDate <= today && (from === null || dream.dreamDate >= from))
    .sort((left, right) =>
      left.dreamDate === right.dreamDate
        ? (left.dreamTime ?? '').localeCompare(right.dreamTime ?? '')
        : left.dreamDate.localeCompare(right.dreamDate),
    );

  const count = filtered.length;
  const lucidDreams = filtered.filter((dream) => dream.types.includes('lucid'));
  const activeDates = new Set(dreams.filter((dream) => dream.dreamDate <= today).map((dream) => dream.dreamDate));
  const streaks = computeStreaks(activeDates, today);
  const totalWords = filtered.reduce((sum, dream) => sum + dream.wordCount, 0);

  const averageValues = {
    mood: average(filtered.map((dream) => dream.mood)),
    sleepQuality: average(filtered.map((dream) => dream.sleepQuality)),
    clarity: average(filtered.map((dream) => dream.clarity)),
    realism: average(filtered.map((dream) => dream.realism)),
    awareness: average(filtered.map((dream) => dream.awareness)),
    recall: average(filtered.map((dream) => dream.recall)),
    sleepHours: average(filtered.map((dream) => dream.sleepHours)),
    lucidity: average(lucidDreams.map((dream) => dream.lucidity)),
    control: average(lucidDreams.map((dream) => dream.control)),
  };

  const summary = {
    count,
    allTimeCount: dreams.length,
    lucidCount: lucidDreams.length,
    lucidRate: count === 0 ? 0 : round((lucidDreams.length / count) * 100, 1),
    activeDays: new Set(filtered.map((dream) => dream.dreamDate)).size,
    favoriteCount: filtered.filter((dream) => dream.favorite).length,
    totalWords,
    avgWordsPerDream: count === 0 ? 0 : Math.round(totalWords / count),
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
  };

  const moodDistribution = [0, 0, 0, 0, 0];
  const sleepQualityDistribution = [0, 0, 0, 0, 0];
  const recallDistribution = [0, 0, 0, 0, 0];
  const typeCounts = new Map<DreamType, number>();
  const weekdayStats = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    count: 0,
    lucidCount: 0,
    moodSum: 0,
  }));

  const tagStats = new Map<string, { name: string; count: number; moodSum: number }>();
  const checkStats = new Map<string, { name: string; count: number }>();

  for (const dream of filtered) {
    moodDistribution[dream.mood - 1] = (moodDistribution[dream.mood - 1] ?? 0) + 1;
    sleepQualityDistribution[dream.sleepQuality - 1] =
      (sleepQualityDistribution[dream.sleepQuality - 1] ?? 0) + 1;
    recallDistribution[dream.recall - 1] = (recallDistribution[dream.recall - 1] ?? 0) + 1;

    for (const type of dream.types) {
      typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
    }

    const weekday = weekdayStats[weekdayIndex(dream.dreamDate)];
    if (weekday) {
      weekday.count += 1;
      weekday.moodSum += dream.mood;
      if (dream.types.includes('lucid')) weekday.lucidCount += 1;
    }

    for (const tag of dream.tags) {
      const key = tag.toLowerCase();
      const entry = tagStats.get(key) ?? { name: tag, count: 0, moodSum: 0 };
      entry.count += 1;
      entry.moodSum += dream.mood;
      tagStats.set(key, entry);
    }

    if (dream.realityCheck) {
      const name = dream.realityCheck.trim();
      if (name) {
        const key = name.toLowerCase();
        const entry = checkStats.get(key) ?? { name, count: 0 };
        entry.count += 1;
        checkStats.set(key, entry);
      }
    }
  }

  const typeDistribution = DREAM_TYPES.map((type) => ({ type, count: typeCounts.get(type) ?? 0 })).filter(
    (entry) => entry.count > 0,
  );

  const weekdayDistribution = weekdayStats.map((entry) => ({
    weekday: entry.weekday,
    count: entry.count,
    lucidCount: entry.lucidCount,
    avgMood: entry.count === 0 ? null : round(entry.moodSum / entry.count, 2),
  }));

  const topTags = [...tagStats.values()]
    .map((entry) => ({
      name: entry.name,
      count: entry.count,
      avgMood: round(entry.moodSum / entry.count, 2),
    }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
    .slice(0, 12);

  const realityChecks = [...checkStats.values()]
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
    .slice(0, 8);

  const heatmapStart = addDaysIso(today, -364);
  const heatmapCounts = new Map<string, number>();
  for (const dream of dreams) {
    if (dream.dreamDate >= heatmapStart && dream.dreamDate <= today) {
      heatmapCounts.set(dream.dreamDate, (heatmapCounts.get(dream.dreamDate) ?? 0) + 1);
    }
  }
  const heatmap: Array<{ date: string; count: number }> = [];
  let heatCursor = heatmapStart;
  let heatGuard = 0;
  while (heatCursor <= today && heatGuard < 400) {
    heatmap.push({ date: heatCursor, count: heatmapCounts.get(heatCursor) ?? 0 });
    heatCursor = addDaysIso(heatCursor, 1);
    heatGuard += 1;
  }

  const correlations = computeCorrelations(filtered);

  const scatter = filtered.map((dream) => ({
    date: dream.dreamDate,
    mood: dream.mood,
    sleepQuality: dream.sleepQuality,
    clarity: dream.clarity,
    realism: dream.realism,
    awareness: dream.awareness,
    recall: dream.recall,
    sleepHours: dream.sleepHours,
    control: dream.control,
  }));

  return {
    range,
    from,
    to: today,
    summary,
    averages: averageValues,
    trend: computeTrend(range, from, today, filtered),
    typeDistribution,
    moodDistribution,
    sleepQualityDistribution,
    recallDistribution,
    weekdayDistribution,
    topTags,
    heatmap,
    lucid: {
      count: lucidDreams.length,
      rate: summary.lucidRate,
      avgLucidity: averageValues.lucidity,
      avgControl: averageValues.control,
      avgAwareness: average(lucidDreams.map((dream) => dream.awareness)),
      topRealityChecks: realityChecks.slice(0, 5),
    },
    realityChecks,
    correlations,
    scatter,
  };
}

export type InsightsResult = ReturnType<typeof computeInsights>;

export function getInsights(db: DrealDb, userId: string, range: InsightRange, today = todayIsoUtc()) {
  const dreams = loadInsightDreams(db, userId);
  return computeInsights(dreams, range, today);
}
