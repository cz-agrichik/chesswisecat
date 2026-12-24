#!/usr/bin/env python3
"""tools/maia_mistakes.py — the mistakes a player of the given level could easily have avoided: the positions of a game
(or of many games) where the chosen player went wrong, while players of that very level would mostly have played well.

How (the same yardstick as «Анализ партии», maia-level.html, docs/MAIA_LEVEL.md):
  1. Stockfish judges every position of the chosen player: the position before the move against the position after
     it — how many of the mover's winning chances the move lost (Win%, as on Lichess), told in centipawns.
  2. A move of the class --bad or worse (by default — «неточность», yellow, and worse) is a mistake.
  3. For each mistake Maia-3 says what players of --level play here (the most common moves, together --cover of all,
     90%), and Stockfish judges each of them. Good answers — those of the class --good or better (by default the three
     greens). The chance to avoid the mistake — the share of the players of this level who play a good answer.
  4. If that chance is over --avoid (50%) — the position goes to the output: the position, the move played, the good
     answers (all of them, the most common first).

Input — PGN files and/or folders (all *.pgn inside, subfolders too). The side — white, black, or the player's name (then
in every game that player's moves, whatever the colour). The output — one PGN of positions (FEN + the good answers as
moves, the most common one the main line; the move played — the last variation, with its ?! ? ??), by default in «Claude outputs/» of the repository; and the list on screen.

    pip install onnxruntime chess numpy          (and Node.js — for the site's Stockfish; or --stockfish a binary)
    python tools/maia_mistakes.py games/ --side grusiner --level 1500
    python tools/maia_mistakes.py game.pgn --side black --level 1200 --bad ошибка --avoid 0.6

The model — as in tools/maia_level.py (downloaded on the first run into tools/.cache/). Stockfish — by default the
site's own build (vendor/stockfish-19.0.2, run by Node.js: the same numbers as the site), several at once (--threads).
"""
import argparse
import math
import os
import shutil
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
OUT_DIR = os.path.join(ROOT, "Claude outputs")

# ------------------------------------------------- the classes (as src/level/annotate.js)
K = 0.00368208
BOUNDS = [15, 30, 60, 100, 150, 300, math.inf]  # the centipawns each class loses at most (around equality)
NAMES = ["точный ход", "хороший ход", "сомнительный ход", "неточность", "ошибка", "серьёзная ошибка", "зевок"]
MARKS = ["", "", "", "?!", "?", "?", "??"]
NAGS = [None, None, None, 6, 2, 2, 4]  # the same marks as PGN codes: $6 ?!, $2 ?, $4 ??
COLOURS = ["тёмно-зелёный", "зелёный", "жёлто-зелёный", "жёлтый", "оранжевый", "красный", "бордовый"]
# the words --bad / --good understand, for each class
ALIASES = [
    ["точный", "тёмно-зелёный", "темно-зеленый", "precise", "dark-green"],
    ["хороший", "зелёный", "зеленый", "good", "green"],
    ["сомнительный", "жёлто-зелёный", "желто-зеленый", "салатовый", "dubious", "light-green", "yellow-green"],
    ["неточность", "жёлтый", "желтый", "inaccuracy", "yellow", "?!"],
    ["ошибка", "оранжевый", "mistake", "orange", "?"],
    ["серьёзная", "серьезная", "серьёзная ошибка", "серьезная ошибка", "красный", "serious", "red"],
    ["зевок", "бордовый", "blunder", "dark-red", "??"],
]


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


def parse_class(text, what):
    """--bad / --good: a class (a word, a colour, a mark) → its index; a number → that many centipawns (a float)."""
    s = text.strip().lower().replace("ё", "е")
    for k, words in enumerate(ALIASES):
        if s in (w.replace("ё", "е") for w in words):
            return k
    try:
        return float(s)
    except ValueError:
        sys.exit(f"--{what}: не понимаю «{text}». Можно: {', '.join(a[0] for a in ALIASES)}, цвет, ?! ? ??, или число сантипешек.")


def thresholds(bad, good):
    """(bad_from, good_to) in Win% points: a move losing more than bad_from is a mistake; an answer losing at most
    good_to is good. A class for --bad — that class and worse; for --good — that class and better."""
    bad_from = (MAXES[bad - 1] if bad > 0 else 0.0) if isinstance(bad, int) else drop_of_cp(bad)
    if good is None:  # the three greens, but never as bad as a mistake
        good_to = min(MAXES[2], bad_from)
    else:
        good_to = MAXES[good] if isinstance(good, int) else drop_of_cp(good)
    if good_to > bad_from:
        sys.exit("--good должен быть лучше --bad: хороший ответ не может терять больше, чем ошибка.")
    return bad_from, good_to


def class_words(loss):
    k = class_of(loss)
    return f"{NAMES[k]} ({loss_text(loss)})"


# ------------------------------------------------- Stockfish: several engines, a cache by position
class Judge:
    """Stockfish judgements of positions (FEN → judgement), up to `n` engines at once."""

    def __init__(self, cmd, n, depth, ms):
        self.limit = chess.engine.Limit(depth=depth, time=ms / 1000)
        self.engines = [chess.engine.SimpleEngine.popen_uci(cmd) for _ in range(n)]
        self.free = list(self.engines)
        self.lock = threading.Lock()
        self.ready = threading.Semaphore(n)
        self.cache = {}
        self.pool = ThreadPoolExecutor(max_workers=n)
        self.name = self.engines[0].id.get("name", "Stockfish")

    def _one(self, fen):
        board = chess.Board(fen)
        if board.is_checkmate():
            return ("mate", 0, not board.turn)
        if board.is_stalemate() or board.is_insufficient_material():
            return ("cp", 0)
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
        if sc.is_mate():
            m = sc.mate()
            return ("mate", abs(m), chess.WHITE if m > 0 else chess.BLACK)
        return ("cp", sc.score())

    def judge(self, fens, done=None):
        """Judge all the positions not judged yet (at once, as many as there are engines)."""
        todo = [f for f in dict.fromkeys(fens) if f not in self.cache]
        for k, (f, ev) in enumerate(zip(todo, self.pool.map(self._one, todo)), 1):
            self.cache[f] = ev
            if done:
                done(k, len(todo))
        return [self.cache[f] for f in fens]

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
def expected(session, items, level, oppo, cover):
    """For each (tokens, legal indices, legal ucis): the most common moves at the level up to `cover` — [(uci, p)]."""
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
        for row, (_, idx, ucis) in zip(logits, part):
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


def colour_of(game, side):
    """The chosen player's colour in this game, or None (the name not among the players)."""
    s = side.strip().lower()
    if s in ("white", "w", "белые", "белый", "б"):
        return chess.WHITE
    if s in ("black", "b", "чёрные", "черные", "чёрный", "черный", "ч"):
        return chess.BLACK
    if game.headers.get("White", "").strip().lower() == s:
        return chess.WHITE
    if game.headers.get("Black", "").strip().lower() == s:
        return chess.BLACK
    return None


def move_no(ply, colour):
    return f"{ply // 2 + 1}{'.' if colour == chess.WHITE else '…'}"


def pct(p):
    return f"{100 * p:.1f}%" if p < 0.1 else f"{round(100 * p)}%"


def avoid_text(p, a):
    """The chance to avoid, in words: with a decimal when it would round to the threshold itself (50.4% — not «50%»)."""
    return f"{100 * p:.1f}%" if round(100 * p) == round(100 * a.avoid) else pct(p)


def analyse_game(game, colour, a, session, judge, bad_from, good_to):
    """The positions of this game worth keeping: [{ply, board, played, loss, p_played, avoid, good: [(uci, p, ev, loss)]}]."""
    board = game.board()
    history = [board.copy(stack=False)]
    plies = []  # (ply, board before, move, tokens, legal idx, ucis)
    for ply, move in enumerate(game.mainline_moves()):
        if board.turn == colour and ply >= a.skip:
            ucis, idx, _ = legal_index(board, move)
            plies.append((ply, board.copy(stack=False), move, tokens_for(history), idx, ucis))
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
    bad = []
    for j, p in enumerate(plies):
        ref, after = evs[2 * j], evs[2 * j + 1]
        loss = loss_of(ref, after, colour)
        if loss > bad_from:
            bad.append((p, ref, after, loss))
    if not bad:
        return [], len(plies)

    # 2. Maia at the level, 3. Stockfish on the moves expected
    exps = expected(session, [(p[3], p[4], p[5]) for p, *_ in bad], a.level, a.oppo or a.level, a.cover)
    child = {}
    for (p, *_), lst in zip(bad, exps):
        for uci, _ in lst:
            b = p[1].copy(stack=False)
            b.push(chess.Move.from_uci(uci))
            child[(p[0], uci)] = b.fen()
    judge.judge(list(child.values()), lambda k, n: print(f"\r  Stockfish: ожидаемые ходы {k}/{n}", end="", file=sys.stderr))
    print(file=sys.stderr)

    found = []
    for (p, ref, after, loss), lst in zip(bad, exps):
        ply, b, move = p[0], p[1], p[2]
        good = []
        for uci, q in lst:
            if uci == move.uci():
                continue
            ev = judge.cache[child[(ply, uci)]]
            l2 = loss_of(ref, ev, colour)
            if l2 <= good_to:
                good.append((uci, q, ev, l2))
        avoid = sum(q for _, q, _, _ in good)
        p_played = next((q for u, q in lst if u == move.uci()), None)
        if avoid > a.avoid:
            found.append(dict(ply=ply, board=b, played=move, ref=ref, after=after, loss=loss, p_played=p_played,
                              avoid=avoid, good=good))
    return found, len(plies)


# ------------------------------------------------- the output
def position_pgn(game, colour, f, a):
    """One position as a PGN game: FEN, the good answers as moves (the most common the main line), comments."""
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
    out.headers["AvoidChance"] = f"{100 * f['avoid']:.0f}%"
    out.headers["Annotator"] = "tools/maia_mistakes.py"
    k = class_of(f["loss"])
    played = f"{move_no(f['ply'], colour)}{b.san(f['played'])}{MARKS[k]}"
    seen = f"так сыграли бы {pct(f['p_played'])} игроков {a.level}" if f["p_played"] is not None \
        else f"среди частых ходов игроков {a.level} его нет"
    text = (f"В партии: {played} (последний вариант). Избежать ошибки: {avoid_text(f['avoid'], a)} игроков {a.level}.")
    if hasattr(out, "comments"):  # python-chess 2: the comments before the first move
        out.comments = [text]
    else:
        out.comment = text
    for uci, q, ev, l2 in f["good"]:
        out.add_variation(chess.Move.from_uci(uci),
                          comment=f"{pct(q)} игроков {a.level} · {score_text(ev)} · {NAMES[class_of(l2)]}, {loss_text(l2)}")
    # the move played in the game — the last variation, with its mark
    out.add_variation(f["played"], nags=[NAGS[k]] if NAGS[k] else [],
                      comment=f"в партии · {seen} · было {score_text(f['ref'])}, стало {score_text(f['after'])} · "
                              f"{NAMES[k]}, {loss_text(f['loss'])}")
    return out


def default_out(inputs, side, level):
    base = os.path.basename(os.path.normpath(inputs[0])) if len(inputs) == 1 else "партии"
    base = os.path.splitext(base)[0] or "партии"
    safe = "".join(ch if ch.isalnum() or ch in " ._-" else "_" for ch in f"{base} - {side} - {level}")
    return os.path.join(OUT_DIR, f"{safe} - ошибки.pgn")


HELP_TAIL = """
Классы ходов (как на странице «Анализ партии»; сантипешки — сколько ход теряет, по шансам на победу, как на Lichess):
""" + "\n".join(f"  {NAMES[k]:<17} {COLOURS[k]:<14} {'≤ ' + str(BOUNDS[k]) if BOUNDS[k] < math.inf else '> 300':>6}"
                f"   --bad/--good: {', '.join(ALIASES[k])}" for k in range(7)) + """

  --bad  КЛАСС — этот класс и хуже считается ошибкой (по умолчанию неточность: ход теряет больше 60);
  --good КЛАСС — ответ этого класса и лучше считается хорошим (по умолчанию три зелёных: теряет не больше 60,
                 но всегда лучше --bad); вместо класса можно число сантипешек: --bad 80 --good 40.

Примеры:
  python tools/maia_mistakes.py партия.pgn --side black --level 1200
  python tools/maia_mistakes.py C:\\games --side grusiner --level 1500 --bad ошибка --avoid 0.6
  python tools/maia_mistakes.py партия.pgn --side white --level 1800 --stockfish C:\\stockfish\\stockfish.exe
"""


def main():
    ap = argparse.ArgumentParser(
        prog="maia_mistakes.py",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description="Ошибки, которых игрок данного уровня мог легко избежать: позиции, где выбранный игрок ошибся,\n"
                    "а игроки его уровня (по Maia-3) чаще всего сыграли бы хорошо (по Stockfish). На выходе — PGN\n"
                    "с позициями и хорошими ответами (все, самый частый — главным ходом; ход из партии — последним\n"
                    "вариантом, со знаком ?! ? ??) и список на экране.",
        epilog=HELP_TAIL, add_help=False)
    ap.add_argument("-h", "--help", action="help", help="эта подсказка")
    ap.add_argument("inputs", nargs="+", metavar="PGN_или_ПАПКА", help="файлы PGN и/или папки (берутся все *.pgn, с подпапками)")
    ap.add_argument("--side", required=True, help="за кого смотрим: white / black (белые / чёрные) или имя игрока из PGN "
                                                  "(тогда в каждой партии — его ходы, каким бы цветом он ни играл)")
    ap.add_argument("--level", type=int, required=True, help="уровень игрока (шкала Lichess blitz, 600…2600)")
    ap.add_argument("--oppo", type=int, help="уровень соперника для Майи (по умолчанию — тот же, что --level)")
    ap.add_argument("--bad", default="неточность", help="с какого класса ход — ошибка (по умолчанию неточность; см. ниже)")
    ap.add_argument("--good", help="до какого класса ответ — хороший (по умолчанию три зелёных; см. ниже)")
    ap.add_argument("--avoid", type=float, default=0.5, help="брать позицию, если хороший ответ сыграли бы больше этой доли "
                                                             "игроков уровня (по умолчанию 0.5 — больше 50%%)")
    ap.add_argument("--cover", type=float, default=0.9, help="ходы Майи: самые частые, вместе такая доля всех (по умолчанию 0.9)")
    ap.add_argument("--skip", type=int, default=0, help="не смотреть первые N полуходов партии (по умолчанию 0)")
    ap.add_argument("--depth", type=int, default=14, help="глубина Stockfish (по умолчанию 14, как на сайте)")
    ap.add_argument("--ms", type=int, default=1500, help="не дольше стольких мс на позицию (по умолчанию 1500, как на сайте)")
    ap.add_argument("--threads", type=int, default=max(1, min(4, (os.cpu_count() or 2) - 1)),
                    help="сколько Stockfish сразу (по умолчанию ядер − 1, не больше 4)")
    ap.add_argument("--stockfish", default="site", help="Stockfish: site — сборка сайта через Node.js (по умолчанию), "
                                                        "или путь к программе stockfish (быстрее)")
    ap.add_argument("--out", help="куда записать PGN (по умолчанию «Claude outputs/<вход> - <сторона> - <уровень> - ошибки.pgn»)")
    ap.add_argument("--model", help="путь к maia3_5m.onnx (иначе скачается в tools/.cache/)")
    ap._positionals.title, ap._optionals.title = "что анализировать", "настройки"
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass
    if not 0 <= a.avoid < 1:
        sys.exit("--avoid — доля от 0 до 1, например 0.5")
    bad_from, good_to = thresholds(parse_class(a.bad, "bad"), parse_class(a.good, "good") if a.good else None)

    files = pgn_files(a.inputs)
    if not files:
        sys.exit("Не нашёл ни одного PGN.")
    session = ort.InferenceSession(get_model(a.model), providers=["CPUExecutionProvider"])
    judge = Judge(stockfish_cmd(a.stockfish), a.threads, a.depth, a.ms)
    print(f"Ошибка — ход теряет больше {round(cp_of_drop(bad_from))}; хороший ответ — не больше {round(cp_of_drop(good_to))}; "
          f"избежать — больше {pct(a.avoid)} игроков {a.level}. {judge.name} ×{a.threads}, глубина {a.depth}.")

    out_path = a.out or default_out(a.inputs, a.side, a.level)
    games = moves = 0
    results = []
    try:
        for n, (path, game) in enumerate(read_games(files), 1):
            colour = colour_of(game, a.side)
            if colour is None:
                continue
            H = game.headers
            title = f"{H.get('White', '?')} — {H.get('Black', '?')} {H.get('Result', '*')} ({H.get('Date', '?')})"
            print(f"Партия {n}: {title}  [{os.path.basename(path)}]", file=sys.stderr)
            found, k = analyse_game(game, colour, a, session, judge, bad_from, good_to)
            games += 1
            moves += k
            if not found:
                continue
            print(f"\n{title}, за {'белых' if colour == chess.WHITE else 'чёрных'}:")
            for f in found:
                b = f["board"]
                cl = class_of(f["loss"])
                goods = ", ".join(f"{b.san(chess.Move.from_uci(u))} {pct(q)} ({score_text(ev)})" for u, q, ev, _ in f["good"])
                print(f"  {move_no(f['ply'], colour)}{b.san(f['played'])}{MARKS[cl]} — {class_words(f['loss'])}, "
                      f"{score_text(f['ref'])} → {score_text(f['after'])}; избежать — {avoid_text(f['avoid'], a)}: {goods}")
                print(f"      {b.fen()}")
                results.append(position_pgn(game, colour, f, a))
    finally:
        judge.close()

    if not games:
        sys.exit(f"Ни в одной партии нет игрока «{a.side}» (или нет партий).")
    print(f"\nПартий: {games}, ходов посмотрено: {moves}, позиций найдено: {len(results)}.")
    if results:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as fh:
            for g in results:
                print(g, file=fh, end="\n\n")
        print(f"Записал: {out_path}")


if __name__ == "__main__":
    main()
