import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CircleAlert, LoaderCircle } from 'lucide-react';
import { AuthLayout } from '../../components/AuthLayout';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { ApiError, errorMessage } from '../../lib/api';

export function LoginPage() {
  useDocumentTitle('Sign in');
  const { login, meta } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;
  const redirectTo = from && from.startsWith('/') && !from.startsWith('/login') && !from.startsWith('/setup')
    ? from
    : '/';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const nextErrors: Record<string, string> = {};
    if (!username.trim()) nextErrors.username = 'Enter your username.';
    if (!password) nextErrors.password = 'Enter your password.';
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setBusy(true);
    try {
      const user = await login(username.trim(), password);
      toast({
        tone: 'success',
        title: `Welcome back, ${user.displayName}`,
        description: 'Your journal is right where you left it.',
      });
      navigate(redirectTo, { replace: true });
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

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Return to your journal"
      description="Sign in to pick up the thread of last night’s dream."
      footer={
        <>
          New here? Dreal is invite-only — ask an administrator for an invitation link.
          {meta && !meta.initialized ? (
            <>
              {' '}
              <Link to="/setup" className="link">
                Set up Dreal
              </Link>
            </>
          ) : null}
        </>
      }
    >
      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        {error ? (
          <div className="callout callout-danger" role="alert">
            <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <label className="field">
          <span className="field-label">Username</span>
          <input
            className="input input-lg"
            name="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            spellCheck={false}
            placeholder="e.g. nightowl"
            aria-invalid={fieldErrors.username ? true : undefined}
            aria-describedby={fieldErrors.username ? 'login-username-error' : undefined}
          />
          {fieldErrors.username ? (
            <span id="login-username-error" className="field-error">
              {fieldErrors.username}
            </span>
          ) : null}
        </label>

        <label className="field">
          <span className="field-label">Password</span>
          <PasswordInput
            name="password"
            value={password}
            onValueChange={setPassword}
            autoComplete="current-password"
            placeholder="Your password"
            invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
            className="input-lg"
          />
          {fieldErrors.password ? (
            <span id="login-password-error" className="field-error">
              {fieldErrors.password}
            </span>
          ) : null}
        </label>

        <button type="submit" className="btn btn-primary btn-lg mt-2 w-full" disabled={busy}>
          {busy ? (
            <LoaderCircle size={17} className="spin" aria-hidden="true" />
          ) : (
            <ArrowRight size={17} aria-hidden="true" />
          )}
          {busy ? 'Signing in…' : 'Sign in'}
        </button>

        <p className="text-center text-[0.73rem] leading-relaxed text-ink-4">
          Your session is kept in a secure, HTTP-only cookie for up to 30 days.
        </p>
      </form>
    </AuthLayout>
  );
}
