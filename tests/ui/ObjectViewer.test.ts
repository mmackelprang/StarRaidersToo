import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { TorpType } from '@/core/types';
import { Torpedo } from '@/entities/Torpedo';
import { ModelLibrary } from '@/models/ModelLibrary';
import { ObjectViewer } from '@/ui/ObjectViewer';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';
import { modelServer } from '../helpers/models';
import { createTestScene } from '../helpers/scene';

const OBJECTS = 6;

let scene: Scene;
let viewer: ObjectViewer;
let page: FakeElement;
const press = (code: string) => window.dispatchEvent(fakeEvent('keydown', { code }));
/** Where a thing of the scene is on the screen, from -1 to 1, right and up */
const onScreen = (point: Vector3) => {
  scene.updateTransformMatrix(true);
  return Vector3.TransformCoordinates(point, scene.getTransformMatrix());
};
const drawn = () => {
  scene.render();
  const meshes = scene.getActiveMeshes();
  return meshes.data.slice(0, meshes.length);
};

beforeEach(() => {
  stubBrowser();
  scene = createTestScene();
  scene.activeCamera = new FreeCamera('player', Vector3.Zero(), scene);
  (scene.activeCamera as FreeCamera).setTarget(new Vector3(0, 0, -1));
  page = new FakeElement();
  viewer = new ObjectViewer(page.asHtml(), scene);
});
afterEach(() => {
  vi.useRealTimers();
  viewer.dispose();
  scene.getEngine().dispose();
  vi.unstubAllGlobals();
});

describe('The object viewer', () => {
  it('shows torpedoes in the colours they have in flight', () => {
    const materialsOf = (node: TransformNode) => node.getChildMeshes().map((mesh) => mesh.material!);
    const inFlight = [TorpType.Zylon, TorpType.Humon].map((type) => {
      const torpedo = new Torpedo(scene, type, Vector3.Zero(), Vector3.Zero());
      const materials = materialsOf(torpedo);
      torpedo.dispose();
      return materials;
    });
    const plain = inFlight.map((materials) => materials.find((material) => material instanceof StandardMaterial)!);
    expect(plain.map(({ emissiveColor, disableLighting }) => ({ colour: emissiveColor.asArray(), disableLighting }))).toEqual([
      { colour: [0.2, 0.8, 1], disableLighting: true },
      { colour: [1, 0.3, 0.1], disableLighting: true },
    ]);
    const shown = () => materialsOf(scene.getTransformNodeByName('objectViewerContainer')!);
    viewer.enter();
    press('KeyP');
    press('KeyP');
    expect(shown()).toEqual(inFlight[0]);
    press('KeyN');
    expect(shown()).toEqual(inFlight[1]);
    expect(inFlight[0].concat(inFlight[1]).every((material) => scene.materials.includes(material))).toBe(true);
  });

  it('shows how a torpedo burns, the same at every visit', () => {
    vi.useFakeTimers();
    const look = () => {
      scene.render();
      const glow = scene.getTransformNodeByName('objectViewerContainer')!.getChildMeshes().find(({ name }) => name === 'torpedoGlow');
      return JSON.stringify((glow as unknown as { moment: object }).moment);
    };
    const visit = () => {
      viewer.enter();
      press('KeyP');
      const looks = [look()];
      vi.advanceTimersByTime(500);
      looks.push(look());
      viewer.dispose();
      viewer = new ObjectViewer(page.asHtml(), scene); // Node does not remove the listener for keys, as browsers do
      return looks;
    };
    const [first, later] = visit();
    expect(later).not.toBe(first);
    const { length } = scene.onBeforeRenderObservable.observers;
    vi.advanceTimersByTime(1234);
    expect(visit()).toEqual([first, later]);
    expect(scene.onBeforeRenderObservable.observers).toHaveLength(length);
  });

  /** In flight the pattern of a torpedo turns 2.3 times in a second. Seen for long and as large as here, that would flicker */
  it.each([
    { kind: 'fire', keys: ['KeyP'], least: 0.1, most: 0.35 },
    { kind: 'electricity', keys: ['KeyP', 'KeyP'], least: 0.5, most: 1.3 },
  ])('changes $kind more slowly than in flight', ({ keys, least, most }) => {
    vi.useFakeTimers();
    viewer.enter();
    keys.forEach(press);
    const phase = () => {
      scene.render();
      const glow = scene.getTransformNodeByName('objectViewerContainer')!.getChildMeshes().find(({ name }) => name === 'torpedoGlow');
      return (glow as unknown as { moment: { phases: number[] } }).moment.phases[0];
    };
    // In small steps, because the phase begins again at 0 after each turn
    let turns = 0;
    for (let ms = 0, before = phase(); ms < 1000; ms += 50) {
      vi.advanceTimersByTime(50);
      const now = phase();
      turns += (now - before + 1) % 1;
      before = now;
    }
    expect(turns).toBeGreaterThan(least);
    expect(turns).toBeLessThan(most);
  });

  it('shows nothing of the game, such as torpedoes and their trails, and leaves it as it was', () => {
    const torpedo = new Torpedo(scene, TorpType.Zylon, new Vector3(0, 0, -20), Vector3.Zero());
    const [ball] = torpedo.getChildMeshes();
    const [trail] = scene.particleSystems;
    const seesTrail = () => (scene.activeCamera!.layerMask & trail.layerMask) !== 0;
    expect(drawn()).toContain(ball);
    expect(seesTrail()).toBe(true);
    viewer.enter();
    for (let i = 0; i < OBJECTS; i++) {
      expect(drawn().length).toBeGreaterThan(0);
      expect(drawn()).not.toContain(ball);
      press('KeyN');
    }
    expect(seesTrail()).toBe(false);
    viewer.exit();
    expect(drawn()).toEqual([ball]);
    expect(seesTrail()).toBe(true);
  });

  it('leaves keys with Ctrl, Alt or Cmd to the browser, such as those that zoom, print and reload', () => {
    viewer.enter();
    const camera = scene.activeCamera as ArcRotateCamera;
    const place = () => [camera.alpha, camera.beta, camera.radius, page.visibleText()];
    press('ArrowLeft');
    const before = place();
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
      for (const code of ['Minus', 'Equal', 'KeyP', 'KeyN', 'KeyR', 'ArrowLeft', 'F10', 'Escape']) {
        const event = fakeEvent('keydown', { code, [modifier]: true });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
    }
    // Ctrl came up first
    for (const code of ['Minus', 'ArrowLeft', 'KeyN', 'Escape']) window.dispatchEvent(fakeEvent('keydown', { code, repeat: true }));
    expect(place()).toEqual(before);
    expect(viewer.isActive).toBe(true);
    press('ArrowLeft');
    expect(place()).not.toEqual(before);
  });

  it('left and right move the camera where the arrow points, as up and down do', () => {
    viewer.enter();
    const camera = scene.activeCamera as ArcRotateCamera;
    for (const [code, axis, sign] of [['ArrowLeft', 'x', -1], ['ArrowRight', 'x', 1], ['ArrowUp', 'y', 1], ['ArrowDown', 'y', -1]] as const) {
      press('KeyR');
      const inFront = Vector3.Lerp(camera.target, camera.getWorldMatrix().getTranslation(), 0.1);
      expect(onScreen(inFront)[axis]).toBeCloseTo(0);
      press(code);
      camera.computeWorldMatrix();
      expect([code, Math.sign(onScreen(inFront)[axis])]).toEqual([code, -sign]);
    }
  });

  it.each(['simple', 'detailed'])('shows all of every object below the title, as large as fits, with the %s models', async (models) => {
    const [screen] = [page, page.children[0]].map((element, i) => Object.assign(element, {
      getBoundingClientRect: () => (i === 0 ? { top: 0, height: 500 } : { bottom: 200 }),
    }));
    expect(screen.children).toHaveLength(1);
    const titleEnds = 1 - 2 * (200 / 500);
    if (models === 'detailed') {
      vi.stubGlobal('fetch', modelServer().fetch);
      expect(await ModelLibrary.load(scene)).toEqual([]);
    }
    viewer.enter();
    for (let i = 0; i < OBJECTS; i++) {
      const container = scene.transformNodes.find((node) => node.name === 'objectViewerContainer')!;
      expect(ModelLibrary.isShownBy(container)).toBe(models === 'detailed' && i < 4);
      scene.activeCamera!.computeWorldMatrix();
      scene.updateTransformMatrix(true);
      const toScreen = scene.getTransformMatrix();
      let [lowest, highest] = [1, -1];
      for (const mesh of container.getChildMeshes()) {
        const [points, world] = [mesh.getVerticesData('position')!, mesh.computeWorldMatrix(true).multiply(toScreen)];
        for (let p = 0; p < points.length; p += 3) {
          const { y } = Vector3.TransformCoordinates(Vector3.FromArray(points, p), world);
          [lowest, highest] = [Math.min(lowest, y), Math.max(highest, y)];
        }
      }
      expect(highest).toBeLessThan(titleEnds);
      expect(lowest).toBeGreaterThan(-1);
      // A torpedo is so small that the camera would have to be inside its trail
      expect(highest - lowest).toBeGreaterThan(i < 4 ? 0.45 * (titleEnds + 1) : 0.1);
      press('KeyN');
    }
  });

  it('leaves nothing behind, however many objects it showed', () => {
    const count = () => [scene.meshes, scene.materials, scene.lights, scene.cameras, scene.transformNodes, scene.textures].map((all) => all.length);
    const visit = (objects: number) => {
      viewer.enter();
      for (let i = 1; i < objects; i++) press('KeyN');
      viewer.exit();
    };
    visit(OBJECTS); // Babylon.js itself has now made a material and a texture that stay for all of the scene
    const before = count();
    visit(2 * OBJECTS);
    expect(count()).toEqual(before);
  });
});
