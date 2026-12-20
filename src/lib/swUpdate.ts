/**
 * Helpers for the PWA update flow: deciding whether it is safe to reload the
 * open page, and recovering from assets that disappeared after a deploy.
 */

let unsavedCount = 0;

/** Called by forms that hold unsaved edits (see useWarnOnUnload). Returns an unregister function. */
export function registerUnsavedChanges(): () => void {
  unsavedCount += 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    unsavedCount -= 1;
  };
}

/**
 * True when an automatic reload could throw away work: a form registered
 * unsaved changes, or a dialog or side panel is open (editing happens there).
 */
export function hasUnsavedWork(): boolean {
  if (unsavedCount > 0) return true;
  return document.querySelector('[role="dialog"], [aria-modal="true"]') !== null;
}

const RELOAD_KEY = 'openbin-stale-reload-at';
const RELOAD_GUARD_MS = 30_000;

/**
 * Reload once because a hashed asset or lazy chunk no longer exists. A second
 * failure within 30 seconds does not reload again, so a genuinely broken
 * deploy cannot cause a reload loop. Returns true when a reload was started.
 */
export function reloadForStaleBundle(): boolean {
  // An upload or unsaved edit is running: a reload would throw it away.
  if (unsavedCount > 0) return false;
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
  } catch {
    // sessionStorage unavailable: fall through and reload once
  }
  if (Date.now() - last < RELOAD_GUARD_MS) return false;
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  window.location.reload();
  return true;
}

/** Vite fires `vite:preloadError` when a lazy-loaded chunk fails to load. */
export function installStaleBundleRecovery(): () => void {
  const handler = (event: Event) => {
    if (reloadForStaleBundle()) event.preventDefault();
  };
  window.addEventListener('vite:preloadError', handler);
  return () => window.removeEventListener('vite:preloadError', handler);
}
