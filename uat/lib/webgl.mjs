/**
 * What Chrome says about the use of WebGL. It logs a call that failed only as a warning, as it does with hints about speed,
 * so the errors of the page do not include it.
 */

const IS_WEBGL = /WebGL|GL Driver Message|\bGL_[A-Z]/;
const IS_ERROR = /\bGL_(INVALID|OUT_OF)_|WebGL: (INVALID_|OUT_OF_|too many errors)/;

export function createWebGlLog() {
  const counts = new Map();
  const list = wanted => [...counts].filter(([text]) => IS_ERROR.test(text) === wanted).map(([text, count]) => ({ text, count }));
  return {
    /** A warning of the console, of whatever kind */
    add(message) {
      if (!IS_WEBGL.test(message)) return;
      const text = message.replace(/-0x[0-9a-f]+/gi, ''); // Of the context: another one on every page
      counts.set(text, (counts.get(text) ?? 0) + 1);
    },
    errors: () => list(true),
    warnings: () => list(false),
  };
}
