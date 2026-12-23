/**
 * One line about the attack on a starbase: which one, from where, and how long there still is. Afterwards how it ended.
 *
 * Unlike an alert it never blinks, and it stays over the open map, because that is where the player chooses the way.
 * layout.css puts it where nothing else is, in flight and over the map.
 */

import { GameClock } from '@/core/GameClock';
import type { Raid } from '@/galaxy/FleetRaids';
import { sectorLabel } from '@/galaxy/SectorGrid';

const STEPS_PER_SECOND = Math.round(1 / GameClock.STEP);
const RESULT_STEPS = 4 * STEPS_PER_SECOND;
/** Seconds that are left when it turns red */
const URGENT = 15;

const RUNNING = '#fc0';
const BAD = '#f33';
const GOOD = '#0f0';

const secondsLeft = ({ stepsLeft }: Raid) => Math.ceil((stepsLeft ?? 0) / STEPS_PER_SECOND);
const clockTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export class RaidLine {
  private readonly line: HTMLDivElement;
  /** Two parts, so that a narrow screen breaks the line between them */
  private readonly what: HTMLSpanElement;
  private readonly from: HTMLSpanElement;
  /** For screen readers: the start and the result, but not every second */
  private readonly news: HTMLDivElement;
  private attack: Raid | null = null;
  private result: { text: string; colour: string; stepsLeft: number } | null = null;
  private _covered = false;
  private _overMap = false;

  constructor(parent: HTMLElement) {
    this.line = document.createElement('div');
    Object.assign(this.line.style, {
      position: 'absolute',
      fontFamily: 'monospace',
      textAlign: 'center',
      pointerEvents: 'none',
      zIndex: '53', // Above the map and the help, below the object viewer and the word PAUSED
    });
    this.what = document.createElement('span');
    this.from = document.createElement('span');
    this.from.style.whiteSpace = 'pre'; // The gap before the time
    for (const part of [this.what, document.createTextNode(' '), this.from]) this.line.appendChild(part);
    parent.appendChild(this.line);

    this.news = document.createElement('div');
    this.news.className = 'raid-news';
    this.news.setAttribute('role', 'alert');
    Object.assign(this.news.style, {
      position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap',
    });
    parent.appendChild(this.news);
    this.draw();
  }

  /** The attack of the moment, or null. A result goes only for a new one. It may be called in every step */
  show(attack: Raid | null): void {
    if (attack === this.attack) return;
    this.attack = attack;
    this.result = null;
    this.news.textContent = attack ? `${this.whatOf(attack)} ${this.fromOf(attack)}, ${clockTime(secondsLeft(attack))} LEFT` : '';
    this.draw();
  }

  /** How the attack ended, for 4 seconds of the game */
  tell(result: 'saved' | 'lost', starbase: number): void {
    this.attack = null;
    this.result = {
      text: `STARBASE ${sectorLabel(starbase)} ${result === 'saved' ? 'IS SAFE' : 'DESTROYED'}`,
      colour: result === 'saved' ? GOOD : BAD,
      stepsLeft: RESULT_STEPS,
    };
    this.news.textContent = this.result.text;
    this.draw();
  }

  /** Call it in every step of the game */
  update(): void {
    if (this.result && --this.result.stepsLeft <= 0) this.clear();
    else if (this.attack) this.draw();
  }

  /** Nothing more to tell, as at the end of the game */
  clear(): void {
    this.attack = null;
    this.result = null;
    this.news.textContent = '';
    this.draw();
  }

  /** The object viewer is open */
  set covered(covered: boolean) {
    this._covered = covered;
    this.draw();
  }

  /** The map leaves other places free than the flight */
  set overMap(overMap: boolean) {
    this._overMap = overMap;
    this.draw();
  }

  private whatOf({ starbase }: Raid): string {
    return `STARBASE ${sectorLabel(starbase)} UNDER ATTACK`;
  }

  private fromOf({ fleet }: Raid): string {
    return `FROM ${sectorLabel(fleet)}`;
  }

  private draw(): void {
    const { attack, result } = this;
    const shown = (attack !== null || result !== null) && !this._covered;
    this.line.style.display = shown ? 'block' : 'none';
    this.line.className = `raid-line${shown ? ' shown' : ''}${this._overMap ? ' over-map' : ''}`;
    if (attack) {
      const seconds = secondsLeft(attack);
      const isUrgent = seconds <= URGENT;
      this.write(this.whatOf(attack), `${this.fromOf(attack)}   ${isUrgent ? '! ' : ''}${clockTime(seconds)}`, isUrgent ? BAD : RUNNING);
    } else {
      this.write(result?.text ?? '', '', result?.colour ?? RUNNING);
    }
  }

  /** Only what is new, because it is asked for in every step */
  private write(what: string, from: string, colour: string): void {
    if (this.what.textContent !== what) this.what.textContent = what;
    if (this.from.textContent !== from) this.from.textContent = from;
    this.line.style.color = colour;
  }

  dispose(): void {
    this.line.remove();
    this.news.remove();
  }
}
