/**
 * Turns the checks of one journey into one honest verdict.
 *
 * pass             every check passed
 * known failure    only checks listed in known-failures.mjs failed, or were blocked by those
 * unexpected pass  a listed check passes now: remove it from the list, or it hides a later regression
 * not checked      something could not be checked, and no known failure explains why
 * fail             a check failed
 * error            the journey could not finish
 * not run          the browser could not reach the test server, crashed or gave no page, which says nothing about the game
 */

/** The browser got no connection to the test server */
export class PageNotLoaded extends Error {
  name = 'PageNotLoaded';
}

/** The browser crashed, or gave no page to play in */
export class BrowserFailed extends Error {
  name = 'BrowserFailed';
}

/** Is this an error of Chrome that means "no connection"? Not ERR_ABORTED or an answer such as 404: the game can cause those */
export function isNoConnection(text) {
  return /net::ERR_(CONNECTION_\w+|ADDRESS_\w+|NETWORK_\w+|SOCKET_NOT_CONNECTED|EMPTY_RESPONSE|TIMED_OUT)\b/.test(text);
}

/** What the page reported, without what follows from a missing connection if the journey stopped for that */
export function errorsOfTheGame(pageErrors, error) {
  if (!(error instanceof PageNotLoaded)) return pageErrors;
  return pageErrors.filter(text => !isNoConnection(text) && !text.includes('Failed to fetch dynamically imported module'));
}

/**
 * @param checks {label, status: 'pass'|'fail'|'not checked', because?}[]
 * @param known {[label]: reason} for this journey
 * @param error whatever stopped the journey early
 */
export function judge(checks, known = {}, error = null) {
  const notLoaded = error instanceof PageNotLoaded || error instanceof BrowserFailed;
  const missing = notLoaded ? [] : Object.keys(known)
    .filter(label => !checks.some(c => c.label === label))
    .map(label => ({ label, status: 'not checked', because: 'listed as a known failure, but the journey has no such check' }));

  const judged = [...checks, ...missing].map(check => {
    const reason = known[check.label];
    if (check.status === 'fail' && reason) return { ...check, status: 'known failure', reason };
    if (check.status === 'pass' && reason) return { ...check, status: 'unexpected pass', reason };
    if (check.status === 'not checked' && known[check.because]) return { ...check, status: 'blocked' };
    return check;
  });

  const has = status => judged.some(c => c.status === status);
  let status = 'pass';
  if (error && !notLoaded) status = 'error';
  else if (has('fail')) status = 'fail';
  else if (notLoaded) status = 'not run';
  else if (has('not checked') || judged.length === 0) status = 'not checked';
  else if (has('unexpected pass')) status = 'unexpected pass';
  else if (has('known failure')) status = 'known failure';
  return { status, checks: judged };
}

/** 0: all fine. 1: something needs attention. 2: nothing ran, or not everything. Always so if a browser failed */
export function exitCode(statuses, browserFailed = false) {
  if (browserFailed) return 2;
  if (!statuses.every(s => ['pass', 'known failure', 'not run'].includes(s))) return 1;
  return statuses.length === 0 || statuses.includes('not run') ? 2 : 0;
}

/**
 * Is a console error about the connection Vite uses to reload edited pages? The game opens no websocket,
 * and on a busy computer this one sometimes fails. Vite's other errors do count: a file may be broken
 */
export function isFromDevServer(text) {
  return /^WebSocket connection to 'ws:\/\/.*token=.* failed/.test(text) || text.startsWith('[vite] failed to connect to websocket');
}
