import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CircleAlert,
  Clock,
  Globe,
  KeyRound,
  LoaderCircle,
  LogOut,
  Monitor,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api, ApiError, errorMessage } from '../../lib/api';
import {
  expiresLabel,
  formatCompactDate,
  formatTimestamp,
  pluralize,
  timeAgo,
} from '../../lib/format';
import { passwordIssues } from '../../lib/password';
import type { SessionInfo } from '../../lib/types';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { PasswordInput } from '../../components/ui/PasswordInput';

function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const ua = userAgent;
  let browser = 'Browser';
  if (/Edg\//.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//.test(ua)) browser = 'Opera';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) browser = 'curl';

  let os = '';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

function isMobileAgent(userAgent: string | null): boolean {
  return Boolean(userAgent && /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent));
}

function SessionsCard({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmOthersOpen, setConfirmOthersOpen] = useState(false);
  const [othersBusy, setOthersBusy] = useState(false);
  const [othersError, setOthersError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<{ sessions: SessionInfo[] }>('/api/auth/sessions', { signal: controller.signal })
      .then((response) => setSessions(response.sessions))
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setError(errorMessage(caught, 'Could not load your active sessions.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refreshKey, reloadKey]);

  const ordered = [...sessions].sort((a, b) => Number(b.current) - Number(a.current));
  const otherSessions = sessions.filter((session) => !session.current);

  async function revokeSession(session: SessionInfo) {
    if (session.current || revokingId) return;
    setRevokingId(session.id);
    try {
      await api<{ ok: true; current: boolean }>(`/api/auth/sessions/${session.id}`, {
        method: 'DELETE',
      });
      setSessions((current) => current.filter((item) => item.id !== session.id));
      toast({
        tone: 'success',
        title: 'Session signed out',
        description: 'That device will need to sign in again.',
      });
    } catch (caught) {
      toast({
        tone: 'error',
        title: 'Could not revoke session',
        description: errorMessage(caught),
      });
    } finally {
      setRevokingId(null);
    }
  }

  async function revokeOthers() {
    setOthersBusy(true);
    setOthersError(null);
    try {
      const response = await api<{ revoked: number }>('/api/auth/sessions', { method: 'DELETE' });
      setSessions((current) => current.filter((session) => session.current));
      setConfirmOthersOpen(false);
      toast({
        tone: 'success',
        title: 'Other sessions signed out',
        description:
          response.revoked > 0
            ? `${pluralize(response.revoked, 'session')} revoked. This device stays signed in.`
            : 'There were no other sessions to revoke.',
      });
    } catch (caught) {
      setOthersError(errorMessage(caught, 'Could not sign out other sessions. Please try again.'));
    } finally {
      setOthersBusy(false);
    }
  }

  return (
    <section className="panel flex h-full flex-col p-5 sm:p-6" aria-labelledby="security-sessions-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-lg">
          <p className="eyebrow">Where you’re signed in</p>
          <h2 id="security-sessions-title" className="settings-section-title mt-1">
            Active sessions
          </h2>
          <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
            Every device signed in to your account. Sessions expire after 30 days; signing out here
            ends access immediately.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setOthersError(null);
            setConfirmOthersOpen(true);
          }}
          disabled={loading || Boolean(error) || otherSessions.length === 0}
          title={
            otherSessions.length === 0
              ? 'No other active sessions'
              : 'Sign out every session except this one'
          }
        >
          <LogOut size={14} aria-hidden="true" />
          Sign out others
        </button>
      </div>

      <div className="mt-5 flex-1">
        {loading && sessions.length === 0 ? (
          <div className="grid gap-3" aria-busy="true" aria-label="Loading sessions">
            {[0, 1].map((item) => (
              <div key={item} className="rounded-xl border border-line p-4">
                <div className="skeleton h-4 w-40" />
                <div className="skeleton mt-2.5 h-3 w-56" />
                <div className="skeleton mt-2 h-3 w-32" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="callout callout-danger items-center">
            <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm shrink-0"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[0.82rem] text-ink-3">
            No active sessions were found.
          </p>
        ) : (
          <ul className="grid gap-2.5">
            {ordered.map((session) => {
              const mobile = isMobileAgent(session.userAgent);
              const DeviceIcon = mobile ? Smartphone : Monitor;
              const busy = revokingId === session.id;
              return (
                <li
                  key={session.id}
                  className={
                    session.current
                      ? 'rounded-xl border border-accent/30 bg-accent/5 p-3.5'
                      : 'rounded-xl border border-line bg-field p-3.5'
                  }
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={
                        session.current
                          ? 'grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent'
                          : 'grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink-3'
                      }
                      aria-hidden="true"
                    >
                      <DeviceIcon size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[0.83rem] font-bold text-ink">
                          {describeDevice(session.userAgent)}
                        </span>
                        {session.current ? (
                          <span className="badge badge-accent">This device</span>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.71rem] text-ink-3">
                        <span className="inline-flex items-center gap-1" title={formatTimestamp(session.lastSeenAt)}>
                          <Clock size={11} aria-hidden="true" />
                          Active {timeAgo(session.lastSeenAt)}
                        </span>
                        {session.ip ? (
                          <span className="inline-flex items-center gap-1">
                            <Globe size={11} aria-hidden="true" />
                            {session.ip}
                          </span>
                        ) : null}
                        <span>Signed in {formatCompactDate(session.createdAt)}</span>
                      </div>
                      <div className="mt-1 text-[0.69rem] text-ink-4">
                        Expires {expiresLabel(session.expiresAt)}
                        {session.userAgent ? (
                          <span className="sr-only"> · {session.userAgent}</span>
                        ) : null}
                      </div>
                    </div>
                    {!session.current ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm shrink-0"
                        onClick={() => revokeSession(session)}
                        disabled={Boolean(revokingId) || othersBusy}
                        aria-label={`Sign out ${describeDevice(session.userAgent)}`}
                        title="Sign out this session"
                      >
                        {busy ? (
                          <LoaderCircle size={14} className="spin" aria-hidden="true" />
                        ) : (
                          <LogOut size={14} aria-hidden="true" />
                        )}
                        {busy ? 'Ending…' : 'Sign out'}
                      </button>
                    ) : (
                      <span className="shrink-0 pt-1 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-accent">
                        Current
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={confirmOthersOpen}
        title="Sign out other sessions?"
        description={
          <>
            Every other device signed in to your account will be signed out immediately.{' '}
            <strong className="font-bold text-ink">This device will stay signed in.</strong>
          </>
        }
        confirmLabel={othersBusy ? 'Signing out…' : 'Sign out others'}
        busy={othersBusy}
        error={othersError}
        onCancel={() => {
          if (othersBusy) return;
          setConfirmOthersOpen(false);
          setOthersError(null);
        }}
        onConfirm={revokeOthers}
      />
    </section>
  );
}

export function SecurityTab() {
  const { user, refreshMe, deleteAccount } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [sessionsVersion, setSessionsVersion] = useState(0);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  if (!user) return null;
  const username = user.username;

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordFormError(null);
    const nextErrors: Record<string, string> = {};
    if (!currentPassword) nextErrors.currentPassword = 'Enter your current password.';
    if (!newPassword) {
      nextErrors.newPassword = 'Choose a new password.';
    } else {
      const issues = passwordIssues(newPassword, username);
      if (issues.length > 0) nextErrors.newPassword = issues[0]!;
      else if (newPassword === currentPassword) {
        nextErrors.newPassword = 'Choose a password you have not used here before.';
      }
    }
    if (!confirmPassword) nextErrors.confirmPassword = 'Type your new password again.';
    else if (newPassword !== confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';

    setPasswordErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setPasswordFormError('Please fix the highlighted fields before continuing.');
      return;
    }

    setPasswordBusy(true);
    try {
      await api('/api/auth/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      await refreshMe();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordErrors({});
      setSessionsVersion((version) => version + 1);
      toast({
        tone: 'success',
        title: 'Password updated',
        description: 'Other sessions were signed out. This device stays signed in.',
      });
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.fieldErrors) setPasswordErrors(caught.fieldErrors);
        setPasswordFormError(caught.message);
      } else {
        setPasswordFormError(errorMessage(caught, 'Could not update your password. Please try again.'));
      }
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleDeleteAccount() {
    if (!deletePassword) {
      setDeleteError('Enter your password to confirm.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteAccount(deletePassword);
      setDeleteOpen(false);
      toast({
        tone: 'info',
        title: 'Account deleted',
        description: 'Your account and dreams have been permanently removed.',
      });
      navigate('/login', { replace: true });
    } catch (caught) {
      setDeleteError(errorMessage(caught, 'Could not delete your account. Please try again.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  function closeDeleteDialog() {
    if (deleteBusy) return;
    setDeleteOpen(false);
    setDeletePassword('');
    setDeleteError(null);
  }

  return (
    <div className="grid gap-5">
      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <section className="panel p-5 sm:p-6" aria-labelledby="security-password-title">
          <div className="max-w-lg">
            <p className="eyebrow">Credentials</p>
            <h2 id="security-password-title" className="settings-section-title mt-1">
              Change password
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              Pick something long and memorable. Updating it rotates this session and signs out every
              other device.
            </p>
          </div>

          <form className="mt-5 grid gap-4" onSubmit={handlePasswordSubmit} noValidate>
            {passwordFormError ? (
              <div className="callout callout-danger" role="alert">
                <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
                <span>{passwordFormError}</span>
              </div>
            ) : null}

            <label className="field">
              <span className="field-label">Current password</span>
              <PasswordInput
                name="currentPassword"
                value={currentPassword}
                onValueChange={(value) => {
                  setCurrentPassword(value);
                  setPasswordErrors((current) => ({ ...current, currentPassword: '' }));
                  setPasswordFormError(null);
                }}
                autoComplete="current-password"
                placeholder="Your current password"
                invalid={Boolean(passwordErrors.currentPassword)}
              />
              {passwordErrors.currentPassword ? (
                <span className="field-error">{passwordErrors.currentPassword}</span>
              ) : null}
            </label>

            <label className="field">
              <span className="field-label">New password</span>
              <PasswordInput
                name="newPassword"
                value={newPassword}
                onValueChange={(value) => {
                  setNewPassword(value);
                  setPasswordErrors((current) => ({ ...current, newPassword: '' }));
                  setPasswordFormError(null);
                }}
                autoComplete="new-password"
                placeholder="At least 10 characters"
                invalid={Boolean(passwordErrors.newPassword)}
              />
              {passwordErrors.newPassword ? (
                <span className="field-error">{passwordErrors.newPassword}</span>
              ) : null}
              <PasswordChecklist password={newPassword} username={username} className="mt-1" />
            </label>

            <label className="field">
              <span className="field-label">Confirm new password</span>
              <PasswordInput
                name="confirmPassword"
                value={confirmPassword}
                onValueChange={(value) => {
                  setConfirmPassword(value);
                  setPasswordErrors((current) => ({ ...current, confirmPassword: '' }));
                  setPasswordFormError(null);
                }}
                autoComplete="new-password"
                placeholder="Type the new password again"
                invalid={Boolean(passwordErrors.confirmPassword)}
              />
              {passwordErrors.confirmPassword ? (
                <span className="field-error">{passwordErrors.confirmPassword}</span>
              ) : null}
            </label>

            <div className="flex items-center justify-end border-t border-line pt-4">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={passwordBusy || !currentPassword || !newPassword || !confirmPassword}
              >
                {passwordBusy ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <KeyRound size={15} aria-hidden="true" />
                )}
                {passwordBusy ? 'Updating…' : 'Update password'}
              </button>
            </div>
          </form>
        </section>

        <SessionsCard refreshKey={sessionsVersion} />
      </div>

      <section
        className="panel danger-zone p-5 sm:p-6"
        aria-labelledby="security-danger-title"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="eyebrow !text-danger">Danger zone</p>
            <h2 id="security-danger-title" className="settings-section-title mt-1">
              Delete your account
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              This permanently removes your account, every dream you’ve written, and all comments and
              reactions you’ve left on other people’s dreams. Dreams shared with you by others are not
              deleted. This cannot be undone.
            </p>
            {user.role === 'admin' ? (
              <p className="mt-2 text-[0.78rem] font-medium leading-relaxed text-ink-3">
                As an administrator, Dreal needs at least one active admin. Promote another member
                first if you are the only one.
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="btn btn-danger shrink-0"
            onClick={() => {
              setDeletePassword('');
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
            Delete account
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account forever?"
        description={
          <>
            <strong className="font-bold text-ink">{user.displayName}</strong> (@{user.username}) and
            all of your dreams, reactions and comments will be permanently erased. There is no
            recovery and no export after this.
          </>
        }
        confirmLabel={deleteBusy ? 'Deleting…' : 'Delete my account'}
        busy={deleteBusy}
        error={deleteError}
        onCancel={closeDeleteDialog}
        onConfirm={handleDeleteAccount}
      >
        <div
          className="grid gap-2 rounded-xl border p-3.5"
          style={{ borderColor: 'var(--danger-line)', background: 'var(--danger-soft)' }}
        >
          <label className="field">
            <span className="field-label">
              <ShieldCheck size={13} aria-hidden="true" />
              Confirm with your password
            </span>
            <PasswordInput
              name="delete-password"
              value={deletePassword}
              onValueChange={(value) => {
                setDeletePassword(value);
                setDeleteError(null);
              }}
              autoComplete="current-password"
              placeholder="Your password"
              invalid={Boolean(deleteError)}
              autoFocus
            />
          </label>
          <span className="text-[0.73rem] leading-relaxed text-ink-3">
            For your safety we check your password before deleting anything.
          </span>
        </div>
      </ConfirmDialog>
    </div>
  );
}
