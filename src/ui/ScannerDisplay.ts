/**
 * Mini radar display with rotating beam and enemy blips.
 * Ported from Scanner.swift.
 *
 * The scanner is a small circular radar in the bottom-left of the screen. It looks down on the ship in the
 * middle: ahead is up, in the aft view too.
 * A beam rotates 360 degrees in 1.5 seconds.
 * Enemy blips appear as dots scaled from world position (x/100, z/90). Those farther away stay on the rim.
 * Color: yellow (off-screen) or red (on-screen). A starbase is a blue diamond, as blue as on the map. iOS does not show it.
 */

import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Frustum } from '@babylonjs/core/Maths/math.frustum';
import type { Plane } from '@babylonjs/core/Maths/math.plane';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { HumonShip } from '@/entities/HumonShip';
import type { ZylonStation } from '@/entities/ZylonStation';
import type { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { MAP_COLOURS } from '@/ui/mapColours';

/** Cross and range ring: easy to see, but darker than the beam and the dots */
const GRID = '#008c00';

/** From the middle of its diamond to each corner */
const STARBASE = 5;

export interface ScannerTarget {
  /** Where the player sees it: x is right, negative z is ahead */
  worldX: number;
  worldZ: number;
  /** On the screen, at least in part */
  isVisible: boolean;
  isStarbase?: boolean;
}

/** What the scanner shows. `camera` is that of the player's view */
export function scannerTargets(
  enemies: readonly HumonShip[], station: ZylonStation | null, sector: SectorObjectsNode, camera: Camera,
): ScannerTarget[] {
  // getTransformationMatrix() uses these as they are, and a camera that never drew has none yet
  camera.getViewMatrix();
  camera.getProjectionMatrix();
  const view = Frustum.GetPlanes(camera.getTransformationMatrix());
  const targetOf = (object: HumonShip | ZylonStation): ScannerTarget => {
    const { x, z } = sector.toWorld(object.position);
    return { worldX: x, worldZ: z, isVisible: isInView(object, view) };
  };
  return [...(station ? [{ ...targetOf(station), isStarbase: true }] : []), ...enemies.map(targetOf)];
}

/** Call it after sector.toWorld(), which brings the matrix of the sector up to date */
function isInView(object: HumonShip | ZylonStation, view: Plane[]): boolean {
  object.computeWorldMatrix(true);
  return object.getChildMeshes().some((mesh) => {
    mesh.computeWorldMatrix(true);
    // By its box, as on iOS. The spheres that meshes use by default reach far beyond the wings
    return mesh.getBoundingInfo().isInFrustum(view, AbstractMesh.CULLINGSTRATEGY_STANDARD);
  });
}

export class ScannerDisplay {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;
  private beamAngle = 0;
  private targets: ScannerTarget[] = [];
  private visible = false;

  /** Beam rotation: 360 degrees in 1.5 seconds = 240 deg/s */
  private static readonly BEAM_SPEED = (2 * Math.PI) / 1.5;
  private static readonly SIZE = 120;
  private static readonly RADIUS = 55;

  constructor(parentElement: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'scanner-display';
    Object.assign(this.container.style, {
      position: 'absolute',
      bottom: 'calc(185px + var(--safe-bottom))', // Above the joystick
      left: 'calc(10px + var(--safe-left))',
      width: `${ScannerDisplay.SIZE}px`,
      height: `${ScannerDisplay.SIZE}px`,
      zIndex: '25',
      touchAction: 'none',
      display: 'none',
    });

    this.canvas = document.createElement('canvas');
    this.canvas.width = ScannerDisplay.SIZE;
    this.canvas.height = ScannerDisplay.SIZE;
    this.ctx2d = this.canvas.getContext('2d')!;

    this.container.appendChild(this.canvas);
    parentElement.appendChild(this.container);
  }

  /** For onHiddenTaps() */
  get element(): HTMLElement {
    return this.container;
  }

  updateTargets(targets: ScannerTarget[]): void {
    this.targets = targets;
  }

  /** Per-frame render */
  render(deltaSeconds: number): void {
    if (!this.visible) return;

    this.beamAngle += ScannerDisplay.BEAM_SPEED * deltaSeconds;
    if (this.beamAngle > 2 * Math.PI) this.beamAngle -= 2 * Math.PI;

    const ctx = this.ctx2d;
    const cx = ScannerDisplay.SIZE / 2;
    const cy = ScannerDisplay.SIZE / 2;
    const r = ScannerDisplay.RADIUS;

    // Clear
    ctx.clearRect(0, 0, ScannerDisplay.SIZE, ScannerDisplay.SIZE);

    // Background circle
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(0, 20, 0, 0.7)';
    ctx.fill();
    ctx.strokeStyle = '#0a0';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Grid lines
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    // Crosshair
    ctx.beginPath();
    // Half a pixel aside, or each line would be two pale ones
    ctx.moveTo(cx - r, cy + 0.5);
    ctx.lineTo(cx + r, cy + 0.5);
    ctx.moveTo(cx + 0.5, cy - r);
    ctx.lineTo(cx + 0.5, cy + r);
    ctx.stroke();
    // Range ring
    ctx.beginPath();
    ctx.arc(cx, cy, r / 2, 0, 2 * Math.PI);
    ctx.stroke();

    // Rotating beam
    const beamEndX = cx + Math.cos(this.beamAngle) * r;
    const beamEndY = cy + Math.sin(this.beamAngle) * r;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(beamEndX, beamEndY);
    ctx.strokeStyle = 'rgba(0, 255, 0, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Blips
    for (const target of this.targets) {
      // Scale world position to scanner coordinates
      const x = target.worldX / 100;
      const y = target.worldZ / 90; // Ahead is negative z, and up on a canvas is negative y
      const scale = r / Math.max(1, Math.hypot(x, y));

      ctx.beginPath();
      if (target.isStarbase) {
        const [left, top] = [cx + x * scale, cy + y * scale];
        ctx.moveTo(left, top - STARBASE);
        ctx.lineTo(left + STARBASE, top);
        ctx.lineTo(left, top + STARBASE);
        ctx.lineTo(left - STARBASE, top);
        ctx.fillStyle = MAP_COLOURS.starbase;
        ctx.fill();
        continue;
      }
      ctx.arc(cx + x * scale, cy + y * scale, 3, 0, 2 * Math.PI);
      ctx.fillStyle = target.isVisible ? '#ff3333' : '#ffff00';
      ctx.fill();
    }
  }

  /** Hidden, it forgets its targets */
  setVisible(visible: boolean): void {
    this.visible = visible;
    this.container.style.display = visible ? 'block' : 'none';
    if (!visible) this.targets = [];
  }

  get isVisible(): boolean {
    return this.visible;
  }

  dispose(): void {
    this.container.remove();
  }
}
