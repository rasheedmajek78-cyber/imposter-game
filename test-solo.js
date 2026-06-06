// Verifies the one-tap "solo-test" flow runs a full elimination game with bots:
// auto-filled players, clues + votes happen automatically, and the game
// reaches a clean game-over with a winner.
const { io } = require("socket.io-client");
const URL = "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.log("  ✗ " + m); } else console.log("  ✓ " + m); };

async function main() {
  const me = io(URL, { transports: ["websocket"] });
  let myId = null, myRole = null, lastRoom = null;

  me.on("room", (r) => (lastRoom = r));
  me.on("role", (r) => (myRole = r));
  me.on("turn", (t) => { if (t.currentId === myId) me.emit("clue", { clue: "myclue" }); });
  me.on("vote-start", (vs) => {
    const alive = vs.players.map((p) => p.id);
    if (!alive.includes(myId)) return; // eliminated
    const target = alive.find((id) => id !== myId);
    if (target) me.emit("vote", { targetId: target });
  });

  let gameOverData = null;
  me.on("results", (data) => {
    if (data.type === "round") setTimeout(() => me.emit("next"), 80); // host advances
    else if (data.type === "gameover") gameOverData = data;
  });

  await new Promise((res) => me.on("connect", res));
  await new Promise((res) => me.emit("create", { name: "Rasheed" }, (r) => { myId = r.playerId; res(); }));
  // Keep the solo game brisk and bounded so it always concludes.
  me.emit("set-options", { rounds: 3, clueSeconds: 10, voteSeconds: 15 });
  await sleep(150);
  me.emit("solo-test");

  // Wait for the game to play out (bot turns/votes have built-in delays).
  for (let i = 0; i < 160 && !gameOverData; i++) await sleep(250);

  console.log("\nAssertions:");
  check(lastRoom && lastRoom.players.length >= 3, `auto-filled to >= 3 players (got ${lastRoom && lastRoom.players.length})`);
  check(!!myRole, "game started immediately (role assigned without manual Start)");
  check(!!gameOverData, "elimination game reached game over");
  if (gameOverData) {
    check(["innocents", "imposters"].includes(gameOverData.winner), `winner declared (${gameOverData.winner})`);
    check(typeof gameOverData.word === "string" && gameOverData.word.length > 0, `word revealed ("${gameOverData.word}")`);
  }
  console.log(failures === 0 ? "\n✅ SOLO-TEST FLOW PASSED" : `\n❌ ${failures} CHECK(S) FAILED`);
  me.close();
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
