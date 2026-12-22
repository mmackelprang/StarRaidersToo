/** A dev server of our own on a free port, so that runs do not disturb each other or the owner's server */

import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';

export async function startServer(root) {
  const server = createHttpServer();
  // Vite's websocket must share this server: its own fixed port would clash with a second run.
  // No file watching: an edit must not reload a page in the middle of a journey
  const vite = await createServer({
    root,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: { server }, watch: null },
  });
  server.on('request', vite.middlewares);
  await new Promise(ready => server.listen(0, '127.0.0.1', ready));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    async close() {
      server.closeAllConnections();
      server.close();
      await vite.close();
    },
  };
}
