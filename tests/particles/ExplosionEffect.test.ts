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
  it.each([['ship', 'explosion', 1], ['shields', 'shieldExplosion', 1], ['station', 'stationExplosion', 8]] as const)(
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
    explosions.shields(Vector3.Zero());
    expect(systems()[0].particleTexture).toBe(texture);
    expect((texture as { url?: string | null }).url).toBeFalsy();
    expect(scene.textures).toHaveLength(textures + 1);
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
