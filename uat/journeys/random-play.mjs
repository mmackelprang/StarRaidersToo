/** Presses keys at random and watches for anything impossible. The seed decides the keys */
export const name = 'random-play';
export const slow = 35;

const KEYS = ['w', 'a', 's', 'd', 'Space', 'Space', 'f', 'v', 'g', 't', 'h', '0', '5', '9', 'Enter', 'ArrowUp', 'ArrowRight', 'Equal', 'Minus', 'Escape', 'p'];

export async function run(game) {
  let { galaxy, ...state } = await game.start({ galaxy: null });
  let random = game.seed;
  const wrong = [];
  let presses = 0;
  while (presses < 120 && state.playing && !state.gameOver) {
    random = (random * 1103515245 + 12345) % 2147483648;
    const key = KEYS[Math.floor((random / 2147483648) * KEYS.length)];
    ({ galaxy, ...state } = await game.hold(key, 3));
    presses += 1;
    if (state.warping) await game.wait(6.1);
    if (!state.playing) break;
    const fine = state.energy <= 10000 && Number.isInteger(state.energy) && state.speed >= 0 && state.speed <= 9 &&
      state.sector >= 0 && state.sector < 128 && state.target >= 0 && state.target < 128 && state.torpedoes.length < 40 &&
      Math.abs(Math.hypot(...state.rotation) - 1) < 0.01 && galaxy.every(s => s.ships >= 0);
    if (!fine) wrong.push({ after: key, press: presses, state: { ...state, stars: undefined } });
  }
  game.expect('nothing impossible happens', wrong.length === 0, wrong[0]);
  game.expect('the game was really played', presses > 20, presses);
}
