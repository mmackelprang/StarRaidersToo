import { describe, it, expect } from 'vitest';
import { ViewMode } from '@/core/types';
import { Commands } from '@/input/Commands';

/** Commands on a plain ship. `log` receives every effect in order */
function setUp() {
  const log: string[] = [];
  const game = { over: false, paused: false, torpedoLeft: true, shields: 'up' as 'up' | 'down' | 'refused' };
  const ship = {
    currentSpeed: 2,
    isCurrentlyInWarp: false,
    currentSectorNumber: 64,
    targetSectorNumber: 68,
    toggleShields: () => {
      log.push('shields');
      return game.shields;
    },
  };
  const view = {
    currentMode: ViewMode.ForeView,
    toggleForeAft: () => {
      view.currentMode = view.currentMode === ViewMode.ForeView ? ViewMode.AftView : ViewMode.ForeView;
    },
  };
  const note = (name: string) => () => { log.push(name); };
  const commands = new Commands({
    ship,
    view,
    sounds: {
      beep: note('beep'),
      shieldsUp: note('shieldsUp'),
      shieldsDown: note('shieldsDown'),
      torpedoFail: note('torpedoFail'),
    },
    photonSounds: { play: note('photon'), playFail: note('photonFail') },
    isOver: () => game.over,
    isPaused: () => game.paused,
    fireTorpedo: () => {
      log.push('torpedo');
      return game.torpedoLeft;
    },
    toggleMap: () => {
      log.push('map');
      view.currentMode = view.currentMode === ViewMode.GalacticMap ? ViewMode.ForeView : ViewMode.GalacticMap;
    },
    moveTarget: (delta) => log.push(`move ${delta}`),
    showTarget: note('show target'),
    pause: (on) => {
      log.push(`pause ${on}`);
      game.paused = on;
    },
    toggleTactical: note('tactical'),
    startWarp: note('warp'),
  });
  return { commands, game, ship, view, log };
}

type Setup = ReturnType<typeof setUp>;

const situations: Record<string, (s: Setup) => void> = {
  'with the map open': ({ view }) => { view.currentMode = ViewMode.GalacticMap; },
  'during a warp': ({ ship }) => { ship.isCurrentlyInWarp = true; },
  'while paused': ({ game }) => { game.paused = true; },
  'after the end': ({ game }) => { game.over = true; },
};

describe('Commands in flight', () => {
  it.each([ViewMode.ForeView, ViewMode.AftView])('fires in the %s', (mode) => {
    const { commands, view, log } = setUp();
    view.currentMode = mode;
    commands.fire();
    expect(log).toEqual(['torpedo', 'photon']);
  });

  it('gives the failure sound when no torpedo is left', () => {
    const { commands, game, log } = setUp();
    game.torpedoLeft = false;
    commands.fire();
    expect(log).toEqual(['torpedo', 'photonFail']);
  });

  it('sets the speed from 0 to 9 and changes it by one', () => {
    const { commands, ship } = setUp();
    commands.setSpeed(8);
    expect(ship.currentSpeed).toBe(8);
    commands.changeSpeed(1);
    commands.changeSpeed(1);
    expect(ship.currentSpeed).toBe(9);
    commands.setSpeed(0);
    commands.changeSpeed(-1);
    expect(ship.currentSpeed).toBe(0);
    commands.setSpeed(12);
    expect(ship.currentSpeed).toBe(9);
  });

  it('beeps when the speed changes, but not when it stays', () => {
    const { commands, log } = setUp();
    commands.setSpeed(9);
    expect(log).toEqual(['beep']);
    commands.setSpeed(9);
    commands.changeSpeed(1);
    expect(log).toEqual(['beep']);
    commands.changeSpeed(-1);
    expect(log).toEqual(['beep', 'beep']);
  });

  it('a held key goes on changing the speed without more beeps', () => {
    const { commands, ship, log } = setUp();
    commands.changeSpeed(1);
    for (let i = 0; i < 3; i++) commands.changeSpeed(1, true);
    expect(ship.currentSpeed).toBe(6);
    expect(log).toEqual(['beep']);
  });

  it('looks behind and ahead again, with a beep', () => {
    const { commands, view, log } = setUp();
    commands.toggleView();
    expect(view.currentMode).toBe(ViewMode.AftView);
    commands.toggleView();
    expect(view.currentMode).toBe(ViewMode.ForeView);
    expect(log).toEqual(['beep', 'beep']);
  });

  it.each([['up', 'shieldsUp'], ['down', 'shieldsDown'], ['refused', 'torpedoFail']] as const)(
    'shields %s sound like %s', (result, sound) => {
      const { commands, game, log } = setUp();
      game.shields = result;
      commands.toggleShields();
      expect(log).toEqual(['shields', sound]);
    });

  it('neither moves the target nor warps while the map is closed', () => {
    const { commands, ship, log } = setUp();
    commands.moveTarget(1);
    commands.setTarget(5);
    commands.engageWarp();
    expect(log).toEqual([]);
    expect(ship.targetSectorNumber).toBe(68);
  });

  it('sets the target on the open map and shows it', () => {
    const { commands, ship, view, log } = setUp();
    view.currentMode = ViewMode.GalacticMap;
    commands.setTarget(5);
    expect(ship.targetSectorNumber).toBe(5);
    expect(log).toEqual(['show target']);
  });
});

describe('What is possible when', () => {
  it('everything in flight', () => {
    expect(setUp().commands.allowed).toEqual({ fly: true, map: true });
  });

  it.each(Object.keys(situations))('no flying %s: fire, speed and view do nothing', (situation) => {
    const setup = setUp();
    situations[situation](setup);
    const { commands, ship, view, log } = setup;
    const mode = view.currentMode;
    expect(commands.allowed.fly).toBe(false);
    commands.fire();
    commands.setSpeed(7);
    commands.changeSpeed(1);
    commands.toggleView();
    expect(log).toEqual([]);
    expect(ship.currentSpeed).toBe(2);
    expect(view.currentMode).toBe(mode);
  });

  it.each(['during a warp', 'while paused', 'after the end'])('no shields %s', (situation) => {
    const setup = setUp();
    situations[situation](setup);
    setup.commands.toggleShields();
    expect(setup.log).toEqual([]);
  });

  it.each(['while paused', 'after the end'])('no map, target, warp or tactical display %s', (situation) => {
    const setup = setUp();
    setup.view.currentMode = ViewMode.GalacticMap;
    situations[situation](setup);
    const { commands, ship, log } = setup;
    expect(commands.allowed.map).toBe(false);
    commands.toggleMap();
    commands.moveTarget(1);
    commands.setTarget(5);
    commands.engageWarp();
    commands.toggleTactical();
    expect(ship.targetSectorNumber).toBe(68);
    // A slider that was moved nevertheless goes back
    expect(log).toEqual(['show target']);
  });

  it('with the map open: shields, tactical display, target and warp, and toggleMap() closes it', () => {
    const { commands, view, log } = setUp();
    commands.toggleMap();
    expect(view.currentMode).toBe(ViewMode.GalacticMap);
    commands.toggleShields();
    commands.toggleTactical();
    commands.moveTarget(16);
    commands.engageWarp();
    commands.toggleMap();
    expect(view.currentMode).toBe(ViewMode.ForeView);
    expect(log).toEqual(['map', 'beep', 'shields', 'shieldsUp', 'tactical', 'beep', 'move 16', 'beep', 'warp', 'map', 'beep']);
  });

  it('refuses a warp to the own sector with the failure sound', () => {
    const { commands, ship, log } = setUp();
    commands.toggleMap();
    ship.targetSectorNumber = ship.currentSectorNumber;
    commands.engageWarp();
    expect(log.slice(2)).toEqual(['torpedoFail']);
  });

  it('during a warp the map opens, but a second warp and the tactical display are refused aloud', () => {
    const { commands, ship, log } = setUp();
    ship.isCurrentlyInWarp = true;
    commands.toggleMap();
    commands.engageWarp();
    commands.toggleTactical();
    expect(log).toEqual(['map', 'beep', 'torpedoFail', 'torpedoFail']);
  });
});

describe('Pause', () => {
  it('begins and ends with togglePause(), also during a warp and with the map open', () => {
    const { commands, ship, view, log } = setUp();
    ship.isCurrentlyInWarp = true;
    view.currentMode = ViewMode.GalacticMap;
    commands.togglePause();
    commands.togglePause();
    expect(log).toEqual(['pause true', 'pause false']);
  });

  it('pause() never ends one', () => {
    const { commands, log } = setUp();
    commands.pause();
    commands.pause();
    expect(log).toEqual(['pause true', 'pause true']);
  });

  it('is impossible after the end', () => {
    const { commands, game, log } = setUp();
    game.over = true;
    commands.togglePause();
    commands.pause();
    expect(log).toEqual([]);
  });
});
