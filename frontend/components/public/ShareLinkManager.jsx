'use client';
import { liveQuery } from 'dexie';
import { useEffect, useRef, useState } from 'react';
import { Copy, Link2, Share2, Trash2 } from 'lucide-react';
import { db } from '../../lib/db';
import { Button, Sheet } from '../ui';

function sharingMessage(type, name, matchStatus) {
  if (type !== 'match') return `Explore ${name}'s cricket team stats on Crease:`;
  return matchStatus === 'completed'
    ? `Check out our match on Crease: ${name}. View the complete scorecard:`
    : `Watch ${name} live on Crease! Follow the score here:`;
}

async function copyText(value, input) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Continue to the selection-based fallback for browsers without clipboard permission.
  }
  if (!input) return false;
  input.focus();
  input.select();
  return document.execCommand('copy');
}

export default function ShareLinkManager({
  type,
  resourceId,
  resourceName,
  buttonLabel,
  workspaceId,
  matchStatus,
  allowCreate = true,
  onOpen,
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [nativeShareAvailable, setNativeShareAvailable] = useState(false);
  const [matchSyncCheck, setMatchSyncCheck] = useState({
    key: '',
    pending: null,
    error: false,
  });
  const linkInput = useRef(null);
  const route = `/api/shares/${type}`;
  const identifier = type === 'match' ? 'matchId' : 'teamId';
  const title =
    type === 'match'
      ? matchStatus === 'completed'
        ? 'Share Match'
        : 'Share Live Match'
      : 'Share Team Stats';
  const shareMessage = sharingMessage(type, resourceName, matchStatus);
  const matchSyncKey = `${workspaceId || ''}:${resourceId}`;
  const currentMatchSync =
    matchSyncCheck.key === matchSyncKey ? matchSyncCheck : null;
  const syncBlockReason =
    type !== 'match' || matchStatus !== 'completed'
      ? ''
      : currentMatchSync?.error
        ? 'Could not verify this match’s sync status. Sync the match and retry before sharing.'
        : !currentMatchSync || currentMatchSync.pending === null
          ? 'Checking that the latest match score is synced…'
          : currentMatchSync.pending
            ? 'This match has unsynced changes. Sync them before sharing the latest result. Existing links show the last synced scorecard.'
            : '';

  useEffect(() => {
    setNativeShareAvailable(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  useEffect(() => {
    if (type !== 'match' || matchStatus !== 'completed') {
      setMatchSyncCheck({ key: matchSyncKey, pending: false, error: false });
      return undefined;
    }
    if (!workspaceId) {
      setMatchSyncCheck({ key: matchSyncKey, pending: null, error: true });
      return undefined;
    }

    setMatchSyncCheck({ key: matchSyncKey, pending: null, error: false });
    const subscription = liveQuery(async () => {
      const changes = await db.pendingChanges.where('workspaceId').equals(workspaceId).toArray();
      return changes.some(
        (change) =>
          (change.table === 'matches' && change.recordId === resourceId) ||
          (['innings', 'events', 'audits'].includes(change.table) &&
            change.data?.matchId === resourceId),
      );
    }).subscribe({
      next: (pending) => setMatchSyncCheck({ key: matchSyncKey, pending, error: false }),
      error: () => setMatchSyncCheck({ key: matchSyncKey, pending: null, error: true }),
    });
    return () => subscription.unsubscribe();
  }, [matchStatus, matchSyncKey, resourceId, type, workspaceId]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      setMessage('');
      try {
        const query = new URLSearchParams({ [identifier]: resourceId });
        const response = await fetch(`${route}?${query}`, {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load sharing settings.');
        setActive(result.active === true);
        setShareUrl(typeof result.shareUrl === 'string' ? result.shareUrl : '');
      } catch (loadError) {
        if (loadError.name !== 'AbortError')
          setError(loadError.message || 'Could not load sharing settings.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [identifier, open, resourceId, route]);

  async function createLink() {
    if (syncBlockReason) return;
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(route, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [identifier]: resourceId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not create a sharing link.');
      setActive(result.active === true);
      setShareUrl(typeof result.shareUrl === 'string' ? result.shareUrl : '');
      setMessage(result.active ? 'Your public link is ready.' : '');
    } catch (createError) {
      setError(createError.message || 'Could not create a sharing link.');
    } finally {
      setLoading(false);
    }
  }

  async function copyLink() {
    setError('');
    try {
      if (!(await copyText(shareUrl, linkInput.current)))
        throw new Error('Copy is unavailable. Select and copy the link above.');
      setMessage('Link copied.');
    } catch (copyError) {
      setError(copyError.message || 'Could not copy the link.');
    }
  }

  async function revokeLink() {
    if (!window.confirm('Turn off this public link? Anyone using it will lose access.')) return;
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(route, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [identifier]: resourceId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not turn off this link.');
      setActive(false);
      setShareUrl('');
      setMessage(result.revoked ? 'Public access has been turned off.' : 'No active link was found.');
    } catch (revokeError) {
      setError(revokeError.message || 'Could not turn off this link.');
    } finally {
      setLoading(false);
    }
  }

  async function nativeShare() {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      setError('Sharing is not supported on this device. Copy the link instead.');
      return;
    }
    try {
      await navigator.share({ title: resourceName, text: shareMessage, url: shareUrl });
    } catch (shareError) {
      if (shareError.name !== 'AbortError')
        setError('Could not open the share menu. Copy the link instead.');
    }
  }

  return (
    <>
      <Button
        secondary
        compact
        type="button"
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        <Share2 size={16} aria-hidden="true" />
        {buttonLabel || title}
      </Button>
      {open && (
        <Sheet title={title} close={() => setOpen(false)}>
          <div className="share-link-dialog">
            <p>
              Anyone with this link can view {type === 'match' ? 'the match' : 'this team’s public statistics'}.
              You can turn off access at any time.
            </p>
            {loading && <p role="status">Loading sharing options…</p>}
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="share-link-feedback" role="status">
                {message}
              </p>
            )}
            {syncBlockReason && (
              <p className="notice" role="status">
                {syncBlockReason}
              </p>
            )}
            {active && shareUrl ? (
              <>
                {syncBlockReason ? (
                  <p className="share-link-empty">
                    The active link reflects the last synced scorecard. Sync this match before
                    sharing the link.
                  </p>
                ) : (
                  <>
                    <label className="share-link-field">
                      <span>Public link</span>
                      <input
                        ref={linkInput}
                        value={shareUrl}
                        readOnly
                        aria-label="Public sharing link"
                      />
                    </label>
                    <div className="share-link-actions">
                      <Button type="button" onClick={copyLink} disabled={loading}>
                        <Copy size={16} aria-hidden="true" />
                        Copy Link
                      </Button>
                      <a
                        className="button secondary"
                        href={`https://wa.me/?text=${encodeURIComponent(`${shareMessage} ${shareUrl}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        WhatsApp
                      </a>
                      <a
                        className="button secondary"
                        href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Facebook
                      </a>
                      {nativeShareAvailable && (
                        <Button secondary type="button" onClick={nativeShare} disabled={loading}>
                          <Share2 size={16} aria-hidden="true" />
                          Share…
                        </Button>
                      )}
                    </div>
                  </>
                )}
                <div className="share-link-actions">
                  <Button
                    secondary
                    danger
                    type="button"
                    onClick={revokeLink}
                    disabled={loading}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Revoke Link
                  </Button>
                </div>
              </>
            ) : (
              <>
                {!loading && (
                  <p className="share-link-empty">
                    {allowCreate
                      ? 'No public link is active yet.'
                      : 'No active public link. Sharing is not available for this item.'}
                  </p>
                )}
                {allowCreate && (
                  <Button
                    type="button"
                    onClick={createLink}
                    disabled={loading || Boolean(syncBlockReason)}
                  >
                    <Link2 size={16} aria-hidden="true" />
                    {loading
                      ? 'Creating…'
                      : syncBlockReason
                        ? 'Sync match to continue'
                        : 'Create Public Link'}
                  </Button>
                )}
              </>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
