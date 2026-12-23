/**
 * Does a torpedo flicker more than is safe? Limits as in WCAG 2.3.1: no more than 3 flashes in a second, general ones and
 * those of saturated red. A film is what the camera of the game shows around a torpedo, as large as the torpedo itself,
 * so that one that comes closer stays the same size in it.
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
function mostIn(isMarked, width, height) {
  /** How many are marked above and to the left of a corner */
  const sums = Array.from({ length: CELLS + 1 }, () => new Int32Array(CELLS + 1));
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) sums[y + 1][x + 1] = sums[y][x + 1] + sums[y + 1][x] - sums[y][x] + (isMarked(y * CELLS + x) ? 1 : 0);
  }
  let found = 0;
  const [w, h] = [Math.min(CELLS, width), Math.min(CELLS, height)];
  for (let y = 0; y + h <= CELLS; y++) {
    for (let x = 0; x + w <= CELLS; x++) found = Math.max(found, sums[y + h][x + w] - sums[y][x + w] - sums[y + h][x] + sums[y][x]);
  }
  return found;
}

const isDark = low => low < 0.8;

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
  const [light, red] = [cells, cells].map(all => all.map(() => new Float32Array(film.length)));
  const saturated = new Uint8Array(CELLS ** 2);
  const [meanLight, meanRed] = [new Float32Array(film.length), new Float32Array(film.length)];
  film.forEach(({ picture }, frame) => {
    for (const i of cells) {
      const [r, g, b] = [linear[picture[3 * i]], linear[picture[3 * i + 1]], linear[picture[3 * i + 2]]];
      light[i][frame] = luminance(r, g, b);
      red[i][frame] = redness(r, g, b);
      if (isSaturated(r, g, b)) saturated[i] = 1;
      if (!isClose[i]) continue;
      meanLight[frame] += light[i][frame] / close;
      meanRed[frame] += red[i][frame] / close;
    }
  });
  const still = new Uint8Array(film.length);
  const area = (turns) => {
    // Usual for these limits: a field of a third of the height of the screen, and 4 : 3. A quarter of it may flash
    const [fieldWidth, fieldHeight] = [height / 3 * 4 / 3, height / 3];
    const parts = film.map(({ radius }, frame) => {
      if (!turns.some(t => t[frame] > MOST_TURNS)) return 0;
      const cell = 2 * RADII * radius / CELLS;
      return mostIn(i => turns[i][frame] > MOST_TURNS, Math.round(fieldWidth / cell), Math.round(fieldHeight / cell)) * cell ** 2 / (fieldWidth * fieldHeight / 4);
    });
    return Number(most(parts).toFixed(2));
  };
  return {
    whole: { general: most(turnsIn(meanLight, GENERAL, isDark)), red: most(turnsIn(meanRed, RED)) },
    area: {
      general: area(light.map(values => turnsIn(values, GENERAL, isDark))),
      red: area(red.map((values, i) => (saturated[i] ? turnsIn(values, RED) : still))),
    },
  };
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
  await page.evaluate(([cells, radii, wanted, pixels]) => {
    const canvas = document.getElementById('gameCanvas');
    const small = new OffscreenCanvas(cells, cells).getContext('2d', { willReadFrequently: true });
    const films = wanted.map(() => []);
    window.__films = films;
    let last = -1;
    const placeOf = (view) => {
      if (!view.owner) return view;
      const torpedo = window.__uat.snapshot().torpedoes.findLast(t => t.owner === view.owner);
      if (!torpedo || torpedo.position[2] > -1) return null;
      const [x, y, z] = torpedo.position;
      return { x: canvas.clientWidth / 2 - x * pixels / z, y: canvas.clientHeight / 2 + y * pixels / z, radius: -0.25 * pixels / z };
    };
    const look = () => {
      if (window.__films !== films) return;
      requestAnimationFrame(look);
      const step = window.__uat.steps();
      if (step !== null && step === last) return; // A frame without a step shows the same again
      last = step;
      const places = wanted.map(placeOf);
      if (!places.every(Boolean)) return;
      places.forEach(({ x, y, radius }, view) => {
        const [zoom, half] = [canvas.width / canvas.clientWidth, radii * radius];
        small.fillRect(0, 0, cells, cells);
        small.drawImage(canvas, (x - half) * zoom, (y - half) * zoom, 2 * half * zoom, 2 * half * zoom, 0, 0, cells, cells);
        const { data } = small.getImageData(0, 0, cells, cells);
        let text = '';
        for (let i = 0; i < data.length; i += 4) text += String.fromCharCode(data[i], data[i + 1], data[i + 2]);
        films[view].push({ picture: btoa(text), radius });
      });
    };
    requestAnimationFrame(look);
  }, [CELLS, RADII, views, scale]);
  await play();
  const films = await page.evaluate(() => {
    const done = window.__films;
    window.__films = null;
    return done;
  });
  return films.map(film => film.map(({ picture, radius }) => ({ picture: Buffer.from(picture, 'base64'), radius })));
}
