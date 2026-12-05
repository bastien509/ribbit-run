// Ribbit Run demo timeline (59.5 s). window.render(t) draws the frame at time t and waits for video seeks.
(() => {
  const $ = (id) => document.getElementById(id);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const p = (t, a, b) => clamp((t - a) / (b - a));
  const E = { out: (x) => 1 - Math.pow(1 - x, 3), inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), back: (x) => { const c1 = 1.6, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); } };
  const lerp = (a, b, x) => a + (b - a) * x;
  const set = (el, st) => { if (typeof el === 'string') el = $(el); if (el) Object.assign(el.style, st); };
  const rise = (el, t, a, d = 0.8, dy = 40) => { const x = E.out(p(t, a, a + d)); set(el, { opacity: x, transform: `translateY(${(1 - x) * dy}px)` }); };
  const slide = (el, t, a, d = 0.6) => { const x = E.out(p(t, a, a + d)); set(el, { opacity: x, transform: `translateX(${(1 - x) * 80}px)` }); };
  const pop = (el, t, a) => { const x = E.back(p(t, a, a + 0.55)); set(el, { opacity: p(t, a, a + 0.25), transform: `scale(${0.6 + 0.4 * x})` }); };
  const pending = [];
  const seek = (id, time) => {
    const v = $(id); if (!v) return;
    const target = Math.max(0, Math.min(time, (v.duration || 1e9) - 0.04));
    if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) return;
    pending.push(new Promise((res) => { const done = () => { v.removeEventListener('seeked', done); res(); }; v.addEventListener('seeked', done); v.currentTime = target; setTimeout(res, 4000); }));
  };
  const map = (lt, pts) => { if (lt <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) { const [ta, sa] = pts[i - 1], [tb, sb] = pts[i]; if (lt <= tb) return lerp(sa, sb, (lt - ta) / (tb - ta)); } return pts[pts.length - 1][1]; };
  const inn = (id, t, a) => { const x = E.out(p(t, a, a + 0.9)); set(id, { opacity: x, transform: `translateY(${(1 - x) * 60}px)` }); };

  const S = { s1: [0, 9.6], s2: [9.2, 17.5], s3: [17.2, 25.6], s4: [25.4, 30.0], s5: [29.8, 39.7], s6: [39.5, 46.0], s7: [45.8, 50.9], s8: [50.7, 57.7], s9: [57.3, 59.5] };
  const FADE = 0.4;

  // narration: [start, duration, text]  (trimmed, 1.05x)
  const VO = [
    [0.4, 8.74, "One evening, I found a tiny frog alone in the corner of my house. She was lost... and somewhere, her mom was waiting."],
    [9.45, 7.72, 'So I made Ribbit Run. Every day on Reddit, one little frog tries to get home, on the same path for everyone.'],
    [17.45, 7.81, 'Tap to hop. Hold to leap. Boiling pots, fire, holes, ice and lava stand in her way.'],
    [25.5, 4.19, 'You only have three hearts a day. Every fall breaks one.'],
    [29.95, 9.42, 'But she is never alone. Every frog that makes it home fills one shared rescue goal... and together, you win golden frogs for tomorrow.'],
    [39.65, 6.06, 'Red marks show where others fell. Each morning, a pinned recap crowns the Frog of the Day.'],
    [45.95, 4.7, 'Play every day, and she earns a scarf, a hat... even a crown.'],
    [50.9, 3.98, 'And when she finally reaches the pond... her mom is waiting.'],
    [55.15, 2.67, 'Ribbit Run. Will you bring her home today?'],
  ];
  const CUES = [];
  VO.forEach(([a, d, txt]) => {
    const parts = txt.replace(/\.\.\./g, '…').match(/[^.!?…,]+[.!?…,]?/g).map((s) => s.trim()).filter(Boolean);
    const merged = [];
    parts.forEach((s) => { if (merged.length && (merged[merged.length - 1].length < 30 || s.length < 20) && (merged[merged.length - 1] + s).length < 78) merged[merged.length - 1] += ' ' + s; else merged.push(s); });
    const total = merged.reduce((s, x) => s + x.length, 0);
    let c = a;
    merged.forEach((s) => { const dd = (d * s.length) / total; CUES.push([c, c + dd, s.replace(/,$/, '')]); c += dd; });
  });
  window.CUES = CUES; window.VO = VO;

  // soft rain over the opening
  const rain = $('rain'); const DROPS = [];
  if (rain) for (let i = 0; i < 70; i++) { const d = document.createElement('i'); d.style.left = `${(i * 131) % 1920}px`; rain.appendChild(d); DROPS.push({ d, off: (i * 197) % 1140, sp: 500 + (i * 37) % 300 }); }

  const scenes = {
    s1(t) {
      const z = lerp(2.25, 2.7, E.inOut(p(t, 0, 9.6)));
      set('v1', { transform: `scale(${z})` });
      seek('v1', map(t, [[0, 10.0], [9.6, 11.0]]));
      DROPS.forEach((r) => set(r.d, { transform: `translate(${-t * 40}px, ${((r.off + t * r.sp) % 1140) - 40}px)` }));
      rise('s1a', t, 0.8, 1.2, 30); rise('s1b', t, 5.0, 1.2, 30);
    },
    s2(t) {
      const a = 9.2, lt = t - a;
      inn('s2p', t, a + 0.2);
      rise('s2k', t, a + 0.3);
      const l = E.back(p(t, a + 0.5, a + 1.3)); set('s2logo', { opacity: p(t, a + 0.5, a + 0.8), transform: `scale(${0.75 + 0.25 * l})`, transformOrigin: '0 50%' });
      rise('s2s', t, a + 1.6, 0.7, 24);
      document.querySelectorAll('#s2chips .chip').forEach((c, i) => pop(c, t, a + 3.4 + i * 0.5));
      seek('v2', map(lt, [[0, 0.4], [8.3, 5.6]]));
    },
    s3(t) {
      const a = 17.2, lt = t - a;
      inn('s3s', t, a + 0.1);
      rise('s3k', t, a + 0.3); rise('s3t', t, a + 0.5, 0.7, 30);
      slide('c31', t, a + 0.4); slide('c32', t, a + 3.4);
      if (lt < 4.3) seek('v3', map(lt, [[0, 12.3], [4.3, 16.6]]));
      else seek('v3', map(lt, [[4.3, 49.6], [8.4, 53.6]]));
    },
    s4(t) {
      const a = 25.4, lt = t - a;
      inn('s4s', t, a + 0.1);
      rise('s4k', t, a + 0.2); rise('s4t', t, a + 0.4, 0.6, 30);
      ['h1', 'h2', 'h3'].forEach((h, i) => pop(h, t, a + 0.6 + i * 0.18));
      const br = p(t, a + 2.7, a + 3.3);
      set('h3', { filter: br > 0 ? `grayscale(${br}) brightness(${1 - br * 0.6})` : 'none', transform: br > 0 && br < 1 ? `scale(${1 + Math.sin(br * Math.PI) * 0.35}) rotate(${-br * 12}deg)` : undefined });
      rise('s4s2', t, a + 2.9, 0.6, 20);
      seek('v4', map(lt, [[0, 62.8], [4.6, 66.9]]));
    },
    s5(t) {
      const a = 29.8, lt = t - a;
      inn('s5s', t, a + 0.1);
      rise('s5k', t, a + 0.3); rise('s5t', t, a + 0.5, 0.8, 40);
      rise('s5bar', t, a + 1.2, 0.7, 30);
      const n = Math.round(50 * E.inOut(p(lt, 1.6, 7.2)));
      $('s5n').textContent = `${n} / 50${n >= 50 ? ' 🎉' : ''}`;
      set('s5fill', { width: `${(n / 50) * 100}%`, background: n >= 50 ? 'linear-gradient(90deg,#f5c518,#ffdc5a)' : '' });
      set('s5n', { color: n >= 50 ? 'var(--gold2)' : 'var(--frog2)' });
      slide('c51', t, a + 6.2);
      const segs = [['v5a', 0, 3.3, [[0, 31.0], [3.3, 34.3]]], ['v5b', 3.3, 6.6, [[3.3, 4.0], [6.6, 7.3]]], ['v5c', 6.6, 10, [[6.6, 4.6], [10, 8.0]]]];
      const s = segs.find(([, s0, s1]) => lt >= s0 && lt < s1) || (lt < 0 ? segs[0] : segs[2]);
      ['v5a', 'v5b', 'v5c'].forEach((id) => set(id, { opacity: id === s[0] ? 1 : 0 }));
      seek(s[0], map(lt, s[3]));
      set('s5tag', { opacity: s[0] === 'v5c' ? 1 : 0 });
    },
    s6(t) {
      const a = 39.5, lt = t - a;
      inn('s6p', t, a + 0.1);
      rise('s6k', t, a + 0.3); rise('s6t', t, a + 0.5, 0.8, 40);
      slide('c61', t, a + 0.6); slide('c62', t, a + 2.6); slide('c63', t, a + 4.4);
      seek('v6', map(lt, [[0, 2.2], [6.5, 6.3]]));
    },
    s7(t) {
      const a = 45.8, lt = t - a;
      inn('s7s', t, a + 0.1);
      rise('s7k', t, a + 0.3); rise('s7t', t, a + 0.5, 0.7, 30);
      document.querySelectorAll('#s7o span').forEach((c, i) => pop(c, t, a + 1.0 + i * 0.55));
      rise('s7s2', t, a + 3.4, 0.6, 16);
      seek('v7', map(lt, [[0, 8.0], [5.1, 13.0]]));
    },
    s8(t) {
      const a = 50.7, lt = t - a;
      const z = lerp(1.05, 1.32, E.inOut(p(lt, 1.5, 7)));
      set('v8', { transform: `scale(${z})` });
      seek('v8', map(lt, [[0, 14.6], [7.0, 21.4]]));
    },
    s9(t) {
      const a = 57.3;
      const l = E.back(p(t, a + 0.1, a + 0.8)); set('s9logo', { opacity: p(t, a + 0.1, a + 0.4), transform: `scale(${0.8 + 0.2 * l})` });
      rise('s9s', t, a + 0.5, 0.6, 20); rise('s9u', t, a + 0.9, 0.6, 16);
    },
  };

  window.ready = async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('video')].map((v) => (v.readyState >= 1 ? 1 : new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true })))));
  };

  window.render = async (t) => {
    pending.length = 0;
    for (const [id, [s, e]] of Object.entries(S)) {
      const vis = Math.min(s === 0 ? 1 : p(t, s, s + FADE), id === 's9' ? 1 : 1 - p(t, e - FADE, e));
      const el = $(id);
      el.style.opacity = t < s || t > e ? 0 : vis;
      if (t >= s - 0.01 && t <= e + 0.01) scenes[id](t);
    }
    const cue = CUES.find(([a, b]) => t >= a && t < b);
    const cap = $('cap');
    if (cue) { cap.textContent = cue[2]; cap.style.opacity = Math.min(p(t, cue[0], cue[0] + 0.12), 1 - p(t, cue[1] - 0.1, cue[1])); } else cap.style.opacity = 0;
    const ch = [[0, 17.2], [17.2, 29.8], [29.8, 50.7], [50.7, 58.6]];
    set('chapters', { opacity: p(t, 1, 1.6) * (1 - p(t, 57.4, 58)) });
    ch.forEach(([a, b], i) => set(`cb${i}`, { width: `${p(t, a, b) * 100}%` }));
    set('fade', { opacity: p(t, 58.8, 59.45) });
    await Promise.all(pending);
  };
})();
