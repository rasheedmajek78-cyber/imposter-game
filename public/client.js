/* Imposter Game — client */
const socket = io();

// Persistent identity so refresh / reconnect keeps your seat.
let playerId = localStorage.getItem("imposter_pid") || null;
let myName = localStorage.getItem("imposter_name") || "";

let state = {
  code: null,
  hostId: null,
  phase: "home",
  players: [],
  options: {},
  myRole: null,        // { isImposter, word, hint, category, ... }
  lastTurn: null,      // most recent turn payload (used to redraw after the role card)
  voteCast: {},        // { playerId: true } — who has voted this round (host AFK-skip)
  awaitingRole: false, // hold on the role card until the player taps "Got it"
};
let hasJoined = false; // becomes true after the first successful create/join

// ── Helpers ────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const me = () => state.players.find((p) => p.id === playerId);
const isHost = () => state.hostId === playerId;
const nameOf = (id) => {
  const p = state.players.find((x) => x.id === id);
  return p ? p.name : "?";
};

function show(screen) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $("screen-" + screen).classList.add("active");
  state.phase = screen;
}

function savePid(id) {
  playerId = id;
  localStorage.setItem("imposter_pid", id);
}

// ── Home actions ───────────────────────────────────────────
$("name-input").value = myName;

$("btn-create").onclick = () => {
  const name = $("name-input").value.trim();
  if (!name) return setHomeError("Enter your name first.");
  myName = name;
  localStorage.setItem("imposter_name", name);
  socket.emit("create", { name, persistId: playerId }, (res) => {
    if (res && res.ok) {
      savePid(res.playerId);
      localStorage.setItem("imposter_room", res.code);
      hasJoined = true;
      setHomeError("");
    }
  });
};

$("btn-join").onclick = () => doJoin();
$("code-input").addEventListener("keydown", (e) => { if (e.key === "Enter") doJoin(); });
$("name-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("btn-create").click(); });

function doJoin() {
  const name = $("name-input").value.trim();
  const code = $("code-input").value.trim().toUpperCase();
  if (!name) return setHomeError("Enter your name first.");
  if (code.length < 3) return setHomeError("Enter a room code.");
  myName = name;
  localStorage.setItem("imposter_name", name);
  socket.emit("join", { code, name, persistId: playerId }, (res) => {
    if (res && res.ok) {
      savePid(res.playerId);
      localStorage.setItem("imposter_room", res.code);
      hasJoined = true;
      setHomeError("");
    } else {
      setHomeError((res && res.error) || "Could not join.");
    }
  });
}

function setHomeError(msg) { $("home-error").textContent = msg; }

// Auto-join from a shared link: /?room=ABCD
const urlRoom = new URLSearchParams(location.search).get("room");
if (urlRoom) $("code-input").value = urlRoom.toUpperCase();

// ── Lobby ──────────────────────────────────────────────────
$("btn-copy").onclick = () => {
  const link = `${location.origin}/?room=${state.code}`;
  navigator.clipboard?.writeText(link).then(() => {
    $("btn-copy").textContent = "Copied!";
    setTimeout(() => ($("btn-copy").textContent = "Copy link"), 1500);
  });
};

// Live-update the number labels as sliders move.
const bindSlider = (id, labelId) => {
  $(id).oninput = () => ($(labelId).textContent = $(id).value);
  $(id).onchange = pushOptions;
};
bindSlider("opt-rounds", "opt-rounds-val");
bindSlider("opt-clue", "opt-clue-val");
bindSlider("opt-vote", "opt-vote-val");
bindSlider("opt-caughtsecs", "opt-caughtsecs-val");
$("opt-anon").onchange = pushOptions;
$("opt-randomtie").onchange = pushOptions;
$("opt-language").onchange = pushOptions;
$("opt-showvoters").onchange = pushOptions;
$("opt-caughtguess").onchange = () => { syncCaughtGuessRow(); pushOptions(); };
function syncCaughtGuessRow() {
  // Hide the timer slider unless the feature is on.
  $("caught-guess-row").classList.toggle("hidden", !$("opt-caughtguess").checked);
}

// Segmented controls (imposters count, tiebreaker winner).
function bindSegmented(containerId) {
  $(containerId).querySelectorAll(".seg-btn").forEach((btn) => {
    btn.onclick = () => {
      $(containerId).querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      pushOptions();
    };
  });
}
bindSegmented("opt-imposters");
bindSegmented("opt-tiebreak");
bindSegmented("opt-difficulty");
const segValue = (containerId) =>
  $(containerId).querySelector(".seg-btn.active")?.dataset.val;

// ── Category selector (host) ───────────────────────────────
$("btn-toggle-cats").onclick = () => {
  const panel = $("cat-panel");
  const btn = $("btn-toggle-cats");
  const open = panel.classList.toggle("open");
  btn.classList.toggle("open", open);
  btn.querySelector(".chev").textContent = open ? "▴" : "▾";
};
$("cat-panel").addEventListener("click", (e) => {
  const t = e.target;
  if (t.classList.contains("cat-action")) {
    const cats = state.categories || [];
    if (t.dataset.act === "all") emitCategories([]); // empty = all
    else if (t.dataset.act === "clear") emitCategories([cats[0]]); // force min 1
    else if (t.dataset.act === "random") {
      const n = Math.max(1, Math.min(cats.length, parseInt($("opt-random-n").value, 10) || 5));
      const shuffled = cats.slice().sort(() => Math.random() - 0.5);
      emitCategories(shuffled.slice(0, n));
    }
  } else if (t.classList.contains("cat-chip")) {
    const cats = state.categories || [];
    const cur = state.options.wordCategories || [];
    const effective = cur.length === 0 ? cats.slice() : cur.slice();
    const cat = t.dataset.cat;
    if (effective.includes(cat)) {
      if (effective.length <= 1) return; // never drop to zero
      const next = effective.filter((c) => c !== cat);
      emitCategories(next.length === cats.length ? [] : next);
    } else {
      const next = effective.concat([cat]);
      emitCategories(next.length === cats.length ? [] : next);
    }
  }
});
function emitCategories(arr) {
  socket.emit("set-options", { wordCategories: arr });
}
function renderCategoryUI() {
  const cats = (state.categories || []).slice();
  const sel = state.options && state.options.wordCategories || [];
  const effectiveSel = sel.length === 0 ? cats : sel;
  const grid = $("cat-grid");
  if (!grid) return;
  grid.innerHTML = cats.map((c) => {
    const on = effectiveSel.includes(c);
    return `<button type="button" class="cat-chip${on ? " selected" : ""}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`;
  }).join("");
  $("cats-summary").textContent =
    sel.length === 0 ? `All ${cats.length} categories`
                     : `${sel.length} of ${cats.length} categories selected`;
}

function pushOptions() {
  socket.emit("set-options", {
    language: $("opt-language").value,
    imposters: parseInt(segValue("opt-imposters"), 10),
    rounds: parseInt($("opt-rounds").value, 10),
    clueSeconds: parseInt($("opt-clue").value, 10),
    voteSeconds: parseInt($("opt-vote").value, 10),
    hintDifficulty: segValue("opt-difficulty"),
    anonymousImposters: $("opt-anon").checked,
    randomOnTie: $("opt-randomtie").checked,
    caughtImposterGuess: $("opt-caughtguess").checked,
    caughtGuessSeconds: parseInt($("opt-caughtsecs").value, 10),
    showVoters: $("opt-showvoters").checked,
    tiebreakerWinner: segValue("opt-tiebreak"),
  });
}

$("btn-start").onclick = () => socket.emit("start");
$("btn-add-bot").onclick = () => socket.emit("add-bot");
$("btn-remove-bot").onclick = () => socket.emit("remove-bot");
$("btn-solo").onclick = () => socket.emit("solo-test");

function renderLobby() {
  $("lobby-code").textContent = state.code;
  $("player-count").textContent = `(${state.players.length})`;

  const list = $("player-list");
  list.innerHTML = "";
  state.players.forEach((p) => {
    const li = document.createElement("li");
    li.className = "clickable";
    li.innerHTML = `<span class="who">
        <span class="dot ${p.connected ? "" : "off"}"></span>
        <span>${escapeHtml(p.name)}</span>
        ${p.isHost ? '<span class="badge">HOST</span>' : ""}
        ${p.isBot ? '<span class="badge" style="background:var(--warn);color:#2a1c00">BOT</span>' : ""}
        ${p.id === playerId ? '<span class="badge" style="background:var(--card2)">YOU</span>' : ""}
      </span>
      <span class="score-pill">${p.stats ? p.stats.points : p.score} pts</span>`;
    li.onclick = () => showStats(p);
    list.appendChild(li);
  });
  renderLeaderboard();

  const botCount = state.players.filter((p) => p.isBot).length;
  if ($("btn-remove-bot")) $("btn-remove-bot").disabled = botCount === 0;

  const enough = state.players.filter((p) => p.connected).length >= (state.minPlayers || 3);
  const o = state.options || {};
  if (isHost()) {
    $("host-controls").classList.remove("hidden");
    $("waiting-host").classList.add("hidden");
    $("lobby-settings-readonly").classList.add("hidden");
    // Sync every control to the authoritative options.
    $("opt-language").value = o.language || "en";
    setSegmented("opt-imposters", String(o.imposters || 1));
    setSegmented("opt-tiebreak", o.tiebreakerWinner || "innocent");
    renderCategoryUI();
    $("opt-rounds").value = o.rounds; $("opt-rounds-val").textContent = o.rounds;
    $("opt-clue").value = o.clueSeconds; $("opt-clue-val").textContent = o.clueSeconds;
    $("opt-vote").value = o.voteSeconds; $("opt-vote-val").textContent = o.voteSeconds;
    setSegmented("opt-difficulty", o.hintDifficulty || "medium");
    $("opt-anon").checked = !!o.anonymousImposters;
    $("opt-randomtie").checked = !!o.randomOnTie;
    $("opt-showvoters").checked = !!o.showVoters;
    $("opt-caughtguess").checked = !!o.caughtImposterGuess;
    $("opt-caughtsecs").value = o.caughtGuessSeconds || 20;
    $("opt-caughtsecs-val").textContent = o.caughtGuessSeconds || 20;
    syncCaughtGuessRow();
    $("btn-start").disabled = !enough;
    $("lobby-hint").textContent = enough
      ? "Ready when you are."
      : `Need at least ${state.minPlayers || 3} players to start.`;
  } else {
    $("host-controls").classList.add("hidden");
    $("waiting-host").classList.remove("hidden");
    const ro = $("lobby-settings-readonly");
    ro.classList.remove("hidden");
    ro.innerHTML = `<h3>Settings</h3>
      <div class="ro-grid">
        <span>Imposters</span><b>${o.imposters}</b>
        <span>Rounds</span><b>${o.rounds}</b>
        <span>Turn time</span><b>${o.clueSeconds}s</b>
        <span>Vote time</span><b>${o.voteSeconds}s</b>
        <span>Hint difficulty</span><b>${(o.hintDifficulty || "medium").replace(/^./, (c) => c.toUpperCase())}</b>
        <span>Anonymous imposters</span><b>${o.anonymousImposters ? "On" : "Off"}</b>
        <span>Show voters</span><b>${o.showVoters ? "On" : "Off (anonymous)"}</b>
        <span>Caught last guess</span><b>${o.caughtImposterGuess ? `${o.caughtGuessSeconds}s` : "Off"}</b>
        <span>Tie</span><b>${o.randomOnTie ? "Random pick" : (o.tiebreakerWinner === "imposter" ? "Imposter wins" : "Innocent wins")}</b>
      </div>`;
  }
}

function setSegmented(containerId, val) {
  $(containerId).querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.val === val);
  });
}

// Top 5 players by points across all games in this session.
function renderLeaderboard() {
  const container = $("leaderboard");
  const list = $("leaderboard-list");
  if (!container || !list) return;
  const ranked = [...(state.players || [])]
    .filter((p) => p.stats && (p.stats.gamesPlayed > 0 || p.stats.points > 0))
    .sort((a, b) => b.stats.points - a.stats.points);
  if (ranked.length === 0) { container.classList.add("hidden"); return; }
  container.classList.remove("hidden");
  list.innerHTML = "";
  ranked.slice(0, 5).forEach((p, i) => {
    const li = document.createElement("li");
    li.className = "clickable";
    const medal = ["🥇","🥈","🥉","4","5"][i] || (i + 1);
    li.innerHTML = `<span class="who"><span>${medal}</span><span>${escapeHtml(p.name)}</span>${p.id === playerId ? '<span class="badge" style="background:var(--card2)">YOU</span>' : ""}</span>
      <span class="score-pill">${p.stats.points} pts</span>`;
    li.onclick = () => showStats(p);
    list.appendChild(li);
  });
}

// Click any player name → full session stats popup (+ admin actions for host).
function showStats(p) {
  if (!p || !p.stats) return;
  const s = p.stats;
  const totalVotes = s.correctVotes + s.wrongVotes;
  const accuracy = totalVotes ? Math.round((s.correctVotes / totalVotes) * 100) : null;
  $("stats-name").textContent = p.name + (p.id === playerId ? " (you)" : "");

  $("stats-body").innerHTML = `
    <span>Points</span><b class="big">${s.points}</b>
    <span>Games played</span><b>${s.gamesPlayed}</b>
    <span>Innocent wins</span><b>${s.innocentWins}</b>
    <span>Imposter wins</span><b>${s.imposterWins}</b>
    <span>Times caught (as imposter)</span><b>${s.timesCaught}</b>
    <span>Correct votes</span><b>${s.correctVotes}</b>
    <span>Wrong votes</span><b>${s.wrongVotes}</b>
    <span>Skipped</span><b>${s.skipVotes}</b>
    <span>Voting accuracy</span><b>${accuracy === null ? "—" : accuracy + "%"}</b>
    <span>Last-guess steals ⚡</span><b>${s.lastGuessSteals}</b>`;

  // Host-only admin actions for OTHER human players.
  const adminEl = $("stats-admin");
  const showAdmin = isHost() && p.id !== playerId && !p.isBot;
  adminEl.classList.toggle("hidden", !showAdmin);
  if (showAdmin) {
    const inClue = state.phase === "clue";
    const inVote = state.phase === "vote";
    const liveGame = inClue || inVote;
    const isCurrentTurn = inClue && state.lastTurn && state.lastTurn.currentId === p.id;
    // "Hasn't voted yet" — based on the room snapshot we last saw at vote start.
    const hasVoted = state.voteCast && state.voteCast[p.id] !== undefined;
    const canSkipVote = inVote && !p.eliminated && !hasVoted;
    let buttons = `<h4>Host actions</h4>`;
    if (isCurrentTurn) buttons += `<button data-act="skip-turn">⏭️ Skip ${escapeHtml(p.name)}'s clue turn</button>`;
    if (canSkipVote) buttons += `<button data-act="skip-vote">⏭️ Skip ${escapeHtml(p.name)}'s vote (AFK)</button>`;
    buttons += `<button data-act="transfer">👑 Make host</button>`;
    buttons += `<button data-act="kick" class="danger">🚫 Kick ${escapeHtml(p.name)}</button>`;
    if (liveGame) buttons += `<button data-act="end" class="danger">🛑 End the current game</button>`;
    adminEl.innerHTML = buttons;
    adminEl.querySelectorAll("[data-act]").forEach((btn) => {
      btn.onclick = () => {
        const act = btn.dataset.act;
        if (act === "skip-turn") socket.emit("admin-skip");
        else if (act === "skip-vote") socket.emit("admin-skip-vote", { targetId: p.id });
        else if (act === "transfer") socket.emit("admin-transfer", { targetId: p.id });
        else if (act === "kick") {
          if (confirm(`Kick ${p.name}? They'll be removed from the room.`)) socket.emit("admin-kick", { targetId: p.id });
          else return;
        } else if (act === "end") {
          if (confirm("End the current game and return everyone to the lobby?")) socket.emit("admin-end-game");
          else return;
        }
        $("stats-modal").classList.add("hidden");
      };
    });
  } else {
    adminEl.innerHTML = "";
  }

  $("stats-modal").classList.remove("hidden");
}
$("stats-close").onclick = () => $("stats-modal").classList.add("hidden");

// ── Socket events ──────────────────────────────────────────
socket.on("room", (data) => {
  state.code = data.code;
  state.hostId = data.hostId;
  state.players = data.players;
  state.options = data.options;
  state.minPlayers = data.minPlayers;
  state.categories = data.categories || state.categories || [];

  // Drive screen based on server state, unless we're mid private-role view.
  if (data.state === "lobby") show("lobby"), renderLobby();
  else if (data.state === "roundresult" || data.state === "gameover") { /* results screen handles itself */ }
  else if (state.phase === "home") {
    // Reconnected into an in-progress game.
    show(data.state === "vote" ? "vote" : "clue");
  }
  if (state.phase === "lobby") renderLobby();
});

// Am I currently eliminated / an imposter?
function amEliminated() { const m = me(); return !!(m && m.eliminated); }
function amImposter() { return !!(state.myRole && state.myRole.isImposter); }

socket.on("role", (role) => {
  state.myRole = role;
  // Only force the role-card interstitial when we're transitioning into the
  // game for the first time (from home or lobby). On a mid-game reconnect the
  // server re-sends the role, and we DON'T want to yank the player back to
  // a role-card screen — that would also block renderTurn from re-showing
  // the clue input and lock their UI.
  const fresh = state.phase === "home" || state.phase === "lobby";
  if (fresh) {
    state.awaitingRole = true;
    renderRole();
    show("role");
  } else {
    state.awaitingRole = false;
    renderRoleReminder();
    // If we already have the latest turn, re-render the current screen so the
    // input or vote list comes back instantly after a reconnect.
    if (state.phase === "clue" && state.lastTurn) renderTurn(state.lastTurn);
  }
});

socket.on("turn", (data) => {
  state.lastTurn = data;
  // Don't yank the player off the role card before they've read it.
  if (state.awaitingRole) return;
  show("clue");
  renderTurn(data);
});

socket.on("vote-start", (data) => {
  state.awaitingRole = false;
  stopTimer();
  show("vote");
  renderVote(data);
});

socket.on("vote-progress", (data) => {
  $("vote-progress").textContent = `(${data.voted}/${data.total} voted)`;
  // Track who has voted so the host's "Skip their vote (AFK)" admin action
  // appears only for players who haven't voted yet.
  state.voteCast = {};
  (data.votedIds || []).forEach((id) => { state.voteCast[id] = true; });
});

socket.on("results", (data) => {
  state.awaitingRole = false;
  stopTimer();
  // Wrap render so a single DOM error can't freeze the game between rounds.
  try { renderResults(data); }
  catch (err) { console.error("renderResults failed:", err); }
  show("results");
});

// ── Role screen ────────────────────────────────────────────
function renderRole() {
  const r = state.myRole;
  const card = $("role-card");
  if (r.isImposter) {
    card.classList.add("imposter");
    const others = (r.imposterCount || 1) - 1;
    $("role-title").textContent = "You're the Imposter 🤫";
    $("role-word").className = "role-word imp";
    $("role-word").textContent = "IMPOSTER";
    let sub = r.hint
      ? `Your only hint: <b>${escapeHtml(r.hint)}</b>`
      : `No hint — pure bluff.`;
    if (r.fellowImposters && r.fellowImposters.length) {
      sub += `<br/><span class="small">Fellow imposter${r.fellowImposters.length > 1 ? "s" : ""}: ${r.fellowImposters.map(escapeHtml).join(", ")}</span>`;
    } else if (others > 0) {
      sub += `<br/><span class="small">${others} other imposter${others > 1 ? "s" : ""} out there — identity hidden.</span>`;
    }
    sub += `<br/><span class="small">Blend in. Tip: tap 🎯 <b>Guess word</b> anytime — nail it and imposters win.</span>`;
    $("role-sub").innerHTML = sub;
  } else {
    card.classList.remove("imposter");
    const imps = r.imposterCount || 1;
    $("role-title").textContent = "Your secret word";
    $("role-word").className = "role-word";
    $("role-word").textContent = r.word;
    // Don't reveal the category here — keeps the imposter clueless too if they peek.
    $("role-sub").innerHTML = `<span class="small">${imps} imposter${imps > 1 ? "s" : ""} among you</span>`;
  }
}

$("btn-role-ready").onclick = () => {
  state.awaitingRole = false;
  show("clue");
  // Render whatever turn state arrived while we were reading the role card.
  if (state.lastTurn) renderTurn(state.lastTurn);
};

// ── Clue phase ─────────────────────────────────────────────
function renderTurn(data) {
  $("turn-counter").textContent = `Round ${data.roundNumber || 1} · Turn ${data.turnNumber}/${data.totalTurns}`;
  const elim = amEliminated();
  $("spectate-clue").classList.toggle("hidden", !elim);
  const mine = data.currentId === playerId && !elim;
  const status = $("turn-status");
  const wrap = $("clue-input-wrap");
  if (mine) {
    status.innerHTML = `<span class="me">Your turn — tap the box below and type a clue.</span>`;
    // Belt and braces: clear the hidden class AND any stale inline style so a
    // previous submitClue() or a leftover display:none can't keep the input
    // hidden when it's our turn again.
    wrap.classList.remove("hidden");
    wrap.style.removeProperty("display");
    $("clue-input").value = "";
    $("imp-clue-tip").classList.toggle("hidden", !amImposter());
  } else {
    status.innerHTML = elim ? "" : `Waiting on <b>${escapeHtml(nameOf(data.currentId))}</b>…`;
    wrap.classList.add("hidden");
  }
  renderClueList(data.clues);
  renderRoleReminder();
  // End-game button + Skip-current-turn button are visible to the host during
  // the clue phase. Skip is only meaningful when the current player hasn't yet
  // submitted their clue.
  const host = isHost();
  $("btn-end-game-clue").classList.toggle("hidden", !host);
  const curUnsubmitted = data.currentId && data.clues[data.currentId] === undefined;
  $("btn-skip-current-turn").classList.toggle("hidden", !host || !curUnsubmitted);
  startTimer(data.deadlineTs, state.options.clueSeconds);
}

// Persistent reminder, shown all round: your word (innocent) or your hint (imposter).
function renderRoleReminder() {
  const r = state.myRole;
  let html = "";
  let imposter = false;
  if (r) {
    if (r.isImposter) {
      imposter = true;
      html = r.hint
        ? `🎭 You're the IMPOSTER — your only hint: <b>${escapeHtml(r.hint)}</b>`
        : `🎭 You're the IMPOSTER — no hint, pure bluff.`;
      if (r.fellowImposters && r.fellowImposters.length) {
        html += ` <span class="small">(with ${r.fellowImposters.map(escapeHtml).join(", ")})</span>`;
      }
    } else if (r.word) {
      html = `✅ You're INNOCENT — your word: <b>${escapeHtml(r.word)}</b>`;
    }
  }
  ["clue-imp-hint", "vote-imp-hint"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle("hidden", !html);
    el.classList.toggle("imposter", imposter);
    el.classList.toggle("civilian", !!html && !imposter);
  });
}

function renderClueList(clues) {
  const list = $("clue-list");
  list.innerHTML = "";
  // Render in TURN order so top-to-bottom matches the play order — position 1
  // is always the first to clue, position 2 second, etc. Still-in-game-but-
  // disconnected players also appear (greyed out) so it's obvious why a round
  // may have proceeded differently than expected.
  const order = (state.lastTurn && state.lastTurn.turnOrder) || [];
  const currentId = state.lastTurn && state.lastTurn.currentId;
  const byId = Object.fromEntries(state.players.map((p) => [p.id, p]));
  for (const pid of order) {
    const p = byId[pid];
    if (!p || p.eliminated) continue;
    const given = clues[p.id];
    const li = document.createElement("li");
    if (pid === currentId && given === undefined) li.classList.add("current-turn");
    if (!p.connected) li.classList.add("offline");
    const offlineTag = p.connected ? "" : ' <span class="offline-tag">🔌 offline</span>';
    li.innerHTML = `<span>${escapeHtml(p.name)}${p.id === playerId ? " (you)" : ""}${offlineTag}</span>
      <span class="${given !== undefined ? "clue-word" : "pending"}">${
        given !== undefined ? escapeHtml(given) : "thinking…"
      }</span>`;
    list.appendChild(li);
  }
}

$("btn-clue").onclick = submitClue;
$("clue-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitClue(); });
function submitClue() {
  const clue = $("clue-input").value.trim();
  if (!clue) return;
  socket.emit("clue", { clue });
  $("clue-input-wrap").classList.add("hidden");
}

// Bar animates via CSS transition; the numeric readout updates via setInterval.
const _countdownIntervals = {}; // fillId -> intervalHandle
const _secondsIdFor = { "timer-fill": "timer-seconds", "vote-timer-fill": "vote-timer-seconds" };

function startTimer(deadlineTs, total, fillId = "timer-fill") {
  const fill = $(fillId);
  if (!fill || !deadlineTs) return;
  const remaining = Math.max(0, deadlineTs - Date.now());
  const pct = Math.max(0, Math.min(100, (remaining / (total * 1000)) * 100));
  fill.style.transition = "none";
  fill.style.width = pct + "%";
  void fill.offsetWidth; // force reflow so the next change animates
  fill.style.transition = `width ${remaining}ms linear`;
  fill.style.width = "0%";

  // Numeric readout — updates every 250ms with seconds remaining.
  const secId = _secondsIdFor[fillId];
  const secEl = secId && $(secId);
  if (_countdownIntervals[fillId]) clearInterval(_countdownIntervals[fillId]);
  if (secEl) {
    const tick = () => {
      const rem = Math.max(0, deadlineTs - Date.now());
      const s = Math.ceil(rem / 1000);
      secEl.textContent = s + "s";
      secEl.classList.toggle("warn", s <= 10 && s > 5);
      secEl.classList.toggle("danger", s <= 5);
      if (rem <= 0) {
        clearInterval(_countdownIntervals[fillId]);
        _countdownIntervals[fillId] = null;
      }
    };
    tick();
    _countdownIntervals[fillId] = setInterval(tick, 250);
  }
}

// Freeze the countdown(s) when a phase ends so no animation lingers.
function stopTimer(fillId) {
  const ids = fillId ? [fillId] : ["timer-fill", "vote-timer-fill"];
  ids.forEach((id) => {
    const fill = $(id);
    if (fill) {
      const w = getComputedStyle(fill).width;
      fill.style.transition = "none";
      fill.style.width = w;
    }
    if (_countdownIntervals[id]) {
      clearInterval(_countdownIntervals[id]);
      _countdownIntervals[id] = null;
    }
  });
}

// ── Vote phase ─────────────────────────────────────────────
let myVote = null;
function renderVote(data) {
  myVote = null;
  state.voteCast = {}; // reset per round
  state.clueHistory = data.clueHistory || {}; // remember across vote-progress updates
  renderRoleReminder();
  const elim = amEliminated();
  $("spectate-vote").classList.toggle("hidden", !elim);
  $("vote-done").classList.add("hidden");
  $("vote-progress").textContent = "";
  startTimer(data.deadlineTs, data.voteSeconds, "vote-timer-fill");

  // Vote-skip is permanent; only hide it from spectators. Also clear its
  // selected state so the highlight doesn't carry over from a previous round.
  $("btn-skip-vote").classList.toggle("hidden", elim);
  $("btn-skip-vote").classList.remove("selected");
  // End-game button + Finish-vote-now button are visible to the host.
  $("btn-end-game-vote").classList.toggle("hidden", !isHost());
  $("btn-finish-vote").classList.toggle("hidden", !isHost());

  // Build the collapsible "previous rounds" panel (skips the current round —
  // that's already shown next to each name in the vote rows).
  renderHistoryPanel(data);

  // Vote rows: clean — just the name + this round's clue (no chips).
  const list = $("vote-clues");
  list.innerHTML = "";
  data.players.forEach((p) => {
    const isMe = p.id === playerId;
    const li = document.createElement("li");
    li.className = "vote-row" + (isMe ? " self" : "");
    const clue = data.clues[p.id] !== undefined ? data.clues[p.id] : "—";
    li.innerHTML = `<span>${escapeHtml(p.name)}${isMe ? " (you)" : ""}</span>
      <span class="clue-word">${escapeHtml(clue)}</span>`;
    if (!isMe && !elim) {
      li.onclick = () => {
        myVote = p.id;
        socket.emit("vote", { targetId: p.id });
        [...list.children].forEach((c) => c.classList.remove("selected"));
        // Also clear skip's selected state — they can freely switch back
        // and forth between skip and any candidate.
        $("btn-skip-vote").classList.remove("selected");
        li.classList.add("selected");
        $("vote-done").classList.remove("hidden");
      };
    }
    list.appendChild(li);
  });
}

// Build the per-round answer-order panel from clueHistory. Hidden until the
// user taps the "Show previous rounds" button.
function renderHistoryPanel(data) {
  const btn = $("btn-history");
  const panel = $("history-panel");
  const history = data.clueHistory || {};
  const nameById = {};
  data.players.forEach((p) => (nameById[p.id] = p.name));
  state.players.forEach((p) => { if (!nameById[p.id]) nameById[p.id] = p.name; });

  // Group every history entry by round + figure out the current (max) round.
  const byRound = {};
  let currentRound = 0;
  for (const pid in history) {
    for (const h of history[pid]) {
      if (h.round > currentRound) currentRound = h.round;
      (byRound[h.round] = byRound[h.round] || []).push({
        pid, name: nameById[pid] || "?", clue: h.clue, position: h.position,
      });
    }
  }
  // Drop the current round — it's already on the vote rows.
  delete byRound[currentRound];
  // Sort each round's entries by position (1st, 2nd, …).
  for (const r in byRound) byRound[r].sort((a, b) => (a.position || 99) - (b.position || 99));
  const rounds = Object.keys(byRound).map(Number).sort((a, b) => a - b);

  if (rounds.length === 0) {
    btn.classList.add("hidden");
    panel.classList.remove("open");
    panel.innerHTML = "";
    return;
  }

  let html = '<div class="history-inner">';
  for (const r of rounds) {
    html += `<div class="round-block"><div class="round-title">Round ${r} · answer order</div>`;
    for (const e of byRound[r]) {
      const isMe = e.pid === playerId;
      const skipClass = e.clue === "—" ? "skip" : "";
      const cluetext = e.clue === "—" ? "— skipped" : escapeHtml(e.clue);
      const nameHtml = isMe
        ? `<b>${escapeHtml(e.name)} (you)</b>`
        : escapeHtml(e.name);
      html += `<div class="answer-row">
        <span class="pos">${e.position ? ordinal(e.position) : ""}</span>
        <span class="ans-name">${nameHtml}</span>
        <span class="ans-clue ${skipClass}">${cluetext}</span>
      </div>`;
    }
    html += "</div>";
  }
  html += "</div>";
  panel.innerHTML = html;
  // Reset to collapsed when a new vote phase starts.
  panel.classList.remove("open");
  btn.classList.remove("open", "hidden");
  setHistoryBtnLabel(false);
}

function setHistoryBtnLabel(open) {
  const btn = $("btn-history");
  btn.innerHTML = (open ? "📜 Hide previous rounds " : "📜 Show previous rounds ")
    + '<span class="chev">▾</span>';
}

$("btn-history").onclick = () => {
  const panel = $("history-panel");
  const btn = $("btn-history");
  const open = panel.classList.toggle("open");
  btn.classList.toggle("open", open);
  setHistoryBtnLabel(open);
};

// ── Results ────────────────────────────────────────────────
function renderResults(data) {
  if (data.type === "gameover") renderGameOver(data);
  else renderRoundResult(data);
}

// Mid-game elimination reveal — word stays secret, game continues.
function renderRoundResult(data) {
  $("result-round").textContent = `Round ${data.roundNumber} complete`;
  const banner = $("result-banner");
  if (data.noElimination) {
    banner.className = "result-banner";
    banner.textContent = "Vote tied — nobody was eliminated";
  } else {
    const wasImp = data.eliminatedWasImposter;
    banner.className = "result-banner " + (wasImp ? "win" : "lose");
    let txt = `${data.eliminatedName} was ${wasImp ? "an IMPOSTER 🎭" : "INNOCENT 😇"}`;
    if (data.lastGuessUsed) txt += " — last guess missed 😅";
    banner.textContent = txt;
  }
  $("reveal-card").innerHTML = `
    <div class="reveal-row"><span>Imposters left</span><b>${data.aliveImposters}</b></div>
    <div class="reveal-row"><span>Players left</span><b>${data.aliveImposters + data.aliveInnocents}</b></div>`;
  $("breakdown-heading").textContent = "This round's clues & votes";
  renderBreakdown(data, []); // roles stay hidden until the game ends
  $("score-section").classList.add("hidden");

  const host = isHost();
  $("btn-next").classList.toggle("hidden", !host);
  $("btn-restart").classList.add("hidden");
  $("waiting-next").classList.toggle("hidden", host);
  $("waiting-next").textContent = "Waiting for the host to start the next round…";
}

// Final game-over screen — reveal everything + winner.
function renderGameOver(data) {
  $("result-round").textContent = "Game Over";
  const impWin = data.winner === "imposters";
  const iWon = amImposter() ? impWin : !impWin;
  const banner = $("result-banner");
  banner.className = "result-banner " + (iWon ? "win" : "lose");
  banner.textContent = impWin ? "Imposters win 😈" : "Innocents win ✅";

  const reasonText = {
    caught: "All imposters were voted out.",
    outnumber: "The imposters reached the innocents.",
    guess: `${data.guesserName || "An imposter"} guessed the word!`,
    lastguess: `${data.guesserName || "An imposter"} pulled off the last-guess steal!`,
    leaked: `${data.guesserName || "An innocent"} accidentally said the word out loud!`,
    roundcap: "The round limit was reached.",
  }[data.reason] || "";

  const names = data.imposterNames || [];
  $("reveal-card").innerHTML = `
    <div class="reveal-row"><span>Why</span><b style="font-size:14px;color:var(--muted);text-align:right">${escapeHtml(reasonText)}</b></div>
    <div class="reveal-row"><span>The word was</span><b id="reveal-word">${escapeHtml(data.word)}</b></div>
    <div class="reveal-row"><span>${names.length > 1 ? "The imposters were" : "The imposter was"}</span><b id="reveal-imposter">${names.map(escapeHtml).join(", ") || "(left)"}</b></div>`;
  $("breakdown-heading").textContent = "Final round";
  renderBreakdown(data, data.imposterIds || []);
  $("score-section").classList.remove("hidden");
  renderScores(data.players);
  $("score-heading").textContent = "Wins 🏆";

  const host = isHost();
  $("btn-next").classList.add("hidden");
  $("btn-restart").classList.toggle("hidden", !host);
  $("waiting-next").classList.toggle("hidden", host);
  $("waiting-next").textContent = "Waiting for the host to start a new game…";
}

// Shared per-player breakdown row builder. impIds=[] keeps roles hidden.
function renderBreakdown(data, impIds) {
  const list = $("result-list");
  list.innerHTML = "";
  const votes = data.votes; // null when host disabled showVoters
  const clues = data.clues || {};
  const playerById = Object.fromEntries(data.players.map((p) => [p.id, p]));
  // Voter tags per target — only when showVoters is on.
  const votersByTarget = {};
  if (votes) {
    for (const voterId in votes) {
      const t = votes[voterId];
      if (t === "__skip__") continue;
      (votersByTarget[t] = votersByTarget[t] || []).push(voterId);
    }
  }
  // Count votes per target from the tally (works whether or not voters are visible).
  const tally = data.tally || {};
  data.players.forEach((p) => {
    const votesGot = tally[p.id] || 0;
    const isImp = impIds.includes(p.id);
    const li = document.createElement("li");
    li.classList.add("clickable");
    if (p.eliminated) li.classList.add("eliminated");
    const clue = clues[p.id] !== undefined ? clues[p.id] : "—";
    let voterTags = "";
    if (votes && votersByTarget[p.id]) {
      voterTags = `<div class="voter-tags">` +
        votersByTarget[p.id].map((vid) => `<span class="voter-tag">${escapeHtml((playerById[vid] || {}).name || "?")}</span>`).join("") +
        `</div>`;
    }
    li.innerHTML = `<span class="${isImp ? "result-list-imp" : ""}">${escapeHtml(p.name)}${
      isImp ? " 🎭" : ""
    } <span class="muted small">“${escapeHtml(clue)}”</span>${voterTags}</span>
      <span class="muted small">${votesGot} vote${votesGot === 1 ? "" : "s"}</span>`;
    li.onclick = () => showStats(p);
    list.appendChild(li);
  });
  // Surface a "skipped" footer if any skips happened.
  if (votes) {
    const skips = Object.values(votes).filter((v) => v === "__skip__").length;
    if (skips > 0) {
      const li = document.createElement("li");
      li.style.opacity = 0.6;
      li.innerHTML = `<span>⏭️ Skipped</span><span class="muted small">${skips} player${skips === 1 ? "" : "s"}</span>`;
      list.appendChild(li);
    }
  }
}

function renderScores(players) {
  const list = $("score-list");
  if (!list) return;
  list.innerHTML = "";
  [...players]
    .sort((a, b) => (b.stats ? b.stats.points : b.score) - (a.stats ? a.stats.points : a.score))
    .forEach((p, i) => {
      const li = document.createElement("li");
      li.className = "clickable";
      const medal = ["🥇","🥈","🥉"][i] || "";
      const pts = p.stats ? p.stats.points : p.score;
      li.innerHTML = `<span class="who"><span>${medal} ${escapeHtml(p.name)}</span>${
        p.id === playerId ? '<span class="badge" style="background:var(--card2)">YOU</span>' : ""
      }</span><span class="score-pill">${pts} pts</span>`;
      li.onclick = () => showStats(p);
      list.appendChild(li);
    });
}

$("btn-next").onclick = () => socket.emit("next");
$("btn-restart").onclick = () => socket.emit("restart");

// Host: end the current game from the play screens.
function confirmEndGame() {
  if (!isHost()) return;
  if (confirm("End the current game now? Everyone returns to the lobby.")) {
    socket.emit("admin-end-game");
  }
}
$("btn-end-game-clue").onclick = confirmEndGame;
$("btn-end-game-vote").onclick = confirmEndGame;

// Host quick-actions on the play screens.
$("btn-skip-current-turn").onclick = () => {
  if (!isHost()) return;
  const curName = state.lastTurn && nameOf(state.lastTurn.currentId);
  if (confirm(`Skip ${curName || "the current player"}'s turn?`)) socket.emit("admin-skip");
};
$("btn-finish-vote").onclick = () => {
  if (!isHost()) return;
  if (confirm("Finish the vote now with whatever votes are already in?")) {
    socket.emit("admin-finish-vote");
  }
};

// Skip vote — abstain.
$("btn-skip-vote").onclick = () => {
  if (amEliminated()) return;
  socket.emit("vote", { targetId: "__skip__" });
  // Mark skip as the current selection (don't hide it!), and clear any player
  // row that was previously selected. The button stays visible so the user can
  // freely switch between skip and any candidate.
  document.querySelectorAll("#vote-clues .vote-row.selected").forEach((c) => c.classList.remove("selected"));
  $("btn-skip-vote").classList.add("selected");
  $("vote-done").classList.remove("hidden");
};


// ── Caught imposter: one-shot LAST GUESS ────────────────────
// Everyone gets a banner that the caught player is guessing right now.
socket.on("last-guess-pending", (d) => {
  $("lastguess-pending-name").textContent = d.eliminatedName;
  $("lastguess-pending").classList.remove("hidden");
  startLastGuessBar("lastguess-pending-fill", d.deadlineTs, d.seconds);
});

// Only the caught imposter receives this — show the private guess modal.
socket.on("last-guess-prompt", (d) => {
  $("lastguess-input").value = "";
  $("lastguess-modal").classList.remove("hidden");
  startLastGuessBar("lastguess-fill", d.deadlineTs, d.seconds);
});

// Private — wrong guess: just close the modal; the round-result reveal arrives next.
socket.on("last-guess-result", (d) => {
  $("lastguess-modal").classList.add("hidden");
});

function startLastGuessBar(fillId, deadlineTs, total) {
  const fill = $(fillId);
  if (!fill) return;
  const remaining = Math.max(0, deadlineTs - Date.now());
  fill.style.transition = "none";
  fill.style.width = "100%";
  void fill.offsetWidth;
  fill.style.transition = `width ${remaining}ms linear`;
  fill.style.width = "0%";
}

$("lastguess-submit").onclick = submitLastGuess;
$("lastguess-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitLastGuess(); });
function submitLastGuess() {
  const w = $("lastguess-input").value.trim();
  if (!w) return;
  socket.emit("last-guess", { word: w });
  $("lastguess-modal").classList.add("hidden"); // result/round event will follow
}

// Whenever a results event arrives the pending banner must clear.
socket.on("results", () => {
  $("lastguess-pending").classList.add("hidden");
  $("lastguess-modal").classList.add("hidden");
});

// ── Misc ───────────────────────────────────────────────────
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// 1 -> "1st", 2 -> "2nd", 11 -> "11th", etc.
function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Auto-rejoin on socket reconnect. Socket.io may reconnect under a NEW
// socketId after a network blip — the server's player record still points
// at the dead one, so targeted emits like "role" stop reaching us. By
// re-emitting join with our stored persistId, the server reattaches our
// new socketId and resumes delivering events.
socket.on("connect", () => {
  if (!hasJoined) return; // first connection, nothing to restore yet
  const code = localStorage.getItem("imposter_room");
  const pid = localStorage.getItem("imposter_pid");
  if (!code || !pid) return;
  socket.emit("join", { code, name: myName, persistId: pid }, (res) => {
    if (!res || !res.ok) {
      // Room is gone (server restarted) or game closed — return to home cleanly.
      localStorage.removeItem("imposter_room");
      hasJoined = false;
      show("home");
    }
  });
});

// Kicked notice — wipe local state and bounce home with an inline message.
socket.on("kicked", (d) => {
  hasJoined = false;
  localStorage.removeItem("imposter_room");
  state.code = null;
  state.players = [];
  show("home");
  setHomeError((d && d.reason) || "You were removed from the room.");
});
