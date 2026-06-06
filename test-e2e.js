// End-to-end: 3 players play an elimination game to its conclusion.
// Verifies the word stays hidden mid-game, roles reveal only at game over,
// and the game ends with a winner.
const { io } = require("socket.io-client");
const URL = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.log("  ✗ " + m); } else console.log("  ✓ " + m); };
function mk() { return io(URL, { transports: ["websocket"] }); }

async function main() {
  const n = 3;
  const clients = Array.from({ length: n }, mk);
  await Promise.all(clients.map((s) => new Promise((r) => s.on("connect", r))));
  const ids = [];
  const roles = new Array(n).fill(null);
  clients.forEach((s, i) => s.on("role", (r) => (roles[i] = r)));

  let code;
  await new Promise((res) => clients[0].emit("create", { name: "P0" }, (r) => { code = r.code; ids[0] = r.playerId; res(); }));
  for (let i = 1; i < n; i++)
    await new Promise((res) => clients[i].emit("join", { code, name: "P" + i }, (r) => { ids[i] = r.playerId; res(); }));
  console.log(`Room ${code} with ${n} players.`);

  // Auto-clue on your turn.
  clients.forEach((s, i) => s.on("turn", (t) => { if (t.currentId === ids[i]) s.emit("clue", { clue: "c" + i }); }));
  // On each vote, every living player piles onto the first living candidate.
  clients.forEach((s, i) => s.on("vote-start", (vs) => {
    const alive = vs.players.map((p) => p.id);
    if (!alive.includes(ids[i])) return;
    const target = alive.find((id) => id !== ids[i]);
    if (target) s.emit("vote", { targetId: target });
  }));

  let wordLeakedMidGame = false;
  let rounds = 0;
  const gameOver = new Promise((resolve) => {
    clients[0].on("results", (data) => {
      if (data.type === "round") {
        rounds++;
        if (data.word !== undefined) wordLeakedMidGame = true;
        setTimeout(() => clients[0].emit("next"), 80);
      } else if (data.type === "gameover") {
        resolve(data);
      }
    });
  });

  clients[0].emit("start");
  const go = await Promise.race([gameOver, sleep(15000).then(() => null)]);

  console.log("\nAssertions:");
  check(!!go, "game reached a conclusion");
  check(!wordLeakedMidGame, "word stays hidden during mid-game elimination reveals");
  if (go) {
    check(["innocents", "imposters"].includes(go.winner), `game ends with a winner (${go && go.winner})`);
    check(typeof go.word === "string" && go.word.length > 0, `game over reveals the word ("${go.word}")`);
    check(Array.isArray(go.imposterIds) && go.imposterIds.length >= 1, "game over reveals the imposter(s)");
    check(["caught", "outnumber", "guess", "roundcap"].includes(go.reason), `win reason given (${go.reason})`);
  }
  console.log(`Rounds played: ${rounds + 1}`);
  console.log(failures === 0 ? "\n✅ ALL CHECKS PASSED" : `\n❌ ${failures} CHECK(S) FAILED`);
  clients.forEach((s) => s.close());
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
