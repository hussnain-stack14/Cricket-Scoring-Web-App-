'use client';
import { useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Sheet } from './ui';
import { signOutWorkspace } from '../lib/db';
import { getPendingCount, logoutTeamSession, markWorkspaceSignedOut } from '../lib/sync';

export default function SignOutAction({
  workspaceId,
  compact = false,
  onOpen,
  restoreFocus,
  label = 'Sign out',
}) {
  const triggerRef = useRef(null);
  const finishingRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);

  async function showConfirmation() {
    if (finishingRef.current) return;
    onOpen?.();
    setOpen(true);
    if (workspaceId) {
      const count = await getPendingCount(workspaceId).catch(() => 0);
      setPending(count);
    } else {
      setPending(0);
    }
  }

  function closeConfirmation() {
    if (finishingRef.current) return;
    setOpen(false);
    window.setTimeout(() => {
      if (restoreFocus) {
        restoreFocus();
        return;
      }
      const trigger = triggerRef.current;
      const popover = trigger?.closest('details.header-popover');
      (popover && !popover.open ? popover.querySelector('summary') : trigger)?.focus();
    }, 0);
  }

  async function finishSignOut() {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setBusy(true);
    markWorkspaceSignedOut(workspaceId);
    // Invalidate server session in the background with keepalive so sign-out is never blocked.
    void logoutTeamSession(workspaceId).catch(() => {});
    await signOutWorkspace(workspaceId).catch(() => {});

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('crease-account-session');
      channel.postMessage({ type: 'signed-out', workspaceId });
      channel.close();
    }
    try {
      localStorage.setItem(
        'crease-account-signed-out',
        JSON.stringify({ workspaceId, nonce: crypto.randomUUID() }),
      );
      localStorage.removeItem('crease-account-signed-out');
    } catch {
      // Ignore storage notification errors when redirecting.
    }
    window.location.assign('/account/login/');
  }

  return (
    <>
      <button
        ref={triggerRef}
        className={`${compact ? 'account-menu-item' : 'sidebar-link'} signout-link ${compact ? 'compact' : ''}`}
        type="button"
        onClick={() => void showConfirmation()}
        title={label}
      >
        <LogOut size={18} />
        <span>{label}</span>
      </button>
      {open && (
        <Sheet title="Sign out of Crease?" close={closeConfirmation}>
          <p>Are you sure you want to sign out?</p>
          {pending > 0 ? (
            <p role="status">
              You have {pending} unsynced change{pending === 1 ? '' : 's'} on this device. They
              will remain safely stored until you sign in again.
            </p>
          ) : (
            <p role="status">Your local team records will remain safely stored on this device.</p>
          )}
          <div className="signout-actions">
            <button
              className="button secondary"
              type="button"
              onClick={closeConfirmation}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              className="button danger secondary"
              type="button"
              onClick={() => void finishSignOut()}
              disabled={busy}
            >
              <LogOut size={15} />
              {busy ? 'Signing out…' : 'Confirm Sign Out'}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
