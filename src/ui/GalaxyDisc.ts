/**
 * The shape of the 3D map: where the 128 sectors are in the galaxy, and where that is on the screen.
 * iOS: galacticmap.scn and GalaxyMapDisplay.swift.
 *
 * Right-handed like SceneKit, with z up. Each quadrant is an arc of 16 columns in two layers. Alpha is outermost.
 * The camera looks down from the front, so column 1 is on the left, as on the flat map, and Alpha is nearest.
 */

export interface Place {
  x: number;
  y: number;
  z: number;
}

/** How the player has turned the map. In radians, as `internalRot` and `rotateNode` */
export interface DiscView {
  turn: number;
  tilt: number;
  zoom: number;
}

/** iOS: currentMapAngleZ and so on */
export const START_VIEW: Readonly<DiscView> = { turn: Math.PI, tilt: 0, zoom: 1 };

export interface ScreenSize {
  width: number;
  height: number;
}

// Measured in galacticmap.scn
const CENTRE = { x: -0.034, y: -0.239 };
const OUTER_RADIUS = 5.353;
const BETWEEN_QUADRANTS = 0.5605;
const FIRST_COLUMN = (37.2 * Math.PI) / 180;
const BETWEEN_COLUMNS = (6.964 * Math.PI) / 180;
const LAYER = 0.29;
/** Of a sector from its middle, a little less than up to the next one */
const HALF_DEPTH = 0.25;
const HALF_COLUMN = BETWEEN_COLUMNS * 0.46;
const HALF_HEIGHT = 0.26;

/** iOS: cameraNode.position. It looks at the middle of the galaxy */
const CAMERA = { y: -8, z: 5.2 };
const DISTANCE = Math.hypot(CAMERA.y, CAMERA.z);
const LOOK = { y: -CAMERA.y / DISTANCE, z: -CAMERA.z / DISTANCE };

function placeOf(sector: number, depth: number, side: number, height: number): Place {
  const quadrant = Math.floor(sector / 32);
  const column = sector % 16;
  const isLowerLayer = sector % 32 >= 16;
  const radius = OUTER_RADIUS - quadrant * BETWEEN_QUADRANTS + depth * HALF_DEPTH;
  const angle = FIRST_COLUMN + column * BETWEEN_COLUMNS + side * HALF_COLUMN;
  return {
    x: CENTRE.x + radius * Math.cos(angle),
    y: CENTRE.y + radius * Math.sin(angle),
    z: (isLowerLayer ? -LAYER : LAYER) + height * HALF_HEIGHT,
  };
}

/** The middle of a sector, counted from 0 */
export function sectorPlace(sector: number): Place {
  return placeOf(sector, 0, 0, 0);
}

/** Its eight corners. Bit 0 is outwards, bit 1 the side of the next column, bit 2 up */
export function sectorCorners(sector: number): Place[] {
  return Array.from({ length: 8 }, (_, i) => placeOf(sector, i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1));
}

/** [x, y, scale]: pixels from the top left corner, and how many pixels a length of 1 has there */
export type ScreenPlace = [number, number, number];

/** What the camera sees of a place: x to the right, y up, both for each unit of depth, and the depth */
function see({ x, y, z }: Place, { turn, tilt, zoom }: DiscView): Place {
  // internalRot turns about the axis of the galaxy, rotateNode around it tilts and scales
  const turnedX = x * Math.cos(turn) - y * Math.sin(turn);
  const turnedY = x * Math.sin(turn) + y * Math.cos(turn);
  const fromY = (turnedY * Math.cos(tilt) - z * Math.sin(tilt)) * zoom - CAMERA.y;
  const fromZ = (turnedY * Math.sin(tilt) + z * Math.cos(tilt)) * zoom - CAMERA.z;
  const depth = Math.max(0.1, fromY * LOOK.y + fromZ * LOOK.z);
  return { x: (turnedX * zoom) / depth, y: (fromZ * LOOK.y - fromY * LOOK.z) / depth, z: depth };
}

/** The lowest that the edge of the untilted galaxy gets on the screen */
const nearEdge = (zoom: number) =>
  -see({ x: 0, y: -(OUTER_RADIUS + HALF_DEPTH - CENTRE.y), z: -(LAYER + HALF_HEIGHT) }, { turn: 0, tilt: 0, zoom }).y;

/** How wide and how high the picture of the galaxy is at most, turned whichever way, for each unit of depth */
const WIDTH = 1.62;
const HEIGHT = 1.04;

/** Turns places in the galaxy into places on the screen, for one view */
export function createProjection(view: DiscView, { width, height }: ScreenSize): (place: Place) => ScreenPlace {
  const pixels = Math.min(width / WIDTH, height / HEIGHT);
  // Low sectors must stay on the screen when the player zooms in
  const horizon = (height + pixels) / 2 - pixels * Math.max(nearEdge(1), nearEdge(view.zoom));
  return (place) => {
    const seen = see(place, view);
    return [width / 2 + pixels * seen.x, horizon - pixels * seen.y, (pixels * view.zoom) / seen.z];
  };
}

/** Where the middle of a sector is on the screen */
export function placeOnScreen(view: DiscView, size: ScreenSize, sector: number): ScreenPlace {
  return createProjection(view, size)(sectorPlace(sector));
}
