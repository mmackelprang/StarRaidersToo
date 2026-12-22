import { describe, it, expect } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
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
