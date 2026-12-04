'use client';
import Link from 'next/link';
import { Settings, Shield, UserRound } from 'lucide-react';
import SignOutAction from './SignOutAction';
import SyncStatus from './SyncStatus';

const ROLE_LABELS = { owner: 'Owner', scorer: 'Scorer', viewer: 'Viewer' };

export default function TeamAccountMenu({
  session,
  workspaceId,
  syncStatus,
  pendingSync,
  lastSuccessfulSync,
  syncError,
  syncing,
  onSync,
  online,
  offlineReady,
  onNavigate,
  onDismiss,
}) {
  if (!session) {
    return (
      <nav className="account-menu-actions" aria-label="Account actions">
        <Link href="/account/login/" className="account-menu-item" onClick={onNavigate}>
          <Shield size={20} strokeWidth={1.9} />
          <span>Sign in / Sync</span>
        </Link>
        <Link href="/app/more/" className="account-menu-item" onClick={onNavigate}>
          <Settings size={19} aria-hidden="true" />
          <span>Settings</span>
        </Link>
      </nav>
    );
  }

  const showSyncStatus =
    syncing ||
    syncStatus === 'syncing' ||
    pendingSync > 0 ||
    Boolean(syncError) ||
    ['attention', 'conflict', 'incomplete'].includes(syncStatus);

  return (
    <div className="team-account-menu">
      <div className="team-account-identity" aria-label="Account details">
        <span className="team-account-avatar" aria-hidden="true">
          {(session.teamName || 'C').trim().slice(0, 1).toUpperCase()}
        </span>
        <span>
          <strong title={session.teamName}>{session.teamName}</strong>
          <small>
            {session.teamId} · {ROLE_LABELS[session.role] || session.role}
          </small>
        </span>
      </div>
      {showSyncStatus && (
        <SyncStatus
          status={
            syncError && !['conflict', 'incomplete'].includes(syncStatus)
              ? 'attention'
              : syncStatus
          }
          pending={pendingSync}
          lastSuccessfulSync={lastSuccessfulSync}
          error={syncError}
          onSync={onSync}
          syncing={syncing}
          compact
          online={online}
          offlineReady={offlineReady}
        />
      )}
      <nav className="account-menu-actions" aria-label="Account actions">
        <Link
          href="/account/settings/"
          className="account-menu-item"
          onClick={onNavigate}
        >
          <UserRound size={18} aria-hidden="true" />
          <span>My Profile</span>
        </Link>
        <Link href="/app/more/" className="account-menu-item" onClick={onNavigate}>
          <Settings size={18} aria-hidden="true" />
          <span>Settings</span>
        </Link>
        <SignOutAction
          workspaceId={workspaceId}
          compact
          label="Sign Out"
          restoreFocus={onDismiss}
        />
      </nav>
    </div>
  );
}
