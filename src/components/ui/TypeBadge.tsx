import { DREAM_TYPE_META } from '../../lib/dreamMeta';
import type { DreamType } from '../../lib/types';

export function TypeBadge({ type, className = '' }: { type: DreamType; className?: string }) {
  const meta = DREAM_TYPE_META[type];
  const Icon = meta.icon;
  return (
    <span className={`badge ${className}`}>
      <Icon size={12} className={meta.tone} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function TypeBadges({ types, className = '' }: { types: DreamType[]; className?: string }) {
  if (types.length === 0) return null;
  return (
    <span className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {types.map((type) => (
        <TypeBadge key={type} type={type} />
      ))}
    </span>
  );
}
