#!/usr/bin/env python3
"""Shows the games written by cutechess (-livepgnout) in a web browser.

Usage: server.py [-p PORT] [FOLDER]    (default: port 8000, home folder)

Also probes the reset mobility tablebases, on the page /tables.

Every *live*.json file in the folder can be watched. Only this computer can
connect: use the port forwarding of VS Code or "ssh -L 8000:localhost:8000".
"""
import argparse
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import tables

HERE = Path(__file__).resolve().parent
PAGES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/view.js": ("view.js", "text/javascript; charset=utf-8"),
    "/tables": ("tables.html", "text/html; charset=utf-8"),
    "/tables.js": ("tables.js", "text/javascript; charset=utf-8"),
    "/pieces.svg": ("pieces.svg", "image/svg+xml; charset=utf-8"),
}
LIBRARY = HERE.parent / "rmobProbe" / "librmobprobe.so"
FOLDERS = "/mnt/ssd-0/rMob:/mnt/ssd-1/dto:/mnt/ssd-1/xtra"
KEYS = ("m", "from", "to", "fen", "book", "d", "sd", "mt", "tl", "s", "n",
        "tb", "rtb", "wv", "rem")
cache = {}
lock = threading.Lock()


def games(folder):
    """Names of the live files, the last written first"""
    found = []
    for path in folder.glob("*live*.json"):
        try:
            found.append((path.stat().st_mtime, path.name))
        except OSError:
            pass
    return [name for _, name in sorted(found, reverse=True)]


def load(path):
    """The game without the positions of the variations, or None"""
    for _ in range(5):
        try:
            stat = path.stat()
            stamp = (stat.st_mtime_ns, stat.st_size)
            with lock:
                if path in cache and cache[path][0] == stamp:
                    return cache[path][1]
            data = json.loads(path.read_text(encoding="utf-8"))
            moves = []
            for move in data.get("Moves", []):
                short = {k: move[k] for k in KEYS if k in move}
                short["pv"] = (move.get("pv") or {}).get("San", "")
                moves.append(short)
            game = {"name": path.name, "mtime": stat.st_mtime,
                    "headers": data.get("Headers", {}), "moves": moves}
            with lock:
                cache[path] = (stamp, game)
            return game
        except (OSError, ValueError):
            time.sleep(0.05)  # cutechess is writing it
    return None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, code, body, kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # Other web sites must not read the games through the browser
        host = re.sub(r":\d+$", "", self.headers.get("Host", ""))
        if host not in ("localhost", "127.0.0.1"):
            return self.reply(403, {"error": "use localhost"})

        url = urlsplit(self.path)
        if url.path in PAGES:
            name, kind = PAGES[url.path]
            return self.reply(200, (HERE / name).read_bytes(), kind)
        if url.path in ("/probe", "/line", "/stats"):
            return self.tables(url.path, parse_qs(url.query))
        if url.path != "/game":
            return self.reply(404, {"error": "not found"})

        query = parse_qs(url.query)
        names = games(self.server.folder)
        name = query.get("name", [""])[0] or (names[0] if names else "")
        if name not in names:
            return self.reply(200, {"names": names})
        game = load(self.server.folder / name)
        if game is None:
            return self.reply(503, {"error": "file not readable"})
        answer = {"names": names, "name": name,
                  "age": max(0, time.time() - game["mtime"])}
        if query.get("have", [""])[0] != repr(game["mtime"]) + name:
            answer["game"] = game
            answer["have"] = repr(game["mtime"]) + name
        self.reply(200, answer)

    def tables(self, path, query):
        base = self.server.tables
        if base is None:
            return self.reply(200, {"error": self.server.tables_error})
        if path == "/stats":
            name = query.get("table", [""])[0]
            if name in base.stats:
                return self.reply(200, base.stats[name])
            return self.reply(200, {"tables": sorted(base.stats, key=tables.table_order)})
        try:
            pos = tables.Position.parse(query.get("fen", [""])[0][:200])
            accrual = int(query.get("accrual", ["0"])[0] or 0)
            if abs(accrual) > 125:
                raise tables.BadPosition("The accrual must be from G1 to G62.5")
        except tables.BadPosition as e:
            return self.reply(200, {"error": str(e)})
        except ValueError:
            return self.reply(200, {"error": "The accrual is not valid"})
        self.reply(200, base.analyse(pos, accrual) if path == "/probe" else {"moves": base.line(pos, accrual)})

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description="Shows live cutechess games")
    parser.add_argument("-p", "--port", type=int, default=8000)
    parser.add_argument("--tables", default=os.environ.get("RMOB_PATH", FOLDERS), help="folders of the tablebases, separated by ':'")
    parser.add_argument("--library", type=Path, default=LIBRARY, help="librmobprobe.so, made by rmobProbe")
    parser.add_argument("folder", nargs="?", type=Path, default=Path.home())
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.daemon_threads = True
    server.folder = args.folder
    server.tables, server.tables_error = None, ""
    try:
        server.tables = tables.Tables(args.library, args.tables, HERE / "stats.json")
    except OSError as e:
        server.tables_error = f"Tablebases not available: {e}"
        print(server.tables_error, flush=True)
    print(f"Open http://localhost:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
