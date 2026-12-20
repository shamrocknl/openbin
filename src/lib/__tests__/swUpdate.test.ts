import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasUnsavedWork, installStaleBundleRecovery, registerUnsavedChanges, reloadForStaleBundle } from '../swUpdate';

const reload = vi.fn();

beforeEach(() => {
  sessionStorage.clear();
  reload.mockReset();
  Object.defineProperty(window, 'location', { value: { ...window.location, reload }, writable: true, configurable: true });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('hasUnsavedWork', () => {
  it('is false on a quiet page', () => {
    expect(hasUnsavedWork()).toBe(false);
  });

  it('is true while a form registered unsaved changes, and false after it unregisters', () => {
    const unregister = registerUnsavedChanges();
    expect(hasUnsavedWork()).toBe(true);
    unregister();
    unregister();
    expect(hasUnsavedWork()).toBe(false);
  });

  it('is true while a dialog is open', () => {
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(hasUnsavedWork()).toBe(true);
  });
});

describe('stale bundle recovery', () => {
  it('reloads once, then not again within the guard window', () => {
    expect(reloadForStaleBundle()).toBe(true);
    expect(reloadForStaleBundle()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload while an upload or edit is registered', () => {
    const done = registerUnsavedChanges();
    expect(reloadForStaleBundle()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    done();
    expect(reloadForStaleBundle()).toBe(true);
  });

  it('reloads on vite:preloadError and cancels the error', () => {
    const remove = installStaleBundleRecovery();
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    remove();
  });
});
