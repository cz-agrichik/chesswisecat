#!/usr/bin/env python3
"""tools/maia_level.py — what level does a game look like? Maia-3 (the model behind «Игры с Майей») says, for each
player, which rating makes their actual moves the most likely ones.

How: for every move of a player Maia gives the share of players of rating E who would make it here; the level is
the E under which the player's moves together are the most likely (maximum likelihood over 600…2600, Lichess
blitz scale, as the model was trained). The opponent's level matters too (people play differently against
stronger players), so it is done twice: first both sides at the same E, then each side against the other's estimate.
One game gives a rough answer (usually ±200; Maia guessing herself — the best case); several games of the same
player in one file are added up — then it is sharper.

    pip install onnxruntime chess numpy
    python tools/maia_level.py game.pgn [more.pgn …] [--skip 8] [--step 100] [--brief]

By default, for each game: the running estimate (after every move — what the moves so far say about each player;
the opponent's level is taken from the whole game), then for each player the verdict, the likelihood by level and
the moves least like that level. --brief — only the verdicts.

The model (maia3_5m.onnx, ≈ 22 MB) is downloaded on the first run into tools/.cache/ (from jsDelivr — the same file
the site uses, the maia3-js@0.2.0 npm package; if that fails — from Hugging Face). Licences: vendor/README.md
(the model — AGPL-3.0, CSSLab, University of Toronto). The encoding is a port of maia3-js (encoding.js, moves.js,
index.js): the board mirrored to White to move, 8 positions of history, 4352 moves.
"""
import argparse
import hashlib
import math
import os
import sys
import urllib.request

try:
    import numpy as np
    import onnxruntime as ort
    import chess
    import chess.pgn
except ImportError as e:  # pragma: no cover
    sys.exit(f"Не хватает пакета ({e.name}). Поставьте: pip install onnxruntime chess numpy")

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache")
MODEL = os.path.join(CACHE, "maia3_5m.onnx")
SOURCES = [  # (url, sha256 or None)
    ("https://cdn.jsdelivr.net/npm/maia3-js@0.2.0/models/maia3_5m.onnx",
     "f7bd01b3e41dceb5e93eb9f4c61e9c4db8b35411effd1d8c984b006cd74bb804"),
    ("https://huggingface.co/cemoss17/maia3-onnx/resolve/main/maia3_5m.onnx", None),
]
HISTORY = 8


# ---------------------------------------------------------------- the model
def get_model(path):
    if path:
        return path
    if os.path.exists(MODEL):
        return MODEL
    os.makedirs(CACHE, exist_ok=True)
    for url, sha in SOURCES:
        try:
            print(f"Скачиваю модель Maia-3 (≈ 22 МБ): {url}", file=sys.stderr)
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
            if sha and hashlib.sha256(data).hexdigest() != sha:
                raise ValueError("не та контрольная сумма")
            with open(MODEL + ".part", "wb") as f:
                f.write(data)
            os.replace(MODEL + ".part", MODEL)
            return MODEL
        except Exception as e:  # noqa: BLE001 — try the next source
            print(f"  не вышло: {e}", file=sys.stderr)
    sys.exit("Не удалось скачать модель. Можно положить maia3_5m.onnx самому и указать --model путь.")


# ------------------------------------------------- the encoding (maia3-js port)
def all_moves():
    """The 4352 moves of the model: from*64+to (a1=0 … h8=63), then white promotions a7→a8 … h7→h8 (q, r, b, n)."""
    files = "abcdefgh"
    out = [chess.square_name(f) + chess.square_name(t) for f in range(64) for t in range(64)]
    out += [f"{files[f]}7{files[t]}8{p}" for f in range(8) for t in range(8) for p in "qrbn"]
    return out


MOVE_INDEX = {m: i for i, m in enumerate(all_moves())}


def tokenize(board):
    """(64, 12): one-hot pieces [P N B R Q K] white then black, the board mirrored when Black is to move."""
    b = board.mirror() if board.turn == chess.BLACK else board
    t = np.zeros((64, 12), dtype=np.float32)
    for sq, piece in b.piece_map().items():
        t[sq, piece.piece_type - 1 + (0 if piece.color == chess.WHITE else 6)] = 1.0
    return t


def tokens_for(history):
    """(64, 96) from the last 8 positions (oldest first, the current last), left-padded with the earliest."""
    boards = history[-HISTORY:]
    per = [tokenize(b) for b in boards]
    slots = [per[0]] * (HISTORY - len(per)) + per
    return np.concatenate(slots, axis=1)


def mirror_uci(uci):
    flip = lambda s: s[0] + str(9 - int(s[1]))  # noqa: E731
    return flip(uci[0:2]) + flip(uci[2:4]) + uci[4:]


def legal_index(board, move):
    """The model's indices of the legal moves here, and the position of `move` among them."""
    mirrored = board.turn == chess.BLACK
    ucis = [m.uci() for m in board.legal_moves]
    idx = [MOVE_INDEX[mirror_uci(u) if mirrored else u] for u in ucis]
    return ucis, np.array(idx), ucis.index(move.uci())


# ---------------------------------------------------------------- one game
class Game:
    def __init__(self, game):
        self.headers = game.headers
        board = game.board()
        history = [board.copy(stack=False)]
        self.plies = []  # (ply, colour, tokens, legal indices, k of the move, legal ucis, san, the board before)
        for ply, move in enumerate(game.mainline_moves()):
            ucis, idx, k = legal_index(board, move)
            self.plies.append((ply, board.turn, tokens_for(history), idx, k, ucis, board.san(move), board.copy(stack=False)))
            board.push(move)
            history.append(board.copy(stack=False))
        self.result = game.headers.get("Result", "*")

    def name(self, colour):
        return self.headers.get("White" if colour == chess.WHITE else "Black", "?")

    def elo(self, colour):
        return self.headers.get("WhiteElo" if colour == chess.WHITE else "BlackElo", "")


def log_probs(session, plies, self_elo, oppo_elo):
    """log P(the move played) for each ply under ratings (self, oppo); and the probabilities of all legal moves."""
    if not plies:
        return [], []
    tokens = np.stack([p[2] for p in plies])
    n = len(plies)
    out = session.run(["logits_move"], {
        "tokens": tokens,
        "self_elo": np.full(n, self_elo, dtype=np.int64),
        "oppo_elo": np.full(n, oppo_elo, dtype=np.int64),
    })[0]
    lps, probs = [], []
    for row, p in zip(out, plies):
        z = row[p[3]].astype(np.float64)
        z -= z.max()
        pr = np.exp(z)
        pr /= pr.sum()
        probs.append(pr)
        lps.append(math.log(max(pr[p[4]], 1e-9)))
    return lps, probs


def matrix(session, plies, grid, oppo):
    """log P of each ply (rows) under each level of the grid (columns); oppo: a number, or None — the same as self."""
    if not plies:
        return np.zeros((0, len(grid)))
    return np.array([log_probs(session, plies, e, e if oppo is None else oppo)[0] for e in grid]).T


def moves_word(n):
    """«ход / хода / ходов» for n."""
    if n % 10 == 1 and n % 100 != 11:
        return "ход"
    return "хода" if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14 else "ходов"


def verdict(grid, ll):
    best = int(np.argmax(ll))
    ok = [g for g, v in zip(grid, ll) if v >= ll[best] - 2.0]  # ≈ 95% for one number
    return grid[best], ok[0], ok[-1]


def bars(grid, ll):
    """The likelihood by level, relative to the best (0): a bar of 3 characters per unit, 30 at the best."""
    top = ll.max()
    rows = []
    for g, v in zip(grid, ll):
        rel = v - top
        rows.append(f"    {g:>5} {'█' * max(0, int(round(30 + rel * 3))):<30} {rel:6.1f}{'  ◀' if rel == 0 else ''}")
    return "\n".join(rows)


# ---------------------------------------------------------------- main
def running(game, sides, mats, grid, skip):
    """The estimate growing move by move: after each move (a pair of half-moves) — each player's level by the moves so far."""
    cum = {c: np.cumsum(mats[c], axis=0) for c in sides}
    counted = [p for p in game.plies if p[0] >= skip]
    if not counted:
        return
    seen = {chess.WHITE: 0, chess.BLACK: 0}
    cell = lambda c: "—" if not seen[c] else "{} ({}–{})".format(*verdict(grid, cum[c][seen[c] - 1]))  # noqa: E731
    print(f"  Оценка по ходу партии (ходы с {skip // 2 + 1}-го; уровень, в скобках — правдоподобный разброс):")
    print(f"    {'ход':>4}  {'белые':<18}{'чёрные'}")
    for k, p in enumerate(counted):
        seen[p[1]] += 1
        if p[1] == chess.BLACK or k == len(counted) - 1:
            print(f"    {p[0] // 2 + 1:>3}.  {cell(chess.WHITE):<18}{cell(chess.BLACK)}")


def main():
    ap = argparse.ArgumentParser(description="На какой уровень похожа партия — по модели Maia-3 (за обоих игроков).")
    ap.add_argument("pgn", nargs="+", help="файлы PGN (в файле может быть несколько партий)")
    ap.add_argument("--skip", type=int, default=8, help="не считать первые N полуходов (дебют выучен, а не придуман; по умолчанию 8)")
    ap.add_argument("--min", type=int, default=600)
    ap.add_argument("--max", type=int, default=2600)
    ap.add_argument("--step", type=int, default=100)
    ap.add_argument("--brief", action="store_true", help="только итог: без нарастающей оценки, кривой по уровням и нетипичных ходов")
    ap.add_argument("--model", help="путь к maia3_5m.onnx (иначе скачается в tools/.cache/)")
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass

    session = ort.InferenceSession(get_model(a.model), providers=["CPUExecutionProvider"])
    grid = list(range(a.min, a.max + 1, a.step))
    totals = {}  # player → [Σ curve, moves, games]

    games = []
    for path in a.pgn:
        with open(path, encoding="utf-8-sig", errors="replace") as f:
            while True:
                g = chess.pgn.read_game(f)
                if g is None:
                    break
                if g.headers.get("Variant", "Standard").lower() not in ("standard", "chess", "from position"):
                    print(f"Пропускаю партию варианта {g.headers.get('Variant')}", file=sys.stderr)
                    continue
                games.append(Game(g))

    for gi, game in enumerate(games, 1):
        print(f"… партия {gi} из {len(games)}", file=sys.stderr)
        sides = {c: [p for p in game.plies if p[1] == c and p[0] >= a.skip] for c in (chess.WHITE, chess.BLACK)}
        # pass 1: both at the same level; pass 2: each against the other's estimate
        first = {c: verdict(grid, matrix(session, sides[c], grid, None).sum(0))[0] for c in sides}
        final, mats = {}, {}
        for c in sides:
            other = first[not c]
            mats[c] = matrix(session, sides[c], grid, other)
            ll = mats[c].sum(0)
            final[c] = (ll, verdict(grid, ll), other)
        n_moves = (len(game.plies) + 1) // 2
        print(f"\nПартия {gi}: {game.name(chess.WHITE)} — {game.name(chess.BLACK)}  {game.result}, {n_moves} {moves_word(n_moves)}")
        if not a.brief:
            running(game, sides, mats, grid, a.skip)
        for c in (chess.WHITE, chess.BLACK):
            ll, (best, lo, hi), other = final[c]
            plies = sides[c]
            side = "белые" if c == chess.WHITE else "чёрные"
            known = f" (в PGN: {game.elo(c)})" if game.elo(c) else ""
            if not plies:
                print(f"  {side:<7} {game.name(c)}: мало ходов для оценки")
                continue
            # how often Maia of that level would have played the same move (her top choice)
            lps, probs = log_probs(session, plies, best, other)
            top = sum(1 for p, pr in zip(plies, probs) if int(np.argmax(pr)) == p[4])
            print(f"  {side:<7} {game.name(c)}{known}: похоже на ≈ {best}  (правдоподобно {lo}–{hi}; ходов {len(plies)}, "
                  f"как сыграла бы Майя {best} — {round(100 * top / len(plies))}%)")
            if not a.brief:
                print(bars(grid, ll))
                # the moves least like that level: not its most common move, the rarest first (up to 3, in game order)
                odd = [i for i in range(len(plies)) if int(np.argmax(probs[i])) != plies[i][4]]
                for i in sorted(sorted(odd, key=lambda i: lps[i])[:3]):
                    p, pr = plies[i], probs[i]
                    j = int(np.argmax(pr))
                    num = f"{p[0] // 2 + 1}{'.' if p[1] == chess.WHITE else '…'}"
                    alt = p[7].san(chess.Move.from_uci(p[5][j]))
                    print(f"    неожиданный ход {num}{p[6]}: так играют {100 * pr[p[4]]:.1f}% игроков {best}; чаще всего — {alt} ({100 * pr[j]:.0f}%)")
            t = totals.setdefault(game.name(c), [np.zeros(len(grid)), 0, 0])
            t[0] += ll
            t[1] += len(plies)
            t[2] += 1

    multi = {k: v for k, v in totals.items() if v[2] > 1}
    if multi:
        print("\nПо всем партиям игрока вместе:")
        for name, (ll, moves, n) in sorted(multi.items(), key=lambda kv: -kv[1][2]):
            best, lo, hi = verdict(grid, ll)
            print(f"  {name}: ≈ {best}  (правдоподобно {lo}–{hi}; партий {n}, ходов {moves})")
    if not games:
        print("В файлах нет партий.")


if __name__ == "__main__":
    main()
