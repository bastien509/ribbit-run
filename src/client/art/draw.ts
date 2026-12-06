// Everything on screen is drawn here with the 2D canvas: no image files.
import { DEATH_TEXT, FROG, hazardHeight, isOn, WORLDS, worldAt, type Course, type Hazard, type HazardKind, type Outfit } from '../../shared/engine';
import type { DeathSpot } from '../../shared/api';
import { drawGroundStrip, drawVignette, drawWorld, shadow } from './scenery';

export type View = { W: number; H: number; s: number; groundY: number; frogSX: number; dpr: number };
export function makeView(W: number, H: number, dpr = 1): View {
  // portrait phones: zoom in so the frog is easy to see; keep ~1.3 s of road visible ahead
  const portrait = H > W * 1.1;
  const s = portrait ? Math.min(W / 340, H / 300) : Math.min(W / 600, H / 300);
  return { W, H, s, dpr, groundY: Math.round(H * (portrait ? 0.62 : 0.74)), frogSX: Math.round(W * (portrait ? 0.17 : 0.22)) };
}

export type FrogDraw = { x: number; y: number; vy: number; grounded: boolean; tick: number; dead: null | { kind: HazardKind; t: number }; finished?: boolean; golden?: boolean; outfit?: Outfit; /** seconds since the frog reached the Home Pond */ homeT?: number | undefined };
export type GhostDraw = FrogDraw & { name: string; color: string };
export type Scene = {
  course: Course;
  camX: number;
  tick: number;
  time: number;
  frog: FrogDraw;
  ghosts: GhostDraw[];
  deaths: DeathSpot[];
  got: Set<number>;
  pops: { x: number; y: number; t: number; text: string }[];
};

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------------------------------------------------------------- hazards

function drawHazard(ctx: CanvasRenderingContext2D, v: View, z: Hazard, sx: number, tick: number, time: number) {
  const s = v.s, gy = v.groundY, w = z.w * s;
  const hh = hazardHeight(z, tick) * s;
  switch (z.kind) {
    case 'pot': {
      const h = z.h * s;
      // gas flames under the pot
      for (let i = 0; i < 5; i++) {
        const fx = sx + w * (0.15 + i * 0.175);
        ctx.fillStyle = `rgba(80,150,255,${0.6 + 0.3 * Math.sin(time * 12 + i)})`;
        ctx.beginPath();
        ctx.moveTo(fx - 4 * s, gy);
        ctx.quadraticCurveTo(fx, gy - (8 + 3 * Math.sin(time * 15 + i)) * s, fx + 4 * s, gy);
        ctx.fill();
      }
      const top = gy - h - 4 * s;
      const body = ctx.createLinearGradient(sx, 0, sx + w, 0);
      body.addColorStop(0, '#7c8794');
      body.addColorStop(0.5, '#c7d0d9');
      body.addColorStop(1, '#6d7783');
      ctx.fillStyle = body;
      ctx.fillRect(sx, top + 6 * s, w, h - 4 * s);
      ctx.fillStyle = '#2b3138';
      ctx.fillRect(sx - 12 * s, top + 12 * s, 12 * s, 5 * s);
      ctx.fillRect(sx + w, top + 12 * s, 12 * s, 5 * s);
      // water + bubbles
      ctx.fillStyle = '#a7c9e6';
      ctx.beginPath();
      ctx.ellipse(sx + w / 2, top + 7 * s, w / 2, 6 * s, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#eef6ff';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const bx = sx + w * (0.2 + ((i * 0.23 + time * 0.3) % 0.6));
        const r = (2 + ((time * 3 + i) % 3)) * s;
        ctx.beginPath();
        ctx.arc(bx, top + 6 * s, r, 0, TAU);
        ctx.stroke();
      }
      // steam
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.6 + i / 3) % 1;
        ctx.fillStyle = `rgba(255,255,255,${0.35 * (1 - p)})`;
        ctx.beginPath();
        ctx.arc(sx + w * (0.3 + i * 0.2) + Math.sin(time * 2 + i) * 6 * s, top - p * 60 * s, (6 + p * 10) * s, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#323a44';
      ctx.fillRect(sx - 3 * s, top + 2 * s, w + 6 * s, 4 * s);
      break;
    }
    case 'burner': {
      const on = isOn(z, tick);
      const soon = !on && z.period ? (tick + (z.phase ?? 0)) % z.period > z.period - 24 : false;
      ctx.fillStyle = '#2d2d33';
      ctx.fillRect(sx - 4 * s, gy - 6 * s, w + 8 * s, 6 * s);
      ctx.strokeStyle = on ? '#ff5a2a' : soon ? '#b8452c' : '#555';
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.ellipse(sx + w / 2, gy - 6 * s, w * 0.42, 4 * s, 0, 0, TAU);
      ctx.stroke();
      if (on) {
        for (let i = 0; i < 6; i++) {
          const fx = sx + w * (0.1 + i * 0.16);
          const fh = hh * (0.7 + 0.3 * Math.sin(time * 14 + i * 1.7));
          const g = ctx.createLinearGradient(0, gy - fh, 0, gy);
          g.addColorStop(0, 'rgba(255,220,90,0.1)');
          g.addColorStop(1, 'rgba(255,90,30,0.95)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(fx - 6 * s, gy - 4 * s);
          ctx.quadraticCurveTo(fx, gy - fh - 6 * s, fx + 6 * s, gy - 4 * s);
          ctx.fill();
        }
      } else if (soon) {
        ctx.fillStyle = 'rgba(255,120,60,0.35)';
        ctx.fillRect(sx, gy - 10 * s, w, 4 * s);
      }
      break;
    }
    case 'fire': {
      ctx.fillStyle = '#5a3a22';
      ctx.save();
      ctx.translate(sx + w / 2, gy - 4 * s);
      ctx.rotate(0.25);
      ctx.fillRect(-w / 2, -4 * s, w, 8 * s);
      ctx.rotate(-0.5);
      ctx.fillRect(-w / 2, -4 * s, w, 8 * s);
      ctx.restore();
      const n = Math.max(3, Math.round(z.w / 16));
      for (let i = 0; i < n; i++) {
        const fx = sx + (w * (i + 0.5)) / n;
        const fh = hh * (0.75 + 0.35 * Math.sin(time * 11 + i * 2.1));
        for (const [c, k] of [
          ['rgba(255,80,20,0.9)', 1],
          ['rgba(255,170,40,0.95)', 0.7],
          ['rgba(255,240,150,0.95)', 0.4],
        ] as const) {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(fx - (w / n) * 0.6 * k, gy - 4 * s);
          ctx.quadraticCurveTo(fx + Math.sin(time * 8 + i) * 4 * s, gy - fh * k - 10 * s, fx + (w / n) * 0.6 * k, gy - 4 * s);
          ctx.fill();
        }
      }
      const glow = ctx.createRadialGradient(sx + w / 2, gy, 2, sx + w / 2, gy, w);
      glow.addColorStop(0, 'rgba(255,150,60,0.25)');
      glow.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - w / 2, gy - w, w * 2, w);
      break;
    }
    case 'hole': {
      ctx.fillStyle = '#1b120b';
      ctx.fillRect(sx, gy, w, v.H - gy);
      ctx.fillStyle = '#5a3d25';
      ctx.fillRect(sx - 3 * s, gy, 6 * s, 14 * s);
      ctx.fillRect(sx + w - 3 * s, gy, 6 * s, 14 * s);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(sx, gy, w, 10 * s);
      break;
    }
    case 'icehole': {
      const g = ctx.createLinearGradient(0, gy, 0, v.H);
      g.addColorStop(0, '#1b4f7a');
      g.addColorStop(1, '#0b2236');
      ctx.fillStyle = g;
      ctx.fillRect(sx, gy + 6 * s, w, v.H - gy);
      ctx.strokeStyle = 'rgba(200,235,255,0.5)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(sx + w * 0.15, gy + (14 + i * 10 + Math.sin(time * 2 + i) * 2) * s);
        ctx.lineTo(sx + w * 0.85, gy + (14 + i * 10 + Math.sin(time * 2 + i + 1) * 2) * s);
        ctx.stroke();
      }
      ctx.fillStyle = '#f5fbff';
      ctx.fillRect(sx - 4 * s, gy, 8 * s, 8 * s);
      ctx.fillRect(sx + w - 4 * s, gy, 8 * s, 8 * s);
      break;
    }
    case 'icicle': {
      // a frozen plank hanging on two ropes, dripping icicles: a short hop passes under, a big leap bonks
      const bottom = gy - z.h * s;
      const plank = bottom - 24 * s;
      ctx.strokeStyle = 'rgba(90,70,50,0.9)';
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(sx + 6 * s, plank);
      ctx.lineTo(sx + 6 * s, 0);
      ctx.moveTo(sx + w - 6 * s, plank);
      ctx.lineTo(sx + w - 6 * s, 0);
      ctx.stroke();
      ctx.fillStyle = '#7a5a3c';
      ctx.fillRect(sx - 6 * s, plank - 10 * s, w + 12 * s, 12 * s);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx - 8 * s, plank - 14 * s, w + 16 * s, 5 * s);
      const n = Math.max(3, Math.round(z.w / 13));
      for (let i = 0; i < n; i++) {
        const ix = sx + (w * (i + 0.5)) / n;
        const len = (i % 2 ? 18 : 24) * s;
        const g = ctx.createLinearGradient(0, plank, 0, plank + len);
        g.addColorStop(0, 'rgba(235,250,255,1)');
        g.addColorStop(1, 'rgba(160,215,245,0.9)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(ix - 5 * s, plank + 2 * s);
        ctx.lineTo(ix, plank + len);
        ctx.lineTo(ix + 5 * s, plank + 2 * s);
        ctx.fill();
      }
      break;
    }
    case 'bird': {
      // hawks circling over the obstacle: their talons hang at the deadly height, so a big leap gets snatched
      const bottom = gy - z.h * s;
      const n = Math.max(1, Math.round(z.w / 75));
      // soft shadow band so the danger zone reads at a glance
      const band = ctx.createLinearGradient(0, bottom - 40 * s, 0, bottom);
      band.addColorStop(0, 'rgba(40,30,20,0)');
      band.addColorStop(1, 'rgba(40,30,20,0.18)');
      ctx.fillStyle = band;
      ctx.fillRect(sx, bottom - 40 * s, w, 40 * s);
      for (let i = 0; i < n; i++) {
        const bx = sx + (w * (i + 0.5)) / n + Math.sin(time * 1.6 + i * 2.1 + z.x) * 8 * s;
        const by = bottom - 16 * s + Math.sin(time * 3 + i) * 3 * s;
        const flap = Math.sin(time * 9 + i * 1.7 + z.x * 0.01);
        // wings
        ctx.fillStyle = '#5a3b22';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(bx, by - 2 * s);
          ctx.quadraticCurveTo(bx + side * 16 * s, by - (10 + flap * 14) * s, bx + side * 30 * s, by - (4 + flap * 18) * s);
          ctx.quadraticCurveTo(bx + side * 16 * s, by + 2 * s, bx, by + 4 * s);
          ctx.fill();
        }
        // body + white head + yellow beak, looking down at the frog
        ctx.fillStyle = '#6e4a2c';
        ctx.beginPath();
        ctx.ellipse(bx, by + 2 * s, 9 * s, 6 * s, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#f3efe6';
        ctx.beginPath();
        ctx.arc(bx - 8 * s, by - 1 * s, 5 * s, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#f5c518';
        ctx.beginPath();
        ctx.moveTo(bx - 12 * s, by - 2 * s);
        ctx.lineTo(bx - 17 * s, by + 2 * s);
        ctx.lineTo(bx - 11 * s, by + 1 * s);
        ctx.fill();
        ctx.fillStyle = '#1b1b1b';
        ctx.beginPath();
        ctx.arc(bx - 9 * s, by - 2 * s, 1.2 * s, 0, TAU);
        ctx.fill();
        // talons, reaching down to the deadly line
        ctx.strokeStyle = '#f5c518';
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        for (const dx of [-3, 3]) {
          ctx.moveTo(bx + dx * s, by + 6 * s);
          ctx.lineTo(bx + dx * s, bottom);
          ctx.moveTo(bx + (dx - 3) * s, bottom);
          ctx.lineTo(bx + (dx + 3) * s, bottom);
        }
        ctx.stroke();
      }
      break;
    }
    case 'lava': {
      const g = ctx.createLinearGradient(0, gy, 0, v.H);
      g.addColorStop(0, '#ffb12b');
      g.addColorStop(0.4, '#ff5a1f');
      g.addColorStop(1, '#7a1606');
      ctx.fillStyle = g;
      ctx.fillRect(sx, gy + 4 * s, w, v.H - gy);
      for (let i = 0; i < 4; i++) {
        const p = (time * 0.8 + i * 0.27) % 1;
        ctx.fillStyle = `rgba(255,230,140,${1 - p})`;
        ctx.beginPath();
        ctx.arc(sx + w * (0.15 + i * 0.22), gy + 6 * s - p * 14 * s, (2 + p * 4) * s, 0, TAU);
        ctx.fill();
      }
      const glow = ctx.createRadialGradient(sx + w / 2, gy, 2, sx + w / 2, gy, w);
      glow.addColorStop(0, 'rgba(255,140,40,0.35)');
      glow.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - w / 2, gy - w, w * 2, w);
      break;
    }
    case 'geyser': {
      const on = isOn(z, tick);
      const left = z.period ? z.period - ((tick + (z.phase ?? 0)) % z.period) : 99;
      ctx.fillStyle = '#2a1712';
      ctx.beginPath();
      ctx.ellipse(sx + w / 2, gy, w * 0.75, 7 * s, 0, Math.PI, TAU);
      ctx.fill();
      if (on) {
        for (let i = 0; i < 9; i++) {
          const p = ((time * 3 + i / 9) % 1);
          ctx.fillStyle = `rgba(255,255,255,${0.75 - p * 0.4})`;
          ctx.beginPath();
          ctx.arc(sx + w / 2 + Math.sin(time * 10 + i) * w * 0.25, gy - p * hh, (w * 0.35 + p * w * 0.3), 0, TAU);
          ctx.fill();
        }
      } else if (left < 30) {
        // rumble warning
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.beginPath();
          ctx.arc(sx + w / 2 + (i - 1) * 10 * s, gy - (6 + ((time * 20 + i * 5) % 10)) * s, 4 * s, 0, TAU);
          ctx.fill();
        }
      }
      break;
    }
    case 'croc': {
      const open = isOn(z, tick);
      ctx.fillStyle = '#3d2a1c';
      ctx.beginPath();
      ctx.ellipse(sx + w / 2, gy + 2 * s, w * 0.6, 8 * s, 0, Math.PI, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(sx + w * 0.15, gy - 4 * s);
      ctx.fillStyle = '#3f7d3a';
      // lower jaw
      ctx.fillRect(0, -6 * s, w * 0.85, 10 * s);
      // upper jaw rotates open
      ctx.rotate(open ? -0.55 : -0.05);
      ctx.fillStyle = '#4c9447';
      ctx.fillRect(0, -16 * s, w * 0.85, 12 * s);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(w * (0.1 + i * 0.12), -4 * s);
        ctx.lineTo(w * (0.13 + i * 0.12), 2 * s);
        ctx.lineTo(w * (0.16 + i * 0.12), -4 * s);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath();
      ctx.arc(w * 0.12, -14 * s, 4 * s, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.fillRect(w * 0.12 - 1 * s, -17 * s, 2 * s, 6 * s);
      ctx.restore();
      break;
    }
  }
}

// ---------------------------------------------------------------- frog

export function drawFrog(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, f: { vy: number; grounded: boolean; tick: number; dead: FrogDraw['dead'] }, opts: { alpha?: number; outline?: string; body?: string; outfit?: Outfit; flip?: boolean; scale?: number } = {}) {
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  const d = f.dead;
  let body = opts.body ?? '#4cc35a';
  let belly = '#c9f2a8';
  let rot = 0;
  let sy = 1, sxk = 1, dy = 0, dx = 0;
  if (!d) {
    if (!f.grounded) {
      sy = f.vy > 0 ? 1.18 : 0.95;
      sxk = f.vy > 0 ? 0.88 : 1.05;
      rot = f.vy > 0 ? -0.18 : 0.12;
    } else {
      const b = Math.abs(Math.sin(f.tick * 0.35));
      dy = -b * 4;
      sy = 1 - b * 0.06;
    }
  } else {
    const t = d.t;
    switch (d.kind) {
      case 'pot':
      case 'burner':
      case 'lava':
        body = lerpColor('#4cc35a', d.kind === 'lava' ? '#ff6b2c' : '#e5533c', Math.min(1, t * 2));
        belly = lerpColor('#c9f2a8', '#ffc2a8', Math.min(1, t * 2));
        dx = Math.sin(t * 50) * 2;
        if (d.kind !== 'burner') dy = Math.min(1, t * 1.2) * 18;
        break;
      case 'fire':
        body = lerpColor('#4cc35a', '#2a2a2a', Math.min(1, t * 2.5));
        belly = lerpColor('#c9f2a8', '#555', Math.min(1, t * 2.5));
        dx = Math.sin(t * 40) * 2;
        break;
      case 'hole':
      case 'icehole':
        dy = Math.min(1, t * 1.6) * 60;
        sy = 1 + Math.min(0.3, t);
        break;
      case 'icicle':
        rot = Math.min(1, t * 3) * -1.4;
        body = lerpColor('#4cc35a', '#8fd3ff', Math.min(1, t * 2));
        break;
      case 'geyser':
        dy = -t * t * 220;
        rot = t * 9;
        break;
      case 'bird':
        // carried off into the sky
        dy = -t * t * 180;
        dx = t * 40;
        rot = Math.sin(t * 8) * 0.25;
        break;
      case 'croc':
        sy = Math.max(0.01, 1 - t * 3);
        break;
    }
  }
  ctx.translate(x + dx * s, y + dy * s);
  ctx.rotate(rot);
  ctx.scale(sxk * (opts.flip ? -1 : 1) * (opts.scale ?? 1), sy * (opts.scale ?? 1));
  const W = FROG.w * s, H = FROG.h * s;
  if (opts.outline) {
    ctx.strokeStyle = opts.outline;
    ctx.lineWidth = 2;
  }
  // back legs
  ctx.fillStyle = shade(body, -0.18);
  ctx.beginPath();
  ctx.ellipse(-W * 0.32, -H * 0.18, W * 0.22, H * 0.22, -0.4, 0, TAU);
  ctx.fill();
  // body
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, -H * 0.42, W * 0.52, H * 0.44, 0, 0, TAU);
  ctx.fill();
  if (opts.outline) ctx.stroke();
  ctx.fillStyle = belly;
  ctx.beginPath();
  ctx.ellipse(W * 0.12, -H * 0.28, W * 0.3, H * 0.22, 0, 0, TAU);
  ctx.fill();
  // spots
  ctx.fillStyle = shade(body, -0.22);
  for (const [px, py, r] of [
    [-0.18, -0.62, 0.07],
    [-0.32, -0.42, 0.05],
    [0.0, -0.7, 0.05],
  ] as const) {
    ctx.beginPath();
    ctx.arc(W * px, H * py, W * r, 0, TAU);
    ctx.fill();
  }
  // eyes
  const dead = !!d;
  for (const ex of [0.12, 0.36]) {
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(W * ex, -H * 0.86, W * 0.14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(W * ex, -H * 0.88, W * 0.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    if (dead) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(W * ex - 3 * s, -H * 0.88 - 3 * s);
      ctx.lineTo(W * ex + 3 * s, -H * 0.88 + 3 * s);
      ctx.moveTo(W * ex + 3 * s, -H * 0.88 - 3 * s);
      ctx.lineTo(W * ex - 3 * s, -H * 0.88 + 3 * s);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(W * ex + W * 0.03, -H * 0.88, W * 0.05, 0, TAU);
      ctx.fill();
    }
  }
  // smile
  ctx.strokeStyle = shade(body, -0.4);
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  if (dead) ctx.arc(W * 0.3, -H * 0.42, W * 0.08, Math.PI * 1.15, Math.PI * 1.85);
  else ctx.arc(W * 0.3, -H * 0.56, W * 0.12, 0.2, Math.PI * 0.75);
  ctx.stroke();
  drawOutfit(ctx, opts.outfit ?? 'none', W, H, s);
  // front leg
  ctx.fillStyle = shade(body, -0.1);
  ctx.beginPath();
  ctx.ellipse(W * 0.28, -H * 0.06, W * 0.12, H * 0.08, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // effects over the frog
  if (d) {
    const t = d.t;
    if (d.kind === 'pot' || d.kind === 'burner' || d.kind === 'fire' || d.kind === 'lava') {
      for (let i = 0; i < 4; i++) {
        const p = (t * 1.2 + i / 4) % 1;
        ctx.fillStyle = d.kind === 'fire' ? `rgba(60,60,60,${0.6 * (1 - p)})` : `rgba(255,255,255,${0.6 * (1 - p)})`;
        ctx.beginPath();
        ctx.arc(x + (i - 1.5) * 8 * s, y - (20 + p * 50) * s, (5 + p * 8) * s, 0, TAU);
        ctx.fill();
      }
    }
    if (d.kind === 'bird' && t < 1.2) {
      ctx.fillStyle = 'rgba(110,74,44,0.8)';
      for (let i = 0; i < 5; i++) {
        const p = (t * 0.9 + i / 5) % 1;
        ctx.beginPath();
        ctx.ellipse(x + (i - 2) * 10 * s + Math.sin(t * 6 + i) * 6 * s, y - 10 * s + p * 50 * s, 4 * s, 1.6 * s, i, 0, TAU);
        ctx.fill();
      }
    }
    if (d.kind === 'icicle') {
      ctx.fillStyle = '#ffe14d';
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + (i * TAU) / 3;
        ctx.font = `${12 * s}px system-ui`;
        ctx.fillText('★', x + Math.cos(a) * 16 * s - 5 * s, y - 34 * s + Math.sin(a) * 6 * s);
      }
    }
    if ((d.kind === 'hole' || d.kind === 'icehole') && t < 0.6) {
      ctx.fillStyle = d.kind === 'icehole' ? 'rgba(180,225,255,0.8)' : 'rgba(120,90,60,0.7)';
      for (let i = 0; i < 6; i++) {
        const a = Math.PI + (i / 5) * Math.PI;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * t * 60 * s, y + Math.sin(a) * t * 50 * s, 3 * s, 0, TAU);
        ctx.fill();
      }
    }
  }
}

/** Streak outfits, drawn in the frog's own coordinates (origin at its feet, facing right). */
function drawOutfit(ctx: CanvasRenderingContext2D, o: Outfit, W: number, H: number, s: number) {
  if (o === 'none') return;
  if (o === 'scarf' || o === 'hat' || o === 'glasses' || o === 'crown') {
    // the red scarf comes with every outfit: it is the first one earned
    ctx.fillStyle = '#d6303a';
    ctx.beginPath();
    ctx.ellipse(W * 0.12, -H * 0.62, W * 0.42, H * 0.1, 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b8222c';
    ctx.beginPath();
    ctx.moveTo(-W * 0.22, -H * 0.62);
    ctx.lineTo(-W * 0.5, -H * 0.42);
    ctx.lineTo(-W * 0.36, -H * 0.38);
    ctx.lineTo(-W * 0.14, -H * 0.56);
    ctx.fill();
  }
  if (o === 'hat') {
    ctx.fillStyle = '#e8c56a';
    ctx.beginPath();
    ctx.ellipse(W * 0.24, -H * 1.0, W * 0.42, H * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(W * 0.24, -H * 1.1, W * 0.2, H * 0.16, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d6303a';
    ctx.fillRect(W * 0.04, -H * 1.08, W * 0.4, H * 0.05);
  }
  if (o === 'glasses') {
    ctx.fillStyle = '#111';
    for (const ex of [0.12, 0.36]) {
      ctx.beginPath();
      ctx.ellipse(W * ex, -H * 0.88, W * 0.11, H * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(W * 0.12, -H * 0.9, W * 0.24, 1.6 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(W * 0.07, -H * 0.93, W * 0.04, H * 0.03);
    ctx.fillRect(W * 0.31, -H * 0.93, W * 0.04, H * 0.03);
  }
  if (o === 'crown') {
    ctx.fillStyle = '#f5c518';
    ctx.beginPath();
    ctx.moveTo(W * 0.06, -H * 1.02);
    ctx.lineTo(W * 0.06, -H * 1.22);
    ctx.lineTo(W * 0.15, -H * 1.1);
    ctx.lineTo(W * 0.24, -H * 1.3);
    ctx.lineTo(W * 0.33, -H * 1.1);
    ctx.lineTo(W * 0.42, -H * 1.22);
    ctx.lineTo(W * 0.42, -H * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d6303a';
    ctx.beginPath();
    ctx.arc(W * 0.24, -H * 1.1, W * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Where the player's frog lands and where mom waits, in world units past the finish line. */
const HOME_PAD = 55;
const MOM_PAD = 105;

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.7, y - r * 1.2, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(x - r * 0.45, y - r * 0.45, r * 0.18, 0, TAU);
  ctx.fill();
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (k < 0 ? c * k : (255 - c) * k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function lerpColor(a: string, b: string, t: number): string {
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
  const c = (sh: number) => Math.round(lerp((A >> sh) & 255, (B >> sh) & 255, t));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

// ---------------------------------------------------------------- frame

export function drawScene(ctx: CanvasRenderingContext2D, v: View, sc: Scene) {
  const { course, camX, tick, time } = sc;
  const s = v.s;
  const toX = (wx: number) => v.frogSX + (wx - camX) * s;
  const left = camX - v.frogSX / s - 80, right = camX + (v.W - v.frogSX) / s + 80;

  // background: the world under the camera, cross-fading near borders
  const seg = course.segments.find((g) => camX < g.end) ?? course.segments[course.segments.length - 1]!;
  drawWorld(ctx, v, seg.world, camX, time);
  const next = course.segments[course.segments.indexOf(seg) + 1];
  const fade = next ? Math.max(0, Math.min(1, (camX - (seg.end - 300)) / 300)) : 0;
  if (next && fade > 0) {
    ctx.save();
    ctx.globalAlpha = fade;
    drawWorld(ctx, v, next.world, camX, time);
    ctx.restore();
  }

  // ground, per segment (textured, moves with the frog)
  for (const g of course.segments) {
    const a = toX(g.start), b = toX(g.end);
    if (b < 0 || a > v.W) continue;
    drawGroundStrip(ctx, v, g.world, Math.max(0, a), Math.min(v.W, b), camX);
  }
  // world signs at each border
  for (const g of course.segments) {
    const x = toX(g.start + (g.start === 0 ? 300 : 60));
    if (x < -120 || x > v.W + 120) continue;
    ctx.fillStyle = '#6b4a2e';
    ctx.fillRect(x, v.groundY - 70 * s, 5 * s, 70 * s);
    ctx.fillStyle = '#f3e3c3';
    const label = `${WORLDS[g.world].icon} ${WORLDS[g.world].name}`;
    ctx.font = `${11 * s}px Bungee, system-ui`;
    const tw = ctx.measureText(label).width + 16 * s;
    ctx.fillRect(x - tw / 2 + 2 * s, v.groundY - 96 * s, tw, 26 * s);
    ctx.fillStyle = '#3a2a1a';
    ctx.fillText(label, x - tw / 2 + 10 * s, v.groundY - 78 * s);
  }
  // the finish: a lily pond
  const fx = toX(course.length);
  if (fx < v.W + 200) {
    ctx.fillStyle = '#2f7fb5';
    ctx.fillRect(fx, v.groundY, v.W, v.H - v.groundY);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 6; i++) ctx.fillRect(fx + (20 + i * 50) * s, v.groundY + (18 + (i % 3) * 14) * s, 26 * s, 2 * s);
    for (const px of [HOME_PAD, MOM_PAD, MOM_PAD + 70, MOM_PAD + 140]) {
      ctx.fillStyle = '#4fae43';
      ctx.beginPath();
      ctx.ellipse(toX(course.length + px), v.groundY + 4 * s, 26 * s, 7 * s, 0, 0.25, TAU - 0.25);
      ctx.lineTo(toX(course.length + px), v.groundY + 4 * s);
      ctx.fill();
    }
    // a pink water lily
    ctx.fillStyle = '#ff9fc4';
    ctx.beginPath();
    ctx.arc(toX(course.length + MOM_PAD + 70), v.groundY - 2 * s, 6 * s, 0, TAU);
    ctx.fill();
    ctx.font = `${16 * s}px Bungee, system-ui`;
    ctx.fillStyle = '#fff';
    ctx.fillText('HOME POND 🏁', fx + 10 * s, v.groundY - 70 * s);
  }

  // community: where frogs fell today
  for (const dsp of sc.deaths) {
    if (dsp.x < left || dsp.x > right) continue;
    const x = toX(dsp.x + 20);
    const r = Math.min(16, 6 + Math.sqrt(dsp.n) * 2.5) * s;
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = 'rgba(210,16,52,0.85)';
    ctx.beginPath();
    ctx.arc(x, v.groundY - 120 * s, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(9, 10 * s)}px system-ui`;
    const label = `${DEATH_TEXT[dsp.kind].icon}${dsp.n}`;
    ctx.fillText(label, x - ctx.measureText(label).width / 2, v.groundY - 116 * s);
    ctx.strokeStyle = 'rgba(210,16,52,0.5)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(x, v.groundY - 120 * s + r);
    ctx.lineTo(x, v.groundY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  // hazards
  for (const z of course.hazards) {
    if (z.x + z.w < left || z.x > right) continue;
    if (z.kind === 'pot' || z.kind === 'fire' || z.kind === 'croc') shadow(ctx, toX(z.x + z.w / 2), v.groundY, (z.w + 16) * s, 0);
    drawHazard(ctx, v, z, toX(z.x), tick, time);
  }
  // flies
  course.flies.forEach((fl, i) => {
    if (fl.x < left || fl.x > right || sc.got.has(i)) return;
    const x = toX(fl.x), y = v.groundY - fl.y * s + Math.sin(time * 4 + i) * 3 * s;
    ctx.fillStyle = 'rgba(255,230,90,0.25)';
    ctx.beginPath();
    ctx.arc(x, y, 9 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const flap = Math.sin(time * 40 + i) * 3 * s;
    ctx.beginPath();
    ctx.ellipse(x - 3 * s, y - 4 * s, 4 * s, 2.5 * s + flap * 0.3, -0.5, 0, TAU);
    ctx.ellipse(x + 3 * s, y - 4 * s, 4 * s, 2.5 * s - flap * 0.3, 0.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1b1b1b';
    ctx.beginPath();
    ctx.ellipse(x, y, 3.5 * s, 2.5 * s, 0, 0, TAU);
    ctx.fill();
  });

  // ghosts (behind the player)
  for (const g of sc.ghosts) {
    if (g.dead && g.dead.t > 1.4) continue;
    const gx = toX(g.x), gy = v.groundY - g.y * s;
    drawFrog(ctx, gx, gy, s, g, { alpha: 0.2, body: g.color });
    ctx.font = `bold ${8 * s}px system-ui`;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    const tw = ctx.measureText(g.name).width;
    ctx.fillText(g.name, gx - tw / 2, gy - 34 * s);
  }
  // player
  const f = sc.frog;
  const look = { ...(f.golden ? { body: '#f2c230' } : {}), outfit: f.outfit ?? 'none' };
  // mom waits on her lily pad at the Home Pond (bigger, facing the course)
  const momX = toX(course.length + MOM_PAD);
  const ht = f.homeT;
  if (momX < v.W + 60) {
    const together = ht !== undefined && ht > 0.8;
    const momHop = together ? Math.abs(Math.sin((ht! - 0.8) * 7)) * 12 : Math.abs(Math.sin(sc.time * 2)) * 2;
    drawFrog(ctx, momX, v.groundY - momHop * s, s, { vy: 0, grounded: true, tick: 0, dead: null }, { ...(f.golden ? { body: '#f2c230' } : { body: '#3fae4e' }), flip: true, scale: 1.3 });
  }
  if (ht !== undefined) {
    // the reunion: hop onto the pad next to mom, then hop together while a heart rises
    const k = Math.min(1, ht / 0.8);
    const ease = 1 - Math.pow(1 - k, 3);
    const px = f.x + (course.length + HOME_PAD - f.x) * ease;
    const py = ht < 0.8 ? Math.sin(Math.PI * k) * 40 : Math.abs(Math.sin((ht - 0.8) * 7)) * 12;
    shadow(ctx, toX(px), v.groundY, FROG.w * 1.1 * s, py);
    drawFrog(ctx, toX(px), v.groundY - py * s, s, { vy: ht < 0.4 ? 1 : -1, grounded: ht >= 0.8, tick: f.tick, dead: null }, look);
    if (ht > 1.0) {
      const hk = Math.min(1, (ht - 1.0) / 1.6);
      const hx = toX(course.length + (HOME_PAD + MOM_PAD) / 2), hy = v.groundY - (50 + hk * 90) * s;
      const col = f.golden ? '#ffd84d' : '#5fe06b';
      const glow = ctx.createRadialGradient(hx, hy, 2, hx, hy, 46 * s);
      glow.addColorStop(0, f.golden ? 'rgba(255,216,77,0.55)' : 'rgba(95,224,107,0.5)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 1 - hk * 0.5;
      ctx.fillStyle = glow;
      ctx.fillRect(hx - 46 * s, hy - 46 * s, 92 * s, 92 * s);
      heart(ctx, hx, hy, (16 + hk * 10) * s, col);
      // two small hearts drifting beside it
      heart(ctx, hx - (18 + hk * 14) * s, hy + 14 * s, 7 * s, col);
      heart(ctx, hx + (18 + hk * 14) * s, hy + 20 * s, 6 * s, col);
      ctx.globalAlpha = 1;
    }
  } else {
    if (!f.dead || (f.dead.kind !== 'hole' && f.dead.kind !== 'icehole' && f.dead.kind !== 'geyser' && f.dead.kind !== 'bird')) shadow(ctx, toX(f.x), v.groundY, FROG.w * 1.1 * s, f.y);
    drawFrog(ctx, toX(f.x), v.groundY - f.y * s, s, f, look);
  }

  // floating text (fly +25 etc.)
  for (const p of sc.pops) {
    const k = Math.min(1, p.t / 0.8);
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#ffe14d';
    ctx.font = `${12 * s}px Bungee, system-ui`;
    ctx.fillText(p.text, toX(p.x) - 14 * s, v.groundY - p.y * s - k * 30 * s);
    ctx.globalAlpha = 1;
  }
  drawVignette(ctx, v);
}

export { worldAt };
