#!/usr/bin/env python3
"""Удачные ходы: позиции, где выбранный игрок сыграл хорошо, а игроки его уровня (по Maia-3) чаще всего — хуже.

Как maia_mistakes.py, только наоборот (тот же вызов, тот же кэш, тот же Stockfish):
  1. Каждый ход игрока — по Stockfish: сколько он теряет (сантипешки по шансам на победу, как на Lichess), класс по цвету.
  2. Что сыграли бы игроки этого уровня — самые частые ходы Майи; каждый — по Stockfish.
  3. Удачный ход:
       тёмно-зелёный (точный)   — если тёмно-зелёные ходы сыграли бы меньше --rare (30%) игроков уровня;
       светло-зелёный (хороший) — если светло- и тёмно-зелёные вместе сыграли бы меньше --rare.
     То есть почти все ходы, которые на этом уровне сыграли бы, были хуже. Сыгранный ход считается вместе с ними.
     Если такие же хорошие ходы сыграли бы меньше --very (10%) — «очень»: очень точный, очень хороший.
  Хитрый ход: не лучший по Stockfish (A), но после частых ответов соперника его уровня (Майя, до 90% ответов, каждый по
     Stockfish) в среднем лучше своей же оценки Stockfish хотя бы на --trick (60) сантипешек — соперник тут часто
     ошибается — и в среднем лучше A хотя бы на --beat (10).
  4. В PGN: позиция, ход из партии — главной линией (со знаком !), частые ходы уровня — вариантами, с цветом и долей.

Пример:
  python tools/maia_successes.py C:\\games --player grusiner --level 1500
"""
import argparse
import os
import sys

import chess
import chess.pgn

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maia_mistakes as mm  # noqa: E402  — the engines, Maia, the cache, the classes: all of it is there

KINDS = ["Очень точный ход", "Точный ход", "Очень хороший ход", "Хороший ход"]
# kind // 2 — the class (0 dark green, 1 light green); kind % 2 == 0 — «очень»: as good a move was played by less than --very


def analyse_game(game, colour, a, session, judge):
    """The successes of this game: [{ply, board, played, loss, p_played, share, kind, alts: [(uci, p, ev, loss)]}]."""
    board = game.board()
    history = [board.copy(stack=False)]
    plies = []  # (ply, board before, move, tokens, legal idx, ucis, the positions up to the one before)
    for ply, move in enumerate(game.mainline_moves()):
        if board.turn == colour and ply >= a.skip:
            ucis, idx, _ = mm.legal_index(board, move)
            plies.append((ply, board.copy(stack=False), move, mm.tokens_for(history), idx, ucis, history[:]))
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
    found = good_moves(plies, evs, colour, a, session, judge) + tricky(plies, evs, colour, a, session, judge)
    level_average(found, plies, colour, a, session, judge)
    return found, len(plies)


def level_average(found, plies, colour, a, session, judge):
    """f["mean"]: the average move of the level in each position found — Stockfish's judgement (centipawns for us,
    within ±1000) of the moves Maia expects there (up to --cover), weighted by their shares."""
    if not found:
        return
    by_ply = {p[0]: p for p in plies}
    ps = [by_ply[f["ply"]] for f in found]
    exps = mm.expected(session, [(p[3], p[4], p[5]) for p in ps], a.level, a.oppo or a.level, a.cover, judge.store,
                       [(b, p[2].uci()) for b, p in zip(judge.reply([p[1].fen() for p in ps]), ps)])
    fens = []
    for p, lst in zip(ps, exps):
        for u, _ in lst:
            fens.append(after(p[1], chess.Move.from_uci(u)).fen())
    evs = iter(judge.judge(fens))
    for f, lst in zip(found, exps):
        vals = [(q, cp_of(next(evs), colour)) for _, q in lst]
        total = sum(q for q, _ in vals)
        f["mean"] = sum(q * v for q, v in vals) / total if total else 0


def good_moves(plies, evs, colour, a, session, judge):
    """The good moves: [{ply, board, played, loss, p_played, share, kind, alts}]."""
    good = []
    for j, p in enumerate(plies):
        ref, after = evs[2 * j], evs[2 * j + 1]
        loss = mm.loss_of(ref, after, colour)
        if mm.class_of(loss) <= 1:
            good.append((p, ref, loss, after))
    if not good:
        return []

    # 2. Maia at the level, 3. Stockfish on the moves expected
    # Stockfish's best move and the move played too, each with its own share, if rarer (the share of the move played —
    # its own, not «0%» where the level hardly plays it)
    exps = mm.expected(session, [(p[3], p[4], p[5]) for p, *_ in good], a.level, a.oppo or a.level, a.cover, judge.store,
                       [(b, p[2].uci()) for b, (p, *_) in zip(judge.reply([p[1].fen() for p, *_ in good]), good)])
    child = {}
    for (p, *_), lst in zip(good, exps):
        for uci, _ in lst:
            if uci != p[2].uci():
                b = p[1].copy(stack=False)
                b.push(chess.Move.from_uci(uci))
                child[(p[0], uci)] = b.fen()
    judge.judge(list(child.values()), lambda k, n: print(f"\r  Stockfish: ожидаемые ходы {k}/{n}", end="", file=sys.stderr))
    print(file=sys.stderr)

    found = []
    for (p, ref, loss, played_ev), lst in zip(good, exps):
        ply, b, move = p[0], p[1], p[2]
        k = mm.class_of(loss)
        alts, share, p_played = [], 0.0, None
        for uci, q in lst:
            if uci == move.uci():
                p_played = q
                l2 = loss
                ev = None
            else:
                ev = judge.cache[child[(ply, uci)]]
                l2 = mm.loss_of(ref, ev, colour)
                alts.append((uci, q, ev, l2))
            if mm.class_of(l2) <= k:   # as good as the move played: dark green — for a dark green one, green — for a light
                share += q
        if share < a.rare:
            kind = 2 * k + (0 if share < a.very else 1)
            found.append(dict(ply=ply, board=b, played=move, loss=loss, p_played=p_played, share=share, kind=kind, alts=alts,
                              played_cp=cp_of(played_ev, colour)))
    return found


TRICK = len(KINDS)   # the kind of a tricky move: after all the good ones


def cp_of(ev, colour):
    """A judgement in centipawns for `colour`, within ±1000 (a mate — ±1000)."""
    v = (1000 if ev[2] == chess.WHITE else -1000) if ev[0] == "mate" else max(-1000, min(1000, ev[1]))
    return v if colour == chess.WHITE else -v


def tricky(plies, evs, colour, a, session, judge):
    """The tricky moves: the move played B is not Stockfish's best A, yet after the opponent's common replies at his level
    (Maia, up to --cover, each judged by Stockfish) B gives on average at least --trick centipawns more than its own
    judgement by Stockfish (the opponent often goes wrong here), and at least --beat more than A on average.
    [{ply, board, played, best, kind: TRICK, obj: (A, B), avg: (A, B), gain, replies: [(uci, p, cp)] — after B}]."""
    bests = judge.reply([p[1].fen() for p in plies])
    cand = [(p, chess.Move.from_uci(best)) for p, best in zip(plies, bests) if best and best != p[2].uci()]
    if not cand:
        return []
    # the positions after A and after B (the opponent to move), and his common replies there
    slots, items = [], []
    for p, best in cand:
        for mv in (best, p[2]):
            b2 = p[1].copy(stack=False)
            b2.push(mv)
            first = next(iter(b2.legal_moves), None)
            if first is None:   # mate or stalemate: nothing to reply
                slots.append((b2, None))
                continue
            ucis, idx, _ = mm.legal_index(b2, first)
            slots.append((b2, len(items)))
            items.append((mm.tokens_for(p[6] + [b2]), idx, ucis))
    exps = mm.expected(session, items, a.oppo or a.level, a.level, a.cover, judge.store)
    fens = []
    for b2, k in slots:
        fens.append(b2.fen())
        for u, _ in (exps[k] if k is not None else []):
            b3 = b2.copy(stack=False)
            b3.push(chess.Move.from_uci(u))
            fens.append(b3.fen())
    judge.judge(fens, lambda k, n: print(f"\r  Stockfish: ответы соперника {k}/{n}", end="", file=sys.stderr))
    print(file=sys.stderr)

    def value(slot):
        b2, k = slot
        obj = cp_of(judge.cache[b2.fen()], colour)
        if k is None:
            return obj, obj, []
        replies = []
        for u, q in exps[k]:
            b3 = b2.copy(stack=False)
            b3.push(chess.Move.from_uci(u))
            replies.append((u, q, cp_of(judge.cache[b3.fen()], colour)))
        total = sum(q for _, q, _ in replies)
        return obj, sum(q * v for _, q, v in replies) / total, replies

    found = []
    for i, (p, best) in enumerate(cand):
        objA, avgA, _ = value(slots[2 * i])
        objB, avgB, replies = value(slots[2 * i + 1])
        if avgB - objB >= a.trick and avgB - avgA >= a.beat:
            found.append(dict(ply=p[0], board=p[1], played=p[2], best=best, kind=TRICK, obj=(objA, objB), avg=(avgA, avgB),
                              gain=avgB - objB, replies=replies, played_cp=objB))
    return found


def proof(f, a):
    """Not idle: the move played against the average move of the level here, both by Stockfish."""
    return (f"По Stockfish после хода из партии {pawns(f['played_cp'])}, а средний ход игроков {a.level} здесь — "
            f"{pawns(f['mean'])}.")


def pawns(cp):
    """−7.4, +1.9 — centipawns as pawns, from our side."""
    v = round(cp / 100, 1)
    return f"{v:+.1f}".replace("-", "−") if v else "0.0"


def trick_words(f, a, colour):
    b = f["board"]
    played = f"{mm.move_no(f['ply'], colour)}{b.san(f['played'])}!?"
    return played, (f"Хитрый ход. В партии: {played} По Stockfish лучше {b.san(f['best'])} ({pawns(f['obj'][0])} против "
                     f"{pawns(f['obj'][1])}), но после частых ответов игроков {a.oppo or a.level} он сам — с "
                     f"{pawns(f['obj'][1])} до {pawns(f['avg'][1])} в среднем ({pawns(f['gain'])}), а {b.san(f['best'])} — "
                     f"{pawns(f['avg'][0])}.")


def after(board, move):
    b = board.copy(stack=False)
    b.push(move)
    return b


def share_words(k):
    return "тёмно-зелёные ходы" if k == 0 else "светло- и тёмно-зелёные ходы"


def position_pgn(game, colour, f, a):
    """One position as a PGN game: FEN, the move played as the main line, the moves of the level as variations (a tricky
    move: the opponent's common replies to it as variations, Stockfish's best move beside it)."""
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
    if "share" in f:
        out.headers["LevelShare"] = f"{100 * f['share']:.0f}%"
    out.headers["Orientation"] = "white" if colour == chess.WHITE else "black"
    out.headers["Annotator"] = "tools/maia_successes.py"
    if f["kind"] == TRICK:
        played, text = trick_words(f, a, colour)
        text += " " + proof(f, a)
        out.headers["Theme"] = "Хитрый ход"
        out.headers["ChapterName"] = f"Хитрый ход — {played}"
        if hasattr(out, "comments"):
            out.comments = [text]
        else:
            out.comment = text
        lvl = a.oppo or a.level
        node = out.add_variation(f["played"], nags=[chess.pgn.NAG_SPECULATIVE_MOVE],
                                 comment=f"в партии · в среднем после ответов {pawns(f['avg'][1])}")
        for u, q, v in sorted(f["replies"], key=lambda r: -r[1]):
            node.add_variation(chess.Move.from_uci(u), comment=f"{mm.pct(q)} игроков {lvl} · {pawns(v)}")
        out.add_variation(f["best"], comment=f"лучший по Stockfish · {pawns(f['obj'][0])}; в среднем после ответов {pawns(f['avg'][0])}")
        return out
    out.headers["Theme"] = KINDS[f["kind"]]
    played = f"{mm.move_no(f['ply'], colour)}{b.san(f['played'])}!"
    out.headers["ChapterName"] = f"{KINDS[f['kind']]} — {played}"
    seen = f"так сыграли бы {mm.pct(f['p_played'])} игроков {a.level}" if f["p_played"] is not None \
        else f"среди частых ходов игроков {a.level} его нет"
    text = (f"{KINDS[f['kind']]}. В партии: {played} — {mm.colour_words(f['loss'])}; {share_words(f['kind'] // 2)} сыграли бы "
            f"только {mm.pct(f['share'])} игроков {a.level}. " + proof(f, a))
    if hasattr(out, "comments"):
        out.comments = [text]
    else:
        out.comment = text
    out.add_variation(f["played"], nags=[chess.pgn.NAG_GOOD_MOVE], comment=f"в партии · {mm.colour_words(f['loss'])} · {seen}")
    for uci, q, ev, l2 in f["alts"]:
        out.add_variation(chess.Move.from_uci(uci), comment=f"{mm.colour_words(l2)} · {mm.pct(q)} игроков {a.level}")
    return out


def default_out(inputs, who, level):
    """Where it was run from: «<the input> - <the player or the side> - <level> - удачные ходы.pgn»."""
    return mm.default_out(inputs, who, level)[:-len("ошибки.pgn")] + "удачные ходы.pgn"


HELP_TAIL = """
Классы ходов — как в maia_mistakes.py и на странице «Анализ партии».

Удачный ход (сыгранный ход считается вместе с частыми ходами уровня):
  тёмно-зелёный (точный)   — тёмно-зелёные ходы сыграли бы меньше --rare игроков уровня;
  светло-зелёный (хороший) — светло- и тёмно-зелёные вместе сыграли бы меньше --rare.
Если такие же хорошие ходы сыграли бы меньше --very — «очень»: «Очень точный ход», «Очень хороший ход».
Не в файл (только счёт на экране) — позиции, где и так слишком хорошо: средний ход игроков уровня (оценки Stockfish
частых ходов Майи, до 90%, взвешенные по долям; мат — +1000) даёт нам --idle (+600) и больше.
Хитрый ход (!?) — ход из партии B не лучший по Stockfish (A), но средняя оценка после частых ответов соперника его уровня
(--oppo, иначе --level; ответы Майи до 90%, каждый по Stockfish; в сантипешках, мат — ±1000) у B больше его же оценки
Stockfish хотя бы на --trick (60) и больше, чем у A, хотя бы на --beat (10). В файле — после удачных, сильнее всего
улучшившие сами себя первыми: B главной линией, ответы соперника на него — вариантами
(доля, оценка), A — вариантом рядом.
В файле: очень точные, точные, очень хорошие, хорошие; ход из партии — главной линией (со знаком !), частые ходы уровня — вариантами,
самый частый первым. Глава в студии Lichess: «Точный ход — 22.Ne4!».

Примеры:
  python tools/maia_successes.py партия.pgn --side black --level 1200
  python tools/maia_successes.py C:\\games --player grusiner --level 1500

Технические — те же, что у maia_mistakes.py (--stockfish, --threads, --depth, --ms, --cover, --model), и кэш тот же:
tools/.cache/maia_mistakes.sqlite.
"""


def main():
    ap = argparse.ArgumentParser(
        prog="maia_successes.py",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description="Удачные ходы: позиции, где выбранный игрок сыграл точно или хорошо, а игроки его уровня\n"
                    "(по Maia-3) чаще всего сыграли бы хуже (по Stockfish); и хитрые — не лучшие по Stockfish, но\n"
                    "после частых ответов соперника его уровня в среднем лучше лучшего. На выходе — PGN с позициями: ход из\n"
                    "партии — главной линией, частые ходы уровня — вариантами; и список на экране.",
        epilog=HELP_TAIL, add_help=False)
    ap.add_argument("-h", "--help", action="help", help="эта подсказка")
    ap.add_argument("inputs", nargs="+", metavar="PGN_или_ПАПКА", help="файлы PGN и/или папки (берутся все *.pgn, с подпапками)")
    ap.add_argument("--player", metavar="ИМЯ", help="имя игрока из PGN: в каждой партии берутся его ходы — за белых или за чёрных, "
                                     "как он играл (партии без него пропускаются)")
    ap.add_argument("--side", metavar="ЦВЕТ", help="white / black (белые / чёрные): ходы этого цвета; вместе с --player — только "
                                   "партии, где он играл этим цветом")
    ap.add_argument("--level", type=int, required=True, metavar="ELO", help="уровень игрока (шкала Lichess blitz, 600…2600)")
    ap.add_argument("--oppo", type=int, metavar="ELO", help="уровень соперника для Майи (по умолчанию — тот же, что --level)")
    ap.add_argument("--rare", type=float, default=0.3, metavar="ДОЛЯ", help="удачный ход — если такие же хорошие ходы сыграли бы меньше "
                                                            "этой доли игроков уровня (по умолчанию 0.3 — меньше 30%%)")
    ap.add_argument("--very", type=float, default=0.1, metavar="ДОЛЯ", help="«очень» точный / хороший — если такие же хорошие ходы "
                                                            "сыграли бы меньше этой доли (по умолчанию 0.1 — меньше 10%%)")
    ap.add_argument("--trick", type=float, default=60, metavar="CP", help="хитрый ход — если в среднем после частых ответов "
                                                         "соперника он лучше своей же оценки Stockfish хотя бы на столько "
                                                         "сантипешек (по умолчанию 60)")
    ap.add_argument("--beat", type=float, default=10, metavar="CP", help="…и в среднем после них лучше лучшего хода по "
                                                         "Stockfish хотя бы на столько (по умолчанию 10)")
    ap.add_argument("--idle", type=float, default=600, metavar="CP", help="не писать в файл позицию, где и средний ход игроков уровня "
                                                         "даёт нам столько сантипешек и больше (по умолчанию 600 — +6 пешек)")
    ap.add_argument("--skip", type=int, default=0, metavar="N", help="не смотреть первые N полуходов партии (по умолчанию 0)")
    ap.add_argument("--out", metavar="ФАЙЛ", help="куда записать PGN (по умолчанию — в папку, откуда запущено: "
                                  "«<вход> - <игрок или цвет> - <уровень> - удачные ходы.pgn»)")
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
        side = mm.SIDES.get(a.side.strip().lower())
        if side is None:
            sys.exit(f"--side: white или black (белые или чёрные), а не «{a.side}». Игрока по имени — --player.")
    if not a.player and side is None:
        sys.exit("Укажите, чьи ходы смотреть: --player имя (цвет определится сам в каждой партии) и/или --side white/black.")
    if not 0 < a.rare <= 1 or not 0 <= a.very <= a.rare:
        sys.exit("--rare и --very — доли от 0 до 1 (--very не больше --rare), например 0.3 и 0.1")

    files = mm.pgn_files(a.inputs)
    if not files:
        sys.exit("Не нашёл ни одного PGN.")
    session = mm.ort.InferenceSession(mm.get_model(a.model), providers=["CPUExecutionProvider"])
    store = mm.Store(os.path.join(mm.HERE, ".cache", "maia_mistakes.sqlite"))
    judge = mm.Judge(mm.stockfish_cmd(a.stockfish), a.threads, a.depth, a.ms, store)
    print(f"Ищу: тёмно-зелёный ход — если тёмно-зелёные сыграли бы меньше {mm.pct(a.rare)} игроков {a.level}; "
          f"светло-зелёный — если светло- и тёмно-зелёные вместе меньше {mm.pct(a.rare)}.")

    who = a.player or ("white" if side == chess.WHITE else "black")
    if a.player and side is not None:
        who += " white" if side == chess.WHITE else " black"
    out_path = a.out or default_out(a.inputs, who, a.level)
    games = moves = 0
    results, easy = [], []
    try:
        for n, (path, game) in enumerate(mm.read_games(files), 1):
            colour = mm.colour_of(game, a.player, side)
            if colour is None:
                continue
            H = game.headers
            title = f"{H.get('White', '?')} — {H.get('Black', '?')} {H.get('Result', '*')} ({H.get('Date', '?')})"
            print(f"Партия {n}: {title}  [{os.path.basename(path)}]", file=sys.stderr)
            found, k = analyse_game(game, colour, a, session, judge)
            games += 1
            moves += k
            for f in found:   # even the average move of the level is +6 or more: too good anyway — on the screen only
                (easy if f["mean"] >= a.idle else results).append((f, game, colour, title))
    finally:
        judge.close()
        store.close()

    # the very exact first, the good last, then the tricky (those that gain the most on their own judgement first); inside — as the games and moves went
    results.sort(key=lambda r: (r[0]["kind"], -r[0].get("gain", 0)))
    for kind in range(len(KINDS)):
        group = [r for r in results if r[0]["kind"] == kind]
        if not group:
            continue
        print(f"\n{KINDS[kind]} ({len(group)}):")
        for f, game, colour, title in group:
            b = f["board"]
            others = ", ".join(f"{b.san(chess.Move.from_uci(u))} {mm.pct(q)} {mm.colour_words(l2)}" for u, q, _, l2 in f["alts"])
            print(f"  {mm.move_no(f['ply'], colour)}{b.san(f['played'])}! — {mm.colour_words(f['loss'])}; "
                  f"{share_words(kind // 2)} — {mm.pct(f['share'])}: {others}")
            print(f"      {title}, за {'белых' if colour == chess.WHITE else 'чёрных'}; {b.fen()}")

    group = [r for r in results if r[0]["kind"] == TRICK]
    if group:
        print(f"\nХитрый ход ({len(group)}):")
        for f, game, colour, title in group:
            b = f["board"]
            played, text = trick_words(f, a, colour)
            top = sorted(f["replies"], key=lambda r: -r[1])[:4]
            print(f"  {text[len('Хитрый ход. В партии: '):]}")
            print("      ответы: " + ", ".join(f"{p2.san(chess.Move.from_uci(u))} {mm.pct(q)} ({pawns(v)})"
                                            for u, q, v in top for p2 in [after(b, f['played'])]))
            print(f"      {title}, за {'белых' if colour == chess.WHITE else 'чёрных'}; {b.fen()}")

    if not games:
        sys.exit(f"Ни в одной партии нет игрока «{a.player}»{' этим цветом' if side is not None else ''}." if a.player
                 else "В файлах нет партий.")
    counts = ", ".join(f"{(KINDS + ['Хитрый ход'])[t].lower()} — {sum(r[0]['kind'] == t for r in results)}" for t in range(TRICK + 1))
    print(f"\nПартий: {games}, ходов посмотрено: {moves}, позиций найдено: {len(results)} ({counts}).")
    if easy:
        e_counts = ", ".join(f"{(KINDS + ['Хитрый ход'])[t].lower()} — {n}" for t in range(TRICK + 1)
                             if (n := sum(r[0]['kind'] == t for r in easy)))
        print(f"И ещё {len(easy)} — не в файл: там и так было слишком хорошо, даже средний ход игроков {a.level} давал "
              f"{pawns(a.idle)} и больше ({e_counts}).")
    if results:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as fh:
            for f, game, colour, _ in results:
                print(position_pgn(game, colour, f, a), file=fh, end="\n\n")
        print(f"Записал: {out_path}")


if __name__ == "__main__":
    main()
