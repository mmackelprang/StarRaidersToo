import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Raid } from '@/galaxy/FleetRaids';
import { RaidLine } from '@/ui/RaidLine';
import { FakeElement, stubBrowser } from '../helpers/dom';

/** Gamma 7 and Gamma 8 */
const STARBASE = 70;
const FLEET = 71;
const ATTACK = 'STARBASE GAMMA 7 UNDER ATTACK FROM GAMMA 8';

describe('The line about an attack', () => {
  beforeEach(() => { stubBrowser(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  function setUp() {
    const parent = new FakeElement();
    const line = new RaidLine(parent.asHtml());
    const named = (name: string) => parent.all().find((e) => e.className.split(' ').includes(name))!;
    return {
      parent,
      line,
      attack: (stepsLeft: number, fleet = FLEET, starbase = STARBASE) => {
        const raid = { fleet, starbase, stepsLeft };
        line.show(raid);
        return raid;
      },
      update: (steps: number) => { for (let i = 0; i < steps; i++) line.update(); },
      shown: () => named('raid-line').visibleText().trim(),
      colour: () => named('raid-line').style.color,
      /** What a screen reader says */
      news: () => named('raid-news').textContent,
    };
  }

  it('is not there without one', () => {
    const { line, shown, news, update } = setUp();
    line.show(null);
    update(1);
    expect([shown(), news()]).toEqual(['', '']);
  });

  it.each([
    [5400, '1:30'], [5341, '1:30'], [5340, '1:29'], [3601, '1:01'], [3600, '1:00'], [3540, '0:59'], [961, '0:17'], [901, '0:16'],
  ])('names both sectors and, at %i steps, the time %s', (steps, time) => {
    const { attack, shown } = setUp();
    attack(steps);
    expect(shown()).toBe(`${ATTACK}   ${time}`);
  });

  it('follows the raid, which changes in place', () => {
    const { attack, update, shown } = setUp();
    const raid = attack(5400);
    raid.stepsLeft = 5340;
    update(1);
    expect(shown()).toBe(`${ATTACK}   1:29`);
  });

  it('is red from 0:15 on, with a sign for those who do not see that', () => {
    const { attack, update, shown, colour } = setUp();
    const raid = attack(901);
    const before = colour();
    raid.stepsLeft = 900;
    update(1);
    expect(shown()).toBe(`${ATTACK}   ! 0:15`);
    expect(colour()).not.toBe(before);
    raid.stepsLeft = 1;
    update(1);
    expect(shown()).toBe(`${ATTACK}   ! 0:01`);
    expect(colour()).toBe('#f33');
  });

  it.each([
    ['saved', 'STARBASE GAMMA 7 IS SAFE'], ['lost', 'STARBASE GAMMA 7 DESTROYED'],
  ] as const)('tells for 240 steps that the starbase is %s', (result, text) => {
    const { line, attack, update, shown, news } = setUp();
    attack(100);
    line.tell(result, STARBASE);
    line.show(null); // As in every step without an attack
    expect([shown(), news()]).toEqual([text, text]);
    update(239);
    expect(shown()).toBe(text);
    update(1);
    expect([shown(), news()]).toEqual(['', '']);
  });

  it('gives a new attack the place of a result, for as long as it takes', () => {
    const { line, attack, update, shown } = setUp();
    line.tell('saved', STARBASE);
    update(100);
    attack(5400, 1, 0);
    update(300);
    expect(shown()).toBe('STARBASE ALPHA 1 UNDER ATTACK FROM ALPHA 2   1:30');
  });

  it('goes without a result if the raid ends without one', () => {
    const { line, attack, shown, news } = setUp();
    attack(5400);
    line.show(null);
    expect([shown(), news()]).toEqual(['', '']);
  });

  it('tells a screen reader of the start once, and not of every second', () => {
    const { attack, line, update, news } = setUp();
    const raid = attack(5400);
    expect(news()).toBe(`${ATTACK}, 1:30 LEFT`);
    raid.stepsLeft = 600;
    line.show(raid);
    update(1);
    expect(news()).toBe(`${ATTACK}, 1:30 LEFT`);
  });

  it('is hidden while covered, and there again afterwards', () => {
    const { line, attack, shown } = setUp();
    line.covered = true;
    attack(5400);
    expect(shown()).toBe('');
    line.covered = false;
    expect(shown()).toContain(ATTACK);
  });

  it('is empty after clear(), whether it told of an attack or a result', () => {
    const { line, attack, shown, news } = setUp();
    attack(5400);
    line.clear();
    expect([shown(), news()]).toEqual(['', '']);
    line.tell('lost', STARBASE);
    line.clear();
    expect([shown(), news()]).toEqual(['', '']);
  });

  it('touches the page only when something shown has changed, because it is called in every step', () => {
    const { parent, attack, line, update } = setUp();
    const raid = attack(5400);
    const writes: string[] = [];
    const watched = parent.all().filter((e) => e !== parent);
    for (const element of watched) {
      element.style = new Proxy(element.style, { set: (style, name, value) => { writes.push(String(name)); return Reflect.set(style, name, value); } });
      for (const name of ['className', 'textContent'] as const) {
        let value = element[name];
        Object.defineProperty(element, name, { get: () => value, set: (now: string) => { writes.push(name); value = now; } });
      }
    }
    for (raid.stepsLeft = 5399; raid.stepsLeft > 5340; raid.stepsLeft--) {
      line.show(raid);
      update(1);
    }
    expect(writes).toEqual([]);
    update(1);
    expect(writes).toContain('textContent');
  });

  it('does not make the page higher with the words for a screen reader', () => {
    const { parent } = setUp();
    const news = parent.all().find((e) => e.className === 'raid-news')!;
    expect(news.style).toMatchObject({ position: 'absolute', top: '0', left: '0' });
  });

  it('leaves nothing on the page', () => {
    const { line, parent } = setUp();
    line.show({ fleet: FLEET, starbase: STARBASE, stepsLeft: 1 } satisfies Raid);
    line.dispose();
    expect(parent.children).toEqual([]);
  });
});
