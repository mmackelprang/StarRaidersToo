import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createNetLog } from '../../uat/lib/net-log.mjs';

// No real folder: only what the log does with it
vi.mock('node:fs/promises', () => ({ copyFile: vi.fn(), mkdtemp: vi.fn(), rm: vi.fn() }));

const FOLDER = 'the-log-folder';
const FILE = join(FOLDER, 'net-log.json');

beforeEach(() => {
  vi.mocked(mkdtemp).mockResolvedValue(FOLDER);
  vi.mocked(copyFile).mockResolvedValue();
  vi.mocked(rm).mockResolvedValue();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('the network log', () => {
  it('is written by Chrome to a temporary folder, and deleted after a normal run', async () => {
    const log = await createNetLog();
    expect(log.browserArgs).toEqual([`--log-net-log=${FILE}`]);
    await log.close();
    expect(copyFile).not.toHaveBeenCalled();
    expect(rm).toHaveBeenCalledWith(FOLDER, expect.objectContaining({ recursive: true }));
  });

  it('is copied before it is deleted when it is needed', async () => {
    const log = await createNetLog();
    await log.close({ keepAs: 'results/net-log.json' });
    expect(copyFile).toHaveBeenCalledWith(FILE, 'results/net-log.json');
    expect(vi.mocked(copyFile).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(rm).mock.invocationCallOrder[0]);
  });

  it('never costs the report of the run, but says what went wrong', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(copyFile).mockRejectedValue(new Error('ENOENT'));
    vi.mocked(rm).mockRejectedValue(new Error('EBUSY'));
    const log = await createNetLog();
    await expect(log.close({ keepAs: 'results/net-log.json' })).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('ENOENT'));
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('EBUSY'));
  });
});
