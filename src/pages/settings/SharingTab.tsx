import { useEffect, useState } from 'react';
import { CircleAlert, Eye, LoaderCircle, RotateCcw, Save, Share2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api, ApiError, errorMessage } from '../../lib/api';
import { VISIBILITY_META } from '../../lib/dreamMeta';
import type { DirectoryUser, Preferences, User, Visibility } from '../../lib/types';
import { VisibilityFields } from '../../components/VisibilityFields';

export function SharingTab() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();

  const [visibility, setVisibility] = useState<Visibility>(user?.preferences.defaultVisibility ?? 'private');
  const [selectedIds, setSelectedIds] = useState<string[]>(user?.preferences.defaultShareIds ?? []);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [directoryReloadKey, setDirectoryReloadKey] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setVisibility(user.preferences.defaultVisibility);
    setSelectedIds(user.preferences.defaultShareIds ?? []);
    setFieldError(null);
    setFormError(null);
  }, [user?.id, user?.preferences.defaultVisibility, user?.preferences.defaultShareIds, user]);

  useEffect(() => {
    const controller = new AbortController();
    setDirectoryLoading(true);
    setDirectoryError(null);
    api<{ users: DirectoryUser[] }>('/api/users/directory', { signal: controller.signal })
      .then((response) => setDirectory(response.users))
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setDirectoryError(errorMessage(caught, 'Could not load the member directory.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setDirectoryLoading(false);
      });
    return () => controller.abort();
  }, [directoryReloadKey]);

  if (!user) return null;

  const prefs = user.preferences;
  const recipientsForSave = visibility === 'users' ? selectedIds : [];
  const dirty =
    visibility !== prefs.defaultVisibility ||
    JSON.stringify(recipientsForSave) !== JSON.stringify(prefs.defaultShareIds ?? []);

  const visibilityMeta = VISIBILITY_META[visibility];
  const VisibilityIcon = visibilityMeta.icon;

  function resetForm() {
    setVisibility(prefs.defaultVisibility);
    setSelectedIds(prefs.defaultShareIds ?? []);
    setFieldError(null);
    setFormError(null);
  }

  async function handleSave() {
    setFormError(null);
    setFieldError(null);
    if (visibility === 'users' && selectedIds.length === 0) {
      setFieldError('Choose at least one person, or pick a different default visibility.');
      return;
    }
    setSaving(true);
    try {
      const payload: Partial<Preferences> = {
        defaultVisibility: visibility,
        defaultShareIds: recipientsForSave,
      };
      const response = await api<{ user: User }>('/api/me/preferences', {
        method: 'PATCH',
        body: payload,
      });
      setUser(response.user);
      toast({
        tone: 'success',
        title: 'Sharing defaults saved',
        description: 'New dreams will start with these privacy settings.',
      });
    } catch (caught) {
      if (caught instanceof ApiError) {
        const nextField = caught.fieldErrors?.sharedWithUserIds ?? caught.fieldErrors?.defaultShareIds;
        if (nextField) setFieldError(nextField);
        setFormError(caught.message);
      } else {
        setFormError(errorMessage(caught, 'Could not save sharing defaults. Please try again.'));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <section className="panel p-5 sm:p-6" aria-labelledby="sharing-defaults-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <p className="eyebrow">New dreams start here</p>
            <h2 id="sharing-defaults-title" className="settings-section-title mt-1">
              Default sharing
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              Choose who can see each new dream before you save it. You can always change visibility on
              an individual dream — these defaults never rewrite existing entries.
            </p>
          </div>
          <span className="badge">
            <Share2 size={12} aria-hidden="true" />
            Per-dream override
          </span>
        </div>

        {formError ? (
          <div className="callout callout-danger mt-4" role="alert">
            <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="mt-5">
          {directoryError ? (
            <div className="callout callout-danger mb-4 items-center">
              <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
              <span className="flex-1">{directoryError}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm shrink-0"
                onClick={() => setDirectoryReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </div>
          ) : null}
          <VisibilityFields
            visibility={visibility}
            onVisibilityChange={(next) => {
              setVisibility(next);
              setFieldError(null);
              setFormError(null);
            }}
            directory={directory}
            selectedIds={selectedIds}
            onSelectedIdsChange={(ids) => {
              setSelectedIds(ids);
              setFieldError(null);
              setFormError(null);
            }}
            allowComments
            onAllowCommentsChange={() => undefined}
            directoryLoading={directoryLoading}
            error={fieldError}
            showComments={false}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-[0.75rem] font-medium text-ink-3">
            {dirty ? 'You have unsaved changes.' : 'Defaults are up to date.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={resetForm}
              disabled={!dirty || saving}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSave}
              disabled={!dirty || saving}
            >
              {saving ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <Save size={15} aria-hidden="true" />
              )}
              {saving ? 'Saving…' : 'Save defaults'}
            </button>
          </div>
        </div>
      </section>

      <aside className="grid gap-5">
        <section className="panel p-5" aria-label="Default visibility summary">
          <p className="eyebrow">Preview</p>
          <h2 className="settings-section-title mt-1">A new dream would be</h2>
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-line bg-field p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
              <VisibilityIcon size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[0.9rem] font-bold text-ink">
                <Eye size={14} className="text-ink-3" aria-hidden="true" />
                {visibilityMeta.label}
              </div>
              <p className="mt-1 text-[0.78rem] leading-relaxed text-ink-3">
                {visibility === 'private'
                  ? 'Only you can open it, react or comment.'
                  : visibility === 'members'
                    ? 'Every active member of this Dreal instance can read it and join the conversation.'
                    : selectedIds.length === 0
                      ? 'Choose one or more people to share with.'
                      : `Shared only with ${selectedIds.length} ${selectedIds.length === 1 ? 'person' : 'people'} you pick.`}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[0.75rem] leading-relaxed text-ink-3">
            Comments are enabled by default on new dreams and can be turned off per dream in the
            editor.
          </p>
        </section>

        <div className="callout">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <span>
            Sharing is always one-directional and explicit: you choose each dream’s audience, and only
            you can edit, delete or change who sees it.
          </span>
        </div>
      </aside>
    </div>
  );
}
