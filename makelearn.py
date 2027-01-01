#!/usr/bin/env python3
"""Makes learn.json, the lines shown on the page /learn, from the tables: python3 makelearn.py > learn.json

The comments are written for a given line. It stops if the tables don't give that line any more.
"""
import json
import os
import sys

import server
import tables

# Accruals are from White's side: 3 means that White has secured G3.0, -3 that it has conceded it.
# One comment for the position, then one for each move. A move with ! is not the best one, it is played to show why.
# With ... at the end, the line stops there instead of going on to the result.
LINES = {
    "kings": ("8/8/5k2/8/8/2K5/8/8 w", None, "Kd4 Kg6 Ke4 Kg7 Ke5 Kf7 Kf5", [
        "Bare kings, and it is White's turn. The kings are close enough for White to take the diagonal opposition.",
        "Diagonal opposition: the kings are on the same diagonal, with one square between them, and Black has to move.",
        "Whatever Black plays, White can keep the opposition or face the black king.",
        "Diagonal opposition again.",
        "Black goes back, but the edge is near.",
        "And again. Now a move to the edge would cost Black even more.",
        "Black has to let the kings face each other.",
        "The kings face each other: White takes 3 squares away, and Black has 5 legal moves. G5.5."]),
    "apart": ("8/5k2/8/8/8/2K5/8/8 w", None, "Kd3! Ke7! Kc3! Kf7!", [
        "One step further apart. White has 8 legal moves, so it concedes G8.5, and nobody can do better by force: this is already the result.",
        "White keeps its distance. Coming closer with Kc4 or Kd4 would be a mistake.",
        "Black has to be just as careful, and keeps its distance too.",
        "And so on.",
        "The same position again. Black also had 8 legal moves each time, but that only equals the G8.5 which White conceded first."]),
    "apart-w": ("8/5k2/8/8/8/2K5/8/8 w", None, "Kd4! Kf6 Kc4 Ke6 Kb4 Kd6 Kb3 Kd5 Kb2 Kd4 Kc2 Kc4", [
        "What if White comes closer?",
        "A mistake: now Black is the one who can take the diagonal opposition.",
        "Diagonal opposition, and White has to move.",
        "White gives way.",
        "Black keeps the opposition.",
        "White gives way again.",
        "The opposition once more.",
        "White is getting near the edge.",
        "Black follows.",
        "Going to the a-file would be even worse.",
        "The last diagonal opposition.",
        "White has to let the kings face each other.",
        "White has 5 legal moves: Black gets G5.5 instead of G8.5."]),
    "apart-b": ("8/5k2/8/8/8/2K5/8/8 w", None, "Kd3! Kf6! Kd4 Kg6 Ke4 Kg7 Ke5 Kf7 Kf5", [
        "What if Black comes closer?",
        "White keeps its distance.",
        "A mistake: Black had to keep its distance too, with Ke7 or Kg7.",
        "White takes the diagonal opposition.",
        "From here, it is the same as with the kings close to each other.",
        "The opposition again.",
        "Black goes back.",
        "And again.",
        "Black has to let the kings face each other.",
        "Black has 5 legal moves: White gets G5.5, although it was about to concede G8.5."]),
    "mate": ("7k/8/5K2/8/8/8/8/R7 w", None, "Kg6 Kg8 Ra8#", [
        "White has a rook, so it can go all the way: a mate is G0.0, the best result there is.",
        "Black has a single legal move left and is not in check: that is G1.5.",
        "Black had no choice.",
        "Mate: no legal move, in check. G0.0."]),
    "stalemate": ("7k/8/5K2/8/8/8/1B6/8 w", None, "Kg6+ Kg8 Bg7", [
        "A bishop alone can't mate. But a stalemate is worth almost as much, and White can force one here.",
        "Discovered check. Black has one legal move and is in check: G1.0. White has already secured that, and can do better.",
        "The only move.",
        "Stalemate: no legal move, not in check. G0.5."]),
    "bishop": ("1k5B/8/8/4K3/8/8/8/8 w", None, "Kd6 Kb7 Bd4 Ka6 Kc6", [
        "Same material, but here Black can avoid the stalemate. White plays for the next best thing.",
        "The king comes closer. Black has 4 legal moves: G4.5.",
        "The only move: anywhere else, White would force a stalemate.",
        "The bishop takes away a7 and b6.",
        "Again the only move which avoids a stalemate.",
        "Only a5 is left: G1.5. White can never do better by force, so this is the result."]),
    "knight": ("5N2/1k6/4K3/8/8/8/8/8 w", None, "Kd5 Kb6 Ne6 Kb5 Nc5", [
        "A knight controls fewer squares. From most positions, the best it can force is G3.5.",
        "The king comes closer: 7 legal moves, G7.5.",
        "The only move: anywhere else, White would force G1.5.",
        "5 legal moves: G5.5.",
        "Again the only move.",
        "3 legal moves: G3.5. Black can now escape to the middle of the board, but what White has secured stays."]),
    "pawn": ("8/4k3/8/3KP3/8/8/8/8 w", None, "e6 Ke8 Kd6 Kd8 e7+ Ke8 Ke6", [
        "A pawn with the black king in front of it: the typical draw in normal chess. White can't force a promotion, but it can force a stalemate.",
        "The pawn goes forward. Black has 4 legal moves: G4.5.",
        "Straight back, the only good move. The 3 others let the pawn promote, and lose to a mate.",
        "The king goes next to its pawn. Black has 2 legal moves: G2.5.",
        "Black faces the white king, as the books say. Kf8 would lose to a mate.",
        "A pawn move is a reset, so the G2.5 is gone. But Black now has 2 legal moves and is in check: G2.0.",
        "In front of the pawn again. Kc8 would lose to a mate.",
        "Stalemate: no legal move, not in check. G0.5. In normal chess this saves Black, here it is the second best result for White."]),
    "none": ("8/8/8/8/8/kn1K4/3N4/8 w", None, "Nc4+", [
        "No accrual from earlier moves: White only concedes the G12.5 of its own 12 legal moves. What can it force?",
        "Check, and Black has only 3 legal moves: G3.0. That is the best White can get."]),
    "three": ("8/8/8/8/8/kn1K4/3N4/8 w", -3, "Kc3 Nxd2 Kxd2", [
        "Same position, but Black has already secured G3.0 earlier. Nc4+ would only equal that, and Black would keep its G3.0. White needs something better, or a reset.",
        "White attacks the knight. If Black declines the trade, White gets G2.5 or better, which beats Black's G3.0: see Ka4 and Nc5.",
        "So Black trades. A capture is a reset: its G3.0 is gone.",
        "Bare kings, and Black has 5 legal moves: White ends up with G5.5."]),
    "three-Ka4": ("8/8/8/8/8/kn1K4/3N4/8 w", -3, "Kc3 Ka4! Nxb3", [
        "Same position, but Black has already secured G3.0 earlier.",
        "White attacks the knight. What if Black declines the trade?",
        "Black protects its knight, but it stays where White can take it.",
        "The white king protects the knight, so Black can't take back. Only a3 and b5 are left: G2.5 for White."]),
    "three-Nc5": ("8/8/8/8/8/kn1K4/3N4/8 w", -3, "Kc3 Nc5! Nb1+", [
        "Same position, but Black has already secured G3.0 earlier.",
        "White attacks the knight. What if Black declines the trade?",
        "The knight runs away and keeps the G3.0. But the black king is now alone at the edge.",
        "Check, and only a2 and a4 are left: G2.0 for White, which beats Black's G3.0."]),
    "two": ("8/8/8/8/8/kn1K4/3N4/8 w", -2, "Nxb3 Kxb3", [
        "Now Black has secured G2.0. Kc3 is no longer good enough: Black could decline the trade and keep its G2.0, as White can't beat that by force.",
        "White must reset at once, even though Black is the one who profits.",
        "Bare kings, and White has 5 legal moves: it concedes G5.5. That is much better than conceding G2.0."]),
    "sacrifice": ("8/8/8/8/8/8/8/k2NK3 w", -1, "Kd2 Ka2 Kc3 Kb1 Nb2 Kc1 Kd3 Kb1 Kd2 Kxb2", [
        "White has conceded G1.0, and the knight can't force anything better than that. The way out is to have it captured, as a capture is a reset.",
        "White starts to squeeze the black king.",
        "Black delays. After Kb1 it would have to capture sooner.",
        "Black has only one good move left.",
        "Anywhere else, White would force a stalemate.",
        "The knight is still protected by the king.",
        "Once more the only move which avoids a stalemate.",
        "The king steps away: White now offers its knight.",
        "Taking now would even lose the G5.5 to White. Black steps back.",
        "Now Black must take: any other move lets White force a stalemate.",
        "The knight is gone, and the G1.0 with it. White has 5 legal moves: it concedes only G5.5."]),
    "shuffle": ("8/8/8/8/8/8/8/k2NK3 w", -1, "Kd2 Ka2 Kc3 Kb1 Kd2! Ka2! Kc3! Kb1! Kd2! Ka2! ...", [
        "The same position. This time, White tries to take the longest way.",
        "The same first moves.",
        "Remember this position: kings on d2 and a2.",
        "Black has only one good move: anywhere but b1, White would force a stalemate.",
        "Here White could offer its knight with Nb2, and be done in 3 moves. But it wants the longest way.",
        "So it steps back instead: 5 moves to go again. Black has only one good move, as Ka1 would let White force a stalemate.",
        "Kings on d2 and a2: this is the position we had 4 moves ago.",
        "White does the same again.",
        "Black still has only this move.",
        "And White steps back once more.",
        "The same position for the third time. White can go on like this for ever, and Black can't do anything about it."]),
    "quiet": ("8/8/8/kP6/8/8/8/2K5 w", None, "Kc2 Kxb5 Kb3", [
        "White has 6 legal moves, so it concedes G6.5. The final result, G5.5 for White, is better: White is in a hurry.",
        "White takes the shortest way: Kd2 would take 5 moves instead of 2. This is a quiet move, but it leaves Black with only 4 legal moves. White now has G4.5, which is better than the final result, so the roles switch: White would like to wait, and Black is in a hurry.",
        "Black takes at once: Kb6 would let White delay for 5 more moves. The capture is a reset: the G4.5 is gone, and White, with 8 legal moves, now concedes G8.5. The roles switch again: White is in a hurry.",
        "White takes the shortest way: Kd3 would take 4 moves. Black has 5 legal moves: G5.5, and the game ends."]),
    "switch": ("8/8/K7/3k4/3P4/6P1/8/8 w", 2.5, "Ka7 Kxd4 Kb6 Kd3 Kc6 Ke3 Kd5", [
        "White has secured G2.5, but will lose the d-pawn, and the G2.5 with it. All 6 white moves lead to the same final result, G5.5 for White. The only difference is the time they take: 2 moves with Ka5 or Kb5, 3 with Kb6, Kb7 or g4, and 4 with Ka7.",
        "G5.5 is worse for White than its G2.5, so White delays as long as it can: it steps away, for G5.5 in 4 moves.",
        "Black is the one in a hurry, and takes at once. Kc4 or Ke4 would let White delay for 8 more moves, against 3 this way. The capture is a reset: the G2.5 is gone, and White, with 6 legal moves, now concedes G6.5.",
        "The roles have switched. G5.5 is better for White than G6.5, so White hurries back, for G5.5 in 3 moves. Kb7 would take 6, and Kb8 would take 7.",
        "Now Black delays. Its 7 moves all lead to G5.5: 5 of them would allow it on the next move. Only Kd3 and Ke3 make White take 2 moves.",
        "White still hurries: g4 would take 3 moves, Kb7 or Kc7 would take 6, and this way takes 2.",
        "Black has run out of ways to delay.",
        "White takes the shortest way again: Kd6, Kc7 or Kd7 would take 5 moves. Black has 5 legal moves: G5.5, and the game ends."]),
    # The page /endgames
    "philidor": ("4k3/7R/r7/3KP3/8/8/8/8 w", None, "e6 Kf8 Rf7+", [
        "Black keeps its rook on the 6th rank, so the white king can't go there. White has 19 legal moves for now, but it can force G2.0.",
        "The pawn takes the 6th rank from the white king, and two squares from the black one: d7 and f7. Rh8+ is a threat now.",
        "Black steps away from the check with Kf8. Kd8 is as good. The other 11 moves allow G1.0 or a mate.",
        "Check, with the pawn defending the rook. Black only has Ke8 and Kg8: G2.0."]),
    "philidor-Ra1": ("4k3/7R/r7/3KP3/8/8/8/8 w", None, "e6! Ra1! Rh8+", [
        "Black keeps its rook on the 6th rank, so the white king can't go there. White has 19 legal moves for now, but it can force G2.0.",
        "In normal chess, this is the signal: the white king has lost its shelter on e6, and the black rook goes to the far end of the board, to give checks from behind.",
        "The move of the books, and a mistake here. The black king is still on e8, and the checks come one move too late.",
        "Ke7 is the only legal move: G1.0 instead of G2.0. The game is still a draw in normal chess."]),
    "corner": ("1k6/7R/1K6/8/5b2/8/8/8 b", None, "Kc8 Rh8+", [
        "The black king can reach a8, the safe corner for a dark-squared bishop, in one move. In normal chess, going there or leaving with Kc8 both hold the draw. The other moves are all with the bishop, and most of them lose.",
        "Away from the safe corner, and the only move which holds White to G1.0. Be3+, Be5 and Ka8 concede G0.5, and the 8 other moves lose to a mate.",
        "Kd7 is the only legal move: G1.0. But the king gets out to the centre, and avoids the stalemate."]),
    "corner-Ka8": ("1k6/7R/1K6/8/5b2/8/8/8 b", None, "Ka8! Rh8+! Bb8! Rg8!", [
        "The black king can reach a8, the safe corner for a dark-squared bishop, in one move. In normal chess, going there or leaving with Kc8 both hold the draw. The other moves are all with the bishop, and most of them lose.",
        "The move of the books, and a mistake here.",
        "Black has a single legal move, so White already has G1.0. And there is more to come.",
        "The bishop has to block the check, and it is pinned.",
        "The rook makes a waiting move along the 8th rank, and keeps the pin. Black has no legal move: this stalemate is what saves it in normal chess. Here it is G0.5, the next best thing to a mate."]),
    # The page /puzzles
    "kb-stale": ("2b5/8/8/6R1/8/8/8/k2K4 w", None, "Kc2 Be6 Ra5+ Ba2 Kc1", [
        "Rook against bishop, a draw in normal chess. White can't force a mate, but a stalemate is the second best result.",
        "The king shuts Black in the corner, and threatens mate with Ra5+.",
        "The only defence: the bishop gets ready to block on a2. The 7 other moves lose to a mate in 1 or 2 moves.",
        "The check comes anyway.",
        "The only legal move, and the bishop is pinned now.",
        "White just waits, and Black can't move: its bishop is pinned, and its king has no square left. Stalemate: G0.5. Kc1 and any rook move along the a-file which keeps the pin are equally good."]),
    "kb-1": ("R7/8/8/8/8/8/8/1K2kb2 w", None, "Kc2 Kf2 Rf8+ Ke2 Re8+", [
        "Rook against bishop again, and a draw in normal chess. The black king is on the edge, next to its own bishop.",
        "The king comes closer first, and takes d1 and d2 away. Any other move only gets G4.0 or worse.",
        "Kf2, Ke2, Bg2, Be2 and Bb5 all hold White to G2.0. The 4 other moves are worse.",
        "First check: the black king must not get away to the kingside. Black has 6 legal moves: G6.0.",
        "Ke1 is as good. The 4 other moves allow G1.0 or a mate.",
        "Second check. The white king holds d1, d2 and d3, and the bishop blocks f1: only f2 and f3 are left, G2.0."]),
    "kn-1": ("8/3R4/8/7k/8/8/3K2n1/8 w", None, "Rg7 Nf4 Ke3 Ng6 Rh7+", [
        "Rook against knight, a draw in normal chess. The black king is on the edge, and its knight is nearly out of moves.",
        "The rook takes the g-file away from the king, and attacks the knight. Any other move only gets G3.0 or worse.",
        "Nh4 would allow G1.0, and the 4 other moves lose to a mate.",
        "The king attacks the knight again.",
        "Back to its king. The other moves allow G1.0 or a mate.",
        "Now the check gets the G2.0."]),
    "kn-2": ("6R1/8/8/8/8/8/1K1n4/4k3 w", None, "Kc3 Ne4+ Kd4 Nf2 Rg1+", [
        "Rook against knight again, and a draw in normal chess. The knight protects its king for now.",
        "The king attacks the knight. Any other move only gets G3.0 or worse.",
        "Nf1 and Nf3 would allow G1.0, and the 7 other moves lose to a mate.",
        "Out of the check, and the king attacks the knight again.",
        "The only good square. Nd2 would allow G1.0, and the 11 other moves lose to a mate.",
        "The knight is next to its king, but it can't block the check, and it takes f2 away. Only Kd2 and Ke2 are left: G2.0."]),
    "kn-3": ("8/8/7n/8/8/4R3/1K6/3k4 w", None, "Kc3 Ng4 Rg3 Nf2 Rg1+", [
        "The knight is far from its king, but this is still a draw in normal chess. White can do better than in the two puzzles before.",
        "The king takes c2 and d2 away. Any other move only gets G2.0 or worse.",
        "Nf5 is as good. The 3 other moves lose to a mate.",
        "The rook attacks the knight and gets ready for a check on the first rank.",
        "The knight comes back to its king. The 8 other moves lose to a mate.",
        "Check. The knight can't block it, and only Ke2 is left: G1.0."]),
    "march": ("8/8/2k1P3/8/5K2/7R/8/4r3 w", None, "Kf5 Kd6 Rd3+ Ke7 Rd7+", [
        "The black rook attacks the pawn from behind, and the black king is one step away. In normal chess this is a draw. White can force G2.0 in 3 moves.",
        "The king goes next to its pawn. It protects it, and takes f6 away from the black king. Any other move only gets G5.0 or worse.",
        "The only move: the 18 others lose to a mate.",
        "First check. Black has 4 legal moves: G4.0.",
        "Back in front of the pawn. The 3 other moves lose to a mate.",
        "Second check. The pawn protects the rook, the white king holds f6, and only e8 and f8 are left: G2.0. The pattern is worth remembering: king next to its pawn, then two checks, the second one protected by the pawn."]),
    "march-2": ("8/8/3r4/R2P4/5k2/1K6/8/8 w", None, "Kc4 Ke5 Ra8 Rd7 Re8+ Kd6 Re6+", [
        "The black rook is in front of the pawn this time. Again a draw in normal chess. White can force G1.0 in 4 moves.",
        "The king goes next to its pawn. Any other move only gets G4.0 or worse.",
        "The black king comes back just in time. The 17 other moves lose to a mate.",
        "The rook goes to the last rank, to give a check from behind on e8.",
        "The only move once more: the 13 others lose to a mate.",
        "First check.",
        "In front of the pawn. The 4 other moves lose to a mate.",
        "Second check, and the pawn protects the rook again. This time d7 is taken by Black's own rook. Only Kc7 is left: G1.0."]),
    "gift": ("2K5/8/Pk6/8/8/8/4R3/1r6 w", None, "a7 Rf1 Rb2+ Kxa7 Ra2+", [
        "The pawn is attacked, and this is a draw in normal chess. White can force G1.0 in 3 moves.",
        "White gives its last pawn away, as a bait. Any other move only gets G4.0 or worse.",
        "Black gets ready to answer a8=Q with Rf8+, which wins the queen. (Kxa7 is worse: it concedes G1.0 in 1 move, after Ra2+.)",
        "So White doesn't promote. The check leaves 5 legal moves, and 4 of them lose to a mate.",
        "The only good one: Black has to take the pawn, and its king is on the edge.",
        "The white king holds b7 and b8, the rook holds the a-file, and only Kb6 is left: G1.0."]),
    "gift-take": ("2K5/8/Pk6/8/8/8/4R3/1r6 w", None, "a7 Kxa7! Ra2+", [
        "The pawn is attacked, and this is a draw in normal chess. White can force G1.0 in 3 moves.",
        "White gives its last pawn away, as a bait. Any other move only gets G4.0 or worse.",
        "What if Black takes at once? It goes to the edge by itself.",
        "The white king holds b7 and b8, the rook holds the a-file, and only Kb6 is left: G1.0, one move sooner."]),}

# Lines where the reader looks for the moves of the side which starts: all the choices are saved there, with their results
PUZZLES = {"kb-stale", "kb-1", "kn-1", "kn-2", "kn-3", "march", "march-2", "gift"}


def g_of(score):
    return (127 - abs(score)) / 2


def value(score, white):
    """From White's side, as [1 or -1, G], or None"""
    return [1 if (score > 0) == white else -1, g_of(score)] if score else None


def answer(base, move):
    """The best answer to a move, or "" after a mate or a stalemate"""
    moves = base.analyse(tables.Position.parse(move["fen"]), move["accrual"])["moves"]
    return moves[0]["san"] if moves else ""


def make(base, name, fen, accrual, expected, comments):
    pos = tables.Position.parse(fen)
    acc = 0 if accrual is None else int((1 if accrual > 0 else -1) * (127 - 2 * abs(accrual)))
    moves, at, at_acc = [], pos, acc
    stops = expected.endswith(" ...")
    forced = expected.removesuffix(" ...").split()
    for i in range(max((i + 1 for i, s in enumerate(forced) if s.endswith("!")), default=0)):
        m = next(m for m in base.analyse(at, at_acc)["moves"] if m["san"] == forced[i].rstrip("!"))
        moves.append(m)
        at, at_acc = tables.Position.parse(m["fen"]), m["accrual"]
    if not stops:
        moves += base.line(at, at_acc)
    sans = [m["san"] for m in moves]
    if " ".join(sans) != " ".join(forced).replace("!", "") or len(comments) != len(sans) + 1:
        sys.exit(f"{name}: the line is now {' '.join(sans)}")
    plies = []
    for i, comment in enumerate(comments):
        if i:
            pos, acc = tables.Position.parse(moves[i - 1]["fen"]), moves[i - 1]["accrual"]
        a = base.analyse(pos, acc)
        now = a["now"] if a["moves"] else a["score"]     # a mate or a stalemate is there as well
        last = i == len(sans)
        if last and not stops and now != a["score"] or not last and now == a["score"] and "!" not in expected:
            sys.exit(f"{name}: the result is not there at the end, or there before")
        ply = {"fen": pos.fen(), "n": a["mobility"], "check": a["check"], "now": value(now, pos.white),
               "final": value(a["score"], pos.white), "in": a["dto"], "text": comment,
               "to": sorted({m["to"] for m in a["moves"]})}
        if i:
            ply["before"] = value(acc, pos.white)                  # the accrual to open this position with in the tablebase
        if name in PUZZLES and not last and i % 2 == 0:
            ply["tries"] = [[m["from"], m["to"], m["san"], value(m["score"], pos.white), m["score"] == a["score"], answer(base, m)] for m in a["moves"] if m["promotion"] in ("", "Q")]
            best = [m for m in a["moves"] if (m["score"], m["dto"]) == (a["score"], a["dto"])]
            if len(best) > 1 and i == len(sans) - 1:               # the last move: all the best ones are right
                ply["ends"] = {m["san"]: m["fen"] for m in best}
            elif len(best) != 1:
                sys.exit(f"{name}: more than one best move after {i} half-moves")
        if i:
            ply.update({k: moves[i - 1][k] for k in ("san", "from")}, dest=moves[i - 1]["to"])
        if not last or stops:                                      # who wants a change: the one for whom the final result is better than the accrual
            ply["hurry"] = "w" if (a["score"] > now) == pos.white else "b"
        plies.append(ply)
    return {"accrual": ("-" if accrual < 0 else "") + f"G{abs(accrual):.1f}" if accrual else "", "plies": plies}


if __name__ == "__main__":
    base = tables.Tables(server.LIBRARY, os.environ.get("RMOB_PATH", server.FOLDERS), server.HERE / "stats.json")
    print(json.dumps({k: make(base, k, *v) for k, v in LINES.items()}, separators=(",", ":")))
