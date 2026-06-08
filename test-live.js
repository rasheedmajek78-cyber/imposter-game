// Live deployment smoke test against the Render URL.
// Runs ~10 scenarios covering all the major game logic with 6 players each
// (or smaller where the scenario needs it). No game code touched.

const { io } = require("socket.io-client");
const URL = process.env.URL || "https://imposter-game-ek3s.onrender.com";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0, passes = 0;
const check = (c, m) => {
  if (!c) { failures++; console.log("  ✗ " + m); }
  else { passes++; console.log("  ✓ " + m); }
};
const log = (s) => console.log(s);

function mk() {
  // Render free tier is flaky on parallel WS opens — allow polling fallback
  // and auto-retry so transient handshake errors don't kill the whole scenario.
  return io(URL, {
    transports: ["polling"], // WS handshake from this env to Render is flaky; polling works
    reconnection: true,
    reconnectionAttempts: 4,
    reconnectionDelay: 800,
    timeout: 30000,
  });
}
const connect = (s) => new Promise((res, rej) => {
  let done = false;
  s.once("connect", () => { if (!done) { done = true; res(); } });
  setTimeout(() => { if (!done) { done = true; rej(new Error("connect timeout")); } }, 45000);
});
const onceResults = (s) => new Promise((res) => s.once("results", res));
const impIndex = (roles) => roles.findIndex((r) => r && r.isImposter);

async function makeRoom(n, options) {
  const clients = Array.from({ length: n }, mk);
  // Connect sequentially with 600ms gaps so the free tier doesn't drop us.
  for (const c of clients) { await connect(c); await sleep(600); }
  const ctx = { clients, ids: [], roles: new Array(n).fill(null), code: null, mode: "firstother" };
  clients.forEach((s, i) => s.on("role", (r) => (ctx.roles[i] = r)));
  clients.forEach((s, i) => s.on("turn", (t) => { if (t.currentId === ctx.ids[i]) s.emit("clue", { clue: "c" + i }); }));
  clients.forEach((s, i) => s.on("vote-start", (vs) => {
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
  await sleep(200);
  return ctx;
}

function decideVote(ctx, i, alive) {
  const { ids, roles, mode } = ctx;
  if (mode === "catch") return ids[impIndex(roles)];
  if (mode === "parity") { return ids[roles.findIndex((r) => r && !r.isImposter)]; }
  if (mode === "tie") return i < 2 ? ids[2] : ids[0];
  if (mode === "skip") return "__skip__";
  return alive.find((id) => id !== ids[i]);
}
const close = (ctx) => ctx.clients.forEach((s) => s.close());

// ───────────────────────────────────────────────────────────
async function s1_catch() {
  log("\n── 1. Innocents catch the imposter (6p) ──");
  const ctx = await makeRoom(6, { imposters: 1, clueSeconds: 20, voteSeconds: 30 });
  ctx.mode = "catch";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover" && r.winner === "innocents" && r.reason === "caught",
    `innocents win by catching (${r.winner}/${r.reason})`);
  close(ctx);
}

async function s2_parity() {
  log("\n── 2. Imposter wins by parity (6p, 2 imposters) ──");
  const ctx = await makeRoom(6, { imposters: 2, clueSeconds: 20, voteSeconds: 30 });
  ctx.mode = "parity";
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover" && r.winner === "imposters" && r.reason === "outnumber",
    `imposters win by parity (${r.winner}/${r.reason})`);
  close(ctx);
}

async function s3_verbatim_guess() {
  log("\n── 3. Imposter wins by typing word verbatim ──");
  const ctx = await makeRoom(6, { imposters: 1, clueSeconds: 90, voteSeconds: 90 });
  let theWord = null;
  ctx.clients.forEach((s) => s.on("role", (r) => { if (r && !r.isImposter) theWord = r.word; }));
  ctx.clients.forEach((s) => s.removeAllListeners("turn"));
  ctx.clients.forEach((s, i) => s.on("turn", async (t) => {
    if (t.currentId !== ctx.ids[i]) return;
    const me = ctx.roles[i];
    if (me && me.isImposter) {
      for (let k = 0; k < 30 && !theWord; k++) await sleep(50);
      s.emit("clue", { clue: (theWord || "x").toUpperCase() });
    } else s.emit("clue", { clue: "c" + i });
  }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.type === "gameover" && r.winner === "imposters" && r.reason === "guess",
    `verbatim word clue → imposter win (${r.winner}/${r.reason})`);
  close(ctx);
}

async function s4_tie_no_elim() {
  log("\n── 4. Tie vote → no elimination, game continues (6p) ──");
  const ctx = await makeRoom(6, { imposters: 1, randomOnTie: false, clueSeconds: 20, voteSeconds: 30 });
  // 3 vote P2, 3 vote P0 — perfect tie
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients[0].on("vote-start", () => ctx.clients[0].emit("vote", { targetId: ctx.ids[2] }));
  ctx.clients[1].on("vote-start", () => ctx.clients[1].emit("vote", { targetId: ctx.ids[2] }));
  ctx.clients[2].on("vote-start", () => ctx.clients[2].emit("vote", { targetId: ctx.ids[0] }));
  ctx.clients[3].on("vote-start", () => ctx.clients[3].emit("vote", { targetId: ctx.ids[2] }));
  ctx.clients[4].on("vote-start", () => ctx.clients[4].emit("vote", { targetId: ctx.ids[0] }));
  ctx.clients[5].on("vote-start", () => ctx.clients[5].emit("vote", { targetId: ctx.ids[0] }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.tie === true && r.noElimination === true, `tie → no elimination (tie=${r.tie}, noElim=${r.noElimination})`);
  check(r.type === "round", "game continues after a tie");
  close(ctx);
}

async function s5_skip_majority() {
  log("\n── 5. Skip-majority rule: 1 vote + 4 skips → no elim ──");
  const ctx = await makeRoom(6, { imposters: 1, clueSeconds: 20, voteSeconds: 30 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  // P0 votes P2; everyone else skips
  ctx.clients[0].on("vote-start", () => ctx.clients[0].emit("vote", { targetId: ctx.ids[2] }));
  for (let i = 1; i < 6; i++)
    ctx.clients[i].on("vote-start", () => ctx.clients[i].emit("vote", { targetId: "__skip__" }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  const r = await rp;
  check(r.noElimination === true, `skips ≥ votes → no elim (eliminatedId=${r.eliminatedId})`);
  check(r.type === "round", "game continues — no premature game over");
  close(ctx);
}

async function s6_caught_guess_steal() {
  log("\n── 6. Caught imposter steals win with last-guess (6p) ──");
  const ctx = await makeRoom(6, { imposters: 1, caughtImposterGuess: true, caughtGuessSeconds: 30, clueSeconds: 20, voteSeconds: 30 });
  ctx.mode = "catch";
  let promptDeadline = null;
  ctx.clients.forEach((s) => s.on("last-guess-prompt", (d) => { promptDeadline = d.deadlineTs; }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await new Promise((res) => {
    const iv = setInterval(() => { if (promptDeadline) { clearInterval(iv); res(); } }, 100);
    setTimeout(() => { clearInterval(iv); res(); }, 60000);
  });
  const impIdx = impIndex(ctx.roles);
  const theWord = ctx.roles.find((r) => r && !r.isImposter).word;
  ctx.clients[impIdx].emit("last-guess", { word: theWord });
  const r = await rp;
  check(r.winner === "imposters" && r.reason === "lastguess", `imposters steal (${r.winner}/${r.reason})`);
  close(ctx);
}

async function s7_anon_imposters() {
  log("\n── 7. Anonymous imposters mode (6p, 2 imposters) ──");
  const ctx = await makeRoom(6, { imposters: 2, anonymousImposters: true, clueSeconds: 10, voteSeconds: 10 });
  ctx.clients[0].emit("start");
  await sleep(2000);
  const imps = ctx.roles.filter((r) => r && r.isImposter);
  check(imps.length === 2, `2 imposters dealt (got ${imps.length})`);
  check(imps.every((r) => !r.fellowImposters), "anon: each imposter's fellowImposters is null");
  check(ctx.roles.every((r) => r && r.imposterCount === 2), "all roles report imposterCount = 2");
  close(ctx);
}

async function s8_named_imposters() {
  log("\n── 8. Named imposters mode (6p, 2 imposters) ──");
  const ctx = await makeRoom(6, { imposters: 2, anonymousImposters: false, clueSeconds: 10, voteSeconds: 10 });
  ctx.clients[0].emit("start");
  await sleep(2000);
  const imps = ctx.roles.filter((r) => r && r.isImposter);
  check(imps.length === 2, `2 imposters dealt (got ${imps.length})`);
  check(imps.every((r) => Array.isArray(r.fellowImposters) && r.fellowImposters.length === 1),
    "named: each imposter sees their teammate's name");
  close(ctx);
}

async function s9_disconnect_no_premature_win() {
  log("\n── 9. Disconnected innocent doesn't flip win to imposters (6p) ──");
  const ctx = await makeRoom(6, { imposters: 1, clueSeconds: 20, voteSeconds: 30 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients.forEach((s) => s.on("vote-start", () => s.emit("vote", { targetId: "__skip__" })));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await sleep(1500);
  const impIdx = impIndex(ctx.roles);
  const dropIdx = ctx.roles.findIndex((r, i) => r && !r.isImposter && i !== impIdx && i !== 0);
  if (dropIdx >= 0) ctx.clients[dropIdx].disconnect();
  const r = await Promise.race([rp, sleep(45000).then(() => null)]);
  check(!!r, "round resolved despite the disconnect");
  if (r) {
    check(r.type === "round" || (r.type === "gameover" && r.reason !== "outnumber"),
      `no premature imposter win (got type=${r.type}, reason=${r.reason || "—"})`);
  }
  close(ctx);
}

async function s10_admin_finish_vote() {
  log("\n── 10. Admin finish-vote ends the vote with current ballots (6p) ──");
  const ctx = await makeRoom(6, { imposters: 1, clueSeconds: 20, voteSeconds: 120 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients[0].on("vote-start", () => ctx.clients[0].emit("vote", { targetId: ctx.ids[1] }));
  const rp = onceResults(ctx.clients[0]);
  ctx.clients[0].emit("start");
  await sleep(3000);
  ctx.clients[0].emit("admin-finish-vote");
  const r = await Promise.race([rp, sleep(15000).then(() => null)]);
  check(!!r, "admin-finish-vote resolved the vote without the timer");
  close(ctx);
}

async function s11_clue_history_with_positions() {
  log("\n── 11. Vote-start carries clue history + positions ──");
  const ctx = await makeRoom(6, { imposters: 1, clueSeconds: 10, voteSeconds: 10 });
  ctx.clients.forEach((s) => s.removeAllListeners("vote-start"));
  ctx.clients.forEach((s) => s.on("vote-start", () => s.emit("vote", { targetId: "__skip__" })));
  let voteStartData = null;
  ctx.clients[0].once("vote-start", (vs) => (voteStartData = vs));
  ctx.clients[0].emit("start");
  for (let i = 0; i < 60 && !voteStartData; i++) await sleep(200);
  check(!!voteStartData, "got vote-start");
  if (voteStartData) {
    const flat = Object.values(voteStartData.clueHistory || {}).flat();
    check(flat.length >= 6, `history has ≥6 entries (one per player) — got ${flat.length}`);
    check(flat.every((h) => Number.isInteger(h.position) && h.position >= 1),
      "every history entry has a position");
    check(Array.isArray(voteStartData.players) && voteStartData.players.length === 6,
      `vote list shows all 6 players`);
  }
  close(ctx);
}

async function s12_host_stays_on_disconnect() {
  log("\n── 12. Host title sticks to creator on disconnect (6p) ──");
  const ctx = await makeRoom(6, { imposters: 1 });
  const origHost = ctx.ids[0];
  let observedHostId = null;
  ctx.clients[1].on("room", (r) => (observedHostId = r.hostId));
  ctx.clients[0].disconnect();
  await sleep(2000);
  check(observedHostId === origHost,
    `host stayed the creator (${observedHostId === origHost ? "creator" : "REASSIGNED"})`);
  close(ctx);
}

// ───────────────────────────────────────────────────────────
async function main() {
  console.log(`\n🎯 Testing live deployment: ${URL}\n`);
  console.log("(Free-tier cold-start may take ~30s on the first scenario.)\n");

  const scenarios = [s1_catch, s2_parity, s3_verbatim_guess, s4_tie_no_elim, s5_skip_majority,
    s6_caught_guess_steal, s7_anon_imposters, s8_named_imposters, s9_disconnect_no_premature_win,
    s10_admin_finish_vote, s11_clue_history_with_positions, s12_host_stays_on_disconnect];

  for (const fn of scenarios) {
    try { await fn(); }
    catch (e) { failures++; console.log(`  ✗ scenario crashed: ${e.message}`); }
    // Give Render plenty of breathing room so connections fully tear down.
    await sleep(3000);
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log(`  RESULTS: ${passes} passed · ${failures} failed`);
  console.log("=".repeat(50));
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
