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
  console.log("\n── Imposter guesses the word (verbatim, case-insensitive) ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 30, voteSeconds: 40 });
  ctx.mode = "hold"; // no voting — let the imposter guess first
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await sleep(400);
  const imp = impIndex(ctx.roles);
  const theWord = ctx.roles.find((r) => r && !r.isImposter).word;
  ctx.clients[imp].emit("guess", { word: theWord.toUpperCase() });
  const r = await rp;
  check(r.type === "gameover", "correct guess ends the game immediately");
  check(r.winner === "imposters" && r.reason === "guess", `imposters win by guess (${r.winner}/${r.reason})`);
  check(!!r.guesserName, "guesser named on game-over");
  close(ctx);
}

async function scenarioGuessWrong() {
  console.log("\n── Wrong guess does NOT end the game ──");
  const ctx = await makeRoom(3, { imposters: 1, clueSeconds: 30, voteSeconds: 40 });
  ctx.mode = "hold"; // no voting — isolate the wrong-guess behaviour
  ctx.clients[0].emit("start");
  await sleep(400);
  const imp = impIndex(ctx.roles);
  let res = null, ended = false;
  ctx.clients[imp].once("guess-result", (d) => (res = d));
  ctx.clients[imp].once("results", () => (ended = true));
  ctx.clients[imp].emit("guess", { word: "totally-wrong-zzz" });
  await sleep(500);
  check(res && res.correct === false, "wrong guess returns correct:false privately");
  check(!ended, "wrong guess does not end the game");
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

async function main() {
  await scenarioCatch();
  await scenarioParity();
  await scenarioGuessCorrect();
  await scenarioGuessWrong();
  await scenarioImposters(false);
  await scenarioImposters(true);
  await scenarioTie(false);
  await scenarioTie(true);
  await scenarioCaughtGuessOff();
  await scenarioCaughtGuessCorrect();
  await scenarioCaughtGuessWrong();
  console.log(failures === 0 ? "\n✅ ALL FEATURE CHECKS PASSED" : `\n❌ ${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
