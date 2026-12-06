import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { DEATH_TEXT, HEARTS, METERS, newFrog, scoreOf, step, WORLDS, type Course, type FrogState, type HazardKind, type Outfit, type Press, type Run, type WorldId } from '../../shared/engine';
import type { DeathSpot, Ghost } from '../../shared/api';
import { drawScene, makeView, type GhostDraw, type Scene } from '../art/draw';
import { sound } from '../lib/sound';
import { store } from '../lib/platform';

export type PlayEnd = { presses: Press[]; finished: boolean; death: HazardKind | null; score: number; meters: number; flies: number };

type Props = {
  course: Course;
  ghosts: Ghost[];
  deaths: DeathSpot[];
  /** 'play' reads taps; 'watch' replays a recorded run; 'attract' replays silently in a loop with no HUD. */
  mode: 'play' | 'watch' | 'attract';
  run?: Run | undefined;
  hearts?: number;
  onEnd?: (e: PlayEnd) => void;
  /** Local testing only: plays this run instead of reading taps (the solver's proven run). */
  autopilot?: Run | undefined;
  heartsMax?: number;
  /** Reward day: the frog is golden. */
  golden?: boolean;
  outfit?: Outfit;
};

const GHOST_COLORS = ['#ffd84d', '#9ad7ff', '#ff9ad5'];
type Sim = { f: FrogState; presses: Press[]; pi: number; death: null | { kind: HazardKind; at: number }; finishedAt: number | null };

function pressAt(p: Press[], sim: { pi: number }, tick: number): { down: boolean; held: boolean } {
  while (sim.pi < p.length && p[sim.pi]![1] < tick) sim.pi++;
  const q = p[sim.pi];
  return { down: !!q && q[0] === tick, held: !!q && q[0] <= tick && tick <= q[1] };
}

export function Play({ course, ghosts, deaths, mode, run, hearts = HEARTS, onEnd, autopilot, heartsMax = HEARTS, golden = false, outfit = 'none' }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef({ pending: false, down: false });
  const endRef = useRef(onEnd);
  // live updates (new death marks, a new leader) must not restart a run in progress
  const live = useRef({ course, ghosts, deaths, golden, outfit });
  useEffect(() => {
    endRef.current = onEnd;
    live.current = { course, ghosts, deaths, golden, outfit };
  });
  const [hud, setHud] = useState({ score: 0, meters: 0, flies: 0, world: course.segments[0]!.world as WorldId, progress: 0, count: mode === 'play' ? 3 : 0, banner: '' as string, dead: null as null | HazardKind, finished: false, hint: '' as string });

  useEffect(() => {
    const cv = canvas.current!, box = wrap.current!;
    const { course, ghosts } = live.current;
    const ctx = cv.getContext('2d')!;
    let view = makeView(box.clientWidth, box.clientHeight, Math.min(2, window.devicePixelRatio || 1));
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(box.clientWidth * dpr);
      cv.height = Math.round(box.clientHeight * dpr);
      cv.style.width = `${box.clientWidth}px`;
      cv.style.height = `${box.clientHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      view = makeView(box.clientWidth, box.clientHeight, dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    const fresh = (): Sim => ({ f: newFrog(), presses: [], pi: 0, death: null, finishedAt: null });
    let me = fresh();
    if (run) me.presses = run.presses;
    const auto = mode === 'play' && autopilot ? { presses: autopilot.presses, pi: 0 } : null;
    // first run ever: a cue before the first two obstacles ("Tap now!" or "Hold for a big leap!")
    const tutorial = mode === 'play' && !auto && store.get('tutorial') !== '1';
    const lessons = tutorial
      ? course.hazards
          .filter((z) => z.kind !== 'icicle' && z.kind !== 'bird')
          .slice(0, 2)
          .map((z) => ({ z, text: (z.kind === 'hole' || z.kind === 'icehole' || z.kind === 'lava') && z.w > 60 ? 'Hold for a big leap!' : z.h > 36 ? 'Hold for a big leap!' : 'Tap now!' }))
      : [];
    const hintNow = () => {
      while (lessons.length && me.f.x > lessons[0]!.z.x + lessons[0]!.z.w) lessons.shift();
      const l = lessons[0];
      if (!l || me.death || me.finishedAt !== null) return '';
      const d = l.z.x - me.f.x;
      return d > 30 && d < 175 ? l.text : '';
    };
    let others = ghosts.slice(0, 2).map((g) => ({ ...fresh(), presses: g.run.presses, name: g.name }));
    let tick = 0;
    let acc = 0;
    let last = performance.now();
    const t0 = last;
    let startAt = mode === 'play' ? last + 3000 : last + (mode === 'attract' ? 300 : 600);
    let lastCount = 4;
    let ended = false;
    let endAt = 0;
    let homeAt = 0;
    let world = course.segments[0]!.world;
    let bannerUntil = 0;
    const pops: Scene['pops'] = [];
    let raf = 0;
    let lastHud = 0;

    const stepSim = (s: Sim, isMe: boolean) => {
      if (s.death || s.finishedAt !== null) return;
      let down: boolean, held: boolean;
      if (isMe && auto) {
        ({ down, held } = pressAt(auto.presses, auto, tick));
        const lp = s.presses[s.presses.length - 1];
        if (down) s.presses.push([tick, tick]);
        else if (held && lp && lp[1] === tick - 1) lp[1] = tick;
      } else if (isMe && mode === 'play') {
        down = input.current.pending;
        input.current.pending = false;
        held = input.current.down || down;
        const lp = s.presses[s.presses.length - 1];
        if (down) s.presses.push([tick, tick]);
        else if (held && lp && lp[1] === tick - 1) lp[1] = tick;
      } else ({ down, held } = pressAt(s.presses, s, tick));
      const wasGrounded = s.f.grounded;
      const flies = s.f.flies;
      const r = step(course, s.f, down, held);
      if (!isMe || mode === 'attract') {
        if (r === 'finish') s.finishedAt = tick;
        else if (r) s.death = { kind: r.kind, at: performance.now() };
        return;
      }
      if (wasGrounded && !s.f.grounded) sound.hop(held);
      if (s.f.flies > flies) {
        sound.fly();
        pops.push({ x: s.f.x, y: s.f.y + 40, t: 0, text: '+25' });
      }
      if (r === 'finish') {
        s.finishedAt = tick;
        sound.home();
      } else if (r) {
        s.death = { kind: r.kind, at: performance.now() };
        if (['pot', 'burner', 'fire', 'lava'].includes(r.kind)) sound.sizzle();
        else if (r.kind === 'hole' || r.kind === 'icehole') sound.splash();
        else if (r.kind === 'croc') sound.chomp();
        else sound.bonk();
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now < startAt) {
        const c = Math.ceil((startAt - now) / 1000);
        if (mode === 'play' && c !== lastCount) {
          lastCount = c;
          sound.count(false);
          setHud((h) => ({ ...h, count: c }));
        }
        last = now;
      } else {
        if (mode === 'play' && lastCount !== 0) {
          lastCount = 0;
          sound.count(true);
          setHud((h) => ({ ...h, count: 0 }));
        }
        acc += Math.min(100, now - last);
        last = now;
        while (acc >= 1000 / 60) {
          acc -= 1000 / 60;
          const done = me.death || me.finishedAt !== null;
          if (!done) {
            stepSim(me, true);
            for (const o of others) stepSim(o, false);
            tick++;
          }
        }
      }
      // world banner
      const w = course.segments.find((g) => me.f.x < g.end)?.world ?? world;
      if (w !== world) {
        world = w;
        bannerUntil = now + 1800;
        if (mode === 'play') sound.world();
      }
      for (const p of pops) p.t += 1 / 60;
      while (pops.length && pops[0]!.t > 0.8) pops.shift();

      const deadT = (s: Sim) => (s.death ? { kind: s.death.kind, t: (now - s.death.at) / 1000 } : null);
      const gd: GhostDraw[] = others.map((o, i) => ({ x: o.f.x, y: o.f.y, vy: o.f.vy, grounded: o.f.grounded, tick, dead: deadT(o), name: (o as { name: string }).name, color: GHOST_COLORS[i]! }));
      const drawStart = performance.now();
      ctx.clearRect(0, 0, view.W, view.H);
      drawScene(ctx, view, {
        course,
        camX: me.f.x,
        tick,
        time: (now - t0) / 1000,
        frog: { x: me.f.x, y: me.f.y, vy: me.f.vy, grounded: me.f.grounded, tick, dead: deadT(me), golden: live.current.golden, outfit: live.current.outfit, homeT: homeAt ? (now - homeAt) / 1000 : undefined },
        ghosts: gd,
        deaths: live.current.deaths,
        got: me.f.got,
        pops,
      });
      // average draw cost, readable in the console as __ribbitDrawMs (for performance checks)
      const perf = window as unknown as { __ribbitDrawMs?: number };
      perf.__ribbitDrawMs = (perf.__ribbitDrawMs ?? 0) * 0.95 + (performance.now() - drawStart) * 0.05;

      const over = me.death || me.finishedAt !== null;
      if (over && !ended) {
        ended = true;
        if (!me.death) homeAt = now;
        endAt = now + (me.death ? 1500 : 3400); // time for the reunion with mom
      }
      if (ended && now >= endAt && endAt > 0) {
        endAt = -1;
        if (mode === 'attract') {
          me = fresh();
          if (run) me.presses = run.presses;
          others = ghosts.slice(0, 2).map((g) => ({ ...fresh(), presses: g.run.presses, name: g.name }));
          tick = 0;
          ended = false;
          homeAt = 0;
          startAt = now + 600;
        } else {
          const o = { x: me.f.x, flies: me.f.flies, finished: me.finishedAt !== null };
          if (tutorial) store.set('tutorial', '1');
          endRef.current?.({ presses: me.presses, finished: o.finished, death: me.death?.kind ?? null, score: scoreOf(o), meters: METERS(me.f.x), flies: me.f.flies });
        }
      }
      if (mode !== 'attract' && now - lastHud > 90) {
        lastHud = now;
        const o = { x: me.f.x, flies: me.f.flies, finished: me.finishedAt !== null };
        setHud((h) => ({ ...h, score: scoreOf(o), meters: METERS(me.f.x), flies: me.f.flies, world, progress: Math.min(1, me.f.x / course.length), banner: now < bannerUntil ? `${WORLDS[world].icon} ${WORLDS[world].name}` : '', dead: me.death?.kind ?? null, finished: me.finishedAt !== null, hint: hintNow() }));
      }
    };
    raf = requestAnimationFrame(frame);

    const onKey = (e: KeyboardEvent, isDown: boolean) => {
      if (e.code !== 'Space' && e.code !== 'ArrowUp' && e.code !== 'KeyW') return;
      e.preventDefault();
      if (isDown && !e.repeat) {
        input.current.pending = true;
        input.current.down = true;
      } else if (!isDown) input.current.down = false;
    };
    const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
    if (mode === 'play') {
      window.addEventListener('keydown', kd);
      window.addEventListener('keyup', ku);
    }
    const vis = () => {
      last = performance.now();
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      document.removeEventListener('visibilitychange', vis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.key, mode, run]);

  const down = (e: PointerEvent) => {
    if (mode !== 'play') return;
    e.preventDefault();
    input.current.pending = true;
    input.current.down = true;
  };
  const up = () => {
    input.current.down = false;
  };

  return (
    <div ref={wrap} className="absolute inset-0 touch-none" onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()}>
      <canvas ref={canvas} className="block" aria-label="Ribbit Run game. Tap to hop, hold to leap higher." />
      {mode !== 'attract' && (
        <>
          <div className="absolute top-0 inset-x-0 p-3 pointer-events-none" style={{ background: 'linear-gradient(180deg, rgba(10,14,20,.75), transparent)' }}>
            <div className="flex items-center gap-2">
              {mode === 'play' && (
                <div className="flex gap-0.5 text-xl" aria-label={`${hearts} hearts left`}>
                  {Array.from({ length: heartsMax }, (_, i) => (
                    <span key={i} className={i === hearts - 1 && hud.dead ? 'heart-lost inline-block' : 'inline-block'} style={{ filter: i < hearts ? 'none' : 'grayscale(1) brightness(.45)' }}>
                      {golden ? '💛' : '💚'}
                    </span>
                  ))}
                </div>
              )}
              {mode === 'watch' && <span className="chip">▶ Watching a replay</span>}
              <div className="flex-1" />
              <span className="chip">{hud.flies} flies</span>
              <span className="title-font text-xl" style={{ color: 'var(--gold-2)' }}>
                {hud.score}
              </span>
            </div>
            <div className="mt-2 relative h-2.5 rounded-full overflow-hidden flex" style={{ background: 'rgba(255,255,255,.12)' }}>
              {course.segments.map((g) => (
                <div key={g.start} className="h-full border-r border-black/40" style={{ width: `${((g.end - g.start) / course.length) * 100}%`, background: g.world === hud.world ? 'rgba(76,195,90,.35)' : 'transparent' }} />
              ))}
              <div className="absolute inset-y-0 left-0" style={{ width: `${hud.progress * 100}%`, background: 'var(--frog)' }} />
            </div>
            <div className="flex mt-1 text-xs font-bold muted">
              {course.segments.map((g) => (
                <span key={g.start} className="truncate" style={{ width: `${((g.end - g.start) / course.length) * 100}%` }}>
                  {WORLDS[g.world].icon} {WORLDS[g.world].name}
                </span>
              ))}
            </div>
          </div>
          {hud.count > 0 && (
            <div className="absolute inset-x-0 top-[16%] flex flex-col items-center pointer-events-none">
              <p key={hud.count} className="title-font pop-in" style={{ fontSize: 96, color: 'var(--frog-2)', WebkitTextStroke: '4px #0d2a12', paintOrder: 'stroke fill', textShadow: '0 6px 24px rgba(0,0,0,.5)' }}>
                {hud.count}
              </p>
              <p className="font-extrabold text-lg mt-2 glass px-4 py-2">Tap to hop · Hold to leap higher</p>
            </div>
          )}
          {hud.hint && !hud.count && (
            <div className="absolute left-0 right-0 top-[34%] flex justify-center pointer-events-none">
              <p className="title-font text-2xl px-5 py-2 rounded-2xl hint-bounce" style={{ background: 'rgba(10,14,20,.82)', color: 'var(--gold-2)', border: '2px solid var(--gold)' }}>
                {hud.hint}
              </p>
            </div>
          )}
          {hud.banner && !hud.count && !hud.hint && (
            <p key={hud.banner} className="absolute left-0 right-0 top-[22%] text-center title-font text-2xl pop-in pointer-events-none" style={{ textShadow: '0 4px 18px rgba(0,0,0,.6)' }}>
              {hud.banner}
            </p>
          )}
          {hud.dead && (
            <p className="absolute left-0 right-0 top-[30%] text-center title-font text-3xl pop-in pointer-events-none" style={{ color: '#ff6b6b', textShadow: '0 4px 18px rgba(0,0,0,.7)' }}>
              {DEATH_TEXT[hud.dead].icon} {DEATH_TEXT[hud.dead].verb.split(' ')[0]!.toUpperCase()}!
            </p>
          )}
          {hud.finished && (
            <p className="absolute left-0 right-0 top-[30%] text-center title-font text-3xl pop-in pointer-events-none" style={{ color: 'var(--frog-2)', textShadow: '0 4px 18px rgba(0,0,0,.7)' }}>
              {golden ? '💛' : '💚'} You brought her home!
            </p>
          )}
          <p className="absolute bottom-3 inset-x-0 text-center text-xs font-bold muted pointer-events-none">{hud.meters} m</p>
        </>
      )}
    </div>
  );
}
