'use client';
import { AlertCircle, CheckCircle2, Cloud, CloudOff, RefreshCw, Shield } from 'lucide-react';

export const SYNC_STATUS_LABELS = {
  synced: 'Cloud synced',
  pending: 'Changes pending',
  incomplete: 'Sync incomplete',
  conflict: 'Conflict needs attention',
  attention: 'Sync failed',
  offline: 'Device offline',
  syncing: 'Syncing changes',
  unauthenticated: 'Sign in to sync',
};

const STATUS_DETAILS = {
  incomplete: 'A completed match is waiting for its innings or deliveries. It will retry automatically.',
  conflict: 'Both histories are preserved. Review the conflict before choosing a version.',
  attention: 'Your local changes remain saved. Retry when the connection is available.',
  offline: 'Scoring remains available on this device. Reconnect to upload local changes.',
  pending: 'Changes are saved locally and waiting to be confirmed by the cloud.',
  syncing: 'Your local changes are being confirmed by the cloud.',
  synced: 'All local changes have been confirmed by the cloud.',
  unauthenticated: 'Sign in to synchronize this device with your account.',
};

const FRIENDLY_STATUS_LABELS = {
  synced: 'All data is backed up',
  pending: 'Changes waiting for backup',
  incomplete: 'Backup incomplete',
  conflict: 'Changes need review',
  attention: 'Backup needs attention',
  offline: 'No internet connection',
  syncing: 'Backing up your data',
  unauthenticated: 'Sign in to back up',
};

const FRIENDLY_STATUS_DETAILS = {
  incomplete: 'A match is waiting for its full scorecard. It will try again automatically.',
  conflict: 'Both versions are kept until you choose which one to use.',
  attention: 'Your data is still saved here. Try again when you are connected.',
  offline: 'Your data stays available on this device. Reconnect to back it up.',
  pending: 'Your changes are saved here and waiting to be backed up.',
  syncing: 'Your changes are being backed up.',
  synced: 'Your data is saved on this device and backed up.',
  unauthenticated: 'Sign in to back up this device’s data to your team account.',
};

const STATUS_ICONS = {
  synced: CheckCircle2,
  pending: Cloud,
  incomplete: AlertCircle,
  conflict: AlertCircle,
  attention: AlertCircle,
  offline: CloudOff,
  syncing: RefreshCw,
  unauthenticated: Shield,
};

function timestamp(value, fallback = 'Not synced yet') {
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toLocaleString() : fallback;
}

export default function SyncStatus({
  status,
  pending = 0,
  progress = null,
  lastSuccessfulSync,
  error,
  onSync,
  syncing = false,
  compact = false,
  variant = 'inline',
  online = true,
  offlineReady = false,
  friendly = false,
  minimal = false,
  showLastSync = false,
  syncActionLabel,
}) {
  const labels = friendly ? FRIENDLY_STATUS_LABELS : SYNC_STATUS_LABELS;
  const details = friendly ? FRIENDLY_STATUS_DETAILS : STATUS_DETAILS;
  const key = labels[status] ? status : 'attention';
  const Icon = STATUS_ICONS[key];
  const manualSyncAvailable = typeof onSync === 'function' && key !== 'unauthenticated';
  const syncDisabled = !online || syncing || key === 'unauthenticated' || key === 'offline';

  if (variant === 'popover') {
    return (
      <section className={`sync-popover-content sync-${key}`} aria-label="Sync and offline status">
        <header className="sync-popover-header">
          <span className="sync-popover-icon" aria-hidden="true">
            <Icon size={18} className={syncing || key === 'syncing' ? 'spin' : ''} />
          </span>
          <span className="sync-popover-heading">
            <strong>Sync &amp; offline</strong>
            <small>{offlineReady ? 'Offline scoring ready' : 'Offline setup in progress'}</small>
          </span>
          <span className={`sync-popover-badge sync-badge-${key}`}>{labels[key]}</span>
        </header>

        <dl className="sync-popover-details">
          <div>
            <dt>Cloud connection</dt>
            <dd>{online ? (key === 'offline' ? 'Checking connection' : 'Online') : 'Offline'}</dd>
          </div>
          <div>
            <dt>Pending changes</dt>
            <dd>{pending > 0 ? `${pending} ${pending === 1 ? 'change' : 'changes'}` : 'None'}</dd>
          </div>
          <div>
            <dt>Last cloud sync</dt>
            <dd>{timestamp(lastSuccessfulSync)}</dd>
          </div>
        </dl>

        {error && <p className="sync-popover-error" role="alert">{error}</p>}
        {manualSyncAvailable && (
          <button
            className="button sync-popover-action"
            type="button"
            onClick={onSync}
            disabled={syncDisabled}
            aria-describedby={!online ? 'sync-offline-help' : undefined}
          >
            <RefreshCw size={16} className={syncing ? 'spin' : ''} aria-hidden="true" />
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
        )}
        <p className="sync-popover-footer" id={!online ? 'sync-offline-help' : undefined}>
          {!online && manualSyncAvailable
            ? 'Cloud sync requires an internet connection. Your local changes remain safe.'
            : details[key]}
        </p>
      </section>
    );
  }

  if (minimal) {
    return (
      <div className={`sync-status-bar sync-${key} sync-status-minimal`}>
        <span className="sync-status-label">{labels[key]}</span>
        <small>
          Last backup {timestamp(lastSuccessfulSync, 'Not yet')}
        </small>
        {error && <small role="alert">{error}</small>}
        {manualSyncAvailable && (
          <button
            className="button"
            type="button"
            onClick={onSync}
            disabled={syncDisabled}
          >
            {syncing ? 'Backing up…' : 'Backup Now'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`sync-status-bar sync-${key} ${compact ? 'sync-status-compact' : ''}`}>
      <Icon size={16} className={syncing || key === 'syncing' ? 'spin' : ''} />
      <span>{labels[key]}</span>
      {syncing && progress?.total > 0 ? (
        <small>
          {progress.uploaded} of {progress.total} records uploaded
        </small>
      ) : (
        pending > 0 && (
          <small>{friendly ? `${pending} changes waiting` : `${pending} pending`}</small>
        )
      )}
      {!compact && (
        <small>{friendly ? 'Available offline' : key === 'offline' ? 'Offline scoring ready' : 'Offline Ready'}</small>
      )}
      {!compact && details[key] && <small>{details[key]}</small>}
      {(showLastSync || (!compact && lastSuccessfulSync)) && (
        <small className="sync-status-last">
          {showLastSync ? 'Last sync' : friendly ? 'Last backup' : 'Last cloud sync'}{' '}
          {timestamp(lastSuccessfulSync)}
        </small>
      )}
      {!compact && error && <small role="alert">{error}</small>}
      {manualSyncAvailable && (
        <button className="button compact secondary" type="button" onClick={onSync} disabled={syncDisabled}>
          {syncing
            ? friendly
              ? 'Backing up…'
              : 'Syncing…'
            : syncActionLabel || (friendly ? 'Back up now' : 'Sync now')}
        </button>
      )}
    </div>
  );
}
