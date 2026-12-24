import { useState, type MouseEvent } from 'react';
import {
  Activity,
  Bell,
  BellOff,
  Bot,
  Brain,
  CalendarCheck,
  Inbox,
  LayoutGrid,
  ListChecks,
  LogOut,
  Search,
  ShieldCheck,
  Target,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { StudioTab } from './context';
import { pathForTab, useStudio } from './context';
import { AgentsTab } from './Agents';
import { ActivityTab } from './ActivityTab';
import { ApprovalsTab } from './Approvals';
import { GoalsTab } from './Goals';
import { InboxTab } from './Inbox';
import { MemoryTab } from './Memory';
import { MoneyTab } from './Money';
import { OverviewTab } from './Overview';
import { PlansTab } from './Plans';
import { ProspectsTab } from './Prospects';
import { PushProvider, usePushRegistration } from './push-register';
import { TasksTab } from './Tasks';
import { Button } from './ui';

interface NavItem {
  key: StudioTab;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { key: 'overview', label: 'Today', icon: LayoutGrid },
  { key: 'tasks', label: 'Tasks', icon: CalendarCheck },
  { key: 'plans', label: 'Plans', icon: ListChecks },
  { key: 'goals', label: 'Goals', icon: Target },
  { key: 'money', label: 'Money', icon: Wallet },
  { key: 'prospects', label: 'Prospects', icon: Search },
  { key: 'approvals', label: 'Approvals', icon: ShieldCheck },
  { key: 'inbox', label: 'Inbox', icon: Inbox },
  { key: 'agents', label: 'Agents', icon: Bot },
  { key: 'memory', label: 'Memory', icon: Brain },
  { key: 'activity', label: 'Activity', icon: Activity },
];

function renderTab(tab: StudioTab) {
  switch (tab) {
    case 'tasks':
      return <TasksTab />;
    case 'plans':
      return <PlansTab />;
    case 'goals':
      return <GoalsTab />;
    case 'money':
      return <MoneyTab />;
    case 'prospects':
      return <ProspectsTab />;
    case 'approvals':
      return <ApprovalsTab />;
    case 'inbox':
      return <InboxTab />;
    case 'agents':
      return <AgentsTab />;
    case 'memory':
      return <MemoryTab />;
    case 'activity':
      return <ActivityTab />;
    case 'overview':
    default:
      return <OverviewTab />;
  }
}

function StudioShell() {
  const { data, tab, navigate } = useStudio();
  const push = usePushRegistration();
  const [signingOut, setSigningOut] = useState(false);

  const pendingApprovals = data.approvals.filter((approval) => approval.status === 'pending').length;
  const pendingInbox = data.submissions.filter((submission) => submission.status === 'pending').length;
  const countFor = (key: StudioTab): number => {
    if (key === 'approvals') return pendingApprovals;
    if (key === 'inbox') return pendingInbox;
    return 0;
  };

  function onNavClick(event: MouseEvent<HTMLAnchorElement>, path: string) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(path);
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch('/api/studio/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Best effort: the login page will re-check the session either way.
    }
    window.location.assign('/studio/login');
  }

  const pushLabel = !push.supported
    ? 'Alerts unavailable'
    : push.busy
      ? 'Working…'
      : push.subscribed
        ? 'Alerts on'
        : push.configured
          ? 'Enable alerts'
          : 'Alerts off';
  const pushTitle = !push.supported
    ? "Push notifications aren't supported in this browser"
    : !push.configured
      ? 'Push notifications need VAPID keys on the server'
      : push.subscribed
        ? 'Turn off push notifications on this device'
        : 'Enable push notifications on this device';

  return (
    <div className="st-app">
      <a className="st-skip" href="#studio-main">
        Skip to content
      </a>

      <header className="st-topbar">
        <a className="st-brand" href="/studio" aria-label="Studio home" onClick={(event) => onNavClick(event, '/studio')}>
          <span className="st-brand-mark" aria-hidden="true">
            S
          </span>
          <span className="st-brand-text">
            <span className="st-brand-name">Studio</span>
            <span className="st-brand-sub">Command Center</span>
          </span>
        </a>

        <div className="st-topbar-right">
          <button
            type="button"
            className={`st-chip-btn${push.subscribed ? ' is-on' : ''}`}
            onClick={() => void (push.subscribed ? push.disable() : push.enable())}
            disabled={push.busy || !push.supported}
            aria-pressed={push.subscribed}
            title={pushTitle}
          >
            {push.subscribed ? <Bell size={14} aria-hidden="true" /> : <BellOff size={14} aria-hidden="true" />}
            <span className="st-chip-label">{pushLabel}</span>
          </button>

          <span className="st-owner" title={`Signed in as @${data.me.login}`}>
            {data.me.avatar_url ? (
              <img
                className="st-owner-avatar"
                src={data.me.avatar_url}
                alt=""
                width={26}
                height={26}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="st-owner-avatar st-owner-initial" aria-hidden="true">
                {(data.me.name || data.me.login).slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="st-owner-name">{data.me.name || data.me.login}</span>
          </span>

          <Button
            variant="ghost"
            size="sm"
            className="st-signout"
            onClick={() => void signOut()}
            disabled={signingOut}
            aria-label="Sign out of Studio"
          >
            <LogOut size={14} aria-hidden="true" />
            <span className="st-signout-label">{signingOut ? 'Signing out…' : 'Sign out'}</span>
          </Button>
        </div>
      </header>

      <nav className="st-tabbar" aria-label="Studio modules">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          const count = countFor(item.key);
          const path = pathForTab(item.key);
          return (
            <a
              key={item.key}
              href={path}
              className={`st-tab-link${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => onNavClick(event, path)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
              {count > 0 ? <span className="st-tab-count">{count > 99 ? '99+' : count}</span> : null}
            </a>
          );
        })}
      </nav>

      <main id="studio-main" className="st-app-body" tabIndex={-1}>
        {renderTab(tab)}
      </main>

      <footer className="st-app-foot">
        <span>Private to @{data.me.login}</span>
        <span>
          {data.today} · IST
        </span>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <PushProvider>
      <StudioShell />
    </PushProvider>
  );
}
