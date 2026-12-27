import { Link } from 'react-router-dom';
import { Compass, NotebookPen } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page not found');

  return (
    <div className="mx-auto grid max-w-xl place-items-center gap-4 py-12 text-center">
      <p className="eyebrow eyebrow-dot">Lost in the dream</p>
      <div className="relative grid place-items-center">
        <span
          className="display select-none text-[6.5rem] leading-none text-transparent sm:text-[8rem]"
          style={{ WebkitTextStroke: '1px var(--line-strong)' }}
          aria-hidden="true"
        >
          404
        </span>
        <span className="absolute grid h-16 w-16 place-items-center rounded-2xl border border-accent/30 bg-surface text-accent shadow-[var(--shadow-md)]">
          <Compass size={28} strokeWidth={1.6} aria-hidden="true" />
        </span>
      </div>
      <h1 className="display text-[2rem] leading-tight">This path doesn’t lead anywhere</h1>
      <p className="lede max-w-md text-[0.88rem]">
        The page may have moved, or the link was mistyped. Your dreams are still exactly where you
        left them.
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <Link to="/" className="btn btn-primary">
          <Compass size={15} aria-hidden="true" />
          Back to overview
        </Link>
        <Link to="/journal" className="btn btn-secondary">
          <NotebookPen size={15} aria-hidden="true" />
          Open my dreams
        </Link>
      </div>
    </div>
  );
}
