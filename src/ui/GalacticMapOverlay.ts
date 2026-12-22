/**
 * Galactic map overlay with quadrant buttons and sector selector.
 * Ported from ZylonGameViewController quadrant button actions (lines 530-620).
 *
 * Layout: 4 quadrant buttons (Alpha/Beta/Gamma/Delta) + All button,
 *         a sector slider (range depends on selected quadrant),
 *         warp button, and the ClassicMapRenderer.
 */

import { KnownQuadrants } from '@/core/types';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { sectorQuadrant, sectorQuadrantNumber, QUADRANT_RANGES } from '@/galaxy/SectorGrid';
import { ClassicMapRenderer } from '@/ui/ClassicMapRenderer';

export interface GalacticMapCallbacks {
  onTargetChanged: (sectorIndex: number) => void;
  onWarpRequested: () => void;
  onQuadrantSelected: (quadrant: KnownQuadrants | null) => void;
  /** False while the game is paused or over */
  mayChoose: () => boolean;
}

export class GalacticMapOverlay {
  private overlay: HTMLDivElement;
  private classicMap: ClassicMapRenderer;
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
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(0, 0, 0, 0.85)',
      color: '#0f0',
      fontFamily: 'monospace',
      zIndex: '50',
    });

    // Quadrant buttons row
    const buttonRow = document.createElement('div');
    Object.assign(buttonRow.style, {
      display: 'flex',
      gap: '8px',
      marginBottom: '8px',
    });

    const quadrants: (KnownQuadrants | null)[] = [
      KnownQuadrants.Alpha,
      KnownQuadrants.Beta,
      KnownQuadrants.Gamma,
      KnownQuadrants.Delta,
      null, // "All" button
    ];

    for (const q of quadrants) {
      const btn = document.createElement('button');
      btn.textContent = q ? q.toUpperCase() : 'ALL';
      Object.assign(btn.style, {
        padding: '4px 12px',
        background: '#002200',
        color: '#0f0',
        border: '1px solid #0f0',
        fontFamily: 'monospace',
        cursor: 'pointer',
        fontSize: '12px',
      });
      btn.addEventListener('click', () => this.selectQuadrant(q));
      buttonRow.appendChild(btn);
    }
    this.overlay.appendChild(buttonRow);

    // Target label
    this.targetLabel = document.createElement('span');
    this.targetLabel.style.marginBottom = '4px';
    this.targetLabel.style.fontSize = '14px';
    this.overlay.appendChild(this.targetLabel);

    // Sector slider
    this.sectorSlider = document.createElement('input');
    this.sectorSlider.type = 'range';
    this.sectorSlider.min = '0';
    this.sectorSlider.max = '127';
    this.sectorSlider.value = '68';
    Object.assign(this.sectorSlider.style, {
      width: '80%',
      marginBottom: '8px',
    });
    this.sectorSlider.addEventListener('input', () => {
      const idx = parseInt(this.sectorSlider.value, 10);
      this.callbacks.onTargetChanged(idx);
    });
    // The game moves the target by the arrow keys, so the slider must not do it too
    this.sectorSlider.addEventListener('keydown', (e) => {
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    this.overlay.appendChild(this.sectorSlider);

    // Warp button
    const warpBtn = document.createElement('button');
    warpBtn.textContent = 'ENGAGE WARP';
    Object.assign(warpBtn.style, {
      padding: '8px 24px',
      background: '#220000',
      color: '#f33',
      border: '1px solid #f33',
      fontFamily: 'monospace',
      cursor: 'pointer',
      fontSize: '14px',
      marginBottom: '12px',
    });
    warpBtn.addEventListener('click', () => this.callbacks.onWarpRequested());
    this.overlay.appendChild(warpBtn);

    // Classic 2D map
    const mapContainer = document.createElement('div');
    Object.assign(mapContainer.style, {
      width: '80%',
      maxWidth: '640px',
      height: '40%',
    });
    this.classicMap = new ClassicMapRenderer(mapContainer);
    this.classicMap.show();
    this.overlay.appendChild(mapContainer);

    // Wire cell click → target selection
    this.classicMap.setCellClickHandler((index) => this.setTargetSector(index));

    parentElement.appendChild(this.overlay);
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

  updateDisplay(galaxy: GalaxyMapModel, shipSector: number, targetSector: number): void {
    // The target after an arrival may be anywhere, and the slider cannot go outside its range
    if (targetSector < Number(this.sectorSlider.min) || targetSector > Number(this.sectorSlider.max)) {
      this.showQuadrant(null);
    }
    this.classicMap.updateDisplay(galaxy, shipSector, targetSector);
    this.sectorSlider.value = String(targetSector);

    const quad = sectorQuadrant(targetSector + 1); // 1-based for quadrant calc
    const qNum = sectorQuadrantNumber(targetSector + 1);
    this.targetLabel.textContent = `Target: ${quad.toUpperCase()} ${qNum}`;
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
    this.overlay.style.display = 'flex';
  }

  hide(): void {
    this.overlay.style.display = 'none';
  }

  dispose(): void {
    this.classicMap.dispose();
    this.overlay.remove();
  }
}
