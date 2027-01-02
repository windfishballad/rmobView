"use strict";
(async () => {
  const SVG = "http://www.w3.org/2000/svg";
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
  const squareOf = n => n.charCodeAt(0) - 97 + 8 * (+n[1] - 1);    // a1 = 0
  const plural = (n, what) => n + " " + what + (n === 1 ? "" : "s");
  const isWhite = fen => fen.split(" ")[1] === "w";
  const readBoard = fen => {
    const b = Array(64).fill("");
    fen.split(" ")[0].split("/").forEach((row, y) => {
      let x = 0;
      for (const c of row) if (c >= "1" && c <= "8") x += +c; else b[(7 - y) * 8 + x++] = c;
    });
    return b;
  };
  const gText = v => "G" + v[1].toFixed(1);
  const has = v => !v ? "nothing yet" : (v[0] > 0 ? "White" : "Black") + " has " + gText(v);

  let lines;
  try {
    const [pieces, data] = await Promise.all([fetch("pieces.svg"), document.querySelector(".demo") && fetch("learn.json")]);
    document.getElementById("pieces").innerHTML = await pieces.text();
    lines = data && await data.json();
  } catch (e) {
    for (const d of document.querySelectorAll(".demo")) d.textContent = "The board could not be loaded. Reload the page to try again.";
    return;
  }

  function drawBoard(board, ply, targets, drag) {                  // targets: only these dots, for the piece which is chosen; drag: it follows the pointer
    const b = readBoard(ply.fen), white = isWhite(ply.fen);
    const king = ply.check ? b.indexOf(white ? "K" : "k") : -1;
    const marks = ply.from ? [squareOf(ply.from), squareOf(ply.dest)] : [];
    const dots = targets ? targets.map(squareOf) : ply.n <= 8 ? ply.to.map(squareOf) : [];           // more would only hide the board
    board.replaceChildren();
    for (let s = 0; s < 64; s++) {
      const x = s & 7, y = 7 - (s >> 3), dark = !(((s >> 3) + s) & 1), box = { x, y, width: 1, height: 1 };
      svg("rect", { ...box, class: dark ? "dark" : "light" }, board);
      if (marks.includes(s)) svg("rect", { ...box, class: "mark" }, board);
      if (s === king) svg("rect", { ...box, class: "check" }, board);
      const text = dark ? "onDark" : "onLight";
      if (y === 7) svg("text", { x: x + 0.95, y: 7.95, class: text, "text-anchor": "end" }, board).textContent = "abcdefgh"[x];
      if (x === 0) svg("text", { x: 0.05, y: y + 0.21, class: text }, board).textContent = 8 - y;
      if (b[s]) svg("use", { ...box, href: "#" + (b[s] < "a" ? "w" : "b") + b[s].toUpperCase(), opacity: drag && drag.from === s ? 0.3 : 1 }, board);
      if (dots.includes(s)) svg("circle", { cx: x + 0.5, cy: y + 0.5, r: b[s] ? 0.44 : 0.15, class: b[s] ? "ringTo" : "dotTo" }, board);
    }
    if (drag) svg("use", { x: drag.x - 0.5, y: drag.y - 0.5, width: 1, height: 1, href: "#" + (b[drag.from] < "a" ? "w" : "b") + b[drag.from].toUpperCase() }, board);
    board.setAttribute("aria-label", "Chess board, " + (white ? "White" : "Black") + " to play: " + ply.fen.split(" ")[0]);
  }

  // Boards without moves: data-fen, and data-marks for the squares to show ("e*" is the whole file)
  document.querySelectorAll("svg.still").forEach(board => {
    const marks = (board.dataset.marks || "").split(" ").filter(Boolean).flatMap(m => m[1] === "*" ? [..."12345678"].map(r => m[0] + r) : [m]);
    drawBoard(board, { fen: board.dataset.fen, n: 99 });
    for (const m of marks) {
      const s = squareOf(m);
      const x = s & 7, y = 7 - (s >> 3);
      board.querySelector(`rect[x="${x}"][y="${y}"]`).after(svg("rect", { x, y, width: 1, height: 1, class: "mark" }));
    }
    board.setAttribute("aria-label", board.dataset.label);
  });

  document.querySelectorAll(".demo").forEach(demo => {
    // data-lines="name:label|name:label", data-roles: show who is in a hurry
    // data-puzzle: the moves are hidden, the reader plays those of the side which starts
    // data-choices="label|name:label@2|...": lines to compare with the first one, and the move where they start to differ
    const tabs = demo.dataset.lines.split("|").map(t => t.split(":")), roles = "roles" in demo.dataset, puzzle = "puzzle" in demo.dataset;
    let name = tabs[0][0], at = 0, seen = 0, solved = !puzzle, picked = "", drag = null, onPiece = false, timer = 0;
    demo.replaceChildren();
    const row = el("div", null, demo, "tabs");
    row.hidden = tabs.length < 2;
    row.setAttribute("role", "group");
    const left = el("div", null, demo, "left"), right = el("div", null, demo, "right");
    const board = svg("svg", { viewBox: "0 0 8 8", role: "img" }, left);
    const nav = el("div", null, left, "nav");
    const button = (text, label, to) => {
      const b = el("button", text, nav);
      b.setAttribute("aria-label", label);
      b.onclick = () => go(to());
      return b;
    };
    const first = button("Start", "First position", () => 0), prev = button("←", "Previous move", () => at - 1), next = button("→", "Next move", () => at + 1);
    const open = el("a", "Open in the tablebase", nav);
    const facts = el("dl", null, right);
    const fact = label => { const d = el("div", null, facts); el("dt", label, d); return el("dd", null, d); };
    const moves = fact("Legal moves"), accrual = fact("Accrual"), final = fact("With best play");
    const hurry = roles ? fact("In a hurry") : null;
    const list = el("div", null, right, "list"), said = el("div", null, right, "said"), task = puzzle ? el("p", null, right, "task") : null;
    said.setAttribute("aria-live", "polite");
    if (task) task.setAttribute("aria-live", "polite");
    const [choiceLabel, ...rest] = (demo.dataset.choices || "").split("|");
    const choices = rest.map(c => /^(.*):(.*)@(\d+)$/.exec(c).slice(1));
    const choiceRow = el("div", null, right, "tabs");
    choiceRow.setAttribute("role", "group");
    el("span", choiceLabel, choiceRow);
    const choiceButtons = choices.map(([key, label, start]) => {
      const b = el("button", label, choiceRow);
      b.onclick = () => { name = key; go(+start); };
      return b;
    });

    const buttons = tabs.map(([key, label]) => {
      const b = el("button", label, row);
      b.onclick = () => { name = key; go(0); };
      return b;
    });

    function go(to) {
      const line = lines[name], plies = line.plies;
      clearTimeout(timer);
      picked = "";
      drag = null;
      at = Math.max(0, Math.min(to, plies.length - 1));
      const ply = plies[at], white = isWhite(ply.fen), done = at === plies.length - 1;
      seen = Math.max(seen, at);
      if (seen === plies.length - 1) solved = true;
      buttons.forEach((b, i) => { const on = tabs[i][0] === name || (choices.length > 0 && tabs[i][0] === choices[0][0] && choices.some(c => c[0] === name)); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      choiceRow.hidden = !solved || !choices.some(c => c[0] === name);
      choiceButtons.forEach((b, i) => { const on = choices[i][0] === name; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      drawBoard(board, ply);
      first.disabled = prev.disabled = !at;
      next.disabled = done;
      const shown = puzzle ? ply : plies[0], held = !puzzle || !at ? line.accrual : ply.before && (ply.before[0] < 0 ? "-" : "") + gText(ply.before);
      open.href = "/tables?fen=" + encodeURIComponent(shown.fen) + (held ? "&accrual=" + held : "");
      moves.textContent = (white ? "White" : "Black") + " has " + ply.n + (ply.check ? ", in check" : "");
      accrual.textContent = has(ply.now);
      final.textContent = (ply.final[0] > 0 ? "White" : "Black") + " gets " + gText(ply.final) + (!ply.in ? ": reached" : " in " + plural(ply.in, "move"));
      if (hurry) hurry.textContent = !ply.hurry ? "nobody" : ply.hurry === "w" ? "White" : "Black";
      demo.classList.toggle("done", !ply.in);
      said.replaceChildren();
      const say = p => {
        const e = el("p", null, said, "text");
        if (puzzle && p.san) { el("strong", p.san, e); e.append(": "); }
        e.append(p.text);
      };
      if (puzzle && at > 1 && ply.tries) say(plies[at - 1]);        // the answer comes at once: keep the comment on the move of the reader
      say(ply);
      if (task) {
        task.className = "task";
        task.textContent = solved ? (done ? "Solved." : "") : ply.tries ? "Your move: drag a piece, or choose it and then its square. Or press → to see the move." : "Right!";
      }
      board.classList.toggle("play", puzzle && !!ply.tries);
      list.replaceChildren();
      const start = isWhite(plies[0].fen) ? 0 : 1;
      plies.forEach((p, i) => {
        if (!i || !solved && i > seen) return;
        const half = i - 1 + start;
        if (half % 2 === 0 || i === 1) el("span", (half >> 1) + 1 + (half % 2 ? "…" : "."), list);
        const b = el("button", p.san, list, i === at ? "now" : "");
        if (i === at) b.setAttribute("aria-current", "true");
        b.onclick = () => { go(i); list.querySelector(".now").focus(); };
      });
    }
    const pointer = e => {
      const box = board.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * 8, y = (e.clientY - box.top) / box.height * 8;
      return { x, y, square: x >= 0 && x < 8 && y >= 0 && y < 8 ? "abcdefgh"[Math.floor(x)] + (8 - Math.floor(y)) : "" };
    };
    const targetsOf = square => (lines[name].plies[at].tries || []).filter(t => t[0] === square).map(t => t[1]);
    const drawPicked = () => {
      const ply = lines[name].plies[at];
      drawBoard(board, picked ? { ...ply, from: picked, dest: picked } : ply, picked ? targetsOf(picked) : null, drag && drag.moved ? drag : null);
    };
    if (puzzle) {
      // Only a touch on a piece which can move is kept from scrolling the page
      board.addEventListener("touchstart", e => { if (e.cancelable && targetsOf(pointer(e.changedTouches[0]).square).length) e.preventDefault(); }, { passive: false });
      board.addEventListener("pointerdown", e => {
        if (!e.isPrimary || e.button) return;
        const { square, x, y } = pointer(e);
        onPiece = targetsOf(square).length > 0;
        if (!onPiece) return;
        drag = { from: squareOf(square), x, y, x0: e.clientX, y0: e.clientY, moved: false, again: picked === square };
        picked = square;
        board.setPointerCapture(e.pointerId);
        drawPicked();
      });
      board.addEventListener("pointermove", e => {
        if (!drag || !e.isPrimary) return;
        Object.assign(drag, pointer(e));
        drag.moved = drag.moved || Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6;
        if (drag.moved) drawPicked();
      });
      board.addEventListener("pointerup", e => {
        if (!drag || !e.isPrimary) return;
        const d = drag, { square } = pointer(e);
        drag = null;
        if (d.moved && square !== picked) play(square);
        else {
          if (d.again && !d.moved) picked = "";
          drawPicked();
        }
      });
      board.addEventListener("pointercancel", () => { if (drag) { drag = null; picked = ""; drawPicked(); } });
      board.addEventListener("click", e => { if (!onPiece && picked) play(pointer(e).square); });
    }
    function play(square) {                                          // the chosen piece goes to this square
      const ply = lines[name].plies[at], move = (ply.tries || []).find(t => t[0] === picked && t[1] === square);
      if (!move) {
        picked = "";
        drawPicked();
        return;
      }
      if (ply.ends && ply.ends[move[2]]) {                           // several last moves are right: show the one which was played
        const line = lines[name], last = { ...line.plies[at + 1], fen: ply.ends[move[2]], from: move[0], dest: move[1], san: move[2] };
        lines[name] = { ...line, plies: [...line.plies.slice(0, -1), last] };
      }
      const answer = lines[name].plies[at + 1];
      if (move[0] === answer.from && move[1] === answer.dest) {
        const then = at + 2;
        go(at + 1);
        if (then < lines[name].plies.length) timer = setTimeout(() => go(then), 700);
        return;
      }
      picked = "";
      drawBoard(board, ply);
      const [, , san, [side, g], slower, reply] = move, mine = (side > 0) === isWhite(ply.fen);
      task.className = "task wrong";
      task.textContent = san + (slower ? " also gets " + gText([side, g]) + ", but it takes longer" : mine ? " only gets " + gText([side, g]) : !g ? " loses to a mate" : " lets " + (side > 0 ? "White" : "Black") + " get " + gText([side, g])) + (reply ? " (…" + reply + ")" : "") + ". Try again.";
    }
    demo.addEventListener("keydown", e => {
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: Infinity }[e.key];
      if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      const inList = list.contains(document.activeElement);
      go(to);
      if (inList || document.activeElement === document.body) (list.querySelector(".now") || next).focus();
    });
    go(0);
  });
})();
