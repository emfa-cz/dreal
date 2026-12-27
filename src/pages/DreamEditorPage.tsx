import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bold,
  CircleAlert,
  Clock,
  Code,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  LoaderCircle,
  Quote,
  Save,
  Undo2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { api, ApiError, errorMessage } from '../lib/api';
import {
  SCALE_DEFINITIONS,
  cn,
  countWordsClient,
  formatMediumDate,
  localIsoToday,
  localTimeNow,
  normalizeTag,
  scaleLabel,
  type ScaleDefinition,
} from '../lib/format';
import {
  DREAM_TYPE_META,
  DREAM_TYPE_ORDER,
  REALITY_CHECK_OPTIONS,
  REALITY_CHECK_OTHER,
  isKnownRealityCheck,
} from '../lib/dreamMeta';
import type {
  DirectoryUser,
  DreamDetail,
  DreamPayload,
  DreamType,
  Preferences,
  Tag,
  Visibility,
} from '../lib/types';
import { Markdown } from '../components/Markdown';
import { TagInput } from '../components/TagInput';
import { VisibilityFields } from '../components/VisibilityFields';
import { PageHeader } from '../components/PageHeader';

interface FormState {
  title: string;
  dreamDate: string;
  dreamTime: string;
  types: DreamType[];
  content: string;
  mood: number;
  sleepQuality: number;
  clarity: number;
  realism: number;
  recall: number;
  sleepHours: string;
  lucidity: number | null;
  control: number | null;
  realityCheck: string;
  realityCheckOther: boolean;
  tags: string[];
  visibility: Visibility;
  selectedIds: string[];
  allowComments: boolean;
  favorite: boolean;
}

function makeDefaultForm(prefs?: Partial<Preferences>): FormState {
  const defaultVisibility: Visibility =
    prefs?.defaultVisibility === 'members' || prefs?.defaultVisibility === 'users'
      ? prefs.defaultVisibility
      : 'private';
  const selectedIds =
    defaultVisibility === 'users' && Array.isArray(prefs?.defaultShareIds) ? prefs.defaultShareIds : [];
  return {
    title: '',
    dreamDate: localIsoToday(),
    dreamTime: localTimeNow(),
    types: [],
    content: '',
    mood: 3,
    sleepQuality: 3,
    clarity: 3,
    realism: 3,
    recall: 3,
    sleepHours: '',
    lucidity: null,
    control: null,
    realityCheck: '',
    realityCheckOther: false,
    tags: [],
    visibility: defaultVisibility,
    selectedIds,
    allowComments: true,
    favorite: false,
  };
}

function dreamToForm(dream: DreamDetail): FormState {
  return {
    title: dream.title,
    dreamDate: dream.dreamDate,
    dreamTime: dream.dreamTime ?? '',
    types: [...dream.types],
    content: dream.content,
    mood: dream.mood,
    sleepQuality: dream.sleepQuality,
    clarity: dream.clarity,
    realism: dream.realism,
    recall: dream.recall,
    sleepHours: dream.sleepHours === null ? '' : String(dream.sleepHours),
    lucidity: dream.lucidity,
    control: dream.control,
    realityCheck: dream.realityCheck ?? '',
    realityCheckOther:
      dream.realityCheck !== null && dream.realityCheck !== '' && !isKnownRealityCheck(dream.realityCheck),
    tags: dream.tags.map((tag) => tag.name),
    visibility: dream.visibility,
    selectedIds: dream.shares.map((person) => person.id),
    allowComments: dream.allowComments,
    favorite: dream.favorite,
  };
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function sanitizeDraft(raw: string, base: FormState): FormState | null {
  let data: Partial<FormState> | null = null;
  try {
    data = JSON.parse(raw) as Partial<FormState>;
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;

  const scaleValue = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5 ? value : fallback;
  const nullableScale = (value: unknown, fallback: number | null): number | null =>
    value === null
      ? null
      : typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
        ? value
        : fallback;

  const types = Array.isArray(data.types)
    ? DREAM_TYPE_ORDER.filter((type) => data.types!.includes(type)).slice(0, 5)
    : base.types;
  const visibility =
    data.visibility === 'private' || data.visibility === 'members' || data.visibility === 'users'
      ? data.visibility
      : base.visibility;
  const rawTags = Array.isArray(data.tags)
    ? data.tags.filter((tag): tag is string => typeof tag === 'string')
    : base.tags;
  const seenTags = new Set<string>();
  const tags: string[] = [];
  for (const rawTag of rawTags) {
    const tag = normalizeTag(rawTag);
    if (!tag || seenTags.has(tag.toLowerCase())) continue;
    seenTags.add(tag.toLowerCase());
    tags.push(tag);
    if (tags.length >= 12) break;
  }
  const isLucid = types.includes('lucid');

  return {
    title: typeof data.title === 'string' ? data.title.slice(0, 160) : base.title,
    dreamDate:
      typeof data.dreamDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dreamDate)
        ? data.dreamDate
        : base.dreamDate,
    dreamTime:
      typeof data.dreamTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(data.dreamTime)
        ? data.dreamTime
        : base.dreamTime,
    types,
    content: typeof data.content === 'string' ? data.content.slice(0, 50_000) : base.content,
    mood: scaleValue(data.mood, base.mood),
    sleepQuality: scaleValue(data.sleepQuality, base.sleepQuality),
    clarity: scaleValue(data.clarity, base.clarity),
    realism: scaleValue(data.realism, base.realism),
    recall: scaleValue(data.recall, base.recall),
    sleepHours: typeof data.sleepHours === 'string' ? data.sleepHours.slice(0, 8) : base.sleepHours,
    lucidity: isLucid ? (nullableScale(data.lucidity, base.lucidity) ?? 3) : nullableScale(data.lucidity, base.lucidity),
    control: isLucid ? (nullableScale(data.control, base.control) ?? 3) : nullableScale(data.control, base.control),
    realityCheck:
      typeof data.realityCheck === 'string' ? data.realityCheck.slice(0, 80) : base.realityCheck,
    realityCheckOther:
      typeof data.realityCheckOther === 'boolean' ? data.realityCheckOther : base.realityCheckOther,
    tags,
    visibility,
    selectedIds: Array.isArray(data.selectedIds)
      ? data.selectedIds.filter((value): value is string => typeof value === 'string')
      : base.selectedIds,
    allowComments:
      typeof data.allowComments === 'boolean' ? data.allowComments : base.allowComments,
    favorite: typeof data.favorite === 'boolean' ? data.favorite : base.favorite,
  };
}

const FIVE_SCALES: Array<{ key: keyof Pick<FormState, 'mood' | 'sleepQuality' | 'clarity' | 'realism' | 'recall'>; def: ScaleDefinition }> = [
  { key: 'mood', def: SCALE_DEFINITIONS.mood },
  { key: 'sleepQuality', def: SCALE_DEFINITIONS.sleepQuality },
  { key: 'clarity', def: SCALE_DEFINITIONS.clarity },
  { key: 'realism', def: SCALE_DEFINITIONS.realism },
  { key: 'recall', def: SCALE_DEFINITIONS.recall },
];

function ScalePicker({
  def,
  value,
  onChange,
  compact = false,
}: {
  def: ScaleDefinition;
  value: number;
  onChange: (value: number) => void;
  compact?: boolean;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.78rem] font-bold text-ink-2">{def.label}</span>
        <span className="text-[0.71rem] font-semibold text-accent">{scaleLabel(def, value)}</span>
      </div>
      <div
        className={cn('scale-track mt-2', compact ? 'gap-1 p-1' : '')}
        role="radiogroup"
        aria-label={def.label}
      >
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            key={rating}
            type="button"
            role="radio"
            aria-checked={value === rating}
            aria-label={`${rating} — ${def.values[rating - 1]}`}
            className={cn('scale-btn', compact && '!h-8 !text-[0.78rem]')}
            onClick={() => onChange(rating)}
          >
            {rating}
          </button>
        ))}
      </div>
      {!compact ? (
        <div className="mt-1.5 flex justify-between text-[0.67rem] font-medium text-ink-4">
          <span>{def.low}</span>
          <span>{def.high}</span>
        </div>
      ) : null}
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading editor">
      <div className="grid gap-3">
        <div className="skeleton h-3 w-28" />
        <div className="skeleton h-10 w-1/2 max-w-md" />
        <div className="skeleton h-4 w-2/3 max-w-lg" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="grid gap-5">
          <div className="panel h-[260px] p-5">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton mt-4 h-11 w-full" />
            <div className="skeleton mt-4 h-11 w-full" />
          </div>
          <div className="panel h-[460px] p-5">
            <div className="skeleton h-4 w-32" />
            <div className="skeleton mt-4 h-[360px] w-full" />
          </div>
        </div>
        <div className="grid gap-5">
          <div className="panel h-[420px] p-5">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton mt-4 h-[320px] w-full" />
          </div>
          <div className="panel h-[280px] p-5">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton mt-4 h-[190px] w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function DreamEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  useDocumentTitle(isNew ? 'New dream' : 'Edit dream');

  const { user, meta } = useAuth();
  const multiUser = meta?.multiUser ?? false;
  const { toast } = useToast();
  const navigate = useNavigate();

  const draftKey = isNew ? 'dreal:draft:new' : id ? `dreal:draft:edit:${id}` : null;
  const backHref = id ? `/journal/${id}` : '/journal';

  const [form, setForm] = useState<FormState>(() => makeDefaultForm(user?.preferences));
  const [baseForm, setBaseForm] = useState<FormState>(() => makeDefaultForm(user?.preferences));
  const [dream, setDream] = useState<DreamDetail | null>(null);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ title: string; message: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [editorTab, setEditorTab] = useState<'write' | 'preview'>('write');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setReady(false);
    setDraftRestored(false);
    setErrors({});
    setFormError(null);

    const base = isNew
      ? makeDefaultForm(user?.preferences)
      : makeDefaultForm(); // replaced once the dream loads
    const directoryRequest = api<{ users: DirectoryUser[] }>('/api/users/directory', {
      signal: controller.signal,
    });
    const tagsRequest = api<{ tags: Tag[] }>('/api/tags?limit=50', { signal: controller.signal });
    const dreamRequest: Promise<{ dream: DreamDetail } | null> = id
      ? api<{ dream: DreamDetail }>(`/api/dreams/${id}`, { signal: controller.signal })
      : Promise.resolve(null);

    setDirectoryLoading(true);

    Promise.all([directoryRequest, tagsRequest, dreamRequest])
      .then(([directoryResponse, tagsResponse, dreamResponse]) => {
        setDirectory(directoryResponse.users);
        setTagSuggestions(
          tagsResponse.tags
            .map((tag) => tag.name)
            .filter((name): name is string => typeof name === 'string'),
        );

        let nextBase = base;
        if (dreamResponse) {
          const loaded = dreamResponse.dream;
          if (!loaded.permissions.canEdit) {
            setLoadError({
              title: 'This dream belongs to someone else',
              message: 'Only the owner can edit a dream. You can still read it on its page.',
            });
            return;
          }
          setDream(loaded);
          nextBase = dreamToForm(loaded);
        } else {
          setDream(null);
        }
        setBaseForm(nextBase);
        setForm(nextBase);

        if (draftKey) {
          try {
            const raw = window.localStorage.getItem(draftKey);
            if (raw) {
              const restored = sanitizeDraft(raw, nextBase);
              if (restored && JSON.stringify(restored) !== JSON.stringify(nextBase)) {
                setForm(restored);
                setDraftRestored(true);
              } else if (raw) {
                window.localStorage.removeItem(draftKey);
              }
            }
          } catch {
            // Storage can be unavailable (private mode); editing still works without drafts.
          }
        }
        setReady(true);
      })
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        if (caught instanceof ApiError && caught.status === 404) {
          setLoadError({
            title: 'Dream not found',
            message: 'This dream may have been deleted, or it isn’t available to you.',
          });
        } else {
          setLoadError({
            title: 'Could not open the editor',
            message: errorMessage(caught, 'Please check your connection and try again.'),
          });
        }
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setLoading(false);
        setDirectoryLoading(false);
      });

    return () => controller.abort();
    // Prefs and user identity are read once per load on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew, draftKey, reloadKey]);

  // Keep drafts in localStorage while the editor has unsaved changes.
  useEffect(() => {
    if (!ready || !draftKey) return;
    const dirty = JSON.stringify(form) !== JSON.stringify(baseForm);
    try {
      if (dirty) {
        window.localStorage.setItem(draftKey, JSON.stringify(form));
        setDraftSaved(true);
      } else {
        window.localStorage.removeItem(draftKey);
        setDraftSaved(false);
      }
    } catch {
      setDraftSaved(false);
    }
  }, [form, baseForm, ready, draftKey]);

  const clearError = useCallback((key: string) => {
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setFormError(null);
  }, []);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    clearError(key);
  }

  const isLucid = form.types.includes('lucid');

  function toggleType(type: DreamType) {
    setForm((current) => {
      if (current.types.includes(type)) {
        return { ...current, types: current.types.filter((item) => item !== type) };
      }
      if (current.types.length >= 5) return current;
      const nextTypes = DREAM_TYPE_ORDER.filter((item) => item === type || current.types.includes(item));
      return {
        ...current,
        types: nextTypes,
        lucidity: type === 'lucid' ? (current.lucidity ?? 3) : current.lucidity,
        control: type === 'lucid' ? (current.control ?? 3) : current.control,
      };
    });
    clearError('types');
  }

  function discardDraft() {
    if (draftKey) {
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
    }
    setForm(baseForm);
    setDraftRestored(false);
    setDraftSaved(false);
    setErrors({});
    setFormError(null);
    toast({ tone: 'info', title: 'Draft discarded', description: isNew ? 'Started a fresh entry.' : 'Restored the saved version of this dream.' });
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    const title = form.title.trim();
    if (!title) next.title = 'Give your dream a title.';
    else if (title.length > 160) next.title = 'Titles can be up to 160 characters.';

    if (!form.dreamDate) next.dreamDate = 'Pick the night this dream belongs to.';
    else if (!isValidIsoDate(form.dreamDate)) next.dreamDate = 'Enter a valid date.';
    else {
      const tomorrowUtc = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      if (form.dreamDate > tomorrowUtc) next.dreamDate = 'Dream date cannot be in the future.';
    }

    if (form.dreamTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.dreamTime)) {
      next.dreamTime = 'Enter a valid time (HH:MM).';
    }

    if (form.types.length === 0) next.types = 'Choose at least one dream type.';
    else if (form.types.length > 5) next.types = 'Choose up to 5 dream types.';

    if (form.content.length > 50_000) {
      next.content = 'This dream is too long to save (50,000 characters max).';
    }

    if (form.sleepHours.trim() !== '') {
      const hours = Number(form.sleepHours);
      if (!Number.isFinite(hours)) next.sleepHours = 'Hours slept must be a number.';
      else if (hours < 0) next.sleepHours = 'Hours slept cannot be negative.';
      else if (hours > 24) next.sleepHours = 'Hours slept cannot exceed 24.';
    }

    if (isLucid) {
      if (form.lucidity !== null && (form.lucidity < 1 || form.lucidity > 5)) {
        next.lucidity = 'Lucidity must be between 1 and 5.';
      }
      if (form.control !== null && (form.control < 1 || form.control > 5)) {
        next.control = 'Dream control must be between 1 and 5.';
      }
      if (form.realityCheck.trim().length > 80) {
        next.realityCheck = 'Keep reality checks under 80 characters.';
      }
    }

    if (form.tags.length > 12) next.tags = 'Add up to 12 tags.';

    if (form.visibility === 'users' && form.selectedIds.length === 0) {
      next.sharedWithUserIds = 'Choose at least one person, or change who can see this dream.';
    }
    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError('Please fix the highlighted fields before saving.');
      setEditorTab('write');
      return;
    }

    const lucidValue = isLucid ? (form.lucidity ?? 3) : null;
    const controlValue = isLucid ? (form.control ?? 3) : null;
    const payload: DreamPayload = {
      title: form.title.trim(),
      content: form.content.replace(/\r\n/g, '\n'),
      dreamDate: form.dreamDate,
      dreamTime: form.dreamTime || null,
      types: form.types,
      mood: form.mood,
      sleepQuality: form.sleepQuality,
      clarity: form.clarity,
      realism: form.realism,
      recall: form.recall,
      sleepHours: form.sleepHours.trim() === '' ? null : Number(form.sleepHours),
      lucidity: lucidValue,
      control: controlValue,
      realityCheck: isLucid ? (form.realityCheck.trim() || null) : null,
      tags: form.tags,
      visibility: form.visibility,
      sharedWithUserIds: form.visibility === 'users' ? form.selectedIds : [],
      allowComments: form.allowComments,
    };
    if (!isNew) payload.favorite = form.favorite;

    setSaving(true);
    try {
      const response = isNew
        ? await api<{ dream: DreamDetail }>('/api/dreams', { method: 'POST', body: payload })
        : await api<{ dream: DreamDetail }>(`/api/dreams/${id}`, { method: 'PUT', body: payload });

      if (draftKey) {
        try {
          window.localStorage.removeItem(draftKey);
        } catch {
          // ignore storage issues
        }
      }
      setReady(false);
      toast({
        tone: 'success',
        title: isNew ? 'Dream saved' : 'Changes saved',
        description: isNew
          ? 'Added to your journal. You can keep refining it whenever you like.'
          : 'Your dream has been updated.',
      });
      navigate(`/journal/${response.dream.id}`, { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.fieldErrors) {
          setErrors((current) => ({ ...current, ...caught.fieldErrors }));
        }
        setFormError(caught.message);
        if (caught.fieldErrors?.sharedWithUserIds && form.visibility === 'users') {
          // Keep the error next to the recipients picker.
        }
      } else {
        setFormError(errorMessage(caught, 'Could not save your dream. Please try again.'));
      }
    } finally {
      setSaving(false);
    }
  }

  // Markdown toolbar helpers
  function wrapSelection(before: string, after: string, placeholder: string) {
    const el = textareaRef.current;
    const value = form.content;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const selected = value.slice(start, end);
    const inner = selected || placeholder;
    const next = value.slice(0, start) + before + inner + after + value.slice(end);
    update('content', next);
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const selectionStart = start + before.length;
      el.setSelectionRange(selectionStart, selectionStart + inner.length);
    });
  }

  function prefixLines(prefix: string, placeholder: string) {
    const el = textareaRef.current;
    const value = form.content;
    const selectionStart = el?.selectionStart ?? value.length;
    const selectionEnd = el?.selectionEnd ?? selectionStart;
    const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
    const nextBreak = value.indexOf('\n', selectionEnd);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    const block = value.slice(lineStart, lineEnd) || placeholder;
    const prefixed = block
      .split('\n')
      .map((line) => `${prefix}${line}`)
      .join('\n');
    const next = value.slice(0, lineStart) + prefixed + value.slice(lineEnd);
    update('content', next);
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const caret = lineStart + prefixed.length;
      el.setSelectionRange(caret, caret);
    });
  }

  const wordCount = useMemo(() => countWordsClient(form.content), [form.content]);
  const selectedTypeHint =
    form.types.length === 1 ? DREAM_TYPE_META[form.types[0]!].description : null;

  if (loading) return <EditorSkeleton />;

  if (loadError) {
    return (
      <div className="panel mx-auto mt-8 grid max-w-xl place-items-center gap-3 p-9 text-center">
        <div className="empty-orb">
          <CircleAlert size={25} aria-hidden="true" />
        </div>
        <h1 className="display text-[1.7rem]">{loadError.title}</h1>
        <p className="lede max-w-md text-[0.88rem]">{loadError.message}</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Link to={backHref} className="btn btn-secondary">
            <ArrowLeft size={15} aria-hidden="true" />
            {id ? 'Back to dream' : 'Back to journal'}
          </Link>
          <button type="button" className="btn btn-primary" onClick={() => setReloadKey((key) => key + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const selectedShareError = errors.sharedWithUserIds ?? errors.visibility ?? null;

  return (
    <div>
      <Link
        to={backHref}
        className="mb-4 inline-flex items-center gap-1.5 text-[0.79rem] font-semibold text-ink-3 transition-colors hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        {id ? 'Back to dream' : 'Back to journal'}
      </Link>

      <PageHeader
        eyebrow={isNew ? 'New entry' : `Editing · ${dream ? formatMediumDate(dream.dreamDate) : ''}`}
        title={isNew ? 'Capture the night' : 'Refine this dream'}
        description={
          isNew
            ? 'Write it while it’s still close. A few fragments count — you can shape the rest later.'
            : 'Adjust the words, ratings or who can see it. Changes are saved when you’re ready.'
        }
        actions={
          <>
            <Link to={backHref} className="btn btn-secondary">
              Cancel
            </Link>
            <button type="submit" form="dream-form" className="btn btn-primary" disabled={saving}>
              {saving ? (
                <LoaderCircle size={16} className="spin" aria-hidden="true" />
              ) : (
                <Save size={16} aria-hidden="true" />
              )}
              {saving ? 'Saving…' : isNew ? 'Save dream' : 'Save changes'}
            </button>
          </>
        }
      />

      {draftRestored ? (
        <div className="callout callout-accent mb-5 items-center">
          <Undo2 size={16} className="shrink-0 text-accent" aria-hidden="true" />
          <span className="flex-1">
            We restored an unsaved draft from this device. Review it, then save when you’re happy.
          </span>
          <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={discardDraft}>
            Discard draft
          </button>
        </div>
      ) : null}

      {formError ? (
        <div className="callout callout-danger mb-5" role="alert">
          <CircleAlert size={17} className="shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <form id="dream-form" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-6">
          {/* The dream itself — full width so there is room to write */}
          <div className="grid gap-5">
            <section className="panel grid gap-5 p-5 sm:p-6" aria-labelledby="editor-basics-title">
              <div>
                <p className="eyebrow">The essentials</p>
                <h2 id="editor-basics-title" className="display mt-1 text-[1.5rem]">
                  What happened?
                </h2>
              </div>

              <label className="field">
                <span className="field-label">
                  Title
                  <span className="optional tabular-nums">{form.title.trim().length}/160</span>
                </span>
                <input
                  className="input input-lg font-semibold"
                  name="title"
                  value={form.title}
                  onChange={(event) => update('title', event.target.value)}
                  maxLength={160}
                  placeholder="A name for this dream…"
                  aria-invalid={errors.title ? true : undefined}
                  autoFocus={isNew}
                />
                {errors.title ? <span className="field-error">{errors.title}</span> : null}
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field">
                  <span className="field-label">Dream date</span>
                  <input
                    type="date"
                    className="input"
                    name="dreamDate"
                    value={form.dreamDate}
                    onChange={(event) => update('dreamDate', event.target.value)}
                    aria-invalid={errors.dreamDate ? true : undefined}
                  />
                  {errors.dreamDate ? <span className="field-error">{errors.dreamDate}</span> : null}
                </label>
                <label className="field">
                  <span className="field-label">
                    Time <span className="optional">optional</span>
                  </span>
                  <div className="relative">
                    <input
                      type="time"
                      className="input"
                      name="dreamTime"
                      value={form.dreamTime}
                      onChange={(event) => update('dreamTime', event.target.value)}
                      aria-invalid={errors.dreamTime ? true : undefined}
                    />
                    <Clock
                      size={14}
                      className="pointer-events-none absolute right-9 top-1/2 hidden -translate-y-1/2 text-ink-4 sm:block"
                      aria-hidden="true"
                    />
                  </div>
                  {errors.dreamTime ? <span className="field-error">{errors.dreamTime}</span> : null}
                </label>
              </div>

              <div>
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <span className="field-label">
                    Dream types
                    <span className="optional tabular-nums">{form.types.length}/5</span>
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Dream types">
                  {DREAM_TYPE_ORDER.map((type) => {
                    const meta = DREAM_TYPE_META[type];
                    const Icon = meta.icon;
                    const selected = form.types.includes(type);
                    const disabled = !selected && form.types.length >= 5;
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={selected}
                        data-checked={selected ? 'true' : 'false'}
                        disabled={disabled}
                        title={meta.description}
                        className="choice items-center !gap-2.5 !px-3 !py-2.5 disabled:cursor-not-allowed disabled:opacity-45"
                        onClick={() => toggleType(type)}
                      >
                        <span
                          className={cn(
                            'grid h-8 w-8 shrink-0 place-items-center rounded-lg border',
                            selected
                              ? 'border-accent/30 bg-accent/15 text-accent'
                              : 'border-line bg-surface-2 text-ink-3',
                          )}
                          aria-hidden="true"
                        >
                          <Icon size={15} strokeWidth={1.9} />
                        </span>
                        <span className="min-w-0 text-left">
                          <span className="block text-[0.82rem] font-bold leading-tight text-ink">
                            {meta.label}
                          </span>
                          <span className="mt-0.5 line-clamp-1 block text-[0.69rem] leading-snug text-ink-3">
                            {meta.description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.types ? (
                  <p className="field-error mt-2" role="alert">
                    {errors.types}
                  </p>
                ) : selectedTypeHint ? (
                  <p className="field-hint mt-2">{selectedTypeHint}</p>
                ) : null}
              </div>
            </section>

            <section className="panel grid gap-4 p-5 sm:p-6" aria-labelledby="editor-content-title">
              <div>
                <p className="eyebrow">The dream</p>
                <h2 id="editor-content-title" className="display mt-1 text-[1.5rem]">
                  Tell it in your own words
                </h2>
              </div>

              <div className="editor-shell">
                <div className="editor-bar">
                  {editorTab === 'write' ? (
                    <div className="editor-tools" role="toolbar" aria-label="Markdown formatting">
                      <button
                        type="button"
                        className="editor-tool"
                        title="Bold"
                        aria-label="Bold"
                        onClick={() => wrapSelection('**', '**', 'bold text')}
                      >
                        <Bold size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="editor-tool"
                        title="Italic"
                        aria-label="Italic"
                        onClick={() => wrapSelection('*', '*', 'italic text')}
                      >
                        <Italic size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="editor-tool"
                        title="Heading"
                        aria-label="Heading"
                        onClick={() => prefixLines('## ', 'Heading')}
                      >
                        <Heading2 size={15} aria-hidden="true" />
                      </button>
                      <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
                      <button
                        type="button"
                        className="editor-tool"
                        title="Bullet list"
                        aria-label="Bullet list"
                        onClick={() => prefixLines('- ', 'List item')}
                      >
                        <List size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="editor-tool"
                        title="Numbered list"
                        aria-label="Numbered list"
                        onClick={() => prefixLines('1. ', 'List item')}
                      >
                        <ListOrdered size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="editor-tool"
                        title="Quote"
                        aria-label="Quote"
                        onClick={() => prefixLines('> ', 'Quote')}
                      >
                        <Quote size={15} aria-hidden="true" />
                      </button>
                      <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
                      <button
                        type="button"
                        className="editor-tool"
                        title="Inline code"
                        aria-label="Inline code"
                        onClick={() => wrapSelection('`', '`', 'code')}
                      >
                        <Code size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="editor-tool"
                        title="Link"
                        aria-label="Link"
                        onClick={() => wrapSelection('[', '](https://)', 'link text')}
                      >
                        <Link2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <span className="px-1.5 text-[0.74rem] font-semibold text-ink-3">
                      Previewing your dream
                    </span>
                  )}

                  <div className="segmented" role="tablist" aria-label="Editor mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorTab === 'write'}
                      onClick={() => setEditorTab('write')}
                    >
                      Write
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editorTab === 'preview'}
                      onClick={() => setEditorTab('preview')}
                    >
                      <Eye size={13} aria-hidden="true" />
                      Preview
                    </button>
                  </div>
                </div>

                {editorTab === 'write' ? (
                  <textarea
                    ref={textareaRef}
                    className="editor-textarea"
                    name="content"
                    value={form.content}
                    onChange={(event) => update('content', event.target.value)}
                    placeholder="I was standing in…&#10;&#10;Write whatever you remember: places, people, feelings, the impossible parts. Markdown works here if you like headings, lists or emphasis."
                    spellCheck
                    aria-label="Dream description"
                    aria-invalid={errors.content ? true : undefined}
                  />
                ) : (
                  <div className="editor-preview">
                    {form.content.trim() ? (
                      <Markdown compact>{form.content}</Markdown>
                    ) : (
                      <p className="text-[0.88rem] italic text-ink-4">
                        Nothing to preview yet. Switch back to Write and start describing your dream.
                      </p>
                    )}
                  </div>
                )}

                <div className="editor-foot">
                  <span className="tabular-nums">
                    {wordCount} {wordCount === 1 ? 'word' : 'words'} · {form.content.length.toLocaleString('en-US')} / 50,000 characters
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    {draftSaved && JSON.stringify(form) !== JSON.stringify(baseForm) ? (
                      <>
                        <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                        Draft kept on this device
                      </>
                    ) : (
                      'Markdown supported'
                    )}
                  </span>
                </div>
              </div>
              {errors.content ? (
                <p className="field-error" role="alert">
                  {errors.content}
                </p>
              ) : null}
            </section>

            <section className="panel grid gap-4 p-5 sm:p-6" aria-labelledby="editor-tags-title">
              <div>
                <p className="eyebrow">Threads to follow</p>
                <h2 id="editor-tags-title" className="display mt-1 text-[1.5rem]">
                  Tags
                </h2>
                <p className="field-hint mt-1">
                  People, places, feelings or symbols — tags make it easy to spot what recurs across nights.
                </p>
              </div>
              <TagInput
                value={form.tags}
                onChange={(tags) => update('tags', tags)}
                suggestions={tagSuggestions}
                invalid={Boolean(errors.tags)}
              />
              {errors.tags ? (
                <p className="field-error" role="alert">
                  {errors.tags}
                </p>
              ) : null}
            </section>
          </div>

          {/* Ratings, lucidity and sharing sit below, in their own columns */}
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <section className="panel grid gap-4 p-5" aria-labelledby="editor-ratings-title">
              <div>
                <p className="eyebrow">The aftertaste</p>
                <h2 id="editor-ratings-title" className="display mt-1 text-[1.5rem]">
                  How it felt
                </h2>
                <p className="field-hint mt-1">
                  These feed your insights. Trust your first instinct — 1 is low, 5 is high.
                </p>
              </div>

              <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
                {FIVE_SCALES.map(({ key, def }) => (
                  <ScalePicker
                    key={key}
                    def={def}
                    value={form[key]}
                    onChange={(value) => update(key, value)}
                    compact
                  />
                ))}
              </div>

              <div className="border-t border-line pt-4">
                <label className="field max-w-[220px]">
                  <span className="field-label">
                    Hours slept <span className="optional">optional</span>
                  </span>
                  <div className="relative">
                    <input
                      type="number"
                      className="input input-sm pr-14 tabular-nums"
                      name="sleepHours"
                      inputMode="decimal"
                      min={0}
                      max={24}
                      step={0.5}
                      value={form.sleepHours}
                      onChange={(event) => update('sleepHours', event.target.value)}
                      placeholder="e.g. 7.5"
                      aria-invalid={errors.sleepHours ? true : undefined}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.74rem] font-semibold text-ink-4">
                      hours
                    </span>
                  </div>
                  {errors.sleepHours ? (
                    <span className="field-error">{errors.sleepHours}</span>
                  ) : (
                    <span className="field-hint">Time asleep, if you know it.</span>
                  )}
                </label>
              </div>
            </section>

            {isLucid ? (
              <section
                className="panel rise-in grid gap-4 border-accent/25 p-5"
                aria-labelledby="editor-lucid-title"
              >
                <div>
                  <p className="eyebrow !text-accent">Lucid layer</p>
                  <h2 id="editor-lucid-title" className="display mt-1 text-[1.5rem]">
                    Inside the lucid dream
                  </h2>
                  <p className="field-hint mt-1">
                    A little extra detail for nights when you knew you were dreaming.
                  </p>
                </div>

                <div className="grid gap-4">
                  <ScalePicker
                    def={SCALE_DEFINITIONS.lucidity}
                    value={form.lucidity ?? 3}
                    onChange={(value) => update('lucidity', value)}
                    compact
                  />
                  <ScalePicker
                    def={SCALE_DEFINITIONS.control}
                    value={form.control ?? 3}
                    onChange={(value) => update('control', value)}
                    compact
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="reality-check">
                    Reality check <span className="optional">optional</span>
                  </label>
                  <select
                    id="reality-check"
                    className="select input-sm"
                    name="realityCheck"
                    value={
                      form.realityCheckOther
                        ? REALITY_CHECK_OTHER
                        : isKnownRealityCheck(form.realityCheck)
                          ? form.realityCheck
                          : ''
                    }
                    onChange={(event) => {
                      const value = event.target.value;
                      setForm((current) =>
                        value === REALITY_CHECK_OTHER
                          ? { ...current, realityCheckOther: true }
                          : { ...current, realityCheckOther: false, realityCheck: value },
                      );
                      clearError('realityCheck');
                    }}
                    aria-invalid={errors.realityCheck ? true : undefined}
                  >
                    <option value="">No reality check</option>
                    {REALITY_CHECK_OPTIONS.map((check) => (
                      <option key={check} value={check}>
                        {check}
                      </option>
                    ))}
                    <option value={REALITY_CHECK_OTHER}>Something else…</option>
                  </select>
                  {form.realityCheckOther ? (
                    <input
                      className="input input-sm mt-2"
                      name="realityCheckCustom"
                      value={form.realityCheck}
                      onChange={(event) => update('realityCheck', event.target.value)}
                      maxLength={80}
                      placeholder="Describe the check in a few words…"
                      aria-label="Custom reality check"
                      aria-invalid={errors.realityCheck ? true : undefined}
                      autoFocus
                    />
                  ) : null}
                  {errors.realityCheck ? (
                    <span className="field-error">{errors.realityCheck}</span>
                  ) : (
                    <span className="field-hint">
                      Pick the check you used — these feed your reality-check stats. Choose “Something
                      else…” to describe your own.
                    </span>
                  )}
                </div>
              </section>
            ) : (
              <div className="callout">
                <CircleAlert size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                <span>
                  Mark this dream as <strong className="font-bold text-ink">Lucid</strong> above to add
                  lucidity, control and reality-check notes.
                </span>
              </div>
            )}

            {multiUser ? (
            <section className="panel grid gap-4 p-5" aria-labelledby="editor-sharing-title">
              <div>
                <p className="eyebrow">Privacy</p>
                <h2 id="editor-sharing-title" className="display mt-1 text-[1.5rem]">
                  Who can see it?
                </h2>
              </div>
              <VisibilityFields
                visibility={form.visibility}
                onVisibilityChange={(visibility) => {
                  update('visibility', visibility);
                  clearError('sharedWithUserIds');
                }}
                directory={directory}
                selectedIds={form.selectedIds}
                onSelectedIdsChange={(ids) => {
                  update('selectedIds', ids);
                  clearError('sharedWithUserIds');
                }}
                allowComments={form.allowComments}
                onAllowCommentsChange={(allow) => update('allowComments', allow)}
                directoryLoading={directoryLoading}
                error={selectedShareError}
              />
            </section>
            ) : null}

            <div className="panel flex flex-wrap items-center justify-between gap-3 p-4 lg:col-span-2">
              <span className="inline-flex items-center gap-2 text-[0.75rem] font-medium text-ink-3">
                {draftSaved ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                    Draft kept on this device
                  </>
                ) : (
                  'Nothing unsaved right now'
                )}
              </span>
              <div className="flex items-center gap-2">
                <Link to={backHref} className="btn btn-secondary btn-sm">
                  Cancel
                </Link>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving ? (
                    <LoaderCircle size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Save size={14} aria-hidden="true" />
                  )}
                  {saving ? 'Saving…' : isNew ? 'Save dream' : 'Save changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
