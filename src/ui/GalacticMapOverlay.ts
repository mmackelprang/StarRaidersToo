/**
 * Galactic map overlay with quadrant buttons and sector selector.
 * Ported from ZylonGameViewController quadrant button actions (lines 530-620).
 *
 * 4 quadrant buttons (Alpha/Beta/Gamma/Delta) + All button, a sector slider (range depends on
 * selected quadrant), warp button, and the map itself: flat (ClassicMapRenderer) or in 3D (GalacticMap3D).
 * A player without keys also needs the shields here, as on iOS, and a way out. layout.css arranges it.
 */

import { KnownQuadrants } from '@/core/types';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { sectorQuadrant, sectorQuadrantNumber, QUADRANT_RANGES } from '@/galaxy/SectorGrid';
import { ClassicMapRenderer } from '@/ui/ClassicMapRenderer';
import { GalacticMap3D } from '@/ui/GalacticMap3D';
import { START_VIEW } from '@/ui/GalaxyDisc';
import { createGameButton } from '@/ui/GameButton';

/** The first time in every game. Afterwards the map opens as the player left it. iOS: threeDMode in GalaxyMapDisplay.swift */
const OPENS_IN_3D = true;

export interface GalacticMapCallbacks {
  onTargetChanged: (sectorIndex: number) => void;
  onWarpRequested: () => void;
  onQuadrantSelected: (quadrant: KnownQuadrants | null) => void;
  /** The player swapped the flat map and the one in 3D */
  onDimensionChanged: () => void;
  onShields: () => void;
  onClose: () => void;
  /** False while the game is paused or over */
  mayChoose: () => boolean;
}

export class GalacticMapOverlay {
  private overlay: HTMLDivElement;
  private mapContainer: HTMLDivElement;
  private classicMap: ClassicMapRenderer;
  /** Exists only while the map is open in 3D */
  private map3D: GalacticMap3D | null = null;
  private readonly view3D = { ...START_VIEW };
  private is3D = OPENS_IN_3D;
  private isOpen = false;
  /** What updateDisplay() showed last, for a 3D map that is made later */
  private shown: { galaxy: GalaxyMapModel; ship: number; target: number } | null = null;
  private dimensionButton: HTMLButtonElement;
  private sectorSlider: HTMLInputElement;
  private targetLabel: HTMLSpanElement;
  private callbacks: GalacticMapCallbacks;

  constructor(parentElement: HTMLElement, callbacks: GalacticMapCallbacks) {
    this.callbacks = callbacks;

    this.overlay = document.createElement('div');
    this.overlay.className = 'galactic-map-overlay';
    Object.assign(this.overlay.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      boxSizing: 'border-box',
      display: 'none',
      gap: '8px',
      padding: 'calc(8px + var(--safe-top)) calc(10px + var(--safe-right)) calc(8px + var(--safe-bottom)) calc(10px + var(--safe-left))',
      background: 'rgba(0, 0, 0, 0.85)',
      color: '#0f0',
      fontFamily: 'monospace',
      zIndex: '50',
    });

    // Top left stays free for PAUSE, and the middle for the word PAUSED
    const closeButton = this.addButton(this.overlay, 'CLOSE', () => this.callbacks.onClose());
    Object.assign(closeButton.style, { gridArea: 'close', justifySelf: 'end', width: '74px', fontSize: '14px' });

    const panel = document.createElement('div');
    panel.className = 'galactic-map-panel';
    panel.style.gridArea = 'panel';

    this.targetLabel = document.createElement('span');
    this.targetLabel.className = 'galactic-map-target wide';
    Object.assign(this.targetLabel.style, { fontSize: '14px', textAlign: 'center' });
    panel.appendChild(this.targetLabel);

    for (const quadrant of [KnownQuadrants.Alpha, KnownQuadrants.Beta, KnownQuadrants.Gamma, KnownQuadrants.Delta]) {
      this.addButton(panel, quadrant.toUpperCase(), () => this.selectQuadrant(quadrant));
    }
    this.addButton(panel, 'ALL', () => this.selectQuadrant(null));
    this.dimensionButton = this.addButton(panel, '', () => this.swapDimension());
    this.addButton(panel, 'SHIELDS', () => this.callbacks.onShields());
    this.addButton(panel, 'ENGAGE WARP', () => this.callbacks.onWarpRequested(), '#f33', '#220000');
    this.overlay.appendChild(panel);

    // The map, flat or in 3D
    this.mapContainer = document.createElement('div');
    this.mapContainer.className = 'galactic-map-view';
    Object.assign(this.mapContainer.style, { gridArea: 'map', position: 'relative' });
    this.classicMap = new ClassicMapRenderer(this.mapContainer);
    this.overlay.appendChild(this.mapContainer);

    // Wire cell click → target selection
    this.classicMap.setCellClickHandler((index) => this.setTargetSector(index));

    // Sector slider
    this.sectorSlider = document.createElement('input');
    this.sectorSlider.type = 'range';
    this.sectorSlider.min = '0';
    this.sectorSlider.max = '127';
    this.sectorSlider.value = '68';
    this.sectorSlider.setAttribute('aria-label', 'Target sector');
    Object.assign(this.sectorSlider.style, { gridArea: 'slider', width: '100%', height: '44px', margin: '0', accentColor: '#0a0' });
    this.sectorSlider.addEventListener('input', () => {
      const idx = parseInt(this.sectorSlider.value, 10);
      this.callbacks.onTargetChanged(idx);
    });
    // The game moves the target by the arrow keys, so the slider must not do it too. With Alt or Cmd, left and right are
    // those of the browser: back and forward
    this.sectorSlider.addEventListener('keydown', (e) => {
      const isHistory = (e.altKey || e.metaKey) && ['ArrowLeft', 'ArrowRight'].includes(e.code);
      if (e.code.startsWith('Arrow') && !isHistory) e.preventDefault();
    });
    this.overlay.appendChild(this.sectorSlider);

    this.showDimension();
    parentElement.appendChild(this.overlay);
  }

  private addButton(parent: HTMLElement, text: string, onClick: () => void, colour?: string, background?: string): HTMLButtonElement {
    const button = createGameButton(text, colour, background);
    button.addEventListener('click', onClick);
    parent.appendChild(button);
    return button;
  }

  private selectQuadrant(quadrant: KnownQuadrants | null): void {
    if (!this.callbacks.mayChoose()) return;
    this.showQuadrant(quadrant);

    if (quadrant) {
      const range = QUADRANT_RANGES[quadrant];
      // The middle, as alpha() to delta() in ZylonGameViewController.swift: 16, 48, 80 and 112
      const mid = Math.ceil((range.min + range.max) / 2);
      this.sectorSlider.value = String(mid);
      this.callbacks.onTargetChanged(mid);
    }

    this.callbacks.onQuadrantSelected(quadrant);
  }

  /** Limit slider and map to a quadrant, or to none */
  private showQuadrant(quadrant: KnownQuadrants | null): void {
    const { min, max } = quadrant ? QUADRANT_RANGES[quadrant] : { min: 0, max: 127 };
    this.sectorSlider.min = String(min);
    this.sectorSlider.max = String(max);
    this.classicMap.setAvailable(min, max);
  }

  /** iOS: DToggle() */
  private swapDimension(): void {
    if (!this.callbacks.mayChoose()) return;
    this.is3D = !this.is3D;
    this.showDimension();
    this.callbacks.onDimensionChanged();
  }

  /** The button says what it leads to */
  private showDimension(): void {
    this.dimensionButton.textContent = this.is3D ? '2D' : '3D';
    if (this.is3D) this.classicMap.hide();
    else this.classicMap.show();

    this.map3D?.dispose();
    this.map3D = this.is3D && this.isOpen
      ? new GalacticMap3D(this.mapContainer, this.view3D, {
        mayChoose: this.callbacks.mayChoose,
        onSectorSelected: (sector) => this.setTargetSector(sector),
      })
      : null;
    this.update3D();
  }

  private update3D(): void {
    if (!this.map3D || !this.shown) return;
    const { galaxy, ship, target } = this.shown;
    this.map3D.update(galaxy, ship, target, { min: Number(this.sectorSlider.min), max: Number(this.sectorSlider.max) });
  }

  updateDisplay(galaxy: GalaxyMapModel, shipSector: number, targetSector: number): void {
    // The target after an arrival may be anywhere, and the slider cannot go outside its range
    if (targetSector < Number(this.sectorSlider.min) || targetSector > Number(this.sectorSlider.max)) {
      this.showQuadrant(null);
    }
    this.classicMap.updateDisplay(galaxy, shipSector, targetSector);
    this.shown = { galaxy, ship: shipSector, target: targetSector };
    this.update3D();
    this.sectorSlider.value = String(targetSector);

    const quad = sectorQuadrant(targetSector + 1); // 1-based for quadrant calc
    const qNum = sectorQuadrantNumber(targetSector + 1);
    this.targetLabel.textContent = `Target: ${quad.toUpperCase()} ${qNum}`;
  }

  /** Once in every frame. Only the map in 3D moves */
  render(playedSeconds: number): void {
    this.map3D?.render(playedSeconds);
  }

  /** Adjust target sector by delta, clamped to current slider range */
  navigateByDelta(delta: number): void {
    const min = parseInt(this.sectorSlider.min, 10);
    const max = parseInt(this.sectorSlider.max, 10);
    const current = parseInt(this.sectorSlider.value, 10);
    const next = Math.max(min, Math.min(max, current + delta));
    this.sectorSlider.value = String(next);
    this.callbacks.onTargetChanged(next);
  }

  /** Jump target to a specific sector index */
  setTargetSector(index: number): void {
    const min = parseInt(this.sectorSlider.min, 10);
    const max = parseInt(this.sectorSlider.max, 10);
    const clamped = Math.max(min, Math.min(max, index));
    this.sectorSlider.value = String(clamped);
    this.callbacks.onTargetChanged(clamped);
  }

  show(): void {
    this.isOpen = true;
    this.overlay.style.display = 'grid';
    this.showDimension();
  }

  hide(): void {
    this.isOpen = false;
    this.overlay.style.display = 'none';
    this.showDimension();
  }

  dispose(): void {
    this.map3D?.dispose();
    this.classicMap.dispose();
    this.overlay.remove();
  }
}
