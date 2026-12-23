/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected pass" until the
 * entry is removed here, so that a later regression is not hidden. The change that fixes a check
 * removes its entry. Tasks are those of docs/superpowers/plans/2026-12-22-finish-the-port.md.
 */

export const KNOWN_FAILURES = {};
