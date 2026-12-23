/**
 * Test hook for the UAT suite: `window.__uat`.
 *
 * main.ts loads it only on the dev server and only with `?uat` in the address, so no build contains it.
 * It reads the game and arranges situations. It must never do anything a player's action should do,
 * or the suite would test the hook instead of the game.
 */

import { EngineStore } from '@babylonjs/core/Engines/engineStore';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Game } from '@/Game';
import { ManeuverType } from '@/entities/HumonShip';
import { GameClock } from '@/core/GameClock';
import { ModelLibrary } from '@/models/ModelLibrary';
import type { SectorGrid } from '@/galaxy/SectorGrid';
import { SectorGridType, ShipType, TorpType } from '@/core/types';
import type { ScreenName } from '@/core/ScreenManager';

interface UatSources {
  screen(): ScreenName | null;
  game(): Game | null;
}

type Xyz = [number, number, number];
export type SectorSetup = 'empty' | 'starbase' | ShipType[];

/** The fields of Game that the hook uses. They are private, and only this file may look past that */
interface GameParts {
  ship: import('@/entities/ZylonShip').ZylonShip;
  galaxyModel: import('@/galaxy/GalaxyMapModel').GalaxyMapModel;
  combatManager: {
    enemies: import('@/entities/HumonShip').HumonShip[];
    station: TransformNode | null;
    torpedoPool: import('@/combat/TorpedoPool').TorpedoPool;
    isLockedOn(enemy: import('@/entities/HumonShip').HumonShip): boolean;
  };
  sectorObjects: import('@/scene/SectorObjectsNode').SectorObjectsNode;
  viewModeManager: import('@/ui/ViewModeManager').ViewModeManager;
  scannerDisplay: { targets: unknown[]; isVisible: boolean };
  starfieldManager: { stars: TransformNode[] };
  clock: import('@/core/GameClock').GameClock;
  raids: import('@/galaxy/FleetRaids').FleetRaids;
  gameOver: boolean;
  paused: boolean;
  ctx: { scene: import('@babylonjs/core/scene').Scene };
}

const ENEMY_TIERS = [SectorGridType.Enemy, SectorGridType.Enemy2, SectorGridType.Enemy3];

/** Where a node really is, as the player sees it: x and y as in the scene, negative z is ahead */
function worldPosition(node: TransformNode): Xyz {
  node.computeWorldMatrix(true);
  const p = node.getAbsolutePosition();
  return [p.x, p.y, p.z];
}

function setSector(sector: SectorGrid, setup: SectorSetup): void {
  if (setup === 'empty' || setup === 'starbase') {
    sector.sectorType = setup === 'empty' ? SectorGridType.Empty : SectorGridType.Starbase;
    sector.numberOfSectorObjects = setup === 'empty' ? 0 : 1;
    sector.enemyTypes = null;
  } else {
    sector.sectorType = ENEMY_TIERS[Math.max(...setup)];
    sector.numberOfSectorObjects = setup.length;
    sector.enemyTypes = [...setup];
  }
}

export type UatHook = ReturnType<typeof installUatHook>;

export function installUatHook(sources: UatSources) {
  /** null while there is no game, or while it still loads its sounds */
  const parts = (): GameParts | null => {
    const game = sources.game() as unknown as GameParts | null;
    return game?.scannerDisplay && game.viewModeManager ? game : null;
  };
  const need = (): GameParts => {
    const game = parts();
    if (!game) throw new Error('No game is running');
    return game;
  };

  const hook = {
    /** Everything a journey may judge, in plain values */
    snapshot() {
      const game = parts();
      if (!game) return { screen: sources.screen(), playing: false as const };
      const { ship, galaxyModel, combatManager, sectorObjects, ctx } = game;
      return {
        screen: sources.screen(),
        playing: true as const,
        gameOver: game.gameOver,
        paused: game.paused,
        view: game.viewModeManager.currentMode,
        energy: ship.energyStore,
        shieldsUp: ship.shieldsAreUp,
        shieldStrength: ship.shieldStrength,
        speed: ship.currentSpeed,
        godMode: ship.godMode,
        warping: ship.isCurrentlyInWarp,
        sector: ship.currentSectorNumber,
        target: ship.targetSectorNumber,
        systems: { ...ship.shipSystems },
        rotation: sectorObjects.node.rotationQuaternion!.asArray(),
        enemies: combatManager.enemies.map((e) => ({
          type: e.shipType, position: worldPosition(e), detailed: ModelLibrary.isShownBy(e), lockedOn: combatManager.isLockedOn(e),
        })),
        station: combatManager.station && worldPosition(combatManager.station),
        /** Do the ships and the station have the detailed shapes of iOS, or the simple ones? */
        stationDetailed: combatManager.station && ModelLibrary.isShownBy(combatManager.station),
        modelsLoaded: ModelLibrary.loaded(ctx.scene),
        torpedoes: combatManager.torpedoPool.activeTorpedoes.map((t) => ({
          owner: t.torpType === TorpType.Zylon ? 'player' : 'enemy',
          position: worldPosition(t),
        })),
        scannerBlips: game.scannerDisplay.targets.length,
        /** Names of the particle effects now in the scene */
        effects: ctx.scene.particleSystems.map((p) => p.name),
        /** The scene node that shows the starbase repairing the ship. iOS gives it this name */
        repairBeam: ctx.scene.getNodeByName('repairBeam') !== null,
        stars: game.starfieldManager.stars.slice(0, 30).map(worldPosition),
        /** Size of the picture being drawn, in pixels */
        picture: [ctx.scene.getEngine().getRenderWidth(), ctx.scene.getEngine().getRenderHeight()],
        galaxy: galaxyModel.map.map((s) => ({
          type: s.sectorType, ships: s.numberOfSectorObjects, enemyTypes: s.enemyTypes && [...s.enemyTypes],
        })),
        /** Seconds until the starbase falls, or null before the attack */
        raids: game.raids.raids.map(({ fleet, starbase, stepsLeft }) => ({
          fleet, starbase, secondsLeft: stepsLeft === null ? null : stepsLeft * GameClock.STEP,
        })),
      };
    },

    /** Engines of Babylon.js that have not ended. One for each game */
    engines(): number {
      return EngineStore.Instances.length;
    },

    /** Steps of 1/60 s played so far, or null while none are played: without a game, or paused */
    steps(): number | null {
      const clock = parts()?.clock;
      return clock && !clock.paused ? clock.steps : null;
    },

    /**
     * Draw nothing until this is called with true. The game goes on as usual: only the picture waits.
     * Drawing in software is what takes the time in a test run.
     */
    draw(on: boolean): void {
      const scene = parts()?.ctx.scene as { render?: unknown } | undefined;
      if (!scene) return;
      if (on) delete scene.render; // Back to the method of the class
      else scene.render = () => {};
    },

    /** Ship fields by name, for example { energyStore: 40, shieldStrength: 5 } */
    setShip(fields: Record<string, unknown>): void {
      const { ship } = need();
      for (const [name, value] of Object.entries(fields)) {
        if (!(name in ship)) throw new Error(`The ship has no field '${name}'`);
        Object.assign(ship, { [name]: value });
      }
    },

    /** Replace the whole galaxy. Sectors that are not named become empty. From now on no raid begins by itself */
    setGalaxy(sectors: Record<number, SectorSetup>): void {
      const { galaxyModel, raids } = need();
      raids.clear();
      raids.automatic = false;
      galaxyModel.map.forEach((sector, i) => setSector(sector, sectors[i] ?? 'empty'));
      galaxyModel.initialNumberOfOccupiedSectors = galaxyModel.currentNumberOfOccupiedSectors;
    },

    /** Send the fleet in one sector to the starbase in another. It moves and attacks at the pace of the game */
    beginRaid(fleet: number, starbase: number): void {
      need().raids.begin(fleet, starbase);
    },

    /**
     * Put an enemy where the player would see it at this place. It no longer flies or shoots by itself,
     * but the speed of the ship still brings it closer.
     * Collisions, drawing and scanner stay the game's own.
     */
    holdEnemy(index: number, position: Xyz): void {
      const { combatManager, sectorObjects } = need();
      const enemy = combatManager.enemies[index];
      if (!enemy) throw new Error(`There is no enemy ${index}`);
      enemy.position = sectorObjects.toLocal(Vector3.FromArray(position));
      enemy.scaling = Vector3.One();
      enemy.currentManeuverType = ManeuverType.FullStop;
      enemy.maneuver = () => false;
    },

    /** Let an enemy that holdEnemy stopped fire on the next frame, once */
    orderEnemyToFire(index: number): void {
      const enemy = need().combatManager.enemies[index];
      if (!enemy) throw new Error(`There is no enemy ${index}`);
      enemy.maneuver = () => {
        enemy.maneuver = () => false;
        return true;
      };
    },
  };

  (window as unknown as { __uat: typeof hook }).__uat = hook;
  return hook;
}
