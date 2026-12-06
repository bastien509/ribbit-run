import './index.css';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DEATH_TEXT, lastWorldCourse, nextOutfit, OUTFITS, outfitFor, solve, WORLDS, type Course, type Outfit, type Run, type WorldId } from '../shared/engine';
import type { FinishResponse, LiveMessage, Rescue, StateResponse } from '../shared/api';
import { api } from './lib/api';
import { askLogin, live, store, toast } from './lib/platform';
import { sound } from './lib/sound';
import { Toasts } from './components/Toasts';
import { Play, type PlayEnd } from './components/Play';

type View = { kind: 'home' } | { kind: 'play'; runId: string; hearts: number } | { kind: 'result'; end: PlayEnd; res: FinishResponse | null; err?: string } | { kind: 'watch'; run: Run; name: string };

type Tab = 'today' | 'pond' | 'me';

function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none" />
      {on ? <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
    </svg>
  );
}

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

function Hearts({ n, max, golden = false, size = 'text-2xl' }: { n: number; max: number; golden?: boolean; size?: string }) {
  return (
    <span className={`inline-flex gap-1 ${size}`} aria-label={`${n} of ${max} hearts left`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} style={{ filter: i < n ? `drop-shadow(0 2px 6px ${golden ? 'rgba(245,197,24,.6)' : 'rgba(76,195,90,.5)'})` : 'grayscale(1) brightness(.4)' }}>
          {golden ? '💛' : '💚'}
        </span>
      ))}
    </span>
  );
}

/** The community goal: every frog that reaches home counts for the whole subreddit. */
function RescueBar({ r, compact = false }: { r: Rescue; compact?: boolean }) {
  const pct = Math.min(100, (r.saved / Math.max(1, r.goal)) * 100);
  return (
    <div className={compact ? '' : 'glass p-3'} style={r.reached && !compact ? { borderColor: 'var(--gold)' } : undefined}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-extrabold tracking-widest muted">SUBREDDIT RESCUE GOAL</p>
        <p className="text-sm font-black" style={{ color: r.reached ? 'var(--gold-2)' : 'var(--frog-2)' }}>
          {r.saved} / {r.goal}
        </p>
      </div>
      <div className="h-3 rounded-full overflow-hidden mt-1.5" style={{ background: 'rgba(255,255,255,.1)' }}>
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: r.reached ? 'linear-gradient(90deg,#f5c518,#ffdc5a)' : 'linear-gradient(90deg,var(--frog),var(--frog-2))' }} />
      </div>
      <p className="text-xs muted mt-1.5">
        {r.reached ? 'Goal reached! Everyone gets golden frogs and a bonus heart tomorrow.' : `Every frog that reaches home counts. ${r.goal - r.saved} more and everyone gets golden frogs + a bonus heart tomorrow.`}
      </p>
    </div>
  );
}

function Outfits({ streak, loggedIn }: { streak: number; loggedIn: boolean }) {
  if (!loggedIn) return null;
  const next = nextOutfit(streak);
  const wearing = OUTFITS.filter((o) => streak >= o.days).pop();
  return (
    <div className="glass p-3">
      <p className="text-xs font-extrabold tracking-widest muted mb-2">FROG OUTFITS · PLAY DAYS IN A ROW TO EARN THEM</p>
      <div className="grid grid-cols-4 gap-2">
        {OUTFITS.map((o) => {
          const got = streak >= o.days;
          return (
            <div key={o.outfit} className="rounded-xl py-2 flex flex-col items-center" style={{ background: got ? 'rgba(76,195,90,.14)' : 'rgba(255,255,255,.04)', border: `1.5px solid ${wearing?.outfit === o.outfit ? 'var(--frog)' : 'transparent'}` }}>
              <span className="text-2xl" style={{ filter: got ? 'none' : 'grayscale(1) opacity(.35)' }}>
                {o.icon}
              </span>
              <span className="text-xs font-bold text-center leading-tight mt-0.5">{o.name}</span>
              <span className="text-xs muted">{got ? (wearing?.outfit === o.outfit ? 'wearing' : 'earned') : `${o.days} days`}</span>
            </div>
          );
        })}
      </div>
      <p className="text-xs muted mt-2">{streak > 0 ? `${streak}-day streak. ` : ''}{next ? `Next: ${next.icon} ${next.name} at ${next.days} days in a row.` : 'You earned every outfit. Long live the Frog King! 👑'}</p>
    </div>
  );
}

function YesterdayCard({ data }: { data: StateResponse }) {
  const y = data.stats.yesterday;
  if (!y) return null;
  return (
    <div className="glass p-3">
      <p className="text-xs font-extrabold tracking-widest muted mb-1">YESTERDAY IN THE POND · DAY {y.num}</p>
      {y.winner && (
        <p className="text-sm">
          <b>Frog of the Day:</b> u/{y.winner.name} · {y.winner.score}
        </p>
      )}
      {y.deadliest && (
        <p className="text-sm">
          <b>Deadliest spot:</b> {DEATH_TEXT[y.deadliest.kind].icon} {y.deadliest.n} {DEATH_TEXT[y.deadliest.kind].verb} in {WORLDS[y.deadliest.world].name}
        </p>
      )}
      <p className="text-sm">
        <b>Rescue:</b> {y.saved}/{y.goal} {y.rescued ? 'reached!' : 'not reached'}
      </p>
      {y.voted && (
        <p className="text-sm">
          <b>Vote picked:</b> {WORLDS[y.voted].name}
        </p>
      )}
    </div>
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
            {course.vote === g.world && ' · voted'}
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
      <p className="text-xs font-extrabold tracking-widest muted mb-2">WHERE FROGS FELL TODAY</p>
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
      <p className="text-xs font-extrabold tracking-widest muted mb-1">TODAY’S TOP FROGS</p>
      {data.stats.top.map((r, i) => (
        <p key={r.name} className="flex justify-between text-sm py-0.5" style={r.name === data.me.name ? { color: 'var(--frog-2)', fontWeight: 900 } : undefined}>
          <span>
            {i + 1}. u/{r.name} {r.finished && '🏁'}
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
      <p className="text-xs font-extrabold tracking-widest muted">VOTE TOMORROW’S THIRD WORLD</p>
      <p className="text-xs muted mb-2">The world with the most votes at midnight joins tomorrow’s course for everyone.</p>
      <div className="grid grid-cols-3 gap-2">
        {opts.map((w) => {
          const n = data.stats.votes[w] ?? 0;
          const mine = data.me.vote === w;
          return (
            <button key={w} onClick={() => void cast(w)} aria-pressed={mine} className="rounded-2xl p-2 flex flex-col items-center gap-0.5 relative overflow-hidden" style={{ background: 'rgba(255,255,255,.06)', border: `1.5px solid ${mine ? 'var(--frog)' : 'var(--glass-line)'}` }}>
              <span className="absolute inset-x-0 bottom-0" style={{ height: `${total ? (n / total) * 100 : 0}%`, background: 'rgba(76,195,90,.18)' }} />
              <span className="text-2xl relative">{WORLDS[w].icon}</span>
              <span className="text-xs font-extrabold relative text-center leading-tight">{WORLDS[w].name}</span>
              <span className="text-xs muted relative">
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
  const [tab, setTabState] = useState<Tab>(() => (['today', 'pond', 'me'].includes(store.get('tab') ?? '') ? (store.get('tab') as Tab) : 'today'));
  const setTab = (t: Tab) => {
    setTabState(t);
    store.set('tab', t);
  };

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
      if (m.type === 'rescue') {
        sound.home();
        toast(`u/${m.name} saved frog #${m.goal}! Rescue goal reached: golden frogs for everyone tomorrow!`);
        setFeed((f) => [{ id: ++n, text: `Rescue goal reached thanks to u/${m.name}!` }, ...f].slice(0, 4));
        setData((d) => (d ? { ...d, stats: { ...d.stats, rescue: { ...d.stats.rescue, saved: Math.max(d.stats.rescue.saved, m.goal), reached: true } } } : d));
        return;
      }
      setData((d) => (d ? { ...d, stats: { ...d.stats, rescue: { ...d.stats.rescue, saved: Math.max(d.stats.rescue.saved, m.saved), reached: m.saved >= d.stats.rescue.goal } } } : d));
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
  // local testing / recording only: &outfit=crown and &golden preview rewards on localhost
  const preview = useMemo(() => {
    const q = new URLSearchParams(location.search);
    const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    const o = q.get('outfit');
    return { outfit: local && o && OUTFITS.some((x) => x.outfit === o) ? (o as Outfit) : null, golden: local && q.has('golden') };
  }, []);
  const ghosts = useMemo(() => {
    if (!data) return [];
    const g = [];
    if (data.stats.ghost && data.stats.ghost.name !== data.me.name) g.push({ ...data.stats.ghost, name: `leader ${data.stats.ghost.name}` });
    if (data.me.ghost) g.push({ ...data.me.ghost, name: 'your best' });
    return g;
  }, [data]);
  const resetIn = useCountdown(data?.resetIn ?? 0);
  // the preview replays today's leader, or a run found by the solver when nobody has played yet
  const leaderKey = data ? `${data.course.key}:${data.stats.ghost?.name ?? ''}:${data.stats.ghost?.score ?? 0}` : '';
  const attractRun = useMemo(() => (data ? (data.stats.ghost?.run ?? solve(data.course) ?? undefined) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leaderKey]);

  // local testing only: &last on localhost practises just the final world, with endless retries and nothing saved
  const lastOnly = useMemo(() => {
    const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    return data && local && new URLSearchParams(location.search).has('last') ? lastWorldCourse(data.course) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.course.key]);
  const [practiceTry, setPracticeTry] = useState(0);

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

  if (lastOnly)
    return (
      <div className="h-full relative overflow-hidden" style={{ background: '#111' }}>
        <Play key={practiceTry} course={lastOnly} ghosts={[]} deaths={[]} mode="play" hearts={3} heartsMax={3} golden={preview.golden} outfit={preview.outfit ?? outfitFor(data.me.streak)} onEnd={() => setTimeout(() => setPracticeTry((n) => n + 1), 1200)} />
        <p className="absolute bottom-2 right-3 text-xs" style={{ color: '#f5c518' }}>
          Practice: last map only · try {practiceTry + 1} · not saved
        </p>
        <Toasts />
      </div>
    );

  if (view.kind === 'play')
    return (
      <div className="h-full relative overflow-hidden" style={{ background: '#111' }}>
        <Play course={data.course} ghosts={ghostsOn ? ghosts : []} deaths={data.stats.deaths} mode="play" hearts={view.hearts} heartsMax={data.me.heartsMax} golden={data.stats.golden || preview.golden} outfit={preview.outfit ?? outfitFor(data.me.streak)} autopilot={autopilot} onEnd={(e) => void ended(view.runId, e)} />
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
            <p className="text-6xl pop-in">{finished ? (data.stats.golden ? '💛' : '💚') : DEATH_TEXT[death!].icon}</p>
            <h1 className="title-font text-3xl mt-2" style={{ color: finished ? 'var(--frog-2)' : '#ff7b7b' }}>
              {finished ? 'You brought her home!' : `Your frog ${DEATH_TEXT[death!].verb}!`}
            </h1>
            {finished && <p className="muted text-sm mt-1">Mom was waiting at the Home Pond. Day complete 🏁</p>}
          </div>
          <div className="glass p-4 text-center">
            <p className="title-font text-5xl" style={{ color: 'var(--gold-2)' }}>
              {score}
            </p>
            <p className="text-sm muted mt-1">
              {o?.meters ?? end.meters} m · {o?.flies ?? end.flies} flies{finished ? ' · +500 home bonus' : ''}
            </p>
            {res?.best && <p className="chip mt-2 !text-sm">New personal best today</p>}
            {res?.rank && <p className="font-black mt-2">#{res.rank} today</p>}
            {!res && !view.err && <p className="text-xs muted mt-2">The server is replaying your run to check it…</p>}
            {view.err && <p className="text-sm mt-2" style={{ color: '#ff9b9b' }}>{view.err}</p>}
            <div className="mt-3">
              <Hearts n={hearts} max={data.me.heartsMax} golden={data.stats.golden} size="text-3xl" />
              <p className="text-xs muted mt-1">{finished ? (hearts > 0 ? `Your best score is on the board. ${hearts} heart${hearts === 1 ? '' : 's'} left if you want to try for more.` : 'Your best score is on the board. See you tomorrow!') : hearts > 0 ? `${hearts} heart${hearts === 1 ? '' : 's'} left today.` : `No hearts left. Your frog rests until midnight UTC (${fmt(resetIn)}).`}</p>
            </div>
          </div>
          {finished && res && <p className="text-center font-black" style={{ color: 'var(--frog-2)' }}>Your frog counts for the rescue goal!</p>}
          <RescueBar r={data.stats.rescue} />
          {hearts > 0 && data.isToday && (
            <button className="btn btn-frog text-lg" onClick={() => void start()} disabled={busy}>
              {finished ? 'Try for a better score' : 'Hop again'} (uses a heart)
            </button>
          )}
          <div className="flex gap-2">
            <button className="btn btn-ghost flex-1" onClick={() => void share()} disabled={me.shared}>
              {me.shared ? 'Shared ✓' : 'Share result'}
            </button>
            <button className="btn btn-ghost flex-1" onClick={() => setView({ kind: 'home' })}>
              Back to the pond
            </button>
          </div>
          <Board data={data} />
          <Vote data={data} setData={setData} />
        </div>
        <Toasts />
      </div>
    );
  }

  // home: three tabs keep the screen short
  const top = data.stats.top[0];
  const join = async () => {
    try {
      toast((await api.subscribe()).message);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not join.');
    }
  };
  return (
    <div className="h-full flex flex-col">
      <div className="max-w-[460px] w-full mx-auto px-4 pt-4 pb-2 flex items-start">
        <div className="flex-1">
          <p className="text-xs font-extrabold tracking-widest muted">
            DAY {data.course.num} · {data.dayLabel.toUpperCase()}
          </p>
          <h1 className="title-font text-4xl leading-none mt-1" style={{ color: 'var(--frog-2)' }}>
            Ribbit Run
          </h1>
        </div>
        <button className="btn btn-ghost !min-h-10 !px-3" onClick={() => setSoundOn(sound.toggle())} aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'} aria-pressed={soundOn}>
          <SoundIcon on={soundOn} />
        </button>
      </div>
      <div className="max-w-[460px] w-full mx-auto px-4" role="tablist" aria-label="Sections">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl" style={{ background: 'rgba(255,255,255,.06)', border: '1px solid var(--glass-line)' }}>
          {(
            [
              ['today', 'Today'],
              ['pond', 'Pond'],
              ['me', 'Me'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className="rounded-xl py-2 text-sm font-extrabold" style={tab === id ? { background: 'var(--frog)', color: '#0d2a12' } : { color: 'var(--snow)' }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 scroll overflow-y-auto">
        <div className="max-w-[460px] mx-auto p-4 flex flex-col gap-3" role="tabpanel">
          {tab === 'today' && (
            <>
              <div className="relative rounded-3xl overflow-hidden" style={{ height: 200, background: '#111', border: '1px solid var(--glass-line)' }}>
                <Play course={data.course} ghosts={[]} deaths={data.stats.deaths} mode="attract" run={attractRun} />
                {!data.stats.ghost && (
                  <div className="absolute inset-0 flex items-end justify-center pb-3 pointer-events-none">
                    <span className="chip">Today’s course · be the first to set a score</span>
                  </div>
                )}
              </div>
              {data.stats.golden && (
                <div className="glass p-3 text-center pop-in" style={{ borderColor: 'var(--gold)' }}>
                  <p className="font-black" style={{ color: 'var(--gold-2)' }}>
                    The subreddit reached yesterday’s rescue goal!
                  </p>
                  <p className="text-xs muted">Golden frogs and a bonus heart for everyone today.</p>
                </div>
              )}
              <Route course={data.course} />
              {data.course.vote && <p className="text-xs text-center muted -mt-1">{WORLDS[data.course.vote].name} was picked by yesterday’s vote.</p>}
              <div className="glass p-4 flex flex-col items-center gap-2">
                <Hearts n={me.heartsLeft} max={me.heartsMax} golden={data.stats.golden} size="text-3xl" />
                <p className="text-sm muted text-center">
                  {me.heartsMax} hearts today{me.heartsMax > 3 ? ' (bonus heart!)' : ''}. Each run uses one. Bring the little frog home to her mom at the Home Pond.
                </p>
                {!data.isToday ? (
                  <p className="text-sm text-center">This was an earlier day’s course. Today’s course is a new post.</p>
                ) : me.heartsLeft > 0 ? (
                  <button className="btn btn-frog text-xl w-full" onClick={() => void start()} disabled={busy}>
                    {me.completed ? 'Try for a better score' : 'Hop in!'}
                  </button>
                ) : (
                  <p className="font-black text-center">Your frog is resting. Hearts refill in {fmt(resetIn)}</p>
                )}
                <p className="text-xs font-bold muted text-center">Tap to hop · Hold to leap higher · Space works too</p>
                {me.completed && (
                  <p className="chip !text-sm" style={{ borderColor: 'var(--frog)', color: 'var(--frog-2)' }}>
                    Day complete: you brought her home 🏁
                  </p>
                )}
                {me.best > 0 && (
                  <p className="text-sm">
                    Your best today: <b style={{ color: 'var(--gold-2)' }}>{me.best}</b>
                    {data.stats.rank && ` · #${data.stats.rank}`}
                  </p>
                )}
              </div>
              <RescueBar r={data.stats.rescue} />
              {feed.length > 0 && (
                <div className="glass p-3">
                  <p className="text-xs font-extrabold tracking-widest mb-1" style={{ color: '#ff8a8a' }}>
                    LIVE
                  </p>
                  {feed.map((f) => (
                    <p key={f.id} className="text-sm ticker-in">
                      {f.text}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'pond' && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    [data.stats.players, 'frogs today'],
                    [data.stats.finishes, 'made it home'],
                    [data.stats.runs - data.stats.finishes, 'falls'],
                  ] as const
                ).map(([n, l]) => (
                  <div key={l} className="glass py-2">
                    <p className="text-xl font-black">{n}</p>
                    <p className="text-xs muted">{l}</p>
                  </div>
                ))}
              </div>
              {top && (
                <button className="btn btn-ghost" onClick={() => setView({ kind: 'watch', run: data.stats.ghost!.run, name: top.name })}>
                  ▶ Watch u/{top.name}’s run ({top.score})
                </button>
              )}
              <Board data={data} />
              <DeathMap data={data} />
              <YesterdayCard data={data} />
            </>
          )}

          {tab === 'me' && (
            <>
              {!me.loggedIn && <p className="glass p-3 text-sm">Log in to Reddit to keep your streak, outfits and score.</p>}
              <Outfits streak={me.streak} loggedIn={me.loggedIn} />
              <div className="glass p-3 flex items-center gap-3">
                <div className="flex-1">
                  <p className="font-extrabold">Race the leader’s ghost</p>
                  <p className="text-xs muted">Show today’s leader and your best run as faint ghost frogs.</p>
                </div>
                <button
                  className="btn btn-ghost !min-h-9 !px-3 text-sm"
                  aria-pressed={ghostsOn}
                  onClick={() => {
                    const on = !ghostsOn;
                    setGhostsOn(on);
                    store.set('ghosts', on ? '1' : '0');
                    toast(on ? 'Ghosts on: race the leader and your best run.' : 'Ghosts off: just you and the course.');
                  }}
                  style={ghostsOn ? { borderColor: 'var(--frog)', color: 'var(--frog-2)' } : undefined}
                >
                  {ghostsOn ? 'On' : 'Off'}
                </button>
              </div>
              <Vote data={data} setData={setData} />
              <div className="flex gap-2">
                {me.runs.length > 0 && (
                  <button className="btn btn-ghost flex-1" onClick={() => void share()} disabled={me.shared}>
                    {me.shared ? 'Shared ✓' : 'Share result'}
                  </button>
                )}
                <button className="btn btn-ghost flex-1" onClick={() => void join()}>
                  Join for tomorrow
                </button>
              </div>
              <p className="text-xs muted text-center pb-2">Same course for everyone today. Every score is replayed on the server.</p>
            </>
          )}
        </div>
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
