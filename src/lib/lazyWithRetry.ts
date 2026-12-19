import { type ComponentType, lazy } from 'react';
import { reloadForStaleBundle } from './swUpdate';

/**
 * React.lazy that recovers from a chunk that no longer exists after a deploy:
 * reload once (time-guarded, so a broken deploy cannot loop), otherwise rethrow.
 */
export function lazyWithRetry<T extends ComponentType<unknown>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(() =>
    factory().catch((error: unknown) => {
      if (reloadForStaleBundle()) {
        // Return a never-resolving promise so React doesn't render an error
        // while the page reloads
        return new Promise<never>(() => {});
      }
      throw error;
    }),
  );
}
