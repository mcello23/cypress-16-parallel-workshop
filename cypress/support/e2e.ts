import './commands';

/**
 * Returns a deterministic, worker-isolated account email using Cypress 16.7.0's
 * read-only `Cypress.config('workerIndex')` (`0`, `1`, `2`, ... under `--workers`,
 * or `null` during serial runs).
 */
export function workerAccount(rolePrefix: 'qa' | 'viewer' = 'qa'): string {
  const idx = Cypress.config('workerIndex');
  const suffix = idx === null || idx === undefined ? 'serial' : `w${idx}`;
  return `${rolePrefix}-${suffix}@demo.local`;
}

/**
 * Resolves a downloaded file inside Cypress's worker-scoped `downloadsFolder`.
 * Under `--workers 2+`, Cypress 16.7.0 automatically isolates each worker into
 * `cypress/downloads/worker-<n>/<filename>`.
 */
export function workerDownloadPath(filename: string): string {
  const downloadsDir = Cypress.config('downloadsFolder');
  return `${downloadsDir}/${filename}`;
}
