import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CircleAlert, LoaderCircle, MailCheck } from 'lucide-react';
import { AuthLayout } from '../../components/AuthLayout';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { ApiError, errorMessage } from '../../lib/api';
import { validateDisplayName, validateUsername } from '../../lib/password';

export function JoinPage() {
  useDocumentTitle('Accept invitation');
  const { register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const nextErrors: Record<string, string> = {};
    const displayNameError = validateDisplayName(displayName);
    const usernameError = validateUsername(username);
    if (displayNameError) nextErrors.displayName = displayNameError;
    if (usernameError) nextErrors.username = usernameError;
    if (!password) nextErrors.password = 'Choose a password.';
    if (password && password !== confirm) nextErrors.confirm = 'Passwords do not match.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      const user = await register({
        token,
        username: username.trim().toLowerCase(),
        displayName: displayName.trim(),
        password,
      });
      toast({
        tone: 'success',
        title: `Welcome to Dreal, ${user.displayName}`,
        description: 'Your journal is private until you decide to share a dream.',
      });
      navigate('/', { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.fieldErrors) setFieldErrors(caught.fieldErrors);
        setError(errorMessage(caught));
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthLayout
        eyebrow="Invitation"
        title="This invitation link is incomplete"
        description="Invitation links include a private token. Ask your administrator to send the full link again."
        footer={
          <>
            Already have an account?{' '}
            <Link to="/login" className="link">
              Sign in
            </Link>
          </>
        }
      >
        <div className="callout callout-warn">
          <CircleAlert size={17} className="shrink-0" aria-hidden="true" />
          <span>The link is missing its invitation token. Copy the complete URL from your administrator.</span>
        </div>
        <Link to="/login" className="btn btn-secondary btn-lg mt-5 w-full">
          Go to sign in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow="You’re invited"
      title="Join this Dreal journal"
      description="Create your account to start recording dreams. Only what you choose to share will be visible to others."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="link">
            Sign in instead
          </Link>
        </>
      }
    >
      <div className="callout callout-accent mb-5">
        <MailCheck size={17} className="shrink-0 text-accent" aria-hidden="true" />
        <span>Your invitation is single-use. Once you create your account, this link stops working.</span>
      </div>

      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        {error ? (
          <div className="callout callout-danger" role="alert">
            <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <label className="field">
          <span className="field-label">Display name</span>
          <input
            className="input input-lg"
            name="displayName"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoComplete="name"
            autoFocus
            maxLength={50}
            placeholder="How should others see you?"
            aria-invalid={fieldErrors.displayName ? true : undefined}
          />
          {fieldErrors.displayName ? <span className="field-error">{fieldErrors.displayName}</span> : null}
        </label>

        <label className="field">
          <span className="field-label">
            Username <span className="optional">used to sign in</span>
          </span>
          <input
            className="input input-lg"
            name="username"
            value={username}
            onChange={(event) => setUsername(event.target.value.toLowerCase())}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={24}
            placeholder="e.g. nightowl"
            aria-invalid={fieldErrors.username ? true : undefined}
          />
          {fieldErrors.username ? (
            <span className="field-error">{fieldErrors.username}</span>
          ) : (
            <span className="field-hint">3–24 characters: lowercase letters, numbers, dots, dashes or underscores.</span>
          )}
        </label>

        <label className="field">
          <span className="field-label">Password</span>
          <PasswordInput
            name="password"
            value={password}
            onValueChange={setPassword}
            autoComplete="new-password"
            placeholder="Make it memorable and strong"
            invalid={Boolean(fieldErrors.password)}
            className="input-lg"
          />
          {fieldErrors.password ? <span className="field-error">{fieldErrors.password}</span> : null}
          <PasswordChecklist password={password} username={username.trim().toLowerCase()} className="mt-1" />
        </label>

        <label className="field">
          <span className="field-label">Confirm password</span>
          <PasswordInput
            name="confirm"
            value={confirm}
            onValueChange={setConfirm}
            autoComplete="new-password"
            placeholder="Type it once more"
            invalid={Boolean(fieldErrors.confirm)}
            className="input-lg"
          />
          {fieldErrors.confirm ? <span className="field-error">{fieldErrors.confirm}</span> : null}
        </label>

        <button type="submit" className="btn btn-primary btn-lg mt-2 w-full" disabled={busy}>
          {busy ? (
            <LoaderCircle size={17} className="spin" aria-hidden="true" />
          ) : (
            <ArrowRight size={17} aria-hidden="true" />
          )}
          {busy ? 'Creating your account…' : 'Create my account'}
        </button>
      </form>
    </AuthLayout>
  );
}
