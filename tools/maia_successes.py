#!/usr/bin/env python3
"""Удачные ходы: позиции, где выбранный игрок сыграл хорошо, а игроки его уровня (по Maia-3) чаще всего — хуже.

Как maia_mistakes.py, только наоборот (тот же вызов, тот же кэш, тот же Stockfish):
  1. Каждый ход игрока — по Stockfish: сколько он теряет (сантипешки по шансам на победу, как на Lichess), класс по цвету.
  2. Что сыграли бы игроки этого уровня — самые частые ходы Майи; каждый — по Stockfish.
  3. Удачный ход:
       тёмно-зелёный (точный)   — если тёмно-зелёные ходы сыграли бы меньше --rare (30%) игроков уровня;
       светло-зелёный (хороший) — если светло- и тёмно-зелёные вместе сыграли бы меньше --rare.
     То есть почти все ходы, которые на этом уровне сыграли бы, были хуже. Сыгранный ход считается вместе с ними.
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

KINDS = ["Точный ход", "Хороший ход"]   # the classes 0 and 1: dark and light green


def analyse_game(game, colour, a, session, judge):
    """The successes of this game: [{ply, board, played, loss, p_played, share, kind, alts: [(uci, p, ev, loss)]}]."""
    board = game.board()
    history = [board.copy(stack=False)]
    plies = []  # (ply, board before, move, tokens, legal idx, ucis)
    for ply, move in enumerate(game.mainline_moves()):
        if board.turn == colour and ply >= a.skip:
            ucis, idx, _ = mm.legal_index(board, move)
            plies.append((ply, board.copy(stack=False), move, mm.tokens_for(history), idx, ucis))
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
    good = []
    for j, p in enumerate(plies):
        ref, after = evs[2 * j], evs[2 * j + 1]
        loss = mm.loss_of(ref, after, colour)
        if mm.class_of(loss) <= 1:
            good.append((p, ref, loss))
    if not good:
        return [], len(plies)

    # 2. Maia at the level, 3. Stockfish on the moves expected
    exps = mm.expected(session, [(p[3], p[4], p[5]) for p, *_ in good], a.level, a.oppo or a.level, a.cover, judge.store)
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
    for (p, ref, loss), lst in zip(good, exps):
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
            found.append(dict(ply=ply, board=b, played=move, loss=loss, p_played=p_played, share=share, kind=k, alts=alts))
    return found, len(plies)


def share_words(k):
    return "тёмно-зелёные ходы" if k == 0 else "светло- и тёмно-зелёные ходы"


def position_pgn(game, colour, f, a):
    """One position as a PGN game: FEN, the move played as the main line, the moves of the level as variations."""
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
    out.headers["LevelShare"] = f"{100 * f['share']:.0f}%"
    out.headers["Theme"] = KINDS[f["kind"]]
    played = f"{mm.move_no(f['ply'], colour)}{b.san(f['played'])}!"
    out.headers["ChapterName"] = f"{KINDS[f['kind']]} — {played}"
    out.headers["Orientation"] = "white" if colour == chess.WHITE else "black"
    out.headers["Annotator"] = "tools/maia_successes.py"
    seen = f"так сыграли бы {mm.pct(f['p_played'])} игроков {a.level}" if f["p_played"] is not None \
        else f"среди частых ходов игроков {a.level} его нет"
    text = (f"{KINDS[f['kind']]}. В партии: {played} — {mm.colour_words(f['loss'])}; {share_words(f['kind'])} сыграли бы "
            f"только {mm.pct(f['share'])} игроков {a.level}.")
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
В файле: сначала точные, потом хорошие; ход из партии — главной линией (со знаком !), частые ходы уровня — вариантами,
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
                    "(по Maia-3) чаще всего сыграли бы хуже (по Stockfish). На выходе — PGN с позициями: ход из\n"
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
    if not 0 < a.rare <= 1:
        sys.exit("--rare — доля от 0 до 1, например 0.3")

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
    results = []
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
            results += [(f, game, colour, title) for f in found]
    finally:
        judge.close()
        store.close()

    results.sort(key=lambda r: r[0]["kind"])   # the exact moves first; inside — as the games and moves went
    for kind in range(len(KINDS)):
        group = [r for r in results if r[0]["kind"] == kind]
        if not group:
            continue
        print(f"\n{KINDS[kind]} ({len(group)}):")
        for f, game, colour, title in group:
            b = f["board"]
            others = ", ".join(f"{b.san(chess.Move.from_uci(u))} {mm.pct(q)} {mm.colour_words(l2)}" for u, q, _, l2 in f["alts"])
            print(f"  {mm.move_no(f['ply'], colour)}{b.san(f['played'])}! — {mm.colour_words(f['loss'])}; "
                  f"{share_words(kind)} — {mm.pct(f['share'])}: {others}")
            print(f"      {title}, за {'белых' if colour == chess.WHITE else 'чёрных'}; {b.fen()}")

    if not games:
        sys.exit(f"Ни в одной партии нет игрока «{a.player}»{' этим цветом' if side is not None else ''}." if a.player
                 else "В файлах нет партий.")
    counts = ", ".join(f"{KINDS[t].lower()} — {sum(r[0]['kind'] == t for r in results)}" for t in range(len(KINDS)))
    print(f"\nПартий: {games}, ходов посмотрено: {moves}, позиций найдено: {len(results)} ({counts}).")
    if results:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as fh:
            for f, game, colour, _ in results:
                print(position_pgn(game, colour, f, a), file=fh, end="\n\n")
        print(f"Записал: {out_path}")


if __name__ == "__main__":
    main()
