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
 * For each frame whether the values turned round there by at least this much: 1 up, -1 down, or 0.
 * `counts` says whether a turn matters whose dark side has this value
 */
function changesIn(values, by, counts = () => true) {
  const changes = new Int8Array(values.length);
  let [low, high, direction] = [values[0], values[0], 0];
  for (let frame = 0; frame < values.length; frame++) {
    const value = values[frame];
    if (value < low) low = value;
    if (value > high) high = value;
    if (direction >= 0 && high - value >= by && counts(value)) {
      direction = changes[frame] = -1;
      low = value;
    } else if (direction <= 0 && value - low >= by && counts(low)) {
      direction = changes[frame] = 1;
      high = value;
    }
  }
  return changes;
}

/** For each frame, how many changes there were within the second before */
function countOf(changes) {
  const counts = new Uint8Array(changes.length);
  for (let frame = 0, count = 0; frame < changes.length; frame++) {
    if (changes[frame]) count++;
    if (frame >= FRAMES_PER_SECOND && changes[frame - FRAMES_PER_SECOND]) count--;
    counts[frame] = count;
  }
  return counts;
}
export const turnsIn = (values, by, counts) => countOf(changesIn(values, by, counts));
const most = numbers => numbers.reduce((a, b) => Math.max(a, b), 0);

/** For each corner between the cells, how many are marked above and to the left of it */
function sumsOf(isMarked, columns, rows) {
  const sums = new Int32Array((columns + 1) * (rows + 1));
  for (let y = 0; y < rows; y++) {
    let row = 0;
    for (let x = 0; x < columns; x++) {
      if (isMarked(y * columns + x)) row++;
      sums[(y + 1) * (columns + 1) + x + 1] = sums[y * (columns + 1) + x + 1] + row;
    }
  }
  return sums;
}

/** The largest number of marked cells in a window of this size, which may be larger than the picture */
function mostIn(isMarked, width, height, columns = CELLS, rows = CELLS) {
  const sums = sumsOf(isMarked, columns, rows);
  let found = 0;
  const [w, h] = [Math.min(columns, width), Math.min(rows, height)];
  for (let at = 0; at < (rows - h + 1) * (columns + 1); at++) {
    if (at % (columns + 1) + w > columns) continue;
    found = Math.max(found, sums[at + h * (columns + 1) + w] - sums[at + w] - sums[at + h * (columns + 1)] + sums[at]);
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

/** For each cell its changes in every frame */
function changesOf({ light, red, saturated }) {
  const still = new Int8Array(light[0].length);
  return {
    general: light.map(values => changesIn(values, GENERAL, isDark)),
    red: red.map((values, i) => (saturated[i] ? changesIn(values, RED) : still)),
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
  const { general, red } = changesOf(values);
  const area = (changes) => {
    const turns = changes.map(countOf);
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
    area: { general: area(general), red: area(red) },
  };
}

/** The edge of a cell in a film of the whole screen, in pixels */
const SCREEN_CELL = 4;

/** What changes within so many frames changes at the same time. A strobe needs one, light that swells needs more */
const AT_ONCE = [1, 2, 4];

/** Do `up` and `down` reach so much by turns, more than three times each in a second? */
function alternates(up, down, much) {
  return [0, 1].some((first) => {
    const turns = [];
    let next = first;
    for (let frame = 0; frame < up.length; frame++) {
      if ((next ? down : up)[frame] < much) continue;
      next = 1 - next;
      turns.push(frame);
      if (turns.length > MOST_TURNS && frame - turns.at(-1 - MOST_TURNS) < FRAMES_PER_SECOND) return true;
    }
    return false;
  });
}

/**
 * The largest area in one field that flashes, wherever in the field each flash is. Two ways to count what grows light, and
 * the same for dark:
 * - of the whole field, less what grows dark at the same time. So sparks that only move count little, as there is always
 *   about as much of both
 * - only the places that flash too often, in the same frame. That also finds two halves that flash by turns. Its limit: if
 *   the places of a half change a few frames apart, it sees only those of one frame, a part of the half. A longer time would
 *   take places for one flash that each flash at a time of their own
 */
function areaTogether(changes, turns, field, columns, rows) {
  const wide = columns + 1;
  const [w, h] = [Math.min(columns, field.columns), Math.min(rows, field.rows)];
  const frames = changes[0].length;
  const [up, down] = [new Int32Array(frames), new Int32Array(frames)];
  const inField = (sums, at) => sums[at + h * wide + w] - sums[at + w] - sums[at + h * wide] + sums[at];
  let found = 0;
  const search = (sums, less) => {
    for (let at = 0; at < (rows - h + 1) * wide; at++) {
      if (at % wide + w > columns) continue;
      for (let f = 0; f < frames; f++) {
        const [light, dark] = [inField(sums[f][0], at), inField(sums[f][1], at)];
        up[f] = less ? light - dark : light;
        down[f] = less ? dark - light : dark;
      }
      while (alternates(up, down, found + 1)) found++;
    }
  };
  const sumsAt = isChanged => Array.from({ length: frames }, (_, frame) => [1, -1].map(change => sumsOf(i => isChanged(i, frame, change), columns, rows)));
  for (const atOnce of AT_ONCE) {
    search(sumsAt((i, frame, change) => {
      for (let f = Math.max(0, frame - atOnce + 1); f <= frame; f++) if (changes[i][f] === change) return true;
      return false;
    }), true);
  }
  const flashes = turns.map(counts => counts.some(count => count > MOST_TURNS));
  if (flashes.some(Boolean)) search(sumsAt((i, frame, change) => flashes[i] && changes[i][frame] === change), false);
  return found;
}

/**
 * `film`: pictures of the whole screen, 3 bytes per cell of SCREEN_CELL pixels. Two judgments of the worst field anywhere on
 * the screen, each as a part of the area that is still safe, where over 1 is too much:
 * - `together`: what flashes at the same time, as the limits mean it
 * - `places`: all places that flash too often, also if each does it at a time of its own. Stricter than the limits
 */
export function screenFlickerOf(film, { width, height }) {
  const [columns, rows] = [width, height].map(size => Math.floor(size / SCREEN_CELL));
  const { safe, ...size } = fieldOf(height);
  const field = { columns: Math.round(size.width / SCREEN_CELL), rows: Math.round(size.height / SCREEN_CELL) };
  const share = cells => Number((cells * SCREEN_CELL ** 2 / safe).toFixed(2));
  const { general, red } = changesOf(valuesOf(film, columns * rows));
  const places = turns => most(film.map((_, frame) => mostIn(i => turns[i][frame] > MOST_TURNS, field.columns, field.rows, columns, rows)));
  const judge = (changes) => {
    const turns = changes.map(countOf);
    return { together: share(areaTogether(changes, turns, field, columns, rows)), places: share(places(turns)) };
  };
  const [forGeneral, forRed] = [judge(general), judge(red)];
  return {
    together: { general: forGeneral.together, red: forRed.together },
    places: { general: forGeneral.places, red: forRed.places },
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

/**
 * The same for the page as the player sees it, with everything that lies over the canvas. `playFrame(i)` must play and draw
 * one frame. Each picture is a screenshot, which takes longer
 */
export async function filmOfPage(page, { width, height }, frames, playFrame) {
  const film = [];
  for (let i = 0; i < frames; i++) {
    await playFrame(i);
    const png = (await page.screenshot()).toString('base64');
    const picture = await page.evaluate(async ([data, columns, rows]) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
      const small = new OffscreenCanvas(columns, rows).getContext('2d');
      small.drawImage(image, 0, 0, columns, rows);
      const { data: p } = small.getImageData(0, 0, columns, rows);
      let text = '';
      for (let at = 0; at < p.length; at += 4) text += String.fromCharCode(p[at], p[at + 1], p[at + 2]);
      return btoa(text);
    }, [png, Math.floor(width / SCREEN_CELL), Math.floor(height / SCREEN_CELL)]);
    film.push(Buffer.from(picture, 'base64'));
  }
  return film;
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
