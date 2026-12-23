/** iOS: updateShipSystems(), "GridWarp core containment failure" */
export const name = 'energy-out';

export async function run(game) {
  await game.start();
  const from = await game.state();
  let to = await game.step(300);
  game.expect('flying costs 1 energy every 60 frames as Cadet', from.energy - to.energy === 5, from.energy - to.energy);
  await game.press('f');
  const shielded = await game.state();
  to = await game.step(300);
  game.expect('with shields 1 every 20 frames', shielded.energy - to.energy === 15, shielded.energy - to.energy);
  await game.setShip({ energyStore: 1 });
  const state = await game.until(s => !s.playing || s.gameOver, 60);
  game.expect('no energy ends the game', state, await game.state());
  await game.wait(12);
  const text = (await game.text()).replace(/\s+/g, ' ');
  game.expect('and the cause is told', text.includes('GridWarp core containment failure'), text);
}
