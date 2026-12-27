import type { CorrelationMetric, ScatterPoint } from './types';

export const CORRELATION_METRIC_ORDER: CorrelationMetric[] = [
  'mood',
  'sleepQuality',
  'clarity',
  'realism',
  'awareness',
  'recall',
  'sleepHours',
  'control',
];

export const METRIC_LABELS: Record<CorrelationMetric, string> = {
  mood: 'Mood',
  sleepQuality: 'Sleep quality',
  clarity: 'Dream clarity',
  realism: 'Realism',
  awareness: 'Dream awareness',
  recall: 'Recall',
  sleepHours: 'Hours slept',
  control: 'Dream control',
};

export const METRIC_SHORT_LABELS: Record<CorrelationMetric, string> = {
  mood: 'Mood',
  sleepQuality: 'Sleep',
  clarity: 'Clarity',
  realism: 'Realism',
  awareness: 'Aware',
  recall: 'Recall',
  sleepHours: 'Hours',
  control: 'Control',
};

export const AXIS_SHORT_LABELS: Record<CorrelationMetric, string> = {
  mood: 'Mood',
  sleepQuality: 'Sleep quality',
  clarity: 'Clarity',
  realism: 'Realism',
  awareness: 'Awareness',
  recall: 'Recall',
  sleepHours: 'Sleep hours',
  control: 'Control',
};

export function isDiscreteMetric(metric: CorrelationMetric): boolean {
  return metric !== 'sleepHours';
}

export function metricTickValues(metric: CorrelationMetric, values: number[]): number[] {
  if (isDiscreteMetric(metric)) return [1, 2, 3, 4, 5];
  const maxValue = values.length > 0 ? Math.max(...values) : 8;
  const upper = Math.max(6, Math.ceil(maxValue + 0.5));
  const step = upper <= 10 ? 2 : Math.ceil(upper / 5);
  const ticks: number[] = [];
  for (let tick = 0; tick <= upper; tick += step) ticks.push(tick);
  if (ticks[ticks.length - 1] !== upper) ticks.push(upper);
  return ticks;
}

export function scatterMetricValue(point: ScatterPoint, metric: CorrelationMetric): number | null {
  const value = point[metric];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function metricAccessibleName(metric: CorrelationMetric): string {
  switch (metric) {
    case 'sleepHours':
      return 'Hours slept (0–24)';
    case 'control':
      return 'Dream control (1–5, lucid dreams only)';
    case 'realism':
      return 'Realism (1–5)';
    case 'awareness':
      return 'Dream awareness (1–5)';
    case 'clarity':
      return 'Dream clarity (1–5)';
    case 'recall':
      return 'Recall (1–5)';
    case 'sleepQuality':
      return 'Sleep quality (1–5)';
    case 'mood':
      return 'Mood (1–5)';
  }
}
