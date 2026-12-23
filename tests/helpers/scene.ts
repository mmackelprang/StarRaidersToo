/**
 * Runs the real game classes without a browser.
 */

import { afterEach } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Logger } from '@babylonjs/core/Misc/logger';
import { Scene } from '@babylonjs/core/scene';
import { CombatManager } from '@/combat/CombatManager';
import { ZylonShip } from '@/entities/ZylonShip';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';

// Without this, Babylon.js prints its version for every scene
Logger.LogLevels = Logger.WarningLogLevel | Logger.ErrorLogLevel;

const engines: NullEngine[] = [];
afterEach(() => { for (const engine of engines.splice(0)) engine.dispose(); });

/** A scene that draws nothing, right-handed like the one of the game. It is gone after the test */
export function createTestScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  return scene;
}

/**
 * Wait until scene.render() really draws the particles that are there, and so would move them. Before that Babylon.js
 * skips them. The shader comes a moment later, and NullEngine, unlike others, never calls a texture made in code ready.
 */
export async function particlesAreDrawn(scene: Scene): Promise<void> {
  await Promise.all([import('@babylonjs/core/Shaders/particles.vertex'), import('@babylonjs/core/Shaders/particles.fragment')]);
  for (const system of scene.particleSystems) system.particleTexture!.getInternalTexture()!.isReady = true;
  const ready = () => scene.particleSystems.length > 0 && scene.particleSystems.every((system) => system.isReady());
  for (let i = 0; i < 100 && !ready(); i++) await Promise.resolve();
  if (!ready()) throw new Error('The particles are not drawn');
}

/**
 * The combat of the game, without what Game does about its events. `log` receives, in order: 'playerDestroyed', 'enemyDestroyed',
 * 'stationDestroyed', 'shieldHit', 'shieldsFailed' and 'sectorCleared'.
 * 'sectorCleared' needs combat.setEnemyCount() after spawnEnemies(), as EntitySpawner does it.
 */
export function createCombat(scene: Scene): {
  combat: CombatManager;
  sector: SectorObjectsNode;
  ship: ZylonShip;
  log: string[];
} {
  const log: string[] = [];
  const sector = new SectorObjectsNode(scene);
  const ship = new ZylonShip(scene);
  const combat = new CombatManager(scene, sector, {
    onPlayerDestroyed: () => log.push('playerDestroyed'),
    onEnemyDestroyed: () => log.push('enemyDestroyed'),
    onStationDestroyed: () => log.push('stationDestroyed'),
    onPlayerShieldHit: () => log.push('shieldHit'),
    onShieldsFailed: () => log.push('shieldsFailed'),
    onSectorCleared: () => log.push('sectorCleared'),
  });
  return { combat, sector, ship, log };
}

/**
 * Put an object where the player sees it at `position`, however the sector is turned.
 * x is right, y is up and negative z is ahead. Only for objects whose parent is the sector node:
 * enemies, the station and stars, but not torpedoes.
 */
export function placeAsSeen(sector: SectorObjectsNode, object: TransformNode, position: Vector3): void {
  object.position = sector.toLocal(position);
}
