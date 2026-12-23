/**
 * The beam between a starbase and the ship during a repair. iOS: ZylonStation.beginRepair(), a thin
 * cylinder that adds its light to the picture and changes between red and blue.
 *
 * There it is as long as the sector and passes under the ship. Here it ends at the hull, outside the
 * window, and follows the station when the ship turns.
 */

import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

const RADIUS = 0.3;
/** A bright line inside, or it would look like a flat wedge */
const CORE_RADIUS = 0.1;
/** Seconds from one colour to the other */
const COLOUR_CHANGE = 1.75;
/** From the eyes of the player down to the keel, or up to the roof */
const HULL = 2.5;
/** A station higher than this (the sine of the angle) is above the view, and its beam ends at the roof */
const ABOVE_VIEW = 0.5;

export class RepairBeam {
  private readonly mesh: Mesh;
  private readonly glow: StandardMaterial;
  private readonly core: StandardMaterial;
  private seconds = 0;

  constructor(scene: Scene, private readonly station: TransformNode) {
    const light = (name: string, radius: number, alpha: number): [Mesh, StandardMaterial] => {
      const material = new StandardMaterial(name, scene);
      material.disableLighting = true;
      material.alphaMode = Constants.ALPHA_ADD;
      material.alpha = alpha;
      const mesh = MeshBuilder.CreateCylinder(name, { height: 1, diameter: 2 * radius, tessellation: 16 }, scene);
      mesh.material = material;
      mesh.isPickable = false;
      return [mesh, material];
    };
    [this.mesh, this.glow] = light('repairBeam', RADIUS, 0.5);
    const [coreMesh, core] = light('repairBeamCore', CORE_RADIUS, 0.6);
    this.core = core;
    coreMesh.parent = this.mesh;
    this.mesh.rotationQuaternion = Quaternion.Identity();
    // Beside the station, not in it: that one turns around itself
    this.mesh.parent = station.parent;
    this.update(0);
  }

  /** Call it in every step of the game, after the ship has turned */
  update(deltaSeconds: number): void {
    this.seconds += deltaSeconds;
    const phase = (this.seconds / COLOUR_CHANGE) % 2;
    Color3.LerpToRef(Color3.Red(), Color3.Blue(), phase < 1 ? phase : 2 - phase, this.glow.emissiveColor);
    Color3.LerpToRef(this.glow.emissiveColor, Color3.White(), 0.5, this.core.emissiveColor);
    this.stretch();
  }

  /** From the station to the ship, which stays at the origin while the sector turns around it */
  private stretch(): void {
    const sector = (this.station.parent as TransformNode).computeWorldMatrix(true);
    const from = this.station.position;
    const seen = Vector3.TransformCoordinates(from, sector);
    const hull = new Vector3(0, seen.y > ABOVE_VIEW * seen.length() ? HULL : -HULL, 0);
    const beam = Vector3.TransformCoordinates(hull, Matrix.Invert(sector)).subtractInPlace(from);

    this.mesh.position = from.add(beam.scale(0.5));
    this.mesh.scaling.y = beam.length();
    Quaternion.FromUnitVectorsToRef(Vector3.Up(), beam.normalize(), this.mesh.rotationQuaternion!);
  }

  dispose(): void {
    this.mesh.dispose(); // With the core
    this.glow.dispose();
    this.core.dispose();
  }
}
