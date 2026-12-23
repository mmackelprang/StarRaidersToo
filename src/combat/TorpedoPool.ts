/**
 * Manages active torpedoes in the scene.
 * Ported from ZylonGameViewController cleanSceneAndUpdateSectorNodeObjects().
 *
 * Tracks active Zylon and Humon torpedoes, updates their positions each frame,
 * and removes expired ones.
 */

import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Torpedo } from '@/entities/Torpedo';
import { TorpType } from '@/core/types';
import { Constants } from '@/core/Constants';

/** Steps in which more than three flashes can cause seizures: a second, and a little more to be safe */
const PERIOD = 70;
/** How much quieter flames get for each torpedo that hits within the period before: after three they are as small as can be */
const QUIETER = 0.34;
/** Steps in which flames shrink or grow, so that nobody sees them jump */
const CHANGE = 20;
/** From here a torpedo of an enemy hits, see CollisionHandler */
const HIT_AT = -5;

export class TorpedoPool {
  private torpedoes: Torpedo[] = [];
  private scene: Scene;
  private step = 0;
  /** The steps in which torpedoes of enemies hit, or will. Also of those that are gone, for a while */
  private hits = new Map<Torpedo, number>();

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /** Fire a Zylon (player) torpedo */
  fireZylon(position: Vector3, velocity: Vector3): Torpedo | null {
    const torp = new Torpedo(this.scene, TorpType.Zylon, position, velocity);
    this.torpedoes.push(torp);
    return torp;
  }

  /** Fire a Humon (enemy) torpedo from an enemy position */
  fireHumon(position: Vector3): Torpedo | null {
    // Humon torpedoes use homing — velocity is handled by the update loop
    const velocity = new Vector3(-2 / 60, 1.7 / 60, 0);
    const torp = new Torpedo(this.scene, TorpType.Humon, position, velocity);
    this.torpedoes.push(torp);
    // One that is fired from behind us flies away, and is at its largest now
    this.hits.set(torp, this.step + Math.max(0, HIT_AT - position.z) / Constants.torpedoSpeed);
    torp.quiet = this.quietFor(torp);
    return torp;
  }

  get zylonCount(): number {
    return this.torpedoes.filter((t) => t.torpType === TorpType.Zylon).length;
  }

  get humonCount(): number {
    return this.torpedoes.filter((t) => t.torpType === TorpType.Humon).length;
  }

  get activeTorpedoes(): readonly Torpedo[] {
    return this.torpedoes;
  }

  /**
   * Update all torpedoes. Returns lists of expired torpedoes for cleanup.
   */
  update(): Torpedo[] {
    const expired: Torpedo[] = [];
    this.step += 1;
    this.calmFlames();

    for (const torp of this.torpedoes) {
      const alive = torp.update();
      if (!alive) {
        expired.push(torp);
      }
    }

    // Remove expired torpedoes
    for (const torp of expired) {
      const idx = this.torpedoes.indexOf(torp);
      if (idx >= 0) this.torpedoes.splice(idx, 1);
      this.discard(torp);
    }

    return expired;
  }

  /**
   * Torpedoes of enemies all grow in the middle of the screen and go there, each a flash of saturated red. The first
   * looks as it should. The more hit within a second before another one, the smaller are its flames
   */
  private calmFlames(): void {
    for (const [torp, hit] of this.hits) {
      if (hit < this.step - 2 * PERIOD) this.hits.delete(torp);
    }
    for (const torp of this.torpedoes) {
      if (torp.torpType !== TorpType.Humon) continue;
      const change = this.quietFor(torp) - torp.quiet;
      torp.quiet += Math.max(-1 / CHANGE, Math.min(1 / CHANGE, change));
    }
  }

  private quietFor(torp: Torpedo): number {
    const own = this.hits.get(torp) ?? this.step;
    let before = 0;
    let isOlder = true; // Of two that hit at the same time the later shot gives way
    for (const [other, hit] of this.hits) {
      if (other === torp) isOlder = false;
      else if ((hit < own || (hit === own && isOlder)) && own - hit < PERIOD) before += 1;
    }
    return Math.min(1, before * QUIETER);
  }

  /** Remove a specific torpedo (e.g. on collision) */
  remove(torp: Torpedo): void {
    const idx = this.torpedoes.indexOf(torp);
    if (idx >= 0) {
      this.torpedoes.splice(idx, 1);
      this.discard(torp);
    }
  }

  /** What it was seen doing until now still counts */
  private discard(torp: Torpedo): void {
    const hit = this.hits.get(torp);
    if (hit !== undefined && hit > this.step) this.hits.set(torp, this.step);
    torp.dispose();
  }

  /** Clear all torpedoes (e.g. on warp or sector change) */
  clearAll(): void {
    for (const torp of this.torpedoes) {
      this.discard(torp);
    }
    this.torpedoes = [];
  }

  dispose(): void {
    this.clearAll();
  }
}
