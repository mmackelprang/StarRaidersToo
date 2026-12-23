/**
 * Warp travel visual effect.
 * Ported from ZylonGameViewController.resetWarpgrid() and performWarp().
 *
 * Creates a tube/cylinder with a grid texture that rushes toward the camera
 * to simulate a warp tunnel, with streaks of light. PostProcessing blurs the picture meanwhile.
 *
 * Game decides when a warp starts and ends, and feeds the time with update().
 */

import { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { WarpStreaks } from '@/scene/WarpStreaks';
import { prefersReducedMotion } from '@/ui/FlashLimit';

/** The tunnel flies past the camera from one end to the other, again and again */
const START_Z = -300;
const END_Z = 300;
const SECONDS_TO_PASS = 3;

export class WarpEffect {
  private tunnel: Mesh;
  private material: StandardMaterial;
  private streaks: WarpStreaks;
  private isActive = false;
  private seconds = 0;

  constructor(scene: Scene) {
    // Create a tube pointing along -Z (toward the forward camera direction)
    this.tunnel = MeshBuilder.CreateCylinder(
      'warpTunnel',
      {
        height: 600,
        diameter: 30,
        tessellation: 24,
        sideOrientation: Mesh.BACKSIDE, // Render inside faces
      },
      scene,
    );

    this.material = new StandardMaterial('warpMat', scene);
    this.material.emissiveColor = new Color3(0.0, 0.15, 0.3);
    this.material.wireframe = true;
    this.material.backFaceCulling = false;

    // Load grid texture if available
    try {
      const tex = new Texture('textures/smallestGrid.png', scene);
      tex.uScale = 8;
      tex.vScale = 40;
      this.material.emissiveTexture = tex;
    } catch {
      // Wireframe fallback is fine
    }

    this.tunnel.material = this.material;
    this.tunnel.position = new Vector3(0, 0, START_Z);
    this.tunnel.rotation.x = Math.PI / 2; // Align tube along Z-axis
    this.tunnel.isVisible = false;
    this.streaks = new WarpStreaks(scene);
  }

  start(): void {
    this.isActive = true;
    this.seconds = 0;
    this.tunnel.position.z = START_Z;
    this.tunnel.isVisible = true;
    this.streaks.show(0);
    this.streaks.visible = !prefersReducedMotion();
  }

  /** Per-step update. Does nothing unless a warp was started */
  update(deltaSeconds: number): void {
    if (!this.isActive) return;
    this.seconds += deltaSeconds;
    const passed = (this.seconds % SECONDS_TO_PASS) / SECONDS_TO_PASS;
    this.tunnel.position.z = START_Z + (END_Z - START_Z) * passed;
    this.streaks.show(this.seconds);
  }

  stop(): void {
    this.isActive = false;
    this.tunnel.isVisible = false;
    this.streaks.visible = false;
  }

  get active(): boolean {
    return this.isActive;
  }

  dispose(): void {
    this.stop();
    this.tunnel.dispose();
    this.streaks.dispose();
    this.material.dispose();
  }
}
