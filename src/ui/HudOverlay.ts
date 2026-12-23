/**
 * Heads-up display overlay showing energy, shields, speed, sector info,
 * crosshairs, and shield flash effect.
 * Ported from HUD.swift and ZylonGameViewController HUD elements.
 */

import { type FlashLimit, prefersReducedMotion } from '@/ui/FlashLimit';
import { sectorQuadrant, sectorQuadrantNumber } from '@/galaxy/SectorGrid';

/** Opacity of the shield tint, normally and at the peaks of a flash */
const SHIELD_ALPHA = 0.14;
const SHIELD_FLASH_ALPHA = 0.6;
/** For players who want less motion: one change, not so bright, and each way takes this long */
const SOFT_FLASH_ALPHA = 0.35;
const SOFT_FLASH_MS = 400;

const shieldColour = (alpha: number) => `rgba(0, 80, 255, ${alpha})`;

export class HudOverlay {
  private container: HTMLDivElement;
  private energyLabel: HTMLSpanElement;
  private shieldLabel: HTMLSpanElement;
  private speedLabel: HTMLSpanElement;
  private sectorLabel: HTMLSpanElement;
  private targetLabel: HTMLSpanElement;
  private warpIndicator: HTMLSpanElement;
  /** A small diamond at the end of the line. It is there only in god mode */
  private godModeMark: HTMLSpanElement;
  private enemyIndicator: HTMLSpanElement;
  private crosshairs: HTMLDivElement;
  private shieldOverlay: HTMLDivElement;
  private shieldsUp = false;
  /** False while the galactic map is open */
  private visible = true;
  private _covered = false;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  /** The tint is at the peak of a flash */
  private flashIsLit = false;
  private mayFlash = true;

  constructor(parentElement: HTMLElement, private readonly flashLimit: FlashLimit) {
    // Blue tint over the full screen while the shields are up
    this.shieldOverlay = document.createElement('div');
    this.shieldOverlay.className = 'shield-tint';
    Object.assign(this.shieldOverlay.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      display: 'none',
      background: shieldColour(SHIELD_ALPHA),
      pointerEvents: 'none',
      zIndex: '15',
    });
    parentElement.appendChild(this.shieldOverlay);

    // Crosshairs overlay (centered)
    this.crosshairs = document.createElement('div');
    this.crosshairs.className = 'crosshairs';
    Object.assign(this.crosshairs.style, {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: '40px',
      height: '40px',
      pointerEvents: 'none',
      zIndex: '18',
    });
    // Draw crosshairs with CSS borders
    const hLine = document.createElement('div');
    Object.assign(hLine.style, {
      position: 'absolute',
      top: '50%',
      left: '0',
      width: '100%',
      height: '1px',
      background: '#0f0',
      opacity: '0.6',
    });
    const vLine = document.createElement('div');
    Object.assign(vLine.style, {
      position: 'absolute',
      left: '50%',
      top: '0',
      width: '1px',
      height: '100%',
      background: '#0f0',
      opacity: '0.6',
    });
    this.crosshairs.appendChild(hLine);
    this.crosshairs.appendChild(vLine);
    parentElement.appendChild(this.crosshairs);

    // Bottom status bar
    this.container = document.createElement('div');
    this.container.className = 'hud-overlay';
    Object.assign(this.container.style, {
      position: 'absolute',
      bottom: '0',
      left: '0',
      width: '100%',
      display: 'flex',
      justifyContent: 'space-between',
      padding: '8px calc(16px + var(--safe-right)) calc(8px + var(--safe-bottom)) calc(16px + var(--safe-left))',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: '13px',
      pointerEvents: 'none',
      zIndex: '20',
      background: 'linear-gradient(transparent, rgba(0,0,0,0.6))',
      boxSizing: 'border-box',
    });

    this.energyLabel = this.createLabel('E:10000');
    this.shieldLabel = this.createLabel('S:100');
    this.speedLabel = this.createLabel('SPD:0');
    this.sectorLabel = this.createLabel('SEC:--');
    this.targetLabel = this.createLabel('TGT:--');
    this.warpIndicator = this.createLabel('');
    this.warpIndicator.style.color = '#f33';

    this.container.appendChild(this.energyLabel);
    this.container.appendChild(this.shieldLabel);
    this.container.appendChild(this.speedLabel);
    this.container.appendChild(this.sectorLabel);
    this.container.appendChild(this.targetLabel);
    this.container.appendChild(this.warpIndicator);

    parentElement.appendChild(this.container);

    this.godModeMark = document.createElement('span');
    this.godModeMark.className = 'hud-diamond';
    Object.assign(this.godModeMark.style, {
      alignSelf: 'center',
      width: '9px',
      height: '9px',
      border: '1px solid #fc0',
      boxSizing: 'border-box',
      transform: 'rotate(45deg)',
    });

    // Enemy indicator (below alert area)
    this.enemyIndicator = document.createElement('span');
    this.enemyIndicator.className = 'enemy-indicator';
    Object.assign(this.enemyIndicator.style, {
      position: 'absolute',
      top: 'calc(42px + var(--safe-top))',
      whiteSpace: 'nowrap',
      left: '50%',
      transform: 'translateX(-50%)',
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#0f0',
      pointerEvents: 'none',
      zIndex: '22',
    });
    parentElement.appendChild(this.enemyIndicator);
  }

  private createLabel(text: string): HTMLSpanElement {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  }

  update(
    energy: number,
    shields: number,
    speed: number,
    currentSector: number,
    targetSector: number,
    isWarping: boolean,
  ): void {
    // The last shot, warp or hit may cost more than was left
    this.energyLabel.textContent = `E:${Math.max(0, energy)}`;
    this.shieldLabel.textContent = `S:${Math.max(0, shields)}`;
    this.speedLabel.textContent = `SPD:${speed}`;

    const cQuad = sectorQuadrant(currentSector + 1);
    const cNum = sectorQuadrantNumber(currentSector + 1);
    this.sectorLabel.textContent = `SEC:${cQuad.charAt(0).toUpperCase()}${cNum}`;

    const tQuad = sectorQuadrant(targetSector + 1);
    const tNum = sectorQuadrantNumber(targetSector + 1);
    this.targetLabel.textContent = `TGT:${tQuad.charAt(0).toUpperCase()}${tNum}`;

    this.warpIndicator.textContent = isWarping ? 'WARP' : '';
  }

  setGodMode(on: boolean): void {
    if (on) this.container.appendChild(this.godModeMark);
    else this.godModeMark.remove();
  }

  /** Update enemy indicator text */
  updateEnemyIndicator(count: number): void {
    if (count > 0) {
      this.enemyIndicator.textContent = `ENEMIES IN RANGE: ${count}`;
      this.enemyIndicator.style.color = '#f33';
    } else {
      this.enemyIndicator.textContent = 'SECTOR CLEARED';
      this.enemyIndicator.style.color = '#0f0';
    }
  }

  /** Tint the view while the shields are up */
  setShields(up: boolean): void {
    this.shieldsUp = up;
    this.updateShieldTint();
  }

  private get tintIsShown(): boolean {
    return this.shieldsUp && this.visible && !this._covered;
  }

  private updateShieldTint(): void {
    this.shieldOverlay.style.display = this.tintIsShown ? 'block' : 'none';
    // Or the rest of a flash would appear with the tint
    if (!this.tintIsShown) this.stopShieldFlash();
  }

  /**
   * Two rapid flashes, ported from HUD.swift shieldFlash(). They change only the colour, so
   * lowered or destroyed shields stay invisible. A hit during a flash starts it again.
   * Under fire some flashes are left out, see FlashLimit. One that nobody would see does not count there.
   */
  shieldFlash(): void {
    if (!this.mayFlash || !this.tintIsShown) return;
    clearTimeout(this.flashTimer);
    const soft = prefersReducedMotion();
    this.shieldOverlay.style.transition = soft ? `background-color ${SOFT_FLASH_MS / 1000}s ease-in-out` : '';
    this.light(soft ? 1 : 2, soft);
  }

  private light(times: number, soft: boolean): void {
    // One that is lit already only lasts longer
    if (!this.flashIsLit && this.flashLimit.begin() > 0) return;
    const halfAFlash = () => (soft ? SOFT_FLASH_MS : 50 + Math.random() * 50);
    this.setFlash(soft ? SOFT_FLASH_ALPHA : SHIELD_FLASH_ALPHA);
    this.flashTimer = setTimeout(() => {
      this.setFlash(null);
      if (times > 1) this.flashTimer = setTimeout(() => this.light(times - 1, soft), halfAFlash());
    }, halfAFlash());
  }

  /** null is the normal tint */
  private setFlash(alpha: number | null): void {
    this.flashIsLit = alpha !== null;
    this.shieldOverlay.style.background = shieldColour(alpha ?? SHIELD_ALPHA);
  }

  /** The final flash is next. No shield flashes from now on */
  endShieldFlash(): void {
    this.mayFlash = false;
    this.stopShieldFlash();
  }

  private stopShieldFlash(): void {
    clearTimeout(this.flashTimer);
    this.setFlash(null);
  }

  show(): void {
    this.visible = true;
    this.updateVisibility();
  }

  hide(): void {
    this.visible = false;
    this.updateVisibility();
  }

  /** The object viewer is open: nothing of the HUD is shown. Afterwards it is as before */
  set covered(covered: boolean) {
    this._covered = covered;
    this.updateVisibility();
  }

  private updateVisibility(): void {
    const shown = this.visible && !this._covered;
    this.container.style.display = shown ? 'flex' : 'none';
    this.crosshairs.style.display = shown ? 'block' : 'none';
    this.enemyIndicator.style.display = this._covered ? 'none' : 'block'; // Also there behind the map
    this.updateShieldTint();
  }

  dispose(): void {
    clearTimeout(this.flashTimer);
    this.container.remove();
    this.crosshairs.remove();
    this.shieldOverlay.remove();
    this.enemyIndicator.remove();
  }
}
