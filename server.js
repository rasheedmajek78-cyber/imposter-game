// Imposter Game — multiplayer server.
// Express serves the static client; Socket.IO runs the realtime game.
// The secret word lives ONLY on the server, so players can't peek via dev tools.

const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");
const { WORDS, CATEGORIES } = require("./words");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Disable caching of HTML/JS/CSS so phones always get the latest build.
// Mobile Safari and Chrome will otherwise hold an old client.js for hours, even
// after a "hard refresh", which makes new features look like they didn't ship.
app.use(
  express.static(path.join(__dirname, "public"), {
    etag: false,
    lastModified: false,
    setHeaders: (res, filePath) => {
      if (/\.(html|js|css)$/.test(filePath)) {
        res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        res.set("Pragma", "no-cache");
        res.set("Expires", "0");
      }
    },
  })
);
app.get("/healthz", (_req, res) => res.send("ok"));

// ── In-memory room store ───────────────────────────────────
// rooms[code] = {
//   code, hostId, state, options, usedWords:Set,
//   players: [{ id, name, socketId, connected, score }],
//   round: { word, hint, imposterId, turnOrder, turnIndex, clues:{}, votes:{}, deadlineTs },
//   timer: NodeJS.Timeout | null
// }
const rooms = Object.create(null);

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous 0/O/1/I
const MIN_PLAYERS = 3;

function makeCode() {
  let code;
  do {
    code = Array.from({ length: 4 }, () =>
      CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
    ).join("");
  } while (rooms[code]);
  return code;
}

function makeId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// ── Word selection with NO REPEATS within a room ───────────
function pickWord(room) {
  // Allowed categories: empty option array = all of them.
  const allowed = room.options.wordCategories;
  const inAllowed = (w) => !allowed || allowed.length === 0 || allowed.includes(w.category);

  let pool = WORDS.filter((w) => inAllowed(w) && !room.usedWords.has(w.word));
  if (pool.length === 0) {
    // Whole filtered bank used — reset and start fresh within the same filter.
    room.usedWords.clear();
    pool = WORDS.filter(inAllowed);
    // Safety net: if the host's filter produced no words at all (shouldn't
    // happen because the UI requires ≥1 category), fall back to the full bank.
    if (pool.length === 0) pool = WORDS.slice();
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  room.usedWords.add(chosen.word);
  return chosen;
}

function connectedPlayers(room) {
  return room.players.filter((p) => p.connected);
}

function publicPlayers(room) {
  const inGame = room.state !== "lobby";
  return room.players.map((p) => ({
    id: p.id,
    name: p.name,
    connected: p.connected,
    score: p.score,
    isHost: p.id === room.hostId,
    isBot: !!p.isBot,
    // Eliminated only matters once a game is running.
    eliminated: inGame ? !!p.inGame && !p.alive : false,
    stats: p.stats || makeStats(),
  }));
}

// ── Bots (for solo testing/simulation) ─────────────────────
const BOT_NAMES = ["Botley", "RoboClue", "Mimic", "Echo", "Decoy", "Bluffbot", "Sleuthy", "Cypher"];

// Fresh stats blob — accumulates across all games in this session/room.
function makeStats() {
  return {
    points: 0,
    gamesPlayed: 0,
    innocentWins: 0,
    imposterWins: 0,
    timesCaught: 0,         // voted out as an imposter
    correctVotes: 0,        // votes you cast for an actual imposter
    wrongVotes: 0,          // votes you cast for an innocent
    skipVotes: 0,           // times you abstained
    successfulGuesses: 0,   // imposters who guessed the word from the 🎯 button
    lastGuessSteals: 0,     // caught imposters who guessed during their last shot
  };
}

function addBot(room) {
  if (room.players.length >= 20) return false;
  const used = new Set(room.players.map((p) => p.name));
  const name =
    BOT_NAMES.find((n) => !used.has(n)) || "Bot" + (room.players.length + 1);
  room.players.push({
    id: makeId(),
    name,
    socketId: null,
    connected: true,
    score: 0,
    isBot: true,
    stats: makeStats(),
    joinedAt: Date.now(),
  });
  return true;
}

// A bot's clue: pull a meaningful word from the game's related hint so it
// plays believably without ever saying the secret word (hints never contain it).
function botClueWord(room) {
  const g = room.game;
  if (!g) return "hmm";
  const h = hintFor(g, room.options.hintDifficulty) || "";
  const stop = new Set(["the", "and", "for", "with", "a", "an", "of", "to", "in", "on"]);
  const words = h
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z]/g, ""))
    .filter((w) => w.length > 2 && !stop.has(w.toLowerCase()));
  if (words.length === 0) return "hmm";
  return words[Math.floor(Math.random() * words.length)].toLowerCase();
}

// Broadcast non-secret room state to everyone in the room.
function broadcastRoom(room) {
  const base = {
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    options: room.options,
    players: publicPlayers(room),
    minPlayers: MIN_PLAYERS,
    roundNumber: room.game ? room.game.roundNumber : 0,
    categories: CATEGORIES, // available category list for the host's selector
  };
  io.to(room.code).emit("room", base);
}

function clearTimer(room) {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}

function findRoomBySocket(socketId) {
  for (const code in rooms) {
    const room = rooms[code];
    const player = room.players.find((p) => p.socketId === socketId);
    if (player) return { room, player };
  }
  return null;
}

// ── Game phases ────────────────────────────────────────────
// How many imposters this game — capped so innocents never become the minority.
function imposterCountFor(room) {
  const n = connectedPlayers(room).length;
  const want = room.options.imposters || 1;
  return Math.max(1, Math.min(want, Math.floor(n / 2)));
}

function nameOf(room, id) {
  const p = room.players.find((x) => x.id === id);
  return p ? p.name : "?";
}

// Players still standing this game: dealt in, connected, not eliminated.
function aliveList(room) {
  return room.players.filter((p) => p.inGame && p.connected && p.alive);
}

// All players still in this game whose role wasn't taken out by a VOTE.
// Used for win-condition checks so a disconnected innocent can't accidentally
// trigger an imposter parity-win just by their phone losing signal.
function inGameRoleAlive(room) {
  return room.players.filter((p) => p.inGame && p.alive);
}

// Start a brand-new game: pick one word + the imposters, deal everyone in alive.
function startGame(room) {
  clearTimer(room);
  const active = connectedPlayers(room);
  if (active.length < MIN_PLAYERS) return;

  const picked = pickWord(room);
  const shuffled = active.map((p) => p.id);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const imposterIds = shuffled.slice(0, imposterCountFor(room));

  room.players.forEach((p) => {
    p.inGame = p.connected; // late-joiners (lobby only) are all here
    p.alive = p.connected;
  });

  room.game = {
    word: picked.word,
    // Each word ships with three difficulty variants — pick at send-time per host setting.
    hints: { easy: picked.easy, medium: picked.medium, hard: picked.hard },
    category: picked.category,
    imposterIds,
    roundNumber: 0,
    eliminated: [],
    // Cumulative clue history: { playerId: [{ round, clue }, ...] } so voters
    // can see what each player has said across all past rounds.
    clueHistory: {},
  };

  for (const p of active) if (p.socketId) sendRole(room, p);
  startRound(room);
}

function sendRole(room, p) {
  const g = room.game;
  const isImposter = g.imposterIds.includes(p.id);
  let fellowImposters = null;
  if (isImposter && !room.options.anonymousImposters && g.imposterIds.length > 1) {
    fellowImposters = g.imposterIds.filter((id) => id !== p.id).map((id) => nameOf(room, id));
  }
  io.to(p.socketId).emit("role", {
    isImposter,
    word: isImposter ? null : g.word,
    // Imposter hint is now PERMANENT — always sent. Difficulty selects which
    // variant they receive (easy / medium / hard).
    hint: hintFor(g, room.options.hintDifficulty),
    hintDifficulty: room.options.hintDifficulty,
    // Never send the category — it would narrow the imposter's guesses too much,
    // and the innocents don't need it either (they already have the word).
    imposterCount: g.imposterIds.length,
    fellowImposters,
    canGuess: isImposter,
  });
}

// Picks the right hint for the current difficulty. Falls back gracefully if
// only an older single-string `hint` is present on an entry.
function hintFor(game, difficulty) {
  if (game.hints) return game.hints[difficulty] || game.hints.medium || game.hints.easy;
  return game.hint || null;
}

// Start one elimination round (same game): living players give clues, then vote.
function startRound(room) {
  clearTimer(room);
  const g = room.game;
  if (!g) return;
  const alive = aliveList(room);
  if (alive.length < 2) return;

  g.roundNumber += 1;

  // Random clue order EVERY round. Within the round we go top-to-bottom in this
  // shuffled order, and the vote screen lists candidates in the same order.
  const order = alive.map((p) => p.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  room.round = { turnOrder: order, turnIndex: 0, clues: {}, votes: {}, deadlineTs: null };
  room.state = "clues";
  broadcastRoom(room);
  beginTurn(room);
}

function beginTurn(room) {
  clearTimer(room);
  const r = room.round;
  if (!r) return;

  // Skip players who left or were eliminated mid-round.
  while (r.turnIndex < r.turnOrder.length) {
    const pid = r.turnOrder[r.turnIndex];
    const player = room.players.find((p) => p.id === pid);
    if (player && player.connected && player.alive) break;
    r.turnIndex++;
  }

  if (r.turnIndex >= r.turnOrder.length) {
    startVoting(room);
    return;
  }

  const currentId = r.turnOrder[r.turnIndex];
  const duration = room.options.clueSeconds * 1000;
  r.deadlineTs = Date.now() + duration;

  io.to(room.code).emit("turn", {
    currentId,
    turnNumber: r.turnIndex + 1,
    totalTurns: r.turnOrder.length,
    clues: r.clues,
    // Send the round's turnOrder so the client can render the clue list
    // top-to-bottom in the actual play order (the user explicitly asked for
    // position-1-goes-first instead of insertion-order display).
    turnOrder: r.turnOrder,
    deadlineTs: r.deadlineTs,
    roundNumber: room.game.roundNumber,
  });

  room.timer = setTimeout(() => {
    if (room.round && room.round.clues[currentId] === undefined) {
      room.round.clues[currentId] = "—";
      // Record the timeout-skip in cumulative history (with position).
      (room.game.clueHistory[currentId] = room.game.clueHistory[currentId] || []).push({
        round: room.game.roundNumber,
        clue: "—",
        position: room.round.turnOrder.indexOf(currentId) + 1,
      });
    }
    room.round.turnIndex++;
    beginTurn(room);
  }, duration + 250);

  const currentPlayer = room.players.find((p) => p.id === currentId);
  if (currentPlayer && currentPlayer.isBot) {
    setTimeout(() => {
      if (
        room.round &&
        room.state === "clues" &&
        room.round.turnOrder[room.round.turnIndex] === currentId &&
        room.round.clues[currentId] === undefined
      ) {
        submitClue(room, currentPlayer, botClueWord(room));
      }
    }, 900 + Math.random() * 900);
  }
}

function submitClue(room, player, clueRaw) {
  const r = room.round;
  const g = room.game;
  if (!r || !g || room.state !== "clues") return;
  const currentId = r.turnOrder[r.turnIndex];
  if (player.id !== currentId) return;
  if (r.clues[player.id] !== undefined) return;

  const clue = String(clueRaw || "").trim().slice(0, 24) || "—";
  r.clues[player.id] = clue;
  // Append to the per-game cumulative history (visible during voting).
  // Position is 1-indexed turn position within this round (e.g. "I went 3rd").
  (g.clueHistory[player.id] = g.clueHistory[player.id] || []).push({
    round: g.roundNumber,
    clue,
    position: r.turnOrder.indexOf(player.id) + 1,
  });
  clearTimer(room);

  // ⭐ Word said verbatim → imposters win immediately.
  //   - Imposter typing it: classic "guess" win (they were ready to commit).
  //   - Innocent typing it: a critical "leak" — they've handed the word to the
  //     imposters, so the imposter side wins right there.
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (norm(clue) === norm(g.word)) {
    const wasImp = g.imposterIds.includes(player.id);
    endGame(room, "imposters", wasImp ? "guess" : "leaked", {
      guesserId: player.id,
      guesserName: player.name,
      tally: {},
      votes: null,
      clues: r.clues,
    });
    return;
  }

  r.turnIndex++;
  beginTurn(room);
}

function startVoting(room) {
  clearTimer(room);
  room.state = "vote";
  room.round.votes = {};
  const voteMs = (room.options.voteSeconds || 60) * 1000;
  const deadlineTs = Date.now() + voteMs;
  room.round.voteDeadlineTs = deadlineTs;
  // Vote list is shown in the SAME order as the round's clue turn order
  // (round is randomized; both phases display the same top-to-bottom order).
  const aliveById = new Map(aliveList(room).map((p) => [p.id, p]));
  const orderedAlive = room.round.turnOrder
    .map((id) => aliveById.get(id))
    .filter(Boolean);
  io.to(room.code).emit("vote-start", {
    players: orderedAlive.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot })),
    clues: room.round.clues,
    // Cumulative clue history per player so voters can review past rounds.
    clueHistory: room.game.clueHistory,
    deadlineTs,
    voteSeconds: room.options.voteSeconds,
  });
  broadcastRoom(room);

  room.timer = setTimeout(() => {
    if (room.state === "vote" && room.round) {
      // Non-action = implicit skip. Anyone who didn't vote OR skip by the time
      // the vote timer expires is auto-recorded as a skip so they count toward
      // the "majority skipped, nobody gets eliminated" rule.
      for (const p of aliveList(room)) {
        if (room.round.votes[p.id] === undefined) room.round.votes[p.id] = SKIP_VOTE;
      }
      resolveVote(room);
    }
  }, voteMs + 250);

  // Living bots vote for a random other living player.
  alive.filter((p) => p.isBot).forEach((bot) => {
    setTimeout(() => {
      if (room.state !== "vote" || !room.round) return;
      if (room.round.votes[bot.id] !== undefined) return;
      const choices = aliveList(room).filter((p) => p.id !== bot.id);
      if (!choices.length) return;
      submitVote(room, bot, choices[Math.floor(Math.random() * choices.length)].id);
    }, 1200 + Math.random() * 1500);
  });
}

const SKIP_VOTE = "__skip__";
function submitVote(room, player, targetId) {
  const r = room.round;
  if (!r || room.state !== "vote") return;
  if (!player.alive) return; // eliminated players can't vote
  if (targetId === SKIP_VOTE) {
    // Skip is permanent — anyone can abstain.
    r.votes[player.id] = SKIP_VOTE;
  } else {
    if (player.id === targetId) return;
    const target = room.players.find((p) => p.id === targetId);
    if (!target || !target.alive) return;
    r.votes[player.id] = targetId;
  }

  const voters = aliveList(room).map((p) => p.id);
  const allVoted = voters.every((id) => r.votes[id] !== undefined);
  io.to(room.code).emit("vote-progress", {
    voted: Object.keys(r.votes).length,
    total: voters.length,
    votedIds: Object.keys(r.votes),
  });
  if (allVoted) resolveVote(room);
}

// Tally the vote, eliminate the loser, then check whether the game is over.
function resolveVote(room) {
  clearTimer(room);
  const r = room.round;
  const g = room.game;
  if (!r || !g || room.state === "roundresult" || room.state === "gameover") return;

  // Tally — skips don't count toward elimination, but we DO need their count
  // to decide whether the room as a whole wanted to eliminate someone.
  const tally = {};
  let skipCount = 0;
  for (const voterId in r.votes) {
    const t = r.votes[voterId];
    if (t === SKIP_VOTE) { skipCount += 1; continue; }
    tally[t] = (tally[t] || 0) + 1;
  }
  let topCount = 0;
  for (const id in tally) topCount = Math.max(topCount, tally[id]);
  const topIds = Object.keys(tally).filter((id) => tally[id] === topCount);
  const isTie = topCount === 0 || topIds.length > 1;
  // ⭐ Skip-majority rule: a player is only eliminated if more people voted to
  // remove them than skipped. Fixes the bug where 1 vote + 2 skips eliminated
  // the target — majority of the room had opted out of eliminating anyone.
  const skipsBeatVotes = skipCount >= topCount;

  // Per-vote stats + accuracy points for innocents who voted an actual imposter.
  for (const voterId in r.votes) {
    const voter = room.players.find((p) => p.id === voterId);
    if (!voter) continue;
    const t = r.votes[voterId];
    const isImpVoter = g.imposterIds.includes(voterId);
    if (t === SKIP_VOTE) {
      voter.stats.skipVotes += 1;
    } else if (g.imposterIds.includes(t)) {
      voter.stats.correctVotes += 1;
      if (!isImpVoter) {
        voter.stats.points += 2;
        voter.score += 2;
      }
    } else {
      voter.stats.wrongVotes += 1;
    }
  }

  let eliminatedId = null;
  // No elimination if skips meet or exceed the top vote count, regardless
  // of whether there was a tie.
  if (!skipsBeatVotes) {
    if (!isTie) eliminatedId = topIds[0];
    else if (room.options.randomOnTie && topCount > 0)
      eliminatedId = topIds[Math.floor(Math.random() * topIds.length)];
  }

  let eliminatedWasImposter = false;
  if (eliminatedId) {
    eliminatedWasImposter = g.imposterIds.includes(eliminatedId);
  }

  // ⭐ Customizable: voted-out imposter gets one final guess at the word.
  // Skip if we couldn't realistically award a meaningful win (bots shouldn't
  // get to guess — that'd be unfair magic; let humans only do this).
  const elim = eliminatedId ? room.players.find((p) => p.id === eliminatedId) : null;
  if (
    eliminatedWasImposter &&
    room.options.caughtImposterGuess &&
    elim && !elim.isBot
  ) {
    pendLastGuess(room, eliminatedId, isTie, tally, r);
    return;
  }

  // No last-guess detour — finalize the elimination immediately.
  if (elim) {
    elim.alive = false;
    g.eliminated.push({ id: elim.id, name: elim.name, wasImposter: eliminatedWasImposter });
  }
  return concludeRoundOrEnd(room, { eliminatedId, eliminatedWasImposter, isTie, tally, votes: r.votes, clues: r.clues });
}

// Pause the game while the caught imposter has one private chance to guess.
function pendLastGuess(room, eliminatedId, isTie, tally, r) {
  const g = room.game;
  room.state = "lastguess";
  const secs = room.options.caughtGuessSeconds || 20;
  const deadlineTs = Date.now() + secs * 1000;
  room.lastGuess = {
    eliminatedId,
    deadlineTs,
    tally,
    votes: r.votes,
    clues: r.clues,
    isTie,
  };

  // Tell everyone we're paused; only the caught player gets the private prompt.
  io.to(room.code).emit("last-guess-pending", {
    eliminatedId,
    eliminatedName: nameOf(room, eliminatedId),
    deadlineTs,
    seconds: secs,
  });
  const target = room.players.find((p) => p.id === eliminatedId);
  if (target && target.socketId) {
    io.to(target.socketId).emit("last-guess-prompt", { deadlineTs, seconds: secs });
  }
  broadcastRoom(room);

  // Timeout = treat as a wrong guess.
  room.timer = setTimeout(() => {
    if (room.state === "lastguess" && room.lastGuess && room.lastGuess.eliminatedId === eliminatedId) {
      resolveLastGuess(room, null /* no guess */);
    }
  }, secs * 1000 + 250);
}

// Imposter submits (or times out on) their last guess.
function resolveLastGuess(room, guessRaw) {
  const lg = room.lastGuess;
  const g = room.game;
  if (!lg || !g || room.state !== "lastguess") return;
  clearTimer(room);

  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const correct = guessRaw != null && norm(guessRaw) === norm(g.word);
  const elim = room.players.find((p) => p.id === lg.eliminatedId);

  if (correct) {
    // Caught imposter steals the win for their team.
    endGame(room, "imposters", "lastguess", {
      eliminatedId: lg.eliminatedId,
      eliminatedWasImposter: true,
      tie: lg.isTie,
      tally: lg.tally,
      votes: lg.votes,
      clues: lg.clues,
      guesserId: lg.eliminatedId,
      guesserName: elim ? elim.name : "(left)",
    });
    return;
  }

  // Wrong (or timed out) — finalize the elimination, continue the game.
  if (elim) {
    elim.alive = false;
    g.eliminated.push({ id: elim.id, name: elim.name, wasImposter: true });
  }
  // Tell the eliminated player whether they were right/wrong.
  if (elim && elim.socketId) {
    io.to(elim.socketId).emit("last-guess-result", { correct: false });
  }
  room.lastGuess = null;
  concludeRoundOrEnd(room, {
    eliminatedId: lg.eliminatedId,
    eliminatedWasImposter: true,
    isTie: lg.isTie,
    tally: lg.tally,
    votes: lg.votes,
    clues: lg.clues,
    lastGuessUsed: true,
  });
}

// Shared post-elimination logic: check win conditions, otherwise reveal the round.
function concludeRoundOrEnd(room, info) {
  const g = room.game;
  const r = room.round;
  // Win checks use role-alive (includes disconnected). aliveList excludes
  // disconnected players, which is correct for clue/vote turns but WRONG
  // for win conditions — a temporary disconnect shouldn't be treated as
  // a permanent loss of an innocent.
  const roleAlive = inGameRoleAlive(room);
  const alive = aliveList(room); // still used for the round-result emit below
  const aliveImps = roleAlive.filter((p) => g.imposterIds.includes(p.id)).length;
  const aliveInns = roleAlive.length - aliveImps;
  let outcome = null;
  if (aliveImps === 0) outcome = { winner: "innocents", reason: "caught" };
  else if (aliveImps >= aliveInns) outcome = { winner: "imposters", reason: "outnumber" };
  else if (g.roundNumber >= room.options.rounds)
    outcome = { winner: room.options.tiebreakerWinner === "imposter" ? "imposters" : "innocents", reason: "roundcap" };

  if (outcome) {
    endGame(room, outcome.winner, outcome.reason, {
      eliminatedId: info.eliminatedId,
      eliminatedWasImposter: info.eliminatedWasImposter,
      tie: info.isTie,
      tally: info.tally,
      votes: info.votes,
      clues: info.clues,
    });
    return;
  }

  // Game continues — reveal the elimination, host advances to the next round.
  room.state = "roundresult";
  io.to(room.code).emit("results", {
    type: "round",
    roundNumber: g.roundNumber,
    eliminatedId: info.eliminatedId,
    eliminatedName: info.eliminatedId ? nameOf(room, info.eliminatedId) : null,
    eliminatedWasImposter: info.eliminatedWasImposter,
    tie: info.isTie,
    noElimination: info.eliminatedId === null,
    aliveImposters: aliveImps,
    aliveInnocents: aliveInns,
    tally: info.tally,
    // Privacy: hide who voted for whom when the host turns showVoters off.
    votes: room.options.showVoters ? info.votes : null,
    showVoters: !!room.options.showVoters,
    clues: info.clues,
    players: publicPlayers(room),
    lastGuessUsed: !!info.lastGuessUsed, // surfaces "they tried, missed"
  });
  broadcastRoom(room);
}

function endGame(room, winner, reason, extra = {}) {
  clearTimer(room);
  const g = room.game;
  room.state = "gameover";

  // ── Award points for the game outcome ───────────────────
  // Innocents catching all imposters:
  //   +3 to each surviving innocent (clutch survivors)
  //   +1 to each eliminated innocent (took bullets for the team)
  // Imposters winning (any reason):
  //   +5 to each imposter
  //   +3 bonus to whoever guessed the word from the 🎯 button
  //   +5 bonus to a caught imposter who pulled off the last-guess steal
  for (const p of room.players) {
    if (!p.inGame) continue;
    const isImp = g.imposterIds.includes(p.id);
    p.stats.gamesPlayed += 1;
    if (winner === "innocents" && !isImp) {
      const bonus = p.alive ? 3 : 1;
      p.stats.points += bonus;
      p.score += bonus;
      p.stats.innocentWins += 1;
    } else if (winner === "imposters" && isImp) {
      p.stats.points += 5;
      p.score += 5;
      p.stats.imposterWins += 1;
    }
    // Always log when an imposter was caught (even if their team won later via guess).
    if (isImp && !p.alive) p.stats.timesCaught += 1;
  }
  if (winner === "imposters" && extra.guesserId) {
    const guesser = room.players.find((p) => p.id === extra.guesserId);
    if (guesser) {
      if (reason === "lastguess") {
        guesser.stats.points += 5;
        guesser.score += 5;
        guesser.stats.lastGuessSteals += 1;
      } else if (reason === "guess") {
        guesser.stats.points += 3;
        guesser.score += 3;
        guesser.stats.successfulGuesses += 1;
      }
    }
  }

  // Anonymize the vote breakdown if the host turned off showVoters.
  const safeExtra = Object.assign({}, extra);
  if ("votes" in safeExtra && !room.options.showVoters) safeExtra.votes = null;
  io.to(room.code).emit(
    "results",
    Object.assign(
      {
        type: "gameover",
        winner,
        reason,
        word: g.word,
        hint: hintFor(g, room.options.hintDifficulty),
        category: g.category,
        imposterIds: g.imposterIds,
        imposterNames: g.imposterIds.map((id) => nameOf(room, id)),
        players: publicPlayers(room),
        roundNumber: g.roundNumber,
        showVoters: !!room.options.showVoters,
      },
      safeExtra
    )
  );
  broadcastRoom(room);
}

// ── Socket wiring ──────────────────────────────────────────
io.on("connection", (socket) => {
  socket.on("create", ({ name, persistId }, cb) => {
    const code = makeCode();
    const id = persistId || makeId();
    const room = {
      code,
      hostId: id,
      state: "lobby",
      options: {
        language: "en",
        imposters: 1,
        rounds: 5,
        clueSeconds: 30,
        voteSeconds: 60,
        hintDifficulty: "medium",     // easy / medium / hard — imposter hint level
        anonymousImposters: false,
        randomOnTie: false,
        tiebreakerWinner: "innocent", // who wins a tie when randomOnTie is off
        caughtImposterGuess: false,   // voted-out imposter gets one final guess
        caughtGuessSeconds: 20,       // how long they have to guess
        showVoters: true,             // round results show who voted for whom
        wordCategories: [],           // empty array = all categories allowed
      },
      usedWords: new Set(),
      players: [],
      round: null,
      game: null,
      timer: null,
    };
    rooms[code] = room;
    room.players.push({
      id,
      name: cleanName(name),
      socketId: socket.id,
      connected: true,
      score: 0,
      stats: makeStats(),
      joinedAt: Date.now(),
    });
    socket.join(code);
    cb && cb({ ok: true, code, playerId: id });
    broadcastRoom(room);
  });

  socket.on("join", ({ code, name, persistId }, cb) => {
    code = String(code || "").toUpperCase().trim();
    const room = rooms[code];
    if (!room) return cb && cb({ ok: false, error: "Room not found." });

    // Reconnect path: same persistId already in room.
    let player = persistId && room.players.find((p) => p.id === persistId);
    if (player) {
      player.socketId = socket.id;
      player.connected = true;
      if (name) player.name = cleanName(name);
    } else {
      if (room.state !== "lobby") {
        return cb && cb({ ok: false, error: "Game already started." });
      }
      if (room.players.length >= 20) {
        return cb && cb({ ok: false, error: "Room is full (20 max)." });
      }
      const id = persistId || makeId();
      player = {
        id,
        name: cleanName(name),
        socketId: socket.id,
        connected: true,
        score: 0,
        stats: makeStats(),
        joinedAt: Date.now(),
      };
      room.players.push(player);
    }
    socket.join(code);
    cb && cb({ ok: true, code, playerId: player.id, state: room.state });

    // Re-send private role on reconnect mid-game.
    if (room.game && (room.state === "clues" || room.state === "vote" || room.state === "roundresult")) {
      sendRole(room, player);
      // Also catch the client up to the CURRENT live phase. Without this, a
      // reconnect mid-clue-phase leaves them stuck on a stale screen (status
      // says "Your turn" but the input never re-appears because they missed
      // the live turn event).
      if (room.state === "clues" && room.round) {
        const r = room.round;
        const currentId = r.turnOrder[r.turnIndex];
        io.to(socket.id).emit("turn", {
          currentId,
          turnNumber: r.turnIndex + 1,
          totalTurns: r.turnOrder.length,
          clues: r.clues,
          turnOrder: r.turnOrder,
          deadlineTs: r.deadlineTs,
          roundNumber: room.game.roundNumber,
        });
      } else if (room.state === "vote" && room.round) {
        const aliveById = new Map(aliveList(room).map((p) => [p.id, p]));
        const orderedAlive = r => r.turnOrder.map((id) => aliveById.get(id)).filter(Boolean);
        io.to(socket.id).emit("vote-start", {
          players: orderedAlive(room.round).map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot })),
          clues: room.round.clues,
          clueHistory: room.game.clueHistory,
          deadlineTs: room.round.voteDeadlineTs,
          voteSeconds: room.options.voteSeconds,
        });
      }
    }
    broadcastRoom(room);
  });

  socket.on("set-options", (opts) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "lobby") return;
    const o = room.options;
    if (opts.hintDifficulty === "easy" || opts.hintDifficulty === "medium" || opts.hintDifficulty === "hard")
      o.hintDifficulty = opts.hintDifficulty;
    if (typeof opts.anonymousImposters === "boolean") o.anonymousImposters = opts.anonymousImposters;
    if (typeof opts.randomOnTie === "boolean") o.randomOnTie = opts.randomOnTie;
    if (typeof opts.caughtImposterGuess === "boolean") o.caughtImposterGuess = opts.caughtImposterGuess;
    if (Number.isFinite(opts.caughtGuessSeconds)) o.caughtGuessSeconds = Math.min(60, Math.max(5, opts.caughtGuessSeconds));
    if (typeof opts.showVoters === "boolean") o.showVoters = opts.showVoters;
    if (Array.isArray(opts.wordCategories)) {
      // Keep only known categories. Empty array = "all categories allowed".
      const valid = opts.wordCategories.filter((c) => typeof c === "string" && CATEGORIES.includes(c));
      // Don't let the host filter every category away — fall back to "all" if they do.
      o.wordCategories = valid.length === 0 ? [] : valid;
    }
    if (opts.tiebreakerWinner === "innocent" || opts.tiebreakerWinner === "imposter")
      o.tiebreakerWinner = opts.tiebreakerWinner;
    if (opts.language === "en") o.language = opts.language;
    if (Number.isFinite(opts.imposters)) o.imposters = Math.min(3, Math.max(1, Math.round(opts.imposters)));
    if (Number.isFinite(opts.rounds)) o.rounds = Math.min(20, Math.max(1, Math.round(opts.rounds)));
    if (Number.isFinite(opts.clueSeconds)) o.clueSeconds = Math.min(120, Math.max(10, opts.clueSeconds));
    if (Number.isFinite(opts.voteSeconds)) o.voteSeconds = Math.min(300, Math.max(15, opts.voteSeconds));
    broadcastRoom(room);
  });

  socket.on("start", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId) return;
    if (connectedPlayers(room).length < MIN_PLAYERS) return;
    startGame(room);
  });

  // Host adds a test bot (lobby only) so one person can simulate a full game.
  socket.on("add-bot", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "lobby") return;
    addBot(room);
    broadcastRoom(room);
  });

  // One-tap solo test: fill with bots up to the minimum, then start immediately.
  socket.on("solo-test", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "lobby") return;
    while (connectedPlayers(room).length < MIN_PLAYERS && addBot(room)) {}
    broadcastRoom(room);
    if (connectedPlayers(room).length >= MIN_PLAYERS) startGame(room);
  });

  // Host removes the most recently added bot.
  socket.on("remove-bot", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "lobby") return;
    for (let i = room.players.length - 1; i >= 0; i--) {
      if (room.players[i].isBot) {
        room.players.splice(i, 1);
        break;
      }
    }
    broadcastRoom(room);
  });

  socket.on("clue", ({ clue }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    submitClue(found.room, found.player, clue);
  });

  socket.on("vote", ({ targetId }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    submitVote(found.room, found.player, targetId);
  });

  // Host advances to the next elimination round of the SAME game.
  socket.on("next", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId) return;
    if (room.state !== "roundresult") return;
    startRound(room);
  });

  // The caught imposter's one-shot final guess (only valid in "lastguess" state).
  socket.on("last-guess", ({ word }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (room.state !== "lastguess" || !room.lastGuess) return;
    if (player.id !== room.lastGuess.eliminatedId) return; // only the caught imposter
    resolveLastGuess(room, word);
  });

  // ── Host admin actions ───────────────────────────────────
  // Force-skip the current player's clue turn (for AFK players).
  socket.on("admin-skip", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "clues" || !room.round) return;
    const curId = room.round.turnOrder[room.round.turnIndex];
    if (room.round.clues[curId] === undefined) {
      room.round.clues[curId] = "—";
      (room.game.clueHistory[curId] = room.game.clueHistory[curId] || []).push({
        round: room.game.roundNumber,
        clue: "—",
        position: room.round.turnOrder.indexOf(curId) + 1,
      });
    }
    clearTimer(room);
    room.round.turnIndex++;
    beginTurn(room);
  });

  // Host: resolve the vote immediately with whatever votes are in. Any player
  // who hasn't voted is auto-recorded as a skip so the tally stays consistent.
  socket.on("admin-finish-vote", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "vote" || !room.round) return;
    for (const p of aliveList(room)) {
      if (room.round.votes[p.id] === undefined) room.round.votes[p.id] = SKIP_VOTE;
    }
    resolveVote(room);
  });

  // Force-skip an AFK player's VOTE — locks in a skip on their behalf.
  socket.on("admin-skip-vote", ({ targetId }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId || room.state !== "vote" || !room.round) return;
    const target = room.players.find((p) => p.id === targetId);
    if (!target || !target.alive) return;
    if (room.round.votes[targetId] !== undefined) return;
    room.round.votes[targetId] = SKIP_VOTE;
    const voters = aliveList(room).map((p) => p.id);
    const allVoted = voters.every((id) => room.round.votes[id] !== undefined);
    io.to(room.code).emit("vote-progress", {
      voted: Object.keys(room.round.votes).length,
      total: voters.length,
      votedIds: Object.keys(room.round.votes),
    });
    if (allVoted) resolveVote(room);
  });

  // Kick a player. In the lobby they can re-join. Mid-game they're permanently
  // eliminated (treated like a leaver).
  socket.on("admin-kick", ({ targetId }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId) return;
    if (targetId === room.hostId) return; // can't kick yourself
    const target = room.players.find((p) => p.id === targetId);
    if (!target) return;
    // Notify the kicked socket so it can show a clean message + leave.
    if (target.socketId) io.to(target.socketId).emit("kicked", { reason: "Removed by host." });
    if (room.state === "lobby") {
      room.players = room.players.filter((p) => p.id !== targetId);
    } else {
      target.connected = false;
      target.alive = false;
      target.kicked = true;
    }
    // Mid-game: maybe this kick triggers a win condition.
    if (room.state === "clues" && room.round && room.round.turnOrder[room.round.turnIndex] === targetId) {
      beginTurn(room); // move past their turn
    } else if (room.state === "vote" && room.round) {
      const voters = aliveList(room).map((p) => p.id);
      const allVoted = voters.length > 0 && voters.every((id) => room.round.votes[id] !== undefined);
      if (allVoted) return resolveVote(room);
    }
    broadcastRoom(room);
  });

  // Transfer host to another player.
  socket.on("admin-transfer", ({ targetId }) => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId) return;
    const target = room.players.find((p) => p.id === targetId && p.connected && !p.isBot);
    if (!target) return;
    room.hostId = targetId;
    broadcastRoom(room);
  });

  // End the game early and return to the lobby (session stats persist).
  socket.on("admin-end-game", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId) return;
    if (room.state === "lobby") return;
    clearTimer(room);
    room.round = null;
    room.game = null;
    room.state = "lobby";
    broadcastRoom(room);
  });

  // Play again after a game ends: back to the lobby (session scores persist).
  socket.on("restart", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    if (player.id !== room.hostId) return;
    clearTimer(room);
    room.round = null;
    room.game = null;
    room.state = "lobby";
    broadcastRoom(room);
  });

  socket.on("disconnect", () => {
    const found = findRoomBySocket(socket.id);
    if (!found) return;
    const { room, player } = found;
    player.connected = false;

    // Host is permanent — set when the room is created and only changed by an
    // explicit admin-transfer from the current host. On disconnect we keep the
    // hostId as-is; if the original host reconnects they retain host status.
    // (Was previously auto-reassigning to the first remaining human, which made
    // host title bounce around on any network blip.)

    // If only bots remain (no humans), schedule room cleanup.
    if (connectedPlayers(room).filter((p) => !p.isBot).length === 0) {
      clearTimer(room);
      setTimeout(() => {
        const r = rooms[room.code];
        if (r && connectedPlayers(r).filter((p) => !p.isBot).length === 0)
          delete rooms[room.code];
      }, 60 * 1000);
      return;
    }

    // If it was this player's turn, move on.
    if (
      room.state === "clues" &&
      room.round &&
      room.round.turnOrder[room.round.turnIndex] === player.id
    ) {
      beginTurn(room);
    } else if (room.state === "vote" && room.round) {
      // Maybe everyone still alive has voted now.
      const voters = aliveList(room).map((p) => p.id);
      const allVoted = voters.length > 0 && voters.every((id) => room.round.votes[id] !== undefined);
      if (allVoted) resolveVote(room);
    }
    broadcastRoom(room);
  });
});

function cleanName(name) {
  const n = String(name || "").trim().slice(0, 16);
  return n || "Player";
}

// Resilience: never let one bad game crash the whole server for everyone.
process.on("uncaughtException", (e) => console.error("Uncaught exception:", e));
process.on("unhandledRejection", (e) => console.error("Unhandled rejection:", e));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Imposter game running on http://localhost:${PORT}`);
});
