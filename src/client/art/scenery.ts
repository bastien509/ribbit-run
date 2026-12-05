// Detailed, layered scenery for the five worlds.
// Each static layer is painted once into an offscreen canvas (a seamless tile) and then slid
// across the screen for parallax, so rich detail costs almost nothing per frame on phones.
import { rng, type WorldId } from '../../shared/engine';

export type SceneView = { W: number; H: number; s: number; groundY: number; dpr: number };
type G = CanvasRenderingContext2D;
type Paint = (g: G, w: number, h: number, s: number) => void;

const TAU = Math.PI * 2;
const cache = new Map<string, { img: HTMLCanvasElement; w: number; h: number }>();

/** A seamless horizontal tile, cached per size. */
function tile(key: string, v: SceneView, wUnits: number, h: number, paint: Paint) {
  const w = Math.ceil(wUnits * v.s);
  const k = `${key}:${w}x${Math.ceil(h)}@${v.dpr}`;
  let t = cache.get(k);
  if (!t) {
    const img = document.createElement('canvas');
    img.width = Math.max(1, Math.ceil(w * v.dpr));
    img.height = Math.max(1, Math.ceil(h * v.dpr));
    const g = img.getContext('2d')!;
    g.scale(v.dpr, v.dpr);
    paint(g, w, h, v.s);
    t = { img, w, h };
    cache.set(k, t);
    if (cache.size > 80) cache.delete(cache.keys().next().value!);
  }
  return t;
}
/** Draws a tile repeated across the screen, shifted by camera * k (parallax). */
function slide(ctx: G, v: SceneView, t: { img: HTMLCanvasElement; w: number; h: number }, camX: number, k: number, y: number) {
  let x = -((camX * v.s * k) % t.w);
  if (x > 0) x -= t.w;
  for (; x < v.W; x += t.w) ctx.drawImage(t.img, x, y, t.w, t.h);
}
/** Paints something at x, and again one tile-width left/right so tiles join without seams. */
function wrap(w: number, x: number, span: number, fn: (x: number) => void) {
  fn(x);
  if (x - span < 0) fn(x + w);
  if (x + span > w) fn(x - w);
}

// ---------------------------------------------------------------- props

function pine(g: G, x: number, base: number, h: number, s: number, c: string, snow = false, dark = '#0d1a14') {
  g.fillStyle = dark;
  g.fillRect(x - 2.5 * s, base - h * 0.18, 5 * s, h * 0.18);
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const tw = (h * 0.42 * (tiers - i)) / tiers + 6 * s;
    const ty = base - h * 0.14 - (i * h * 0.8) / tiers;
    const grad = g.createLinearGradient(x - tw, 0, x + tw, 0);
    grad.addColorStop(0, shade(c, -0.25));
    grad.addColorStop(0.55, c);
    grad.addColorStop(1, shade(c, -0.35));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - tw, ty);
    g.lineTo(x, ty - h * 0.36);
    g.lineTo(x + tw, ty);
    g.closePath();
    g.fill();
    if (snow) {
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.moveTo(x - tw * 0.55, ty - h * 0.14);
      g.quadraticCurveTo(x, ty - h * 0.2, x + tw * 0.55, ty - h * 0.14);
      g.lineTo(x, ty - h * 0.36);
      g.closePath();
      g.fill();
    }
  }
}

function roundTree(g: G, x: number, base: number, h: number, s: number, r: () => number, greens = ['#2f7d32', '#3f9a3c', '#58b24a']) {
  g.fillStyle = '#5b3d26';
  g.beginPath();
  g.moveTo(x - 4 * s, base);
  g.lineTo(x - 2.5 * s, base - h * 0.5);
  g.lineTo(x + 2.5 * s, base - h * 0.5);
  g.lineTo(x + 4 * s, base);
  g.fill();
  const cy = base - h * 0.62, rad = h * 0.3;
  greens.forEach((c, i) => {
    g.fillStyle = c;
    for (let k = 0; k < 6; k++) {
      const a = r() * TAU, d = r() * rad * (0.6 - i * 0.12);
      g.beginPath();
      g.arc(x + Math.cos(a) * d - i * 2 * s, cy + Math.sin(a) * d * 0.7 - i * 3 * s, rad * (0.55 - i * 0.08), 0, TAU);
      g.fill();
    }
  });
}

function birch(g: G, x: number, base: number, h: number, s: number) {
  g.fillStyle = '#eceae4';
  g.fillRect(x - 3 * s, base - h, 6 * s, h);
  g.fillStyle = '#2b2b2b';
  for (let i = 0; i < 7; i++) g.fillRect(x - 3 * s + (i % 2) * 3 * s, base - h + (i * h) / 7 + 4 * s, 3 * s, 1.6 * s);
  g.strokeStyle = '#d9d6cf';
  g.lineWidth = 1.5 * s;
  for (let i = 0; i < 4; i++) {
    const y = base - h * (0.55 + i * 0.1), dir = i % 2 ? 1 : -1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dir * h * 0.18, y - h * 0.12);
    g.stroke();
  }
}

function deadTree(g: G, x: number, base: number, h: number, s: number, c = '#1a0d0a') {
  g.strokeStyle = c;
  g.lineCap = 'round';
  const branch = (x0: number, y0: number, len: number, ang: number, wdt: number, d: number) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    g.lineWidth = wdt;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    if (d > 0) {
      branch(x1, y1, len * 0.7, ang - 0.5, wdt * 0.65, d - 1);
      branch(x1, y1, len * 0.65, ang + 0.45, wdt * 0.65, d - 1);
    }
  };
  branch(x, base, h * 0.42, -Math.PI / 2, 6 * s, 3);
}

function house(g: G, x: number, base: number, w: number, h: number, s: number, wall: string, roof: string, lit: boolean, r: () => number) {
  // chimney
  g.fillStyle = shade(roof, -0.2);
  g.fillRect(x + w * 0.62, base - h - h * 0.45, w * 0.1, h * 0.35);
  // walls with side shading
  const grad = g.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, wall);
  grad.addColorStop(1, shade(wall, -0.18));
  g.fillStyle = grad;
  g.fillRect(x, base - h, w, h);
  // roof
  g.fillStyle = roof;
  g.beginPath();
  g.moveTo(x - w * 0.08, base - h);
  g.lineTo(x + w / 2, base - h - h * 0.55);
  g.lineTo(x + w * 1.08, base - h);
  g.closePath();
  g.fill();
  g.strokeStyle = shade(roof, -0.3);
  g.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(x - w * 0.08 + (w * 0.58 * i) / 4, base - h - (h * 0.55 * i) / 4);
    g.lineTo(x + w * 1.08 - (w * 0.58 * i) / 4, base - h - (h * 0.55 * i) / 4);
    g.stroke();
  }
  // windows + door
  const win = (wx: number, wy: number) => {
    g.fillStyle = '#f5f1e6';
    g.fillRect(wx - 1.5 * s, wy - 1.5 * s, w * 0.2 + 3 * s, h * 0.24 + 3 * s);
    g.fillStyle = lit ? (r() < 0.75 ? '#ffd982' : '#6b7a8c') : '#8fb8d8';
    g.fillRect(wx, wy, w * 0.2, h * 0.24);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(wx + w * 0.02, wy + h * 0.02, w * 0.06, h * 0.08);
    g.strokeStyle = '#f5f1e6';
    g.lineWidth = 1.2 * s;
    g.beginPath();
    g.moveTo(wx + w * 0.1, wy);
    g.lineTo(wx + w * 0.1, wy + h * 0.24);
    g.moveTo(wx, wy + h * 0.12);
    g.lineTo(wx + w * 0.2, wy + h * 0.12);
    g.stroke();
  };
  win(x + w * 0.12, base - h * 0.78);
  win(x + w * 0.68, base - h * 0.78);
  g.fillStyle = shade(wall, -0.45);
  g.fillRect(x + w * 0.42, base - h * 0.48, w * 0.18, h * 0.48);
  g.fillStyle = '#e6c35c';
  g.beginPath();
  g.arc(x + w * 0.56, base - h * 0.24, 1.5 * s, 0, TAU);
  g.fill();
}

function cabin(g: G, x: number, base: number, w: number, h: number, s: number, snow: boolean) {
  g.fillStyle = '#4a2e1c';
  g.fillRect(x + w * 0.7, base - h - h * 0.5, w * 0.1, h * 0.4);
  for (let i = 0; i < 6; i++) {
    g.fillStyle = i % 2 ? '#7a4f30' : '#6b4429';
    g.fillRect(x, base - h + (i * h) / 6, w, h / 6 + 0.5);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.arc(x + 2 * s, base - h + (i + 0.5) * (h / 6), h / 14, 0, TAU);
    g.arc(x + w - 2 * s, base - h + (i + 0.5) * (h / 6), h / 14, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#3b2416';
  g.beginPath();
  g.moveTo(x - w * 0.12, base - h);
  g.lineTo(x + w / 2, base - h - h * 0.6);
  g.lineTo(x + w * 1.12, base - h);
  g.closePath();
  g.fill();
  if (snow) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x - w * 0.14, base - h + 2 * s);
    g.lineTo(x + w / 2, base - h - h * 0.62);
    g.lineTo(x + w * 1.14, base - h + 2 * s);
    g.lineTo(x + w * 1.0, base - h - 2 * s);
    g.lineTo(x + w / 2, base - h - h * 0.48);
    g.lineTo(x, base - h - 2 * s);
    g.closePath();
    g.fill();
  }
  // warm windows with glow
  for (const wx of [x + w * 0.14, x + w * 0.62]) {
    const glow = g.createRadialGradient(wx + w * 0.12, base - h * 0.55, 1, wx + w * 0.12, base - h * 0.55, w * 0.45);
    glow.addColorStop(0, 'rgba(255,190,90,0.45)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = glow;
    g.fillRect(wx - w * 0.35, base - h * 1.1, w * 0.95, h);
    g.fillStyle = '#ffc761';
    g.fillRect(wx, base - h * 0.72, w * 0.24, h * 0.32);
    g.fillStyle = '#4a2e1c';
    g.fillRect(wx + w * 0.11, base - h * 0.72, 1.5 * s, h * 0.32);
  }
}

function hills(g: G, w: number, base: number, amp: number, n: number, c: string | CanvasGradient, phase: number) {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(0, base + 2);
  for (let x = 0; x <= w; x += 4) {
    const t = (x / w) * TAU;
    g.lineTo(x, base - amp * (0.55 + 0.25 * Math.sin(t * n + phase) + 0.2 * Math.sin(t * n * 2 + phase * 1.7)));
  }
  g.lineTo(w, base + 2);
  g.closePath();
  g.fill();
}
function peaks(g: G, w: number, base: number, amp: number, n: number, c: string, snow: string | null, r: () => number) {
  const pts: [number, number][] = [[0, base]];
  const step = w / n;
  for (let i = 0; i <= n; i++) pts.push([i * step + (i > 0 && i < n ? (r() - 0.5) * step * 0.3 : 0), base - amp * (0.45 + (i % 2 ? 0.55 : 0.15) * (0.7 + r() * 0.3))]);
  pts[pts.length - 1]![1] = pts[1]![1]; // seamless
  pts.push([w, base]);
  g.fillStyle = c;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  if (snow)
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i]!;
      if (y > base - amp * 0.75) continue;
      g.fillStyle = snow;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - step * 0.16, y + amp * 0.18);
      g.lineTo(x - step * 0.05, y + amp * 0.14);
      g.lineTo(x + step * 0.03, y + amp * 0.2);
      g.lineTo(x + step * 0.16, y + amp * 0.17);
      g.closePath();
      g.fill();
    }
}

// ---------------------------------------------------------------- worlds

type Layer = { key: string; wUnits: number; k: number; top: number; paint: Paint };

/** Heights in world units above the ground line; each layer's tile bottom sits on the ground. */
function layers(world: WorldId): Layer[] {
  switch (world) {
    case 'kitchen':
      return [
        {
          key: 'k-wall',
          wUnits: 900,
          k: 0.25,
          top: 340,
          paint(g, w, h, s) {
            g.fillStyle = '#3a2f2c';
            g.fillRect(0, 0, w, h);
            const t = 26 * s;
            for (let y = h; y > 0; y -= t)
              for (let x = 0; x < w; x += t) {
                g.fillStyle = (Math.floor(x / t) + Math.floor(y / t)) % 2 ? '#463935' : '#4d3f3a';
                g.fillRect(x + 1, y - t + 1, t - 2, t - 2);
              }
            // window with a night city
            const wx = w * 0.12, wy = h - 250 * s, ww = 190 * s, wh = 140 * s;
            g.fillStyle = '#0d1630';
            g.fillRect(wx, wy, ww, wh);
            const r = rng(7);
            for (let i = 0; i < 9; i++) {
              const bw = (14 + r() * 18) * s, bh = (40 + r() * 80) * s, bx = wx + (i * ww) / 9;
              g.fillStyle = '#1b2547';
              g.fillRect(bx, wy + wh - bh, bw, bh);
              for (let yy = wy + wh - bh + 5 * s; yy < wy + wh - 4 * s; yy += 8 * s)
                for (let xx = bx + 3 * s; xx < bx + bw - 3 * s; xx += 6 * s) if (r() < 0.45) {
                  g.fillStyle = r() < 0.8 ? '#ffd27a' : '#9fd0ff';
                  g.fillRect(xx, yy, 2.5 * s, 3 * s);
                }
            }
            g.fillStyle = 'rgba(255,255,255,0.9)';
            g.beginPath();
            g.arc(wx + ww * 0.8, wy + 26 * s, 12 * s, 0, TAU);
            g.fill();
            g.strokeStyle = '#e8e2d6';
            g.lineWidth = 6 * s;
            g.strokeRect(wx, wy, ww, wh);
            g.lineWidth = 3 * s;
            g.beginPath();
            g.moveTo(wx + ww / 2, wy);
            g.lineTo(wx + ww / 2, wy + wh);
            g.stroke();
            g.fillStyle = '#e8e2d6';
            g.fillRect(wx - 10 * s, wy + wh, ww + 20 * s, 7 * s);
            // wall cabinets
            const cx = w * 0.5;
            for (let i = 0; i < 3; i++) {
              const x = cx + i * 72 * s;
              g.fillStyle = '#7a5236';
              g.fillRect(x, h - 300 * s, 68 * s, 96 * s);
              g.fillStyle = '#8c5f3f';
              g.fillRect(x + 5 * s, h - 295 * s, 58 * s, 86 * s);
              g.fillStyle = '#d8c08a';
              g.fillRect(x + 54 * s, h - 260 * s, 3 * s, 16 * s);
            }
            // pan rail with hanging pans and utensils
            g.fillStyle = '#9aa3ad';
            g.fillRect(cx, h - 184 * s, 216 * s, 4 * s);
            for (let i = 0; i < 5; i++) {
              const x = cx + 18 * s + i * 44 * s;
              g.strokeStyle = '#9aa3ad';
              g.lineWidth = 1.5 * s;
              g.beginPath();
              g.moveTo(x, h - 180 * s);
              g.lineTo(x, h - 168 * s);
              g.stroke();
              if (i % 2 === 0) {
                g.fillStyle = '#2c2f33';
                g.beginPath();
                g.arc(x, h - 150 * s, 15 * s, 0, TAU);
                g.fill();
                g.fillStyle = '#3e4247';
                g.beginPath();
                g.arc(x - 3 * s, h - 153 * s, 9 * s, 0, TAU);
                g.fill();
                g.fillStyle = '#2c2f33';
                g.fillRect(x - 2 * s, h - 168 * s, 4 * s, 6 * s);
              } else {
                g.fillStyle = '#b9c0c8';
                g.fillRect(x - 2 * s, h - 168 * s, 4 * s, 26 * s);
                g.beginPath();
                g.ellipse(x, h - 136 * s, 6 * s, 9 * s, 0, 0, TAU);
                g.fill();
              }
            }
            // spice shelf
            g.fillStyle = '#5a3d2a';
            g.fillRect(w * 0.12 - 10 * s, h - 80 * s, 220 * s, 6 * s);
            const jars = ['#c8553d', '#e0a458', '#7aa95c', '#d9d0c1', '#b5651d', '#f2e3b3'];
            jars.forEach((c, i) => {
              const x = w * 0.12 + i * 34 * s, jh = (24 + (i % 3) * 8) * s;
              g.fillStyle = 'rgba(255,255,255,0.2)';
              g.fillRect(x, h - 80 * s - jh, 24 * s, jh);
              g.fillStyle = c;
              g.fillRect(x + 2 * s, h - 80 * s - jh * 0.8, 20 * s, jh * 0.8);
              g.fillStyle = '#3b2a20';
              g.fillRect(x - 1 * s, h - 80 * s - jh - 5 * s, 26 * s, 5 * s);
            });
          },
        },
      ];
    case 'woods':
      return [
        {
          key: 'w-far',
          wUnits: 1200,
          k: 0.06,
          top: 200,
          paint(g, w, h) {
            const r = rng(11);
            peaks(g, w, h, h * 0.9, 6, '#1a2744', null, r);
          },
        },
        {
          key: 'w-mid',
          wUnits: 900,
          k: 0.18,
          top: 230,
          paint(g, w, h, s) {
            const r = rng(12);
            for (let i = 0; i < 18; i++) {
              const x = (i / 18) * w + r() * 30 * s, th = (120 + r() * 100) * s;
              wrap(w, x, 60 * s, (xx) => pine(g, xx, h, th, s, '#1b3330', false, '#0b1614'));
            }
          },
        },
        {
          key: 'w-near',
          wUnits: 1000,
          k: 0.42,
          top: 260,
          paint(g, w, h, s) {
            const r = rng(13);
            wrap(w, w * 0.55, 120 * s, (x) => cabin(g, x, h, 110 * s, 70 * s, s, false));
            for (let i = 0; i < 9; i++) {
              const x = (i / 9) * w + r() * 40 * s;
              if (Math.abs(x - w * 0.6) < 110 * s) continue;
              const th = (170 + r() * 80) * s;
              wrap(w, x, 70 * s, (xx) => pine(g, xx, h, th, s, '#24493a', false, '#2a1a10'));
            }
          },
        },
      ];
    case 'garden':
      return [
        {
          key: 'g-far',
          wUnits: 1400,
          k: 0.08,
          top: 120,
          paint(g, w, h, s) {
            const grad = g.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, '#a6d98a');
            grad.addColorStop(1, '#8cc56e');
            hills(g, w, h, h * 0.8, 3, grad, 0.4);
            const r = rng(21);
            for (let i = 0; i < 26; i++) {
              const x = r() * w, y = h - r() * h * 0.35;
              g.fillStyle = r() < 0.5 ? '#6fae55' : '#5d9c47';
              g.beginPath();
              g.arc(x, y - 6 * s, 6 * s, 0, TAU);
              g.fill();
            }
          },
        },
        {
          key: 'g-mid',
          wUnits: 1100,
          k: 0.3,
          top: 190,
          paint(g, w, h, s) {
            const r = rng(22);
            const walls = ['#f2e6cf', '#d9e7f2', '#f7d9c4', '#e8f0e0', '#fff5d6'];
            const roofs = ['#b5452c', '#5b6b7a', '#8a4b2e', '#a33b3b', '#6d4c3a'];
            let x = 20 * s, i = 0;
            while (x < w - 140 * s) {
              const hw = (90 + r() * 40) * s, hh = (60 + r() * 30) * s;
              house(g, x, h, hw, hh, s, walls[i % walls.length]!, roofs[(i * 2) % roofs.length]!, false, r);
              x += hw + 24 * s;
              roundTree(g, x - 8 * s, h, (90 + r() * 40) * s, s, r);
              x += 40 * s + r() * 30 * s;
              i++;
            }
          },
        },
        {
          key: 'g-near',
          wUnits: 800,
          k: 0.62,
          top: 70,
          paint(g, w, h, s) {
            const r = rng(23);
            // hedge
            for (let x = -10 * s; x < w + 20 * s; x += 16 * s) {
              g.fillStyle = r() < 0.5 ? '#3f8a3a' : '#357a31';
              g.beginPath();
              g.arc(x, h - 30 * s - r() * 6 * s, 16 * s, 0, TAU);
              g.fill();
            }
            g.fillStyle = '#357a31';
            g.fillRect(0, h - 30 * s, w, 30 * s);
            // white fence in front of the hedge
            const fs = 20 * s;
            for (let x = 0; x < w; x += fs) {
              g.fillStyle = '#f7f1e3';
              g.beginPath();
              g.moveTo(x + 3 * s, h);
              g.lineTo(x + 3 * s, h - 40 * s);
              g.lineTo(x + 7 * s, h - 46 * s);
              g.lineTo(x + 11 * s, h - 40 * s);
              g.lineTo(x + 11 * s, h);
              g.fill();
              g.fillStyle = 'rgba(0,0,0,0.08)';
              g.fillRect(x + 9 * s, h - 40 * s, 2 * s, 40 * s);
            }
            g.fillStyle = '#efe7d4';
            g.fillRect(0, h - 32 * s, w, 5 * s);
            g.fillRect(0, h - 14 * s, w, 5 * s);
            // flowers
            for (let i = 0; i < 40; i++) {
              const x = r() * w;
              const c = ['#ff6b6b', '#ffd93d', '#ffffff', '#ff9f43', '#f78fb3'][Math.floor(r() * 5)]!;
              g.strokeStyle = '#2f6b2a';
              g.lineWidth = 1;
              g.beginPath();
              g.moveTo(x, h);
              g.lineTo(x, h - 8 * s);
              g.stroke();
              g.fillStyle = c;
              g.beginPath();
              g.arc(x, h - 9 * s, 2.6 * s, 0, TAU);
              g.fill();
            }
          },
        },
      ];
    case 'pond':
      return [
        {
          key: 'p-far',
          wUnits: 1300,
          k: 0.05,
          top: 220,
          paint(g, w, h) {
            const r = rng(31);
            peaks(g, w, h, h * 0.95, 5, '#8aa3c2', '#ffffff', r);
          },
        },
        {
          key: 'p-mid',
          wUnits: 1000,
          k: 0.2,
          top: 210,
          paint(g, w, h, s) {
            const r = rng(32);
            g.fillStyle = '#f2f7fd';
            hills(g, w, h, 40 * s, 2, '#f2f7fd', 1);
            wrap(w, w * 0.3, 120 * s, (x) => cabin(g, x, h - 8 * s, 100 * s, 62 * s, s, true));
            for (let i = 0; i < 16; i++) {
              const x = (i / 16) * w + r() * 30 * s;
              if (Math.abs(x - w * 0.34) < 90 * s) continue;
              const th = (110 + r() * 90) * s;
              wrap(w, x, 60 * s, (xx) => pine(g, xx, h - 4 * s, th, s, '#2e5a4c', true, '#3a2a1e'));
            }
          },
        },
        {
          key: 'p-near',
          wUnits: 800,
          k: 0.55,
          top: 200,
          paint(g, w, h, s) {
            const r = rng(33);
            hills(g, w, h, 24 * s, 3, '#ffffff', 2);
            for (let i = 0; i < 5; i++) {
              const x = (i / 5) * w + r() * 60 * s;
              wrap(w, x, 40 * s, (xx) => birch(g, xx, h - 6 * s, (130 + r() * 50) * s, s));
            }
          },
        },
      ];
    case 'volcano':
      return [
        {
          key: 'v-far',
          wUnits: 1500,
          k: 0.04,
          top: 260,
          paint(g, w, h, s) {
            const cx = w * 0.5;
            g.fillStyle = '#2b100c';
            g.beginPath();
            g.moveTo(cx - 420 * s, h);
            g.lineTo(cx - 60 * s, h - 230 * s);
            g.lineTo(cx + 60 * s, h - 236 * s);
            g.lineTo(cx + 420 * s, h);
            g.closePath();
            g.fill();
            // lava streams
            g.strokeStyle = '#ff6a1f';
            g.lineWidth = 4 * s;
            g.lineCap = 'round';
            for (const [dx, bend] of [
              [-30, -60],
              [20, 50],
              [-5, -15],
            ] as const) {
              g.beginPath();
              g.moveTo(cx + dx * s, h - 228 * s);
              g.quadraticCurveTo(cx + (dx + bend) * s, h - 130 * s, cx + (dx + bend * 2.2) * s, h - 10 * s);
              g.stroke();
            }
            const glow = g.createRadialGradient(cx, h - 232 * s, 2, cx, h - 232 * s, 90 * s);
            glow.addColorStop(0, 'rgba(255,170,60,0.9)');
            glow.addColorStop(1, 'rgba(255,90,20,0)');
            g.fillStyle = glow;
            g.fillRect(cx - 90 * s, h - 320 * s, 180 * s, 180 * s);
            g.fillStyle = '#3a1612';
            g.beginPath();
            g.moveTo(0, h);
            g.lineTo(w * 0.15, h - 70 * s);
            g.lineTo(w * 0.28, h);
            g.moveTo(w * 0.7, h);
            g.lineTo(w * 0.86, h - 90 * s);
            g.lineTo(w, h);
            g.fill();
          },
        },
        {
          key: 'v-mid',
          wUnits: 900,
          k: 0.25,
          top: 200,
          paint(g, w, h, s) {
            const r = rng(42);
            const pts: [number, number][] = [[0, h]];
            for (let x = 0; x <= w; x += 30 * s) pts.push([x, h - (30 + r() * 50) * s]);
            pts[pts.length - 1]![1] = pts[1]![1];
            pts.push([w, h]);
            g.fillStyle = '#2a1410';
            g.beginPath();
            pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.closePath();
            g.fill();
            for (let i = 0; i < 6; i++) {
              const x = (i / 6) * w + r() * 50 * s;
              wrap(w, x, 60 * s, (xx) => deadTree(g, xx, h - 30 * s, (100 + r() * 70) * s, s));
            }
          },
        },
        {
          key: 'v-near',
          wUnits: 700,
          k: 0.55,
          top: 90,
          paint(g, w, h, s) {
            const r = rng(43);
            for (let i = 0; i < 9; i++) {
              const x = (i / 9) * w + r() * 30 * s, rw = (30 + r() * 40) * s, rh = (20 + r() * 40) * s;
              wrap(w, x, rw, (xx) => {
                g.fillStyle = '#1c0e0b';
                g.beginPath();
                g.moveTo(xx - rw / 2, h);
                g.lineTo(xx - rw * 0.3, h - rh);
                g.lineTo(xx + rw * 0.1, h - rh * 1.1);
                g.lineTo(xx + rw / 2, h);
                g.fill();
                g.strokeStyle = 'rgba(255,110,30,0.8)';
                g.lineWidth = 1.5 * s;
                g.beginPath();
                g.moveTo(xx - rw * 0.2, h - rh * 0.7);
                g.lineTo(xx, h - rh * 0.4);
                g.lineTo(xx + rw * 0.15, h - rh * 0.1);
                g.stroke();
              });
            }
          },
        },
      ];
  }
}

const SKY: Record<WorldId, [string, string]> = {
  kitchen: ['#2a2220', '#3a2f2c'],
  woods: ['#070d22', '#22335a'],
  garden: ['#5fb4ef', '#d8f0ff'],
  pond: ['#8fa9cc', '#eef4fb'],
  volcano: ['#1a0707', '#9a3818'],
};

/** Paints the sky, sun or moon, the parallax layers and the moving effects of a world. */
export function drawWorld(ctx: G, v: SceneView, world: WorldId, camX: number, time: number) {
  const [top, bottom] = SKY[world];
  const sky = ctx.createLinearGradient(0, 0, 0, v.groundY);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, v.W, v.groundY + 2);
  const s = v.s;

  // sky objects
  if (world === 'woods') {
    for (let i = 0; i < 60; i++) {
      const x = (i * 157) % v.W, y = ((i * 97) % Math.max(1, v.groundY * 0.6));
      ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(time * 0.8 + i))})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    const mx = v.W * 0.78, my = v.groundY * 0.18;
    const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 90 * s);
    glow.addColorStop(0, 'rgba(240,240,210,0.5)');
    glow.addColorStop(1, 'rgba(240,240,210,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(mx - 90 * s, my - 90 * s, 180 * s, 180 * s);
    ctx.fillStyle = '#f4f1d8';
    ctx.beginPath();
    ctx.arc(mx, my, 20 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(200,200,170,0.5)';
    ctx.beginPath();
    ctx.arc(mx - 6 * s, my - 4 * s, 4 * s, 0, TAU);
    ctx.arc(mx + 7 * s, my + 5 * s, 3 * s, 0, TAU);
    ctx.fill();
  }
  if (world === 'garden') {
    const sx = v.W * 0.82, sy = v.groundY * 0.16;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(time * 0.1);
    ctx.fillStyle = 'rgba(255,240,170,0.18)';
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU / 12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-8 * s, 120 * s);
      ctx.lineTo(8 * s, 120 * s);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#fff2a8';
    ctx.beginPath();
    ctx.arc(sx, sy, 24 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 5; i++) {
      const x = ((i * 300 - camX * s * 0.04 + time * 8 * s) % (v.W + 260) + v.W + 260) % (v.W + 260) - 130;
      const y = (34 + (i % 3) * 30) * s;
      for (const [dx, dy, r] of [
        [0, 4, 20],
        [22, -6, 26],
        [48, 2, 22],
        [70, 8, 16],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU);
        ctx.fill();
      }
    }
    // a few birds
    ctx.strokeStyle = 'rgba(40,40,60,0.7)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const bx = ((time * 30 + i * 140) % (v.W + 100)) - 50, by = (60 + i * 18) * s + Math.sin(time * 2 + i) * 6;
      const f = Math.sin(time * 10 + i) * 4 * s;
      ctx.beginPath();
      ctx.moveTo(bx - 7 * s, by - f);
      ctx.quadraticCurveTo(bx - 3 * s, by - 4 * s, bx, by);
      ctx.quadraticCurveTo(bx + 3 * s, by - 4 * s, bx + 7 * s, by - f);
      ctx.stroke();
    }
  }
  if (world === 'pond') {
    ctx.fillStyle = 'rgba(255,255,240,0.8)';
    ctx.beginPath();
    ctx.arc(v.W * 0.2, v.groundY * 0.22, 18 * s, 0, TAU);
    ctx.fill();
  }
  if (world === 'volcano') {
    for (let i = 0; i < 6; i++) {
      const x = ((i * 260 - camX * s * 0.02 + time * 10 * s) % (v.W + 300) + v.W + 300) % (v.W + 300) - 150;
      ctx.fillStyle = 'rgba(40,20,18,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, (40 + (i % 3) * 28) * s, 90 * s, 22 * s, 0, 0, TAU);
      ctx.fill();
    }
  }

  // parallax layers
  for (const L of layers(world)) {
    const h = L.top * s;
    const t = tile(L.key, v, L.wUnits, h, L.paint);
    slide(ctx, v, t, camX, L.k, v.groundY - h + 1);
    if (world === 'woods' && L.key === 'w-mid') {
      // drifting fog between the tree layers
      const fy = v.groundY - 70 * s;
      for (let i = 0; i < 4; i++) {
        const fx = ((i * 260 + time * 12 * s - camX * s * 0.3) % (v.W + 400) + v.W + 400) % (v.W + 400) - 200;
        const fog = ctx.createRadialGradient(fx, fy, 4, fx, fy, 160 * s);
        fog.addColorStop(0, 'rgba(180,200,230,0.22)');
        fog.addColorStop(1, 'rgba(180,200,230,0)');
        ctx.fillStyle = fog;
        ctx.fillRect(fx - 160 * s, fy - 80 * s, 320 * s, 160 * s);
      }
    }
  }

  // chimney smoke (woods + pond cabins) and moving particles
  if (world === 'woods' || world === 'pond') {
    const L = layers(world).find((l) => l.key === (world === 'woods' ? 'w-near' : 'p-mid'))!;
    const tw = Math.ceil(L.wUnits * s);
    const cabinX = (world === 'woods' ? 0.55 * tw + 110 * s * 0.75 : 0.3 * tw + 100 * s * 0.75);
    const chimTop = v.groundY - (world === 'woods' ? 70 * s * 1.5 : 8 * s + 62 * s * 1.5);
    let ox = -((camX * s * L.k) % tw);
    if (ox > 0) ox -= tw;
    for (let x0 = ox; x0 < v.W + tw; x0 += tw) {
      const cx = x0 + cabinX;
      if (cx < -60 || cx > v.W + 60) continue;
      for (let i = 0; i < 5; i++) {
        const p = (time * 0.35 + i / 5) % 1;
        ctx.fillStyle = `rgba(220,220,225,${0.4 * (1 - p)})`;
        ctx.beginPath();
        ctx.arc(cx + Math.sin(time + i) * 6 * s + p * 20 * s, chimTop - p * 70 * s, (5 + p * 12) * s, 0, TAU);
        ctx.fill();
      }
    }
  }
  if (world === 'woods') {
    for (let i = 0; i < 16; i++) {
      const x = ((i * 97 - camX * s * 0.5) % v.W + v.W) % v.W;
      const y = v.groundY * (0.45 + ((i * 53) % 45) / 100) + Math.sin(time * 1.4 + i) * 8;
      const a = 0.35 + 0.4 * Math.sin(time * 3 + i * 2);
      const gl = ctx.createRadialGradient(x, y, 0, x, y, 6 * s);
      gl.addColorStop(0, `rgba(255,236,120,${a})`);
      gl.addColorStop(1, 'rgba(255,236,120,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(x - 6 * s, y - 6 * s, 12 * s, 12 * s);
    }
  }
  if (world === 'pond') {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 70; i++) {
      const sp = 1 + (i % 3) * 0.5;
      const x = ((i * 53 - camX * s * 0.5 * sp + Math.sin(time + i) * 10) % v.W + v.W) % v.W;
      const y = (i * 71 + time * 36 * sp) % v.groundY;
      ctx.beginPath();
      ctx.arc(x, y, (1 + (i % 3) * 0.7) * s, 0, TAU);
      ctx.fill();
    }
  }
  if (world === 'volcano') {
    for (let i = 0; i < 26; i++) {
      const x = ((i * 89 - camX * s * 0.45) % v.W + v.W) % v.W;
      const y = v.groundY - ((i * 37 + time * 34 * (1 + (i % 4) * 0.3)) % v.groundY);
      ctx.fillStyle = `rgba(255,${150 + (i % 3) * 30},60,${0.5 + 0.4 * Math.sin(time * 5 + i)})`;
      ctx.fillRect(x, y, 2 * s, 2 * s);
    }
    const heat = ctx.createLinearGradient(0, v.groundY - 120 * s, 0, v.groundY);
    heat.addColorStop(0, 'rgba(255,90,20,0)');
    heat.addColorStop(1, `rgba(255,90,20,${0.18 + 0.06 * Math.sin(time * 3)})`);
    ctx.fillStyle = heat;
    ctx.fillRect(0, v.groundY - 120 * s, v.W, 120 * s);
  }
  if (world === 'kitchen') {
    // warm light from the window side
    const g = ctx.createRadialGradient(v.W * 0.3, v.groundY * 0.3, 10, v.W * 0.3, v.groundY * 0.3, v.W);
    g.addColorStop(0, 'rgba(255,200,130,0.14)');
    g.addColorStop(1, 'rgba(255,200,130,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, v.W, v.groundY);
  }
}

// ---------------------------------------------------------------- ground

const GROUND_PAINT: Record<WorldId, Paint> = {
  kitchen(g, w, h, s) {
    // wooden counter top, then cabinet doors below
    const top = g.createLinearGradient(0, 0, 0, 14 * s);
    top.addColorStop(0, '#c49a6c');
    top.addColorStop(1, '#8a6442');
    g.fillStyle = top;
    g.fillRect(0, 0, w, 14 * s);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(0, 0, w, 2 * s);
    g.fillStyle = '#5a3f2c';
    g.fillRect(0, 14 * s, w, h);
    for (let x = 0; x < w; x += 90 * s) {
      g.fillStyle = '#6b4b34';
      g.fillRect(x + 6 * s, 24 * s, 78 * s, h);
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.strokeRect(x + 14 * s, 32 * s, 62 * s, h);
      g.fillStyle = '#d8c08a';
      g.fillRect(x + 40 * s, 44 * s, 10 * s, 3 * s);
    }
  },
  woods(g, w, h, s) {
    const r = rng(51);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3b2a1b');
    grad.addColorStop(1, '#1f150d');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f5a2a';
    g.fillRect(0, 0, w, 8 * s);
    for (let i = 0; i < 50; i++) {
      g.fillStyle = r() < 0.5 ? '#4a3726' : '#2b1e13';
      g.beginPath();
      g.ellipse(r() * w, 14 * s + r() * h, (3 + r() * 6) * s, (2 + r() * 3) * s, 0, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#5a3d26';
    g.lineWidth = 2 * s;
    for (let i = 0; i < 6; i++) {
      const x = r() * w;
      g.beginPath();
      g.moveTo(x, 8 * s);
      g.bezierCurveTo(x + 20 * s, 30 * s, x - 10 * s, 50 * s, x + 30 * s, 80 * s);
      g.stroke();
    }
    for (let i = 0; i < 18; i++) {
      const x = r() * w;
      g.fillStyle = r() < 0.5 ? '#3f7a38' : '#2f6a2c';
      for (let k = -2; k <= 2; k++) {
        g.beginPath();
        g.ellipse(x + k * 4 * s, 2 * s, 2 * s, 8 * s, k * 0.35, 0, TAU);
        g.fill();
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = r() * w;
      g.fillStyle = '#f2e6cf';
      g.fillRect(x - 1 * s, -1 * s, 2.5 * s, 6 * s);
      g.fillStyle = '#d64545';
      g.beginPath();
      g.arc(x, -2 * s, 5 * s, Math.PI, TAU);
      g.fill();
    }
  },
  garden(g, w, h, s) {
    const r = rng(52);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#8a5d38');
    grad.addColorStop(1, '#5a3a22');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let y = 30 * s; y < h; y += 40 * s) {
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(0, y, w, 3 * s);
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = r() < 0.5 ? '#a5a093' : '#8d887c';
      g.beginPath();
      g.ellipse(r() * w, 16 * s + r() * h, (2 + r() * 5) * s, (1.5 + r() * 3) * s, 0, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#5fb043';
    g.fillRect(0, 0, w, 10 * s);
    for (let x = 0; x < w; x += 4 * s) {
      g.fillStyle = r() < 0.5 ? '#4c9a35' : '#6cc04f';
      g.beginPath();
      g.moveTo(x, 4 * s);
      g.lineTo(x + 2 * s, -(4 + r() * 6) * s);
      g.lineTo(x + 4 * s, 4 * s);
      g.fill();
    }
  },
  pond(g, w, h, s) {
    const r = rng(53);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#d8f0ff');
    grad.addColorStop(1, '#8cc4e8');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 1;
    for (let i = 0; i < 18; i++) {
      let x = r() * w, y = 14 * s + r() * h * 0.8;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (r() - 0.3) * 30 * s;
        y += (r() - 0.5) * 14 * s;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 6; i++) g.fillRect(r() * w, 18 * s + r() * h * 0.5, (30 + r() * 60) * s, 2 * s);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, 8 * s);
    for (let x = 0; x <= w; x += 20 * s) g.quadraticCurveTo(x + 10 * s, (2 + r() * 6) * s, x + 20 * s, 8 * s);
    g.lineTo(w, 0);
    g.lineTo(0, 0);
    g.fill();
  },
  volcano(g, w, h, s) {
    const r = rng(54);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3a221c');
    grad.addColorStop(1, '#170b08');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = r() < 0.5 ? '#2a1712' : '#4a2c24';
      g.beginPath();
      g.moveTo(r() * w, 10 * s + r() * h);
      g.lineTo(r() * w, 10 * s + r() * h);
      g.lineTo(r() * w, 10 * s + r() * h);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,110,30,0.75)';
    g.lineWidth = 1.6 * s;
    for (let i = 0; i < 9; i++) {
      let x = r() * w, y = 8 * s;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (r() - 0.5) * 24 * s;
        y += (6 + r() * 14) * s;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.fillStyle = '#4e2e25';
    g.fillRect(0, 0, w, 6 * s);
  },
};

export function drawGroundStrip(ctx: G, v: SceneView, world: WorldId, a: number, b: number, camX: number) {
  const h = v.H - v.groundY;
  const t = tile(`ground-${world}`, v, 600, h + 20 * v.s, GROUND_PAINT[world]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(a, v.groundY - 20 * v.s, b - a + 1, h + 20 * v.s);
  ctx.clip();
  // the ground moves with the frog (k = 1); tiles start a bit above the line for grass and mushrooms
  let x = -((camX * v.s) % t.w);
  if (x > 0) x -= t.w;
  for (; x < v.W; x += t.w) ctx.drawImage(t.img, x, v.groundY - 10 * v.s, t.w, t.h);
  ctx.restore();
}

/** Darkens the corners a little for depth. */
export function drawVignette(ctx: G, v: SceneView) {
  const t = tile('vignette', { ...v, s: 1 }, v.W, v.H, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.max(w, h) * 0.75);
    r.addColorStop(0, 'rgba(0,0,0,0)');
    r.addColorStop(1, 'rgba(0,0,0,0.38)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
  ctx.drawImage(t.img, 0, 0, t.w, t.h);
}

/** A soft contact shadow on the ground. */
export function shadow(ctx: G, x: number, groundY: number, w: number, lift: number) {
  const k = Math.max(0.25, 1 - lift / 160);
  ctx.fillStyle = `rgba(0,0,0,${0.28 * k})`;
  ctx.beginPath();
  ctx.ellipse(x, groundY + 2, (w / 2) * k, 4 * k, 0, 0, TAU);
  ctx.fill();
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (k < 0 ? c * k : (255 - c) * k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
