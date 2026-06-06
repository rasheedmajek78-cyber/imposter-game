# 🕵️ Find the Imposter

A multiplayer word party game. Everyone gets the same secret word — except one player (the imposter), who only gets a *related hint*. Players take turns giving one-word clues, then vote on who the faker is.

Built fresh with the three things that matter:

- **No repeating words** — each room remembers every word it has used and never repeats one until the whole bank is exhausted.
- **Hints that actually relate** — every word is hand-paired with a genuinely related hint (`Pizza → "Italian slice"`, `Basketball → "Hoops & court"`), so the imposter can plausibly blend in.
- **Real online multiplayer** — friends join from their own phones with a 4-letter room code. The secret word stays on the server, so nobody can peek in dev tools.

---

## Play locally (test it now)

You need [Node.js 18+](https://nodejs.org).

```bash
cd imposter-game
npm install
npm start
```

Open **http://localhost:3000**. To test multiplayer on one machine, open a few browser tabs (use incognito/private windows so each tab is a separate player).

To play with people **on your own Wi-Fi**, find your PC's local IP (`ipconfig` on Windows → IPv4 Address, e.g. `192.168.1.5`) and have others open `http://192.168.1.5:3000`.

---

## Put it online so friends anywhere can join (free, ~3 min)

This repo is ready for [Render](https://render.com)'s free tier.

1. Push this folder to a **GitHub** repo (or use Render's "Public Git" option).
2. Go to **render.com → New → Web Service**, connect the repo.
3. Render auto-detects `render.yaml`. Just click **Create Web Service**.
4. Wait for the build, then you get a public URL like `https://imposter-game-xxxx.onrender.com`.
5. Share that link (or the link's `?room=CODE`) with friends — they each open it on their phone.

> Free Render services sleep after ~15 min idle; the first visitor waits ~30s for it to wake. Fine for game nights.

**Alternatives:** the same `npm start` works on Railway, Fly.io, Glitch, or any Node host. Only requirement: the host sets `PORT` (this app reads `process.env.PORT`).

---

## How the game works

It's an **elimination game** — one secret word for the whole game, fixed roles:

1. **Lobby** — host creates a room, others join with the code (3+ players).
2. **Roles** — everyone secretly sees the word; the imposter(s) see only a hint. Roles stay the same all game.
3. **Round** — every living player gives a timed one-word clue, then everyone votes to eliminate one player. The eliminated player's role is revealed.
4. **Repeat** — new rounds keep eliminating one player each, until a win condition triggers.

**The game ends when:**
- 🟢 **Innocents win** — all imposters have been voted out.
- 🔴 **Imposters win** — the imposters reach parity (equal the innocents still standing)…
- 🔴 **…or an imposter guesses the secret word** — imposters have a **🎯 Guess word** button; guess it *verbatim* (case-insensitive) and they win instantly. Wrong guesses are private — nobody is told.

Eliminated players spectate until the game ends. The word stays secret (even from spectators-who-were-imposters' targets) until game over. Winning a game scores a point for each member of the winning side; standings carry across **Play Again**.

### Host settings (lobby)
- **Word List Language** — English (more languages can be added in `words.js`).
- **Imposters (1–3)** — how many imposters (auto-capped so innocents start as the majority).
- **Max Rounds** — safety cap; if reached without a natural result, the **Tiebreaker Winner** decides.
- **Turn Time** — seconds per clue (10–90s).
- **Vote Time** — seconds to vote before it auto-tallies (15–120s).
- **Imposter Hint** — on/off. On gives the imposter a medium-difficulty hint; off is pure-bluff hard mode.
- **Anonymous Imposters** — when on (and 2+ imposters), imposters don't learn who their teammates are.
- **Random on Tie** — on a tied vote, eliminate a random tied player instead of nobody.
- **Tiebreaker Winner** — if the round cap is hit (or a tie with Random-on-Tie off), choose whether Innocents or Imposters win.

### Hint difficulty
Each word's hint points to the right ballpark without giving it away — e.g. `Octopus → "An ocean animal"`, `Vampire → "A scary character"`. The imposter has a direction but still has to bluff.

---

## Add your own words

Open [`words.js`](words.js) and add entries to the `WORDS` array:

```js
{ word: "Lighthouse", hint: "Guides the ships", category: "Objects" },
```

Keep hints genuinely related but never containing the word itself.

---

## Project layout

```
imposter-game/
├── server.js        # Express + Socket.IO, all game logic & rooms
├── words.js         # The curated word + hint bank
├── public/
│   ├── index.html   # All game screens
│   ├── style.css    # Mobile-first styling
│   └── client.js    # Client game flow
├── render.yaml      # One-click free deploy config
└── package.json
```
