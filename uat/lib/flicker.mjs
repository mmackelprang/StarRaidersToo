/**
 * Does something flicker more than is safe? Limits as in WCAG 2.3.1: no more than 3 flashes in a second, general ones and
 * those of saturated red. There are two kinds of films. One is what the camera of the game shows around a torpedo, as large
 * as the torpedo itself, so that one that comes closer stays the same size in it. The other is the whole screen.
 */

/** Cells along the edge of a picture of a film, and how many radii of the ball it shows in each direction */
export const CELLS = 64;
export const RADII = 4;
const FRAMES_PER_SECOND = 60;
/** A flash is a change to and fro */
const MOST_TURNS = 6;
/** The changes that count: of luminance, where 1 is white, and of 320 times the surplus of red */
const [GENERAL, RED] = [0.1, 20];

const linear = Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const redness = (r, g, b) => Math.max(0, r - g - b) * 320;
const isSaturated = (r, g, b) => r > 0 && r / (r + g + b) >= 0.8;

/**
 * For each frame, how often the values turned round by at least this much within the second before.
 * `counts` says whether a turn matters whose dark side has this value
 */
export function turnsIn(values, by, counts = () => true) {
  let [low, high, direction] = [values[0], values[0], 0];
  const turns = [];
  return Uint8Array.from(values, (value, frame) => {
    if (value < low) low = value;
    if (value > high) high = value;
    if (direction >= 0 && high - value >= by && counts(value)) {
      [direction, low] = [-1, value];
      turns.push(frame);
    } else if (direction <= 0 && value - low >= by && counts(low)) {
      [direction, high] = [1, value];
      turns.push(frame);
    }
    if (turns[0] <= frame - FRAMES_PER_SECOND) turns.shift();
    return turns.length;
  });
}
const most = numbers => numbers.reduce((a, b) => Math.max(a, b), 0);

/** The largest number of marked cells in a window of this size, which may be larger than the picture */
function mostIn(isMarked, width, height, columns = CELLS, rows = CELLS) {
  /** How many are marked above and to the left of a corner */
  const sums = Array.from({ length: rows + 1 }, () => new Int32Array(columns + 1));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) sums[y + 1][x + 1] = sums[y][x + 1] + sums[y + 1][x] - sums[y][x] + (isMarked(y * columns + x) ? 1 : 0);
  }
  let found = 0;
  const [w, h] = [Math.min(columns, width), Math.min(rows, height)];
  for (let y = 0; y + h <= rows; y++) {
    for (let x = 0; x + w <= columns; x++) found = Math.max(found, sums[y + h][x + w] - sums[y][x + w] - sums[y + h][x] + sums[y][x]);
  }
  return found;
}

const isDark = low => low < 0.8;

/** Usual for these limits: a field of a third of the height of the screen, and 4 : 3. A quarter of it may flash */
const fieldOf = height => ({ width: height / 3 * 4 / 3, height: height / 3, safe: height / 3 * 4 / 3 * height / 3 / 4 });

/** How light and how red each of so many cells is in every picture, and which ones are ever of saturated red */
function valuesOf(pictures, count) {
  const [light, red] = [0, 1].map(() => Array.from({ length: count }, () => new Float32Array(pictures.length)));
  const saturated = new Uint8Array(count);
  pictures.forEach((picture, frame) => {
    for (let i = 0; i < count; i++) {
      const [r, g, b] = [linear[picture[3 * i]], linear[picture[3 * i + 1]], linear[picture[3 * i + 2]]];
      light[i][frame] = luminance(r, g, b);
      red[i][frame] = redness(r, g, b);
      if (isSaturated(r, g, b)) saturated[i] = 1;
    }
  });
  return { light, red, saturated };
}

/** For each cell and frame the turns in the second before */
function turnsOf({ light, red, saturated }) {
  const still = new Uint8Array(light[0].length);
  return {
    general: light.map(values => turnsIn(values, GENERAL, isDark)),
    red: red.map((values, i) => (saturated[i] ? turnsIn(values, RED) : still)),
  };
}

/**
 * `film`: for each frame { picture, radius }: 3 bytes per cell, and the radius of the ball on a screen that is `height` high.
 * Returns two judgments, each for general flashes and for red ones:
 * - `whole`: turns in a second of the mean of the ball and what is close around it. A strobe shows here, however small it is
 * - `area`: the places that flash too often at the same time, as a part of the area that is still safe. Over 1 is too much
 */
export function flickerOf(film, height) {
  const cells = Array.from({ length: CELLS ** 2 }, (_, i) => i);
  const isClose = cells.map(i => Math.hypot(i % CELLS - CELLS / 2 + 0.5, Math.floor(i / CELLS) - CELLS / 2 + 0.5) < 1.5 * CELLS / 2 / RADII);
  const close = isClose.filter(Boolean).length;
  const values = valuesOf(film.map(({ picture }) => picture), CELLS ** 2);
  const mean = all => film.map((_, frame) => cells.reduce((sum, i) => sum + (isClose[i] ? all[i][frame] / close : 0), 0));
  const turns = turnsOf(values);
  const area = (turns) => {
    const field = fieldOf(height);
    const parts = film.map(({ radius }, frame) => {
      if (!turns.some(t => t[frame] > MOST_TURNS)) return 0;
      const cell = 2 * RADII * radius / CELLS;
      return mostIn(i => turns[i][frame] > MOST_TURNS, Math.round(field.width / cell), Math.round(field.height / cell)) * cell ** 2 / field.safe;
    });
    return Number(most(parts).toFixed(2));
  };
  return {
    whole: { general: most(turnsIn(mean(values.light), GENERAL, isDark)), red: most(turnsIn(mean(values.red), RED)) },
    area: { general: area(turns.general), red: area(turns.red) },
  };
}

/** The edge of a cell in a film of the whole screen, in pixels */
const SCREEN_CELL = 4;

/**
 * `film`: pictures of the whole screen, 3 bytes per cell of SCREEN_CELL pixels. Returns the places that flash too often at
 * the same time, in the worst field anywhere on the screen, as a part of the area that is still safe. Over 1 is too much
 */
export function screenFlickerOf(film, { width, height }) {
  const [columns, rows] = [width, height].map(size => Math.floor(size / SCREEN_CELL));
  const field = fieldOf(height);
  const turns = turnsOf(valuesOf(film, columns * rows));
  const worst = all => Number(most(film.map((_, frame) => mostIn(i => all[i][frame] > MOST_TURNS,
    Math.round(field.width / SCREEN_CELL), Math.round(field.height / SCREEN_CELL), columns, rows) * SCREEN_CELL ** 2 / field.safe)).toFixed(2));
  return { general: worst(turns.general), red: worst(turns.red) };
}

/** No strobe, and in no place more than half of what is safe */
export const isCalm = ({ whole, area }) => Math.max(whole.general, whole.red) <= MOST_TURNS && Math.max(area.general, area.red) <= 0.5;

/** The part of the cells near the ball that differ clearly between two pictures */
export function change(before, after) {
  let [differ, all] = [0, 0];
  for (let i = 0; i < CELLS ** 2; i++) {
    if (Math.hypot(i % CELLS - CELLS / 2, Math.floor(i / CELLS) - CELLS / 2) > 2 * CELLS / 2 / RADII) continue;
    all += 1;
    if ([0, 1, 2].some(c => Math.abs(before[3 * i + c] - after[3 * i + c]) > 40)) differ += 1;
  }
  return differ / all;
}

/**
 * Film the canvas while `play` runs, which must draw every frame. For each view one film as flickerOf() wants it. A view is
 * a place that stays, { x, y, radius } in pixels, or { owner: 'player' | 'enemy' }: it follows the last torpedo they fired.
 * `scale`: how many pixels one unit has at distance 1
 */
export async function filmOf(page, { views, scale }, play) {
  const films = await record(page, { views, scale, columns: CELLS, rows: CELLS }, play);
  return films.map(film => film.map(({ picture, radius }) => ({ picture: Buffer.from(picture, 'base64'), radius })));
}

/** The same for the whole canvas of this size, for screenFlickerOf() */
export async function filmOfScreen(page, { width, height }, play) {
  const [film] = await record(page, {
    views: [{ whole: true }], columns: Math.floor(width / SCREEN_CELL), rows: Math.floor(height / SCREEN_CELL),
  }, play);
  return film.map(({ picture }) => Buffer.from(picture, 'base64'));
}

async function record(page, options, play) {
  await page.evaluate(([{ views, scale, columns, rows }, radii]) => {
    const canvas = document.getElementById('gameCanvas');
    const small = new OffscreenCanvas(columns, rows).getContext('2d', { willReadFrequently: true });
    const films = views.map(() => []);
    window.__films = films;
    let last = -1;
    const around = ({ x, y, radius }) => ({ left: x - radii * radius, top: y - radii * radius, width: 2 * radii * radius, height: 2 * radii * radius, radius });
    const placeOf = (view) => {
      if (view.whole) return { left: 0, top: 0, width: canvas.clientWidth, height: canvas.clientHeight };
      if (!view.owner) return around(view);
      const torpedo = window.__uat.snapshot().torpedoes.findLast(t => t.owner === view.owner);
      if (!torpedo || torpedo.position[2] > -1) return null;
      const [x, y, z] = torpedo.position;
      return around({ x: canvas.clientWidth / 2 - x * scale / z, y: canvas.clientHeight / 2 + y * scale / z, radius: -0.25 * scale / z });
    };
    const look = () => {
      if (window.__films !== films) return;
      requestAnimationFrame(look);
      const step = window.__uat.steps();
      if (step !== null && step === last) return; // A frame without a step shows the same again
      last = step;
      const places = views.map(placeOf);
      if (!places.every(Boolean)) return;
      places.forEach(({ left, top, width, height, radius }, view) => {
        const zoom = canvas.width / canvas.clientWidth;
        small.fillRect(0, 0, columns, rows);
        small.drawImage(canvas, left * zoom, top * zoom, width * zoom, height * zoom, 0, 0, columns, rows);
        const { data } = small.getImageData(0, 0, columns, rows);
        let text = '';
        for (let i = 0; i < data.length; i += 4) text += String.fromCharCode(data[i], data[i + 1], data[i + 2]);
        films[view].push({ picture: btoa(text), radius });
      });
    };
    requestAnimationFrame(look);
  }, [options, RADII]);
  await play();
  return page.evaluate(() => {
    const done = window.__films;
    window.__films = null;
    return done;
  });
}
