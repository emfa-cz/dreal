export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const DAY_MS = 86_400_000;

function utcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function localIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function localIsoToday(): string {
  return localIso(new Date());
}

export function formatLongDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function formatMediumDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function formatMonthYear(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function formatMonthShort(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function formatWeekdayShort(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function formatWeekdayLong(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

export function dateParts(iso: string): { day: string; month: string; year: string; weekday: string } {
  const date = utcDate(iso);
  return {
    day: new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'UTC' }).format(date),
    month: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(date),
    year: new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'UTC' }).format(date),
    weekday: new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(date),
  };
}

export function todayLongLabel(): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatCompactDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function timeAgo(iso: string): string {
  const date = new Date(iso).getTime();
  if (Number.isNaN(date)) return '';
  const diff = Date.now() - date;
  const abs = Math.abs(diff);
  const future = diff < 0;
  const units: Array<[number, string]> = [
    [60_000, 'minute'],
    [3_600_000, 'hour'],
    [86_400_000, 'day'],
    [2_592_000_000, 'month'],
    [31_536_000_000, 'year'],
  ];
  if (abs < 45_000) return future ? 'in a moment' : 'just now';
  let value = 1;
  let unit = 'minute';
  for (let i = 0; i < units.length; i += 1) {
    const [ms, name] = units[i] ?? [60_000, 'minute'];
    const next = units[i + 1]?.[0] ?? Number.POSITIVE_INFINITY;
    if (abs < next) {
      value = Math.max(1, Math.round(abs / ms));
      unit = name;
      break;
    }
  }
  const label = `${value} ${unit}${value === 1 ? '' : 's'}`;
  return future ? `in ${label}` : `${label} ago`;
}

export function expiresLabel(iso: string): string {
  const date = new Date(iso).getTime();
  if (Number.isNaN(date)) return iso;
  const diff = date - Date.now();
  if (diff <= 0) return 'Expired';
  const days = Math.floor(diff / DAY_MS);
  if (days >= 1) return `in ${days} day${days === 1 ? '' : 's'}`;
  const hours = Math.max(1, Math.round(diff / 3_600_000));
  return `in ${hours} hour${hours === 1 ? '' : 's'}`;
}

export function dayNumber(iso: string): number {
  return utcDate(iso).getUTCDate();
}

export function weekdayMondayIndex(iso: string): number {
  return (utcDate(iso).getUTCDay() + 6) % 7;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export function formatScale(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(digits).replace(/\.0+$/, '');
}

export function formatPercent(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : '?';
}

export function greetingFor(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return 'Still awake';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function countWordsClient(content: string): number {
  const trimmed = content.trim();
  if (!trimmed) return 0;
  const words = trimmed.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu);
  return words ? words.length : 0;
}

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
}

export interface ScaleDefinition {
  key: string;
  label: string;
  low: string;
  high: string;
  values: readonly [string, string, string, string, string];
}

export const SCALE_DEFINITIONS = {
  mood: {
    key: 'mood',
    label: 'Mood',
    low: 'Heavy',
    high: 'Radiant',
    values: ['Heavy', 'Low', 'Even', 'Light', 'Radiant'],
  },
  sleepQuality: {
    key: 'sleepQuality',
    label: 'Sleep quality',
    low: 'Restless',
    high: 'Deep',
    values: ['Restless', 'Broken', 'Fair', 'Sound', 'Deep'],
  },
  clarity: {
    key: 'clarity',
    label: 'Dream clarity',
    low: 'Foggy',
    high: 'Crystal',
    values: ['Foggy', 'Hazy', 'Soft-focus', 'Clear', 'Crystal'],
  },
  realism: {
    key: 'realism',
    label: 'Realism',
    low: 'Dreamlike',
    high: 'Lifelike',
    values: ['Dreamlike', 'Loose', 'Blended', 'Realistic', 'Lifelike'],
  },
  awareness: {
    key: 'awareness',
    label: 'Dream awareness',
    low: 'Lost in it',
    high: 'Fully aware',
    values: ['Lost in it', 'Fleeting', 'Present', 'Aware', 'Fully aware'],
  },
  recall: {
    key: 'recall',
    label: 'Recall',
    low: 'Fragments',
    high: 'Complete',
    values: ['Fragments', 'Sketchy', 'Partial', 'Good', 'Complete'],
  },
  lucidity: {
    key: 'lucidity',
    label: 'Lucidity',
    low: 'Barely',
    high: 'Crystal clear',
    values: ['Barely', 'Faint', 'Somewhat', 'Strong', 'Crystal clear'],
  },
  control: {
    key: 'control',
    label: 'Dream control',
    low: 'None',
    high: 'Total',
    values: ['None', 'Hints', 'Some', 'Strong', 'Total'],
  },
} as const satisfies Record<string, ScaleDefinition>;

export function scaleLabel(def: ScaleDefinition, value: number): string {
  return def.values[clamp(Math.round(value), 1, 5) - 1] ?? '—';
}

export const PASSWORD_RULES = {
  minLength: 10,
  maxLength: 128,
  strongLength: 16,
};

export function matchesPattern(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso);
}
