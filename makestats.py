#!/usr/bin/env python3
"""Makes stats.json, the statistics of each table, from the output of rmobTB.

Usage: makestats.py LOG [LOG...] > stats.json    (if a table is in several logs, the last one is used)
"""
import json
import re
import sys

tables = {}
table = side = result = None
for path in sys.argv[1:]:
    for line in open(path, encoding="utf-8", errors="replace"):
        if m := re.match(r"File : (\w+)", line):
            table = tables[m[1]] = {}
            side = result = None
        elif table is None:
            continue
        elif m := re.match(r"(White|Black) to [Pp]lay : (\d+) legal", line):
            side = table[m[1].lower()] = {"positions": int(m[2]), "results": []}
            result = None
        elif side is None:
            continue
        elif m := re.match(r"(-?)G(\d+)\.(\d) : (\d+) positions", line):
            doubled = 2 * int(m[2]) + (m[3] == "5")
            result = {"score": (127 - doubled) * (-1 if m[1] else 1), "count": int(m[4]), "longest": 0, "fen": ""}
            side["results"].append(result)
        elif result and (m := re.match(r"In (\d+) moves", line)):
            result["longest"] = max(result["longest"], int(m[1]))
        elif result and (m := re.match(r"Longest : (.+)", line)):
            result["fen"] = m[1].strip()
json.dump(tables, sys.stdout, separators=(",", ":"))
