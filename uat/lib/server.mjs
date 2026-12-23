/** A dev server of our own on a free port, so that runs do not disturb each other or the owner's server */

import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

export async function startServer(root) {
  // A new, empty cache for every run. With an older one Vite notices a new import of a library only when a page
  // asks for it, bundles the libraries again, and pages that are loading get 404 for the bundles they knew
  const cacheDir = await mkdtemp(join(await realpath(tmpdir()), 'star-raiders-uat-'));
  /** A folder that stays behind is untidy, but no reason to lose the report of the run */
  const removeCache = () => rm(cacheDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    .catch(error => console.error(`The temporary folder ${cacheDir} could not be removed: ${error.message}`));
  const server = createHttpServer();
  // Vite's websocket must share this server: its own fixed port would clash with a second run.
  // No file watching: an edit must not reload a page in the middle of a journey
  const vite = await createServer({
    root,
    cacheDir,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: { server }, watch: null },
  }).catch(async error => {
    await removeCache();
    throw error;
  });
  server.on('request', vite.middlewares);
  await new Promise(ready => server.listen(0, '127.0.0.1', ready));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    async close() {
      server.closeAllConnections();
      server.close();
      try {
        await vite.close();
      } finally {
        await removeCache();
      }
    },
  };
}
