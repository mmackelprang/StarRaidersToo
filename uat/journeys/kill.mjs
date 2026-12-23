/** iOS: humonShipHit(), boom(), GalaxyMapModel.decrementEnemyCount() */
import { SCOUT, DESTROYER, QUIET_GALAXY } from '../driver.mjs';

export const name = 'kill';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT, DESTROYER] } });
  let state = await game.warpTo(65);
  game.expect('the enemies of the sector are there', state.enemies.length === 2, state.enemies);
  game.expect('the HUD counts them', await game.shows('ENEMIES IN RANGE: 2'), await game.text());
  await game.holdEnemy(0, [0, 0, -40]);
  await game.holdEnemy(1, [60, 0, -40]);
  await game.step(2);
  await game.screenshot('before');
  await game.sounds();
  await game.press('Space');
  state = await game.until(s => s.enemies.length === 1, 60);
  game.expect('a torpedo destroys the enemy ahead', state, await game.state());
  game.expect('with the sound of an explosion', (await game.sounds()).some(s => s.startsWith('explosion')), 'no explosion');
  state = await game.step(5);
  game.expect('and an explosion to see', state.effects.some(e => /explosion/i.test(e)), state.effects);
  await game.screenshot('explosion');
  game.expect('the galaxy has one ship less', state.galaxy[65].ships === 1, state.galaxy[65]);

  // Turn a quarter circle first: aiming must work in every direction
  await game.hold('d', 100);
  await game.holdEnemy(0, [0, 0, -40]);
  await game.sounds();
  await game.press('Space');
  const killed = await game.until(s => s.enemies.length === 0, 60);
  const label = 'after turning the ship, an enemy in the crosshairs can still be hit';
  if (!game.expect(label, killed, 'the torpedo passed through')) {
    game.cannotCheck(['the last kill clears the sector', 'clearing a sector sounds the all-clear'], label);
    return;
  }
  game.expect('the last kill clears the sector', killed.galaxy[65].type === 'empty' && await game.shows('SECTOR CLEARED'), killed.galaxy[65]);
  game.expect('clearing a sector sounds the all-clear', (await game.sounds()).includes('enemyAlert'), 'no enemyAlert');
}
