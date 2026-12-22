/** iOS: fireTorp() and fireTorpedo() in ZylonGameViewController.swift, Torpedo.swift */
export const name = 'torpedoes';

export async function run(game) {
  await game.start();
  await game.sounds();
  const before = await game.state();
  let state = await game.press('Space');
  game.expect('Space fires one torpedo ahead', state.torpedoes.length === 1 && state.torpedoes[0].position[2] < 0, state.torpedoes);
  game.expect('it costs 5 energy as Cadet', before.energy - state.energy >= 5 && before.energy - state.energy <= 6, [before.energy, state.energy]);
  game.expect('it makes a sound', (await game.sounds()).includes('photon_sound'), 'no photon_sound');
  game.expect('it leaves a glowing trail', state.effects.some(e => /trail/i.test(e)), state.effects);
  await game.screenshot('fired');
  state = await game.press('Space');
  const [a, b] = state.torpedoes.map(t => t.position[0]);
  game.expect('torpedoes leave from both sides in turn', a * b < 0, [a, b]);
  for (let i = 0; i < 5; i++) state = await game.press('Space');
  game.expect('a Cadet can have 5 in flight', state.torpedoes.length === 5, state.torpedoes.length);
  game.expect('one more only makes the failure sound', (await game.sounds()).includes('torpedo_fail'), 'no torpedo_fail');
  await game.screenshot('in-flight');
  state = await game.step(145);
  game.expect('they burn out', state.torpedoes.length === 0, state.torpedoes.length);
  await game.press('g');
  state = await game.press('Space');
  game.expect('nothing fires while the galactic map is open', state.torpedoes.length === 0, state.torpedoes);
}
