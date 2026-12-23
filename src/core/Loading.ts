/** Waiting for files without ever hanging. It does not matter what they are: sounds, models and so on */

/** `done` of `total` have ended, well or not */
export type Progress = (done: number, total: number) => void;

/** Seconds without any news after which nobody waits any longer. A slow connection has news all the time */
export const PATIENCE = 10;

/** Wait until all have ended, or until those that are left stay silent for too long. It never fails */
export function waitForAll(loads: readonly Promise<unknown>[], onProgress: Progress = () => {}): Promise<void> {
  return new Promise((resolve) => {
    let done = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isOver = false;

    const report = () => {
      if (isOver) return;
      clearTimeout(timer);
      onProgress(done, loads.length);
      if (done === loads.length) {
        isOver = true;
        resolve();
      } else {
        timer = setTimeout(giveUp, PATIENCE * 1000);
      }
    };
    const giveUp = () => {
      done = loads.length;
      report();
    };
    const oneMore = () => {
      done += 1;
      report();
    };

    report();
    for (const load of loads) load.then(oneMore, oneMore);
  });
}
