import { useEffect, useState, type FormEvent } from 'react';
import { AtSign, CircleAlert, LoaderCircle, Save, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api, ApiError, errorMessage } from '../../lib/api';
import { formatCompactDate } from '../../lib/format';
import { validateDisplayName, validateEmail } from '../../lib/password';
import type { User } from '../../lib/types';
import { Avatar } from '../../components/Avatar';

export function ProfileTab() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
    setEmail(user?.email ?? '');
    setFieldErrors({});
    setFormError(null);
  }, [user?.id, user?.displayName, user?.email]);

  if (!user) return null;

  const normalizedName = displayName.trim();
  const normalizedEmail = email.trim();
  const dirty = normalizedName !== user.displayName || (normalizedEmail || null) !== (user.email ?? null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const nextErrors: Record<string, string> = {};
    const nameIssue = validateDisplayName(displayName);
    const emailIssue = validateEmail(email);
    if (nameIssue) nextErrors.displayName = nameIssue;
    if (emailIssue) nextErrors.email = emailIssue;
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }

    setBusy(true);
    try {
      const response = await api<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: { displayName: normalizedName, email: normalizedEmail || null },
      });
      setUser(response.user);
      setFieldErrors({});
      toast({
        tone: 'success',
        title: 'Profile updated',
        description: 'Your details are saved across Dreal.',
      });
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.fieldErrors) setFieldErrors(caught.fieldErrors);
        setFormError(caught.message);
      } else {
        setFormError(errorMessage(caught, 'Could not save your profile. Please try again.'));
      }
    } finally {
      setBusy(false);
    }
  }

  function resetForm() {
    setDisplayName(user?.displayName ?? '');
    setEmail(user?.email ?? '');
    setFieldErrors({});
    setFormError(null);
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <section className="panel p-5 sm:p-6" aria-labelledby="profile-form-title">
        <p className="eyebrow">How you appear</p>
        <h2 id="profile-form-title" className="settings-section-title mt-1">
          Profile details
        </h2>
        <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
          Your display name is shown to members you share dreams with. Your username is how you sign in
          and is visible alongside your name to those members.
        </p>

        <form className="mt-5 grid gap-4" onSubmit={handleSubmit} noValidate>
          {formError ? (
            <div className="callout callout-danger" role="alert">
              <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">
              Display name
              <span className="optional tabular-nums">{displayName.trim().length}/50</span>
            </span>
            <input
              className="input"
              name="displayName"
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                setFieldErrors((current) => ({ ...current, displayName: '' }));
                setFormError(null);
              }}
              autoComplete="name"
              maxLength={50}
              placeholder="How should Dreal greet you?"
              aria-invalid={fieldErrors.displayName ? true : undefined}
            />
            {fieldErrors.displayName ? (
              <span className="field-error">{fieldErrors.displayName}</span>
            ) : (
              <span className="field-hint">Usually your first name or a nickname.</span>
            )}
          </label>

          <label className="field">
            <span className="field-label">
              Email <span className="optional">optional · private</span>
            </span>
            <input
              type="email"
              className="input"
              name="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setFieldErrors((current) => ({ ...current, email: '' }));
                setFormError(null);
              }}
              autoComplete="email"
              maxLength={254}
              placeholder="you@example.com"
              aria-invalid={fieldErrors.email ? true : undefined}
            />
            {fieldErrors.email ? (
              <span className="field-error">{fieldErrors.email}</span>
            ) : (
              <span className="field-hint">
                Kept for your own reference — never shown to other members or used for email.
              </span>
            )}
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={resetForm}
              disabled={!dirty || busy}
            >
              Reset
            </button>
            <button type="submit" className="btn btn-primary" disabled={!dirty || busy}>
              {busy ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <Save size={15} aria-hidden="true" />
              )}
              {busy ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </section>

      <aside className="grid gap-5">
        <section className="panel p-5 text-center" aria-label="Your account">
          <div className="flex flex-col items-center gap-2.5">
            <Avatar name={user.displayName} size="lg" />
            <div>
              <div className="display text-[1.4rem] leading-tight text-ink">{user.displayName}</div>
              <div className="mt-0.5 text-[0.78rem] text-ink-3">@{user.username}</div>
            </div>
            <span
              className={
                user.role === 'admin' ? 'badge badge-accent' : 'badge'
              }
            >
              {user.role === 'admin' ? (
                <ShieldCheck size={12} aria-hidden="true" />
              ) : (
                <UserRound size={12} aria-hidden="true" />
              )}
              {user.role === 'admin' ? 'Administrator' : 'Member'}
            </span>
          </div>

          <dl className="mt-5 grid gap-2.5 border-t border-line pt-4 text-left text-[0.78rem]">
            <div className="flex items-center justify-between gap-3">
              <dt className="inline-flex items-center gap-1.5 text-ink-3">
                <AtSign size={13} aria-hidden="true" />
                Username
              </dt>
              <dd className="font-semibold text-ink-2">{user.username}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-3">Member since</dt>
              <dd className="font-semibold text-ink-2">{formatCompactDate(user.createdAt)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-3">Email</dt>
              <dd className="truncate font-semibold text-ink-2">{user.email ?? 'Not set'}</dd>
            </div>
          </dl>
        </section>

        <div className="callout">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <span>
            Usernames can’t be changed here. If you need a different one, an administrator can create a
            new account for you.
          </span>
        </div>
      </aside>
    </div>
  );
}
