import './index.css';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { solve, WORLDS } from '../shared/engine';
import type { StateResponse } from '../shared/api';
import { api } from './lib/api';
import { expand } from './lib/platform';
import { Play } from './components/Play';

function Splash() {
  const [d, setD] = useState<StateResponse | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    api.state().then(setD, () => setErr(true));
  }, []);
  const run = useMemo(() => (d ? (d.stats.ghost?.run ?? solve(d.course) ?? undefined) : undefined), [d]);

  return (
    <div className="h-full relative overflow-hidden" style={{ background: '#111' }}>
      {d && <Play course={d.course} ghosts={[]} deaths={d.stats.deaths} mode="attract" run={run} />}
      <div className="absolute inset-x-0 top-0 p-4 pointer-events-none" style={{ background: 'linear-gradient(180deg, rgba(10,14,20,.85), transparent)' }}>
        <p className="text-[11px] font-extrabold tracking-widest muted text-center">{d ? `DAY ${d.course.num} · ${d.dayLabel.toUpperCase()}` : 'DAILY FROG COURSE'}</p>
        <h1 className="title-font text-[38px] leading-none text-center mt-1" style={{ color: 'var(--frog-2)', textShadow: '0 4px 18px rgba(0,0,0,.6)' }}>
          Ribbit Run
        </h1>
        {d && (
          <p className="text-center text-sm font-bold mt-2">
            {d.course.segments.map((g) => `${WORLDS[g.world].icon} ${WORLDS[g.world].name}`).join('  →  ')}
          </p>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 p-4 flex flex-col items-center gap-2" style={{ background: 'linear-gradient(0deg, rgba(10,14,20,.92) 60%, transparent)' }}>
        {err && <p className="text-sm">Could not load today’s course. Pull to refresh.</p>}
        {d && (
          <>
            <p className="text-xs font-bold text-center">
              {d.stats.players > 0
                ? `🐸 ${d.stats.players} frog${d.stats.players === 1 ? '' : 's'} today · 🏁 ${d.stats.finishes} made it home${d.stats.top[0] ? ` · 👑 u/${d.stats.top[0].name} ${d.stats.top[0].score}` : ''}`
                : 'Be the first frog on today’s course!'}
            </p>
            <p className="text-xs font-bold text-center" style={{ color: d.stats.rescue.reached ? 'var(--gold-2)' : 'var(--frog-2)' }}>
              🐸 Rescue goal: {d.stats.rescue.saved}/{d.stats.rescue.goal} frogs home{d.stats.rescue.reached ? ' · reached! 🎉' : ''}
            </p>
            <span className="text-2xl" aria-label={`${d.me.heartsLeft} hearts left`}>
              {Array.from({ length: d.me.heartsMax }, (_, i) => (
                <span key={i} style={{ filter: i < d.me.heartsLeft ? 'none' : 'grayscale(1) brightness(.4)' }}>
                  {d.stats.golden ? '💛' : '💚'}
                </span>
              ))}
            </span>
            <button className="btn btn-frog w-full max-w-[340px] text-lg" onClick={(e) => expand(e.nativeEvent, 'game', `Ribbit Run · Day ${d.course.num}`)}>
              {d.me.heartsLeft > 0 ? (d.me.best ? `🐸 Beat your ${d.me.best}` : '🐸 Hop in!') : '🏆 See the leaderboard'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
