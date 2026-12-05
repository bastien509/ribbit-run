# Ribbit Run 🐸 — a daily frog-hopping course for Reddit

A little frog is far from home, and her mom is waiting at the **Home Pond**. Every day a new course is posted, and the whole subreddit plays the **same one**. Your green frog hops through three worlds (four on weekends): a kitchen full of boiling pots, campfire woods, a garden full of holes, a frozen pond with icicles, and a lava swamp with crocodiles. Bring her all the way home: when she reaches the Home Pond, she hops onto the lily pad next to her mom and a heart rises. **Your day is complete.**

**You get 3 💚 a day, and every run uses one.** Bringing her home completes your day and puts your score on the board; you can use your remaining hearts to try for a better score. Out of hearts? Your frog rests until tomorrow.

[![Ribbit Run: watch the demo on YouTube](docs/img/cover.jpg)](https://www.youtube.com/watch?v=ptr_1aAVFmo)

**▶ [Watch the 60-second demo on YouTube](https://www.youtube.com/watch?v=ptr_1aAVFmo)** · [MP4 copy](docs/video/RibbitRun_demo.mp4) · [captions](docs/video/RibbitRun_demo.en.srt)

<p align="center">
  <img src="docs/img/feed-post.jpg" width="31%" alt="The Ribbit Run post in the Reddit feed" />
  <img src="docs/img/home.jpg" width="31%" alt="Today tab: the course, hearts and the rescue goal" />
  <img src="docs/img/ending.jpg" width="31%" alt="The ending: the frog reaches her mom at the Home Pond" />
</p>
<p align="center">
  <img src="docs/img/tab-pond.jpg" width="31%" alt="Pond tab: leaderboard, where frogs fell, yesterday's recap" />
  <img src="docs/img/tab-me.jpg" width="31%" alt="Me tab: outfits, ghost switch, vote" />
  <img src="docs/img/result.jpg" width="31%" alt="Result: score checked by the server, day complete" />
</p>

| | |
|---|---|
| ![Frozen Pond](docs/img/pond.jpg) | ![Hole-y Garden](docs/img/garden.jpg) |
| ![Campfire Woods](docs/img/woods.jpg) | ![Hot Kitchen](docs/img/kitchen.jpg) |
| ![Lava Swamp](docs/img/volcano.jpg) | Screenshots from the local test server. Leaderboard names and red "where frogs fell" markers come from simulated players. |

## How to play

- **Tap** to hop. **Hold** to leap higher and further. Space or ↑ work on a keyboard.
- The frog runs on its own; your timing is everything.
- Catch 🪰 flies in the air for +25 each. Reaching home is +500.
- **Score** = metres + flies × 25 + 500 for reaching home. Your best run of the day counts.

| World | Obstacles |
|---|---|
| 🍲 Hot Kitchen | boiling pots, stove burners that switch on and off |
| 🔥 Campfire Woods | campfires, low and wide or tall and narrow |
| 🌻 Hole-y Garden | holes, single and in pairs |
| 🧊 Frozen Pond | ice holes, and icicles above them: a short hop passes, a big leap bonks |
| 🌋 Lava Swamp | lava pools, geysers (watch for the rumble), snapping crocodiles |

## Played together

- **Same course for everyone**, posted automatically every day.
- **Subreddit rescue goal:** every frog that reaches home fills one shared bar ("37 / 50 frogs saved today"). If the community reaches the goal, everyone gets **golden frogs and a bonus heart** the next day. Each day's goal is a little higher than the day before.
- **Daily recap:** when the new course is posted, the app pins a comment on it: 🏆 Frog of the Day, ☠️ the deadliest spot, the rescue result and the vote winner. Yesterday's winner gets a **👑 Frog of the Day** flair. The same recap appears on the home screen.
- **Race the leader (optional):** switch on ghost frogs to see today's leader and your own best run hop beside you. Off by default, so the course stays clear.
- **Where frogs fell:** every fall is counted. Red markers in the game show where the community fell today (for example "🍲 23"), and a map on the home screen shows the deadliest spots.
- **Live feed:** "u/someone was boiled in a pot at 212 m" appears as it happens, and the leaderboard updates live.
- **Community vote:** vote for tomorrow's third world. The winner joins tomorrow's course for everyone.
- **Watch the leader:** replay the top run of the day, frame by frame.
- **Frog outfits from streaks:** play days in a row and your frog wears what you earned: 🧣 scarf (2 days), 👒 sun hat (5), 🕶️ shades (10), 👑 crown (20).
- **Streak badges** as user flair (🐸 2 days, 🍃 5, 🌿 10, 👑 20) and spoiler-free result sharing in the comments.

## Fair and cheat-proof

```mermaid
flowchart LR
  A[Date + yesterday's vote] --> B[Course generator]
  B --> C{Solver: can a frog finish?}
  C -- no --> B
  C -- yes --> D[Today's course, saved once]
  D --> E[Player taps: recorded as press frames]
  E --> F[Server replays the exact run]
  F --> G[Score, hearts, leaderboard, death map]
```

- **Every course is proven beatable.** Each day's course is generated from the date, then a solver searches for a run that reaches the Home Pond. If none exists, a new layout is generated.
- **Every obstacle is human-fair.** Obstacle sizes come from simulating the frog's real jump arc. A test measures, for every obstacle, how many different takeoff frames get a frog past it: at least 8 frames for every obstacle, median 22 frames (about 0.37 s), over 800+ obstacles.
- **The server replays every run.** The phone sends only the frames where you pressed and released. The game uses fixed 60 Hz steps and plain arithmetic, so the server replays the same run exactly and computes the score itself. A score sent by the client is ignored.
- **Hearts live on the server.** Starting a run spends a heart and gets a one-time run id. A run that is shorter in real time than in the game is refused.

## Tech

Devvit Web, React 19, TypeScript, Tailwind 4, Vite, Hono. The game is drawn on a 2D canvas in code (no image files): five worlds with parallax backgrounds, animated hazards, the frog and its death animations (boiled, singed, frozen, launched, snapped). Sound is synthesised with the Web Audio API and off by default.

- **Redis:** courses, hearts, runs, best runs (for ghosts and replays), leaderboard, death map, votes, streaks, rescue goals.
- **Realtime:** live feed, death markers, vote counts, the rescue bar and a celebration when the goal is reached.
- **Scheduler:** a new course post every day at 00:01 UTC, with the pinned recap comment and the Frog of the Day flair. An install trigger posts the first one.
- **User actions** (comment, subscribe) only on a button press.

Font: Bungee (SIL Open Font License, `public/fonts/OFL-Bungee.txt`).

## Fetch Domains

None. No external requests and no AI at runtime.

## For moderators

Install the app and today's course is posted automatically, then a new one every day. Subreddit menu: **Ribbit Run: post today's course**.

## Development

```bash
npm install
npm run test:unit   # 14 tests: solver, replay, fairness windows, hearts, anti-cheat, vote, rescue goal, recap, outfits
npm run build && npm run mock   # local copy: http://localhost:8790/game.html?mock&user=you&unlimited
npm run dev         # playtest on Reddit
```

## Licence

MIT. Built from Reddit's devvit-template-react (BSD-3-Clause).
