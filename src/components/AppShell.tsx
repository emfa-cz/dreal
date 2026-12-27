import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChartSpline,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  NotebookPen,
  Plus,
  Settings,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Brand } from './Logo';
import { Avatar } from './Avatar';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Journal',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/journal', label: 'My dreams', icon: NotebookPen },
      { to: '/shared', label: 'Shared with me', icon: Users },
    ],
  },
  {
    label: 'Reflect',
    items: [{ to: '/insights', label: 'Insights', icon: ChartSpline }],
  },
  {
    label: 'Account',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
];

function SidebarNav({ onNavigate, multiUser = true }: { onNavigate?: () => void; multiUser?: boolean }) {
  return (
    <nav className="flex flex-col gap-6" aria-label="Main navigation">
      {NAV_GROUPS.map((group) => {
        const items = multiUser ? group.items : group.items.filter((item) => item.to !== '/shared');
        if (items.length === 0) return null;
        return (
          <div key={group.label} className="nav-group">
            <div className="nav-label">{group.label}</div>
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function UserPanel({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  async function handleLogout() {
    setBusy(true);
    try {
      await logout();
      onNavigate?.();
      navigate('/login', { replace: true });
      toast({ tone: 'info', title: 'Signed out', description: 'Your journal will be here when you return.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="user-card">
      <Avatar name={user.displayName} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[0.82rem] font-bold leading-tight text-ink">{user.displayName}</div>
        <div className="mt-0.5 truncate text-[0.71rem] text-ink-3">@{user.username}</div>
      </div>
      {!compact ? (
        <Link
          to="/settings"
          onClick={onNavigate}
          className="btn btn-ghost btn-icon btn-sm"
          aria-label="Open settings"
          title="Settings"
        >
          <Settings size={15} aria-hidden="true" />
        </Link>
      ) : null}
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        onClick={handleLogout}
        disabled={busy}
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const { meta } = useAuth();
  const multiUser = meta?.multiUser ?? false;

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link to="/" className="w-fit" aria-label="Dreal — overview">
          <Brand />
        </Link>

        <Link to="/journal/new" className="btn btn-primary mt-5 w-full">
          <Plus size={17} aria-hidden="true" />
          New dream
        </Link>

        <div className="mt-6 flex-1 overflow-y-auto">
          <SidebarNav multiUser={multiUser} />
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <p className="flex items-start gap-1.5 px-1.5 text-[0.67rem] leading-relaxed text-ink-4">
            <Lock size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
            {multiUser
              ? 'Private by default. Shared on your terms.'
              : 'Everything stays on this device.'}
          </p>
          <UserPanel />
        </div>
      </aside>

      <header className="mobile-topbar">
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <Link to="/" aria-label="Dreal — overview">
          <Brand subtitle={false} markSize={30} />
        </Link>
        <Link to="/journal/new" className="btn btn-primary btn-sm">
          <Plus size={15} aria-hidden="true" />
          New
        </Link>
      </header>

      {drawerOpen ? (
        <>
          <div className="drawer-backdrop" onClick={closeDrawer} aria-hidden="true" />
          <div className="drawer" role="dialog" aria-modal="true" aria-label="Navigation">
            <div className="flex items-center justify-between gap-2 px-1">
              <Link to="/" onClick={closeDrawer} aria-label="Dreal — overview">
                <Brand />
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={closeDrawer}
                aria-label="Close navigation menu"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <Link to="/journal/new" className="btn btn-primary mt-5 w-full" onClick={closeDrawer}>
              <Plus size={17} aria-hidden="true" />
              New dream
            </Link>
            <div className="mt-6 flex-1 overflow-y-auto">
              <SidebarNav onNavigate={closeDrawer} multiUser={multiUser} />
            </div>
            <div className="mt-4">
              <UserPanel compact onNavigate={closeDrawer} />
            </div>
          </div>
        </>
      ) : null}

      <main className="app-main">
        <div className="app-container">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
