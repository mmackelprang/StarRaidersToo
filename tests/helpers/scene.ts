/**
 * Runs the real game classes without a browser.
 */

import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Logger } from '@babylonjs/core/Misc/logger';
import { Scene } from '@babylonjs/core/scene';
import { CombatManager } from '@/combat/CombatManager';
import { ZylonShip } from '@/entities/ZylonShip';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';

// Without this, Babylon.js prints its version for every scene
Logger.LogLevels = Logger.WarningLogLevel | Logger.ErrorLogLevel;

/** A scene that draws nothing */
export function createTestScene(): Scene {
  return new Scene(new NullEngine());
}

/**
 * Combat as Game sets it up. `log` receives, in order: 'playerDestroyed', 'enemyDestroyed',
 * 'stationDestroyed', 'shieldHit' and 'sectorCleared'.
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
  const combat = new CombatManager(scene, sector.node, {
    onPlayerDestroyed: () => log.push('playerDestroyed'),
    onEnemyDestroyed: () => log.push('enemyDestroyed'),
    onStationDestroyed: () => log.push('stationDestroyed'),
    onPlayerShieldHit: () => log.push('shieldHit'),
    onSectorCleared: () => log.push('sectorCleared'),
  });
  return { combat, sector, ship, log };
}

/**
 * Put an object of the sector where the player sees it at `position`, however the sector is turned.
 * x is right, y is up and negative z is ahead.
 */
export function placeAsSeen(sector: SectorObjectsNode, object: TransformNode, position: Vector3): void {
  const toLocal = Matrix.Invert(sector.node.computeWorldMatrix(true));
  object.position = Vector3.TransformCoordinates(position, toLocal);
}
