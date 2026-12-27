import { clamp } from '../../lib/format';

interface DotScaleProps {
  value: number | null | undefined;
  label?: string;
  className?: string;
}

export function DotScale({ value, label, className = '' }: DotScaleProps) {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? clamp(Math.round(value), 0, 5) : 0;
  return (
    <span
      className={`dot-scale ${className}`}
      role="img"
      aria-label={label ? `${label}: ${numeric} out of 5` : `${numeric} out of 5`}
      title={label ? `${label}: ${numeric}/5` : `${numeric}/5`}
    >
      {[1, 2, 3, 4, 5].map((dot) => (
        <i key={dot} className={dot <= numeric ? 'on' : ''} />
      ))}
    </span>
  );
}
