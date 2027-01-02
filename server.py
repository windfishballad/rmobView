#!/usr/bin/env python3
"""The reset mobility tablebases in a web browser: positions, statistics, and how the tables are made.

Usage: server.py [-p PORT]    (default: port 8000)

Only this computer can connect: use the port forwarding of VS Code or
"ssh -L 8000:localhost:8000". With --public, it answers the web server of public/install.sh.
"""
import argparse
import ipaddress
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
    "/": ("home.html", "text/html; charset=utf-8"),
    "/tables": ("tables.html", "text/html; charset=utf-8"),
    "/tables.js": ("tables.js", "text/javascript; charset=utf-8"),
    "/learn": ("learn.html", "text/html; charset=utf-8"),
    "/making": ("making.html", "text/html; charset=utf-8"),
    "/endgames": ("endgames.html", "text/html; charset=utf-8"),
    "/puzzles": ("puzzles.html", "text/html; charset=utf-8"),
    "/scoring": ("scoring.html", "text/html; charset=utf-8"),
    "/scoring.js": ("scoring.js", "text/javascript; charset=utf-8"),
    "/scoring.json": ("scoring.json", "application/json"),
    "/learn.css": ("learn.css", "text/css; charset=utf-8"),
    "/learn.js": ("learn.js", "text/javascript; charset=utf-8"),
    "/learn.json": ("learn.json", "application/json"),
    "/pieces.svg": ("pieces.svg", "image/svg+xml; charset=utf-8"),
}
LIBRARY = HERE.parent / "rmobProbe" / "librmobprobe.so"
FOLDERS = "/mnt/ssd-0/rMob:/mnt/ssd-1/dto:/mnt/ssd-1/xtra"
DOWNLOAD = b'<a href="/download/">Download</a>'
RATE, BURST = 8, 60           # public site: positions by second for each visitor
LINE_COST, LINES = 20, 2      # a best line counts as many positions, and only a few are made at the same time
visitors, lines = {}, {}
line_slots = threading.BoundedSemaphore(LINES)
lock = threading.Lock()


def allowed(visitor, cost):
    """Whether this visitor of the public site may ask that much now"""
    now = time.monotonic()
    with lock:
        if len(visitors) > 10000:
            for v in [v for v, (_, t) in visitors.items() if now - t > BURST / RATE]:
                del visitors[v]
        left, last = visitors.get(visitor, (BURST, now))
        left = min(BURST, left + (now - last) * RATE)
        ok = left >= cost
        visitors[visitor] = (left - cost if ok else left, now)
    return ok


def visitor_of(address):
    """IPv6 visitors usually have a whole /64 network"""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address[:50]
    return str(ipaddress.ip_network(f"{ip}/64", strict=False)) if ip.version == 6 else str(ip)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, code, body, kind="application/json", headers={}):
        if not isinstance(body, bytes):
            body = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for name, value in headers.items():
            self.send_header(name, value)
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # Other web sites must not use this server through the browser
        host = re.sub(r":\d+$", "", self.headers.get("Host", ""))
        if not self.server.public and host not in ("localhost", "127.0.0.1"):
            return self.reply(403, {"error": "use localhost"})

        url = urlsplit(self.path)
        if url.path == "/" and "fen=" in url.query:            # old links, when this was the page of the tablebases
            return self.reply(301, b"", "text/plain", {"Location": "/tables?" + url.query})
        if url.path in PAGES:
            name, kind = PAGES[url.path]
            page = (HERE / name).read_bytes()
            if self.server.public:
                page = page.replace(b"<!--download-->", DOWNLOAD)
            return self.reply(200, page, kind)
        if url.path not in ("/probe", "/line", "/stats"):
            return self.reply(404, {"error": "not found"})
        if self.server.public:
            # The web server in front gives the address of the visitor
            visitor = visitor_of(self.headers.get("X-Forwarded-For", "").split(",")[-1].strip() or self.client_address[0])
            if not allowed(visitor, LINE_COST if url.path == "/line" else 1):
                return self.reply(429, {"error": "Too many requests, wait a few seconds"})
        self.tables(url.path, parse_qs(url.query))

    def best_line(self, pos, accrual):
        if not self.server.public:
            return self.server.tables.line(pos, accrual)
        key = (pos.fen(), accrual)
        with lock:
            if key in lines:
                return lines[key]
        if not line_slots.acquire(timeout=20):
            return None
        try:
            found = self.server.tables.line(pos, accrual)
        finally:
            line_slots.release()
        with lock:
            if len(lines) >= 200:
                del lines[next(iter(lines))]
            lines[key] = found
        return found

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
        if path == "/probe":
            return self.reply(200, base.analyse(pos, accrual))
        moves = self.best_line(pos, accrual)
        self.reply(200, {"moves": moves} if moves is not None else {"error": "The server is busy, try again"})

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description="Shows the reset mobility tablebases")
    parser.add_argument("-p", "--port", type=int, default=8000)
    parser.add_argument("--public", action="store_true", help="only the tablebases, behind the web server of public/install.sh")
    parser.add_argument("--tables", default=os.environ.get("RMOB_PATH", FOLDERS), help="folders of the tablebases, separated by ':'")
    parser.add_argument("--library", type=Path, default=LIBRARY, help="librmobprobe.so, made by rmobProbe")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.daemon_threads = True
    server.public = args.public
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
