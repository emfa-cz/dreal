import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className = '' }: EmptyStateProps) {
  return (
    <div className={`empty-state ${className}`}>
      <div className="empty-orb">
        <Icon size={26} strokeWidth={1.6} aria-hidden="true" />
      </div>
      <h3 className="display text-[1.45rem]">{title}</h3>
      {description ? <p className="lede max-w-md text-[0.88rem] text-ink-3">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
