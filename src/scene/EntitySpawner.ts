/**
 * Spawns entities when entering a new sector.
 * Ported from ZylonGameViewController.populateSector() lines 377-428.
 *
 * Coordinates with CombatManager to spawn enemies/starbase
 * based on the current sector's type from the GalaxyMapModel.
 */

import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { SectorGrid } from '@/galaxy/SectorGrid';
import { CombatManager } from '@/combat/CombatManager';
import { ZylonShip } from '@/entities/ZylonShip';
import { SectorGridType } from '@/core/types';
import { GameClock } from '@/core/GameClock';

/** What the player sees and hears of a repair */
interface RepairEvents {
  /** Type this in the lower third, or show nothing if it is empty. Returns how to take it away, but not a newer message */
  onMessage(text: string): () => void;
  onBeam(on: boolean): void;
  onRepaired(): void;
}

/** Seconds after the starbase appears. iOS: populateSector() */
const STANDBY = 2;
const BEAM = 3.25;
const REPAIRED = 8;
/** The last message stays so long */
const READING = 4;

export class EntitySpawner {
  private combatManager: CombatManager;
  /** From the arrival at a starbase until the ship is repaired */
  private repairing = false;

  constructor(combatManager: CombatManager, private readonly clock: GameClock, private readonly events: RepairEvents) {
    this.combatManager = combatManager;
  }

  /**
   * Populate the current sector based on galaxy model data.
   * Sets ship speed and spawns appropriate entities.
   */
  populateSector(ship: ZylonShip, galaxy: GalaxyMapModel): void {
    const sectorIndex = ship.currentSectorNumber;
    if (sectorIndex < 0 || sectorIndex >= galaxy.map.length) return;

    const sector = galaxy.map[sectorIndex];

    // Clear any existing entities from previous sector
    this.combatManager.clearSector();

    switch (sector.sectorType) {
      case SectorGridType.Starbase:
        this.spawnStarbaseSector(ship);
        break;
      case SectorGridType.Enemy:
      case SectorGridType.Enemy2:
      case SectorGridType.Enemy3:
        this.spawnEnemySector(ship, sector);
        break;
      case SectorGridType.Empty:
      default:
        ship.currentSpeed = 3;
        break;
    }
  }

  /** The ship warps away, or the game ends: nothing that was planned here happens any more */
  leaveSector(): void {
    this.clock.cancelSector();
    this.repairing = false;
    this.events.onMessage('');
    this.events.onBeam(false);
  }

  /**
   * The starbase is gone. Returns whether that aborted a repair. iOS says so only when the repair
   * should have ended, and repairs the ship all the same.
   */
  loseStation(): boolean {
    const aborted = this.repairing;
    this.leaveSector();
    if (aborted) this.showLast('Repairs aborted');
    return aborted;
  }

  private spawnStarbaseSector(ship: ZylonShip): void {
    ship.currentSpeed = 0;
    this.combatManager.spawnStation();

    this.repairing = true;
    this.clock.after(STANDBY, () => this.events.onMessage('Standby for repairs'), 'sector');
    this.clock.after(BEAM, () => this.events.onBeam(true), 'sector');
    this.clock.after(REPAIRED, () => {
      this.repairing = false;
      ship.repair();
      this.events.onRepaired();
      this.showLast('Repairs completed');
    }, 'sector');
  }

  private showLast(message: string): void {
    const takeAway = this.events.onMessage(message);
    this.clock.after(READING, () => {
      takeAway();
      this.events.onBeam(false);
    }, 'sector');
  }

  private spawnEnemySector(ship: ZylonShip, sector: SectorGrid): void {
    ship.currentSpeed = 2;
    if (sector.enemyTypes && sector.enemyTypes.length > 0) {
      this.combatManager.spawnEnemies(sector.enemyTypes);
      this.combatManager.setEnemyCount(sector.enemyTypes.length);
    }
  }
}
