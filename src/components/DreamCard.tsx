import { Link } from 'react-router-dom';
import { CalendarDays, Heart, MessageCircle, Star } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { cn, formatMediumDate } from '../lib/format';
import { VISIBILITY_META } from '../lib/dreamMeta';
import type { DreamListItem } from '../lib/types';
import { Avatar } from './Avatar';
import { DotScale } from './ui/DotScale';
import { TypeBadge } from './ui/TypeBadge';

interface DreamCardProps {
  dream: DreamListItem;
  variant?: 'own' | 'shared';
  onToggleFavorite?: (dream: DreamListItem) => void;
  onSelectTag?: (tag: string) => void;
  favoriteBusy?: boolean;
}

export function DreamCard({
  dream,
  variant = 'own',
  onToggleFavorite,
  onSelectTag,
  favoriteBusy = false,
}: DreamCardProps) {
  const { meta } = useAuth();
  const multiUser = meta?.multiUser ?? false;
  const visibility = VISIBILITY_META[dream.visibility];
  const VisibilityIcon = visibility.icon;

  return (
    <article className="panel panel-interactive dream-card relative">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-1.5 pt-0.5 text-[0.69rem] font-bold uppercase tracking-[0.13em] text-ink-3">
          <CalendarDays size={13} className="text-ink-4" aria-hidden="true" />
          <time dateTime={dream.dreamDate}>{formatMediumDate(dream.dreamDate)}</time>
          {dream.dreamTime ? (
            <span className="font-semibold normal-case tracking-normal text-ink-4">
              · {dream.dreamTime}
            </span>
          ) : null}
        </div>

        {variant === 'own' && onToggleFavorite ? (
          <button
            type="button"
            className="dream-card-action btn btn-ghost btn-icon btn-sm -mr-1.5 -mt-1.5"
            aria-pressed={dream.favorite}
            aria-label={dream.favorite ? 'Remove from favorites' : 'Add to favorites'}
            title={dream.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => onToggleFavorite(dream)}
            disabled={favoriteBusy}
          >
            <Star
              size={16}
              className={cn(
                'transition-colors',
                dream.favorite ? 'fill-warn text-warn' : 'text-ink-3',
              )}
              aria-hidden="true"
            />
          </button>
        ) : null}
      </div>

      <div>
        <h3 className="display text-[1.34rem] leading-[1.22]">
          <Link
            to={`/journal/${dream.id}`}
            className="dream-card-link transition-colors hover:text-accent"
          >
            {dream.title}
          </Link>
        </h3>
        {dream.excerpt ? (
          <p className="mt-1.5 line-clamp-3 text-[0.83rem] leading-relaxed text-ink-2">
            {dream.excerpt}
          </p>
        ) : (
          <p className="mt-1.5 text-[0.8rem] italic text-ink-4">
            No description yet — just the title for now.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {dream.types.map((type) => (
          <TypeBadge key={type} type={type} />
        ))}
      </div>

      <div className="mt-auto grid gap-2.5 pt-1.5">
        {dream.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {dream.tags.slice(0, 3).map((tag) =>
              onSelectTag ? (
                <button
                  key={tag.id ?? tag.name}
                  type="button"
                  className="dream-card-action chip chip-tag !h-6 !px-2 text-[0.69rem]"
                  onClick={() => onSelectTag(tag.name)}
                  title={`Filter by #${tag.name}`}
                >
                  {tag.name}
                </button>
              ) : (
                <span key={tag.id ?? tag.name} className="chip chip-tag !h-6 !px-2 text-[0.69rem]">
                  {tag.name}
                </span>
              ),
            )}
            {dream.tags.length > 3 ? (
              <span className="chip chip-tag !h-6 !px-2 text-[0.69rem]">
                +{dream.tags.length - 3}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="divider" />

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[0.72rem] text-ink-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5" title={`Mood ${dream.mood}/5`}>
              <DotScale value={dream.mood} label="Mood" />
              <span className="font-semibold text-ink-3">Mood</span>
            </span>
            {multiUser ? (
              <>
                <span className="inline-flex items-center gap-1" title="Comments">
                  <MessageCircle size={12} aria-hidden="true" />
                  {dream.commentCount}
                </span>
                <span className="inline-flex items-center gap-1" title="Reactions">
                  <Heart size={12} aria-hidden="true" />
                  {dream.reactionCount}
                </span>
              </>
            ) : null}
          </div>

          {variant === 'own' ? (
            <span
              className="inline-flex items-center gap-1.5 font-semibold"
              title={visibility.label}
            >
              <VisibilityIcon size={12} aria-hidden="true" />
              <span>{visibility.short}</span>
            </span>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-ink-2">
              <Avatar name={dream.owner.displayName} size="xs" />
              <span className="max-w-[120px] truncate">{dream.owner.displayName}</span>
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
