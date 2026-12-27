import { useEffect, useState, type FormEvent } from 'react';
import {
  CircleAlert,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  UserX,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api, ApiError, errorMessage } from '../../lib/api';
import {
  formatCompactDate,
  formatTimestamp,
  pluralize,
  timeAgo,
} from '../../lib/format';
import {
  passwordIssues,
  validateDisplayName,
  validateUsername,
} from '../../lib/password';
import type { AdminUser, Role } from '../../lib/types';
import { Avatar } from '../../components/Avatar';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Dialog } from '../../components/ui/Dialog';
import { PasswordInput } from '../../components/ui/PasswordInput';

interface CreateForm {
  displayName: string;
  username: string;
  password: string;
  role: Role;
}

const EMPTY_CREATE_FORM: CreateForm = {
  displayName: '',
  username: '',
  password: '',
  role: 'member',
};

function MembersSkeleton() {
  return (
    <div className="grid gap-2 p-4" aria-busy="true" aria-label="Loading members">
      {[0, 1, 2].map((item) => (
        <div key={item} className="flex items-center gap-3 rounded-xl border border-line p-3.5">
          <div className="skeleton h-9 w-9 rounded-full" />
          <div className="flex-1">
            <div className="skeleton h-3.5 w-40" />
            <div className="skeleton mt-2 h-3 w-24" />
          </div>
          <div className="skeleton h-7 w-24" />
        </div>
      ))}
    </div>
  );
}

export function MembersTab() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [members, setMembers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE_FORM);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [createFormError, setCreateFormError] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);

  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetErrors, setResetErrors] = useState<Record<string, string>>({});
  const [resetFormError, setResetFormError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    api<{ users: AdminUser[] }>('/api/admin/users', { signal: controller.signal })
      .then((response) => setMembers(response.users))
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        setLoadError(errorMessage(caught, 'Could not load members.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function replaceMember(updated: AdminUser) {
    setMembers((current) => current.map((member) => (member.id === updated.id ? updated : member)));
  }

  // ---------------------------------------------------------------------------
  // Create member
  // ---------------------------------------------------------------------------
  function openCreate() {
    setCreateForm(EMPTY_CREATE_FORM);
    setCreateErrors({});
    setCreateFormError(null);
    setCreateOpen(true);
  }

  function closeCreate() {
    if (createBusy) return;
    setCreateOpen(false);
    setCreateErrors({});
    setCreateFormError(null);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateFormError(null);
    const username = createForm.username.trim().toLowerCase();
    const nextErrors: Record<string, string> = {};
    const nameIssue = validateDisplayName(createForm.displayName);
    const usernameIssue = validateUsername(username);
    if (nameIssue) nextErrors.displayName = nameIssue;
    if (usernameIssue) nextErrors.username = usernameIssue;
    const passwordIssue = passwordIssues(createForm.password, username)[0];
    if (!createForm.password) nextErrors.password = 'Choose a password for them.';
    else if (passwordIssue) nextErrors.password = passwordIssue;
    setCreateErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setCreateFormError('Please fix the highlighted fields.');
      return;
    }

    setCreateBusy(true);
    try {
      const response = await api<{ user: AdminUser }>('/api/admin/users', {
        method: 'POST',
        body: {
          displayName: createForm.displayName.trim(),
          username,
          password: createForm.password,
          role: createForm.role,
        },
      });
      setMembers((current) => [...current, response.user]);
      setCreateOpen(false);
      toast({
        tone: 'success',
        title: 'Account created',
        description: `Share the username and password with ${response.user.displayName} securely.`,
      });
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.fieldErrors) {
          setCreateErrors({
            ...caught.fieldErrors,
            password: caught.fieldErrors.password ?? caught.fieldErrors.newPassword ?? '',
          });
        }
        setCreateFormError(caught.message);
      } else {
        setCreateFormError(errorMessage(caught, 'Could not create the account. Please try again.'));
      }
    } finally {
      setCreateBusy(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Role & status changes
  // ---------------------------------------------------------------------------
  async function handleRoleChange(member: AdminUser, nextRole: Role) {
    if (member.role === nextRole || member.id === user?.id || roleBusyId) return;
    setRoleBusyId(member.id);
    try {
      const response = await api<{ user: AdminUser }>(`/api/admin/users/${member.id}`, {
        method: 'PATCH',
        body: { role: nextRole },
      });
      replaceMember(response.user);
      toast({
        tone: 'success',
        title: 'Role updated',
        description: `${response.user.displayName} is now ${nextRole === 'admin' ? 'an administrator' : 'a member'}.`,
      });
    } catch (caught) {
      toast({
        tone: 'error',
        title: 'Could not change role',
        description: errorMessage(caught),
      });
    } finally {
      setRoleBusyId(null);
    }
  }

  async function handleToggleDisabled() {
    if (!statusTarget) return;
    setStatusBusy(true);
    setStatusError(null);
    try {
      const nextDisabled = !statusTarget.disabled;
      const response = await api<{ user: AdminUser }>(`/api/admin/users/${statusTarget.id}`, {
        method: 'PATCH',
        body: { disabled: nextDisabled },
      });
      replaceMember(response.user);
      setStatusTarget(null);
      toast({
        tone: 'success',
        title: nextDisabled ? 'Member disabled' : 'Member enabled',
        description: nextDisabled
          ? `${response.user.displayName} can no longer sign in. Active sessions were signed out.`
          : `${response.user.displayName} can sign in again.`,
      });
    } catch (caught) {
      setStatusError(errorMessage(caught, 'Could not update this account.'));
    } finally {
      setStatusBusy(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Password reset
  // ---------------------------------------------------------------------------
  function openReset(member: AdminUser) {
    setResetTarget(member);
    setResetPassword('');
    setResetConfirm('');
    setResetErrors({});
    setResetFormError(null);
  }

  function closeReset() {
    if (resetBusy) return;
    setResetTarget(null);
    setResetPassword('');
    setResetConfirm('');
    setResetErrors({});
    setResetFormError(null);
  }

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) return;
    setResetFormError(null);
    const nextErrors: Record<string, string> = {};
    const issue = passwordIssues(resetPassword, resetTarget.username)[0];
    if (!resetPassword) nextErrors.newPassword = 'Choose a new password.';
    else if (issue) nextErrors.newPassword = issue;
    if (!resetConfirm) nextErrors.confirm = 'Type the new password again.';
    else if (resetConfirm !== resetPassword) nextErrors.confirm = 'Passwords do not match.';
    setResetErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setResetFormError('Please fix the highlighted fields.');
      return;
    }

    setResetBusy(true);
    try {
      await api<{ ok: true }>(`/api/admin/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: { newPassword: resetPassword },
      });
      const name = resetTarget.displayName;
      setResetTarget(null);
      setResetPassword('');
      setResetConfirm('');
      toast({
        tone: 'success',
        title: 'Password reset',
        description: `${name} was signed out everywhere. Share the new password securely.`,
      });
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.fieldErrors) {
          setResetErrors({
            newPassword: caught.fieldErrors.newPassword ?? caught.fieldErrors.password ?? '',
          });
        }
        setResetFormError(caught.message);
      } else {
        setResetFormError(errorMessage(caught, 'Could not reset the password. Please try again.'));
      }
    } finally {
      setResetBusy(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Delete member
  // ---------------------------------------------------------------------------
  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const name = deleteTarget.displayName;
      await api<{ ok: true }>(`/api/admin/users/${deleteTarget.id}`, { method: 'DELETE' });
      setMembers((current) => current.filter((member) => member.id !== deleteTarget.id));
      setDeleteTarget(null);
      toast({
        tone: 'success',
        title: 'Member deleted',
        description: `${name} and all of their dreams were removed.`,
      });
    } catch (caught) {
      setDeleteError(errorMessage(caught, 'Could not delete this member.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  const adminCount = members.filter((member) => member.role === 'admin' && !member.disabled).length;
  const disabledCount = members.filter((member) => member.disabled).length;
  const statusSelf = statusTarget?.id === user?.id;

  return (
    <div className="grid gap-5">
      <section className="panel overflow-hidden" aria-labelledby="members-list-title">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5 sm:p-6">
          <div className="max-w-xl">
            <p className="eyebrow">People on this server</p>
            <h2 id="members-list-title" className="settings-section-title mt-1">
              Members
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              Create accounts, assign roles and disable access. Administrators can manage members and
              invitations; everyone can write and share dreams.
            </p>
            {!loading && !loadError ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.73rem] font-semibold text-ink-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-2.5 py-1">
                  <Users size={12} aria-hidden="true" />
                  {pluralize(members.length, 'account')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-2.5 py-1">
                  <UserCheck size={12} aria-hidden="true" />
                  {adminCount} active {adminCount === 1 ? 'admin' : 'admins'}
                </span>
                {disabledCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-2.5 py-1">
                    <UserX size={12} aria-hidden="true" />
                    {disabledCount} disabled
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading}
              aria-label="Refresh member list"
              title="Refresh"
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <UserPlus size={15} aria-hidden="true" />
              Add member
            </button>
          </div>
        </div>

        {loading && members.length === 0 ? (
          <MembersSkeleton />
        ) : loadError && members.length === 0 ? (
          <div className="grid place-items-center gap-3 p-10 text-center">
            <div className="empty-orb">
              <CircleAlert size={24} aria-hidden="true" />
            </div>
            <h3 className="display text-[1.4rem]">Members couldn’t load</h3>
            <p className="lede max-w-md text-[0.85rem]">{loadError}</p>
            <button
              type="button"
              className="btn btn-secondary mt-1"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </button>
          </div>
        ) : members.length === 0 ? (
          <p className="p-8 text-center text-[0.85rem] text-ink-3">No accounts found.</p>
        ) : (
          <div className="table-wrap">
            <table className="d-table min-w-[820px]">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Dreams</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Last sign-in</th>
                  <th scope="col" className="text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => {
                  const isSelf = member.id === user?.id;
                  const roleBusy = roleBusyId === member.id;
                  return (
                    <tr key={member.id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Avatar name={member.displayName} size="sm" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-[0.82rem] font-bold text-ink">
                                {member.displayName}
                              </span>
                              {isSelf ? <span className="badge badge-accent">You</span> : null}
                            </div>
                            <div className="truncate text-[0.71rem] text-ink-3">@{member.username}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={`role-${member.id}`}>
                          Role for {member.displayName}
                        </label>
                        <select
                          id={`role-${member.id}`}
                          className="select input-sm !w-auto min-w-[108px]"
                          value={member.role}
                          disabled={isSelf || roleBusy || Boolean(roleBusyId)}
                          title={
                            isSelf
                              ? 'You can’t change your own role.'
                              : 'Change role between member and administrator'
                          }
                          onChange={(event) => handleRoleChange(member, event.target.value as Role)}
                        >
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td>
                        {member.disabled ? (
                          <span className="badge badge-danger">Disabled</span>
                        ) : (
                          <span className="badge badge-success">Active</span>
                        )}
                      </td>
                      <td className="tabular-nums text-ink-2">{member.dreamCount}</td>
                      <td className="whitespace-nowrap text-ink-3">
                        {formatCompactDate(member.createdAt)}
                      </td>
                      <td
                        className="whitespace-nowrap text-ink-3"
                        title={member.lastLoginAt ? formatTimestamp(member.lastLoginAt) : undefined}
                      >
                        {member.lastLoginAt ? timeAgo(member.lastLoginAt) : 'Never'}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setStatusError(null);
                              setStatusTarget(member);
                            }}
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'You can’t disable your own account.'
                                : member.disabled
                                  ? 'Allow this member to sign in again'
                                  : 'Block sign-in and sign them out everywhere'
                            }
                          >
                            {member.disabled ? (
                              <UserCheck size={14} aria-hidden="true" />
                            ) : (
                              <UserX size={14} aria-hidden="true" />
                            )}
                            {member.disabled ? 'Enable' : 'Disable'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            onClick={() => openReset(member)}
                            disabled={isSelf}
                            aria-label={`Reset password for ${member.displayName}`}
                            title={isSelf ? 'Change your own password in Security' : 'Reset password'}
                          >
                            <KeyRound size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm text-ink-3 hover:!bg-[var(--danger-soft)] hover:!text-danger"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(member);
                            }}
                            disabled={isSelf}
                            aria-label={`Delete ${member.displayName}`}
                            title={isSelf ? 'Delete your own account in Security' : 'Delete member'}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="callout">
        <UserRound size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
        <span>
          Need someone to choose their own password? Create an invitation link in the{' '}
          <strong className="font-bold text-ink">Invitations</strong> tab instead — invite links expire
          and can only be used once.
        </span>
      </div>

      {/* Create member dialog */}
      <Dialog
        open={createOpen}
        onClose={closeCreate}
        title="Add a member"
        description="Create an account directly. Share the username and temporary password with them through a private channel."
        width={480}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={closeCreate} disabled={createBusy}>
              Cancel
            </button>
            <button type="submit" form="create-member-form" className="btn btn-primary" disabled={createBusy}>
              {createBusy ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <UserPlus size={15} aria-hidden="true" />
              )}
              {createBusy ? 'Creating…' : 'Create account'}
            </button>
          </>
        }
      >
        <form id="create-member-form" className="grid gap-4" onSubmit={handleCreate} noValidate>
          {createFormError ? (
            <div className="callout callout-danger" role="alert">
              <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
              <span>{createFormError}</span>
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">Display name</span>
            <input
              className="input"
              name="displayName"
              value={createForm.displayName}
              onChange={(event) => {
                setCreateForm((current) => ({ ...current, displayName: event.target.value }));
                setCreateErrors((current) => ({ ...current, displayName: '' }));
              }}
              maxLength={50}
              autoComplete="off"
              placeholder="e.g. Luna"
              aria-invalid={createErrors.displayName ? true : undefined}
              autoFocus
            />
            {createErrors.displayName ? (
              <span className="field-error">{createErrors.displayName}</span>
            ) : null}
          </label>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_130px]">
            <label className="field">
              <span className="field-label">Username</span>
              <input
                className="input"
                name="username"
                value={createForm.username}
                onChange={(event) => {
                  setCreateForm((current) => ({
                    ...current,
                    username: event.target.value.toLowerCase(),
                  }));
                  setCreateErrors((current) => ({ ...current, username: '' }));
                }}
                maxLength={24}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="e.g. luna"
                aria-invalid={createErrors.username ? true : undefined}
              />
              {createErrors.username ? (
                <span className="field-error">{createErrors.username}</span>
              ) : (
                <span className="field-hint">Lowercase letters, numbers, . _ -</span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Role</span>
              <select
                className="select"
                name="role"
                value={createForm.role}
                onChange={(event) =>
                  setCreateForm((current) => ({ ...current, role: event.target.value as Role }))
                }
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
              <span className="field-hint">Admin can manage others</span>
            </label>
          </div>

          <label className="field">
            <span className="field-label">Temporary password</span>
            <PasswordInput
              name="password"
              value={createForm.password}
              onValueChange={(value) => {
                setCreateForm((current) => ({ ...current, password: value }));
                setCreateErrors((current) => ({ ...current, password: '' }));
              }}
              autoComplete="new-password"
              placeholder="At least 10 characters"
              invalid={Boolean(createErrors.password)}
            />
            {createErrors.password ? (
              <span className="field-error">{createErrors.password}</span>
            ) : null}
            <PasswordChecklist
              password={createForm.password}
              username={createForm.username.trim().toLowerCase()}
              className="mt-1"
            />
          </label>
        </form>
      </Dialog>

      {/* Reset password dialog */}
      <Dialog
        open={resetTarget !== null}
        onClose={closeReset}
        title="Reset password"
        description={
          resetTarget
            ? `Choose a new password for ${resetTarget.displayName} (@${resetTarget.username}). All of their existing sessions will be signed out.`
            : undefined
        }
        width={460}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={closeReset} disabled={resetBusy}>
              Cancel
            </button>
            <button type="submit" form="reset-password-form" className="btn btn-primary" disabled={resetBusy}>
              {resetBusy ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <KeyRound size={15} aria-hidden="true" />
              )}
              {resetBusy ? 'Resetting…' : 'Reset password'}
            </button>
          </>
        }
      >
        <form id="reset-password-form" className="grid gap-4" onSubmit={handleReset} noValidate>
          {resetFormError ? (
            <div className="callout callout-danger" role="alert">
              <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
              <span>{resetFormError}</span>
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">New password</span>
            <PasswordInput
              name="newPassword"
              value={resetPassword}
              onValueChange={(value) => {
                setResetPassword(value);
                setResetErrors((current) => ({ ...current, newPassword: '' }));
              }}
              autoComplete="new-password"
              placeholder="At least 10 characters"
              invalid={Boolean(resetErrors.newPassword)}
              autoFocus
            />
            {resetErrors.newPassword ? (
              <span className="field-error">{resetErrors.newPassword}</span>
            ) : null}
            <PasswordChecklist
              password={resetPassword}
              username={resetTarget?.username}
              className="mt-1"
            />
          </label>

          <label className="field">
            <span className="field-label">Confirm new password</span>
            <PasswordInput
              name="confirm"
              value={resetConfirm}
              onValueChange={(value) => {
                setResetConfirm(value);
                setResetErrors((current) => ({ ...current, confirm: '' }));
              }}
              autoComplete="new-password"
              placeholder="Type it once more"
              invalid={Boolean(resetErrors.confirm)}
            />
            {resetErrors.confirm ? <span className="field-error">{resetErrors.confirm}</span> : null}
          </label>
        </form>
      </Dialog>

      {/* Disable / enable confirm */}
      <ConfirmDialog
        open={statusTarget !== null}
        title={
          statusTarget?.disabled ? 'Enable this member?' : 'Disable this member?'
        }
        description={
          statusTarget ? (
            statusTarget.disabled ? (
              <>
                <strong className="font-bold text-ink">{statusTarget.displayName}</strong> (@
                {statusTarget.username}) will be able to sign in again and all of their existing
                dreams and sharing stay intact.
              </>
            ) : (
              <>
                <strong className="font-bold text-ink">{statusTarget.displayName}</strong> (@
                {statusTarget.username}) will be signed out of every device and blocked from signing
                in. Their dreams are kept and sharing is paused until re-enabled.
              </>
            )
          ) : undefined
        }
        confirmLabel={
          statusBusy
            ? 'Saving…'
            : statusTarget?.disabled
              ? 'Enable member'
              : 'Disable member'
        }
        tone={statusTarget?.disabled ? 'primary' : 'danger'}
        busy={statusBusy}
        error={statusError}
        onCancel={() => {
          if (statusBusy) return;
          setStatusTarget(null);
          setStatusError(null);
        }}
        onConfirm={handleToggleDisabled}
      >
        {statusSelf ? (
          <p className="text-[0.8rem] text-ink-3">You can’t change your own account status.</p>
        ) : null}
      </ConfirmDialog>

      {/* Delete member confirm */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this member?"
        description={
          deleteTarget ? (
            <>
              <strong className="font-bold text-ink">{deleteTarget.displayName}</strong> (@
              {deleteTarget.username}) and{' '}
              {pluralize(deleteTarget.dreamCount, 'dream')} will be permanently deleted, along with
              their comments and reactions. Dreams they shared with others will disappear. This can’t
              be undone.
            </>
          ) : undefined
        }
        confirmLabel={deleteBusy ? 'Deleting…' : 'Delete member'}
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          if (deleteBusy) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleDelete}
      />
    </div>
  );
}
