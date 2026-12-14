import { Graphics, type Ticker } from 'pixi.js';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: number;
  life: number;
  maxLife: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: number;
  life: number;
  maxLife: number;
}

function hexToNumber(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

/**
 * PixiParticleSystem manages beat-triggered rainbow particle bursts and
 * expanding glow ripples at 60fps via PixiJS Ticker (SOLID: SRP).
 */
export class PixiParticleSystem {
  private graphics: Graphics;
  private particles: Particle[] = [];
  private ripples: Ripple[] = [];
  private readonly maxParticles = 160;

  constructor(graphics: Graphics) {
    this.graphics = graphics;
  }

  emitBurst(x: number, y: number, colorHex: string, isChord: boolean): void {
    const color = hexToNumber(colorHex);

    // Expanding beat ripple ring
    this.ripples.push({
      x,
      y,
      radius: 8,
      maxRadius: isChord ? 52 : 34,
      color,
      life: 0,
      maxLife: isChord ? 0.45 : 0.32,
    });

    // Sparkle particles (double count for 3-layer chords)
    const count = isChord ? 14 : 7;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = (isChord ? 90 : 65) + Math.random() * 75;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        radius: (isChord ? 4.5 : 3.2) + Math.random() * 2,
        color,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
      });
    }
  }

  update(ticker: Ticker): void {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    if (this.particles.length === 0 && this.ripples.length === 0) {
      return;
    }

    const g = this.graphics;
    g.clear();

    // Update & render ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.ripples.splice(i, 1);
        continue;
      }
      const progress = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      const currentRadius = r.radius + (r.maxRadius - r.radius) * eased;
      const alpha = (1 - progress) * 0.7;

      g.circle(r.x, r.y, currentRadius);
      g.stroke({ width: 3 * (1 - progress) + 1, color: r.color, alpha });
    }

    // Update & render particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt; // gentle playful gravity

      const progress = p.life / p.maxLife;
      const alpha = 1 - progress;
      const radius = Math.max(0.5, p.radius * (1 - progress * 0.6));

      g.circle(p.x, p.y, radius);
      g.fill({ color: p.color, alpha });
    }
  }

  clear(): void {
    this.particles = [];
    this.ripples = [];
    this.graphics.clear();
  }
}
