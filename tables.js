"use strict";
(async () => {
  const $ = id => document.getElementById(id);
  const SVG = "http://www.w3.org/2000/svg";
  const START = "8/8/3k4/8/5q2/P7/6Q1/7K w - - 0 1";    // the longest line with 5 men
  const el = (name, text, parent, cls) => {
    const e = document.createElement(name);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  };
  const svg = (name, attrs, parent) => {
    const e = document.createElementNS(SVG, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  $("pieces").innerHTML = await (await fetch("pieces.svg")).text();

  // line[i] = { fen, accrual, san, from, to }: positions, with the move leading to each of them.
  // Accruals and scores are from the point of view of the side to play, as in rmobprobe.h
  let line = [], at = 0, answer = null, flip = false, editing = false, tool = null, picked = -1, drag = null, asked = 0, tables = null;

  const readBoard = fen => {                 // a1 = 0
    const b = Array(64).fill("");
    fen.split(" ")[0].split("/").forEach((row, y) => {
      let x = 0;
      for (const c of row) if (c >= "1" && c <= "8") x += +c; else b[(7 - y) * 8 + x++] = c;
    });
    return b;
  };
  const writeFen = (b, side) => {
    const rows = [];
    for (let y = 7; y >= 0; y--) rows.push(b.slice(8 * y, 8 * y + 8).map(p => p || "1").join("").replace(/1+/g, m => m.length));
    return rows.join("/") + " " + side + " - - 0 1";
  };
  const isWhiteTurn = fen => fen.split(" ")[1] !== "b";
  const nameOf = s => "abcdefgh"[s & 7] + ((s >> 3) + 1);
  const squareOf = n => n.charCodeAt(0) - 97 + 8 * (+n[1] - 1);
  const letter = p => (p < "a" ? "w" : "b") + p.toUpperCase();
  const gText = s => "G" + ((127 - Math.abs(s)) / 2).toFixed(1);
  const goal = s => Math.abs(s) === 127 ? "mate" : Math.abs(s) === 126 ? "stalemate" : gText(s);
  const dot = (white, parent) => el("span", null, parent, "dot " + (white ? "w" : "b"));
  const moveCount = n => n + (n === 1 ? " move" : " moves");
  const accrualText = (accrual, white) => accrual ? ((accrual > 0) === white ? "" : "-") + gText(accrual) : "";
  const say = text => { $("notice").textContent = text || ""; };

  // ---- Board ----
  const place = s => flip ? [7 - (s & 7), s >> 3] : [s & 7, 7 - (s >> 3)];
  function drawBoard() {
    const board = $("board"), pos = line[at], b = readBoard(pos.fen);
    board.replaceChildren();
    const marks = !editing && pos.from ? [squareOf(pos.from), squareOf(pos.to)] : [];
    const targets = !editing && picked >= 0 && answer ? answer.moves.filter(m => m.from === nameOf(picked)).map(m => squareOf(m.to)) : [];
    const king = answer && answer.check ? b.indexOf(isWhiteTurn(pos.fen) ? "K" : "k") : -1;
    for (let s = 0; s < 64; s++) {
      const [x, y] = place(s), dark = !(((s >> 3) + s) & 1), box = { x, y, width: 1, height: 1 };
      svg("rect", { ...box, class: dark ? "dark" : "light" }, board);
      if (marks.includes(s) || s === picked) svg("rect", { ...box, class: "mark" }, board);
      if (s === king) svg("rect", { ...box, class: "check" }, board);
      const text = dark ? "onDark" : "onLight";
      if (y === 7) svg("text", { x: x + 0.95, y: 7.95, class: text, "text-anchor": "end" }, board).textContent = "abcdefgh"[s & 7];
      if (x === 0) svg("text", { x: 0.05, y: y + 0.21, class: text }, board).textContent = (s >> 3) + 1;
      if (b[s]) svg("use", { ...box, href: "#" + letter(b[s]), opacity: drag && drag.moved && drag.from === s ? 0.3 : 1 }, board);
      if (targets.includes(s)) svg("circle", { cx: x + 0.5, cy: y + 0.5, r: 0.14, class: "dotTo" }, board);
    }
    if (drag && drag.moved) svg("use", { href: "#" + letter(drag.piece), x: drag.x - 0.5, y: drag.y - 0.5, width: 1, height: 1 }, board);
  }
  function pointer(e) {
    const r = $("board").getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 8, y = (e.clientY - r.top) / r.height * 8;
    const inside = x >= 0 && x < 8 && y >= 0 && y < 8, cx = Math.floor(x), cy = Math.floor(y);
    return { x, y, square: inside ? (flip ? cy * 8 + 7 - cx : (7 - cy) * 8 + cx) : -1 };
  }
  function setBoard(change) {                // for the edition: the line starts again
    const b = readBoard(line[at].fen);
    change(b);
    start(writeFen(b, line[at].fen.split(" ")[1]), 0);
  }
  function tryMove(from, to) {
    const found = answer ? answer.moves.filter(m => m.from === nameOf(from) && m.to === nameOf(to)) : [];
    const box = $("promote");
    box.hidden = found.length < 2;
    if (found.length === 1) return play(found[0]);
    if (!found.length) return false;
    box.replaceChildren(el("span", "Promote to"));
    for (const m of found) el("button", { Q: "Queen", R: "Rook", B: "Bishop", N: "Knight" }[m.promotion], box).onclick = () => play(m);
    return true;
  }
  $("board").addEventListener("pointerdown", e => {
    const { square, x, y } = pointer(e);
    if (e.button || square < 0) return;
    const piece = readBoard(line[at].fen)[square];
    if (editing && tool !== null) return setBoard(b => { b[square] = b[square] === tool ? "" : tool; });
    if (picked >= 0 && picked !== square) {
      const from = picked;
      if (editing) { picked = -1; return setBoard(b => { b[square] = b[from]; b[from] = ""; }); }
      picked = -1;
      if (tryMove(from, square)) { drawBoard(); return; }
    }
    if (!piece || (!editing && (piece < "a") !== isWhiteTurn(line[at].fen))) { picked = -1; drawBoard(); return; }
    drag = { from: square, piece, x, y, moved: false, again: picked === square, x0: e.clientX, y0: e.clientY };
    picked = square;
    $("board").setPointerCapture(e.pointerId);
    drawBoard();
  });
  $("board").addEventListener("pointermove", e => {
    if (!drag) return;
    Object.assign(drag, pointer(e));
    drag.moved = drag.moved || Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6;
    if (drag.moved) drawBoard();
  });
  $("board").addEventListener("pointerup", e => {
    if (!drag) return;
    const d = drag, { square } = pointer(e);
    drag = null;
    if (d.moved && square !== d.from) {
      picked = -1;
      if (editing) return setBoard(b => { b[d.from] = ""; if (square >= 0) b[square] = d.piece; });
      if (square >= 0) tryMove(d.from, square);
    } else if (d.again) picked = -1;
    drawBoard();
  });
  $("board").addEventListener("pointercancel", () => { drag = null; drawBoard(); });

  // ---- Result and moves ----
  function outcome(score, dto, white, held) { // for the side to play
    const winner = (score > 0) === white ? "White" : "Black", loser = winner === "White" ? "Black" : "White";
    const when = dto ? " in " + moveCount(dto) : "";
    if (Math.abs(score) === 127) return dto ? `${winner} mates${when}` : `${loser} is checkmated`;
    if (Math.abs(score) === 126) return dto ? `${winner} stalemates ${loser}${when}` : `${loser} is stalemated`;
    return dto ? `${winner} gets ${gText(score)}${when}` : `${winner} has ${gText(score)}, and it stands`;
  }
  function drawAnswer() {
    const a = answer, white = isWhiteTurn(line[at].fen);
    $("result").classList.toggle("error", !a || !!a.error);
    $("side").textContent = white ? "White to play" : "Black to play";
    $("best").disabled = !a || !a.covered || a.over;
    const list = $("moves");
    list.replaceChildren();
    if (!a) return;
    $("verdict").textContent = a.error || (a.score ? outcome(a.score, a.dto, white) : "Draw");
    const notes = [];
    if (a.mobility != null && !a.over) {
      notes.push(`${white ? "White" : "Black"} has ${a.mobility} legal move${a.mobility === 1 ? "" : "s"}${a.check ? ", in check" : ""}`);
      if (a.now && a.now !== a.accrual) notes.push(`which gives ${(a.now > 0) === white ? "White" : "Black"} an accrual of ${gText(a.now)}`);
    }
    $("detail").textContent = notes.length ? notes.join(", ") + "." : "";
    let group = null;
    for (const m of a.moves) {
      const good = m.score > 0, title = m.score == null ? "Not in the tables" : `Outcome for ${good === white ? "White" : "Black"}`;
      if (title !== group) el("h3", group = title, list);
      const b = el("button", null, list);
      el("b", m.san, b);
      const what = el("span", null, b);
      if (m.score != null) { dot(good === white, what); what.append(goal(m.score)); }
      el("span", m.score == null ? "" : m.dto ? "in " + moveCount(m.dto) : m.held ? "accrual kept" : "now", b, "num");
      el("span", m.reset ? "reset" : "", b, "soft");
      b.onclick = () => play(m);
    }
  }
  function drawLine() {
    const box = $("history");
    box.replaceChildren();
    const first = isWhiteTurn(line[0].fen) ? 0 : 1;
    for (let i = 1; i < line.length; i++) {
      const ply = i - 1 + first;
      if (ply % 2 === 0 || i === 1) el("span", (ply >> 1) + 1 + (ply % 2 ? "…" : "."), box);
      const b = el("button", line[i].san, box, i === at ? "now" : "");
      b.onclick = () => go(i);
    }
    if (line.length === 1) el("span", "Play moves on the board or from the list.", box);
    const now = box.querySelector(".now");
    box.scrollTop = now ? now.offsetTop - box.offsetTop - box.clientHeight / 2 : 0;
    $("first").disabled = $("prev").disabled = at === 0;
    $("next").disabled = at === line.length - 1;
    $("pgn").disabled = line.length === 1;
  }
  async function show() {
    const pos = line[at], white = isWhiteTurn(pos.fen), number = ++asked;
    picked = -1; $("promote").hidden = true; say("");
    if (document.activeElement !== $("fen")) $("fen").value = pos.fen;
    $("accrualSide").value = !pos.accrual ? "" : (pos.accrual > 0) === white ? "w" : "b";
    $("accrualG").value = pos.accrual ? (127 - Math.abs(pos.accrual)) / 2 : "";
    $("accrualG").disabled = !pos.accrual;
    answer = null;
    drawBoard(); drawLine();
    const query = new URLSearchParams({ fen: pos.fen });
    if (pos.accrual) query.set("accrual", accrualText(pos.accrual, white));
    history.replaceState(null, "", "?" + query);
    let a;
    try {
      a = await (await fetch("probe?" + new URLSearchParams({ fen: pos.fen, accrual: pos.accrual }))).json();
    } catch (e) {
      a = { error: "No answer from the server", moves: [] };
    }
    if (number !== asked) return;
    answer = { moves: [], ...a };
    drawBoard(); drawAnswer();
    if (a.table && tables && tables.includes(a.table)) showTable(a.table, whiteStronger(pos.fen) === white ? "white" : "black");
  }
  // Statistics have the stronger side as White
  function whiteStronger(fen) {
    const b = readBoard(fen), side = white => "KQRBNP".split("").flatMap(k => b.filter(p => p === (white ? k : k.toLowerCase())).map(() => "KQRBNP".indexOf(k)));
    const w = side(true), k = side(false);
    if (w.length !== k.length) return w.length > k.length;
    for (let i = 0; i < w.length; i++) if (w[i] !== k[i]) return w[i] < k[i];
    return true;
  }
  function start(fen, accrual) { line = [{ fen, accrual }]; at = 0; show(); }
  function go(i) {
    i = Math.min(Math.max(i, 0), line.length - 1);
    if (i !== at) { at = i; show(); }
  }
  function play(m) {
    const next = line[at + 1];
    if (!next || next.fen !== m.fen) line = line.slice(0, at + 1).concat({ fen: m.fen, accrual: m.accrual, san: m.san, from: m.from, to: m.to });
    at++;
    if (editing) setEditing(false);
    show();
    return true;
  }
  $("best").onclick = async () => {
    const pos = line[at];
    $("best").disabled = true; say("Looking for the best line…");
    try {
      const a = await (await fetch("line?" + new URLSearchParams({ fen: pos.fen, accrual: pos.accrual }))).json();
      if (line[at] !== pos) return;
      if (a.error) return say(a.error);
      line = line.slice(0, at + 1).concat(a.moves);
      drawLine();
      say(a.moves.length ? `${a.moves.length} half-moves added: use → to follow them` : "The outcome is already there: nothing more to play for");
    } catch (e) { say("No answer from the server"); }
    finally { $("best").disabled = !answer || !answer.covered || answer.over; }
  };

  // ---- Statistics ----
  async function showTable(name, side) {
    const t = await (await fetch("stats?table=" + name)).json();
    $("tableName").value = name;
    const only = !t.black;
    $("tableSide").disabled = only;
    $("tableSide").value = only ? "white" : side;
    const data = t[$("tableSide").value], box = $("stats");
    box.replaceChildren();
    const table = el("table", null, box), head = el("tr", null, el("thead", null, table)), body = el("tbody", null, table);
    for (const [text, num] of [["Outcome"], ["Positions", 1], ["Share", 1], ["Longest", 1], [""]]) el("th", text, head, num ? "num" : "");
    for (const r of data.results) {
      const row = el("tr", null, body), what = el("td", null, row), share = 100 * r.count / data.positions;
      dot(r.score > 0, what); what.append(goal(r.score));
      el("td", r.count.toLocaleString("en"), row, "num");
      el("td", share >= 0.01 ? share.toFixed(2) + "%" : "<0.01%", row, "num");
      el("td", r.fen ? moveCount(r.longest) : "now", row, "num");
      const last = el("td", null, row);
      if (r.fen) el("button", "Show", last).onclick = () => { start(r.fen + " 0 1", 0); scrollTo({ top: 0, behavior: "smooth" }); };
    }
  }

  // ---- Controls ----
  function setEditing(on) {
    editing = on; tool = null; picked = -1;
    $("edit").textContent = on ? "Done" : "Edit board";
    $("edit").classList.toggle("on", on);
    $("palette").hidden = $("editTools").hidden = !on;
    for (const b of $("palette").children) b.classList.remove("on");
    drawBoard();
    say(on ? "Drag the pieces, or pick one below and click the squares. Drop a piece outside to remove it." : "");
  }
  const PIECES = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
  for (const p of ["K", "Q", "R", "B", "N", "P", "k", "q", "r", "b", "n", "p", ""]) {
    const b = el("button", p ? null : "✕", $("palette"));
    b.setAttribute("aria-label", p ? (p < "a" ? "White " : "Black ") + PIECES[p.toUpperCase()] : "Remove pieces");
    if (p) svg("use", { href: "#" + letter(p), width: 45, height: 45 }, svg("svg", { viewBox: "0 0 45 45" }, b)); else b.id = "erase";
    b.onclick = () => {
      const same = tool === p;
      tool = same ? null : p; picked = -1;
      for (const o of $("palette").children) o.classList.toggle("on", o === b && !same);
      drawBoard();
    };
  }
  $("edit").onclick = () => setEditing(!editing);
  $("flip").onclick = () => { flip = !flip; drawBoard(); };
  $("first").onclick = () => go(0);
  $("prev").onclick = () => go(at - 1);
  $("next").onclick = () => go(at + 1);
  $("side").onclick = () => {
    const pos = line[at];
    start(writeFen(readBoard(pos.fen), isWhiteTurn(pos.fen) ? "b" : "w"), -pos.accrual || 0);
  };
  $("clear").onclick = () => setBoard(b => { b.fill(""); b[4] = "K"; b[60] = "k"; });
  $("mirror").onclick = () => setBoard(b => { const c = b.slice(); for (let s = 0; s < 64; s++) b[s] = c[s ^ 7]; });
  $("swap").onclick = () => {                // the same position seen from the other side
    const b = readBoard(line[at].fen), c = b.map((_, s) => { const p = b[s ^ 56]; return p < "a" ? p.toLowerCase() : p.toUpperCase(); });
    start(writeFen(c, isWhiteTurn(line[at].fen) ? "b" : "w"), line[at].accrual);
  };
  $("fenForm").onsubmit = e => {
    e.preventDefault();
    const f = $("fen").value.trim().split(/\s+/);
    if (!/^([1-8KQRBNPkqrbnp]+\/){7}[1-8KQRBNPkqrbnp]+$/.test(f[0]) || f[0].split("/").some(r => r.replace(/\d/g, d => "1".repeat(+d)).length !== 8))
      return say("This is not a valid FEN");
    $("fen").blur();
    start([f[0], f[1] === "b" ? "b" : "w", f[2] || "-", f[3] || "-", "0 1"].join(" "), 0);
  };
  function setAccrual() {
    const side = $("accrualSide").value, white = isWhiteTurn(line[at].fen);
    let g = +$("accrualG").value || 10;
    g = Math.min(Math.max(Math.round(2 * g) / 2, 1), 62.5);
    start(line[at].fen, side ? ((side === "w") === white ? 1 : -1) * (127 - 2 * g) : 0);
  }
  $("accrualSide").onchange = $("accrualG").onchange = setAccrual;
  $("tableName").onchange = () => showTable($("tableName").value, $("tableSide").value);
  $("tableSide").onchange = $("tableName").onchange;
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); say(what + " copied"); }
    catch (e) { say("The browser doesn't allow copying"); }
  }
  $("copyFen").onclick = () => copy(line[at].fen, "FEN");
  $("pgn").onclick = () => {
    const first = isWhiteTurn(line[0].fen) ? 0 : 1, last = line[line.length - 1];
    const result = /#$/.test(last.san) ? (isWhiteTurn(last.fen) ? "0-1" : "1-0") : "*";
    const text = line.slice(1).map((m, i) => ((i + first) % 2 === 0 ? (i + first) / 2 + 1 + ". " : i === 0 ? "1... " : "") + m.san).join(" ") + " " + result;
    copy(`[Event "Reset mobility tablebases"]\n[Result "${result}"]\n[SetUp "1"]\n[FEN "${line[0].fen}"]\n\n${text.replace(/(.{1,79})( |$)/g, "$1\n")}\n`, "PGN");
  };
  document.addEventListener("keydown", e => {
    if (/^(INPUT|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const f = { ArrowLeft: () => go(at - 1), ArrowRight: () => go(at + 1), Home: () => go(0), End: () => go(Infinity),
      f: () => $("flip").click(), Escape: () => { picked = -1; drawBoard(); } }[e.key];
    if (f) { e.preventDefault(); f(); }
  });

  try {
    tables = (await (await fetch("stats")).json()).tables || [];
    $("tableName").replaceChildren(...tables.map(n => new Option(n, n)));
  } catch (e) { tables = []; }
  const query = new URLSearchParams(location.search), fen = query.get("fen") || START;
  const g = /^(-?)G(\d+(?:\.[05])?)$/.exec(query.get("accrual") || "");
  start(fen, g ? (g[1] ? -1 : 1) * (isWhiteTurn(fen) ? 1 : -1) * (127 - 2 * g[2]) : 0);
})();
