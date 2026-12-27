import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ eyebrow, title, description, actions, className = '' }: PageHeaderProps) {
  return (
    <header className={`mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 ${className}`}>
      <div className="min-w-0 max-w-2xl">
        {eyebrow ? (
          <div className="eyebrow eyebrow-dot mb-2.5">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="display text-balance text-[2.15rem] sm:text-[2.6rem]">{title}</h1>
        {description ? <p className="lede mt-2 max-w-xl">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
