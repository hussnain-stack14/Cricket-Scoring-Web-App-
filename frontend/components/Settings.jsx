'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Database,
  Info,
  LockKeyhole,
  ShieldAlert,
  SlidersHorizontal,
  UserRound,
  Palette,
  LoaderCircle,
  Users,
  CircleDot,
  BarChart3,
} from 'lucide-react';
import {
  clearWorkspace,
  exportBackup,
  importBackup,
  saveWorkspace,
  validateBackup,
} from '../lib/db';
import { Button, Field, Sheet } from './ui';
import SignOutAction from './SignOutAction';
import SyncStatus from './SyncStatus';
import { setTheme, THEME_STORAGE_KEY } from './ThemeController';
export default function Settings({
  w,
  data,
  run,
  setError,
  offline,
  session,
  workspaceId,
  syncStatus,
  pendingSync,
  lastSuccessfulSync,
  syncError,
  syncing,
  onSync,
}) {
  const [name, setName] = useState(w.name),
    [rules, setRules] = useState(w.rules),
    [backup, setBackup] = useState(null),
    [confirm, setConfirm] = useState(false),
    [erase, setErase] = useState(''),
    [storage, setStorage] = useState(''),
    [localError, setLocalError] = useState(''),
    [selectedCategory, setSelectedCategory] = useState(null),
    [theme, setThemeChoice] = useState('classic'),
    [offlineActionMessage, setOfflineActionMessage] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const [preparingOffline, setPreparingOffline] = useState(false);
  const preparationInFlight = useRef(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const offlinePreparing =
    preparingOffline ||
    offline.message === 'Checking offline preparation…' ||
    offline.message === 'Preparing Offline App…';
  const offlineStatus = offlinePreparing
    ? 'Getting offline ready…'
    : offline.installed
      ? 'App installed'
      : offline.ready
        ? 'Available offline'
        : 'Not ready for offline use';
  const offlineStatusDetail =
    !offline.ready && offline.message.includes('secure connection')
      ? 'Use a secure connection to set up offline use.'
      : !offline.ready && offline.message.includes('not supported')
        ? 'Offline use is not available in this browser.'
        : !offline.ready && offline.message.includes("couldn't finish")
          ? 'Connect to the internet, then try again.'
          : '';
  const canRetryOffline =
    offline.updateCheckState === 'error' ||
    (!offline.ready && !offlinePreparing && offline.message.includes("couldn't finish"));
  const backupPending =
    pendingSync > 0 ||
    Boolean(syncError) ||
    Boolean(session && syncStatus && syncStatus !== 'synced');
  const dataStatus = backupPending
    ? 'Backup pending'
    : session && syncStatus === 'synced'
      ? 'Synced to account'
      : 'Saved on device';
  const dataStatusClass = backupPending
    ? 'is-pending'
    : dataStatus === 'Synced to account'
      ? 'is-synced'
      : 'is-local';
  useEffect(
    () =>
      setThemeChoice(
        localStorage.getItem(THEME_STORAGE_KEY) === 'red-ball' ? 'red-ball' : 'classic',
      ),
    [],
  );
  function chooseTheme(next) {
    setThemeChoice(next);
    setTheme(next);
  }
  async function retryOfflinePreparation() {
    if (preparationInFlight.current) return;
    preparationInFlight.current = true;
    setPreparingOffline(true);
    setOfflineActionMessage('');
    try {
      const prepared = await offline.retry();
      setOfflineActionMessage(
        prepared
          ? 'Ready to use offline.'
          : 'Could not finish setup. Check your connection and try again.',
      );
    } finally {
      preparationInFlight.current = false;
      setPreparingOffline(false);
    }
  }
  async function installApp() {
    setOfflineActionMessage('Opening installation prompt…');
    const outcome = await offline.install();
    setOfflineActionMessage(
      {
        accepted: 'Installation started.',
        dismissed: 'Install canceled.',
        instructions: 'See How to Install for steps.',
        installed: 'Crease is already installed.',
        error: 'Could not open the install window. See How to Install.',
      }[outcome] || '',
    );
  }
  async function checkForUpdates() {
    setOfflineActionMessage('');
    await offline.checkForUpdate();
  }
  async function applyAvailableUpdate() {
    setOfflineActionMessage('');
    await offline.applyUpdate();
  }
  const categories = [
    {
      id: 'account',
      title: 'Team Account',
      description: session ? 'Team details and your profile' : 'Link records and sign in',
      Icon: UserRound,
    },
    {
      id: 'security',
      title: 'Account security',
      description: 'Team ID, members, and access',
      Icon: LockKeyhole,
    },
    {
      id: 'sync',
      title: 'Offline & App',
      description: 'Install Crease and use it offline',
      Icon: Cloud,
    },
    {
      id: 'appearance',
      title: 'Appearance',
      description: 'Choose your Crease colour theme',
      Icon: Palette,
    },
    {
      id: 'storage',
      title: 'Storage & Backup',
      description: 'Export, import, and protect your scorebook',
      Icon: Database,
    },
    {
      id: 'defaults',
      title: 'Match defaults',
      description: 'Set rules for new matches',
      Icon: SlidersHorizontal,
    },
    {
      id: 'about',
      title: 'About Crease',
      description: 'What Crease does and the rules it supports',
      Icon: Info,
    },
    {
      id: 'danger',
      title: 'Danger zone',
      description: 'Permanently delete local records',
      Icon: ShieldAlert,
    },
  ];
  async function download() {
    setBackupMessage('');
    const exported = await run(async () => {
      const b = await exportBackup(w);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `crease-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      await saveWorkspace({ ...w, lastExport: new Date().toISOString() });
    });
    if (exported) setBackupMessage('Backup exported.');
  }
  async function preview(file) {
    try {
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) throw new Error('Backup exceeds the 20 MB limit.');
      const b = validateBackup(JSON.parse(await file.text()));
      setBackup(b);
      setBackupMessage('');
      setLocalError('');
    } catch (error) {
      setError(
        error.message === 'Backup exceeds the 20 MB limit.'
          ? error.message
          : 'That backup file could not be read. Choose a valid Crease backup and try again.',
      );
    }
  }
  return (
    <>
      {!selectedCategory ? (
        <div className="settings-home">
          <section className="settings-shortcuts" aria-label="Scorebook">
            <Link className="settings-menu-row" href="/app/statistics/">
              <span className="settings-menu-icon">
                <SlidersHorizontal size={19} />
              </span>
              <span>
                <strong>Statistics</strong>
                <small>Explore team and player performance</small>
              </span>
              <ChevronRight size={18} />
            </Link>
            <Link className="settings-menu-row" href="/app/reports/">
              <span className="settings-menu-icon">
                <Info size={19} />
              </span>
              <span>
                <strong>Reports</strong>
                <small>Scorecards and match exports</small>
              </span>
              <ChevronRight size={18} />
            </Link>
          </section>
          <section className="settings-category-list" aria-label="Settings categories">
            {categories.map(({ id, title, description, Icon }) => (
              <button
                type="button"
                className="settings-menu-row"
                key={id}
                onClick={() => setSelectedCategory(id)}
              >
                <span className="settings-menu-icon">
                  <Icon size={19} />
                </span>
                <span>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </section>
        </div>
      ) : (
        <>
          <button className="settings-back" type="button" onClick={() => setSelectedCategory(null)}>
            <ArrowLeft size={17} />
            Back
          </button>
          <h2 className="settings-category-title">
            {categories.find((category) => category.id === selectedCategory)?.title}
          </h2>
          {selectedCategory === 'storage' && (
            <p className="settings-category-subtitle">Keep your cricket data safe.</p>
          )}
        </>
      )}
      {selectedCategory === 'account' && (
        <div className="team-account-layout">
          <section className="card team-account-card" aria-label="Team Account">
            {session ? (
              <>
                <div className="team-account-info">
                  <div>
                    <span>Team Name</span>
                    <strong>{session.teamName}</strong>
                  </div>
                  <div>
                    <span>Team ID</span>
                    <strong>{session.teamId}</strong>
                  </div>
                </div>
                <SyncStatus
                  status={syncStatus}
                  pending={pendingSync}
                  lastSuccessfulSync={lastSuccessfulSync}
                  error={syncError}
                  syncing={syncing}
                  onSync={onSync}
                  compact
                  friendly
                  showLastSync
                  syncActionLabel="Sync Now"
                />
                {syncError && (
                  <p className="team-account-sync-error" role="alert">
                    {syncError}
                  </p>
                )}
                <div className="actions team-account-actions">
                  <Link className="button secondary" href="/account/settings/">
                    Account Settings
                  </Link>
                  {session.role === 'owner' && (
                    <Link className="button secondary" href="/account/settings/#security">
                      Security
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <>
                <p>Sign in to sync your team across devices.</p>
                <div className="team-account-actions">
                  <Link className="button primary" href="/account/">
                    Manage Team Account
                  </Link>
                  <Link className="button secondary" href="/account/login/">
                    Sign in
                  </Link>
                  <Link className="button secondary" href="/account/register/">
                    Create Account
                  </Link>
                </div>
              </>
            )}
          </section>
          <section className="card team-profile-card">
            <h3>Your Profile</h3>
            <p>Choose the name shown on this device.</p>
            <form
              className="team-profile-form"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => saveWorkspace({ ...w, name: name.trim() }));
              }}
            >
              <Field
                label="Display Name"
                value={name}
                required
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
              <Button>Save Changes</Button>
            </form>
          </section>
          {session && (
            <section className="card team-account-signout">
              <div>
                <h3>Sign Out</h3>
                <p>Sign out of this team on this device.</p>
              </div>
              <SignOutAction workspaceId={workspaceId} compact />
            </section>
          )}
        </div>
      )}
      {selectedCategory === 'security' && (
        <section className="card">
          <h2>Account security</h2>
          <p>Manage your team ID, members, and account access in the secure account area.</p>
          <Link
            className="button secondary"
            href={session ? '/account/settings/#security' : '/account/login/'}
          >
            {session ? 'Open account security' : 'Sign in to manage security'}
          </Link>
        </section>
      )}
      {selectedCategory === 'sync' && (
        <section className="card offline-settings-card">
          <div className="offline-settings-heading">
            {offline.ready ? (
              <Cloud size={18} aria-hidden="true" />
            ) : (
              <CloudOff size={18} aria-hidden="true" />
            )}
            <h2>Use Crease Offline</h2>
          </div>
          <p
            className={`offline-readiness ${offline.ready ? 'is-ready' : ''}`}
            role="status"
            aria-live="polite"
          >
            {offlineStatus}
          </p>
          {offlineStatusDetail && <p className="offline-status-detail">{offlineStatusDetail}</p>}
          <div className="offline-settings-actions">
            <button
              className="button offline-action-button offline-install-button"
              type="button"
              disabled={offline.installed || offline.installState === 'prompting'}
              aria-busy={offline.installState === 'prompting'}
              onClick={() => void installApp()}
            >
              {offline.installState === 'prompting' && (
                <LoaderCircle className="offline-action-spinner" size={16} aria-hidden="true" />
              )}
              {offline.installed
                ? 'Installed'
                : offline.installState === 'prompting'
                  ? 'Opening...'
                  : 'Install App'}
            </button>
            <button
              className="button secondary offline-action-button"
              type="button"
              disabled={offline.updateCheckState === 'checking'}
              aria-busy={offline.updateCheckState === 'checking'}
              onClick={() => void checkForUpdates()}
            >
              {offline.updateCheckState === 'checking' && (
                <LoaderCircle className="offline-action-spinner" size={16} aria-hidden="true" />
              )}
              {offline.updateCheckState === 'checking' ? 'Checking...' : 'Check for Updates'}
            </button>
            {canRetryOffline && (
              <button
                className="button secondary offline-action-button"
                type="button"
                disabled={preparingOffline || offline.updateCheckState === 'checking'}
                aria-busy={preparingOffline || offline.updateCheckState === 'checking'}
                onClick={() =>
                  offline.updateCheckState === 'error'
                    ? void checkForUpdates()
                    : void retryOfflinePreparation()
                }
              >
                {preparingOffline && (
                  <LoaderCircle className="offline-action-spinner" size={16} aria-hidden="true" />
                )}
                Try Again
              </button>
            )}
          </div>
          <div className="offline-action-feedback">
            {offline.updateCheckState === 'current' && <p role="status">You're up to date.</p>}
            {offline.updateCheckState === 'error' && (
              <p role="alert">{offline.updateCheckError}</p>
            )}
            {offlineActionMessage && <p role="status">{offlineActionMessage}</p>}
          </div>
          <details className="offline-install-help">
            <summary>How to Install</summary>
            <p>
              On iPhone or iPad, open Crease in Safari, tap Share, then Add to Home Screen. On
              Android or desktop, use the browser menu and choose Install App.
            </p>
          </details>
          {offline.update && (
            <div className="notice offline-update-panel">
              <p>A new version is ready.</p>
              <button
                className="button offline-action-button"
                type="button"
                disabled={offline.applyingUpdate}
                aria-busy={offline.applyingUpdate}
                onClick={() => void applyAvailableUpdate()}
              >
                {offline.applyingUpdate && (
                  <LoaderCircle className="offline-action-spinner" size={16} aria-hidden="true" />
                )}
                {offline.applyingUpdate
                  ? offline.updatePhase === 'applying'
                    ? 'Updating Crease...'
                    : 'Preparing update...'
                  : 'Update now'}
              </button>
              {(offline.updateBlocked ||
                offline.liveMatchCount > 0 ||
                data.matches.some((m) => m.status === 'live')) && (
                <p className="offline-update-status">
                  Finish the live match before updating.
                </p>
              )}
              {offline.updateError && (
                <p role="alert" className="notice error">
                  {offline.updateError}
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {selectedCategory === 'appearance' && (
        <section className="card">
          <h2>Appearance</h2>
          <p>
            Choose a professional colour system. Your preference stays on this device and works
            offline.
          </p>
          <div className="theme-options" role="group" aria-label="Colour theme">
            <button
              type="button"
              className="theme-option"
              aria-pressed={theme === 'classic'}
              onClick={() => chooseTheme('classic')}
            >
              <span className="theme-option-swatch">
                <i style={{ background: '#1f5a3d' }} />
                <i style={{ background: '#f7f8f3' }} />
              </span>
              <strong>Classic Green</strong>
              <br />
              <small>Crease&apos;s original field-ready look.</small>
            </button>
            <button
              type="button"
              className="theme-option"
              aria-pressed={theme === 'red-ball'}
              onClick={() => chooseTheme('red-ball')}
            >
              <span className="theme-option-swatch red">
                <i />
                <i />
              </span>
              <strong>Red Ball</strong>
              <br />
              <small>Premium red and white cricket styling.</small>
            </button>
            <button
              type="button"
              className="theme-option blue"
              aria-pressed={theme === 'blue'}
              onClick={() => chooseTheme('blue')}
            >
              <span className="theme-option-swatch">
                <i style={{ background: '#2563eb' }} />
                <i style={{ background: '#dbeafe' }} />
              </span>
              <strong>Premium Blue</strong>
              <br />
              <small>Clean blue and white sports styling.</small>
            </button>
          </div>
          <p className="help">
            App version: {process.env.NEXT_PUBLIC_APP_VERSION || 'Current deployment'}
          </p>
        </section>
      )}
      {selectedCategory === 'storage' && (
        <div className="storage-settings-layout">
          <section
            className={`card storage-settings-card storage-status-card ${dataStatusClass}`}
          >
            <h2>Data Status</h2>
            <p className="storage-status-value" role="status">
              {dataStatus}
            </p>
            {backupPending && (
              <p
                className={syncError ? 'storage-status-warning' : 'storage-status-detail'}
                role={syncError ? 'alert' : 'status'}
              >
                {syncError
                  ? "Some changes couldn't be backed up. They're still saved on this device."
                  : 'Changes are saved on this device and waiting to sync.'}
              </p>
            )}
          </section>
          <section className="card storage-settings-card storage-backup-card">
            <h2>Backup</h2>
            <div className="storage-backup-actions">
              <Button onClick={download}>Export Backup</Button>
              <label className="button secondary">
                Import Backup
                <input
                  className="file-input"
                  type="file"
                  accept="application/json,.json"
                  aria-label="Import Backup"
                  onChange={(e) => {
                    preview(e.target.files[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {w.lastExport && (
              <p className="storage-status-detail">
                Last export: {new Date(w.lastExport).toLocaleString()}
              </p>
            )}
            {backupMessage && (
              <p className="storage-feedback" role="status">
                {backupMessage}
              </p>
            )}
          </section>
          <section className="card storage-settings-card storage-protection-card">
            <div>
              <h2>Storage Protection</h2>
              <p className="storage-status-detail">Ask your device to keep your data.</p>
            </div>
            <Button
              secondary
              onClick={async () => {
                setStorage('');
                setStorageFailed(false);
                try {
                  const persisted = await navigator.storage?.persist?.();
                  setStorage(
                    persisted
                      ? 'Storage protection enabled.'
                      : 'Your device could not enable storage protection.',
                  );
                  setStorageFailed(!persisted);
                } catch {
                  setStorage('Could not enable storage protection. Try again.');
                  setStorageFailed(true);
                }
              }}
            >
              Enable Storage Protection
            </Button>
            {storage && (
              <p
                className={storageFailed ? 'storage-status-warning' : 'storage-feedback'}
                role={storageFailed ? 'alert' : 'status'}
              >
                {storage}
              </p>
            )}
          </section>
        </div>
      )}
      {selectedCategory === 'defaults' && (
        <section className="card">
          <h2>Default match rules</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!Number.isSafeInteger(rules.size) || rules.size < 2) {
                setError('Players per team must be a whole number of at least 2.');
                return;
              }
              if (rules.maxBowler > rules.overs || rules.maxBowler * rules.size < rules.overs) {
                setError('Bowler limit must cover the innings and not exceed match overs.');
                return;
              }
              run(() => saveWorkspace({ ...w, rules }));
            }}
          >
            {[
              ['overs', 'Overs per innings', 1, 50],
              ['size', 'Players per team', 2, undefined],
              ['maxBowler', 'Maximum overs per bowler', 1, 50],
            ].map(([key, label, min, max]) => (
              <Field
                key={key}
                label={label}
                required
                type="number"
                min={min}
                max={max}
                value={rules[key]}
                onChange={(e) => setRules({ ...rules, [key]: Number(e.target.value) })}
              />
            ))}
            <label className="check">
              <input
                type="checkbox"
                checked={rules.freeHit}
                onChange={(e) => setRules({ ...rules, freeHit: e.target.checked })}
              />
              Free hit after every no-ball
            </label>
            <Button>Save default rules</Button>
          </form>
        </section>
      )}
      {selectedCategory === 'about' && (
        <div className="about-page-layout">
          <div className="about-introduction">
            <p className="about-tagline">Your game, recorded.</p>
            <p>
              Crease makes cricket scoring simple. Record matches, manage teams, track players and
              explore match statistics.
            </p>
          </div>
          <div className="about-feature-grid">
            <article className="card about-feature-card">
              <span className="about-feature-icon" aria-hidden="true">
                <Users size={18} />
              </span>
              <div>
                <h3>Manage Teams</h3>
                <p>Keep your teams and player lists organized.</p>
              </div>
            </article>
            <article className="card about-feature-card">
              <span className="about-feature-icon" aria-hidden="true">
                <CircleDot size={18} />
              </span>
              <div>
                <h3>Score Matches</h3>
                <p>Record every ball as the match unfolds.</p>
              </div>
            </article>
            <article className="card about-feature-card">
              <span className="about-feature-icon" aria-hidden="true">
                <BarChart3 size={18} />
              </span>
              <div>
                <h3>Track Statistics</h3>
                <p>Explore player and team performance.</p>
              </div>
            </article>
            <article className="card about-feature-card">
              <span className="about-feature-icon" aria-hidden="true">
                <Cloud size={18} />
              </span>
              <div>
                <h3>Sync Your Data</h3>
                <p>Sync scores across devices with your team account.</p>
              </div>
            </article>
          </div>
          <section className="card about-rules-card">
            <h3>Cricket Rules</h3>
            <p>
              Crease supports six-ball limited-overs cricket with common dismissal types. Some
              advanced cricket situations are not supported.
            </p>
            <details className="about-supported-rules">
              <summary>View Supported Rules</summary>
              <div className="about-rules-detail">
                <h4>Supported</h4>
                <ul>
                  <li>
                    Two innings, six legal balls per over, 1–50 overs and 2–11 players per side.
                    All out is one wicket short of the configured team size; there is no
                    last-batter-alone mode, and ties stand.
                  </li>
                  <li>
                    Empty or partial squads are allowed. Players can be added before they bat or
                    bowl. Team rules and identities stay fixed once a match starts.
                  </li>
                  <li>
                    Wides and no-balls add one penalty run and are not legal balls. No-balls count
                    as a ball faced; wides do not. Byes and leg-byes are not charged to the bowler.
                  </li>
                  <li>
                    Running runs are recorded separately. Boundaries do not change ends; caught
                    batters are replaced at their original end, and ends switch after each over.
                  </li>
                  <li>
                    Dismissals: bowled, caught, LBW, stumped, hit wicket and run out. On no-balls
                    and free hits, only run out is allowed; on wides, run out, stumped and hit
                    wicket are allowed.
                  </li>
                  <li>
                    Free hits after no-balls are optional and continue through illegal deliveries.
                    Run outs record the dismissed batter and surviving batter&apos;s end; they do
                    not count as bowler wickets.
                  </li>
                  <li>
                    Winning extras end the chase before another wicket can be recorded. Bowlers
                    change after each over; consecutive overs and configured bowling limits are
                    enforced.
                  </li>
                  <li>
                    Bowling rates use legal balls. A dot ball means no runs charged to the bowler;
                    byes and leg-byes count as dots, while wides and no-balls do not. Overs use
                    six-ball notation.
                  </li>
                  <li>
                    Undo reverses the latest delivery and related selections. After a preview,
                    historical corrections remove that delivery and all later play, including the
                    chase, and keep an audit snapshot.
                  </li>
                  <li>
                    A match can be finalized after the second innings is complete. Reopening it
                    removes its contribution from career statistics.
                  </li>
                </ul>
                <h4>Not supported</h4>
                <p>
                  Retired hurt or out, timed out, obstructing the field, hit the ball twice,
                  penalty runs beyond wides or no-balls, short runs, runners, dead-ball incidents,
                  overthrow boundary allowances, declarations, forfeits, DLS, super overs and
                  mid-over substitutions for an injured bowler.
                </p>
                <p className="about-rules-note">
                  This is a recreational rules subset, not full cricket playing conditions.
                </p>
              </div>
            </details>
          </section>
        </div>
      )}
      {selectedCategory === 'danger' && (
        <section className="card settings-danger-zone">
          <h2>Delete local records</h2>
          <p>
            This permanently removes the current workspace and its local records. This cannot be
            undone. Export a backup before continuing.
          </p>
          <Button danger secondary onClick={() => setConfirm(true)}>
            Review deletion
          </Button>
        </section>
      )}
      {backup && (
        <Sheet title="Import Backup" close={() => setBackup(null)}>
          <p>
            From {backup.workspace.name} · {backup.exportedAt}
          </p>
          <p>
            {backup.players.length} players · {backup.teams.length} teams · {backup.matches.length}{' '}
            matches · {backup.events.length} events · {backup.audits.length} history entries.
          </p>
          <p>
            This will replace all records in this workspace. Export current data first if you want
            to keep it.
          </p>
          {session && !backup.accountTeamId && (
            <p className="help">
              This backup has no account details. It will be imported into the signed-in team.
            </p>
          )}
          {session &&
            backup.accountTeamId &&
            backup.accountTeamId !== (session.workspaceKey || session.teamId) && (
              <p role="alert">
                This backup is from a different team and cannot be imported here.
              </p>
            )}
          <Button secondary onClick={download}>
            Export current data first
          </Button>
          {localError && <p role="alert">{localError}</p>}
          <Button
            danger
            onClick={async () => {
              if (
                await run(() => importBackup(w.id, backup), {
                  awaitSync: !!session,
                })
              ) {
                setBackupMessage('Backup imported.');
                setBackup(null);
              } else
                setLocalError(
                  'Import failed. Existing records were preserved. Close this sheet to see the error.',
                );
            }}
          >
            Import and Replace
          </Button>
        </Sheet>
      )}
      {confirm && (
        <Sheet title="Delete all local records?" close={() => setConfirm(false)}>
          <p>
            This permanently removes this workspace, teams, players, matches and history. Export a
            backup before continuing.
          </p>
          <Button secondary onClick={download}>
            Export backup first
          </Button>
          <Field
            label="Type DELETE to confirm"
            value={erase}
            onChange={(e) => setErase(e.target.value)}
          />
          <Button
            danger
            disabled={erase !== 'DELETE'}
            onClick={() => run(() => clearWorkspace(w.id))}
          >
            Permanently delete records
          </Button>
        </Sheet>
      )}
    </>
  );
}
