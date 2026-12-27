import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { CircleAlert, RefreshCw } from 'lucide-react';
import { useAuth } from './contexts/AuthContext';
import { AppShell } from './components/AppShell';
import { Brand, MoonGlyph } from './components/Logo';
import { OverviewPage } from './pages/OverviewPage';
import { JournalPage } from './pages/JournalPage';
import { DreamEditorPage } from './pages/DreamEditorPage';
import { DreamDetailPage } from './pages/DreamDetailPage';
import { SharedPage } from './pages/SharedPage';
import { InsightsPage } from './pages/InsightsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { LoginPage } from './pages/auth/LoginPage';
import { SetupPage } from './pages/auth/SetupPage';
import { JoinPage } from './pages/auth/JoinPage';

function BootScreen() {
  return (
    <div className="grid min-h-dvh place-items-center px-6" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="relative grid h-[72px] w-[72px] place-items-center rounded-[24px] border border-accent/25 bg-surface shadow-[var(--shadow-md)]">
          <span
            className="absolute inset-0 rounded-[24px] bg-accent/10 blur-xl"
            aria-hidden="true"
          />
          <MoonGlyph size={34} className="relative text-accent" />
        </div>
        <div>
          <div className="display text-[2.1rem] leading-none text-ink">Dreal</div>
          <p className="mt-2 text-[0.8rem] font-medium text-ink-3">Opening your journal…</p>
        </div>
        <span className="h-[3px] w-32 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
          <span className="block h-full w-1/2 animate-pulse rounded-full bg-accent" />
        </span>
      </div>
    </div>
  );
}

function BootErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="panel grid w-full max-w-md place-items-center gap-3 p-8 text-center">
        <Brand />
        <div className="empty-orb mt-2">
          <CircleAlert size={24} aria-hidden="true" />
        </div>
        <h1 className="display text-[1.6rem] leading-tight">Dreal couldn’t wake up</h1>
        <p className="lede text-[0.86rem]">{message}</p>
        <button type="button" className="btn btn-primary mt-2" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          Try again
        </button>
      </div>
    </div>
  );
}

function RequireAuth() {
  const { user, meta } = useAuth();
  const location = useLocation();

  if (!user) {
    if (meta && !meta.initialized) {
      return <Navigate to="/setup" replace />;
    }
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return <Outlet />;
}

function LoginRoute() {
  const { user, meta } = useAuth();
  const location = useLocation();

  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    const safeFrom =
      from &&
      from.startsWith('/') &&
      !from.startsWith('//') &&
      !from.startsWith('/login') &&
      !from.startsWith('/setup') &&
      !from.startsWith('/join')
        ? from
        : '/';
    return <Navigate to={safeFrom} replace />;
  }
  if (meta && !meta.initialized) return <Navigate to="/setup" replace />;
  return <LoginPage />;
}

function SetupRoute() {
  const { user, meta } = useAuth();
  if (user) return <Navigate to="/" replace />;
  if (meta?.initialized) return <Navigate to="/login" replace />;
  return <SetupPage />;
}

function JoinRoute() {
  const { user, meta } = useAuth();
  if (user) return <Navigate to="/" replace />;
  if (meta && !meta.initialized) return <Navigate to="/setup" replace />;
  return <JoinPage />;
}

export function App() {
  const { booting, bootError, retryBoot } = useAuth();

  if (booting) return <BootScreen />;
  if (bootError) return <BootErrorScreen message={bootError} onRetry={retryBoot} />;

  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/setup" element={<SetupRoute />} />
      <Route path="/join" element={<JoinRoute />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="journal/new" element={<DreamEditorPage />} />
          <Route path="journal/:id" element={<DreamDetailPage />} />
          <Route path="journal/:id/edit" element={<DreamEditorPage />} />
          <Route path="shared" element={<SharedPage />} />
          <Route path="insights" element={<InsightsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="settings/:tab" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
