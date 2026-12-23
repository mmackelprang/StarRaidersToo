import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { ShipType } from '@/core/types';
import { MODEL_KINDS } from '@/models/ModelLibrary';
import { soundServer } from './helpers/audio';
import { fakeEvent } from './helpers/dom';
import { startGame, stubPage, type RunningGame } from './helpers/game';
import { modelServer } from './helpers/models';

vi.mock('@babylonjs/core/Engines/engine', async () => (await import('./helpers/engine')).fakeEngineModule());

const { Scout, Fighter, Destroyer } = ShipType;
interface Parts {
  ctx: { scene: Scene };
  combatManager: { enemies: TransformNode[]; station: TransformNode | null };
}
let running: RunningGame;
const parts = () => running.game as unknown as Parts;

/** A game whose model files come from this server. Without one they never come */
async function start(sectors: Parameters<typeof startGame>[0], server?: ReturnType<typeof modelServer>): Promise<void> {
  if (server) vi.stubGlobal('fetch', server.fetch);
  running = await startGame(sectors);
}
/** Reading files takes real time, which the clock of the test does not know */
async function until(isDone: () => boolean): Promise<void> {
  const end = vi.getRealSystemTime() + 4000;
  while (!isDone() && vi.getRealSystemTime() < end) await vi.advanceTimersByTimeAsync(1);
  expect(isDone()).toBe(true);
}
const allLoaded = () => until(() => running.state().modelsLoaded.length === MODEL_KINDS.length);

async function warpTo(sector: number): Promise<void> {
  running.press('KeyG');
  running.page.all().find((e) => e.children.length === 128)!.children[sector].dispatchEvent(fakeEvent('click'));
  running.press('Enter');
  await running.play(7.2);
  expect(running.state()).toMatchObject({ warping: false, sector });
}

beforeEach(() => { stubPage(); });
afterEach(() => {
  running.game.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('The models of the iOS game', () => {
  const all = () => modelServer({ others: soundServer() });

  it('show all ships and the station, each at its place and in full size after the fly-in', async () => {
    await start({ 66: [Scout, Fighter, Destroyer], 67: 'starbase' }, all());
    await allLoaded();
    await warpTo(66);
    expect(running.state().enemies.map((e) => [e.type, e.detailed]).sort()).toEqual([[Scout, true], [Fighter, true], [Destroyer, true]]);
    const [enemy] = parts().combatManager.enemies;
    expect(enemy.scaling.x).toBeLessThan(1); // It flies in
    running.uat.holdEnemy(0, [0, 0, -40]);
    const width = () => {
      const { min, max } = enemy.getHierarchyBoundingVectors();
      expect(max.add(min).scale(0.5).subtract(enemy.getAbsolutePosition()).length()).toBeLessThan(0.3);
      return max.x - min.x;
    };
    expect(width()).toBeGreaterThan(5);
    await warpTo(67);
    expect(running.state().stationDetailed).toBe(true);
  });

  it('can come late: a ship on the screen keeps its shape, and the next one has the new', async () => {
    let send!: () => void;
    const sent = new Promise<void>((resolve) => { send = resolve; });
    const { fetch } = all();
    await start({ 66: [Scout], 67: [Scout], 68: 'starbase' }, {
      asked: [], fetch: async (url: string) => { if (url.endsWith('.glb')) await sent; return fetch(url); },
    });
    await warpTo(66);
    const [ship] = parts().combatManager.enemies;
    const shape = ship.getChildMeshes();
    expect(running.state().enemies[0].detailed).toBe(false);
    send();
    await allLoaded();
    await running.play(1);
    const now = ship.getChildMeshes();
    expect(now.length).toBe(shape.length);
    expect(now.every((mesh, i) => mesh === shape[i])).toBe(true);
    await warpTo(67);
    expect(running.state().enemies[0].detailed).toBe(true);
  });

  it('do not hold up the game when they never come', async () => {
    await start({ 66: [Scout, Destroyer], 67: 'starbase' });
    await warpTo(66);
    expect(running.state()).toMatchObject({ modelsLoaded: [], enemies: [{ detailed: false }, { detailed: false }] });
    await warpTo(67);
    expect(running.state().stationDetailed).toBe(false);
  });

  it('are named when they fail, but not when the game was closed meanwhile', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await start({}, modelServer({ others: soundServer(), missing: ['scout', 'station'] }));
    await until(() => warn.mock.calls.length > 1);
    expect(warn.mock.calls.map(([what]) => what).sort()).toEqual(['scout', 'station'].map((kind) => `The model ${kind} could not be loaded:`));
    running.game.dispose();
    warn.mockClear();
    await start({}, all());
    running.game.dispose();
    for (let i = 0; i < 50; i++) await vi.advanceTimersByTimeAsync(1);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('are whole after 21 kills, 7 warps and 5 visits to the viewer, and nothing piles up', async () => {
    const sectors = [64, 65, 66, 67, 68, 69, 70].map((sector) => sector + 1);
    const crew = [Scout, Fighter, Destroyer];
    await start({ ...Object.fromEntries(sectors.map((s) => [s, crew])), 100: crew }, all());
    await allLoaded();
    const { scene } = parts().ctx;
    const count = () => [scene.meshes, scene.materials, scene.textures, scene.geometries, scene.transformNodes].map((list) => list.length);
    /** What the ships of this sector consist of */
    const looks = () => parts().combatManager.enemies.flatMap((ship) => ship.getChildMeshes().map((mesh) => {
      const material = mesh.material as PBRMaterial;
      expect(mesh.getTotalVertices()).toBeGreaterThan(0);
      expect(scene.materials.includes(material)).toBe(true);
      for (const texture of [material.albedoTexture!, material.bumpTexture!]) {
        expect(scene.textures.includes(texture)).toBe(true);
        expect(texture.getInternalTexture()).not.toBeNull();
      }
      return mesh.name;
    })).sort();
    const visitViewer = async () => {
      running.press('F10');
      for (let i = 0; i < 6; i++) running.press('KeyN');
      running.press('Escape');
      await running.play(0.1);
    };
    const killAll = async () => {
      while (running.state().enemies.length > 0) {
        const left = running.state().enemies.length;
        for (let i = 1; i < left; i++) running.uat.holdEnemy(i, [60 * i, 0, -40]);
        running.uat.holdEnemy(0, [0, 0, -30]);
        running.press('Digit0');
        running.press('Space');
        await running.play(1);
        expect(running.state().enemies).toHaveLength(left - 1);
      }
      await running.play(6); // Until the explosions are over
    };

    running.uat.setShip({ energyStore: 1e6 });
    let first: string[] = [];
    let sizes: number[][] = [];
    for (const [i, sector] of sectors.entries()) {
      await warpTo(sector);
      if (i === 0) first = looks();
      expect(looks()).toEqual(first);
      await killAll();
      if (i < 5) await visitViewer();
      sizes.push(count());
    }
    expect(sizes[6]).toEqual(sizes[1]); // Babylon.js makes a few things of its own at the first use
    await warpTo(100);
    expect(looks()).toEqual(first);
    expect(first).toHaveLength(7);
  });
});
