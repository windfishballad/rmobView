"use strict";
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// ---- Chess: only what is needed to count the legal moves ----
function parseFen(fen) {
  const [rows, side, castling, ep, clock] = fen.split(" ");
  const board = [];                          // a8 = 0, h1 = 63
  for (const c of rows.replace(/\//g, ""))
    if (c >= "1" && c <= "8") for (let i = 0; i < +c; i++) board.push("");
    else board.push(c);
  return { board, white: side !== "b", castling: castling || "-", ep: ep || "-", clock: +clock || 0 };
}
const isWhite = p => p !== "" && p < "a";
const own = (p, white) => p !== "" && isWhite(p) === white;
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KING = ROOK.concat(BISHOP);
function at(sq, dx, dy) {
  const x = (sq & 7) + dx, y = (sq >> 3) + dy;
  return x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;
}
function attacked(b, sq, byWhite) {
  const is = (s, t) => s >= 0 && own(b[s], byWhite) && t.includes(b[s].toUpperCase());
  for (const [x, y] of KNIGHT) if (is(at(sq, x, y), "N")) return true;
  for (const [x, y] of KING) if (is(at(sq, x, y), "K")) return true;
  for (const x of [-1, 1]) if (is(at(sq, x, byWhite ? 1 : -1), "P")) return true;
  for (const [dirs, types] of [[ROOK, "RQ"], [BISHOP, "BQ"]])
    for (const [x, y] of dirs)
      for (let s = at(sq, x, y); s >= 0; s = at(s, x, y))
        if (b[s] !== "") { if (is(s, types)) return true; break; }
  return false;
}
// Legal moves without the en passant captures, as in the tablebases
function mobility(pos) {
  const { board: b, white } = pos;
  const king = b.indexOf(white ? "K" : "k");
  const check = attacked(b, king, !white);
  let count = 0;
  const test = (from, to, n = 1) => {
    const c = b.slice(); c[to] = c[from]; c[from] = "";
    if (!attacked(c, from === king ? to : king, !white)) count += n;
  };
  for (let s = 0; s < 64; s++) {
    if (!own(b[s], white)) continue;
    const type = b[s].toUpperCase();
    if (type === "P") {
      const up = white ? -1 : 1, one = at(s, 0, up);
      const n = one >= 0 && (one < 8 || one >= 56) ? 4 : 1;
      if (one >= 0 && b[one] === "") {
        test(s, one, n);
        const two = at(s, 0, 2 * up);
        if ((s >> 3) === (white ? 6 : 1) && b[two] === "") test(s, two);
      }
      for (const x of [-1, 1]) {
        const t = at(s, x, up);
        if (t >= 0 && own(b[t], !white)) test(s, t, n);
      }
      continue;
    }
    const slide = type === "Q" || type === "R" || type === "B";
    const dirs = type === "N" ? KNIGHT : type === "R" ? ROOK : type === "B" ? BISHOP : KING;
    for (const [x, y] of dirs)
      for (let t = at(s, x, y); t >= 0; t = slide ? at(t, x, y) : -1) {
        if (own(b[t], white)) break;
        test(s, t);
        if (b[t] !== "") break;
      }
  }
  if (!check) {
    const row = white ? 56 : 0, free = l => l.every(x => b[row + x] === "");
    const safe = l => l.every(x => !attacked(b, row + x, !white));
    if (pos.castling.includes(white ? "K" : "k") && free([5, 6]) && safe([5, 6])) count++;
    if (pos.castling.includes(white ? "Q" : "q") && free([1, 2, 3]) && safe([2, 3])) count++;
  }
  return { count, check };
}
// Best mobility since the last capture or pawn move, from White's side
function accruals(fens) {
  let best = 0;
  return fens.map(fen => {
    const pos = parseFen(fen), { count, check } = mobility(pos);
    if (pos.clock === 0) best = 0;
    const score = count > 0 && count < 64 ? 127 - 2 * count - (check ? 0 : 1) : 0;
    if (score > Math.abs(best)) best = pos.white ? -score : score;
    return { score: best, count, check };
  });
}
const gString = s => s === 0 ? "–" : (s < 0 ? "-" : "") + "g" + ((127 - Math.abs(s)) / 2).toFixed(1);
if (typeof module !== "undefined") module.exports = { accruals, mobility, parseFen, gString };

// ---- Page ----
if (typeof document !== "undefined") (async () => {
  const $ = id => document.getElementById(id);
  const SVG = "http://www.w3.org/2000/svg";
  const svg = (name, attrs, parent) => {
    const e = document.createElementNS(SVG, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  let game = null, have = "", fens = [], accrual = [], at_ = 0, follow = true, flip = false;
  let chosen = "", base = 0, received = 0, failed = 0;

  $("pieces").innerHTML = await (await fetch("pieces.svg")).text();

  const square = name => (8 - +name[1]) * 8 + name.charCodeAt(0) - 97;
  const number = n => {
    n = +n || 0;
    for (const [d, u] of [[1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"]])
      if (n >= d) return (n / d).toFixed(n >= 100 * d ? 0 : 1) + u;
    return String(n);
  };
  const clock = ms => {
    if (ms == null || isNaN(ms)) return "–:––";
    const s = Math.max(0, ms) / 1000, h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    const sec = s < 20 ? (s % 60).toFixed(1).padStart(4, "0") : String(Math.floor(s % 60)).padStart(2, "0");
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + sec;
  };
  const running = () => game && (game.headers.Result || "*") === "*";
  // Moves are by White or Black depending on who is to play afterwards
  const byWhite = i => fens[i + 1].split(" ")[1] === "b";

  function drawBoard() {
    const board = $("board"), { board: b, white } = parseFen(fens[at_]);
    board.replaceChildren();
    const place = s => flip ? [7 - (s & 7), 7 - (s >> 3)] : [s & 7, s >> 3];
    const marks = [], move = at_ > 0 ? game.moves[at_ - 1] : null;
    if (move && move.from && move.to) {
      let to = square(move.to);
      // For castling cutechess gives the square of the rook
      if (/^O-O-O/.test(move.m)) to = (to & 56) + 2; else if (/^O-O/.test(move.m)) to = (to & 56) + 6;
      marks.push(square(move.from), to);
    }
    const king = accrual[at_].check ? b.indexOf(white ? "K" : "k") : -1;
    for (let s = 0; s < 64; s++) {
      const [x, y] = place(s), dark = ((s >> 3) + s) & 1;
      svg("rect", { x, y, width: 1, height: 1, class: dark ? "dark" : "light" }, board);
      if (marks.includes(s)) svg("rect", { x, y, width: 1, height: 1, class: "mark" }, board);
      if (s === king) svg("rect", { x, y, width: 1, height: 1, class: "check" }, board);
      const text = dark ? "onDark" : "onLight";
      if (y === 7) svg("text", { x: x + 0.95, y: 7.95, class: text, "text-anchor": "end" }, board).textContent = "abcdefgh"[s & 7];
      if (x === 0) svg("text", { x: 0.05, y: y + 0.21, class: text }, board).textContent = 8 - (s >> 3);
      if (b[s]) svg("use", { href: "#" + (isWhite(b[s]) ? "w" : "b") + b[s].toUpperCase(), x, y, width: 1, height: 1 }, board);
    }
  }
  function lastOf(white) {                   // last move of this side up to the position shown
    for (let i = at_ - 1; i >= 0; i--) if (byWhite(i) === white) return game.moves[i];
    return null;
  }
  function drawPlayers() {
    const white = parseFen(fens[at_]).white;
    for (const [id, w] of [["top", flip], ["bottom", !flip]]) {
      const m = lastOf(w), e = $(id), live = follow && running() && w === white;
      let left = m ? +m.tl : base;
      if (live) left -= game.age * 1000 + performance.now() - received;
      e.classList.toggle("turn", w === white && running());
      e.querySelector(".dot").className = "dot " + (w ? "w" : "b");
      e.querySelector(".name").textContent = (w ? game.headers.White : game.headers.Black) || "?";
      e.querySelector(".clock").textContent = clock(left);
    }
  }
  function drawEngines() {
    for (const [id, w] of [["engineW", true], ["engineB", false]]) {
      const m = lastOf(w) || {}, e = $(id);
      e.querySelector(".who").textContent = (w ? game.headers.White : game.headers.Black) || "?";
      e.querySelector(".eval").textContent = m.book ? "book" : m.wv || "–";
      const v = { depth: m.d ? m.d + "/" + (m.sd || m.d) : "–", nodes: number(m.n), speed: number(m.s) + "/s",
        time: m.mt ? (m.mt / 1000).toFixed(1) + " s" : "–", syzygy: number(m.tb), rmob: m.rtb == null || m.rtb === "null" ? "–" : number(m.rtb) };
      for (const k in v) e.querySelector("." + k).textContent = v[k];
      e.querySelector(".pv").textContent = m.pv || "";
    }
  }
  function drawState() {
    const a = accrual[at_], h = game.headers, pos = parseFen(fens[at_]);
    const last = at_ === game.moves.length;
    const over = last && !running();
    $("accrual").textContent = over && h.RmobScore ? h.RmobScore : gString(a.score);
    $("accrualLabel").textContent = over && h.RmobScore ? "RmobScore" : "Accrual";
    $("accrualNote").textContent = a.score === 0 ? "" : (a.score > 0 ? "White" : "Black") + " is ahead";
    if (over && h.RmobScore) $("accrualNote").textContent = h.RmobScore[0] === "-" ? "for Black" : "for White";
    $("mobility").textContent = a.count + (a.check ? " (check)" : "");
    $("men").textContent = pos.board.filter(p => p).length;
    $("fifty").textContent = pos.clock;
    $("komiBox").hidden = !h.Komi;
    $("komi").textContent = (h.Komi || "") + (over && h.KomiResult
      ? { "1-0": " · White wins", "0-1": " · Black wins", "1/2-1/2": " · draw" }[h.KomiResult] || "" : "");
    $("result").textContent = running() ? "" : h.Result + (h.TerminationDetails ? " · " + h.TerminationDetails : "");
  }
  function drawMoves() {
    const list = $("moves");
    list.replaceChildren();
    const booked = game.moves.findLastIndex(m => m.book) + 1;   // number of plies from the book
    game.moves.forEach((m, i) => {
      const w = byWhite(i), full = +fens[i].split(" ")[5] || Math.floor(i / 2) + 1;
      if (w || i === 0 || i === booked) {
        const n = document.createElement("span");
        n.className = "no"; n.textContent = full + ".";
        list.appendChild(n);
        if (!w) list.appendChild(document.createElement("span")).textContent = "…";
      }
      const b = document.createElement("button");
      b.textContent = m.m; b.onclick = () => go(i + 1);
      if (i < booked) b.className = "book";
      if (i + 1 === at_) { b.classList.add("now"); b.setAttribute("aria-current", "true"); }
      list.appendChild(b);
      if (i + 1 === booked) {
        const end = document.createElement("div");
        end.className = "bookEnd"; end.textContent = "End of book";
        list.appendChild(end);
      }
    });
    const now = list.querySelector(".now");
    if (now) list.scrollTop += now.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
    else list.scrollTop = 0;
  }
  const evalOf = m => {                      // in pawns, or null
    if (!m.wv || m.book) return null;
    if (/M/.test(m.wv)) return m.wv.trim()[0] === "-" ? -99 : 99;
    const v = parseFloat(m.wv);
    return isNaN(v) ? null : v;
  };
  function drawGraph() {
    const g = $("graph"), n = Math.max(game.moves.length, 1), W = 400, H = 90;
    g.replaceChildren();
    const x = i => 4 + (W - 8) * i / n, y = v => H / 2 - (H / 2 - 4) * Math.tanh(v / 3);
    svg("line", { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: "zero" }, g);
    for (const w of [true, false]) {
      const p = [];
      game.moves.forEach((m, i) => { const v = evalOf(m); if (byWhite(i) === w && v !== null) p.push(x(i + 1) + "," + y(v)); });
      svg("polyline", { points: p.join(" "), class: w ? "lineW" : "lineB" }, g);
    }
    svg("line", { x1: x(at_), x2: x(at_), y1: 0, y2: H, class: "cursor" }, g);
  }
  function draw() {
    if (!game) return;
    drawBoard(); drawPlayers(); drawEngines(); drawState(); drawMoves(); drawGraph();
    $("live").classList.toggle("on", follow);
    $("live").textContent = running() ? "Live" : "Last move";
  }
  function go(i) {
    if (!game) return;
    at_ = Math.min(Math.max(i, 0), game.moves.length);
    follow = at_ === game.moves.length;
    draw();
  }
  function setGame(g) {
    const fresh = !game || g.name !== game.name || g.headers.GameStartTime !== game.headers.GameStartTime;
    game = g;
    const first = g.headers.FEN || START;
    fens = [first, ...g.moves.map(m => m.fen)];
    accrual = accruals(fens);
    const tc = /^(?:\d+\/)?(\d+(?:\.\d+)?)/.exec(g.headers.TimeControl || "");
    base = tc ? tc[1] * 1000 : NaN;
    if (fresh) follow = true;
    if (follow || at_ > g.moves.length) at_ = g.moves.length;
    const h = g.headers;
    $("title").textContent = h.Event || "Game";
    $("info").textContent = [h.Round && "Round " + h.Round, h.TimeControl, h.Opening && h.Opening + (h.Variation ? ", " + h.Variation : "")].filter(Boolean).join(" · ");
    document.title = (h.White || "?") + " – " + (h.Black || "?");
  }
  async function poll() {
    try {
      const asked = chosen;
      const r = await fetch("game?name=" + encodeURIComponent(asked) + "&have=" + encodeURIComponent(have));
      const a = await r.json();
      if (asked !== chosen) return;
      if (r.ok) {
        failed = 0;
        const box = $("files"), names = ["", ...a.names];
        if (names.join("|") !== [...box.options].map(o => o.value).join("|")) {
          box.replaceChildren(...names.map(n => new Option(n || "Newest game", n)));
          box.value = chosen;
        }
        if (a.game) { have = a.have; setGame(a.game); }
        if (game && a.name) { game.age = a.age; received = performance.now(); }
        if (a.game) draw();
        $("status").textContent = !a.name ? "No live game file found"
          : running() && a.age > 600 ? "No new move for " + Math.round(a.age / 60) + " min: the match may have been stopped" : "";
      }
    } catch (e) {
      if (++failed > 2) $("status").textContent = "Connection to the server lost, trying again…";
    }
  }

  $("files").onchange = e => { chosen = e.target.value; have = ""; follow = true; poll(); };
  $("first").onclick = () => go(0);
  $("prev").onclick = () => go(at_ - 1);
  $("next").onclick = () => go(at_ + 1);
  $("live").onclick = () => go(Infinity);
  $("flip").onclick = () => { flip = !flip; draw(); };
  $("graph").onclick = e => {
    const r = $("graph").getBoundingClientRect();
    go(Math.round((e.clientX - r.left) / r.width * game.moves.length));
  };
  document.addEventListener("keydown", e => {
    if (e.target.tagName === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const f = { ArrowLeft: () => go(at_ - 1), ArrowRight: () => go(at_ + 1), Home: () => go(0),
      End: () => go(Infinity), f: () => $("flip").click() }[e.key];
    if (f) { e.preventDefault(); f(); }
  });
  const loop = async () => { await poll(); setTimeout(loop, 1000); };
  loop();
  setInterval(() => { if (running()) drawPlayers(); }, 100);
})();
