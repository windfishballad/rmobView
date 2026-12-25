"""Probes the reset mobility tablebases for the web page, with librmobprobe.so (rmobProbe).

Scores and accruals are the ones of rmobprobe.h, from the point of view of the side to play:
127 mate, 126 stalemate, otherwise a mobility G = (127 - |score|) / 2.
"""
import ctypes
import json
import re
from pathlib import Path

KNIGHT = [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)]
ROOK = [(1, 0), (-1, 0), (0, 1), (0, -1)]
BISHOP = [(1, 1), (1, -1), (-1, 1), (-1, -1)]
STEPS = {"N": KNIGHT, "R": ROOK, "B": BISHOP, "Q": ROOK + BISHOP, "K": ROOK + BISHOP}
MAX_LINE = 1500  # half-moves


class BadPosition(ValueError):
    pass


def name(square):
    return "abcdefgh"[square % 8] + str(square // 8 + 1)


def step(square, dx, dy):
    x, y = square % 8 + dx, square // 8 + dy
    return y * 8 + x if 0 <= x < 8 and 0 <= y < 8 else -1


class Position:
    """a1 = 0, h8 = 63. board holds FEN letters, or "" for the empty squares"""

    def __init__(self, board, white, ep=0):
        self.board, self.white, self.ep = board, white, ep

    @staticmethod
    def parse(fen):
        fields = fen.split()
        if not fields:
            raise BadPosition("Enter a position")
        rows = fields[0].split("/")
        board = [""] * 64
        if len(rows) != 8:
            raise BadPosition("The FEN needs 8 rows")
        for y, row in enumerate(rows):
            x = 0
            for c in row:
                if c in "12345678":
                    x += int(c)
                elif c in "KQRBNPkqrbnp" and x < 8:
                    board[(7 - y) * 8 + x] = c
                    x += 1
                else:
                    raise BadPosition("This is not a valid FEN")
            if x != 8:
                raise BadPosition("Each row of the FEN needs 8 squares")
        side = fields[1] if len(fields) > 1 else "w"
        if side not in ("w", "b"):
            raise BadPosition("The side to play must be w or b")
        if len(fields) > 2 and fields[2] != "-":
            raise BadPosition("Positions with castling rights are not in the tables")
        pos = Position(board, side == "w")
        for king, who in (("K", "White"), ("k", "Black")):
            if board.count(king) != 1:
                raise BadPosition(f"{who} needs exactly one king")
        if any(p in "Pp" for p in board[:8] + board[56:] if p):
            raise BadPosition("A pawn can't be on the first or the last rank")
        if pos.in_check(not pos.white):
            raise BadPosition(f"{'Black' if pos.white else 'White'} is in check, but it is not their turn")
        if len(fields) > 3 and fields[3] != "-":
            if not re.fullmatch("[a-h][36]", fields[3]):
                raise BadPosition("The en passant square is not valid")
            ep = "abcdefgh".index(fields[3][0]) + 8 * (int(fields[3][1]) - 1)
            up = 8 if pos.white else -8
            if ep // 8 != (5 if pos.white else 2) or board[ep] or board[ep + up] \
                    or board[ep - up] != ("p" if pos.white else "P"):
                raise BadPosition("The en passant square doesn't fit the position")
            pos.set_ep(ep)
        return pos

    def set_ep(self, ep):
        """The en passant square is only kept if there is such a capture"""
        self.ep = ep
        if not any(m[3] for m in self.moves()):
            self.ep = 0

    def fen(self):
        rows = []
        for y in range(7, -1, -1):
            row = "".join(p or "1" for p in self.board[8 * y:8 * y + 8])
            rows.append(re.sub("1+", lambda m: str(len(m[0])), row))
        return f"{'/'.join(rows)} {'w' if self.white else 'b'} - {name(self.ep) if self.ep else '-'} 0 1"

    def is_own(self, piece, white):
        return piece != "" and piece.isupper() == white

    def attacked(self, square, by_white):
        for kind, letters in ((KNIGHT, "N"), (ROOK + BISHOP, "K")):
            for d in kind:
                s = step(square, *d)
                if s >= 0 and self.is_own(self.board[s], by_white) and self.board[s].upper() in letters:
                    return True
        for dx in (-1, 1):
            s = step(square, dx, -1 if by_white else 1)
            if s >= 0 and self.board[s] == ("P" if by_white else "p"):
                return True
        for dirs, letters in ((ROOK, "RQ"), (BISHOP, "BQ")):
            for d in dirs:
                s = step(square, *d)
                while s >= 0 and not self.board[s]:
                    s = step(s, *d)
                if s >= 0 and self.is_own(self.board[s], by_white) and self.board[s].upper() in letters:
                    return True
        return False

    def in_check(self, white):
        return self.attacked(self.board.index("K" if white else "k"), not white)

    def play(self, move):
        origin, target, promotion, ep = move
        board = self.board[:]
        piece = board[origin]
        board[origin] = ""
        board[target] = (promotion if self.white else promotion.lower()) if promotion else piece
        if ep:
            board[target - 8 if self.white else target + 8] = ""
        return Position(board, not self.white)

    def after(self, move):
        """Like play, with the en passant square"""
        child = self.play(move)
        if self.board[move[0]] in "Pp" and abs(move[1] - move[0]) == 16:
            child.set_ep((move[0] + move[1]) // 2)
        return child

    def moves(self):
        """Legal moves: (origin, target, promotion or "", en passant)"""
        found = []
        for s, piece in enumerate(self.board):
            if not self.is_own(piece, self.white):
                continue
            kind = piece.upper()
            if kind == "P":
                up = 1 if self.white else -1
                targets = []
                one = step(s, 0, up)
                if not self.board[one]:
                    targets.append((one, False))
                    if s // 8 == (1 if self.white else 6) and not self.board[one + 8 * up]:
                        targets.append((one + 8 * up, False))
                for dx in (-1, 1):
                    t = step(s, dx, up)
                    if t >= 0 and self.is_own(self.board[t], not self.white):
                        targets.append((t, False))
                    elif t > 0 and t == self.ep:
                        targets.append((t, True))
                for t, ep in targets:
                    found += [(s, t, p, ep) for p in ("QRBN" if t // 8 in (0, 7) else [""])]
                continue
            for d in STEPS[kind]:
                t = step(s, *d)
                while t >= 0 and not self.is_own(self.board[t], self.white):
                    found.append((s, t, "", False))
                    if self.board[t] or kind in "KN":
                        break
                    t = step(t, *d)
        return [m for m in found if not self.play(m).in_check(self.white)]

    def is_reset(self, move):
        return self.board[move[0]] in "Pp" or self.board[move[1]] != ""

    def san(self, move, moves, child):
        origin, target, promotion, ep = move
        kind = self.board[origin].upper()
        takes = "x" if self.board[target] or ep else ""
        if kind == "P":
            text = (name(origin)[0] + "x" if takes else "") + name(target) + ("=" + promotion if promotion else "")
        else:
            others = [m[0] for m in moves if m[1] == target and m[0] != origin and self.board[m[0]] == self.board[origin]]
            origin_name = ""
            if others:
                if all(o % 8 != origin % 8 for o in others):
                    origin_name = name(origin)[0]
                elif all(o // 8 != origin // 8 for o in others):
                    origin_name = name(origin)[1]
                else:
                    origin_name = name(origin)
            text = kind + origin_name + takes + name(target)
        if child.in_check(child.white):
            text += "+" if child.moves() else "#"
        return text


class CPosition(ctypes.Structure):
    _fields_ = [(f, ctypes.c_uint64) for f in ("white", "black", "kings", "queens", "rooks", "bishops", "knights", "pawns")] \
        + [(f, ctypes.c_int) for f in ("black_to_play", "ep_square", "castling")]


class Tables:
    def __init__(self, library, folders, stats):
        self.lib = ctypes.CDLL(str(library))
        self.lib.rmob_init.argtypes = [ctypes.c_char_p]
        pointers = [ctypes.POINTER(ctypes.c_int)] * 2
        self.lib.rmob_probe_dto.argtypes = [ctypes.POINTER(CPosition)] + pointers
        self.lib.rmob_probe_seasoned.argtypes = [ctypes.POINTER(CPosition), ctypes.c_int] + pointers
        self.men = self.lib.rmob_init(folders.encode())
        if not self.men:
            raise OSError(f"no table found in {folders}")
        self.stats = json.loads(stats.read_text()) if stats.exists() else {}

    def probe(self, pos, accrual):
        """Score and distance, or None"""
        c = CPosition(black_to_play=not pos.white, ep_square=pos.ep)
        for s, piece in enumerate(pos.board):
            if piece:
                fields = ("white" if piece.isupper() else "black",
                          {"K": "kings", "Q": "queens", "R": "rooks", "B": "bishops", "N": "knights", "P": "pawns"}[piece.upper()])
                for f in fields:
                    setattr(c, f, getattr(c, f) | 1 << s)
        score, distance = ctypes.c_int(), ctypes.c_int()
        if accrual:
            found = self.lib.rmob_probe_seasoned(c, accrual, score, distance)
        else:
            found = self.lib.rmob_probe_dto(c, score, distance)
        return (score.value, distance.value) if found else None

    def analyse(self, pos, accrual):
        """accrual: before this position is reached, from the point of view of the side to play"""
        men = sum(p != "" for p in pos.board)
        if men > 8:  # not worth looking for the moves
            return {"error": f"The tables have up to {self.men} men, and this position has {men}", "moves": []}
        moves = pos.moves()
        check = pos.in_check(pos.white)
        if pos.ep:
            accrual = 0  # the last move was a reset
        count = sum(not m[3] for m in moves)  # as in the tables, without en passant
        conceded = 127 - 2 * count - (not check)
        now = -conceded if moves and 0 < count < 64 and conceded > abs(accrual) else accrual
        answer = {"fen": pos.fen(), "white": pos.white, "men": men, "check": check, "mobility": count, "accrual": accrual,
                  "now": now, "table": table_name(pos.board), "moves": [], "covered": False}
        if men > self.men:
            answer["error"] = f"The tables have up to {self.men} men, and this position has {men}"
            return answer
        result = self.probe(pos, accrual)
        if result is None:
            answer["error"] = "There is no table for this position"
            return answer
        answer.update(covered=True, score=result[0], dto=result[1], over=not moves)
        for m in moves:
            child, reset = pos.after(m), pos.is_reset(m) or m[3]
            result = self.probe(child, 0 if reset else -now)
            row = {"san": pos.san(m, moves, child), "from": name(m[0]), "to": name(m[1]), "promotion": m[2],
                   "fen": child.fen(), "reset": reset, "accrual": 0 if reset else -now, "score": None}
            if result:
                # Distances are in moves of the side which benefits, and 0 if the outcome is the accrual, already there
                score, distance = -result[0], result[1]
                held = not reset and score == now
                row.update(score=score, held=held, dto=0 if held else distance + (score > 0))
            answer["moves"].append(row)

        def rank(row):
            if row["score"] is None:
                return (1, 0, 0)
            if row["score"] == now:  # keeping the accrual comes before earning it again after a reset
                return (0, -now, -1 if row["held"] else row["dto"])
            return (0, -row["score"], row["dto"] if row["score"] > now else -row["dto"])
        answer["moves"].sort(key=rank)
        return answer

    def line(self, pos, accrual):
        """Best play until the outcome is there"""
        moves = []
        while len(moves) < MAX_LINE:
            a = self.analyse(pos, accrual)
            if not a["moves"] or a["moves"][0]["score"] is None or a["moves"][0]["held"] or a["score"] == 0:
                break
            best = a["moves"][0]
            moves.append({k: best[k] for k in ("san", "from", "to", "fen", "accrual")})
            pos, accrual = Position.parse(best["fen"]), best["accrual"]
        return moves


def table_name(board):
    """Material in the order used by the tables, for instance KQPvKR"""
    sides = ["".join(k for k in "KQRBNP" for p in board if p == (k if white else k.lower())) for white in (True, False)]
    sides.sort(key=lambda s: (-len(s), ["KQRBNP".index(c) for c in s]))
    return "v".join(sides)


def table_order(table):
    return (len(table), ["KQRBNPv".index(c) for c in table])
