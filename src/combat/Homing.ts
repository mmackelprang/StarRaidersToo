/**
 * Torpedoes of the player that follow an enemy, in god mode only.
 *
 * Such a torpedo flies in the sector: when the ship turns it turns along, as its target does. Otherwise a fast turn would
 * carry the target away from it. It is a little faster than enemies are on average, and turns ever more sharply, so it
 * arrives in the end. It has no other target than enemies, but like any torpedo it hits what is in its way.
 */

import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@/core/Constants';
import type { HumonShip } from '@/entities/HumonShip';
import type { Torpedo } from '@/entities/Torpedo';
import type { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import type { Sighting } from '@/scene/Sight';
import { clamp } from '@/utils/MathUtils';

const SPEED = 95 / 60;
/** Radians in a step: at first, and how much more in each further step */
const TURN = 0.05;
const TURN_MORE = 0.002;
/** Sharper, up to this, if a near target needs it */
const SHARPEST = 0.25;
/** How much sharper than the circle that goes through the target */
const RESERVE = 1.25;
/** Once so far away, it never comes closer to the ship again: right at the window it would fill the screen */
const KEEP_AWAY = 6;
/** Steps that it still flies straight on after its last target is gone */
const LAST_STEPS = 60;

interface Flight {
  target: HumonShip;
  /** Place and direction in the sector */
  position: Vector3;
  direction: Vector3;
  steps: number;
  hasLeft: boolean;
}

export class Homing {
  private readonly flights = new Map<Torpedo, Flight>();

  constructor(private readonly sector: SectorObjectsNode) {}

  /**
   * Lock on to the enemy in the view that is nearest to the crosshairs. Quick shots share out: one that fewer torpedoes
   * follow comes first. Without an enemy in the view the torpedo flies straight on.
   */
  aim(torpedo: Torpedo, enemies: readonly Sighting[]): void {
    const best = this.best(enemies.filter(({ inView }) => inView), ({ enemy }) => enemy, ({ fromCrosshairs }) => fromCrosshairs);
    if (!best) return;
    this.flights.set(torpedo, {
      target: best.enemy,
      position: this.sector.toLocal(torpedo.position),
      direction: this.sector.toLocal(torpedo.velocity).normalize(),
      steps: 0,
      hasLeft: false,
    });
  }

  isTarget(enemy: HumonShip): boolean {
    return this.followers(enemy) > 0;
  }

  /** Call it in every step before the torpedoes move */
  step(enemies: readonly HumonShip[], torpedoes: readonly Torpedo[]): void {
    for (const [torpedo, flight] of this.flights) {
      if (!torpedoes.includes(torpedo) || !this.keepsTarget(flight, enemies)) this.flights.delete(torpedo);
      else this.steer(torpedo, flight);
    }
  }

  /** All fly straight on from now on */
  release(): void {
    this.flights.clear();
  }

  private followers(enemy: HumonShip): number {
    let count = 0;
    for (const { target } of this.flights.values()) if (target === enemy) count += 1;
    return count;
  }

  /** The one with the fewest followers, and of those the nearest */
  private best<T>(candidates: readonly T[], enemyOf: (one: T) => HumonShip, farness: (one: T) => number): T | undefined {
    const rank = (one: T) => [this.followers(enemyOf(one)), farness(one)];
    return [...candidates].sort((a, b) => {
      const [[fewerA, farA], [fewerB, farB]] = [rank(a), rank(b)];
      return fewerA - fewerB || farA - farB;
    })[0];
  }

  /** If its target is gone, it takes the next one in front of it. False if there is none */
  private keepsTarget(flight: Flight, enemies: readonly HumonShip[]): boolean {
    if (enemies.includes(flight.target)) return true;
    const aside = (enemy: HumonShip) => -Vector3.Dot(enemy.position.subtract(flight.position).normalize(), flight.direction);
    const next = this.best(enemies.filter((enemy) => aside(enemy) < 0), (enemy) => enemy, aside);
    if (next) flight.target = next;
    return next !== undefined;
  }

  private steer(torpedo: Torpedo, flight: Flight): void {
    const { target } = flight;
    flight.steps += 1;
    const distance = flight.position.length(); // The ship is at the origin of the sector too
    if (distance > KEEP_AWAY) flight.hasLeft = true;
    else if (flight.hasLeft) flight.position.scaleInPlace(KEEP_AWAY / distance);

    this.turn(flight, this.wayTo(target, flight), Vector3.Distance(target.position, flight.position));
    torpedo.position = this.sector.toWorld(flight.position);
    torpedo.velocity = this.sector.toWorld(flight.direction).scale(SPEED);
    torpedo.lifespan = Math.max(Constants.torpedoLifespan, torpedo.age + LAST_STEPS);
    flight.position.addInPlace(flight.direction.scale(SPEED)); // As the torpedo itself does next
  }

  /** Straight to the target, or around the ship */
  private wayTo(target: HumonShip, { position, hasLeft }: Flight): Vector3 {
    const way = target.position.subtract(position).normalize();
    const out = position.clone().normalize();
    const inwards = -Vector3.Dot(way, out);
    if (!hasLeft || position.length() > KEEP_AWAY + SPEED || inwards <= 0) return way;
    way.addInPlace(out.scale(inwards));
    // Right behind the ship: any way around it is as good
    if (way.length() < 0.01) way.copyFrom(Vector3.Cross(out, Math.abs(out.y) < 0.9 ? Vector3.UpReadOnly : Vector3.RightReadOnly));
    return way.normalize();
  }

  private turn(flight: Flight, way: Vector3, distance: number): void {
    const angle = Math.acos(clamp(Vector3.Dot(flight.direction, way), -1, 1));
    if (angle < 1e-4) return;
    const needed = (RESERVE * 2 * SPEED * Math.sin(angle)) / Math.max(1, distance);
    const most = Math.max(TURN + TURN_MORE * flight.steps, Math.min(SHARPEST, needed));
    const part = Math.min(1, most / angle);
    // Towards `way` on the great circle. If it is exactly behind, to any side
    const side = way.subtract(flight.direction.scale(Math.cos(angle)));
    if (side.length() < 1e-4) side.copyFrom(Vector3.Cross(flight.direction, Math.abs(flight.direction.y) < 0.9 ? Vector3.UpReadOnly : Vector3.RightReadOnly));
    side.normalize();
    flight.direction = flight.direction.scale(Math.cos(part * angle)).add(side.scale(Math.sin(part * angle))).normalize();
  }
}
