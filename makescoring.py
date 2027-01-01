#!/usr/bin/env python3
"""Makes scoring.json, the data of the graphs of scoring.html, from games of mobFish and mobLa.

Usage: makescoring.py FOLDER > scoring.json    (run it again when there are more games)

Files of the folder, one line for each game or position. Scores are 127 - 2G, negative for Black. Evaluations
are the centipawns of an engine which plays normal chess, for the side to play:
  stockfish.txt      FEN|cp                      vanilla Stockfish
  leela.txt          FEN|cp|win draw loss        vanilla Leela
  mobfish.txt        FEN|score                   the position after the opening, and how the game ended
  mobla.txt          FEN|score
  komi-mobfish.txt   komi|FEN|result             White gives the komi: 1 if it made it, 0 draw, -1
  komi-mobla.txt     komi|FEN|result
"""
import collections
import datetime
import json
import math
import sys
from pathlib import Path

HERE = Path(sys.argv[1])
KOMIS = [k / 4 for k in range(1, 24)]


def rows(name):
    with open(HERE / name, encoding="utf-8") as f:
        return [line.rstrip("\n").split("|") for line in f]


def stockfish_expected(cp, fen):
    """Expected score for White from the win rate model of Stockfish (win_rate_params in uci.cpp)"""
    men = fen.split()[0].lower()
    material = sum(men.count(c) * v for c, v in zip("pnbrq", (1, 3, 3, 5, 9)))
    m = min(78, max(17, material)) / 58
    a = ((-142.72052667 * m + 372.35176398) * m - 340.71073572) * m + 415.23490212
    b = ((5.93832785 * m + 15.61267078) * m - 30.57816876) * m + 69.63866711
    v = cp * a / 100
    return (1 + 1 / (1 + math.exp((a - v) / b)) - 1 / (1 + math.exp((a + v) / b))) / 2


def white_cp(fen, text):
    cp = int(text.split()[-1])
    return cp if fen.split()[1] == "w" else -cp


def labels():
    fish, leela = {}, {}
    for fen, cp, *_ in rows("stockfish.txt"):
        v = white_cp(fen, cp)
        fish[fen] = v, stockfish_expected(v, fen)
    for fen, cp, wdl, *_ in rows("leela.txt"):
        w, d, _ = map(int, wdl.split())
        q = (w + d / 2) / 1000
        leela[fen] = white_cp(fen, cp), q if fen.split()[1] == "w" else 1 - q
    return fish, leela


def correlation(a, b):
    p, q = sum(a) / len(a), sum(b) / len(b)
    return sum((x - p) * (y - q) for x, y in zip(a, b)) / math.sqrt(sum((x - p) ** 2 for x in a) * sum((y - q) ** 2 for y in b))


def ranks(x):
    order, rank, i = sorted(range(len(x)), key=x.__getitem__), [0.0] * len(x), 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and x[order[j + 1]] == x[order[i]]:
            j += 1
        for k in range(i, j + 1):
            rank[order[k]] = (i + j) / 2
        i = j + 1
    return rank


def side(score, points):
    """Points of White if the side which gets the result has these points"""
    return points if score > 0 else 1 - points


def points(score):
    return side(score, 0.5 + 0.5 * 2.0 ** -(127 - abs(score)))


def classical(score):
    return side(score, 1) if abs(score) == 127 else 0.5


def stalemate(score):
    return side(score, 0.75) if abs(score) == 126 else classical(score)


def column(score):
    """0 to 14 for White, 16 to 30 for Black: G0 to G6 in halves, up to G10, more"""
    g = (127 - abs(score)) / 2
    c = int(2 * g) if g <= 6 else 13 if g <= 10 else 14
    return c if score > 0 else 30 - c


def games(name, label):
    found = [(*label[fen], float(s)) for fen, s in rows(name) if fen in label and float(s)]
    cps, expected, scores = zip(*found)
    buckets = collections.defaultdict(lambda: [0] * 31)
    for cp, s in zip(cps, scores):
        buckets[max(-225, min(200, 25 * (cp // 25)))][column(s)] += 1

    ways = {"classical": classical, "stalemate": stalemate, "rmob": points}
    values = {w: [f(s) for s in scores] for w, f in ways.items()}
    close = [i for i, cp in enumerate(cps) if abs(cp) < 50]
    r = {w: [round(correlation(expected, v), 3), round(correlation([expected[i] for i in close], [v[i] for i in close]), 3)]
         for w, v in values.items()}

    dots = collections.defaultdict(list)
    for i, q in enumerate(expected):
        dots[min(19, int(q * 20))].append(i)
    mean = lambda v, which: round(sum(v[i] for i in which) / len(which), 4)
    y, n = values["rmob"], len(found)
    mx, my = sum(expected) / n, sum(y) / n
    slope = sum((a - mx) * (b - my) for a, b in zip(expected, y)) / sum((a - mx) ** 2 for a in expected)

    def preferred(low, high):
        """Of the games which classical chess calls a draw: how often the side preferred by the engine gets the result"""
        d = [(cp > 0) == (s > 0) for cp, s in zip(cps, scores) if abs(s) != 127 and cp and low <= abs(cp) < high]
        return [round(100 * sum(d) / len(d)), len(d)] if d else None

    return {
        "n": n, "rank": round(correlation(ranks(cps), ranks(scores)), 2), "buckets": [[b, v] for b, v in sorted(buckets.items()) if sum(v) >= 40],
        "r": r, "close": len(close), "line": [round(slope, 4), round(my - slope * mx, 4)],
        "dots": [[mean(expected, d), mean(y, d), len(d), mean(values["classical"], d)] for _, d in sorted(dots.items()) if len(d) >= 20],
        "preferred": {"all": preferred(0, 1e9), "0": preferred(0, 25), "25": preferred(25, 50), "50": preferred(50, 100), "100": preferred(100, 1e9)},
        "mates": round(100 * sum(abs(s) == 127 for s in scores) / n, 1), "stalemates": round(100 * sum(abs(s) == 126 for s in scores) / n, 1),
    }


def fair(counts):
    """The komi with equal chances, from a logistic regression on its logarithm: 0 or 99 if it is outside of the komis played"""
    a = b = 0.0
    x = [math.log(k) for k in KOMIS]
    for _ in range(50):    # Newton's method, with a little regularisation
        g0, g1, h00, h01, h11 = 0.0, -1e-3 * b, 1e-3, 0.0, 1e-3
        for t, (won, drawn, lost) in zip(x, counts):
            n = won + drawn + lost
            p = 1 / (1 + math.exp(-max(-30, min(30, a + b * t))))
            d, w = won + drawn / 2 - n * p, n * p * (1 - p)
            g0, g1, h00, h01, h11 = g0 + d, g1 + d * t, h00 + w, h01 + w * t, h11 + w * t * t
        det = h00 * h11 - h01 * h01
        a, b = a + max(-1, min(1, (h11 * g0 - h01 * g1) / det)), b + max(-1, min(1, (h00 * g1 - h01 * g0) / det))
    even = math.exp(-a / b) if b > 0.05 else 99 if a < 0 else 0
    return 99 if even > KOMIS[-1] else 0 if even < KOMIS[0] else round(4 * even) / 4


def komi(name, label, edges):
    """For each bucket of the evaluation and each komi: games which White made, draws, games which Black won"""
    table, n = {low: [[0, 0, 0] for _ in KOMIS] for low in [None] + edges}, 0
    for k, fen, result, *_ in rows(name):
        if fen not in label:
            continue
        low = max((e for e in edges if e <= label[fen][0]), default=None)
        table[low][KOMIS.index(float(k))][1 - int(result)] += 1
        n += 1
    return {"n": n, "edges": edges, "buckets": [table[low] for low in [None] + edges], "fair": [fair(table[low]) for low in [None] + edges]}


def drawn_tables():
    """Drawn positions of the tablebases where one side has more material (1-3-3-5-9): share in % where it gets the result, and how many"""
    value = dict(K=0, P=1, N=3, B=3, R=5, Q=9)
    with open(Path(__file__).with_name("stats.json"), encoding="utf-8") as f:
        tables = json.load(f)
    count = collections.Counter()
    for name, sides in tables.items():
        white, black = (sum(value[c] for c in men) for men in name.split("v"))
        for s in sides.values():
            for r in s["results"]:
                if white != black and abs(r["score"]) != 127:
                    count[(white > black) == (r["score"] > 0)] += r["count"]
    return [round(100 * count[True] / sum(count.values())), sum(count.values())]


fish, leela = labels()
json.dump({
    "date": datetime.date.today().isoformat(), "tables": drawn_tables(),
    "mobfish": games("mobfish.txt", fish), "mobla": games("mobla.txt", leela),
    "komi": {"mobfish": komi("komi-mobfish.txt", fish, list(range(-75, 101, 25))), "mobla": komi("komi-mobla.txt", leela, [-50, 0, 25, 50])},
}, sys.stdout, separators=(",", ":"))
