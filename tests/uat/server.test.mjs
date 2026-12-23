import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'vite';
import { startServer } from '../../uat/lib/server.mjs';

// No real folder and no real Vite: only what startServer does with them
vi.mock('node:fs/promises', () => ({ mkdtemp: vi.fn(), realpath: vi.fn(async path => path), rm: vi.fn() }));
vi.mock('vite', () => ({ createServer: vi.fn() }));

const CACHE = 'the-cache-folder';

beforeEach(() => {
  vi.mocked(mkdtemp).mockResolvedValue(CACHE);
  vi.mocked(rm).mockResolvedValue();
  vi.mocked(createServer).mockResolvedValue({ middlewares: () => {}, close: async () => {} });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('startServer', () => {
  it('removes its cache folder when it closes', async () => {
    const server = await startServer('.');
    expect(rm).not.toHaveBeenCalled();
    await server.close();
    expect(rm).toHaveBeenCalledWith(CACHE, expect.objectContaining({ recursive: true }));
  });

  it('closes without an error if the cache folder cannot be removed, but says so', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(rm).mockRejectedValue(new Error('EBUSY'));
    const server = await startServer('.');
    await expect(server.close()).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('EBUSY'));
  });

  it('removes its cache folder also if Vite does not close, and tells why it did not', async () => {
    vi.mocked(createServer).mockResolvedValue({ middlewares: () => {}, close: async () => { throw new Error('still busy'); } });
    const server = await startServer('.');
    await expect(server.close()).rejects.toThrow('still busy');
    expect(rm).toHaveBeenCalledWith(CACHE, expect.anything());
  });

  it('leaves no cache folder behind if Vite does not start', async () => {
    vi.mocked(createServer).mockRejectedValue(new Error('bad config'));
    await expect(startServer('.')).rejects.toThrow('bad config');
    expect(rm).toHaveBeenCalledWith(CACHE, expect.anything());
  });
});
