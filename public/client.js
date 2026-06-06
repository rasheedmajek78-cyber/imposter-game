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
  myRole: null,        // { isImposter, word, hint, category }
  currentTurnId: null,
  timerInterval: null,
};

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
  // The guess button only belongs on the clue/vote screens.
  if (screen !== "clue" && screen !== "vote") $("guess-fab").classList.add("hidden");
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
$("opt-hint").onchange = pushOptions;
$("opt-anon").onchange = pushOptions;
$("opt-randomtie").onchange = pushOptions;
$("opt-language").onchange = pushOptions;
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
const segValue = (containerId) =>
  $(containerId).querySelector(".seg-btn.active")?.dataset.val;

function pushOptions() {
  socket.emit("set-options", {
    language: $("opt-language").value,
    imposters: parseInt(segValue("opt-imposters"), 10),
    rounds: parseInt($("opt-rounds").value, 10),
    clueSeconds: parseInt($("opt-clue").value, 10),
    voteSeconds: parseInt($("opt-vote").value, 10),
    imposterHint: $("opt-hint").checked,
    anonymousImposters: $("opt-anon").checked,
    randomOnTie: $("opt-randomtie").checked,
    caughtImposterGuess: $("opt-caughtguess").checked,
    caughtGuessSeconds: parseInt($("opt-caughtsecs").value, 10),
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
    li.innerHTML = `<span class="who">
        <span class="dot ${p.connected ? "" : "off"}"></span>
        <span>${escapeHtml(p.name)}</span>
        ${p.isHost ? '<span class="badge">HOST</span>' : ""}
        ${p.isBot ? '<span class="badge" style="background:var(--warn);color:#2a1c00">BOT</span>' : ""}
        ${p.id === playerId ? '<span class="badge" style="background:var(--card2)">YOU</span>' : ""}
      </span>
      <span class="score-pill">${p.score} pts</span>`;
    list.appendChild(li);
  });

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
    $("opt-rounds").value = o.rounds; $("opt-rounds-val").textContent = o.rounds;
    $("opt-clue").value = o.clueSeconds; $("opt-clue-val").textContent = o.clueSeconds;
    $("opt-vote").value = o.voteSeconds; $("opt-vote-val").textContent = o.voteSeconds;
    $("opt-hint").checked = !!o.imposterHint;
    $("opt-anon").checked = !!o.anonymousImposters;
    $("opt-randomtie").checked = !!o.randomOnTie;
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
        <span>Imposter hint</span><b>${o.imposterHint ? "On" : "Off"}</b>
        <span>Anonymous imposters</span><b>${o.anonymousImposters ? "On" : "Off"}</b>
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

// ── Socket events ──────────────────────────────────────────
socket.on("room", (data) => {
  state.code = data.code;
  state.hostId = data.hostId;
  state.players = data.players;
  state.options = data.options;
  state.minPlayers = data.minPlayers;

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
function updateGuessFab() {
  const show = (state.phase === "clue" || state.phase === "vote") && amImposter() && !amEliminated();
  $("guess-fab").classList.toggle("hidden", !show);
}

socket.on("role", (role) => {
  state.myRole = role;
  state.awaitingRole = true; // hold on the role card until the player taps "Got it"
  renderRole();
  show("role");
});

socket.on("turn", (data) => {
  state.currentTurnId = data.currentId;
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
});

socket.on("results", (data) => {
  state.awaitingRole = false;
  stopTimer();
  renderResults(data);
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
    $("role-sub").innerHTML = `<span class="small">Category: ${escapeHtml(r.category)} · ${imps} imposter${imps > 1 ? "s" : ""} among you</span>`;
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
  if (mine) {
    status.innerHTML = `<span class="me">Your turn — give a clue!</span>`;
    $("clue-input-wrap").classList.remove("hidden");
    $("clue-input").value = "";
    setTimeout(() => $("clue-input").focus(), 50);
  } else {
    status.innerHTML = elim ? "" : `Waiting on <b>${escapeHtml(nameOf(data.currentId))}</b>…`;
    $("clue-input-wrap").classList.add("hidden");
  }
  renderClueList(data.clues);
  renderRoleReminder();
  updateGuessFab();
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
  // Only players still alive give clues this round.
  state.players
    .filter((p) => p.connected && !p.eliminated)
    .forEach((p) => {
      const given = clues[p.id];
      const li = document.createElement("li");
      li.innerHTML = `<span>${escapeHtml(p.name)}${p.id === playerId ? " (you)" : ""}</span>
        <span class="${given !== undefined ? "clue-word" : "pending"}">${
          given !== undefined ? escapeHtml(given) : "thinking…"
        }</span>`;
      list.appendChild(li);
    });
}

$("btn-clue").onclick = submitClue;
$("clue-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitClue(); });
function submitClue() {
  const clue = $("clue-input").value.trim();
  if (!clue) return;
  socket.emit("clue", { clue });
  $("clue-input-wrap").classList.add("hidden");
}

// Countdown driven by a single CSS transition (no JS interval) so the page can
// settle — smoother, lighter on CPU, and doesn't block screenshots.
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
}

// Freeze the countdown(s) when a phase ends so no animation lingers.
function stopTimer(fillId) {
  const ids = fillId ? [fillId] : ["timer-fill", "vote-timer-fill"];
  ids.forEach((id) => {
    const fill = $(id);
    if (!fill) return;
    const w = getComputedStyle(fill).width;
    fill.style.transition = "none";
    fill.style.width = w;
  });
}

// ── Vote phase ─────────────────────────────────────────────
let myVote = null;
function renderVote(data) {
  myVote = null;
  renderRoleReminder();
  const elim = amEliminated();
  $("spectate-vote").classList.toggle("hidden", !elim);
  $("vote-done").classList.add("hidden");
  $("vote-progress").textContent = "";
  updateGuessFab();
  startTimer(data.deadlineTs, data.voteSeconds, "vote-timer-fill");

  // One clickable list of living players + their clue. Tap one to vote them out.
  const list = $("vote-clues");
  list.innerHTML = "";
  data.players.forEach((p) => {
    const isMe = p.id === playerId;
    const clue = data.clues[p.id] !== undefined ? data.clues[p.id] : "—";
    const li = document.createElement("li");
    li.className = "vote-row" + (isMe ? " self" : "");
    li.innerHTML = `<span>${escapeHtml(p.name)}${isMe ? " (you)" : ""}</span>
      <span class="clue-word">${escapeHtml(clue)}</span>`;
    if (!isMe && !elim) {
      li.onclick = () => {
        myVote = p.id;
        socket.emit("vote", { targetId: p.id });
        [...list.children].forEach((c) => c.classList.remove("selected"));
        li.classList.add("selected");
        $("vote-done").classList.remove("hidden");
      };
    }
    list.appendChild(li);
  });
}

// ── Results ────────────────────────────────────────────────
function renderResults(data) {
  $("guess-modal").classList.add("hidden");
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
  const votes = data.votes || {};
  const clues = data.clues || {};
  data.players.forEach((p) => {
    const votesGot = Object.values(votes).filter((v) => v === p.id).length;
    const isImp = impIds.includes(p.id);
    const li = document.createElement("li");
    if (p.eliminated) li.classList.add("eliminated");
    const clue = clues[p.id] !== undefined ? clues[p.id] : "—";
    li.innerHTML = `<span class="${isImp ? "result-list-imp" : ""}">${escapeHtml(p.name)}${
      isImp ? " 🎭" : ""
    } <span class="muted small">“${escapeHtml(clue)}”</span></span>
      <span class="muted small">${votesGot} vote${votesGot === 1 ? "" : "s"}</span>`;
    list.appendChild(li);
  });
}

function renderScores(players) {
  const list = $("score-list");
  if (!list) return;
  list.innerHTML = "";
  [...players]
    .sort((a, b) => b.score - a.score)
    .forEach((p) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="who"><span>${escapeHtml(p.name)}</span>${
        p.id === playerId ? '<span class="badge" style="background:var(--card2)">YOU</span>' : ""
      }</span><span class="score-pill">${p.score} pts</span>`;
      list.appendChild(li);
    });
}

$("btn-next").onclick = () => socket.emit("next");
$("btn-restart").onclick = () => socket.emit("restart");

// ── Imposter "guess the word" ──────────────────────────────
$("guess-fab").onclick = () => {
  $("guess-input").value = "";
  $("guess-feedback").textContent = "";
  $("guess-modal").classList.remove("hidden");
  setTimeout(() => $("guess-input").focus(), 50);
};
$("guess-cancel").onclick = () => $("guess-modal").classList.add("hidden");
$("guess-submit").onclick = submitGuess;
$("guess-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitGuess(); });
function submitGuess() {
  const w = $("guess-input").value.trim();
  if (!w) return;
  $("guess-feedback").textContent = "Checking…";
  socket.emit("guess", { word: w });
}
socket.on("guess-result", (d) => {
  // Correct guesses end the game (a gameover "results" event arrives instead).
  if (d && !d.correct) $("guess-feedback").textContent = "Nope — that's not the word. Try again later.";
});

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
  $("guess-modal").classList.add("hidden"); // close the regular guess modal if open
  startLastGuessBar("lastguess-fill", d.deadlineTs, d.seconds);
  setTimeout(() => $("lastguess-input").focus(), 50);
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

// Reconnect: if we have a stored room in the URL and an id, the server
// will place us back via the normal join flow when the user re-enters.
socket.on("connect", () => {
  // Nothing automatic here; identity is sent on create/join calls.
});
