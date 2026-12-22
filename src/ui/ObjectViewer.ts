/**
 * Test mode / 3D object viewer — toggled with F10.
 * Displays game models one at a time with an ArcRotateCamera
 * and keyboard-only navigation.
 */

import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import type { Light } from '@babylonjs/core/Lights/light';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createModel } from '@/models/createModel';
import { createTorpedoMaterial } from '@/models/ShipMaterials';

interface ObjectEntry {
  name: string;
  description: string;
  /** Everything it makes must be there when it returns */
  create: (scene: Scene, parent: TransformNode) => void;
}

const OBJECT_REGISTRY: ObjectEntry[] = [
  {
    name: 'Humon Scout',
    description: 'Light fighter — fast and agile',
    create: (_, parent) => createModel('scout', parent),
  },
  {
    name: 'Humon Fighter',
    description: 'Gunship between two wings of solar panels',
    create: (_, parent) => createModel('fighter', parent),
  },
  {
    name: 'Humon Destroyer',
    description: 'Heavy warship with weapon hardpoints',
    create: (_, parent) => createModel('destroyer', parent),
  },
  {
    name: 'Zylon Station',
    description: 'Orbital starbase — dock here to refuel',
    create: (_, parent) => createModel('station', parent),
  },
  {
    name: 'Zylon Torpedo',
    description: 'Player photon torpedo (cyan)',
    create: (scene, parent) => createTorpedoModel(scene, parent, false),
  },
  {
    name: 'Humon Torpedo',
    description: 'Enemy torpedo (orange-red)',
    create: (scene, parent) => createTorpedoModel(scene, parent, true),
  },
];

/** Without its trail */
function createTorpedoModel(scene: Scene, parent: TransformNode, isHumon: boolean): void {
  const mesh = MeshBuilder.CreateSphere('torpedo', { diameter: 0.5, segments: 6 }, scene);
  mesh.parent = parent;
  mesh.material = createTorpedoMaterial(scene, isHumon);
}

/** At first the camera looks at the nose of a ship, from its left and above */
const DEFAULT_ALPHA = -Math.PI / 3;
const DEFAULT_BETA = Math.PI / 4;
/** How many times its own radius the camera is away from an object, so that it fills the view but is not behind the title */
const DISTANCE = 4;
const NEAREST = 4;

/** The game and the viewer share the scene, but the cameras of one do not see the things of the other */
const VIEWER_LAYER = 0x10000000;

export class ObjectViewer {
  private scene: Scene;
  private camera: ArcRotateCamera | null = null;
  private lights: Light[] = [];
  private container: TransformNode | null = null;
  private overlay: HTMLDivElement;
  private currentIndex = 0;
  private objectRadius = 1;
  private active = false;
  private savedCamera: import('@babylonjs/core/Cameras/camera').Camera | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  onExit: (() => void) | null = null;

  constructor(
    private parentElement: HTMLElement,
    scene: Scene,
  ) {
    this.scene = scene;

    // DOM overlay
    this.overlay = document.createElement('div');
    this.overlay.className = 'object-viewer-overlay';
    Object.assign(this.overlay.style, {
      position: 'absolute',
      top: 'calc(12px + var(--safe-top))',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      padding: '10px 20px',
      background: '#000', // Texts of the game are behind it
      border: '1px solid #0a0',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: 'max(var(--text-min), 13px)',
      whiteSpace: 'pre',
      lineHeight: '1.5',
      textAlign: 'center',
      pointerEvents: 'none',
      zIndex: '55',
    });
    parentElement.appendChild(this.overlay);
  }

  get isActive(): boolean {
    return this.active;
  }

  enter(): void {
    if (this.active) return;
    this.active = true;

    // Save and swap camera
    this.savedCamera = this.scene.activeCamera;
    this.camera = new ArcRotateCamera(
      'objectViewerCam',
      DEFAULT_ALPHA,
      DEFAULT_BETA,
      1, // Until the first object is there
      Vector3.Zero(),
      this.scene,
    );
    this.camera.inputs.clear();
    this.camera.lowerRadiusLimit = 2;
    this.camera.upperRadiusLimit = 160;
    this.camera.minZ = 0.1;
    this.camera.layerMask = VIEWER_LAYER;
    this.scene.activeCamera = this.camera;

    this.lights = this.createLights(this.camera);

    this.showObject(0);
    this.overlay.style.display = 'block';

    // Keyboard listener
    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active || !this.camera) return;
      e.stopPropagation();
      switch (e.code) {
        case 'ArrowLeft':
          this.camera.alpha += 0.1; // To the left, because the scene is right-handed
          break;
        case 'ArrowRight':
          this.camera.alpha -= 0.1;
          break;
        case 'ArrowUp':
          this.camera.beta = Math.max(0.1, this.camera.beta - 0.1);
          break;
        case 'ArrowDown':
          this.camera.beta = Math.min(Math.PI - 0.1, this.camera.beta + 0.1);
          break;
        case 'Equal': case 'NumpadAdd':
          this.camera.radius = Math.max(
            this.camera.lowerRadiusLimit!,
            this.camera.radius - 2,
          );
          break;
        case 'Minus': case 'NumpadSubtract':
          this.camera.radius = Math.min(
            this.camera.upperRadiusLimit!,
            this.camera.radius + 2,
          );
          break;
        case 'KeyN': case 'PageDown':
          this.showObject(this.currentIndex + 1);
          break;
        case 'KeyP': case 'PageUp':
          this.showObject(this.currentIndex - 1);
          break;
        case 'KeyR':
          this.resetCamera();
          break;
        case 'F10':
          e.preventDefault();
          if (!e.repeat) this.exit();
          break;
        case 'Escape':
          this.exit();
          break;
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  exit(): void {
    if (!this.active) return;
    this.active = false;

    // Remove keyboard listener
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler, true);
      this.keyHandler = null;
    }

    this.removeModel();

    for (const light of this.lights) light.dispose();
    this.lights = [];

    // Dispose camera, restore original
    if (this.camera) {
      this.camera.dispose();
      this.camera = null;
    }
    if (this.savedCamera) {
      this.scene.activeCamera = this.savedCamera;
      this.savedCamera = null;
    }

    // Hide overlay
    this.overlay.style.display = 'none';

    if (this.onExit) this.onExit();
  }

  /** With the light of the game they are four, and a material of Babylon.js uses no more */
  private createLights(camera: ArcRotateCamera): Light[] {
    const sun = new DirectionalLight('viewerSun', new Vector3(-0.5, -1, 0.8), this.scene);
    sun.intensity = 1.5;
    sun.diffuse = new Color3(1.0, 0.95, 0.9);

    // From above the left shoulder of the player, so that no side of an object is ever dark
    const lamp = new DirectionalLight('viewerLamp', new Vector3(0.5, -0.6, -1), this.scene);
    lamp.parent = camera;
    lamp.intensity = 2;

    const fill = new HemisphericLight('viewerFill', new Vector3(0.3, 1, -0.5), this.scene);
    fill.diffuse = new Color3(0.8, 0.85, 1.0);
    fill.groundColor = new Color3(0.4, 0.4, 0.5);
    return [sun, lamp, fill];
  }

  private showObject(index: number): void {
    this.currentIndex = (index + OBJECT_REGISTRY.length) % OBJECT_REGISTRY.length;
    this.spawnCurrentModel();
    this.updateOverlay();
    this.resetCamera();
  }

  private resetCamera(): void {
    if (!this.camera) return;
    this.camera.alpha = DEFAULT_ALPHA;
    this.camera.beta = DEFAULT_BETA;
    this.camera.radius = Math.max(NEAREST, this.objectRadius * DISTANCE);
  }

  private spawnCurrentModel(): void {
    this.removeModel();
    this.container = new TransformNode('objectViewerContainer', this.scene);
    OBJECT_REGISTRY[this.currentIndex].create(this.scene, this.container);
    for (const mesh of this.container.getChildMeshes()) mesh.layerMask = VIEWER_LAYER;
    const { min, max } = this.container.getHierarchyBoundingVectors();
    this.objectRadius = Vector3.Distance(min, max) / 2;
  }

  /** With its materials and textures. Those that ModelLibrary shares survive it */
  private removeModel(): void {
    this.container?.dispose(false, true);
    this.container = null;
  }

  private updateOverlay(): void {
    const entry = OBJECT_REGISTRY[this.currentIndex];
    const num = this.currentIndex + 1;
    const total = OBJECT_REGISTRY.length;
    this.overlay.textContent =
      `\u2500\u2500 OBJECT VIEWER \u2500\u2500\n` +
      `${entry.name} (${num}/${total})\n` +
      `${entry.description}\n\n` +
      `\u2190\u2192\u2191\u2193 Rotate   +/- Zoom\n` +
      `N/P Next/Prev   R Reset   ESC/F10 Exit`;
  }

  dispose(): void {
    if (this.active) this.exit();
    this.overlay.remove();
  }
}
