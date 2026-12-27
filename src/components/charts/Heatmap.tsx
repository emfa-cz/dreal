import { useMemo } from 'react';
import { formatLongDate, formatMonthShort, pluralize, weekdayMondayIndex } from '../../lib/format';

interface HeatmapProps {
  days: Array<{ date: string; count: number }>;
}

const WEEKDAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

function heatLevel(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count === 3) return 3;
  return 4;
}

export function Heatmap({ days }: HeatmapProps) {
  const computed = useMemo(() => {
    if (days.length === 0) {
      return { leading: 0, weeks: 0, monthByCol: new Map<number, string>(), total: 0, activeDays: 0 };
    }
    const leading = weekdayMondayIndex(days[0]!.date);
    const weeks = Math.ceil((leading + days.length) / 7);
    const monthByCol = new Map<number, string>();
    let lastMonth = '';
    let lastLabelCol = -Infinity;
    days.forEach((day, index) => {
      const col = Math.floor((leading + index) / 7);
      const month = day.date.slice(0, 7);
      if (month !== lastMonth) {
        lastMonth = month;
        // A short leading month (a few days in the first week) sits right next to
        // the following month's label, so skip labels that would overlap.
        if (!monthByCol.has(col) && col - lastLabelCol >= 3) {
          monthByCol.set(col, formatMonthShort(day.date));
          lastLabelCol = col;
        }
      }
    });
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const activeDays = days.filter((day) => day.count > 0).length;
    return { leading, weeks, monthByCol, total, activeDays };
  }, [days]);

  if (days.length === 0) return null;

  const { leading, weeks, monthByCol, total, activeDays } = computed;

  return (
    <div>
      <div className="flex gap-1.5">
        <div className="heat-weekdays shrink-0" aria-hidden="true">
          {WEEKDAY_LABELS.map((label, index) => (
            <span key={index}>{label}</span>
          ))}
        </div>
        <div className="heatmap-scroll min-w-0 flex-1">
          <div className="heat-months" aria-hidden="true">
            {Array.from({ length: weeks }, (_, col) => (
              <span key={col} className="whitespace-nowrap">
                {monthByCol.get(col) ?? ''}
              </span>
            ))}
          </div>
          <div
            className="heat-grid"
            role="img"
            aria-label={`Dream calendar for the last 365 days: ${pluralize(total, 'dream')} on ${pluralize(activeDays, 'day')}.`}
          >
            {Array.from({ length: leading }, (_, index) => (
              <span
                key={`blank-${index}`}
                className="heat-cell"
                style={{ background: 'transparent' }}
                aria-hidden="true"
              />
            ))}
            {days.map((day) => (
              <span
                key={day.date}
                className={`heat-cell heat-${heatLevel(day.count)}`}
                title={`${formatLongDate(day.date)} — ${pluralize(day.count, 'dream')}`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[0.74rem] text-ink-3">
        <span>
          {pluralize(total, 'dream')} across {pluralize(activeDays, 'active day')} in the last 12 months
        </span>
        <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-semibold text-ink-3">
          Less
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} className={`heat-cell heat-${level} inline-block`} aria-hidden="true" />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
