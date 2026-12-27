import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { normalizeTag } from '../lib/format';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  invalid?: boolean;
  maxTags?: number;
  describedBy?: string;
}

export function TagInput({
  value,
  onChange,
  suggestions = [],
  invalid = false,
  maxTags = 12,
  describedBy,
}: TagInputProps) {
  const inputId = useId();
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const selectedLower = useMemo(() => new Set(value.map((tag) => tag.toLowerCase())), [value]);

  const filteredSuggestions = useMemo(() => {
    const query = draft.trim().replace(/^#+/, '').toLowerCase();
    return suggestions
      .filter((tag) => !selectedLower.has(tag.toLowerCase()))
      .filter((tag) => (query ? tag.toLowerCase().includes(query) : true))
      .slice(0, 8);
  }, [draft, selectedLower, suggestions]);

  function addTags(raw: string) {
    const pieces = raw.split(',').map((piece) => normalizeTag(piece));
    if (pieces.every((piece) => !piece)) {
      setDraft('');
      return;
    }
    const next = [...value];
    const nextLower = new Set(next.map((tag) => tag.toLowerCase()));
    let message: string | null = null;
    for (const piece of pieces) {
      if (!piece) continue;
      if (nextLower.has(piece.toLowerCase())) continue;
      if (next.length >= maxTags) {
        message = `You can add up to ${maxTags} tags per dream.`;
        break;
      }
      next.push(piece);
      nextLower.add(piece.toLowerCase());
    }
    setNotice(message);
    onChange(next);
    setDraft('');
  }

  function removeTag(tag: string) {
    setNotice(null);
    onChange(value.filter((item) => item !== tag));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTags(draft);
    } else if (event.key === 'Backspace' && draft === '' && value.length > 0) {
      removeTag(value[value.length - 1]!);
    }
  }

  return (
    <div className="grid gap-2">
      {value.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {value.map((tag) => (
            <span key={tag} className="chip chip-tag">
              {tag}
              <button
                type="button"
                className="-mr-1 ml-0.5 grid h-4 w-4 place-items-center rounded-full text-ink-4 transition-colors hover:bg-surface-3 hover:text-ink"
                onClick={() => removeTag(tag)}
                aria-label={`Remove tag ${tag}`}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <input
          id={inputId}
          className="input"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setNotice(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (draft.trim()) addTags(draft);
          }}
          placeholder={value.length >= maxTags ? 'Tag limit reached' : 'Add a tag and press Enter…'}
          disabled={value.length >= maxTags}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          maxLength={40}
        />
        <button
          type="button"
          className="btn btn-secondary btn-icon shrink-0"
          onClick={() => addTags(draft)}
          disabled={!draft.trim() || value.length >= maxTags}
          aria-label="Add tag"
        >
          <Plus size={17} aria-hidden="true" />
        </button>
      </div>

      {filteredSuggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-4">Your tags</span>
          {filteredSuggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              className="chip chip-tag hover:border-line-strong hover:text-ink"
              onClick={() => addTags(tag)}
              title={`Add “${tag}”`}
            >
              {tag}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <span className="field-hint">Press Enter or comma to add. `#` is optional.</span>
        <span className="text-[11px] font-semibold tabular-nums text-ink-4">
          {value.length}/{maxTags}
        </span>
      </div>
      {notice ? (
        <p className="field-error" role="alert">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
