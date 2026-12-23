import { afterEach, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { TorpedoPool } from '@/combat/TorpedoPool';
import { ShipType, ViewMode } from '@/core/types';
import type { HumonShip } from '@/entities/HumonShip';
import { CameraRig } from '@/scene/CameraRig';
import { sightings } from '@/scene/Sight';
import { createCombat, createTestScene, placeAsSeen } from '../helpers/scene';

type Place = [number, number, number];
const scenes: { dispose(): void }[] = [];
afterEach(() => { for (const scene of scenes.splice(0)) scene.dispose(); });

/** Enemies that stand still where the player sees them, unless a test lets them go */
function setUp(...places: Place[]) {
  const scene = createTestScene();
  scenes.push(scene);
  const { combat, sector, ship, log } = createCombat(scene);
  const rig = new CameraRig(scene, new TransformNode('ship', scene));
  const { torpedoPool } = combat as unknown as { torpedoPool: TorpedoPool };
  ship.godMode = true;
  combat.spawnEnemies(places.map(() => ShipType.Scout));
  const enemies = [...combat.activeEnemies];
  const put = (enemy: HumonShip, place: Place) => {
    enemy.maneuver = () => false;
    placeAsSeen(sector, enemy, new Vector3(...place));
  };
  places.forEach((place, i) => put(enemies[i], place));
  const step = () => combat.update(ship, 1, 1 / 60);
  return {
    combat, sector, ship, log, rig, enemies, put, step,
    fire() {
      const mode = rig.currentMode;
      if (!combat.fireZylonTorpedo(ship, 1, mode, sightings(combat.activeEnemies, sector, rig.viewCamera))) throw new Error('Not fired');
      return torpedoPool.activeTorpedoes[torpedoPool.activeTorpedoes.length - 1];
    },
    /** Steps until so many enemies are left */
    until(left: number, most = 400, each = () => {}) {
      for (let steps = 1; steps <= most; steps++) {
        each();
        step();
        if (combat.enemyCount <= left) return steps;
      }
      return null;
    },
    lockedOn: () => enemies.map((enemy) => combat.isLockedOn(enemy)),
    inFlight: () => torpedoPool.activeTorpedoes.length,
  };
}

describe('A torpedo that follows an enemy', () => {
  it.each<[string, Place]>([
    ['at the left edge', [-35, 0, -50]], ['above', [0, 18, -50]], ['near, at the side', [6, 0, -9]], ['far away', [40, -30, -140]],
  ])('hits one %s, turning smoothly and without a jump', (_, place) => {
    const game = setUp(place);
    const torpedo = game.fire();
    let [before, direction] = [torpedo.position.clone(), torpedo.velocity.clone().normalize()];
    const steps = game.until(0, 400, () => {
      const move = torpedo.position.subtract(before).length();
      expect(move).toBeLessThan(1.6);
      const now = torpedo.velocity.clone().normalize();
      expect(Math.acos(Math.min(1, Vector3.Dot(now, direction)))).toBeLessThan(0.3);
      [before, direction] = [torpedo.position.clone(), now];
    });
    expect(steps).not.toBeNull();
    expect(game.inFlight()).toBe(0);
  });

  it('flies past without the lock', () => {
    const { ship, combat, until } = setUp([-35, 0, -50]);
    combat.fireZylonTorpedo(ship, 1, ViewMode.ForeView);
    expect(until(0)).toBeNull();
  });

  it('works in the aft view too', () => {
    const game = setUp([20, 5, 50]);
    game.rig.setMode(ViewMode.AftView);
    const torpedo = game.fire();
    expect(torpedo.velocity.z).toBeGreaterThan(0);
    expect(game.until(0)).not.toBeNull();
  });

  it('follows through fast turns of the ship', () => {
    const game = setUp([0, 0, -60]);
    game.fire();
    let steps = 0;
    const hit = game.until(0, 400, () => {
      steps += 1;
      if (steps < 60) game.sector.applyJoystickInput(0.01, 0.04);
    });
    expect(hit).not.toBeNull();
  });

  it('flies around the ship, not close past the window, to an enemy on the other side', () => {
    for (const side of [0, 1, 3]) {
      const game = setUp([0, 0, -60]);
      const torpedo = game.fire();
      let nearest = Infinity;
      for (let i = 0; i < 15; i++) game.step();
      // Always just behind the ship as the torpedo sees it, until that is near
      const hit = game.until(0, 400, () => {
        const { x, y, z } = torpedo.position;
        const distance = torpedo.position.length();
        const far = -40 / distance;
        if (distance > 9 && nearest > 9) game.put(game.enemies[0], [x * far + side, y * far, z * far]);
        nearest = Math.min(nearest, distance);
      });
      expect(hit).not.toBeNull();
      expect(nearest).toBeGreaterThan(4.5); // It turns after the step that takes it inside 6. Without that it would be 0.5
    }
  });

  it('flies longer than others if it has to', () => {
    const game = setUp([0, 0, -100]);
    const torpedo = game.fire();
    const away = () => { if (torpedo.age < 200) game.put(game.enemies[0], [0, 0, torpedo.position.z - 40]); };
    const steps = game.until(0, 500, away);
    expect(steps).toBeGreaterThan(200);
  });

  it('locks on to the enemy nearest to the crosshairs, and only to one in the view', () => {
    const game = setUp([30, 0, -60], [-8, 3, -60], [0, 0, 30], [80, 0, -60]);
    game.fire();
    expect(game.lockedOn()).toEqual([false, true, false, false]);
  });

  it('flies straight if there is none, also if one comes into the view later', () => {
    const game = setUp([0, 0, 40]);
    const torpedo = game.fire();
    const { x, y, z } = torpedo.velocity;
    game.step();
    game.put(game.enemies[0], [20, 0, -60]);
    for (let i = 0; i < 20; i++) game.step();
    expect(torpedo.velocity.asArray()).toEqual([x, y, z]);
    expect(game.lockedOn()).toEqual([false]);
  });

  it('shares out with others fired quickly', () => {
    const game = setUp([-20, 0, -80], [0, 0, -80], [20, 0, -80]);
    for (let i = 0; i < 3; i++) game.fire();
    expect(game.lockedOn()).toEqual([true, true, true]);
    expect(game.until(0)).not.toBeNull();
    expect(game.inFlight()).toBe(0);
  });

  it('takes the next enemy in front of it when its target is gone', () => {
    const game = setUp([0, 0, -40], [15, 0, -90]);
    game.fire();
    for (let i = 0; i < 8; i++) game.step();
    game.enemies[0].dispose();
    (game.combat.activeEnemies as HumonShip[]).splice(0, 1);
    game.step();
    expect(game.lockedOn()).toEqual([false, true]);
    expect(game.until(0)).not.toBeNull();
  });

  it('and otherwise flies straight on for a while, and ends', () => {
    const game = setUp([0, 0, -40], [0, 0, 60]);
    const torpedo = game.fire();
    for (let i = 0; i < 8; i++) game.step();
    (game.combat.activeEnemies as HumonShip[]).splice(0, 1)[0].dispose();
    game.step();
    const direction = torpedo.velocity.asArray();
    for (let i = 0; i < 20; i++) game.step();
    expect(torpedo.velocity.asArray()).toEqual(direction);
    expect(game.lockedOn()).toEqual([false, false]);
    for (let i = 0; i < 140; i++) game.step();
    expect(game.inFlight()).toBe(0);
  });

  it('lets go when the mode ends', () => {
    const game = setUp([-35, 0, -60]);
    const torpedo = game.fire();
    for (let i = 0; i < 5; i++) game.step();
    game.combat.releaseTorpedoes();
    const direction = torpedo.velocity.asArray();
    for (let i = 0; i < 30; i++) game.step();
    expect(torpedo.velocity.asArray()).toEqual(direction);
  });

  it('hits enemies that weave as they like, every time', () => {
    let shots = 0;
    for (let i = 0; i < 40; i++) {
      const game = setUp([0, 0, -80]);
      const [enemy] = game.enemies;
      enemy.maneuver = Object.getPrototypeOf(enemy).maneuver; // Its own way again
      for (let wait = 0; wait < 10 * i; wait++) game.step();
      if (!sightings([enemy], game.sector, game.rig.viewCamera)[0].inView) continue; // It has flown past
      shots += 1;
      game.fire();
      expect(game.until(0, 140)).not.toBeNull();
    }
    expect(shots).toBeGreaterThan(10);
  });
});
