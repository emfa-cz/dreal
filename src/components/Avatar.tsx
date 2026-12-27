import { initialOf } from '../lib/format';

const SIZES = {
  xs: 'avatar avatar-xs',
  sm: 'avatar avatar-sm',
  md: 'avatar',
  lg: 'avatar avatar-lg',
} as const;

export function Avatar({
  name,
  size = 'md',
  className = '',
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span className={`${SIZES[size]} ${className}`} aria-hidden="true">
      {initialOf(name)}
    </span>
  );
}
