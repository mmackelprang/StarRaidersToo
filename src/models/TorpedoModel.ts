/**
 * How a torpedo looks: a ball of electricity (the player's) or of fire (an enemy's).
 *
 * This goes beyond iOS, where it is a plain sphere, at the wish of the owner. The ball has the same size as that one.
 * It is one flat square that always faces the camera. The shader paints ball, arcs, flames and glow on it, and knows
 * where the torpedo flies, so that flames lick backwards from every side one looks at them.
 *
 * What it shows depends only on the torpedo's own start and on the steps it has flown. So it stands still in a pause.
 * The colours, the noise and the compiled shader belong to the scene and are shared. If the shader is not there yet,
 * or does not compile, a plain ball is shown.
 */

import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import type { Effect } from '@babylonjs/core/Materials/effect';
import type { Material } from '@babylonjs/core/Materials/material';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreatePlaneVertexData } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphereVertexData } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Geometry } from '@babylonjs/core/Meshes/geometry';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { createNoise } from '@/models/noise';
import { createTorpedoMaterial } from '@/models/ShipMaterials';
import { ARCS, FRAGMENT, RADIUS, REACH, TAIL, VERTEX } from '@/models/torpedoShader';
import { AFTER_THE_SKY } from '@/particles/GameParticles';
import { prefersReducedMotion } from '@/ui/FlashLimit';

// In the bundle of the game: a shader that Babylon.js has to fetch may come after the game has ended
ShaderStore.ShadersStore.torpedoVertexShader = VERTEX;
ShaderStore.ShadersStore.torpedoFragmentShader = FRAGMENT;

/** For players who prefer less motion, everything takes so many times longer */
const CALM = 3;
/** Steps in which the flames move once through their pattern */
const FLAME_STEPS = 26;
/** Steps from the first glimpse of an arc to its end: at least, and how much more at most */
const [ARC_STEPS, ARC_STEPS_MORE] = [12, 12];

const fraction = (x: number) => x - Math.floor(x);

/** From 0 to 1, always the same for the same three whole numbers. The random numbers of the game are not touched */
function scatter(a: number, b: number, c: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b) ^ Math.imul(c + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** What the shader has to know about one torpedo. All of it stays small, for phones that count with few digits */
interface Moment {
  flight: Vector3;
  /** Places in the noise, 0 to 1 */
  drift: [number, number, number, number];
  /** Two copies of the flames, half a turn apart: 0 to 1. One fades while the other begins anew */
  phases: [number, number];
  /** For each arc its direction (cosine, sine), how far it goes, and how bright it is */
  arcs: number[];
  /** For each arc its place in the noise */
  bends: number[];
}

function momentOf(start: number, steps: number, flight: Vector3, moment: Moment): void {
  moment.flight.copyFrom(flight).normalize();
  const own = [0, 1, 2, 3].map((i) => scatter(start, i, 7));
  moment.drift = [own[0] + steps * 0.0042, own[1] - steps * 0.0031, own[2] - steps * 0.0036, own[3] + steps * 0.0047]
    .map(fraction) as Moment['drift'];
  const phase = fraction(own[0] + steps / FLAME_STEPS);
  moment.phases = [phase, fraction(phase + 0.5)];

  for (let i = 0; i < ARCS; i++) {
    const life = ARC_STEPS + ARC_STEPS_MORE * scatter(start, i, 11);
    const lives = steps / life + scatter(start, i, 13);
    const count = Math.floor(lives);
    const [turn, reach, bright, u, v] = [0, 1, 2, 3, 4].map((k) => scatter(start * ARCS + i, count, 17 + k));
    const angle = 2 * Math.PI * (own[3] + (i + 0.8 * turn) / ARCS);
    // It comes and goes softly, never at once
    const strength = Math.sin(Math.PI * (lives - count)) * (0.6 + 0.4 * bright);
    moment.arcs.splice(4 * i, 4, Math.cos(angle), Math.sin(angle), REACH * (0.6 + 0.4 * reach), strength);
    moment.bends.splice(2 * i, 2, u, fraction(v + steps * 0.004));
  }
}

/** Its material stays when it goes, because others use it too */
class SharingMesh extends Mesh {
  constructor(name: string, parent: TransformNode, material: Material) {
    super(name, parent.getScene());
    this.parent = parent;
    this.material = material;
    this.isPickable = false;
  }

  override dispose(doNotRecurse?: boolean): void {
    super.dispose(doNotRecurse, false);
  }
}

class Glow extends SharingMesh {
  /** See TorpedoModel */
  quiet = 0;
  readonly moment: Moment = { flight: new Vector3(0, 0, -1), drift: [0, 0, 0, 0], phases: [0, 0], arcs: [], bends: [] };

  constructor(parent: TransformNode, material: Material) {
    // The shader turns it to the camera, and makes it longer where flames are
    super('torpedoGlow', parent, material);
    // With a name of its own. Babylon.js would make one from random numbers of the game
    new Geometry(this.name, this.getScene(), CreatePlaneVertexData({ size: 2 * REACH * RADIUS }), false, this);
    const most = (REACH + TAIL) * RADIUS;
    this.setBoundingInfo(new BoundingInfo(new Vector3(-most, -most, -most), new Vector3(most, most, most)));
    // With the trails, and after them: they must not hide what is painted here. The limit of this: an explosion that is
    // nearer to the camera than a torpedo does not cover it either
    this.renderingGroupId = AFTER_THE_SKY;
    this.getScene().setRenderingAutoClearDepthStencil(AFTER_THE_SKY, false); // Ships still hide what is behind them
  }

  tell(effect: Effect): void {
    const { flight, drift, phases, arcs, bends } = this.moment;
    effect.setVector3('flight', flight);
    effect.setFloat4('drift', ...drift);
    effect.setFloat2('phases', ...phases);
    effect.setArray4('arcs', arcs);
    effect.setArray2('bends', bends);
    effect.setFloat('quiet', this.quiet);
    effect.setFloat('pictureHeight', this.getScene().getEngine().getRenderHeight());
  }
}

/** One kind of torpedo in one scene */
class Paint {
  readonly plain: Material;
  readonly glowing: ShaderMaterial;
  private wasReady = false;

  constructor(scene: Scene, isHumon: boolean) {
    this.plain = createTorpedoMaterial(scene, isHumon);
    const material = new ShaderMaterial(isHumon ? 'torpedoFire' : 'torpedoElectricity', scene, 'torpedo', {
      attributes: ['position'],
      uniforms: ['world', 'view', 'projection', 'flight', 'drift', 'phases', 'arcs', 'bends', 'quiet', 'pictureHeight'],
      samplers: ['noise'],
      defines: isHumon ? ['FIRE'] : [],
      needAlphaBlending: true,
    });
    material.setTexture('noise', createNoise(scene));
    // The ball covers what is behind it, and the glow around it only adds light
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    material.onBindObservable.add((mesh) => (mesh as Glow).tell(material.getEffect()));
    this.glowing = material;
  }

  /** Asking is what makes Babylon.js compile it. False for good if that fails */
  get isReady(): boolean {
    this.wasReady ||= this.glowing.isReady();
    return this.wasReady;
  }
}

interface Shared {
  zylon: Paint;
  humon: Paint;
  /** Torpedoes so far, so that no two of them look the same */
  count: number;
}
const sharedBy = new WeakMap<Scene, Shared>();

function sharedIn(scene: Scene): Shared {
  let shared = sharedBy.get(scene);
  if (!shared) {
    shared = { zylon: new Paint(scene, false), humon: new Paint(scene, true), count: 0 };
    sharedBy.set(scene, shared);
  }
  return shared;
}

/** Call it while the game loads, so that the first shot need not wait for the shader */
export function prepareTorpedoes(scene: Scene): void {
  const { zylon, humon } = sharedIn(scene);
  const frames = scene.onAfterRenderObservable.add(() => {
    if (zylon.isReady && humon.isReady) frames.remove();
  });
  void [zylon.isReady, humon.isReady]; // The first time now, before there are any frames
}

export class TorpedoModel {
  private readonly paint: Paint;
  private readonly glow: Glow;
  private readonly start: number;
  private readonly pace: number;
  /** Has the size of the torpedo, and is seen only if the glow cannot be */
  readonly ball: Mesh;

  /**
   * It goes with its parent. `start` makes it look different from others, by default from all before it. `pace` is how
   * fast it changes: 1 as in flight
   */
  constructor(parent: TransformNode, isHumon: boolean, { start, pace = 1 }: { start?: number; pace?: number } = {}) {
    const shared = sharedIn(parent.getScene());
    this.start = start ?? ++shared.count;
    this.pace = typeof window !== 'undefined' && prefersReducedMotion() ? pace / CALM : pace;
    this.paint = isHumon ? shared.humon : shared.zylon;
    this.ball = new SharingMesh('torpedoBall', parent, this.paint.plain);
    CreateSphereVertexData({ diameter: 2 * RADIUS, segments: 6 }).applyToMesh(this.ball);
    this.glow = new Glow(parent, this.paint.glowing);
  }

  /** From 0 to 1: how far flames are drawn in to the ball, so that many torpedoes flash less. See TorpedoPool */
  get quiet(): number {
    return this.glow.quiet;
  }

  set quiet(quiet: number) {
    this.glow.quiet = quiet;
  }

  /** As it looks after so many steps of 1/60 s, flying in this direction of the world */
  show(steps: number, flight: Vector3): void {
    momentOf(this.start, steps * this.pace, flight, this.glow.moment);
    this.glow.isVisible = this.paint.isReady;
    this.ball.isVisible = !this.glow.isVisible;
  }
}
