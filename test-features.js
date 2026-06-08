// Tests the elimination game + settings:
//  - innocents win by voting out the imposter
//  - imposters win by reaching parity
//  - imposter wins instantly by guessing the word (verbatim); wrong guess = no-op
//  - multiple imposters + anonymous mode
//  - tie handling (random off = no elimination; random on = elimination)
const { io } = require("socket.io-client");
const URL = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.log("  ✗ " + m); } else console.log("  ✓ " + m); };
function mk() { return io(URL, { transports: ["websocket"] }); }
const connect = (s) => new Promise((r) => s.on("connect", r));
const onceResults = (s) => new Promise((res) => s.once("results", res));
const impIndex = (roles) => roles.findIndex((r) => r && r.isImposter);

async function makeRoom(n, options) {
  const clients = Array.from({ length: n }, mk);
  await Promise.all(clients.map(connect));
  const ctx = { clients, ids: [], roles: new Array(n).fill(null), code: null, mode: "firstother" };
  clients.forEach((s, i) => s.on("role", (r) => (ctx.roles[i] = r)));
  // Auto-clue so rounds reach the vote.
  clients.forEach((s, i) => s.on("turn", (t) => { if (t.currentId === ctx.ids[i]) s.emit("clue", { clue: "c" + i }); }));
  // Persistent vote handler driven by ctx.mode (set before the game starts).
  clients.forEach((s, i) => s.on("vote-start", (vs) => {
    if (ctx.mode === "hold") return; // don't vote — keep the game alive for guess tests
    const alive = vs.players.map((p) => p.id);
    if (!alive.includes(ctx.ids[i])) return;
    let target = decideVote(ctx, i, alive);
    if (!target || target === ctx.ids[i]) target = alive.find((id) => id !== ctx.ids[i]);
    if (target) s.emit("vote", { targetId: target });
  }));
  await new Promise((res) => clients[0].emit("create", { name: "P0" }, (r) => { ctx.code = r.code; ctx.ids[0] = r.playerId; res(); }));
  for (let i = 1; i < n; i++)
    await new Promise((res) => clients[i].emit("join", { code: ctx.code, name: "P" + i }, (r) => { ctx.ids[i] = r.playerId; res(); }));
  clients[0].emit("set-options", options);
  await sleep(120);
  return ctx;
}

function decideVote(ctx, i, alive) {
  const { ids, roles, mode } = ctx;
  if (mode === "catch") return ids[impIndex(roles)];
  if (mode === "parity") {
    const innIdx = roles.findIndex((r) => r && !r.isImposter);
    return ids[innIdx];
  }
  if (mode === "tie") return i < 2 ? ids[2] : ids[0]; // P0,P1->P2 ; P2,P3->P0
  return alive.find((id) => id !== ids[i]);
}

function close(ctx) { ctx.clients.forEach((s) => s.close()); }

async function scenarioCatch() {
  console.log("\n── Innocents catch the imposter (3p) ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover", "game ends when the imposter is voted out");
  check(r.winner === "innocents" && r.reason === "caught", `innocents win by catching (${r.winner}/${r.reason})`);
  close(ctx);
}

async function scenarioParity() {
  console.log("\n── Imposter wins by reaching parity (3p) ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "parity";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover", "game ends when imposter reaches parity");
  check(r.winner === "imposters" && r.reason === "outnumber", `imposters win by parity (${r.winner}/${r.reason})`);
  close(ctx);
}

async function scenarioGuessCorrect() {
  console.log("\n── Imposter wins by typing the WORD verbatim as their clue ──");
  // Make a room with a long turn timer so the first turn doesn't auto-skip
  // while we wait for role events to settle.
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 60, voteSeconds: 60 });
  // Replace makeRoom's default auto-clue with a verbatim-on-imposter handler.
  // Track the word as soon as any innocent's role event arrives.
  let theWord = null;
  ctx.clients.forEach((s, i) => s.on("role", (r) => { if (r && !r.isImposter) theWord = r.word; }));
  ctx.clients.forEach((s) => s.removeAllListeners("turn"));
  ctx.clients.forEach((s, i) => {
    s.on("turn", async (t) => {
      if (t.currentId !== ctx.ids[i]) return;
      const myRole = ctx.roles[i];
      if (myRole && myRole.isImposter) {
        // Briefly wait for the test harness to learn the word from an innocent's role event.
        for (let k = 0; k < 20 && !theWord; k++) await sleep(25);
        if (theWord) s.emit("clue", { clue: theWord.toUpperCase() });
        else s.emit("clue", { clue: "?" });
      } else {
        s.emit("clue", { clue: "x" + i });
      }
    });
  });
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover", "verbatim-word clue ends the game immediately");
  check(r.winner === "imposters" && r.reason === "guess", `imposters win (${r.winner}/${r.reason})`);
  check(!!r.guesserName, "guesser named on game-over");
  close(ctx);
}

async function scenarioInnocentLeakEndsGame() {
  console.log("\n── Innocent typing the word ⇒ imposters win (leak) ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 60, voteSeconds: 60 });
  // Strip makeRoom's default auto-clue and install our own that uses role data.
  ctx.clients.forEach((s) => s.removeAllListeners("turn"));
  let theWord = null;
  let innIdx = -1;
  ctx.clients.forEach((s, i) => s.on("role", (r) => {
    if (r && !r.isImposter) {
      theWord = r.word;
      if (innIdx === -1) innIdx = i;
    }
  }));
  ctx.clients.forEach((s, i) => s.on("turn", (t) => {
    if (t.currentId !== ctx.ids[i]) return;
    if (i === innIdx && theWord) s.emit("clue", { clue: theWord });
    else s.emit("clue", { clue: "c" + i });
  }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await Promise.race([rp, sleep(10000).then(() => null)]);
  check(!!r, "game ended after the innocent leaked the word");
  check(r && r.type === "gameover" && r.winner === "imposters" && r.reason === "leaked",
    `imposters win on leak (${r && r.winner}/${r && r.reason})`);
  close(ctx);
}

async function scenarioImposters(anon) {
  console.log(`\n── ${anon ? "Anonymous" : "Named"} multi-imposters (6p, imposters=2) ──`);
  const ctx = await makeRoom(6, { imposters: 2, anonymousImposters: anon, clueSeconds: 10, voteSeconds: 10 });
  ctx.clients[0].emit("start");
  await sleep(400);
  const imps = ctx.roles.filter((r) => r && r.isImposter);
  check(imps.length === 2, `exactly 2 imposters (got ${imps.length})`);
  check(ctx.roles.every((r) => r && r.imposterCount === 2), "everyone told imposterCount=2");
  check(imps.every((r) => r.canGuess === true), "imposters can guess");
  if (anon) check(imps.every((r) => !r.fellowImposters), "anonymous: teammate hidden");
  else check(imps.every((r) => r.fellowImposters && r.fellowImposters.length === 1), "named: teammate shown");
  close(ctx);
}

async function scenarioTie(randomOnTie) {
  console.log(`\n── Tie with randomOnTie=${randomOnTie ? "ON" : "OFF"} (4p) ──`);
  const ctx = await makeRoom(4, { imposters: 1, randomOnTie, tiebreakerWinner: "innocent", clueSeconds: 10, voteSeconds: 25 });
  ctx.mode = "tie";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.tie === true, "tie detected");
  if (randomOnTie) check(r.noElimination === false, "random-on-tie eliminated someone");
  else check(r.type === "round" && r.noElimination === true, "no elimination on tie; game continues");
  close(ctx);
}

// ── Caught-imposter last-guess (customizable) ──────────────
async function scenarioCaughtGuessCorrect() {
  console.log("\n── Caught imposter guesses CORRECTLY → steals the win (3p) ──");
  const ctx = await makeRoom(3, { imposters: 1, caughtImposterGuess: true, caughtGuessSeconds: 30, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch"; // everyone votes out the imposter
  const imp = ctx.clients[0]; // placeholder; assigned after roles arrive
  let promptDeadline = null;
  ctx.clients.forEach((s, i) => s.on("last-guess-prompt", (d) => { promptDeadline = d.deadlineTs; }));
  let pendingSeen = false;
  ctx.clients[0].on("last-guess-pending", () => (pendingSeen = true));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  // Wait until the prompt arrives (after the vote), then submit the correct word.
  await new Promise((res) => {
    const iv = setInterval(() => { if (promptDeadline) { clearInterval(iv); res(); } }, 100);
    setTimeout(() => { clearInterval(iv); res(); }, 25000);
  });
  const impIdx = impIndex(ctx.roles);
  const theWord = ctx.roles.find((r) => r && !r.isImposter).word;
  check(pendingSeen, "everyone sees the 'last guess in progress' banner");
  ctx.clients[impIdx].emit("last-guess", { word: theWord });
  const r = await rp;
  check(r.type === "gameover", "correct last-guess ends the game");
  check(r.winner === "imposters" && r.reason === "lastguess", `imposters steal the win (${r.winner}/${r.reason})`);
  close(ctx);
}

async function scenarioCaughtGuessWrong() {
  console.log("\n── Caught imposter guesses WRONG → game continues (5p) ──");
  // 5 players, 1 imposter: after they're out the innocents still win normally (caught).
  const ctx = await makeRoom(5, { imposters: 1, caughtImposterGuess: true, caughtGuessSeconds: 30, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch";
  let promptDeadline = null;
  ctx.clients.forEach((s) => s.on("last-guess-prompt", (d) => { promptDeadline = d.deadlineTs; }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await new Promise((res) => {
    const iv = setInterval(() => { if (promptDeadline) { clearInterval(iv); res(); } }, 100);
    setTimeout(() => { clearInterval(iv); res(); }, 25000);
  });
  const impIdx = impIndex(ctx.roles);
  ctx.clients[impIdx].emit("last-guess", { word: "totally-wrong-zzz" });
  const r = await rp;
  check(r.type === "gameover", "after a wrong last-guess the win check still fires");
  check(r.winner === "innocents" && r.reason === "caught", `innocents still win normally (${r.winner}/${r.reason})`);
  check(r.eliminatedWasImposter === true, "elimination is recorded");
  close(ctx);
}

async function scenarioCaughtGuessOff() {
  console.log("\n── Caught-guess OFF: no prompt fires (3p) ──");
  const ctx = await makeRoom(3, { imposters: 1, caughtImposterGuess: false, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch";
  let promptSeen = false;
  ctx.clients.forEach((s) => s.on("last-guess-prompt", () => (promptSeen = true)));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover" && r.winner === "innocents" && r.reason === "caught", "with the setting off, normal catch wins");
  check(!promptSeen, "no last-guess prompt is sent when the setting is off");
  close(ctx);
}

// ── Skip vote + showVoters + scoring stats ─────────────────
async function scenarioSkipVote() {
  console.log("\n── Skip vote + showVoters off (4p) ──");
  const ctx = await makeRoom(4, { imposters: 1, showVoters: false, clueSeconds: 10, voteSeconds: 25 });
  // Custom vote logic: everyone skips. With nobody eliminated, the game continues
  // until the round cap; with rounds=1 it ends via roundcap (innocents win by default tiebreaker).
  ctx.clients[0].emit("set-options", { rounds: 1 });
  await sleep(120);
  ctx.clients.forEach((s, i) => s.removeAllListeners("vote-start"));
  ctx.clients.forEach((s, i) => s.on("vote-start", () => s.emit("vote", { targetId: "__skip__" })));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover", "all-skip + round cap → game ends");
  check(r.votes === null, "with showVoters=off, votes are NOT broadcast");
  // Verify skip stat counted for at least one player.
  const anySkipStat = (r.players || []).some((p) => p.stats && p.stats.skipVotes > 0);
  check(anySkipStat, "skip stat is tracked per player");
  close(ctx);
}

async function scenarioShowVoters() {
  console.log("\n── showVoters ON exposes vote breakdown (4p) ──");
  const ctx = await makeRoom(4, { imposters: 1, showVoters: true, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.showVoters === true, "showVoters flag is true on the result event");
  check(r.votes && typeof r.votes === "object", "votes object is included when showVoters=on");
  close(ctx);
}

async function scenarioPointsCatch() {
  console.log("\n── Points: correct vote + innocent win (3p) ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover" && r.winner === "innocents", "innocents win");
  const imp = impIndex(ctx.roles);
  // Each surviving innocent: +2 for the correct vote + 3 for surviving win = 5.
  const innStats = r.players.filter((p, i) => i !== imp).map((p) => p.stats);
  const ok = innStats.every((s) => s.points === 5 && s.correctVotes === 1 && s.innocentWins === 1);
  check(ok, `surviving innocents get 5 pts each (correct vote 2 + win 3)`);
  const impStats = r.players[imp].stats;
  check(impStats.timesCaught === 1, "caught imposter has timesCaught=1");
  close(ctx);
}

async function scenarioPointsLastGuessSteal() {
  console.log("\n── Points: caught last-guess steal grants the +5 clutch bonus (3p) ──");
  const ctx = await makeRoom(3, { imposters: 1, caughtImposterGuess: true, caughtGuessSeconds: 30, clueSeconds: 10, voteSeconds: 20 });
  ctx.mode = "catch";
  let promptDeadline = null;
  ctx.clients.forEach((s) => s.on("last-guess-prompt", (d) => { promptDeadline = d.deadlineTs; }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await new Promise((res) => { const iv = setInterval(() => { if (promptDeadline) { clearInterval(iv); res(); } }, 100); setTimeout(() => { clearInterval(iv); res(); }, 25000); });
  const impIdx = impIndex(ctx.roles);
  const theWord = ctx.roles.find((r) => r && !r.isImposter).word;
  ctx.clients[impIdx].emit("last-guess", { word: theWord });
  const r = await rp;
  const impStats = r.players[impIdx].stats;
  // Imposter: +5 imposter-win + 5 last-guess steal = 10.
  check(r.winner === "imposters" && r.reason === "lastguess", "imposters steal the win");
  check(impStats.points === 10, `imposter gets 10 pts on the steal (got ${impStats.points})`);
  check(impStats.lastGuessSteals === 1, "lastGuessSteals tracked");
  close(ctx);
}

async function scenarioVoteListOrderMatchesClueOrder() {
  console.log("\n── Vote-screen player order matches the round's clue order ──");
  const ctx = await makeRoom(4, { imposters: 1, clueSeconds: 60, voteSeconds: 60 });
  ctx.clients.forEach((s) => s.removeAllListeners("turn"));
  let clueOrder = [];
  ctx.clients[0].on("turn", (t) => {
    // First time we see each player's turn, record it.
    if (!clueOrder.includes(t.currentId)) clueOrder.push(t.currentId);
  });
  ctx.clients.forEach((s, i) => s.on("turn", (t) => { if (t.currentId === ctx.ids[i]) s.emit("clue", { clue: "c" + i }); }));
  let voteOrder = null;
  ctx.clients[0].once("vote-start", (vs) => (voteOrder = vs.players.map((p) => p.id)));
  ctx.clients[0].emit("start");
  for (let i = 0; i < 40 && !voteOrder; i++) await sleep(150);
  const matches = voteOrder && clueOrder.length === voteOrder.length && clueOrder.every((id, i) => id === voteOrder[i]);
  check(matches, `vote list matches clue order (clue=${clueOrder.length}, vote=${voteOrder && voteOrder.length})`);
  close(ctx);
}

async function scenarioHintDifficulty() {
  console.log("\n── Hint difficulty selector picks the right variant ──");
  // Track which hint string each imposter receives under each difficulty.
  for (const diff of ["easy", "medium", "hard"]) {
    const ctx = await makeRoom(3, { imposters: 1, hintDifficulty: diff, clueSeconds: 10, voteSeconds: 10 });
    ctx.clients[0].emit("start");
    await sleep(400);
    const imp = ctx.roles.find((r) => r && r.isImposter);
    check(!!imp && !!imp.hint, `imposter receives a ${diff} hint ("${imp && imp.hint}")`);
    check(imp && imp.hintDifficulty === diff, `role payload includes hintDifficulty="${diff}"`);
    close(ctx);
  }
}

async function scenarioAdminSkipVote() {
  console.log("\n── Host can skip an AFK player's vote ──");
  // Custom setup: build a room where we control voting precisely.
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 30 });
  // Replace makeRoom's vote-start handler so P0,P1 vote but P2 stays AFK.
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients[0].on("vote-start", () => ctx.clients[0].emit("vote", { targetId: ctx.ids[1] }));
  ctx.clients[1].on("vote-start", () => ctx.clients[1].emit("vote", { targetId: ctx.ids[0] }));
  // P2 = AFK (never votes)
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await sleep(800);
  // Host skips P2's vote
  ctx.clients[0].emit("admin-skip-vote", { targetId: ctx.ids[2] });
  const r = await rp;
  check(r.type === "round" || r.type === "gameover", "round resolves after skip-vote (P2 didn't have to vote)");
  close(ctx);
}

async function scenarioAdminSkip() {
  console.log("\n── Host can force-skip a player's clue turn ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 60, voteSeconds: 60 });
  ctx.clients.forEach((s) => s.removeAllListeners("turn"));
  let firstCurrentId = null;
  let skippedClue = null;
  ctx.clients[0].on("turn", (t) => {
    if (firstCurrentId === null) {
      firstCurrentId = t.currentId;
      // host force-skips the very first player's turn
      setTimeout(() => ctx.clients[0].emit("admin-skip"), 200);
    } else if (t.clues && firstCurrentId in t.clues) {
      skippedClue = t.clues[firstCurrentId];
    }
  });
  ctx.clients[0].emit("start");
  for (let i = 0; i < 25; i++) { await sleep(150); if (skippedClue !== null) break; }
  check(skippedClue === "—", `skipped player's clue is "—" (got ${JSON.stringify(skippedClue)})`);
  close(ctx);
}

async function scenarioAdminKickLobby() {
  console.log("\n── Host kicks a player in the lobby ──");
  const ctx = await makeRoom(4, { imposters: 1, clueSeconds: 30, voteSeconds: 30 });
  let kicked = false, lastRoom = null;
  ctx.clients[1].on("kicked", () => (kicked = true));
  ctx.clients[0].on("room", (r) => (lastRoom = r));
  ctx.clients[0].emit("admin-kick", { targetId: ctx.ids[1] });
  await sleep(400);
  check(kicked, "kicked client received the 'kicked' notification");
  check(lastRoom && lastRoom.players.length === 3, `room is back to 3 players (got ${lastRoom && lastRoom.players.length})`);
  close(ctx);
}

async function scenarioAdminTransferHost() {
  console.log("\n── Host can transfer host status to another player ──");
  const ctx = await makeRoom(3, { imposters: 1 });
  let newHostId = null;
  ctx.clients[0].on("room", (r) => (newHostId = r.hostId));
  ctx.clients[0].emit("admin-transfer", { targetId: ctx.ids[1] });
  await sleep(300);
  check(newHostId === ctx.ids[1], `host transferred to P1 (got ${newHostId === ctx.ids[1] ? "P1" : "other"})`);
  close(ctx);
}

async function scenarioReconnectMidClueResendsTurn() {
  console.log("\n── BUG FIX: reconnect mid-clue re-sends the live turn event ──");
  // Long clue timer + NO auto-clue so the clue phase lingers while we
  // disconnect/reconnect a client. Then verify the server re-sends the
  // live turn event so the reconnected client's UI can recover.
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 120, voteSeconds: 120 });
  ctx.clients.forEach((s) => s.removeAllListeners("turn"));
  ctx.clients[0].emit("start");
  await sleep(500);
  // Disconnect P1, then reconnect them via a brand-new socket with their persistId.
  ctx.clients[1].disconnect();
  await sleep(300);
  const reconnected = io("http://localhost:3000", { transports: ["websocket"] });
  await new Promise((res) => reconnected.on("connect", res));
  let turnAfterReconnect = null;
  reconnected.on("turn", (t) => (turnAfterReconnect = t));
  reconnected.emit("join", { code: ctx.code, name: "P1", persistId: ctx.ids[1] }, () => {});
  for (let i = 0; i < 25 && !turnAfterReconnect; i++) await sleep(100);
  check(!!turnAfterReconnect, "server re-sent a turn event after the reconnect");
  if (turnAfterReconnect) {
    check(Array.isArray(turnAfterReconnect.turnOrder), "re-sent turn includes turnOrder");
    check(typeof turnAfterReconnect.currentId === "string", "re-sent turn includes currentId");
  }
  reconnected.close();
  close(ctx);
}

async function scenarioDisconnectedInnocentDoesntFlipWin() {
  console.log("\n── BUG FIX: disconnected innocent doesn't trigger imposter parity-win ──");
  // 4 players: 1 imp + 3 innocents. One innocent disconnects mid-game.
  // All remaining alive players skip the vote. With the previous bug, this
  // ended in "imposters win by outnumber" because aliveList dropped the
  // disconnected player. Now the win check uses role-alive (in-game and
  // alive, regardless of connected), so the game should continue.
  const ctx = await makeRoom(4, { imposters: 1, clueSeconds: 10, voteSeconds: 15 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  // All remaining clients skip
  ctx.clients.forEach((s) => s.on("vote-start", () => s.emit("vote", { targetId: "__skip__" })));
  // Subscribe BEFORE start so we don't miss events
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  // Wait for roles to land
  for (let i = 0; i < 30 && ctx.roles.filter(Boolean).length < 4; i++) await sleep(80);
  // Find an INNOCENT to drop (not the imposter)
  const impIdx = impIndex(ctx.roles);
  const dropIdx = ctx.roles.findIndex((r, i) => r && !r.isImposter && i !== impIdx);
  if (dropIdx < 0) { check(false, "test setup: couldn't find an innocent to disconnect"); close(ctx); return; }
  ctx.clients[dropIdx].disconnect();
  const r = await Promise.race([rp, sleep(20000).then(() => null)]);
  check(!!r, "round resolved despite the disconnect");
  if (r) {
    // Game should continue (type "round") — NOT end via outnumber.
    check(r.type === "round" || (r.type === "gameover" && r.reason !== "outnumber"),
      `disconnect did NOT cause premature imposter parity-win (got type=${r.type}, reason=${r.reason || "—"})`);
  }
  close(ctx);
}

async function scenarioSkipMajorityNoElimination() {
  console.log("\n── BUG FIX: 1 vote + 2 skips ⇒ no elimination ──");
  // The exact bug from the screenshot: in a 3-alive scenario, one explicit
  // vote for rash and two skips used to eliminate rash. Now it should not.
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 30 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  // P0 votes P2; P1 and P2 both skip.
  ctx.clients[0].on("vote-start", () => ctx.clients[0].emit("vote", { targetId: ctx.ids[2] }));
  ctx.clients[1].on("vote-start", () => ctx.clients[1].emit("vote", { targetId: "__skip__" }));
  ctx.clients[2].on("vote-start", () => ctx.clients[2].emit("vote", { targetId: "__skip__" }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "round", "round resolves (not game over)");
  check(r.noElimination === true, `no elimination when skips ≥ top votes (eliminatedId=${r.eliminatedId})`);
  close(ctx);
}

async function scenarioClueHistoryHasPosition() {
  console.log("\n── Clue history entries carry the player's position ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 10 });
  // Auto-skip on vote so the game survives to vote-start emit
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients.forEach((s) => s.on("vote-start", () => s.emit("vote", { targetId: "__skip__" })));
  let voteStartData = null;
  ctx.clients[0].once("vote-start", (vs) => (voteStartData = vs));
  ctx.clients[0].emit("start");
  for (let i = 0; i < 80 && !voteStartData; i++) await sleep(150);
  check(!!voteStartData, "got vote-start");
  if (voteStartData) {
    const flat = Object.values(voteStartData.clueHistory || {}).flat();
    const allHavePosition = flat.length > 0 && flat.every((h) => Number.isInteger(h.position) && h.position >= 1);
    check(allHavePosition, `every clue history entry has integer position ≥1 (got ${flat.length} entries)`);
    const positions = flat.map((h) => h.position).sort((a, b) => a - b);
    // For a 3-player round 1 with everyone clueing, we expect positions 1, 2, 3.
    check(positions.join(",") === "1,2,3", `positions for round 1 are 1,2,3 (got ${positions.join(",")})`);
  }
  close(ctx);
}

async function scenarioClueHistoryOnVote() {
  console.log("\n── Vote-start carries cumulative clue history ──");
  // Use 5 players so a single round elimination can't end the game (1 imposter
  // vs 3 remaining innocents). Everyone skips voting so no one is eliminated
  // and the game definitely reaches round 2 cleanly.
  const ctx = await makeRoom(5, { imposters: 1, rounds: 5, clueSeconds: 10, voteSeconds: 10 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients.forEach((s) => s.on("vote-start", () => s.emit("vote", { targetId: "__skip__" })));
  const histories = [];
  ctx.clients[0].on("vote-start", (vs) => histories.push(vs.clueHistory));
  ctx.clients[0].on("results", (d) => { if (d.type === "round") setTimeout(() => ctx.clients[0].emit("next"), 60); });
  ctx.clients[0].emit("start");
  for (let i = 0; i < 120 && histories.length < 2; i++) await sleep(200);
  const r1 = histories[0] || {};
  const r2 = histories[1] || {};
  const sample1 = Object.values(r1)[0] || [];
  const sample2 = Object.values(r2)[0] || [];
  check(sample1.length >= 1, `round 1 vote-start carries ≥1 clue per player (sample length ${sample1.length})`);
  check(sample2.length >= 2, `round 2 vote-start carries ≥2 cumulative clues per player (sample length ${sample2.length})`);
  // Each history entry must have { round, clue }.
  if (sample2.length >= 2) {
    const ok = sample2.every((h) => Number.isInteger(h.round) && typeof h.clue === "string");
    check(ok, "each history entry has { round: int, clue: string }");
  }
  close(ctx);
}

async function scenarioTurnOrderInTurnEvent() {
  console.log("\n── turn event carries the round's full turnOrder ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 30, voteSeconds: 30 });
  let firstTurn = null;
  ctx.clients[0].once("turn", (t) => (firstTurn = t));
  ctx.clients[0].emit("start");
  for (let i = 0; i < 30 && !firstTurn; i++) await sleep(80);
  check(firstTurn && Array.isArray(firstTurn.turnOrder), "turn event includes turnOrder array");
  check(firstTurn && firstTurn.turnOrder.length === 3, `turnOrder has all 3 players (got ${firstTurn && firstTurn.turnOrder.length})`);
  check(firstTurn && firstTurn.turnOrder[0] === firstTurn.currentId, "turnOrder[0] is the first-to-play");
  close(ctx);
}

async function scenarioAdminFinishVote() {
  console.log("\n── Host can finish the vote now with whatever votes are in ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 10, voteSeconds: 60 });
  // Only the host casts a vote; the others stay silent.
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients[0].on("vote-start", () => ctx.clients[0].emit("vote", { targetId: ctx.ids[1] }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await sleep(900);
  // Host bails the vote out early — should resolve immediately even though only
  // 1/3 votes are in and the vote timer is set to 60s.
  ctx.clients[0].emit("admin-finish-vote");
  const r = await Promise.race([rp, sleep(3000).then(() => null)]);
  check(!!r, "admin-finish-vote resolves the vote without waiting for the timer");
  close(ctx);
}

async function scenarioHostStaysOnDisconnect() {
  console.log("\n── Host stays the creator even when they briefly disconnect ──");
  const ctx = await makeRoom(3, { imposters: 1 });
  const origHostId = ctx.ids[0];
  let observedHostId = null;
  ctx.clients[1].on("room", (r) => (observedHostId = r.hostId));
  // Simulate the creator's phone going to sleep / network blip.
  ctx.clients[0].disconnect();
  await sleep(400);
  check(observedHostId === origHostId, `host stays the creator after disconnect (still ${observedHostId === origHostId ? "creator" : "REASSIGNED"})`);
  close(ctx);
}

async function scenarioCategoryFilter() {
  console.log("\n── Host category filter restricts the word pool ──");
  const { WORDS } = require("./words");
  const ctx = await makeRoom(3, { imposters: 1, wordCategories: ["Brands ™️"], clueSeconds: 10, voteSeconds: 10 });
  ctx.mode = "catch";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await Promise.race([rp, sleep(20000).then(() => null)]);
  check(!!r, "category-filtered game ran to completion");
  if (r) {
    check(typeof r.word === "string" && r.word.length > 0, `got a word: "${r && r.word}"`);
    const entry = WORDS.find((x) => x.word === r.word);
    check(entry && entry.category === "Brands ™️",
      `word "${r.word}" is from the Brands ™️ category (got ${entry && entry.category})`);
  }
  close(ctx);
}

async function main() {
  await scenarioCatch();
  await scenarioParity();
  await scenarioGuessCorrect();
  await scenarioInnocentLeakEndsGame();
  await scenarioImposters(false);
  await scenarioImposters(true);
  await scenarioTie(false);
  await scenarioTie(true);
  await scenarioCaughtGuessOff();
  await scenarioCaughtGuessCorrect();
  await scenarioCaughtGuessWrong();
  await scenarioSkipVote();
  await scenarioShowVoters();
  await scenarioPointsCatch();
  await scenarioPointsLastGuessSteal();
  await scenarioVoteListOrderMatchesClueOrder();
  await scenarioHintDifficulty();
  await scenarioAdminSkip();
  await scenarioAdminSkipVote();
  await scenarioAdminKickLobby();
  await scenarioAdminTransferHost();
  await scenarioHostStaysOnDisconnect();
  await scenarioClueHistoryOnVote();
  await scenarioClueHistoryHasPosition();
  await scenarioSkipMajorityNoElimination();
  await scenarioDisconnectedInnocentDoesntFlipWin();
  await scenarioReconnectMidClueResendsTurn();
  await scenarioTurnOrderInTurnEvent();
  await scenarioAdminFinishVote();
  await scenarioCategoryFilter();
  console.log(failures === 0 ? "\n✅ ALL FEATURE CHECKS PASSED" : `\n❌ ${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
