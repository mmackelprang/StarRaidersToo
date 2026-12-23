/**
 * Tactical readout overlay — shows detailed ship and sector information.
 * Ported from ZylonGameViewController.updateTactical() lines 1292-1329.
 *
 * Displays: Theta (pitch), Phi (yaw), Shields, Energy, Enemy count, Target distance.
 */

export interface TacticalValues {
  /** From SectorObjectsNode.headingDegrees() */
  heading: { theta: number; phi: number };
  shieldsUp: boolean;
  shieldStrength: number;
  energy: number;
  enemyCount: number;
  /** Distance of the nearest enemy, or null without one */
  targetDistance: number | null;
}

/** With at most two decimals and at least one, as Swift prints it. 359.999 is 0.0 */
function degrees(angle: number): string {
  const rounded = (Math.round(angle * 100) / 100) % 360;
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
}

export class TacticalDisplay {
  private container: HTMLDivElement;
  private thetaLabel: HTMLSpanElement;
  private phiLabel: HTMLSpanElement;
  private shieldsLabel: HTMLSpanElement;
  private energyLabel: HTMLSpanElement;
  private enemiesLabel: HTMLSpanElement;
  private distanceLabel: HTMLSpanElement;

  constructor(parentElement: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'tactical-display';
    Object.assign(this.container.style, {
      position: 'absolute',
      top: 'calc(var(--tactical-top) + var(--safe-top))',
      right: 'calc(10px + var(--safe-right))',
      display: 'none',
      flexDirection: 'column',
      gap: 'var(--tactical-gap)',
      padding: 'var(--tactical-padding)',
      background: 'rgba(0, 0, 0, 0.6)',
      border: '1px solid #0a0',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: '11px',
      pointerEvents: 'none',
      zIndex: '25',
    });

    this.thetaLabel = this.addLine();
    this.phiLabel = this.addLine();
    this.shieldsLabel = this.addLine();
    this.energyLabel = this.addLine();
    this.enemiesLabel = this.addLine();
    this.distanceLabel = this.addLine();

    parentElement.appendChild(this.container);
  }

  private addLine(): HTMLSpanElement {
    const span = document.createElement('span');
    this.container.appendChild(span);
    return span;
  }

  setVisible(visible: boolean): void {
    this.container.style.display = visible ? 'flex' : 'none';
  }

  update({ heading, shieldsUp, shieldStrength, energy, enemyCount, targetDistance }: TacticalValues): void {
    this.thetaLabel.textContent = `\u0398: ${degrees(heading.theta)}`;
    this.phiLabel.textContent = `\u0278: ${degrees(heading.phi)}`;
    this.shieldsLabel.textContent = shieldsUp
      ? `Shields: ${shieldStrength}%`
      : 'Shields: DOWN';
    this.energyLabel.textContent = `Energy: ${Math.max(0, energy)}`;
    this.enemiesLabel.textContent = `Enemies In Sector: ${enemyCount}`;
    this.distanceLabel.textContent = targetDistance !== null
      ? `DISTANCE TO TARGET - ${Math.round(targetDistance)}`
      : 'NO ENEMY TARGETS';
  }

  dispose(): void {
    this.container.remove();
  }
}
