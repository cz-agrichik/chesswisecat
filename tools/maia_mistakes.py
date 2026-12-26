#!/usr/bin/env python3
"""tools/maia_mistakes.py — the mistakes a player of the given level could easily have avoided: the positions of a game
(or of many games) where the chosen player went wrong, while players of that very level would mostly have played well.

How (the same yardstick as «Анализ партии», maia-level.html, docs/MAIA_LEVEL.md):
  1. Stockfish judges every position of the chosen player: the position before the move against the position after
     it — how many of the mover's winning chances the move lost (Win%, as on Lichess), told in centipawns.
  2. For a move of the yellow-green class or worse, Maia-3 says what players of --level play here (the most common
     moves, together --cover of all, 90%), and Stockfish judges each of them. A good answer — two classes better than
     the move played, by the rule (no settings):
       a yellow-green move (loses 31…60)    — a good answer is dark green (loses at most 15);
       a yellow move (61…100)               — light or dark green (at most 30);
       orange, red, dark red (more than 100) — yellow-green or better (at most 60).
  3. The chance to avoid the mistake — the share of the players of this level who play a good answer.
  The themes (the output: these first, each marked; the rest — unclassified): by the good answers of one kind alone
     played by more than --avoid of the level (only those are written); checked in this order, the first that fits:
     «зевок фигуры» — Stockfish's best reply to the move played takes something of ours and wins material, our best
     reply does not win it back; the answer moves exactly the piece taken there;
     «не поставили мат» — the answer mates by force (Stockfish), the move played does not;
     «не воспользовались висячей фигурой» — the answer wins material that stays after the opponent's best reply;
     «простая материальная тактика» — by Stockfish's best moves: the answer takes nothing, the reply takes nothing, our
     next move wins material, the reply does not win it back (for both: not if the move played is such itself);
     «активность фигур (в дебюте)» — the answer moves a piece or a pawn off its initial square, the move played moves
     one that has left its own; «неудачное развитие фигур» — the same answers, the move played off its own too.
  A Lichess study names each chapter by the theme and the move played (the ChapterName tag).
  Stockfish's judgements and Maia's moves are kept in tools/.cache/maia_mistakes.sqlite: the same games again — nothing
  is asked anew.
  4. If that chance is over --avoid (30%) — the position goes to the output: the position, the move played, the good
     answers (all of them, the most common first). If not — it goes to the end of the output too, as «не ошибки на
     нашем уровне» (the level makes that mistake anyway), without themes.

Input — PGN files and/or folders (all *.pgn inside, subfolders too). Whose moves: --player — a name from the PGN (in every
game the colour he played is found by itself; games without him are skipped), and/or --side white / black. The output —
one PGN of positions (FEN; the move played — the main line, with its ?! ? ??; the answers written — variations, the
most common first), by default in the folder it was run from; and the list on screen.

    pip install onnxruntime chess numpy          (and Node.js — for the site's Stockfish; or --stockfish a binary)
    python tools/maia_mistakes.py games/ --player grusiner --level 1500
    python tools/maia_mistakes.py game.pgn --side black --level 1200 --avoid 0.5

The model — as in tools/maia_level.py (downloaded on the first run into tools/.cache/). Stockfish — by default the
site's own build (vendor/stockfish-19.0.2, run by Node.js: the same numbers as the site), several at once (--threads).
"""
import argparse
import hashlib
import json
import math
import os
import shutil
import sqlite3
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

try:
    import numpy as np
    import onnxruntime as ort
    import chess
    import chess.engine
    import chess.pgn
except ImportError as e:  # pragma: no cover
    sys.exit(f"Не хватает пакета ({e.name}). Поставьте: pip install onnxruntime chess numpy")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from maia_level import get_model, legal_index, tokens_for  # noqa: E402 — the same model and encoding

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SITE_SF = os.path.join(ROOT, "vendor", "stockfish-19.0.2", "stockfish-19-lite-single.js")

# ------------------------------------------------- the classes (as src/level/annotate.js)
K = 0.00368208
BOUNDS = [15, 30, 60, 100, 150, 300, math.inf]  # the centipawns each class loses at most (around equality)
NAMES = ["точный ход", "хороший ход", "сомнительный ход", "неточность", "ошибка", "серьёзная ошибка", "зевок"]
MARKS = ["", "", "", "?!", "?", "?", "??"]
NAGS = [None, None, None, 6, 2, 2, 4]  # the same marks as PGN codes: $6 ?!, $2 ?, $4 ??
COLOURS = ["тёмно-зелёный", "светло-зелёный", "жёлто-зелёный", "жёлтый", "оранжевый", "красный", "бордовый"]


def drop_of_cp(cp):
    """Win% points that cp centipawns lose around equality (from +cp/2 to −cp/2)."""
    return 100.0 if cp == math.inf else 100 * math.tanh(K * cp / 4)


def cp_of_drop(d):
    return math.inf if d >= 100 else 4 / K * math.atanh(d / 100)


MAXES = [drop_of_cp(c) for c in BOUNDS]


def class_of(loss):
    return next(k for k, m in enumerate(MAXES) if loss <= m)


def loss_text(loss):
    cp = cp_of_drop(loss)
    return "0" if cp < 0.5 else "−1000+" if cp >= 1000 else f"−{round(cp)}"


def win_pct(ev):
    """White's Win% (0…100) of a judgement: ('cp', n) or ('mate', n, winner)."""
    if ev[0] == "mate":
        return 100.0 if ev[2] == chess.WHITE else 0.0
    cp = max(-1000, min(1000, ev[1]))
    return 50 + 50 * (2 / (1 + math.exp(-K * cp)) - 1)


def loss_of(ref, after, colour):
    """The Win% points a move of `colour` loses: the position before it (ref) against the position after it."""
    return max(0.0, (1 if colour == chess.WHITE else -1) * (win_pct(ref) - win_pct(after)))


def score_text(ev):
    if ev[0] == "mate":
        return "#" if ev[1] == 0 else f"#{'' if ev[2] == chess.WHITE else '−'}{ev[1]}"
    v = ev[1] / 100
    return f"{'+' if v > 0 else '−' if v < 0 else ''}{abs(v):.1f}"


def good_to_of(k):
    """For a move of class k: None — not a mistake; else the most (Win% points) a good answer loses — two classes better:
    a yellow-green move — dark green (≤ 15); a yellow one — light or dark green (≤ 30); orange and worse — yellow-green
    or better (≤ 60)."""
    if k < 2:
        return None
    return MAXES[min(k - 2, 2)]


def colour_words(loss):
    """«оранжевый (−141)» — the colour of the class, as on the site, and what the move loses."""
    return f"{COLOURS[class_of(loss)]} ({loss_text(loss)})"


GOOD_WORDS = {2: "тёмно-зелёные", 3: "светло- и тёмно-зелёные"}  # orange and worse — «жёлто-зелёные и лучше»


def good_words(k):
    """Which answers count as good for a move of class k, in words."""
    return GOOD_WORDS.get(k, "жёлто-зелёные и лучше")


# ------------------------------------------------- the cache on disk: what Stockfish and Maia said, by position
class Store:
    """tools/.cache/maia_mistakes.sqlite: Stockfish's judgements (by engine, depth, time and FEN) and Maia's moves (by
    the position with its history, the levels and the share). A second run over the same games asks nobody again;
    delete the file — all is counted anew."""

    def __init__(self, path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.execute("CREATE TABLE IF NOT EXISTS sf (key TEXT PRIMARY KEY, val TEXT)")
        self.db.execute("CREATE TABLE IF NOT EXISTS maia (key TEXT PRIMARY KEY, val TEXT)")
        self.db.execute("CREATE TABLE IF NOT EXISTS best (key TEXT PRIMARY KEY, val TEXT)")

    def get(self, table, keys):
        out = {}
        keys = list(keys)
        for a in range(0, len(keys), 500):
            part = keys[a:a + 500]
            q = f"SELECT key, val FROM {table} WHERE key IN ({','.join('?' * len(part))})"
            out.update((k, json.loads(v)) for k, v in self.db.execute(q, part))
        return out

    def put(self, table, items):
        self.db.executemany(f"INSERT OR REPLACE INTO {table} VALUES (?, ?)", [(k, json.dumps(v)) for k, v in items])
        self.db.commit()

    def close(self):
        self.db.close()


# ------------------------------------------------- Stockfish: several engines, a cache by position
class Judge:
    """Stockfish judgements of positions (FEN → judgement), up to `n` engines at once."""

    def __init__(self, cmd, n, depth, ms, store):
        self.cmd, self.n, self.store = cmd, n, store
        self.limit = chess.engine.Limit(depth=depth, time=ms / 1000)
        self.prefix = f"{os.path.basename(cmd[-1])}|{depth}|{ms}|"   # the same engine and settings — the same key
        self.engines = []   # started when the first position is not in the cache
        self.free = []
        self.lock = threading.Lock()
        self.ready = threading.Semaphore(n)
        self.cache = {}
        self.best = {}   # FEN → Stockfish's best move there (uci), or None (the game is over)
        self.pool = ThreadPoolExecutor(max_workers=n)

    def _start(self):
        if not self.engines:
            self.engines = [chess.engine.SimpleEngine.popen_uci(self.cmd) for _ in range(self.n)]
            self.free = list(self.engines)

    def _one(self, fen):
        """(the judgement, the best move) of one position."""
        board = chess.Board(fen)
        if board.is_checkmate():
            return ("mate", 0, not board.turn), None
        if board.is_stalemate() or board.is_insufficient_material():
            return ("cp", 0), None
        self.ready.acquire()
        with self.lock:
            eng = self.free.pop()
        try:
            info = eng.analyse(board, self.limit)
        finally:
            with self.lock:
                self.free.append(eng)
            self.ready.release()
        sc = info["score"].white()
        best = info["pv"][0].uci() if info.get("pv") else None
        if sc.is_mate():
            m = sc.mate()
            return ("mate", abs(m), chess.WHITE if m > 0 else chess.BLACK), best
        return ("cp", sc.score()), best

    def judge(self, fens, done=None):
        """Judge all the positions not judged yet (at once, as many as there are engines)."""
        todo = [f for f in dict.fromkeys(fens) if f not in self.cache]
        keys = [self.prefix + f for f in todo]
        saved, best = self.store.get("sf", keys), self.store.get("best", keys)
        for f in todo:
            if self.prefix + f in saved:
                self.cache[f] = tuple(saved[self.prefix + f])
                if self.prefix + f in best:
                    self.best[f] = best[self.prefix + f]
        self._count([f for f in todo if f not in self.cache], done)
        return [self.cache[f] for f in fens]

    def _count(self, todo, done=None):
        """Ask Stockfish about these positions: their judgements and best moves — into the caches."""
        if not todo:
            return
        self._start()
        new = []
        for k, (f, (ev, mv)) in enumerate(zip(todo, self.pool.map(self._one, todo)), 1):
            ev = self.cache.setdefault(f, ev)   # a position judged before keeps its judgement: only the best move is added
            self.best[f] = mv
            new.append((self.prefix + f, ev, mv))
            if done:
                done(k, len(todo))
        self.store.put("sf", [(k, ev) for k, ev, _ in new])
        self.store.put("best", [(k, mv) for k, _, mv in new])

    def reply(self, fens):
        """Stockfish's best move in each position (None — the game is over there)."""
        self.judge(fens)
        self._count([f for f in dict.fromkeys(fens) if f not in self.best])   # judged before the best moves were kept
        return [self.best[f] for f in fens]

    def close(self):
        self.pool.shutdown()
        for e in self.engines:
            try:
                e.quit()
            except Exception:  # noqa: BLE001
                pass


def stockfish_cmd(arg):
    if arg and arg != "site":
        path = shutil.which(arg) or arg
        if not os.path.exists(path):
            sys.exit(f"Не нашёл Stockfish: {arg}")
        return [path]
    node = shutil.which("node")
    if not node:
        sys.exit("Для Stockfish сайта нужен Node.js (node в PATH). Или укажите свой: --stockfish путь/к/stockfish")
    return [node, SITE_SF]


# ------------------------------------------------- Maia: the moves expected at the level
def expected(session, items, level, oppo, cover, store, best=None):
    """For each (tokens, legal indices, legal ucis): the most common moves at the level up to `cover` — [(uci, p)]
    (from the cache when this position, with its history, was asked at these levels before). With `best` (Stockfish's
    best move in each position, or None; or a tuple of moves): that move too, with its own share, if the level plays it
    more rarely — else a position where only the best move holds would say «0% find a good move»."""
    best = [() if not b else (b,) if isinstance(b, str) else tuple(x for x in b if x) for b in (best or [None] * len(items))]
    keys = [f"{hashlib.sha1(t.tobytes()).hexdigest()}|{level}|{oppo}|{cover}" + (f"|+{','.join(b)}" if b else "")
            for (t, _, _), b in zip(items, best)]
    saved = store.get("maia", keys)
    todo = [j for j, k in enumerate(keys) if k not in saved]
    for j, lst in zip(todo, _expected(session, [items[j] for j in todo], level, oppo, cover, [best[j] for j in todo])):
        saved[keys[j]] = lst
    if todo:
        store.put("maia", [(keys[j], saved[keys[j]]) for j in todo])
    return [[tuple(x) for x in saved[k]] for k in keys]


def _expected(session, items, level, oppo, cover, best):
    if not items:
        return []
    out = []
    for a in range(0, len(items), 32):
        part = items[a:a + 32]
        n = len(part)
        logits = session.run(["logits_move"], {
            "tokens": np.stack([p[0] for p in part]),
            "self_elo": np.full(n, level, dtype=np.int64),
            "oppo_elo": np.full(n, oppo, dtype=np.int64),
        })[0]
        for row, (_, idx, ucis), bst in zip(logits, part, best[a:a + 32]):
            z = row[idx].astype(np.float64)
            z -= z.max()
            pr = np.exp(z)
            pr /= pr.sum()
            lst, cum = [], 0.0
            for j in np.argsort(-pr):
                if cum >= cover:
                    break
                lst.append((ucis[j], float(pr[j])))
                cum += float(pr[j])
            for e in bst or ():
                if e in ucis and all(u != e for u, _ in lst):
                    lst.append((e, float(pr[ucis.index(e)])))
            out.append(lst)
    return out


# ------------------------------------------------- the games
def pgn_files(paths):
    out = []
    for p in paths:
        if os.path.isdir(p):
            for d, _, files in os.walk(p):
                out += [os.path.join(d, f) for f in sorted(files) if f.lower().endswith(".pgn")]
        elif os.path.exists(p):
            out.append(p)
        else:
            sys.exit(f"Нет такого файла или папки: {p}")
    return sorted(dict.fromkeys(out))


def read_games(files):
    for path in files:
        with open(path, encoding="utf-8-sig", errors="replace") as f:
            while True:
                try:
                    g = chess.pgn.read_game(f)
                except Exception as e:  # noqa: BLE001
                    print(f"  {path}: не прочитал партию ({e})", file=sys.stderr)
                    break
                if g is None:
                    break
                if g.headers.get("Variant", "Standard").lower() not in ("standard", "chess", "from position"):
                    continue
                yield path, g


SIDES = {"white": chess.WHITE, "w": chess.WHITE, "белые": chess.WHITE, "белый": chess.WHITE,
         "black": chess.BLACK, "b": chess.BLACK, "чёрные": chess.BLACK, "черные": chess.BLACK, "чёрный": chess.BLACK, "черный": chess.BLACK}


def colour_of(game, player, side):
    """The colour whose moves we look at in this game, or None — skip it. --player: the colour that player had here
    (not a player of this game — None); --side too: only the games where he had that colour; --side alone: that colour."""
    if player:
        name = player.strip().lower()
        c = chess.WHITE if game.headers.get("White", "").strip().lower() == name else \
            chess.BLACK if game.headers.get("Black", "").strip().lower() == name else None
        return c if c is not None and (side is None or c == side) else None
    return side


def move_no(ply, colour):
    return f"{ply // 2 + 1}{'.' if colour == chess.WHITE else '…'}"


def pct(p):
    return f"{100 * p:.1f}%" if p < 0.1 else f"{round(100 * p)}%"


def avoid_text(p, a):
    """The chance to avoid, in words: with a decimal when it would round to the threshold itself (30.4% — not «30%»)."""
    return f"{100 * p:.1f}%" if round(100 * p) == round(100 * a.avoid) else pct(p)


# ------------------------------------------------- the themes
OPENING_MOVES = 10  # «в дебюте» — the first 10 moves
THEMES = ["Зевок фигуры", "Активность фигур в дебюте", "Активность фигур", "Неудачное развитие фигур",
          "Не воспользовались висячей фигурой", "Простая материальная тактика", "Не поставили мат",
          "Неклассифицированные", "Не ошибки на нашем уровне", "Праздные ошибки"]
# this order in the output; checked: the blunder first, the mate, the material ones, the development ones. «Не ошибки на
# нашем уровне» — not a kind of mistake: Stockfish's mistakes whose good answers players of the level play no more than
# --avoid — no themes. «Праздные ошибки» — after the move still --idle or more (won so much it does not matter): not
# looked at further (no Maia, no themes). (The site's list, src/level/mistakes.js, numbers them otherwise: 8 — the
# blunder, 9 — idle.)
BLUNDER, DEV_OPENING, DEV, BAD_DEV, HANGING, TACTIC, MATE, UNCLASSIFIED, NOT_OURS, IDLE = range(10)
VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
THEME_WORDS = {BLUNDER: "уводящие эту фигуру", DEV_OPENING: "развивающие фигуру", DEV: "развивающие фигуру", BAD_DEV: "развивающие фигуру",
               HANGING: "забирающие висячую фигуру", TACTIC: "ведущие к выигрышу материала",
               MATE: "ставящие мат"}


def mate_in(ev, colour):
    """After our move: in how many of our moves (that one counted) we mate by force — or None."""
    return ev[1] + 1 if ev[0] == "mate" and ev[2] == colour else None


def material(board, colour):
    """The material balance for `colour`: his pieces minus the opponent's (1, 3, 3, 5, 9)."""
    return sum(VALUES[pc.piece_type] * (1 if pc.color == colour else -1) for pc in board.piece_map().values())


def home_squares(board):
    """The squares where the pieces and pawns stand as at the start: each one's — until it moves away."""
    start = chess.Board()
    return {sq for sq in chess.SQUARES if (pc := start.piece_at(sq)) and board.piece_at(sq) == pc}


def after_move(home, board, move):
    """The initial squares still kept after this move: whatever leaves or is taken on a square — gone (castling — the rook's
    too)."""
    gone = {move.from_square, move.to_square}
    if board.is_castling(move):
        rank = chess.square_rank(move.from_square)
        gone.add(chess.square(7 if board.is_kingside_castling(move) else 0, rank))
    return home - gone


def from_home(board, move, home):
    """A piece or a pawn moved off the square it has stood on since the start («развивает фигуру»)."""
    return board.piece_at(move.from_square) is not None and move.from_square in home


def theme_of(board, move, good, home, ply, avoid, grab, tactic, mates, save=frozenset()):
    """The theme of a mistake (an index into THEMES) and the answers to write — the first theme that fits, each by the
    good answers of its kind alone played by more than `avoid` of the level (only those are written), in this order:
    «зевок фигуры» — the answers in `save` (moves of the very piece the opponent's best reply takes); «не поставили мат» — the answers in `mates` (a forced mate, the move played not); «не воспользовались висячей фигурой» — the answers in `grab`; «простая материальная тактика» — the answers in
    `tactic`; «активность фигур (в дебюте)» — the answers off the initial squares, the move played not off its own;
    «неудачное развитие фигур» — the same answers, the move played off its own initial square too (a worse development);
    else — none, all the good answers."""
    def share(lst):
        return sum(g[1] for g in lst)
    for theme, kind in ((BLUNDER, save), (MATE, mates), (HANGING, grab), (TACTIC, tactic)):
        lst = [g for g in good if g[0] in kind]
        if share(lst) > avoid:
            return theme, lst
    dev = [g for g in good if from_home(board, chess.Move.from_uci(g[0]), home)]
    if share(dev) > avoid:
        if not from_home(board, move, home):
            return (DEV_OPENING if ply // 2 + 1 <= OPENING_MOVES else DEV), dev
        return BAD_DEV, dev
    return UNCLASSIFIED, good


def blunder_piece(judge, board, colour, move):
    """A blunder of a piece: the opponent's best reply to the move takes something of ours and is ahead in material than
    before the move, and our best reply then does not win it back (by Stockfish). Then the square that piece stood on
    before the move (the piece the move itself put there — the square it came from), else None."""
    before = material(board, colour)
    b1 = board.copy(stack=False)
    b1.push(move)
    r1 = judge.reply([b1.fen()])[0]
    if r1 is None:
        return None
    m1 = chess.Move.from_uci(r1)
    if not b1.is_capture(m1):
        return None
    taken = m1.to_square if not b1.is_en_passant(m1) else chess.square(chess.square_file(m1.to_square), chess.square_rank(m1.from_square))
    b2 = b1.copy(stack=False)
    b2.push(m1)
    if material(b2, colour) >= before:
        return None
    r2 = judge.reply([b2.fen()])[0]
    if r2 is None:
        return None
    b3 = b2.copy(stack=False)
    b3.push(chess.Move.from_uci(r2))
    if material(b3, colour) >= before:
        return None
    return move.from_square if taken == move.to_square else taken


def grabs(judge, board, colour, ucis):
    """The moves (of `ucis`) that win material which stays after the opponent's best reply (by Stockfish)."""
    before = material(board, colour)
    caps = []
    for uci in ucis:
        b = board.copy(stack=False)
        b.push(chess.Move.from_uci(uci))
        if material(b, colour) > before:
            caps.append((uci, b))
    out = set()
    for (uci, b), rep in zip(caps, judge.reply([b.fen() for _, b in caps])):
        if rep is None:   # mate or stalemate: nothing to reply
            if b.is_checkmate():
                out.add(uci)
            continue
        b.push(chess.Move.from_uci(rep))
        if material(b, colour) > before:
            out.add(uci)
    return out


def tactics(judge, board, colour, ucis):
    """The moves (of `ucis`) of a simple material tactic, by Stockfish's best moves: the move takes nothing, the
    opponent's best reply takes nothing, then our best move wins material — not by taking the very piece that reply has
    moved — and the opponent's best reply does not win it back. {uci: the line, «Nd5 Qd8 Nxc7»}."""
    before = material(board, colour)
    lines = {}
    for uci in ucis:
        b = board.copy(stack=False)
        b.push(chess.Move.from_uci(uci))
        if material(b, colour) == before:
            lines[uci] = (b, [uci])
    for step in range(3):   # the opponent's reply, our next move, the opponent's reply
        live = [(u, b, ms) for u, (b, ms) in lines.items()]
        lines = {}
        for (u, b, ms), rep in zip(live, judge.reply([b.fen() for _, b, _ in live])):
            if rep is None:
                continue   # mate or stalemate on the way — another story
            mv = chess.Move.from_uci(rep)
            if step == 1:   # our winning move must not take the very piece the opponent has just moved: a subtler story
                taken = mv.to_square if not b.is_en_passant(mv) else chess.square(chess.square_file(mv.to_square),
                                                                                 chess.square_rank(mv.from_square))
                if taken == chess.Move.from_uci(ms[-1]).to_square:
                    continue
            b.push(mv)
            m = material(b, colour)
            if (step == 0 and m == before) or (step >= 1 and m > before):
                lines[u] = (b, ms + [rep])
    out = {}
    for u, (_, ms) in lines.items():
        b, sans = board.copy(stack=False), []
        for x in ms[:3]:
            mv = chess.Move.from_uci(x)
            sans.append(b.san(mv))
            b.push(mv)
        out[u] = " ".join(sans)
    return out


def analyse_game(game, colour, a, session, judge):
    """The positions of this game worth keeping: [{ply, board, played, loss, p_played, avoid, good: [(uci, p, ev, loss)]}]."""
    board = game.board()
    history = [board.copy(stack=False)]
    plies = []  # (ply, board before, move, tokens, legal idx, ucis, the initial squares kept)
    home = home_squares(board)
    for ply, move in enumerate(game.mainline_moves()):
        if board.turn == colour and ply >= a.skip:
            ucis, idx, _ = legal_index(board, move)
            plies.append((ply, board.copy(stack=False), move, tokens_for(history), idx, ucis, frozenset(home)))
        home = after_move(home, board, move)
        board.push(move)
        history.append(board.copy(stack=False))
    if not plies:
        return [], 0

    # 1. the moves played: the position before against the position after
    fens = []
    for _, b, m, *_ in plies:
        after = b.copy(stack=False)
        after.push(m)
        fens += [b.fen(), after.fen()]
    evs = judge.judge(fens, lambda k, n: print(f"\r  Stockfish: ходы партии {k}/{n}", end="", file=sys.stderr))
    print(file=sys.stderr)
    bests = judge.reply(fens[0::2])
    # the position is worth no more than its best move shows: where the position after Stockfish's best move is judged
    # worse for us than the position before it, the moves are measured against that one (as the site, mistakes.js)
    refs, kid = [evs[2 * j] for j in range(len(plies))], {}
    for j, p in enumerate(plies):
        bst = bests[j]
        if bst and bst != p[2].uci() and good_to_of(class_of(loss_of(refs[j], evs[2 * j + 1], colour))) is not None:
            b2 = p[1].copy(stack=False)
            b2.push(chess.Move.from_uci(bst))
            kid[j] = b2.fen()
    for j, ev in zip(kid, judge.judge(list(kid.values()))):
        if loss_of(refs[j], ev, colour) > 0:
            refs[j] = ev
    bad, found = [], []
    for j, p in enumerate(plies):
        ref, after = refs[j], evs[2 * j + 1]
        loss = loss_of(ref, after, colour)
        # Stockfish's best move is not a mistake: a «loss» there is only the judgements of two positions apart
        if good_to_of(class_of(loss)) is None or p[2].uci() == bests[j]:
            continue
        if cp_for(after, colour) >= a.idle:   # an idle mistake: still won by so much — nothing more to look at
            found.append(dict(ply=p[0], board=p[1], played=p[2], ref=ref, after=after, loss=loss, p_played=None, avoid=0,
                              theme=IDLE, alts=[], share=0, dev=set(), grab=set(), tactic={}, mates={}, save=set()))
        else:
            bad.append((p, ref, after, loss))
    if not bad:
        return found, len(plies)

    # 2. Maia at the level, 3. Stockfish on the moves expected
    best = judge.reply([p[1].fen() for p, *_ in bad])
    exps = expected(session, [(p[3], p[4], p[5]) for p, *_ in bad], a.level, a.oppo or a.level, a.cover, judge.store, best)
    child = {}
    for (p, *_), lst in zip(bad, exps):
        for uci, _ in lst:
            b = p[1].copy(stack=False)
            b.push(chess.Move.from_uci(uci))
            child[(p[0], uci)] = b.fen()
    judge.judge(list(child.values()), lambda k, n: print(f"\r  Stockfish: ожидаемые ходы {k}/{n}", end="", file=sys.stderr))
    print(file=sys.stderr)

    for (p, ref, after, loss), lst, bst in zip(bad, exps, best):
        ply, b, move = p[0], p[1], p[2]
        good = []
        for uci, q in lst:
            if uci == move.uci():
                continue
            ev = judge.cache[child[(ply, uci)]]
            l2 = loss_of(ref, ev, colour)
            if l2 <= good_to_of(class_of(loss)) or uci == bst:   # Stockfish's best move — always a good answer
                good.append((uci, q, ev, l2))
        avoid = sum(q for _, q, _, _ in good)
        p_played = next((q for u, q in lst if u == move.uci()), None)
        if avoid <= a.avoid:   # a mistake the level makes anyway: kept apart, without themes
            dev = {g[0] for g in good if from_home(b, chess.Move.from_uci(g[0]), p[6])}
            found.append(dict(ply=ply, board=b, played=move, ref=ref, after=after, loss=loss, p_played=p_played,
                              avoid=avoid, theme=NOT_OURS, alts=good, share=avoid, dev=dev, grab=set(), tactic={}, mates={}, save=set()))
        else:
            # «забирает висячую фигуру» — unless the move played has that very property itself: it wins material and keeps
            # it after the opponent's best reply (another capture that loses the material back still counts)
            grab = set() if grabs(judge, b, colour, [move.uci()]) else grabs(judge, b, colour, [g[0] for g in good])
            # the same for the tactic: not if the move played starts one itself
            tactic = {} if tactics(judge, b, colour, [move.uci()]) else \
                tactics(judge, b, colour, [g[0] for g in good if g[0] not in grab])
            # «ставит мат в N» — unless the move played mates by force too
            mates = {} if mate_in(after, colour) else \
                {g[0]: n for g in good if (n := mate_in(g[2], colour))}
            # «спасает фигуру» — a blunder: the good answers moving the very piece the opponent's best reply takes
            sq = blunder_piece(judge, b, colour, move)
            save = {g[0] for g in good if sq is not None and chess.Move.from_uci(g[0]).from_square == sq}
            theme, alts = theme_of(b, move, good, p[6], ply, a.avoid, grab, tactic, mates, save)
            dev = {g[0] for g in good if from_home(b, chess.Move.from_uci(g[0]), p[6])}   # «развивает фигуру»
            found.append(dict(ply=ply, board=b, played=move, ref=ref, after=after, loss=loss, p_played=p_played,
                              avoid=avoid, theme=theme, alts=alts, share=sum(g[1] for g in alts), dev=dev, grab=grab, tactic=tactic, mates=mates, save=save))
    found.sort(key=lambda f: f["ply"])
    return found, len(plies)


def cp_for(ev, colour):
    """A judgement in centipawns for `colour` (a mate for him — +infinity, against him — −infinity)."""
    v = (math.inf if ev[2] == chess.WHITE else -math.inf) if ev[0] == "mate" else ev[1]
    return v if colour == chess.WHITE else -v


# ------------------------------------------------- the output
def labels(f, uci, sep):
    """What an answer does, in words: «развивает фигуру», «забирает висячую фигуру», «выигрывает материал: Nd5 Qd8 Nxc7»."""
    words = (["спасает фигуру"] if uci in f["save"] else []) \
        + (["развивает фигуру"] if uci in f["dev"] else []) + (["забирает висячую фигуру"] if uci in f["grab"] else []) \
        + ([f"выигрывает материал: {f['tactic'][uci]}"] if uci in f["tactic"] else []) \
        + ([f"ставит мат в {f['mates'][uci]}"] if uci in f["mates"] else [])
    return "".join(sep + w for w in words)


def position_pgn(game, colour, f, a):
    """One position as a PGN game: FEN, the move played as the main line, the answers written as variations
    (the most common first), comments."""
    b = f["board"]
    out = chess.pgn.Game()
    out.setup(b)
    H = game.headers
    for tag in ("Event", "Site", "Date", "White", "Black", "WhiteElo", "BlackElo", "TimeControl"):
        if tag in H:
            out.headers[tag] = H[tag]
    out.headers["Result"] = "*"
    out.headers["Round"] = H.get("Round", "?")
    out.headers["GameResult"] = H.get("Result", "*")
    out.headers["GamePly"] = str(f["ply"] + 1)
    out.headers["Player"] = H.get("White" if colour == chess.WHITE else "Black", "?")
    out.headers["MaiaLevel"] = str(a.level)
    out.headers["AvoidChance"] = f"{100 * f['share']:.0f}%"
    out.headers["Theme"] = THEMES[f["theme"]]
    # the chapter's name in a Lichess study — by the kind of mistake (the study takes ChapterName before the players)
    out.headers["ChapterName"] = f"{THEMES[f['theme']]} — {move_no(f['ply'], colour)}{b.san(f['played'])}{MARKS[class_of(f['loss'])]}"
    # the board from the player's side: a Lichess study (orientation «automatic») reads this tag before anything else
    out.headers["Orientation"] = "white" if colour == chess.WHITE else "black"
    out.headers["Annotator"] = "tools/maia_mistakes.py"
    k = class_of(f["loss"])
    played = f"{move_no(f['ply'], colour)}{b.san(f['played'])}{MARKS[k]}"
    seen = f"так сыграли бы {pct(f['p_played'])} игроков {a.level}" if f["p_played"] is not None \
        else f"среди частых ходов игроков {a.level} его нет"
    rule = f"для {COLOURS[k][:-2]}ого хода хорошие ответы — {good_words(k)}"
    if f["theme"] == IDLE:
        cp = cp_for(f["after"], colour)
        text = (f"Праздная ошибка. В партии: {played} — {colour_words(f['loss'])}; но и после него "
                f"{'мат в нашу пользу' if cp == math.inf else f'+{cp / 100:.1f}'} — выиграно так, что это не важно.")
        seen = "праздная ошибка"
    elif f["theme"] == NOT_OURS:
        text = (f"Не ошибка на нашем уровне. В партии: {played} — {colour_words(f['loss'])}; {rule}; "
                + (f"их сыграли бы только {avoid_text(f['share'], a)} игроков {a.level}." if f["alts"] else
                   f"среди частых ходов игроков {a.level} таких нет."))
    elif f["theme"] < UNCLASSIFIED:
        text = (f"Тема: {THEMES[f['theme']].lower()}. В партии: {played} — {colour_words(f['loss'])}; {rule}; "
                f"из них {THEME_WORDS[f['theme']]} сыграли бы {avoid_text(f['share'], a)} игроков {a.level}.")
    else:
        text = (f"В партии: {played} — {colour_words(f['loss'])}; {rule}; их сыграли бы "
                f"{avoid_text(f['share'], a)} игроков {a.level}.")
    if hasattr(out, "comments"):  # python-chess 2: the comments before the first move
        out.comments = [text]
    else:
        out.comment = text
    # the move played in the game — the main line, with its mark; the answers — variations
    out.add_variation(f["played"], nags=[NAGS[k]] if NAGS[k] else [],
                      comment=f"в партии · {colour_words(f['loss'])} · {seen}")
    for uci, q, ev, l2 in f["alts"]:
        out.add_variation(chess.Move.from_uci(uci),
                          comment=f"{colour_words(l2)} · {pct(q)} игроков {a.level}" + labels(f, uci, " · "))
    return out


def default_out(inputs, who, level):
    """Where it was run from: «<the input> - <the player or the side> - <level> - ошибки.pgn»."""
    base = os.path.basename(os.path.normpath(os.path.abspath(inputs[0]))) if len(inputs) == 1 else "партии"
    base = os.path.splitext(base)[0] or "партии"
    safe = "".join(ch if ch.isalnum() or ch in " ._-" else "_" for ch in f"{base} - {who} - {level}")
    return f"{safe} - ошибки.pgn"


HELP_TAIL = """
Классы ходов (как на странице «Анализ партии»; сантипешки — сколько ход теряет, по шансам на победу, как на Lichess):
""" + "\n".join(f"  {NAMES[k]:<17} {COLOURS[k]:<14} {'≤ ' + str(BOUNDS[k]) if BOUNDS[k] < math.inf else '> 300':>6}"
                for k in range(7)) + """

Что ищем (без настроек; хороший ответ — на два класса лучше сыгранного):
  жёлто-зелёный ход (теряет 31…60)         — хороший ответ тёмно-зелёный (не больше 15);
  жёлтый ход (61…100)                      — светло- или тёмно-зелёный (не больше 30);
  оранжевый, красный, бордовый (больше 100) — жёлто-зелёный или лучше (не больше 60);
  и такие хорошие ответы вместе сыграли бы больше --avoid игроков уровня (по умолчанию 30%).

Темы (в файле и на экране — первыми, у каждой позиции тег Theme и «Тема: …» в комментарии). Тема — по хорошим ответам
одного вида (на два класса лучше, как выше): их одних сыграли бы больше --avoid игроков уровня; в файл идут только они.
Проверяются в таком порядке, позиция получает первую подходящую:
  зевок фигуры — лучший ответ соперника на сыгранный ход (по Stockfish) берёт нашу фигуру или пешку и выигрывает
      материал, а наш лучший ход после этого его не отыгрывает; ответ — ход ровно той фигурой, которую там берут
      («спасает фигуру»);
  не поставили мат — ответ ведёт к форсированному мату (по Stockfish, «ставит мат в N»), а сыгранный ход — нет;
  не воспользовались висячей фигурой — ответ выигрывает материал (пешка 1, конь и слон 3, ладья 5, ферзь 9), и перевес
      остаётся после лучшего ответа соперника по Stockfish (если сыгранный ход сам такой — не эта тема);
  простая материальная тактика — по лучшим ходам Stockfish: ответ ничего не берёт, соперник ничего не берёт, наш
      следующий ход выигрывает материал (но не бьёт ту фигуру, которой соперник только что пошёл), соперник его не
      отыгрывает (сыгранный ход сам такой — не эта тема);
  активность фигур в дебюте / активность фигур — ответ ходом фигуры или пешки с её начальной позиции (стоит там с
      начала партии), а сыгран ход фигурой или пешкой, которая уже уходила со своей; в дебюте — первые 10 ходов;
  неудачное развитие фигур — те же развивающие ответы, но и сыгранный ход развивающий (развились не той или не туда).
Праздные ошибки — проверяются раньше всего: после сыгранного хода у нас всё равно --idle и больше (по умолчанию +600
сантипешек, то есть +6 пешек; мат в нашу пользу тоже) — выиграно так, что это не важно; дальше не смотрятся (ни Майи,
ни тем), в файле — последними.
  Остальные — неклассифицированные (все хорошие ответы).
  Не ошибки на нашем уровне (в конце файла, без тем) — ошибки по Stockfish, хорошие ответы на которые сыграли бы не
      больше --avoid игроков уровня: на этом уровне их почти никто не избежал бы.
  Глава в студии Lichess называется по теме и ходу из партии (тег ChapterName): «Активность фигур — 22.Ne4?».

В файле у каждой позиции главная линия — ход из партии (со знаком ?! ? ??), ответы — вариантами, самый частый первым.

Примеры:
  python tools/maia_mistakes.py партия.pgn --side black --level 1200
  python tools/maia_mistakes.py C:\\games --player grusiner --level 1500
  python tools/maia_mistakes.py C:\\games --player grusiner --side white --level 1500 --avoid 0.5

Технические (обычно трогать не нужно):
  --stockfish ПУТЬ  своя программа Stockfish (по умолчанию — сборка сайта через Node.js)
  --threads N       сколько Stockfish сразу (по умолчанию ядер − 1, не больше 4)
  --depth N, --ms N глубина и время на позицию (по умолчанию 14 и 1500, как на сайте)
  --cover ДОЛЯ      ходы Майи: самые частые, вместе такая доля всех (по умолчанию 0.9)
  --model ПУТЬ      maia3_5m.onnx (иначе скачается в tools/.cache/)
  кэш               tools/.cache/maia_mistakes.sqlite — оценки Stockfish и ходы Майи по позициям: второй запуск по тем же
                    партиям ничего не пересчитывает (удалить файл — посчитает заново)
"""


def main():
    ap = argparse.ArgumentParser(
        prog="maia_mistakes.py",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description="Ошибки, которых игрок данного уровня мог легко избежать: позиции, где выбранный игрок ошибся,\n"
                    "а игроки его уровня (по Maia-3) чаще всего сыграли бы хорошо (по Stockfish). На выходе — PGN\n"
                    "с позициями: ход из партии — главной линией (со знаком ?! ? ??), хорошие ответы — вариантами;\n"
                    "и список на экране.",
        epilog=HELP_TAIL, add_help=False)
    ap.add_argument("-h", "--help", action="help", help="эта подсказка")
    ap.add_argument("inputs", nargs="+", metavar="PGN_или_ПАПКА", help="файлы PGN и/или папки (берутся все *.pgn, с подпапками)")
    ap.add_argument("--player", metavar="ИМЯ", help="имя игрока из PGN: в каждой партии берутся его ходы — за белых или за чёрных, "
                                     "как он играл (партии без него пропускаются)")
    ap.add_argument("--side", metavar="ЦВЕТ", help="white / black (белые / чёрные): ходы этого цвета; вместе с --player — только "
                                   "партии, где он играл этим цветом")
    ap.add_argument("--level", type=int, required=True, metavar="ELO", help="уровень игрока (шкала Lichess blitz, 600…2600)")
    ap.add_argument("--oppo", type=int, metavar="ELO", help="уровень соперника для Майи (по умолчанию — тот же, что --level)")
    ap.add_argument("--idle", type=float, default=600, metavar="CP", help="праздная ошибка — если после хода у нас всё равно столько "
                                                         "сантипешек и больше (по умолчанию 600 — +6 пешек): без тем")
    ap.add_argument("--avoid", type=float, default=0.3, metavar="ДОЛЯ", help="ошибка на нашем уровне — если хороший ответ сыграли бы больше этой "
                                                             "доли игроков уровня (по умолчанию 0.3 — больше 30%%); остальные — "
                                                             "в конце файла, «не ошибки на нашем уровне»")
    ap.add_argument("--skip", type=int, default=0, metavar="N", help="не смотреть первые N полуходов партии (по умолчанию 0)")
    ap.add_argument("--out", metavar="ФАЙЛ", help="куда записать PGN (по умолчанию — в папку, откуда запущено: "
                                  "«<вход> - <игрок или цвет> - <уровень> - ошибки.pgn»)")
    # the technical ones — at the end of the help (its last lines), not in the list
    hide = argparse.SUPPRESS
    ap.add_argument("--cover", type=float, default=0.9, help=hide)
    ap.add_argument("--depth", type=int, default=14, help=hide)
    ap.add_argument("--ms", type=int, default=1500, help=hide)
    ap.add_argument("--threads", type=int, default=max(1, min(4, (os.cpu_count() or 2) - 1)), help=hide)
    ap.add_argument("--stockfish", default="site", help=hide)
    ap.add_argument("--model", help=hide)
    ap._positionals.title, ap._optionals.title = "что анализировать", "настройки"
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass
    side = None
    if a.side:
        side = SIDES.get(a.side.strip().lower())
        if side is None:
            sys.exit(f"--side: white или black (белые или чёрные), а не «{a.side}». Игрока по имени — --player.")
    if not a.player and side is None:
        sys.exit("Укажите, чьи ходы смотреть: --player имя (цвет определится сам в каждой партии) и/или --side white/black.")
    if not 0 <= a.avoid < 1:
        sys.exit("--avoid — доля от 0 до 1, например 0.3")

    files = pgn_files(a.inputs)
    if not files:
        sys.exit("Не нашёл ни одного PGN.")
    session = ort.InferenceSession(get_model(a.model), providers=["CPUExecutionProvider"])
    store = Store(os.path.join(HERE, ".cache", "maia_mistakes.sqlite"))
    judge = Judge(stockfish_cmd(a.stockfish), a.threads, a.depth, a.ms, store)
    print(f"Ищу: жёлто-зелёный ход — если был тёмно-зелёный; жёлтый — светло- или тёмно-зелёный; оранжевый и хуже — "
          f"жёлто-зелёный или лучше; избежать — больше {pct(a.avoid)} игроков {a.level}.")

    who = a.player or ("white" if side == chess.WHITE else "black")
    if a.player and side is not None:
        who += " white" if side == chess.WHITE else " black"
    out_path = a.out or default_out(a.inputs, who, a.level)
    games = moves = 0
    results = []
    try:
        for n, (path, game) in enumerate(read_games(files), 1):
            colour = colour_of(game, a.player, side)
            if colour is None:
                continue
            H = game.headers
            title = f"{H.get('White', '?')} — {H.get('Black', '?')} {H.get('Result', '*')} ({H.get('Date', '?')})"
            print(f"Партия {n}: {title}  [{os.path.basename(path)}]", file=sys.stderr)
            found, k = analyse_game(game, colour, a, session, judge)
            games += 1
            moves += k
            results += [(f, game, colour, title) for f in found]
    finally:
        judge.close()
        store.close()

    results.sort(key=lambda r: r[0]["theme"])  # the themes first; inside one — as the games and moves went
    for th in range(len(THEMES)):
        group = [r for r in results if r[0]["theme"] == th]
        if not group:
            continue
        print(f"\n{THEMES[th]} ({len(group)}):")
        for f, game, colour, title in group:
            b = f["board"]
            cl = class_of(f["loss"])
            goods = ", ".join(f"{b.san(chess.Move.from_uci(u))} {pct(q)} {colour_words(l2)}" + labels(f, u, " · ")
                              for u, q, _, l2 in f["alts"])
            if th == IDLE:
                cp = cp_for(f["after"], colour)
                print(f"  {move_no(f['ply'], colour)}{b.san(f['played'])}{MARKS[cl]} — {colour_words(f['loss'])}; "
                      f"после него всё равно {'мат в нашу пользу' if cp == math.inf else f'+{cp / 100:.1f}'}")
                print(f"      {title}, за {'белых' if colour == chess.WHITE else 'чёрных'}; {b.fen()}")
                continue
            print(f"  {move_no(f['ply'], colour)}{b.san(f['played'])}{MARKS[cl]} — {colour_words(f['loss'])}; "
                  + (f"избежать — {avoid_text(f['share'], a)}: {goods}" if goods else "хороших ответов среди частых ходов нет"))
            print(f"      {title}, за {'белых' if colour == chess.WHITE else 'чёрных'}; {b.fen()}")

    if not games:
        sys.exit(f"Ни в одной партии нет игрока «{a.player}»{' этим цветом' if side is not None else ''}." if a.player
                 else "В файлах нет партий.")
    counts = ", ".join(f"{THEMES[t].lower()} — {sum(r[0]['theme'] == t for r in results)}" for t in range(len(THEMES)))
    print(f"\nПартий: {games}, ходов посмотрено: {moves}, позиций найдено: {len(results)} ({counts}).")
    if results:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as fh:
            for f, game, colour, _ in results:
                print(position_pgn(game, colour, f, a), file=fh, end="\n\n")
        print(f"Записал: {out_path}")


if __name__ == "__main__":
    main()
