import './index.css';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DEATH_TEXT, HEARTS, solve, WORLDS, type Course, type Run, type WorldId } from '../shared/engine';
import type { FinishResponse, LiveMessage, StateResponse } from '../shared/api';
import { api } from './lib/api';
import { askLogin, live, store, toast } from './lib/platform';
import { sound } from './lib/sound';
import { Toasts } from './components/Toasts';
import { Play, type PlayEnd } from './components/Play';

type View = { kind: 'home' } | { kind: 'play'; runId: string; hearts: number } | { kind: 'result'; end: PlayEnd; res: FinishResponse | null; err?: string } | { kind: 'watch'; run: Run; name: string };

const fmt = (s: number) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
function useCountdown(seconds: number) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const t0 = Date.now();
    const tick = () => setLeft(Math.max(0, seconds - Math.floor((Date.now() - t0) / 1000)));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [seconds]);
  return left;
}

function Hearts({ n, size = 'text-2xl' }: { n: number; size?: string }) {
  return (
    <span className={`inline-flex gap-1 ${size}`} aria-label={`${n} of ${HEARTS} hearts left`}>
      {Array.from({ length: HEARTS }, (_, i) => (
        <span key={i} style={{ filter: i < n ? 'drop-shadow(0 2px 6px rgba(76,195,90,.5))' : 'grayscale(1) brightness(.4)' }}>
          💚
        </span>
      ))}
    </span>
  );
}

function Route({ course }: { course: Course }) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap justify-center">
      {course.segments.map((g, i) => (
        <span key={g.start} className="flex items-center gap-1.5">
          {i > 0 && <span className="muted">→</span>}
          <span className="chip !text-[13px]" style={course.vote === g.world ? { borderColor: 'var(--gold)', color: 'var(--gold-2)' } : undefined}>
            {WORLDS[g.world].icon} {WORLDS[g.world].name}
            {course.vote === g.world && ' 🗳️'}
          </span>
        </span>
      ))}
    </div>
  );
}

/** The whole course as a strip, with red marks where the community fell today. */
function DeathMap({ data }: { data: StateResponse }) {
  const c = data.course;
  const max = Math.max(1, ...data.stats.deaths.map((d) => d.n));
  const worst = data.stats.deaths[0];
  return (
    <div className="glass p-3">
      <p className="text-[11px] font-extrabold tracking-widest muted mb-2">☠️ WHERE FROGS FELL TODAY</p>
      <div className="relative h-14 rounded-xl overflow-hidden flex" style={{ background: 'rgba(255,255,255,.05)' }}>
        {c.segments.map((g) => (
          <div key={g.start} className="h-full flex items-end justify-center pb-1 text-base border-r border-white/10" style={{ width: `${((g.end - g.start) / c.length) * 100}%` }}>
            {WORLDS[g.world].icon}
          </div>
        ))}
        {data.stats.deaths.map((d) => (
          <div key={`${d.x}${d.kind}`} className="absolute bottom-0 w-1.5 rounded-t" style={{ left: `${(d.x / c.length) * 100}%`, height: `${20 + (d.n / max) * 70}%`, background: 'rgba(210,16,52,.85)' }} title={`${d.n} × ${DEATH_TEXT[d.kind].verb}`} />
        ))}
      </div>
      <p className="text-xs muted mt-2">
        {worst ? `Deadliest spot: ${worst.n} frog${worst.n === 1 ? '' : 's'} ${DEATH_TEXT[worst.kind].verb} ${DEATH_TEXT[worst.kind].icon}. The red marks show up in the game too.` : 'No frog has fallen yet today. Be careful out there!'}
      </p>
    </div>
  );
}

function Board({ data }: { data: StateResponse }) {
  if (!data.stats.top.length) return null;
  return (
    <div className="glass p-3">
      <p className="text-[11px] font-extrabold tracking-widest muted mb-1">🏆 TODAY’S TOP FROGS</p>
      {data.stats.top.map((r, i) => (
        <p key={r.name} className="flex justify-between text-sm py-0.5" style={r.name === data.me.name ? { color: 'var(--frog-2)', fontWeight: 900 } : undefined}>
          <span>
            {['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} u/{r.name} {r.finished && '🏁'}
          </span>
          <b>{r.score}</b>
        </p>
      ))}
      {data.stats.rank && data.stats.rank > 10 && <p className="text-sm mt-1 font-black" style={{ color: 'var(--frog-2)' }}>You: #{data.stats.rank}</p>}
    </div>
  );
}

function Vote({ data, setData }: { data: StateResponse; setData: (d: StateResponse) => void }) {
  const opts = data.stats.voteOptions;
  const total = opts.reduce((s, w) => s + (data.stats.votes[w] ?? 0), 0);
  const cast = async (w: WorldId) => {
    if (!data.me.loggedIn) return askLogin();
    try {
      const r = await api.vote(w);
      sound.ribbit();
      setData({ ...data, me: { ...data.me, vote: w }, stats: { ...data.stats, votes: r.votes } });
      toast(`You voted for ${WORLDS[w].name} tomorrow.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not vote.');
    }
  };
  return (
    <div className="glass p-3">
      <p className="text-[11px] font-extrabold tracking-widest muted">🗳️ VOTE TOMORROW’S THIRD WORLD</p>
      <p className="text-xs muted mb-2">The world with the most votes at midnight joins tomorrow’s course for everyone.</p>
      <div className="grid grid-cols-3 gap-2">
        {opts.map((w) => {
          const n = data.stats.votes[w] ?? 0;
          const mine = data.me.vote === w;
          return (
            <button key={w} onClick={() => void cast(w)} aria-pressed={mine} className="rounded-2xl p-2 flex flex-col items-center gap-0.5 relative overflow-hidden" style={{ background: 'rgba(255,255,255,.06)', border: `1.5px solid ${mine ? 'var(--frog)' : 'var(--glass-line)'}` }}>
              <span className="absolute inset-x-0 bottom-0" style={{ height: `${total ? (n / total) * 100 : 0}%`, background: 'rgba(76,195,90,.18)' }} />
              <span className="text-2xl relative">{WORLDS[w].icon}</span>
              <span className="text-[11px] font-extrabold relative text-center leading-tight">{WORLDS[w].name}</span>
              <span className="text-[11px] muted relative">
                {n} vote{n === 1 ? '' : 's'}
                {mine && ' · you'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function App() {
  const [data, setData] = useState<StateResponse | null>(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState<View>({ kind: 'home' });
  const [feed, setFeed] = useState<{ id: number; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(sound.enabled);
  // ghost frogs are off by default: they share your frog's spot and can distract
  const [ghostsOn, setGhostsOn] = useState(() => store.get('ghosts') === '1');

  const load = useCallback(async () => {
    try {
      setData(await api.state());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load today’s course.');
    }
  }, []);
  useEffect(() => {
    let alive = true;
    api.state().then(
      (d) => alive && setData(d),
      (e: unknown) => alive && setErr(e instanceof Error ? e.message : 'Could not load today’s course.')
    );
    return () => {
      alive = false;
    };
  }, []);

  // live: other frogs' runs and votes
  useEffect(() => {
    if (!data?.channel) return;
    let stop = () => {};
    let n = 0;
    let refresh: ReturnType<typeof setTimeout> | null = null;
    void live(data.channel, (m: LiveMessage) => {
      if (m.type === 'vote') {
        setData((d) => (d ? { ...d, stats: { ...d.stats, votes: m.votes } } : d));
        return;
      }
      const text = m.finished ? `🏁 u/${m.name} made it home · ${m.score}` : `${DEATH_TEXT[m.death!.kind].icon} u/${m.name} ${DEATH_TEXT[m.death!.kind].verb} at ${m.meters} m`;
      setFeed((f) => [{ id: ++n, text }, ...f].slice(0, 4));
      if (m.death) {
        const bx = Math.floor(m.death.x / 40) * 40, kind = m.death.kind;
        setData((d) => {
          if (!d) return d;
          const deaths = d.stats.deaths.slice();
          const i = deaths.findIndex((x) => x.x === bx && x.kind === kind);
          if (i >= 0) deaths[i] = { ...deaths[i]!, n: deaths[i]!.n + 1 };
          else deaths.push({ x: bx, kind, n: 1 });
          return { ...d, stats: { ...d.stats, deaths, runs: d.stats.runs + 1 } };
        });
      }
      if (refresh) clearTimeout(refresh);
      refresh = setTimeout(() => void api.state().then(setData).catch(() => {}), 1500);
    }).then((s) => (stop = s));
    return () => {
      stop();
      if (refresh) clearTimeout(refresh);
    };
  }, [data?.channel]);

  // local testing / recording only: ?mock&autoplay on localhost plays the solver's proven run
  const autopilot = useMemo(() => {
    const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    return data && local && new URLSearchParams(location.search).has('autoplay') ? (solve(data.course) ?? undefined) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.course.key]);
  const ghosts = useMemo(() => {
    if (!data) return [];
    const g = [];
    if (data.stats.ghost && data.stats.ghost.name !== data.me.name) g.push({ ...data.stats.ghost, name: `👑 ${data.stats.ghost.name}` });
    if (data.me.ghost) g.push({ ...data.me.ghost, name: 'your best' });
    return g;
  }, [data]);
  const resetIn = useCountdown(data?.resetIn ?? 0);
  // the preview replays today's leader, or a run found by the solver when nobody has played yet
  const leaderKey = data ? `${data.course.key}:${data.stats.ghost?.name ?? ''}:${data.stats.ghost?.score ?? 0}` : '';
  const attractRun = useMemo(() => (data ? (data.stats.ghost?.run ?? solve(data.course) ?? undefined) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leaderKey]);

  const start = async () => {
    if (!data) return;
    if (!data.me.loggedIn) return askLogin();
    setBusy(true);
    try {
      const r = await api.start();
      setView({ kind: 'play', runId: r.runId, hearts: r.heartsLeft + 1 });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not start.');
      void load();
    } finally {
      setBusy(false);
    }
  };

  const ended = async (runId: string, end: PlayEnd) => {
    setView({ kind: 'result', end, res: null });
    try {
      const res = await api.finish({ runId, run: { presses: end.presses } });
      setData(res.state);
      setView({ kind: 'result', end, res });
    } catch (e) {
      setView({ kind: 'result', end, res: null, err: e instanceof Error ? e.message : 'Your run could not be saved.' });
      void load();
    }
  };

  if (err)
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-5xl">🐸</p>
        <p>{err}</p>
        <button className="btn btn-frog" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  if (!data)
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2">
        <p className="text-5xl pop-in">🐸</p>
        <p className="title-font muted">Warming up the pond…</p>
      </div>
    );

  if (view.kind === 'play')
    return (
      <div className="h-full relative overflow-hidden" style={{ background: '#111' }}>
        <Play course={data.course} ghosts={ghostsOn ? ghosts : []} deaths={data.stats.deaths} mode="play" hearts={view.hearts} autopilot={autopilot} onEnd={(e) => void ended(view.runId, e)} />
        <Toasts />
      </div>
    );
  if (view.kind === 'watch')
    return (
      <div className="h-full relative overflow-hidden" style={{ background: '#111' }}>
        <Play course={data.course} ghosts={[]} deaths={data.stats.deaths} mode="watch" run={view.run} onEnd={() => setView({ kind: 'home' })} />
        <button className="btn btn-ghost absolute bottom-10 left-1/2 -translate-x-1/2" onClick={() => setView({ kind: 'home' })}>
          ✕ Stop watching u/{view.name}
        </button>
        <Toasts />
      </div>
    );

  const me = data.me;
  const share = async () => {
    if (!me.loggedIn) return askLogin();
    try {
      toast((await api.share()).message);
      setData({ ...data, me: { ...me, shared: true } });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not share.');
    }
  };

  if (view.kind === 'result') {
    const { end, res } = view;
    const o = res?.outcome;
    const finished = o ? o.finished : end.finished;
    const death = o ? (o.death?.kind ?? null) : end.death;
    const score = o?.score ?? end.score;
    const hearts = res ? res.state.me.heartsLeft : Math.max(0, (me.heartsLeft ?? 0) - (finished ? 0 : 1));
    return (
      <div className="h-full scroll overflow-y-auto">
        <div className="max-w-[460px] mx-auto p-4 flex flex-col gap-3 items-stretch">
          <div className="text-center pt-4">
            <p className="text-6xl pop-in">{finished ? '🏁' : DEATH_TEXT[death!].icon}</p>
            <h1 className="title-font text-3xl mt-2" style={{ color: finished ? 'var(--frog-2)' : '#ff7b7b' }}>
              {finished ? 'Home sweet pond!' : `Your frog ${DEATH_TEXT[death!].verb}!`}
            </h1>
          </div>
          <div className="glass p-4 text-center">
            <p className="title-font text-5xl" style={{ color: 'var(--gold-2)' }}>
              {score}
            </p>
            <p className="text-sm muted mt-1">
              {o?.meters ?? end.meters} m · 🪰 {o?.flies ?? end.flies} flies{finished ? ' · +500 home bonus' : ''}
            </p>
            {res?.best && <p className="chip mt-2 !text-sm">⭐ New personal best today</p>}
            {res?.rank && <p className="font-black mt-2">🏆 #{res.rank} today</p>}
            {!res && !view.err && <p className="text-xs muted mt-2">The server is replaying your run to check it…</p>}
            {view.err && <p className="text-sm mt-2" style={{ color: '#ff9b9b' }}>{view.err}</p>}
            <div className="mt-3">
              <Hearts n={hearts} size="text-3xl" />
              <p className="text-xs muted mt-1">{finished ? 'You reached home without falling, so you kept your heart! 💚' : hearts > 0 ? `${hearts} heart${hearts === 1 ? '' : 's'} left today.` : `No hearts left. Your frog rests until midnight UTC (${fmt(resetIn)}).`}</p>
            </div>
          </div>
          {hearts > 0 && data.isToday && (
            <button className="btn btn-frog text-lg" onClick={() => void start()} disabled={busy}>
              🐸 Hop again {finished ? '' : '(uses a heart)'}
            </button>
          )}
          <div className="flex gap-2">
            <button className="btn btn-ghost flex-1" onClick={() => void share()} disabled={me.shared}>
              {me.shared ? 'Shared ✓' : '💬 Share result'}
            </button>
            <button className="btn btn-ghost flex-1" onClick={() => setView({ kind: 'home' })}>
              🏠 Pond
            </button>
          </div>
          <Board data={data} />
          <Vote data={data} setData={setData} />
        </div>
        <Toasts />
      </div>
    );
  }

  // home
  const top = data.stats.top[0];
  return (
    <div className="h-full scroll overflow-y-auto">
      <div className="max-w-[460px] mx-auto p-4 flex flex-col gap-3">
        <div className="flex items-start">
          <div className="flex-1">
            <p className="text-[11px] font-extrabold tracking-widest muted">
              DAY {data.course.num} · {data.dayLabel.toUpperCase()}
            </p>
            <h1 className="title-font text-4xl leading-none mt-1" style={{ color: 'var(--frog-2)' }}>
              Ribbit Run
            </h1>
          </div>
          <button className="btn btn-ghost !min-h-10 !px-3" onClick={() => setSoundOn(sound.toggle())} aria-label={soundOn ? 'Sound off' : 'Sound on'}>
            {soundOn ? '🔔' : '🔕'}
          </button>
        </div>

        <div className="relative rounded-3xl overflow-hidden" style={{ height: 210, background: '#111', border: '1px solid var(--glass-line)' }}>
          <Play course={data.course} ghosts={[]} deaths={data.stats.deaths} mode="attract" run={attractRun} />
          {!data.stats.ghost && <div className="absolute inset-0 flex items-end justify-center pb-3 pointer-events-none"><span className="chip">Today’s course · be the first to set a score</span></div>}
        </div>

        <Route course={data.course} />
        {data.course.vote && <p className="text-xs text-center muted -mt-1">🗳️ {WORLDS[data.course.vote].name} was picked by yesterday’s vote.</p>}

        <div className="glass p-4 flex flex-col items-center gap-2">
          <Hearts n={me.heartsLeft} size="text-3xl" />
          <p className="text-xs muted text-center">3 hearts a day. Falling costs one. Reach the Home Pond without falling and you keep it.</p>
          {!data.isToday ? (
            <p className="text-sm text-center">This was an earlier day’s course. Today’s course is a new post.</p>
          ) : me.heartsLeft > 0 ? (
            <button className="btn btn-frog text-xl w-full" onClick={() => void start()} disabled={busy}>
              🐸 Hop in!
            </button>
          ) : (
            <p className="font-black text-center">💤 Your frog is resting. Hearts refill in {fmt(resetIn)}</p>
          )}
          <p className="text-xs font-bold muted">👆 Tap = hop · Hold = big leap · ⌨️ Space works too</p>
          <button
            className="chip !text-xs"
            aria-pressed={ghostsOn}
            onClick={() => {
              const on = !ghostsOn;
              setGhostsOn(on);
              store.set('ghosts', on ? '1' : '0');
              toast(on ? 'Ghosts on: race the leader and your best run.' : 'Ghosts off: just you and the course.');
            }}
            style={ghostsOn ? { borderColor: 'var(--frog)', color: 'var(--frog-2)' } : undefined}
          >
            👻 Race the leader’s ghost: {ghostsOn ? 'On' : 'Off'}
          </button>
          {me.best > 0 && (
            <p className="text-sm">
              Your best today: <b style={{ color: 'var(--gold-2)' }}>{me.best}</b>
              {data.stats.rank && ` · #${data.stats.rank}`}
              {me.streak > 1 && ` · 🔥 ${me.streak}-day streak`}
              {me.badge && ` · ${me.badge}`}
            </p>
          )}
        </div>

        {feed.length > 0 && (
          <div className="glass p-3">
            <p className="text-[11px] font-extrabold tracking-widest muted mb-1">🔴 LIVE</p>
            {feed.map((f) => (
              <p key={f.id} className="text-sm ticker-in">
                {f.text}
              </p>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ['🐸', data.stats.players, 'frogs today'],
            ['🏁', data.stats.finishes, 'made it home'],
            ['☠️', data.stats.runs - data.stats.finishes, 'falls'],
          ].map(([i, n, l]) => (
            <div key={String(l)} className="glass py-2">
              <p className="text-lg font-black">
                {i} {n}
              </p>
              <p className="text-[11px] muted">{l}</p>
            </div>
          ))}
        </div>

        {top && (
          <button className="btn btn-ghost" onClick={() => setView({ kind: 'watch', run: data.stats.ghost!.run, name: top.name })}>
            ▶ Watch u/{top.name}’s run ({top.score})
          </button>
        )}
        <DeathMap data={data} />
        <Board data={data} />
        <Vote data={data} setData={setData} />
        <div className="flex gap-2">
          {me.runs.length > 0 && (
            <button className="btn btn-ghost flex-1" onClick={() => void share()} disabled={me.shared}>
              {me.shared ? 'Shared ✓' : '💬 Share result'}
            </button>
          )}
          <button
            className="btn btn-ghost flex-1"
            onClick={async () => {
              try {
                toast((await api.subscribe()).message);
              } catch (e) {
                toast(e instanceof Error ? e.message : 'Could not join.');
              }
            }}
          >
            🔔 Join for tomorrow
          </button>
        </div>
        <p className="text-[11px] muted text-center pb-4">
          Same course for everyone today · Every score is replayed on the server · Streak badges: 🐸 2 · 🍃 5 · 🌿 10 · 👑 20 days
        </p>
      </div>
      <Toasts />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
