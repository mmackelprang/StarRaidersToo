import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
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
  viewer = new ObjectViewer(new FakeElement().asHtml(), scene);
});
afterEach(() => {
  viewer.dispose();
  scene.getEngine().dispose();
  vi.unstubAllGlobals();
});

describe('The object viewer', () => {
  it('shows torpedoes in the colours they have in flight', () => {
    const colourOf = (mesh: { material: unknown }) => {
      const { emissiveColor, disableLighting } = mesh.material as StandardMaterial;
      return { colour: emissiveColor.asArray(), disableLighting };
    };
    const inFlight = [TorpType.Zylon, TorpType.Humon].map((type) => {
      const torpedo = new Torpedo(scene, type, Vector3.Zero(), Vector3.Zero());
      const colour = colourOf(torpedo.getChildMeshes()[0]);
      torpedo.dispose();
      return colour;
    });
    expect(inFlight).toEqual([
      { colour: [0.2, 0.8, 1], disableLighting: true },
      { colour: [1, 0.3, 0.1], disableLighting: true },
    ]);
    viewer.enter();
    press('KeyP');
    press('KeyP');
    expect(colourOf(scene.meshes.at(-1)!)).toEqual(inFlight[0]);
    press('KeyN');
    expect(colourOf(scene.meshes.at(-1)!)).toEqual(inFlight[1]);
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

  it('left and right move the camera where the arrow points, as up and down do', () => {
    viewer.enter();
    const camera = scene.activeCamera as ArcRotateCamera;
    for (const [code, axis, sign] of [['ArrowLeft', 'x', -1], ['ArrowRight', 'x', 1], ['ArrowUp', 'y', 1], ['ArrowDown', 'y', -1]] as const) {
      press('KeyR');
      const inFront = Vector3.Lerp(Vector3.Zero(), camera.getWorldMatrix().getTranslation(), 0.1);
      expect(onScreen(inFront)[axis]).toBeCloseTo(0);
      press(code);
      camera.computeWorldMatrix();
      expect([code, Math.sign(onScreen(inFront)[axis])]).toEqual([code, -sign]);
    }
  });

  it.each(['simple', 'detailed'])('shows all of every object, as large as fits, with the %s models', async (models) => {
    if (models === 'detailed') {
      vi.stubGlobal('fetch', modelServer().fetch);
      expect(await ModelLibrary.load(scene)).toEqual([]);
    }
    viewer.enter();
    for (let i = 0; i < OBJECTS; i++) {
      const container = scene.transformNodes.find((node) => node.name === 'objectViewerContainer')!;
      expect(ModelLibrary.isShownBy(container)).toBe(models === 'detailed' && i < 4);
      scene.activeCamera!.computeWorldMatrix();
      const reach = Math.max(...container.getChildMeshes().flatMap((mesh) => {
        mesh.computeWorldMatrix(true);
        return mesh.getBoundingInfo().boundingBox.vectorsWorld.map((corner) => Math.abs(onScreen(corner).y));
      }));
      expect(reach).toBeGreaterThan(0.2);
      expect(reach).toBeLessThan(0.95);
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
