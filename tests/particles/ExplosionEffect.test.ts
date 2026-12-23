import { afterEach, describe, it, expect, vi } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { GameClock } from '@/core/GameClock';
import { Explosions } from '@/particles/ExplosionEffect';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { createTestScene, particlesAreDrawn } from '../helpers/scene';

afterEach(() => { vi.restoreAllMocks(); });

function setUp() {
  const scene = createTestScene();
  new FreeCamera('camera', Vector3.Zero(), scene);
  const sector = new SectorObjectsNode(scene);
  const explosions = new Explosions(scene, sector);
  const systems = () => scene.particleSystems as ParticleSystem[];
  return {
    scene, sector, explosions, systems,
    /** Where the player sees the middle of it */
    seen: (system = systems()[0]) => {
      sector.node.computeWorldMatrix(true);
      const emitter = system.emitter as AbstractMesh;
      emitter.computeWorldMatrix(true);
      return emitter.getAbsolutePosition().clone();
    },
    /** Of every particle */
    places: () => systems().flatMap(({ particles }) => particles.map(({ position }) => position.asArray())),
  };
}

const expectNear = (actual: Vector3, expected: Vector3) => expect(Vector3.Distance(actual, expected)).toBeLessThan(1e-4);

describe('An explosion', () => {
  it.each([['ship', 'explosion', 1], ['station', 'stationExplosion', 8]] as const)(
    'of %s is seen, and nothing is left of it after 300 frames', (kind, name, count) => {
      const { scene, explosions, systems, places } = setUp();
      explosions[kind](new Vector3(0, 0, -40));
      const meshes = scene.meshes.length;
      expect(systems().map((system) => system.name)).toEqual(Array(count).fill(name));
      for (let i = 0; i < 20; i++) explosions.update(0);
      expect(places().length).toBeGreaterThan(20 * count);
      for (let i = 20; i < 300; i++) explosions.update(0);
      expect(systems()).toEqual([]);
      expect(scene.meshes).toHaveLength(meshes - count);
    });

  it('appears where the player saw the ship, in a turned sector', () => {
    const { sector, explosions, seen } = setUp();
    sector.applyJoystickInput(0.4, Math.PI / 2);
    explosions.ship(new Vector3(3, 2, -40));
    expectNear(seen(), new Vector3(3, 2, -40));
  });

  it('comes closer by a tenth of the speed in every step, in a turned sector', () => {
    const { sector, explosions, seen } = setUp();
    sector.applyJoystickInput(0.4, Math.PI / 2);
    explosions.ship(new Vector3(3, 2, -40));
    for (let i = 0; i < 10; i++) explosions.update(5);
    expectNear(seen(), new Vector3(3, 2, -35));
  });

  it('turns with the sector after it started, sparks too', async () => {
    const { scene, sector, explosions, seen, places } = setUp();
    explosions.ship(new Vector3(0, 0, -40));
    await particlesAreDrawn(scene);
    for (let i = 0; i < 20; i++) explosions.update(0);
    const before = places().map((place) => Vector3.FromArray(place));
    sector.applyJoystickInput(0, Math.PI / 2);
    scene.render();
    expectNear(seen(), sector.toWorld(new Vector3(0, 0, -40)));
    places().forEach((place, i) => expectNear(Vector3.FromArray(place), sector.toWorld(before[i])));
  });

  it('of a starbase spreads as on iOS: 10 to every side, but 15 to the right', () => {
    const { explosions, systems, seen } = setUp();
    const at = new Vector3(0, 0, -50);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    explosions.station(at);
    vi.mocked(Math.random).mockReturnValue(1);
    explosions.station(at);
    expectNear(seen(systems()[0]), at.add(new Vector3(-10, -10, -10)));
    expectNear(seen(systems()[8]), at.add(new Vector3(15, 10, 10)));
  });

  it('disappears at once with clear()', () => {
    const { explosions, systems } = setUp();
    explosions.station(new Vector3(0, 0, -50));
    explosions.ship(new Vector3(0, 0, -50));
    explosions.update(0);
    explosions.clear();
    expect(systems()).toEqual([]);
  });

  it('shares one texture with all others, which outlives them and is not loaded', () => {
    const { scene, explosions, systems } = setUp();
    const textures = scene.textures.length;
    explosions.ship(Vector3.Zero());
    const texture = systems()[0].particleTexture!;
    explosions.station(Vector3.Zero());
    expect(new Set(systems().map(({ particleTexture }) => particleTexture))).toEqual(new Set([texture]));
    explosions.clear();
    explosions.ship(Vector3.Zero());
    expect(systems()[0].particleTexture).toBe(texture);
    expect((texture as { url?: string | null }).url).toBeFalsy();
    expect(scene.textures).toHaveLength(textures + 1);
  });
});

describe('A torpedo on the shields', () => {
  it('bursts in its direction, and stays there on the ship while that turns and flies', () => {
    const { sector, explosions, systems, seen } = setUp();
    sector.applyJoystickInput(0.4, 1);
    explosions.shield(new Vector3(0, 3, -4));
    expect(systems().map(({ name }) => name)).toEqual(['shieldExplosion']);
    expectNear(seen(), new Vector3(0, 7.2, -9.6));
    sector.applyJoystickInput(0.4, 1);
    for (let i = 0; i < 20; i++) explosions.update(9);
    expectNear(seen(), new Vector3(0, 7.2, -9.6));
  });

  it('is seen, blue, and over within a second and a half', () => {
    const { explosions, systems } = setUp();
    explosions.shield(new Vector3(0, 0, -5));
    for (let i = 0; i < 20; i++) explosions.update(0);
    const { particles } = systems()[0];
    expect(particles.length).toBeGreaterThan(20);
    for (const { color } of particles) expect(color.b).toBeGreaterThanOrEqual(2 * color.r);
    expect(Math.max(...particles.map(({ color }) => color.b))).toBeGreaterThan(0.15);
    for (let i = 20; i < 90; i++) explosions.update(0);
    expect(systems()).toEqual([]);
  });
});

describe('The time of an explosion', () => {
  /** Draws at some frame rate, and tells after how many seconds of the game nothing is left */
  async function lasts(framesPerSecond: number, pauseFrames = 0) {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { scene, explosions, systems, places } = setUp();
    const clock = new GameClock();
    explosions.ship(new Vector3(0, 0, -40));
    await particlesAreDrawn(scene);
    let half: number[][] = [];
    const frame = () => {
      clock.advance(1 / framesPerSecond, () => {
        explosions.update(2);
        if (clock.steps === 60) half = places();
      });
      scene.render();
    };
    while (clock.steps < 60) frame();
    if (pauseFrames > 0) {
      const before = places();
      clock.paused = true;
      for (let i = 0; i < pauseFrames; i++) frame();
      expect(places()).toEqual(before);
      clock.paused = false;
    }
    while (systems().length > 0 && clock.steps < 1000) frame();
    return { steps: clock.steps, half };
  }

  it('is that of the game at 30, 60 and 120 Hz', async () => {
    const at60 = await lasts(60);
    expect(at60.half.length).toBeGreaterThan(0);
    const at30 = await lasts(30);
    expect(at30.half).toEqual(at60.half);
    expect(Math.abs(at30.steps - at60.steps)).toBeLessThanOrEqual(1); // Two steps per frame
    expect(await lasts(120)).toEqual(at60);
  });

  it('stands still during a pause, although the picture is drawn', async () => {
    expect(await lasts(60, 400)).toEqual(await lasts(60));
  });
});

describe('An explosion near the camera', () => {
  /** Always the same sparks, so that only what differs around them can make a difference */
  function sameSparks() {
    let state = 7;
    vi.spyOn(Math, 'random').mockImplementation(() => (state = (state * 16807) % 2147483647) / 2147483647);
  }
  interface Flight { distance: number; speed?: number; turn?: number; steps?: number; kind?: 'ship' | 'station'; others?: number; torpedoes?: number }
  /** What remains of the light and the size of its sparks, compared with one that is far away */
  function flight({ distance, speed = 0, turn = 0, steps = 60, kind = 'ship', others = 0, torpedoes = 0 }: Flight) {
    const fly = (from: number, isFar: boolean) => {
      sameSparks();
      const { sector, explosions, systems } = setUp();
      explosions[kind](new Vector3(0, 0, -from));
      for (let i = 0; i < others; i++) explosions.ship(new Vector3(0, 0, -from));
      for (let i = 0; i < steps; i++) {
        if (!isFar) sector.applyJoystickInput(0, turn);
        explosions.update(isFar ? 0 : speed, torpedoes);
      }
      return systems()[0].particles.map(({ color, size, position }) => ({ light: color.r, size, away: position.length() }));
    };
    const far = fly(5000, true);
    return fly(distance, false).map(({ light, size, away }, i) => ({ light: light / far[i].light, size: size / far[i].size, away }));
  }
  const brightest = (sparks: { light: number }[]) => Math.max(...sparks.map(({ light }) => light));
  const mean = (sparks: { light: number }[]) => sparks.reduce((sum, { light }) => sum + light, 0) / sparks.length;
  const darkest = (sparks: { light: number }[]) => Math.min(...sparks.map(({ light }) => light));

  afterEach(() => { vi.unstubAllGlobals(); });

  it.each([[0, 25], [2, 45], [5, 80], [9, 110]])('looks as always from a distance: speed %i, %i away', (speed, distance) => {
    const sparks = flight({ distance, speed, steps: 30 });
    expect(sparks.length).toBeGreaterThan(50);
    for (const { light, size } of sparks) {
      expect(light).toBeCloseTo(1, 5);
      expect(size).toBeCloseTo(1, 5);
    }
  });

  it.each([[0, 9], [2, 16], [5, 27], [9, 41]])('is dim and small, but there, when it is near: speed %i', (speed, distance) => {
    const sparks = flight({ distance, speed, steps: 35 }).filter(({ away }) => away > 8 && away < 10);
    expect(sparks.length).toBeGreaterThan(20);
    expect(brightest(sparks)).toBeLessThan(0.55);
    expect(Math.max(...sparks.map(({ size }) => size))).toBeLessThan(0.85);
    expect(darkest(sparks)).toBeGreaterThan(0.25);
  });

  it('is gone right at the camera, where its dense middle would fill the screen', () => {
    const sparks = flight({ distance: 1, steps: 20 }).filter(({ away }) => away < 1);
    expect(sparks.length).toBeGreaterThan(10);
    expect(brightest(sparks)).toBe(0);
  });

  it('gets dim sooner when the ship is fast', () => {
    const steps = 40;
    const slow = mean(flight({ distance: 30, steps }));
    expect(mean(flight({ distance: 30 + steps * 0.9, speed: 9, steps }))).toBeLessThan(0.7 * slow); // As far away now
  });

  it('gets dim sooner while the ship turns, when there are more of them, and when many torpedoes come', () => {
    const [distance, steps] = [30, 60];
    const one = mean(flight({ distance, steps }));
    expect(mean(flight({ distance, steps, turn: 0.008 }))).toBeLessThan(0.6 * one);
    expect(mean(flight({ distance, steps, others: 3 }))).toBeLessThan(0.9 * one);
    expect(mean(flight({ distance, steps, torpedoes: 1 }))).toBe(one);
    expect(mean(flight({ distance, steps, torpedoes: 5 }))).toBeLessThan(0.9 * one);
  });

  it('shares the light that is left nearby between all of them', () => {
    expect(mean(flight({ distance: 9, others: 3 }))).toBeLessThan(0.5 * mean(flight({ distance: 9 })));
  });

  it('never jumps in brightness, whatever the ship does', () => {
    sameSparks();
    const { sector, explosions, systems } = setUp();
    explosions.ship(new Vector3(0, 0, -45));
    let before = new Map<object, number>();
    for (let i = 0; i < 200; i++) {
      const isWild = i % 40 > 20;
      if (isWild) sector.applyJoystickInput(0, 0.008);
      if (i === 50) explosions.ship(new Vector3(5, 0, -45));
      explosions.update(isWild ? 9 : 0);
      if (i < 30) continue; // They still start
      const now = new Map(systems()[0].particles.map((spark) => [spark, spark.color.r] as const));
      for (const [spark, light] of now) {
        const was = before.get(spark);
        if (was !== undefined) expect(Math.abs(light - was)).toBeLessThan(0.12);
      }
      before = now;
    }
  });

  it('stays dim when it is drawn', async () => {
    const { scene, explosions, systems } = setUp();
    explosions.ship(new Vector3(0, 0, -5));
    await particlesAreDrawn(scene);
    for (let i = 0; i < 60; i++) explosions.update(0);
    const look = () => systems()[0].particles.map(({ color, size }) => [color.r, size]);
    const before = look();
    scene.render();
    expect(look()).toEqual(before);
  });

  it('is calmer still for players who want less motion', () => {
    const look = () => [flight({ distance: 20 }), flight({ distance: 9 })].map(mean);
    const [normal, normalNear] = look();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const [calm, calmNear] = look();
    expect(calm).toBeLessThan(0.9 * normal);
    expect(calmNear).toBeLessThan(0.7 * normalNear);
  });
});
