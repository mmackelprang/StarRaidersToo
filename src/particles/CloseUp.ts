/**
 * Explosions near the camera, without flicker. Not in iOS.
 *
 * Whoever flies through an explosion sees large orange-red sparks rush past, far more than the three flashes in a second
 * that are safe (WCAG 2.3.1). So sparks grow dim and small as they come near, and vanish right at the camera. How far away
 * that begins depends on how fast they cross the view: the speed of the ship and its turns count, and how many explosions
 * there are and torpedoes of enemies in flight, because all of it adds up. From a distance the end of a ship looks as
 * before; that of a starbase, eight explosions at once, is a little dimmer. The numbers are measured, and
 * uat/journeys/explosion-flicker.mjs watches them.
 */

import type { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Particle } from '@babylonjs/core/Particles/particle';
import { prefersReducedMotion } from '@/ui/FlashLimit';
import { clamp } from '@/utils/MathUtils';

/** Sparks farther away than this look as always, and from half of it on they are as dim as can be */
const REACH = 20;
const REACH_PER_SPEED = 4;
/** A turn moves the whole view, so it takes more. 1 is the turn of the keys: so many radians in a step */
const REACH_PER_TURN = 44;
const TURN = 0.008;
const FASTEST_TURN = 1.5;
/** For each explosion after the first, as a part of the reach */
const REACH_PER_EXPLOSION = 0.3;

/** Torpedoes of enemies arrive in the middle, one flash after another. Each beyond the first counts like so many explosions */
const PER_TORPEDO = 2;

/** The light that is left nearby is shared by all explosions, but not quite equally: 1 would divide it */
const SHARING = 0.9;

/** At the camera all light is gone, because the dense middle of an explosion would fill the screen */
const GONE = 1;
const GOING = 7;

/** What is left of light and size nearby. Speed and turns divide the light further */
interface Rest { light: number; size: number; reach: number }
const NORMAL: Rest = { light: 0.5, size: 0.75, reach: 1 };
const CALM: Rest = { light: 0.25, size: 0.6, reach: 1.5 };

/** The most that each may change in one step: up at once, or the sparks are here first, and slowly down again */
const SPEED_CHANGE = { up: 0.3, down: 0.05 };
const TURN_CHANGE = { up: 0.1, down: 0.016 };
const COUNT_CHANGE = { up: 0.2, down: 0.02 };

/** Without this the sparks would jump in brightness, and that would be a flash too */
const follow = (value: number, goal: number, { up, down }: { up: number; down: number }): number =>
  value + clamp(goal - value, -down, up);

/** One for all explosions of the sector */
export class CloseUp {
  private speed: number | null = null;
  private turn = 0;
  private count = 1;
  private hadNone = true;
  private rest = NORMAL;
  private heading: Quaternion | null = null;

  /** Call it in every step of the game, also while there is no explosion */
  update(shipSpeed: number, heading: Quaternion, explosions: number, enemyTorpedoes: number): void {
    this.speed = follow(this.speed ?? shipSpeed, shipSpeed, SPEED_CHANGE);
    this.turn = follow(this.turn, Math.min(FASTEST_TURN, this.turnedTo(heading)), TURN_CHANGE);
    this.rest = typeof window !== 'undefined' && prefersReducedMotion() ? CALM : NORMAL;
    // If none was there before, nothing can jump. A starbase starts eight at once
    const count = Math.max(1, explosions) + PER_TORPEDO * Math.max(0, enemyTorpedoes - 1);
    this.count = this.hadNone ? count : follow(this.count, count, COUNT_CHANGE);
    this.hadNone = explosions === 0;
  }

  /** Since the last step */
  private turnedTo(heading: Quaternion): number {
    const { x, y, z, w } = this.heading ?? heading;
    this.heading = heading.clone();
    return 2 * Math.acos(Math.min(1, Math.abs(x * heading.x + y * heading.y + z * heading.z + w * heading.w))) / TURN;
  }

  /** Call it whenever Babylon.js has set light and size of the sparks anew. The camera is at the origin */
  dim(sparks: Particle[]): void {
    const { rest } = this;
    const speed = this.speed ?? 0;
    const far = rest.reach * (1 + REACH_PER_EXPLOSION * (this.count - 1)) * (REACH + REACH_PER_SPEED * speed + REACH_PER_TURN * this.turn);
    const darkest = rest.light / this.count ** SHARING / (1 + this.turn + speed / 10);
    for (const spark of sparks) {
      const distance = spark.position.length();
      const way = clamp(2 * distance / far - 1, 0, 1);
      const part = way * way * (3 - 2 * way);
      const light = (darkest + (1 - darkest) * part) * clamp((distance - GONE) / (GOING - GONE), 0, 1);
      spark.color.r *= light;
      spark.color.g *= light;
      spark.color.b *= light;
      spark.size *= rest.size + (1 - rest.size) * part;
    }
  }
}
