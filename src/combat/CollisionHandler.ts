/**
 * Per-frame intersection testing for torpedoes hitting ships/stations.
 * Ported from ZylonGameViewController.physicsWorld(_:didBegin:).
 *
 * Since Babylon.js physics setup is heavy for this use case, we use
 * simple sphere-based intersection testing each frame.
 */

import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Torpedo } from '@/entities/Torpedo';
import { HumonShip } from '@/entities/HumonShip';
import { ZylonStation } from '@/entities/ZylonStation';
import { TorpType } from '@/core/types';
import { TorpedoPool } from '@/combat/TorpedoPool';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';

export interface CollisionEvent {
  type: 'playerHit' | 'enemyHit' | 'stationHit';
  torpedo: Torpedo;
  target?: HumonShip | ZylonStation;
}

/** Hit detection radius — matches iOS physics shape sizes */
const PLAYER_HIT_RADIUS = 5;
const ENEMY_HIT_RADIUS = 5;
const STATION_HIT_RADIUS = 6;

export class CollisionHandler {
  /**
   * Check for collisions between torpedoes and targets.
   * Returns collision events for the CombatManager to process.
   * A torpedo hits one target at most. An enemy or the station is hit by one torpedo at most, and others fly on. The
   * player can be hit by several.
   * Torpedoes have world positions, enemies and the station have positions in the sector.
   */
  checkCollisions(
    torpedoPool: TorpedoPool,
    enemies: HumonShip[],
    station: ZylonStation | null,
    sector: SectorObjectsNode,
  ): CollisionEvent[] {
    const events: CollisionEvent[] = [];
    const enemyPositions = enemies.map((enemy) => sector.toWorld(enemy.position));
    const stationPosition = station && sector.toWorld(station.position);
    const alreadyHit = new Set<HumonShip | ZylonStation>();

    for (const torp of torpedoPool.activeTorpedoes) {
      if (torp.torpType === TorpType.Humon) {
        // Humon torpedo → check against player (at origin)
        const distToPlayer = torp.position.length();
        if (distToPlayer < PLAYER_HIT_RADIUS) {
          events.push({ type: 'playerHit', torpedo: torp });
        }
      } else {
        // Zylon torpedo → check against enemies and station
        const enemy = enemies.find((candidate, i) =>
          !alreadyHit.has(candidate) && Vector3.Distance(torp.position, enemyPositions[i]) < ENEMY_HIT_RADIUS);
        if (enemy) {
          alreadyHit.add(enemy);
          events.push({ type: 'enemyHit', torpedo: torp, target: enemy });
        } else if (
          station && stationPosition && !alreadyHit.has(station) &&
          Vector3.Distance(torp.position, stationPosition) < STATION_HIT_RADIUS
        ) {
          alreadyHit.add(station);
          events.push({ type: 'stationHit', torpedo: torp, target: station });
        }
      }
    }

    return events;
  }
}
