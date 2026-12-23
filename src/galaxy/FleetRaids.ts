/**
 * Raids of enemy fleets on starbases: a fleet sets out, moves sector by sector, and attacks from the
 * next sector. If nobody destroys it before the countdown ends, the starbase falls.
 *
 * All rules are here, and nothing of the screen. Time is counted in calls of update(), one for each
 * step of the GameClock.
 */

import { GameClock } from '@/core/GameClock';
import { SectorGridType } from '@/core/types';
import type { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';

export interface Raid {
  /** Sector of the fleet now */
  readonly fleet: number;
  readonly starbase: number;
  /** Steps until the starbase falls, or null before the attack */
  readonly stepsLeft: number | null;
}

export interface RaidEvents {
  /** A raid began, moved, attacked or ended, so a map that shows them is out of date. Once per step, after the others */
  onChanged(): void;
  onAttack(raid: Raid): void;
  /** The attack is over and the starbase stands */
  onSaved(raid: Raid): void;
  /** The galaxy has lost it already */
  onLost(raid: Raid): void;
}

/** Sectors that no fleet leaves or enters: that of the player, and the destination of a warp */
export type PlayerSectors = readonly number[];

interface Pace {
  /** Seconds between two moves of a fleet, and between two raids */
  interval: number;
  /** Seconds of the countdown for each ship, on top of COUNTDOWN */
  perShip: number;
  /** Seconds after an attack without another one */
  quiet: number;
  raidsAtOnce: number;
}

/** By difficulty. To tune the raids, change these */
const PACE: Record<number, Pace> = {
  1: { interval: 4800 / 60, perShip: 15, quiet: 120, raidsAtOnce: 1 },
  2: { interval: 2400 / 60, perShip: 15, quiet: 100, raidsAtOnce: 1 },
  3: { interval: 1600 / 60, perShip: 12, quiet: 80, raidsAtOnce: 2 },
  4: { interval: 1200 / 60, perShip: 10, quiet: 60, raidsAtOnce: 2 },
  5: { interval: 960 / 60, perShip: 10, quiet: 45, raidsAtOnce: 3 },
};
/** Seconds that the player needs to get there, and some to fight */
const COUNTDOWN = 45;
const MOST_SHIPS = 4;
/** A raid from here arrives neither at once nor after the player has forgotten it */
const BEST_DISTANCE = { min: 2, max: 4 };
const WAITS_BEFORE_GIVING_UP = 3;

const SECTORS = 128;
const SECTORS_PER_ROW = 16;

/** Up, left, right and down, so the lowest index comes first. The map does not wrap around */
const NEIGHBOURS: readonly (readonly number[])[] = Array.from({ length: SECTORS }, (_, sector) => {
  const column = sector % SECTORS_PER_ROW;
  return [
    ...(sector >= SECTORS_PER_ROW ? [sector - SECTORS_PER_ROW] : []),
    ...(column > 0 ? [sector - 1] : []),
    ...(column < SECTORS_PER_ROW - 1 ? [sector + 1] : []),
    ...(sector + SECTORS_PER_ROW < SECTORS ? [sector + SECTORS_PER_ROW] : []),
  ];
});

const inSteps = (seconds: number) => Math.round(seconds / GameClock.STEP);

interface ActiveRaid extends Raid {
  fleet: number;
  stepsLeft: number | null;
  /** The step in which the fleet moves, or tries to */
  nextMove: number;
  /** In a row, without a way */
  waits: number;
  /** Next to the starbase, and ready to attack as soon as no other attack or quiet time is in the way */
  ready: boolean;
}

export class FleetRaids {
  /** False: no raid begins by itself. The pace goes on, so after a change back one may begin in the next step. For the tests in the browser */
  automatic = true;
  private step = 0;
  /** Replaced and never changed, so that an event may end raids while a loop goes through them */
  private active: readonly ActiveRaid[] = [];
  private nextRaid: number;
  private quietUntil = 0;
  private changed = false;
  private readonly pace: Pace;
  private readonly interval: number;

  constructor(
    difficulty: number,
    private readonly galaxy: GalaxyMapModel,
    private readonly events: RaidEvents,
    private readonly random: () => number = Math.random,
  ) {
    this.pace = PACE[difficulty] ?? PACE[1]; // A stored setting may be damaged
    this.interval = inSteps(this.pace.interval);
    this.nextRaid = this.interval;
  }

  get raids(): readonly Raid[] {
    return this.active;
  }

  get attack(): Raid | null {
    return this.attacking() ?? null;
  }

  /**
   * Once in every step of the game. The order matters: a fleet destroyed just before the countdown
   * ends has saved the starbase, and nothing is both saved and lost.
   */
  update(player: PlayerSectors): void {
    this.step += 1;
    this.endWithoutFleetOrStarbase();
    this.countDown();
    this.move(player);
    if (this.automatic && this.step >= this.nextRaid && this.active.length < this.pace.raidsAtOnce) this.beginAny(player);
    this.reportChange();
  }

  /** Send this fleet to this starbase now, whatever the pace. For tests */
  begin(fleet: number, starbase: number): void {
    if (!this.shipsIn(fleet) || !this.isStarbase(starbase)) throw new Error(`No fleet in sector ${fleet} or no starbase in sector ${starbase}`);
    if (this.active.some((raid) => raid.fleet === fleet || raid.starbase === starbase)) {
      throw new Error(`Sector ${fleet} or ${starbase} has a raid already`);
    }
    this.add(fleet, starbase);
    this.reportChange();
  }

  /** Forget all raids and the quiet time, without any event. For tests, and never within an event: update() would go on with the old raids */
  clear(): void {
    this.active = [];
    this.quietUntil = 0;
    this.nextRaid = this.step + this.interval;
    this.changed = false;
  }

  private endWithoutFleetOrStarbase(): void {
    for (const raid of this.active) {
      const stands = this.isStarbase(raid.starbase);
      if (stands && this.shipsIn(raid.fleet)) continue;
      this.end(raid);
      if (stands && raid.stepsLeft !== null) this.events.onSaved(raid);
    }
  }

  private countDown(): void {
    const raid = this.attacking();
    if (!raid) return;
    raid.stepsLeft -= 1;
    if (raid.stepsLeft > 0) return;
    this.galaxy.clearSector(raid.starbase);
    this.end(raid);
    // It still stands in god mode
    if (this.isStarbase(raid.starbase)) this.events.onSaved(raid);
    else this.events.onLost(raid);
  }

  private move(player: PlayerSectors): void {
    for (const raid of this.active) {
      if (!raid.ready && this.step >= raid.nextMove) this.moveOn(raid, player);
      if (raid.ready && !this.attacking() && this.step >= this.quietUntil) this.beginAttack(raid);
    }
  }

  private moveOn(raid: ActiveRaid, player: PlayerSectors): void {
    raid.nextMove = this.step + this.interval;
    if (!NEIGHBOURS[raid.starbase].includes(raid.fleet)) {
      const next = player.includes(raid.fleet) ? null : this.way(raid.fleet, this.movesTo(raid.starbase, player)).next;
      if (next === null) {
        this.wait(raid);
        return;
      }
      this.galaxy.moveFleet(raid.fleet, next);
      raid.fleet = next;
      raid.waits = 0;
      this.changed = true;
    }
    raid.ready = NEIGHBOURS[raid.starbase].includes(raid.fleet);
  }

  /** If only the player is in the way it waits as long as it takes */
  private wait(raid: ActiveRaid): void {
    if (this.way(raid.fleet, this.movesTo(raid.starbase, [])).next !== null) return;
    raid.waits += 1;
    if (raid.waits >= WAITS_BEFORE_GIVING_UP) this.end(raid);
  }

  private beginAttack(raid: ActiveRaid): void {
    raid.stepsLeft = inSteps(COUNTDOWN + this.shipsIn(raid.fleet) * this.pace.perShip);
    this.changed = true;
    this.events.onAttack(raid);
  }

  /** Without a fleet or a starbase the next try comes an interval later */
  private beginAny(player: PlayerSectors): void {
    this.nextRaid = this.step + this.interval;
    const candidates = this.candidates(player);
    const { min, max } = BEST_DISTANCE;
    const best = candidates.filter(({ moves }) => moves >= min && moves <= max);
    const farther = candidates.filter(({ moves }) => moves > max).sort((a, b) => a.moves - b.moves);
    // The one that takes longest, for there is little time as it is
    const nearer = candidates.filter(({ moves }) => moves < min).sort((a, b) => b.moves - a.moves);
    const chosen = best[Math.floor(this.random() * best.length)] ?? farther[0] ?? nearer[0];
    if (chosen) this.add(chosen.fleet, chosen.starbase);
  }

  /** Every fleet that could set out, with the nearest starbase that no other raid has */
  private candidates(player: PlayerSectors): { fleet: number; starbase: number; moves: number }[] {
    const starbases = this.galaxy.map.flatMap((_, starbase) =>
      this.isStarbase(starbase) && !this.active.some((raid) => raid.starbase === starbase)
        ? [{ starbase, movesTo: this.movesTo(starbase, player) }] : []);
    return this.galaxy.map.flatMap((_, fleet) => {
      const ships = this.shipsIn(fleet);
      if (ships === 0 || ships > MOST_SHIPS || player.includes(fleet) || this.active.some((raid) => raid.fleet === fleet)) return [];
      return starbases
        .map(({ starbase, movesTo }) => ({
          fleet, starbase, moves: NEIGHBOURS[starbase].includes(fleet) ? 0 : this.way(fleet, movesTo).moves,
        }))
        .filter(({ moves }) => moves < Infinity)
        .sort((a, b) => a.moves - b.moves)
        .slice(0, 1);
    });
  }

  /** From every free sector the number of moves to the nearest free one next to the starbase. Infinity: no way, or not free */
  private movesTo(starbase: number, player: PlayerSectors): number[] {
    const isFree = (sector: number) => this.galaxy.map[sector].sectorType === SectorGridType.Empty && !player.includes(sector);
    const moves = Array<number>(SECTORS).fill(Infinity);
    const reached = NEIGHBOURS[starbase].filter(isFree);
    for (const sector of reached) moves[sector] = 0;
    // Grows while the loop goes through it
    for (const sector of reached) {
      for (const next of NEIGHBOURS[sector]) {
        if (moves[next] < Infinity || !isFree(next)) continue;
        moves[next] = moves[sector] + 1;
        reached.push(next);
      }
    }
    return moves;
  }

  /** The first sector on the shortest way of a fleet that is not there yet, and the number of moves */
  private way(fleet: number, movesTo: readonly number[]): { next: number | null; moves: number } {
    let next: number | null = null;
    let moves = Infinity;
    for (const sector of NEIGHBOURS[fleet]) {
      if (movesTo[sector] + 1 >= moves) continue;
      next = sector;
      moves = movesTo[sector] + 1;
    }
    return { next, moves };
  }

  private add(fleet: number, starbase: number): void {
    this.active = [...this.active, {
      fleet, starbase, stepsLeft: null, nextMove: this.step + this.interval, waits: 0, ready: false,
    }];
    this.nextRaid = this.step + this.interval;
    this.changed = true;
  }

  private end(raid: ActiveRaid): void {
    this.active = this.active.filter((other) => other !== raid);
    this.nextRaid = this.step + this.interval;
    if (raid.stepsLeft !== null) this.quietUntil = this.step + inSteps(this.pace.quiet);
    this.changed = true;
  }

  private reportChange(): void {
    if (!this.changed) return;
    this.changed = false;
    this.events.onChanged();
  }

  private attacking(): (ActiveRaid & { stepsLeft: number }) | undefined {
    return this.active.find((raid): raid is ActiveRaid & { stepsLeft: number } => raid.stepsLeft !== null);
  }

  private isStarbase(sector: number): boolean {
    return this.galaxy.map[sector].sectorType === SectorGridType.Starbase;
  }

  private shipsIn(sector: number): number {
    return this.galaxy.map[sector].enemyTypes?.length ?? 0;
  }
}
