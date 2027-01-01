"use strict";
(async () => {
  const data = await (await fetch("scoring.json")).json();
  const names = {
    mobfish: { player: "mobFish", nodes: "200,000 nodes a move", judge: "normal Stockfish", how: "1 million nodes" },
    mobla: { player: "mobLa", nodes: "1,200 visits a move", judge: "normal Leela", how: "5,000 visits" },
  };
  const el = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.append(e);
    return e;
  };
  const count = n => n.toLocaleString("en");
  const pawns = cp => (cp > 0 ? "+" : cp < 0 ? "−" : "") + (Math.abs(cp) / 100).toFixed(2);
  const percent = (a, n) => { const p = 100 * a / n; return (p && p < 1 || p > 99 && p < 100 ? p.toFixed(1) : p.toFixed(0)) + "%"; };

  /* A chart with a play button and a slider: draw(k) shows step k. It waits for the play button, and only runs while it is on the screen. */
  function slides(box, steps, label, draw, start) {
    const run = el("div", "run", box), button = el("button", "", run), slider = el("input", "", run);
    Object.assign(slider, { type: "range", min: 0, max: steps - 1 });
    slider.setAttribute("aria-label", "Evaluation");
    let k = start, on = false, seen = false, timer = 0;
    const show = () => { slider.value = k; slider.setAttribute("aria-valuetext", label(k)); draw(k); };
    const update = () => {
      button.textContent = on ? "Pause" : "Play";
      clearInterval(timer);
      if (on && seen) timer = setInterval(() => { k = (k + 1) % steps; show(); }, 1000);
    };
    button.onclick = () => { on = !on; update(); };
    slider.oninput = () => { on = false; k = +slider.value; show(); update(); };
    new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; update(); }, { threshold: .3 }).observe(box);
    show();
    update();
  }

  function frame(box, who, title, top, lines) {
    const head = el("div", "top", box), t = el("div", "title", head, title);
    el("small", "", t, `${names[who].player}, ${names[who].nodes}. Evaluation: ${names[who].judge}, ${names[who].how}`);
    const now = el("div", "now", head), sides = el("div", "sides", box), plot = el("div", "plot", box);
    for (const v of lines) el("span", "", Object.assign(el("div", "line", plot), { style: `bottom:${100 * v / top}%` }), v + "%");
    const cols = el("div", "cols", plot), tip = el("div", "tip", plot);
    return { now, sides, plot, cols, tip };
  }
  function tips(f, text) {
    let at = -1;
    const show = () => { f.tip.textContent = at < 0 ? "" : text(at); };
    f.cols.onpointerover = e => { const c = e.target.closest(".col"); at = c ? [...f.cols.children].indexOf(c) : -1; show(); };
    f.cols.onpointerleave = () => { at = -1; show(); };
    return show;
  }

  /* 1. The final results for each evaluation */
  const TOP = 50, G = ["mate", "0.5", "1", "1.5", "2", "2.5", "3", "3.5", "4", "4.5", "5", "5.5", "6", "≤10", ">10"];
  const gOf = c => c < 15 ? c : 29 - c;    // columns 0 to 14 for White, 15 to 29 for Black
  for (const box of document.querySelectorAll("[data-games]")) {
    const who = box.dataset.games, d = data[who];
    const buckets = d.buckets.map(([b, v]) => [b, [...v.slice(0, 15), ...v.slice(16)]]);
    const f = frame(box, who, "How the games end", TOP, [10, 20, 30, 40]);
    const white = el("span", "", f.sides), rank = el("span", "", f.sides, "Rank correlation " + d.rank.toFixed(2)), black = el("span", "", f.sides);
    rank.title = count(d.n) + " games";
    for (let c = 0; c < 30; c++) {
      const g = gOf(c), e = el("div", "col" + (c > 14 ? " b" : "") + (c === 15 ? " b0" : "") + ([0, 2, 4, 8, 12].includes(g) ? " key1" : ""), f.cols);
      el("i", "", e); el("b", "", e);
      if (g % 2 === 0 || g > 12) el("em", "", e, G[g]);
    }
    el("span", "ax", f.plot, "G for White").style.left = 0;
    el("span", "ax", f.plot, "G for Black").style.right = 0;
    const range = k => { const b = buckets[k][0]; return b === -225 ? "below −2.00" : b === 200 ? "above +2.00" : `${pawns(b)} to ${pawns(b + 25)}`; };
    let now = 0;
    const tip = tips(f, c => {
      const v = buckets[now][1], n = v.reduce((a, b) => a + b), g = gOf(c);
      return `${c < 15 ? "White" : "Black"} ${g ? "gets G" + G[g].replace("≤10", "6.5 to G10").replace(">10", "10.5 or more") : "mates"}: ${(100 * v[c] / n).toFixed(1)}% (${count(v[c])} of ${count(n)} games)`;
    });
    slides(box, buckets.length, range, k => {
      now = k;
      const v = buckets[k][1], n = v.reduce((a, b) => a + b), w = v.slice(0, 15).reduce((a, b) => a + b);
      f.now.textContent = range(k);
      el("small", "", f.now, count(n) + " games");
      white.textContent = "White gets it: " + percent(w, n);
      black.textContent = "Black gets it: " + percent(n - w, n);
      [...f.cols.children].forEach((e, c) => {
        const p = 100 * v[c] / n, h = 100 * Math.min(p, TOP - 4) / TOP;
        e.children[0].style.height = h + "%";
        e.children[1].style.bottom = `calc(${h}% + 1px)`;
        e.children[1].textContent = p < .5 ? "" : p.toFixed(0);
        e.classList.toggle("big", p >= 8);
        e.classList.toggle("cut", p > TOP - 4);
      });
      tip();
    }, buckets.findIndex(b => b[0] === 0));
  }

  const table = document.getElementById("preferred");
  for (const [key, text] of [["0", "0 to 0.25 pawn"], ["25", "0.25 to 0.50"], ["50", "0.50 to 1.00"], ["100", "1.00 or more"], ["all", "All"]]) {
    const row = el("tr", "", table);
    el("td", "", row, text);
    for (const who of ["mobfish", "mobla"]) {
      const p = data[who].preferred[key], cell = el("td", "num", row);
      if (p) { el("strong", "", cell, p[0] + "%"); cell.append(` of ${count(p[1])}`); }
    }
  }

  /* 2. Points and expected score */
  const SVG = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs, parent, text) => {
    const e = document.createElementNS(SVG, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    parent.append(e);
    return e;
  };
  for (const box of document.querySelectorAll("[data-fit]")) {
    const who = box.dataset.fit, d = data[who], x = q => 34 + 296 * q, y = q => 302 - 290 * q;
    el("h4", "", box, `${names[who].player} games, ${names[who].judge}`);
    const s = svg("svg", { viewBox: "0 0 340 340", role: "img", "aria-label": `Average points against the expected score: close to a straight line, slope ${d.line[0].toFixed(2)}` }, box);
    for (const v of [0, .25, .5, .75, 1]) {
      svg("line", { class: "g", x1: x(0), x2: x(1), y1: y(v), y2: y(v) }, s);
      svg("line", { class: "g", x1: x(v), x2: x(v), y1: y(0), y2: y(1) }, s);
      svg("text", { x: 29, y: y(v) + 4, "text-anchor": "end" }, s, v);
      svg("text", { x: x(v), y: 318, "text-anchor": "middle" }, s, v);
    }
    svg("text", { x: x(.5), y: 335, "text-anchor": "middle" }, s, "Expected score of White in normal chess");
    svg("text", { x: x(0) + 6, y: y(1) + 14 }, s, "Average points of White");
    const clamp = q => Math.min(1, Math.max(0, d.line[1] + d.line[0] * q));
    svg("line", { class: "fit", x1: x(0), y1: y(clamp(0)), x2: x(1), y2: y(clamp(1)) }, s);
    const most = Math.max(...d.dots.map(p => p[2])), normal = `${count(d.n)} games. Regression: points = ${d.line[1].toFixed(2).replace("-", "−")} + ${d.line[0].toFixed(2)} × expected score`;
    const said = el("p", "said", box, normal);
    for (const [q, p, n] of d.dots) {
      const c = svg("circle", { cx: x(q), cy: y(p), r: 3 + 9 * Math.sqrt(n / most) }, s);
      c.onpointerenter = () => { said.textContent = `Expected score ${q.toFixed(2)}: ${p.toFixed(2)} points on average in ${count(n)} games`; };
      c.onpointerleave = () => { said.textContent = normal; };
    }
  }
  const ways = document.getElementById("ways"), head = el("tr", "", ways), sub = el("tr", "sub", ways);
  Object.assign(el("th", "", head, "Scoring"), { rowSpan: 2 });
  for (const who of ["mobfish", "mobla"]) {
    Object.assign(el("th", "", head, `${names[who].player} games, ${names[who].judge}`), { colSpan: 2 });
    el("th", "", sub, "All"); el("th", "", sub, "Within 0.50");
  }
  for (const [key, text] of [["classical", "Classical: mate 1, the rest 0.5"], ["stalemate", "Stalemate 0.75, the rest 0.5"], ["rmob", "Reset mobility points"]]) {
    const row = el("tr", "", ways);
    el("td", "", row, text);
    for (const who of ["mobfish", "mobla"]) for (const r of data[who].r[key]) el("td", "num" + (key === "rmob" ? " best" : ""), row, r.toFixed(3));
  }

  /* 3. Komi */
  const komis = Array.from({ length: 23 }, (_, i) => (i + 1) / 4);
  for (const box of document.querySelectorAll("[data-komi]")) {
    const who = box.dataset.komi, d = data.komi[who], E = d.edges, sum = v => v[0] + v[1] + v[2];
    const f = frame(box, who, "How often White makes the komi", 100, [25, 75, 100]);
    el("span", "", Object.assign(el("div", "line half", f.plot), { style: "bottom:50%" }), "50%");
    const key = el("div", "key", f.sides);
    for (const [c, text] of [["white", "White makes it"], ["draw", "Draw"], ["black", "Black wins"]]) el("span", "", key, text).style.setProperty("--c", `var(--${c})`);
    const fair = el("strong", "", f.sides);
    for (const k of komis) {
      const e = el("div", "col" + (k % 1 === 0 ? " key1" : ""), f.cols);
      for (const c of ["w", "d", "l"]) el("i", c, e);
      if (k % .5 === 0) el("em", "", e, k);
    }
    el("span", "ax", f.plot, "Komi given by White").style.left = 0;
    const range = i => i === 0 ? "below " + pawns(E[0]) : i === E.length ? "above " + pawns(E[i - 1]) : `${pawns(E[i - 1])} to ${pawns(E[i])}`;
    let now = 0;
    const tip = tips(f, c => {
      const v = d.buckets[now][c], n = sum(v);
      return n ? `Komi ${komis[c]}: White makes it in ${percent(v[0], n)} of ${count(n)} games` + (v[1] ? `, draw ${percent(v[1], n)}` : "") : `Komi ${komis[c]}: no games`;
    });
    slides(box, d.buckets.length, range, i => {
      now = i;
      f.now.textContent = range(i);
      fair.textContent = "Fair komi: " + (d.fair[i] === 99 ? "above 5.75" : d.fair[i] ? "about " + d.fair[i] : "below 0.25");
      el("small", "", f.now, count(d.buckets[i].reduce((a, v) => a + sum(v), 0)) + " games");
      [...f.cols.children].forEach((e, c) => {
        const v = d.buckets[i][c], n = sum(v) || 1;
        let from = 0;
        v.forEach((m, j) => { const h = 100 * m / n; e.children[j].style.bottom = from + "%"; e.children[j].style.height = h + "%"; from += h; });
        e.classList.toggle("few", sum(v) < 20);
      });
      tip();
    }, d.edges.indexOf(0) + 1);
  }

  /* Numbers in the text */
  const [y, m] = data.date.split("-"), values = {
    tables: data.tables[0] + "%", "stale-fish": data.mobfish.stalemates + "%", "stale-leela": data.mobla.stalemates + "%",
    date: new Date(Date.UTC(y, m - 1, 2)).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" }),
  };
  for (const e of document.querySelectorAll("[data-v]")) e.textContent = values[e.dataset.v];
})();
