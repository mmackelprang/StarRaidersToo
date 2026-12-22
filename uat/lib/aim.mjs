/** Where the first enemy is drawn, in page pixels: the middle of its reddish-brown pixels */
export async function onScreen(game) {
  const { width, height } = game.page.viewportSize();
  const png = (await game.page.screenshot()).toString('base64');
  const found = await game.page.evaluate(async ({ data, width, height }) => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const context = new OffscreenCanvas(width, height).getContext('2d');
    context.drawImage(image, 0, 0, width, height);
    const { data: p } = context.getImageData(0, 0, width, height);
    let n = 0, x = 0, y = 0;
    for (let i = 0; i < p.length; i += 4) {
      const [px, py] = [(i / 4) % width, Math.floor(i / 4 / width)];
      if (py < 60 || py > height - 30 || p[i] < 50 || p[i] < 1.3 * p[i + 1]) continue; // Not red enough, or text
      n += 1; x += px; y += py;
    }
    return n && { x: x / n, y: y / n, n };
  }, { data: png, width, height });
  if (!found || found.n < 20) throw new Error('The enemy is not on the screen');
  return found;
}
