'use client';

import Link from 'next/link';
import {
  CalendarDays,
  ChartNoAxesCombined,
  FileText,
  Home,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings as SettingsIcon,
  UserRound,
  Users,
} from 'lucide-react';
import CreaseLogo from './CreaseLogo';

const BASE = '/app';

export default function AppNavigation({ screen, collapsed = false, onToggleCollapse }) {
  const navItems = [
    { label: 'Dashboard', href: `${BASE}/`, icon: LayoutDashboard, active: screen === 'dashboard' },
    {
      label: 'Matches',
      href: `${BASE}/matches/`,
      icon: CalendarDays,
      active: screen === 'matches' || screen === 'match' || screen === 'setup',
    },
    { label: 'Teams', href: `${BASE}/teams/`, icon: Users, active: screen === 'teams' },
    {
      label: 'Players',
      href: `${BASE}/players/`,
      icon: UserRound,
      active: screen === 'players' || screen === 'player',
    },
    {
      label: 'Statistics',
      href: `${BASE}/statistics/`,
      icon: ChartNoAxesCombined,
      active: screen === 'statistics',
    },
    { label: 'Reports', href: `${BASE}/reports/`, icon: FileText, active: screen === 'reports' },
    {
      label: 'Settings',
      href: `${BASE}/more/`,
      icon: SettingsIcon,
      active: screen === 'more' || screen === 'settings',
    },
  ];

  return (
    <>
      <aside className="desktop-sidebar">
        <div className="sidebar-brand">
          <Link href={`${BASE}/`} aria-label="Crease dashboard">
            <CreaseLogo />
          </Link>
          <button
            className="sidebar-collapse-button"
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            onClick={onToggleCollapse}
          >
            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <p className="sidebar-section-label">WORKSPACE</p>
          {navItems.map(({ label, href, icon: Icon, active }) => (
            <Link
              key={label}
              href={href}
              className={`sidebar-link ${active ? 'selected' : ''} ${
                ['Statistics', 'Reports'].includes(label) ? 'secondary-nav-item' : ''
              }`}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? label : undefined}
            >
              <Icon size={20} strokeWidth={1.9} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="sidebar-offline-dot" />
          <span className="sidebar-footer-text">Offline-ready scorekeeping</span>
        </div>
      </aside>
      <nav className="bottom-nav" aria-label="Main navigation">
        {[
          ['Dashboard', `${BASE}/`, Home, screen === 'dashboard'],
          [
            'Matches',
            `${BASE}/matches/`,
            CalendarDays,
            screen === 'matches' || screen === 'match' || screen === 'setup',
          ],
          ['Teams', `${BASE}/teams/`, Users, screen === 'teams'],
          ['Players', `${BASE}/players/`, UserRound, screen === 'players' || screen === 'player'],
          ['Stats', `${BASE}/statistics/`, ChartNoAxesCombined, screen === 'statistics'],
        ].map(([label, href, Icon, active]) => (
          <Link key={label} href={href} className={active ? 'selected' : ''}>
            <Icon size={21} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
