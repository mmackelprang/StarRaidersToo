import { describe, it, expect } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { radiansToDegrees } from '@/utils/MathUtils';
import { createTestScene } from '../helpers/scene';

describe('SectorObjectsNode', () => {
  it.each([
    ['not turned', 0, 0],
    ['turned by a quarter', 0, Math.PI / 2],
    ['turned to the back', 0, Math.PI],
    ['turned and tilted', 0.7, -1.2],
  ])('converts to the view and back, %s', (_, xThrust, yThrust) => {
    const sector = new SectorObjectsNode(createTestScene());
    sector.applyJoystickInput(xThrust, yThrust);
    const back = sector.toLocal(sector.toWorld(new Vector3(3, -4, -30)));
    expect(back.x).toBeCloseTo(3, 4);
    expect(back.y).toBeCloseTo(-4, 4);
    expect(back.z).toBeCloseTo(-30, 4);
  });

  it.each([0, 0.5, Math.PI / 2, Math.PI, -2])('a push up moves the view up and rolls nothing, also after a turn by %d', (yaw) => {
    const sector = new SectorObjectsNode(createTestScene());
    sector.applyJoystickInput(0, yaw);
    const ahead = sector.toLocal(new Vector3(0, 0, -30));
    const right = sector.toLocal(new Vector3(30, 0, 0));
    sector.applyJoystickInput(0.3, 0);
    const seen = sector.toWorld(ahead);
    expect(seen.x).toBeCloseTo(0, 4);
    expect(seen.y).toBeCloseTo(30 * Math.sin(0.3), 4);
    expect(sector.toWorld(right).y).toBeCloseTo(0, 4);
  });

  it('a push to the right turns what is ahead to the left', () => {
    const sector = new SectorObjectsNode(createTestScene());
    sector.applyJoystickInput(0, Math.PI / 2);
    const seen = sector.toWorld(new Vector3(0, 0, -30));
    expect(seen.x).toBeCloseTo(-30, 4);
    expect(seen.z).toBeCloseTo(0, 4);
  });
});

describe('headingDegrees', () => {
  const turned = (...inputs: [pitch: number, turn: number][]) => {
    const sector = new SectorObjectsNode(createTestScene());
    for (const [pitch, turn] of inputs) sector.applyJoystickInput(pitch, turn);
    return sector;
  };
  /** The shortest way from one heading to another, so 359 and 1 are 2 apart */
  const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  const expectHeading = (sector: SectorObjectsNode, theta: number, phi: number) => {
    const heading = sector.headingDegrees();
    expect(apart(heading.theta, theta)).toBeLessThan(1e-6);
    expect(apart(heading.phi, phi)).toBeLessThan(1e-6);
    for (const angle of [heading.theta, heading.phi]) {
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(360);
    }
  };
  const DEGREE = Math.PI / 180;
  const ALL_ROUND = [0, 13.75, 89.9, 90, 90.1, 179.9, 180, 270, 346.25];

  it('is 0, 0 at first', () => {
    expect(turned().headingDegrees()).toEqual({ theta: 0, phi: 0 });
  });

  it('a turn of 0.24 is a phi of 13.75', () => {
    const { theta, phi } = turned([0, 0.24]).headingDegrees();
    expect(phi).toBeCloseTo(13.75, 2);
    expect(theta).toBeCloseTo(0, 6);
    expect(turned([0, -0.24]).headingDegrees().phi).toBeCloseTo(346.25, 2);
  });

  it('a pitch of 0.24 is a theta of 13.75', () => {
    const { theta, phi } = turned([0.24, 0]).headingDegrees();
    expect(theta).toBeCloseTo(13.75, 2);
    expect(phi).toBeCloseTo(0, 6);
    expect(turned([-0.24, 0]).headingDegrees().theta).toBeCloseTo(346.25, 2);
  });

  it.each(ALL_ROUND)('a turn by %d and then a pitch show both, straight up and down too', (turn) => {
    for (const pitch of ALL_ROUND) expectHeading(turned([0, turn * DEGREE], [pitch * DEGREE, 0]), pitch, turn);
  });

  it('a pitch and then a turn: the turn rolls the ship, so the numbers are no longer the angles flown', () => {
    // Up by 30, then right by 90: the nose is level with the horizon again, the ship lies tilted by 30
    expectHeading(turned([30 * DEGREE, 0], [0, 90 * DEGREE]), 0, 90);
  });

  it.each([[90, 90], [90, -90], [-90, 90], [-90, -90]])('is a number too when the ship lies exactly on its side: %d and %d', (pitch, turn) => {
    const sector = turned([pitch * DEGREE, 0], [0, turn * DEGREE]);
    expect(Math.abs(sector.toWorld(new Vector3(0, 1, 0)).x)).toBeCloseTo(1, 6);
    for (const angle of Object.values(sector.headingDegrees())) {
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(360);
    }
  });

  it('stays the same after hundreds of small steps', () => {
    const steps: [number, number][] = [...Array(400).fill([0, 0.008]), ...Array(300).fill([-0.008, 0])];
    expectHeading(turned(...steps), radiansToDegrees(-2.4) + 360, radiansToDegrees(3.2));
  });

  it('changes with any mix of small steps by no more than they allow, and is always a number', () => {
    // Two angles cannot follow every rotation smoothly. These swing round only when the ship lies on its side
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sector = turned();
    const step = 0.008;
    let last = sector.headingDegrees();
    let upright = 0;
    for (let i = 0; i < 300; i++) {
      const pitch = (Math.floor(random() * 3) - 1) * step;
      const turn = (Math.floor(random() * 3) - 1) * step;
      for (let j = 0; j < 60; j++) {
        sector.applyJoystickInput(pitch, turn);
        const now = sector.headingDegrees();
        const onItsSide = Math.abs(sector.toWorld(new Vector3(0, 1, 0)).x);
        if (onItsSide < 0.95) {
          upright += 1;
          const most = radiansToDegrees(2 * step) / Math.sqrt(1 - 0.96 ** 2);
          expect(apart(now.theta, last.theta)).toBeLessThan(most);
          expect(apart(now.phi, last.phi)).toBeLessThan(most);
        }
        expect(Number.isFinite(now.theta + now.phi)).toBe(true);
        last = now;
      }
    }
    expect(upright).toBeGreaterThan(9000);
  });
});
