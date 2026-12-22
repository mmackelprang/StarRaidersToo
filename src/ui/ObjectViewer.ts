/**
 * Test mode / 3D object viewer — toggled with F10.
 * Displays game models one at a time with an ArcRotateCamera
 * and keyboard-only navigation.
 */

import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture';
import { createHumonScoutModel } from '@/models/HumonScoutModel';
import { createHumonDestroyerModel } from '@/models/HumonDestroyerModel';
import { createZylonStationModel } from '@/models/ZylonStationModel';

interface ObjectEntry {
  name: string;
  description: string;
  createModel: (scene: Scene, parent: TransformNode) => void;
}

const OBJECT_REGISTRY: ObjectEntry[] = [
  {
    name: 'Humon Scout',
    description: 'Light fighter — fast and agile',
    createModel: createHumonScoutModel,
  },
  {
    name: 'Humon Destroyer',
    description: 'Heavy warship with weapon hardpoints',
    createModel: createHumonDestroyerModel,
  },
  {
    name: 'Zylon Station',
    description: 'Orbital starbase — dock here to refuel',
    createModel: createZylonStationModel,
  },
  {
    name: 'Zylon Torpedo',
    description: 'Player photon torpedo (cyan)',
    createModel: (scene, parent) => {
      const mesh = MeshBuilder.CreateSphere('zylonTorpedo', { diameter: 0.5, segments: 6 }, scene);
      mesh.parent = parent;
      const mat = new StandardMaterial('zylonTorpMat', scene);
      mat.emissiveColor = new Color3(0.2, 0.8, 1.0);
      mesh.material = mat;
    },
  },
  {
    name: 'Humon Torpedo',
    description: 'Enemy torpedo (orange-red)',
    createModel: (scene, parent) => {
      const mesh = MeshBuilder.CreateSphere('humonTorpedo', { diameter: 0.5, segments: 6 }, scene);
      mesh.parent = parent;
      const mat = new StandardMaterial('humonTorpMat', scene);
      mat.emissiveColor = new Color3(1.0, 0.3, 0.1);
      mesh.material = mat;
    },
  },
];

/** Default camera parameters */
const DEFAULT_ALPHA = 0;
const DEFAULT_BETA = Math.PI / 4;
const DEFAULT_RADIUS = 25;

export class ObjectViewer {
  private scene: Scene;
  private sectorObjectsNode: TransformNode;
  private camera: ArcRotateCamera | null = null;
  private keyLight: DirectionalLight | null = null;
  private fillLight: HemisphericLight | null = null;
  private savedEnvTexture: import('@babylonjs/core/Materials/Textures/baseTexture').BaseTexture | null = null;
  private container: TransformNode | null = null;
  private overlay: HTMLDivElement;
  private currentIndex = 0;
  private active = false;
  private savedCamera: import('@babylonjs/core/Cameras/camera').Camera | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  onExit: (() => void) | null = null;

  constructor(
    private parentElement: HTMLElement,
    scene: Scene,
    sectorObjectsNode: TransformNode,
  ) {
    this.scene = scene;
    this.sectorObjectsNode = sectorObjectsNode;

    // DOM overlay
    this.overlay = document.createElement('div');
    this.overlay.className = 'object-viewer-overlay';
    Object.assign(this.overlay.style, {
      position: 'absolute',
      top: '12px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      padding: '10px 20px',
      background: 'rgba(0, 0, 0, 0.75)',
      border: '1px solid #0a0',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: '13px',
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

    // Hide game world (starfield is parented to sectorObjectsNode)
    this.sectorObjectsNode.setEnabled(false);

    // Save and swap camera
    this.savedCamera = this.scene.activeCamera;
    this.camera = new ArcRotateCamera(
      'objectViewerCam',
      DEFAULT_ALPHA,
      DEFAULT_BETA,
      DEFAULT_RADIUS,
      Vector3.Zero(),
      this.scene,
    );
    this.camera.inputs.clear();
    this.camera.lowerRadiusLimit = 2;
    this.camera.upperRadiusLimit = 80;
    this.camera.minZ = 0.1;
    this.scene.activeCamera = this.camera;

    // Viewer lighting — PBR materials need strong directional + environment light
    this.keyLight = new DirectionalLight(
      'viewerKeyLight',
      new Vector3(-0.5, -1, 0.8),
      this.scene,
    );
    this.keyLight.intensity = 1.5;
    this.keyLight.diffuse = new Color3(1.0, 0.95, 0.9);

    this.fillLight = new HemisphericLight(
      'viewerFillLight',
      new Vector3(0.3, 1, -0.5),
      this.scene,
    );
    this.fillLight.intensity = 1.0;
    this.fillLight.diffuse = new Color3(0.8, 0.85, 1.0);
    this.fillLight.groundColor = new Color3(0.15, 0.1, 0.2);

    // Environment texture for PBR reflections (Babylon built-in)
    this.savedEnvTexture = this.scene.environmentTexture;
    this.scene.environmentTexture = CubeTexture.CreateFromPrefilteredData(
      'https://assets.babylonjs.com/environments/environmentSpecular.env',
      this.scene,
    );

    // Model container
    this.container = new TransformNode('objectViewerContainer', this.scene);
    this.currentIndex = 0;
    this.spawnCurrentModel();

    // Show overlay
    this.updateOverlay();
    this.overlay.style.display = 'block';

    // Keyboard listener
    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active || !this.camera) return;
      e.stopPropagation();
      switch (e.code) {
        case 'ArrowLeft':
          this.camera.alpha -= 0.1;
          break;
        case 'ArrowRight':
          this.camera.alpha += 0.1;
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
          this.currentIndex = (this.currentIndex + 1) % OBJECT_REGISTRY.length;
          this.spawnCurrentModel();
          this.updateOverlay();
          break;
        case 'KeyP': case 'PageUp':
          this.currentIndex = (this.currentIndex - 1 + OBJECT_REGISTRY.length) % OBJECT_REGISTRY.length;
          this.spawnCurrentModel();
          this.updateOverlay();
          break;
        case 'KeyR':
          this.camera.alpha = DEFAULT_ALPHA;
          this.camera.beta = DEFAULT_BETA;
          this.camera.radius = DEFAULT_RADIUS;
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

    // Dispose model container
    if (this.container) {
      this.container.getChildMeshes().forEach((m) => m.dispose());
      this.container.dispose();
      this.container = null;
    }

    // Dispose viewer lights
    if (this.keyLight) {
      this.keyLight.dispose();
      this.keyLight = null;
    }
    if (this.fillLight) {
      this.fillLight.dispose();
      this.fillLight = null;
    }

    // Restore environment texture
    if (this.scene.environmentTexture && this.scene.environmentTexture !== this.savedEnvTexture) {
      this.scene.environmentTexture.dispose();
    }
    this.scene.environmentTexture = this.savedEnvTexture;
    this.savedEnvTexture = null;

    // Dispose camera, restore original
    if (this.camera) {
      this.camera.dispose();
      this.camera = null;
    }
    if (this.savedCamera) {
      this.scene.activeCamera = this.savedCamera;
      this.savedCamera = null;
    }

    // Restore game world
    this.sectorObjectsNode.setEnabled(true);

    // Hide overlay
    this.overlay.style.display = 'none';

    if (this.onExit) this.onExit();
  }

  private spawnCurrentModel(): void {
    if (!this.container) return;
    // Dispose existing children
    this.container.getChildMeshes().forEach((m) => m.dispose());
    // Also dispose child transform nodes (non-mesh)
    const children = this.container.getChildren();
    for (let i = children.length - 1; i >= 0; i--) {
      children[i].dispose();
    }

    const entry = OBJECT_REGISTRY[this.currentIndex];
    entry.createModel(this.scene, this.container);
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
