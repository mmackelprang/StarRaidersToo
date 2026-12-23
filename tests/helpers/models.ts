/** The project has no types for Node.js, and this one function does not need the package that has them */
const NODE_FILES: string = 'node:fs/promises';
const { readFile } = await import(NODE_FILES) as { readFile(path: string): Promise<Uint8Array> };

/**
 * A server with the real model files, except those that are missing: it answers as a server does that has no such
 * file. Other addresses go to `others`. Give it to vi.stubGlobal('fetch', ...)
 */
export function modelServer(
  { missing = [], others }: { missing?: string[]; others?: (url: string) => Promise<unknown> } = {},
) {
  const asked: string[] = [];
  const fetch = async (url: string) => {
    if (!url.endsWith('.glb')) return others!(url);
    const name = url.split('/').pop()!.replace('.glb', '');
    asked.push(name);
    if (missing.includes(name)) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(await readFile(`public/${url}`)));
  };
  return { fetch, asked };
}
