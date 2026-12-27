import { useId, useMemo, useState } from 'react';
import { Check, MessageCircle, Search, UserRound, Users } from 'lucide-react';
import { cn } from '../lib/format';
import { VISIBILITY_META, VISIBILITY_ORDER } from '../lib/dreamMeta';
import type { DirectoryUser, Visibility } from '../lib/types';
import { Avatar } from './Avatar';

interface VisibilityFieldsProps {
  visibility: Visibility;
  onVisibilityChange: (visibility: Visibility) => void;
  directory: DirectoryUser[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  allowComments: boolean;
  onAllowCommentsChange: (allow: boolean) => void;
  directoryLoading?: boolean;
  error?: string | null;
  allowCommentsHint?: string;
  showComments?: boolean;
}

export function VisibilityFields({
  visibility,
  onVisibilityChange,
  directory,
  selectedIds,
  onSelectedIdsChange,
  allowComments,
  onAllowCommentsChange,
  directoryLoading = false,
  error,
  allowCommentsHint,
  showComments = true,
}: VisibilityFieldsProps) {
  const idPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [query, setQuery] = useState('');

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return directory;
    return directory.filter(
      (person) =>
        person.displayName.toLowerCase().includes(needle) ||
        person.username.toLowerCase().includes(needle),
    );
  }, [directory, query]);

  function togglePerson(id: string) {
    if (selectedSet.has(id)) {
      onSelectedIdsChange(selectedIds.filter((item) => item !== id));
    } else {
      onSelectedIdsChange([...selectedIds, id]);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-2" role="radiogroup" aria-label="Who can see this dream">
        {VISIBILITY_ORDER.map((option) => {
          const meta = VISIBILITY_META[option];
          const Icon = meta.icon;
          const checked = visibility === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={checked}
              className="choice"
              onClick={() => onVisibilityChange(option)}
            >
              <span className="choice-radio" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[0.86rem] font-bold text-ink">
                  <Icon size={15} className={checked ? 'text-accent' : 'text-ink-3'} aria-hidden="true" />
                  {meta.label}
                </span>
                <span className="mt-0.5 block text-[0.77rem] leading-relaxed text-ink-3">{meta.description}</span>
              </span>
            </button>
          );
        })}
      </div>

      {visibility === 'users' ? (
        <div className="rise-in grid gap-2.5" id={`${idPrefix}-people`}>
          <div className="flex items-center justify-between gap-3">
            <span className="field-label">
              <span className="inline-flex items-center gap-1.5">
                <UserRound size={14} aria-hidden="true" /> Choose people
              </span>
              <span className="text-[0.72rem] font-semibold tabular-nums text-ink-3">
                {selectedIds.length} selected
              </span>
            </span>
          </div>

          {directoryLoading ? (
            <div className="grid gap-2">
              {[0, 1, 2].map((item) => (
                <div key={item} className="skeleton h-[46px] w-full" />
              ))}
            </div>
          ) : directory.length === 0 ? (
            <div className="callout">
              <Users size={16} className="shrink-0" aria-hidden="true" />
              <span>There are no other active members yet. Invite someone from Settings once you’re set up.</span>
            </div>
          ) : (
            <>
              {directory.length > 6 ? (
                <div className="input-icon-wrap">
                  <Search size={15} aria-hidden="true" />
                  <input
                    className="input input-sm pl-9"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Find a member…"
                    aria-label="Find a member"
                    autoComplete="off"
                  />
                </div>
              ) : null}
              <div className="max-h-[236px] overflow-y-auto rounded-xl border border-line bg-field p-1.5">
                <div className="grid gap-0.5 sm:grid-cols-2">
                  {filtered.map((person) => {
                    const checked = selectedSet.has(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        className="check-row"
                        onClick={() => togglePerson(person.id)}
                      >
                        <span className="check-box" aria-hidden="true">
                          {checked ? <Check size={12} strokeWidth={3.2} /> : null}
                        </span>
                        <Avatar name={person.displayName} size="xs" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.81rem] font-semibold leading-tight text-ink">
                            {person.displayName}
                          </span>
                          <span className="block truncate text-[0.69rem] text-ink-3">@{person.username}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {filtered.length === 0 ? (
                  <p className="px-2 py-4 text-center text-[0.79rem] text-ink-3">
                    No members match “{query.trim()}”.
                  </p>
                ) : null}
              </div>
              {query.trim() && filtered.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm w-fit"
                  onClick={() => {
                    const next = [...selectedIds];
                    for (const person of filtered) {
                      if (!selectedSet.has(person.id)) next.push(person.id);
                    }
                    onSelectedIdsChange(next);
                  }}
                >
                  Select all shown
                </button>
              ) : null}
            </>
          )}

          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}

      {showComments ? (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-field px-3.5 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[0.84rem] font-bold text-ink">
              <MessageCircle size={15} className="text-ink-3" aria-hidden="true" />
              Allow comments
            </div>
            <p className="mt-0.5 text-[0.76rem] leading-relaxed text-ink-3">
              {allowCommentsHint ??
                (visibility === 'private'
                  ? 'Comments can only be left once this dream is shared with someone.'
                  : 'People who can see this dream may leave a note. You can turn this off at any time.')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allowComments}
            aria-label="Allow comments"
            className="switch mt-0.5"
            onClick={() => onAllowCommentsChange(!allowComments)}
          />
        </div>
      ) : null}
    </div>
  );
}
