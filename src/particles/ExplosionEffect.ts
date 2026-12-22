/**
 * Explosions of ships and starbases, and hits on the shields.
 * Ported from ShipExplosion.swift, stationBoom(), boom() and zylonSurvivableBoom(). How many particles, how long and
 * how fast is from Explosion.scnp, StationExplosion.scnp and ShieldTorpExplosion.scnp. Their sizes and order of
 * colours are not: drawn like that here, the end of a ship is a few dark red dots that nobody notices.
 *
 * They are part of the sector: they turn with it, and come closer with the speed of the ship.
 */

import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { GameParticles } from '@/particles/GameParticles';
import type { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { randRange } from '@/utils/MathUtils';

interface Look {
  name: string;
  /** Seconds in which particles start, and how many per second */
  emission: number;
  rate: number;
  /** Of a new particle. It shrinks during its life */
  size: number;
  /** Seconds, from the shortest to the longest */
  life: [number, number];
  /** Of the fastest particles, per second. Others are as slow as they like */
  speed: number;
  /** During the life of a particle: [part of its life, red, green, blue] */
  colours: [number, number, number, number][];
}

/** From orange to red, and gone. Where many overlap, at the start and in the middle, they add up to yellow and white */
const FIRE: Look['colours'] = [[0, 0.5, 0.3, 0.12], [0.1, 1, 0.55, 0.12], [0.35, 1, 0.35, 0.03], [0.65, 0.5, 0.08, 0.01], [1, 0, 0, 0]];
const LIGHTNING: Look['colours'] = [[0, 0.9, 1, 1], [0.2, 0.3, 0.7, 1], [0.6, 0.05, 0.25, 1], [1, 0, 0, 0.2]];

const SHIP: Look = { name: 'explosion', emission: 0.3, rate: 400, size: 1.6, life: [3.4, 4.1], speed: 6.8, colours: FIRE };
/** iOS starts 400 per second here too, 2400 in all. Half of them look the same */
const STATION: Look = { ...SHIP, name: 'stationExplosion', emission: 0.75, rate: 200, size: 2.6 };
/** Only five units from the eyes, so everything is small */
const SHIELDS: Look = {
  name: 'shieldExplosion', emission: 0.3, rate: 400, size: 0.35, life: [0.8, 1.9], speed: 13.6, colours: LIGHTNING,
};

/** Particles shrink during their life: [part of it, part of the size] */
const SHRINKING = [[0, 1], [0.1, 0.84], [0.2, 0.68], [0.34, 0.5], [0.5, 0.32], [0.67, 0.16], [0.84, 0.04], [1, 0]];

/** Steps after which iOS removes an explosion, even if something of it still glows */
const LONGEST = 300;
const STATION_EXPLOSIONS = 8;

class Explosion {
  private age = 0;
  private readonly middle: Mesh;
  private readonly particles: GameParticles;

  constructor(scene: Scene, sector: SectorObjectsNode, at: Vector3, look: Look) {
    this.middle = new Mesh(look.name, scene); // Without a shape
    this.middle.parent = sector.node;
    this.middle.position = sector.toLocal(at);

    const particles = new GameParticles(look.name, Math.ceil(look.rate * look.emission), scene, this.middle);
    particles.isLocal = true; // Or only new particles would turn with the sector
    particles.createSphereEmitter(0.1);
    particles.emitRate = look.rate;
    particles.targetStopDuration = look.emission;
    [particles.minLifeTime, particles.maxLifeTime] = look.life;
    particles.minEmitPower = 0;
    particles.maxEmitPower = look.speed;
    for (const [life, red, green, blue] of look.colours) particles.addColorGradient(life, new Color4(red, green, blue, 1));
    for (const [life, part] of SHRINKING) particles.addSizeGradient(life, part * look.size);
    particles.start();
    this.particles = particles;
  }

  /** Returns false when it is over */
  step(movement: Vector3): boolean {
    this.age += 1;
    this.middle.position.addInPlace(movement);
    this.particles.step();
    return this.age < LONGEST && this.particles.isStarted(); // It ends by itself after the last particle
  }

  dispose(): void {
    this.particles.dispose();
    this.middle.dispose();
  }
}

/** All explosions of the sector. Positions are where the player sees them */
export class Explosions {
  private running: Explosion[] = [];

  constructor(private readonly scene: Scene, private readonly sector: SectorObjectsNode) {}

  ship(at: Vector3): void {
    this.start(at, SHIP);
  }

  /** A torpedo exploded on the shields */
  shields(at: Vector3): void {
    this.start(at, SHIELDS);
  }

  station(at: Vector3): void {
    for (let i = 0; i < STATION_EXPLOSIONS; i++) {
      this.start(at.add(new Vector3(randRange(-10, 15), randRange(-10, 10), randRange(-10, 10))), STATION);
    }
  }

  /** Call it in every step of the game, after the ship has turned */
  update(shipSpeed: number): void {
    const movement = this.sector.toLocal(new Vector3(0, 0, shipSpeed / 10));
    this.running = this.running.filter((explosion) => {
      const goesOn = explosion.step(movement);
      if (!goesOn) explosion.dispose();
      return goesOn;
    });
  }

  /** The ship leaves the sector, or the game ends */
  clear(): void {
    for (const explosion of this.running) explosion.dispose();
    this.running = [];
  }

  private start(at: Vector3, look: Look): void {
    this.running.push(new Explosion(this.scene, this.sector, at, look));
  }
}
