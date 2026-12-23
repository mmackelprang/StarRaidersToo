/**
 * What Chrome's network code did during a run. Twice a page could not be loaded from the server on this very
 * computer, and nothing told why. Chrome can only log from its start, so every run writes the log to a
 * temporary folder, and keeps it only if that happened. https://netlog-viewer.appspot.com shows it.
 */

import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function createNetLog() {
  const folder = await mkdtemp(join(tmpdir(), 'star-raiders-net-log-'));
  const file = join(folder, 'net-log.json');
  /** A log that is lost or stays behind is no reason to lose the report of the run */
  const orSay = (what, work) => work.catch(error => console.error(`${what}: ${error.message}`));
  return {
    browserArgs: [`--log-net-log=${file}`],
    /** Delete the log, or keep a copy as this file. Only after the browser has closed, because it writes until then */
    async close({ keepAs } = {}) {
      if (keepAs) await orSay('The network log could not be kept', copyFile(file, keepAs));
      await orSay(`The temporary folder ${folder} could not be removed`,
        rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
    },
  };
}
