/** What the journeys see on the galactic map */

/** Pixels of the open map in 3D, each with its place in it: [x, y, 0xRRGGBB] */
async function pixels(game) {
  const box = await game.page.locator('.galactic-map-view').boundingBox();
  const [x, y, width, height] = [box.x, box.y, box.width, box.height].map(Math.round);
  return (await game.colours({ x, y, width, height })).map((colour, i) => [i % width, Math.floor(i / width), colour]);
}

/** Where the red of the target is on the map in 3D, or null */
export async function targetOnMap(game) {
  const red = (await pixels(game)).filter(([, , c]) => c >> 16 > 90 && ((c >> 8) & 255) < 45 && (c & 255) < 45);
  return red.length < 30 ? null : [0, 1].map(axis => Math.round(red.reduce((sum, p) => sum + p[axis], 0) / red.length));
}

/** How many pixels of the map in 3D have the colour of the rings around fleet and starbase of a raid */
export async function ringPixels(game) {
  return (await pixels(game)).filter(([, , c]) => c === 0xffaa00).length;
}

/** The sectors with a ring on the flat map, and whether it is 'dashed' or 'solid' */
export async function rings(game) {
  return game.page.locator('.classic-map > div').evaluateAll(cells => Object.fromEntries(cells.flatMap((cell, sector) => {
    const { outlineStyle } = getComputedStyle(cell);
    return outlineStyle === 'none' ? [] : [[sector, outlineStyle]];
  })));
}
