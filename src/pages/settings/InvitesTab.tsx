import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  CircleAlert,
  Clock,
  Copy,
  Link2,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Trash2,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { api, ApiError, errorMessage } from '../../lib/api';
import {
  expiresLabel,
  formatCompactDate,
  formatTimestamp,
  pluralize,
} from '../../lib/format';
import type { Invite, Role } from '../../lib/types';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

const EXPIRY_OPTIONS = [
  { value: 1, label: '1 day' },
  { value: 3, label: '3 days' },
  { value: 7, label: '7 days' },
  { value: 14, label: '14 days' },
  { value: 30, label: '30 days' },
];

function statusBadge(invite: Invite) {
  if (invite.status === 'active') return <span className="badge badge-success">Active</span>;
  if (invite.status === 'expired') return <span className="badge badge-warn">Expired</span>;
  return <span className="badge">Used</span>;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy copy path.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

function InvitesSkeleton() {
  return (
    <div className="grid gap-2 p-4" aria-busy="true" aria-label="Loading invitations">
      {[0, 1].map((item) => (
        <div key={item} className="flex items-center gap-3 rounded-xl border border-line p-3.5">
          <div className="skeleton h-9 w-9 rounded-lg" />
          <div className="flex-1">
            <div className="skeleton h-3.5 w-36" />
            <div className="skeleton mt-2 h-3 w-48" />
          </div>
          <div className="skeleton h-7 w-16" />
        </div>
      ))}
    </div>
  );
}

export function InvitesTab() {
  const { toast } = useToast();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [role, setRole] = useState<Role>('member');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [created, setCreated] = useState<{ invite: Invite; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<Invite | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    api<{ invites: Invite[] }>('/api/admin/invites', { signal: controller.signal })
      .then((response) => setInvites(response.invites))
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setLoadError(errorMessage(caught, 'Could not load invitations.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const handleCopy = useCallback(async () => {
    if (!created) return;
    const ok = await copyToClipboard(created.url);
    if (ok) {
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2400);
      toast({ tone: 'success', title: 'Invitation link copied' });
    } else {
      toast({
        tone: 'error',
        title: 'Could not copy automatically',
        description: 'Select the link and copy it manually.',
      });
    }
  }, [created, toast]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateBusy(true);
    try {
      const response = await api<{ invite: Invite; token: string; path: string }>(
        '/api/admin/invites',
        {
          method: 'POST',
          body: { role, expiresInDays },
        },
      );
      const url = `${window.location.origin}${response.path}`;
      setInvites((current) => [response.invite, ...current]);
      setCreated({ invite: response.invite, url });
      setCopied(false);
      setRole('member');
      toast({
        tone: 'success',
        title: 'Invitation created',
        description: 'Copy the link now — for security it is only shown once.',
      });
    } catch (caught) {
      if (caught instanceof ApiError) setCreateError(caught.message);
      else setCreateError(errorMessage(caught, 'Could not create an invitation. Please try again.'));
    } finally {
      setCreateBusy(false);
    }
  }

  async function handleRevoke() {
    if (!revokeTarget) return;
    setRevokeBusy(true);
    setRevokeError(null);
    try {
      await api<{ ok: true }>(`/api/admin/invites/${revokeTarget.id}`, { method: 'DELETE' });
      const wasActive = revokeTarget.status === 'active';
      setInvites((current) => current.filter((invite) => invite.id !== revokeTarget.id));
      if (created?.invite.id === revokeTarget.id) setCreated(null);
      setRevokeTarget(null);
      toast({
        tone: 'success',
        title: wasActive ? 'Invitation revoked' : 'Invitation removed',
        description: wasActive ? 'The link can no longer be used.' : 'The expired invitation was deleted.',
      });
    } catch (caught) {
      setRevokeError(errorMessage(caught, 'Could not revoke this invitation.'));
    } finally {
      setRevokeBusy(false);
    }
  }

  const activeCount = invites.filter((invite) => invite.status === 'active').length;
  const usedCount = invites.filter((invite) => invite.status === 'used').length;
  const expiredCount = invites.filter((invite) => invite.status === 'expired').length;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <div className="grid gap-5">
        <section className="panel p-5 sm:p-6" aria-labelledby="invites-create-title">
          <p className="eyebrow">Bring someone in</p>
          <h2 id="invites-create-title" className="settings-section-title mt-1">
            Create an invitation
          </h2>
          <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
            Invitation links let someone choose their own username, display name and password. Each
            link is single-use and expires automatically.
          </p>

          <form className="mt-5 grid gap-4" onSubmit={handleCreate} noValidate>
            {createError ? (
              <div className="callout callout-danger" role="alert">
                <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
                <span>{createError}</span>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field">
                <span className="field-label">Role for this person</span>
                <select
                  className="select"
                  name="role"
                  value={role}
                  onChange={(event) => setRole(event.target.value as Role)}
                >
                  <option value="member">Member</option>
                  <option value="admin">Administrator</option>
                </select>
                <span className="field-hint">
                  {role === 'admin'
                    ? 'Admins can manage members, invitations and every account.'
                    : 'Members keep a private journal and share on their own terms.'}
                </span>
              </label>

              <label className="field">
                <span className="field-label">Link expires after</span>
                <select
                  className="select"
                  name="expiresInDays"
                  value={String(expiresInDays)}
                  onChange={(event) => setExpiresInDays(Number(event.target.value))}
                >
                  {EXPIRY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span className="field-hint">Unused invitations can be revoked any time.</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-[0.74rem] text-ink-3">
                {role === 'admin' ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-ink-2">
                    <ShieldCheck size={13} className="text-accent" aria-hidden="true" />
                    Grants full administrator access
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <UserRound size={13} aria-hidden="true" />
                    Standard member access
                  </span>
                )}
              </span>
              <button type="submit" className="btn btn-primary" disabled={createBusy}>
                {createBusy ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <UserPlus size={15} aria-hidden="true" />
                )}
                {createBusy ? 'Creating…' : 'Create invite link'}
              </button>
            </div>
          </form>
        </section>

        {created ? (
          <section
            className="panel rise-in border-accent/35 bg-accent/[0.04] p-5 sm:p-6"
            aria-labelledby="invite-ready-title"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
                <Link2 size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="invite-ready-title" className="display text-[1.4rem] leading-tight">
                  Invitation ready
                </h2>
                <p className="mt-1 text-[0.79rem] leading-relaxed text-ink-3">
                  Copy this link and send it to your person. It works once, expires{' '}
                  {expiresLabel(created.invite.expiresAt)}, and{' '}
                  <strong className="font-bold text-ink">won’t be shown again</strong>.
                </p>
              </div>
            </div>

            <div className="copy-field mt-4">
              <code>{created.url}</code>
              <button
                type="button"
                className="btn btn-primary btn-sm shrink-0"
                onClick={handleCopy}
                aria-label="Copy invitation link"
              >
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.73rem] text-ink-3">
              <span className="inline-flex flex-wrap items-center gap-2">
                {created.invite.role === 'admin' ? (
                  <span className="badge badge-accent">
                    <ShieldCheck size={11} aria-hidden="true" />
                    Administrator
                  </span>
                ) : (
                  <span className="badge">Member</span>
                )}
                <span>Expires {expiresLabel(created.invite.expiresAt)}</span>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setCreated(null);
                  setCopied(false);
                }}
              >
                Dismiss
              </button>
            </div>
          </section>
        ) : (
          <div className="callout">
            <Ticket size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
            <span>
              New links appear here after you create them. For privacy, Dreal stores only a hash of
              each invitation token — we can’t show a link to you again later.
            </span>
          </div>
        )}
      </div>

      <section className="panel overflow-hidden" aria-labelledby="invites-list-title">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:p-6">
          <div>
            <p className="eyebrow">Invitation history</p>
            <h2 id="invites-list-title" className="settings-section-title mt-1">
              Invitations
            </h2>
            {!loading && !loadError ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.72rem] font-semibold text-ink-3">
                <span className="rounded-full border border-line bg-field px-2.5 py-1">
                  {activeCount} active
                </span>
                <span className="rounded-full border border-line bg-field px-2.5 py-1">
                  {usedCount} used
                </span>
                <span className="rounded-full border border-line bg-field px-2.5 py-1">
                  {expiredCount} expired
                </span>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
            aria-label="Refresh invitations"
            title="Refresh"
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} aria-hidden="true" />
          </button>
        </div>

        {loading && invites.length === 0 ? (
          <InvitesSkeleton />
        ) : loadError && invites.length === 0 ? (
          <div className="grid place-items-center gap-3 p-10 text-center">
            <div className="empty-orb">
              <CircleAlert size={24} aria-hidden="true" />
            </div>
            <h3 className="display text-[1.4rem]">Invitations couldn’t load</h3>
            <p className="lede max-w-md text-[0.85rem]">{loadError}</p>
            <button
              type="button"
              className="btn btn-secondary mt-1"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </button>
          </div>
        ) : invites.length === 0 ? (
          <div className="grid place-items-center gap-3 p-10 text-center">
            <div className="empty-orb">
              <Ticket size={25} strokeWidth={1.6} aria-hidden="true" />
            </div>
            <h3 className="display text-[1.4rem]">No invitations yet</h3>
            <p className="lede max-w-sm text-[0.85rem]">
              Create your first invitation link on the left to invite someone you trust to Dreal.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {invites.map((invite) => {
              const actionable = invite.status !== 'used';
              return (
                <li key={invite.id} className="flex flex-wrap items-start gap-3 p-4 sm:px-6">
                  <span
                    className={
                      invite.role === 'admin'
                        ? 'grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent'
                        : 'grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink-3'
                    }
                    aria-hidden="true"
                  >
                    {invite.role === 'admin' ? <ShieldCheck size={16} /> : <UserRound size={16} />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[0.82rem] font-bold text-ink">
                        {invite.role === 'admin' ? 'Administrator invite' : 'Member invite'}
                      </span>
                      {statusBadge(invite)}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.71rem] text-ink-3">
                      <span
                        className="inline-flex items-center gap-1"
                        title={formatTimestamp(invite.createdAt)}
                      >
                        <Clock size={11} aria-hidden="true" />
                        Created {formatCompactDate(invite.createdAt)}
                        {invite.createdBy ? ` by ${invite.createdBy}` : ''}
                      </span>
                      <span>
                        {invite.status === 'used' && invite.usedAt
                          ? `Accepted ${formatCompactDate(invite.usedAt)}`
                          : invite.status === 'expired'
                            ? `Expired ${formatCompactDate(invite.expiresAt)}`
                            : `Expires ${expiresLabel(invite.expiresAt)}`}
                      </span>
                    </div>
                    {invite.usedBy ? (
                      <div className="mt-1 text-[0.72rem] text-ink-3">
                        Joined as{' '}
                        <span className="font-semibold text-ink-2">{invite.usedBy.displayName}</span>{' '}
                        <span className="text-ink-4">@{invite.usedBy.username}</span>
                      </div>
                    ) : null}
                  </div>

                  {actionable ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm shrink-0"
                      onClick={() => {
                        setRevokeError(null);
                        setRevokeTarget(invite);
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      {invite.status === 'active' ? 'Revoke' : 'Remove'}
                    </button>
                  ) : (
                    <span className="shrink-0 pt-1 text-[0.68rem] font-medium text-ink-4">
                      Kept for records
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!loading && !loadError && invites.length > 0 ? (
          <div className="border-t border-line px-5 py-3 text-[0.71rem] text-ink-4 sm:px-6">
            {pluralize(invites.length, 'invitation')} in total · Used invitations are kept for your records
            and can’t be revoked.
          </div>
        ) : null}
      </section>

      <ConfirmDialog
        open={revokeTarget !== null}
        title={revokeTarget?.status === 'active' ? 'Revoke this invitation?' : 'Remove this invitation?'}
        description={
          revokeTarget
            ? revokeTarget.status === 'active'
              ? `The ${revokeTarget.role === 'admin' ? 'administrator' : 'member'} invitation link will stop working immediately. Anyone trying to use it afterwards will see an invalid invitation message.`
              : 'This expired invitation will be removed from the history. It can no longer be used either way.'
            : undefined
        }
        confirmLabel={
          revokeBusy
            ? 'Revoking…'
            : revokeTarget?.status === 'active'
              ? 'Revoke invitation'
              : 'Remove invitation'
        }
        busy={revokeBusy}
        error={revokeError}
        onCancel={() => {
          if (revokeBusy) return;
          setRevokeTarget(null);
          setRevokeError(null);
        }}
        onConfirm={handleRevoke}
      />
    </div>
  );
}
