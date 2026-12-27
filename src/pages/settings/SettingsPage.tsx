import { Link, Navigate, useParams } from 'react-router-dom';
import {
  Download,
  Palette,
  Share2,
  ShieldCheck,
  Ticket,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import type { Role } from '../../lib/types';
import { PageHeader } from '../../components/PageHeader';
import { ProfileTab } from './ProfileTab';
import { AppearanceTab } from './AppearanceTab';
import { SharingTab } from './SharingTab';
import { SecurityTab } from './SecurityTab';
import { DataTab } from './DataTab';
import { MembersTab } from './MembersTab';
import { InvitesTab } from './InvitesTab';

type SettingsTabId =
  | 'profile'
  | 'appearance'
  | 'sharing'
  | 'security'
  | 'data'
  | 'members'
  | 'invites';

interface SettingsTabMeta {
  id: SettingsTabId;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

const TABS: SettingsTabMeta[] = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'sharing', label: 'Sharing', icon: Share2 },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'data', label: 'Data', icon: Download },
  { id: 'members', label: 'Members', icon: Users, adminOnly: true },
  { id: 'invites', label: 'Invitations', icon: Ticket, adminOnly: true },
];

const TAB_IDS = new Set<string>(TABS.map((tab) => tab.id));

export function SettingsPage() {
  const { tab } = useParams<{ tab?: string }>();
  const { user } = useAuth();

  const resolvedTab: SettingsTabId =
    tab && TAB_IDS.has(tab) ? (tab as SettingsTabId) : 'profile';
  const activeMeta = TABS.find((item) => item.id === resolvedTab) ?? TABS[0]!;

  useDocumentTitle(`Settings · ${activeMeta.label}`);

  if (!user) return null;

  const visibleTabs = TABS.filter((item) => !item.adminOnly || user.role === 'admin');
  const role: Role = user.role;

  if (tab && !TAB_IDS.has(tab)) {
    return <Navigate to="/settings/profile" replace />;
  }
  if (tab && activeMeta.adminOnly && role !== 'admin') {
    return <Navigate to="/settings/profile" replace />;
  }
  if (tab && activeMeta.id !== tab) {
    return <Navigate to="/settings/profile" replace />;
  }

  return (
    <div>
      <PageHeader
        eyebrow="Your space, your rules"
        title="Settings"
        description="Shape how Dreal looks, who new dreams are shared with, and how your account is kept secure."
      />

      <nav className="panel mb-5 px-2 py-2" aria-label="Settings sections">
        <div className="settings-tabs">
          {visibleTabs.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeMeta.id;
            return (
              <Link
                key={item.id}
                to={`/settings/${item.id}`}
                className={`settings-tab ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                {item.label}
                {item.adminOnly ? (
                  <span className="ml-0.5 rounded border border-line px-1 py-0.5 text-[0.57rem] font-bold uppercase tracking-[0.08em] text-ink-4">
                    Admin
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>

      <div key={activeMeta.id} className="rise-in">
        {activeMeta.id === 'profile' ? <ProfileTab /> : null}
        {activeMeta.id === 'appearance' ? <AppearanceTab /> : null}
        {activeMeta.id === 'sharing' ? <SharingTab /> : null}
        {activeMeta.id === 'security' ? <SecurityTab /> : null}
        {activeMeta.id === 'data' ? <DataTab /> : null}
        {activeMeta.id === 'members' && role === 'admin' ? <MembersTab /> : null}
        {activeMeta.id === 'invites' && role === 'admin' ? <InvitesTab /> : null}
      </div>
    </div>
  );
}
