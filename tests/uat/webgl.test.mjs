import { expect, it } from 'vitest';
import { createWebGlLog } from '../../uat/lib/webgl.mjs';

const STALL = '[.WebGL-0x1a2b]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels';

it('counts what is the same but for the address of the context', () => {
  const log = createWebGlLog();
  log.add(STALL);
  log.add(STALL.replace('1a2b', '3c4d'));
  log.add('BJS - [12:00:00]: something of the engine');
  expect(log.warnings()).toEqual([{ text: STALL.replace('-0x1a2b', ''), count: 2 }]);
  expect(log.errors()).toEqual([]);
});

it.each([
  '[.WebGL-0x1a2b] GL_INVALID_OPERATION: glDrawElements: Vertex buffer is not big enough for the draw call.',
  'WebGL: INVALID_VALUE: texImage2D: width or height out of range',
  'WebGL: too many errors, no more errors will be reported to the console for this context.',
  '[.WebGL-0x1a2b] GL_OUT_OF_MEMORY: ',
])('tells that a call failed, which Chrome logs only as a warning: %s', (text) => {
  const log = createWebGlLog();
  log.add(text);
  expect(log.errors()).toHaveLength(1);
  expect(log.warnings()).toEqual([]);
});
