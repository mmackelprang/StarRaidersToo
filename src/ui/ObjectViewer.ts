/**
 * Test mode / 3D object viewer — toggled with F10.
 * Displays game models one at a time with an ArcRotateCamera
 * and keyboard-only navigation.
 */

import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Light } from '@babylonjs/core/Lights/light';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createModel } from '@/models/createModel';
import { TorpedoModel } from '@/models/TorpedoModel';
import { GameClock } from '@/core/GameClock';
import { createShortcutFilter } from '@/input/Modifiers';

interface ObjectEntry {
  name: string;
  description: string;
  /** Everything it makes must be there when it returns. What it returns shows the object after so many seconds */
  create: (parent: TransformNode) => ((seconds: number) => void) | void;
}

const OBJECT_REGISTRY: ObjectEntry[] = [
  {
    name: 'Humon Scout',
    description: 'Light fighter — fast and agile',
    create: (parent) => createModel('scout', parent),
  },
  {
    name: 'Humon Fighter',
    description: 'Gunship between two wings of solar panels',
    create: (parent) => createModel('fighter', parent),
  },
  {
    name: 'Humon Destroyer',
    description: 'Heavy warship with weapon hardpoints',
    create: (parent) => createModel('destroyer', parent),
  },
  {
    name: 'Zylon Station',
    description: 'Orbital starbase — dock here to refuel',
    create: (parent) => createModel('station', parent),
  },
  {
    name: 'Zylon Torpedo',
    description: 'Player photon torpedo (cyan)',
    create: (parent) => createTorpedoModel(parent, false),
  },
  {
    name: 'Humon Torpedo',
    description: 'Enemy torpedo (orange-red)',
    create: (parent) => createTorpedoModel(parent, true),
  },
];

/**
 * How fast torpedoes change here: 1 is as in flight. There one is small and soon gone. Here it can fill the height of
 * the screen for as long as one looks, and at that pace fire would flash more than is safe, see uat/lib/flicker.mjs
 */
const FIRE_PACE = 1 / 8;
const ELECTRIC_PACE = 1 / 2;

/** Without its trail. It burns and sparks, but stays in its place, and looks the same at every visit */
function createTorpedoModel(parent: TransformNode, isHumon: boolean): (seconds: number) => void {
  const model = new TorpedoModel(parent, isHumon, { start: 0, pace: isHumon ? FIRE_PACE : ELECTRIC_PACE });
  const flight = new Vector3(0, 0, isHumon ? 1 : -1); // As in the game
  return (seconds) => model.show(seconds / GameClock.STEP, flight);
}

/** At first the camera looks at the nose of a ship, from its left and above */
const DEFAULT_ALPHA = -Math.PI / 3;
const DEFAULT_BETA = Math.PI / 4;
/** How much of the room below the title an object may fill at first */
const FILLED = 0.92;
const NEAREST = 4;

/** The game and the viewer share the scene, but the cameras of one do not see the things of the other */
const VIEWER_LAYER = 0x10000000;

/** Towards the camera when it is in its first place, and what is up and right for it then */
const BACK = new Vector3(Math.cos(DEFAULT_ALPHA) * Math.sin(DEFAULT_BETA), Math.cos(DEFAULT_BETA), Math.sin(DEFAULT_ALPHA) * Math.sin(DEFAULT_BETA));
const RIGHT = Vector3.Cross(Vector3.Up(), BACK).normalize();
const UP = Vector3.Cross(BACK, RIGHT);

/** All corners of a mesh as the camera sees them first, from this point: x right, y up, z towards the camera */
function cornersOf(mesh: AbstractMesh, from: Vector3): Vector3[] {
  const points = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const world = mesh.computeWorldMatrix(true);
  return Array.from({ length: points.length / 3 }, (_, i) => {
    const corner = Vector3.TransformCoordinates(Vector3.FromArray(points, 3 * i), world).subtractInPlace(from);
    return new Vector3(Vector3.Dot(corner, RIGHT), Vector3.Dot(corner, UP), Vector3.Dot(corner, BACK));
  });
}

export class ObjectViewer {
  private scene: Scene;
  private camera: ArcRotateCamera | null = null;
  private lights: Light[] = [];
  private container: TransformNode | null = null;
  /** For objects that move by themselves. The game stands still meanwhile, so they follow the browser */
  private animate: ((seconds: number) => void) | undefined;
  private shownSince = 0;
  private drawing: Observer<Scene> | null = null;
  private overlay: HTMLDivElement;
  private currentIndex = 0;
  private corners: Vector3[] = [];
  /** The distance at which the object just fits below the title */
  private fittingRadius = 1;
  private active = false;
  private resizing: Observer<AbstractEngine> | null = null;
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
    this.camera.upperRadiusLimit = 400;
    this.camera.minZ = 0.1;
    this.camera.layerMask = VIEWER_LAYER;
    this.scene.activeCamera = this.camera;

    this.lights = this.createLights(this.camera);

    this.overlay.style.display = 'block'; // First, because the camera makes room for it
    this.showObject(0);
    this.drawing = this.scene.onBeforeRenderObservable.add(() => this.animate?.((performance.now() - this.shownSince) / 1000));
    this.resizing = this.scene.getEngine().onResizeObservable.add(() => this.fitAgain());

    // Keyboard listener
    const isShortcut = createShortcutFilter();
    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active || !this.camera) return;
      e.stopPropagation();
      if (isShortcut(e)) return;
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
          this.aim();
          break;
        case 'Minus': case 'NumpadSubtract':
          this.camera.radius = Math.min(
            this.camera.upperRadiusLimit!,
            this.camera.radius + 2,
          );
          this.aim();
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

    this.resizing?.remove();
    this.resizing = null;
    this.drawing?.remove();
    this.drawing = null;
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
    this.fittingRadius = this.fit();
    this.camera.radius = this.fittingRadius;
    this.aim();
  }

  /** After the window has changed its size. A player who zoomed or turned the camera keeps that */
  private fitAgain(): void {
    if (!this.camera) return;
    const zoom = this.camera.radius / this.fittingRadius;
    this.fittingRadius = this.fit();
    this.camera.radius = this.fittingRadius * zoom;
    this.aim();
  }

  /** How much of the height of the screen the title takes, with the edge above it: 0 to 1 */
  private get titleShare(): number {
    const { bottom } = this.overlay.getBoundingClientRect();
    const screen = this.parentElement.getBoundingClientRect();
    return Math.min(0.7, (bottom - screen.top) / screen.height || 0);
  }

  /** The distance from which every corner is below the title and within the screen */
  private fit(): number {
    const engine = this.scene.getEngine();
    const slope = Math.tan(this.camera!.fov / 2);
    const wide = slope * engine.getRenderWidth() / engine.getRenderHeight();
    const title = this.titleShare;
    let distance = 0;
    for (const { x, y, z } of this.corners) {
      const above = (y + (1 - 2 * title) * slope * z) / (slope * (1 - title));
      const below = (-y + slope * z) / (slope * (1 - title));
      distance = Math.max(distance, above, below, Math.abs(x) / wide + z);
    }
    return Math.max(NEAREST, distance / FILLED);
  }

  /** The object is in the middle of the room below the title, at any distance */
  private aim(): void {
    const camera = this.camera!;
    camera.targetScreenOffset = new Vector2(0, -this.titleShare * Math.tan(camera.fov / 2) * camera.radius);
  }

  private spawnCurrentModel(): void {
    this.removeModel();
    this.container = new TransformNode('objectViewerContainer', this.scene);
    this.animate = OBJECT_REGISTRY[this.currentIndex].create(this.container) ?? undefined;
    this.shownSince = performance.now();
    this.animate?.(0);
    for (const mesh of this.container.getChildMeshes()) mesh.layerMask = VIEWER_LAYER;
    const { min, max } = this.container.getHierarchyBoundingVectors();
    const middle = Vector3.Center(min, max);
    this.camera!.target = middle;
    this.corners = this.container.getChildMeshes().flatMap((mesh) => cornersOf(mesh, middle));
  }

  /** With its materials and textures. Those that ModelLibrary shares survive it */
  private removeModel(): void {
    this.animate = undefined;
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
