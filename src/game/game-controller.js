/* game/game-controller.js — GameController: one game against Maia on a BoardController. The child moves on
   the board; Maia answers as a player of her level (`elo`). After each move of the child two judges speak:
   Maia — how often players of the child's level (`me`) make this move here (and which move they make most),
   Stockfish — the balance after it and how much the move changed it (a mark ?! / ? / ?? when it lost a lot).
   A game can start from moves already made (`moves`, UCI from the start): a stored game continued.
   judge: false — no judges at all (no 'share', no 'eval', no marks on the board): a live game, judged only after.
   The site's games are played so (app/game.js); the judges stay for the tests and a later analysis.
   No DOM of its own: it tells the screen what happens through onEvent(type, data):
     'turn'   { me }                         whose move it is now
     'move'   { me, move, san, ply }         a move was made (ply — its number from 0)
     'share'  { ply, uci, share, top }       Maia on the child's move: share 0…1; top — { uci, san, share }
     'eval'   { ply, me, before, after, mark } Stockfish on a move: scores from the child's side ({ cp } or
                                             { mate, mine }); mark — '?!' / '?' / '??' or null (child's moves)
     'over'   { result: 'win'|'loss'|'draw', reason: 'mate'|'stalemate'|'repetition'|'fifty'|'material'|'resign' }
     'error'  { engine: 'maia'|'sf', error }
   Engines are passed in (Engines by default) so tests can replace them. */
class GameController {
  constructor(board, { color = 'w', engines = Engines, elo = CONFIG.game.min, me, moves = [], delayMs = CONFIG.game.maiaMs, judge = true, onEvent } = {}) {
    this.board = board; this.judge = judge; this.color = color; this.engines = engines; this.elo = elo; this.me = me || elo; this.delayMs = delayMs;
    this.onEvent = onEvent || (() => {});
    const start = ChessCore.parseFEN(GameController.START);
    this.states = [start];            // the position after each ply (0 — the start)
    this.moves = [];                  // UCI of each ply
    this.keys = [GameController.key(start)];
    this.last = null;                 // the last move (for the board's mark)
    for (const u of moves) {          // a game continued: its moves, as far as they are legal
      const m = ChessCore.findMove(this.state, u); if (!m) break;
      const next = ChessCore.make(this.state, m);
      this.states.push(next); this.moves.push(ChessCore.uci(m)); this.keys.push(GameController.key(next)); this.last = m;
    }
    this.evals = [];                  // promises of Stockfish's score of states[i]
    this.view = null;                 // Maia's view of the position where the child moves now (a promise)
    this.over = null; this.disposed = false;
  }

  static get START() { return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'; }
  get state() { return this.states[this.states.length - 1]; }
  get myTurn() { return !this.over && this.state.turn === this.color; }
  emit(type, d) { if (!this.disposed) this.onEvent(type, d || {}); }

  start() {
    this.board.setPosition(this.state, this.color);
    if (this.last) this.board.setLastMove(this.last);
    this.board.setInteractive(null);
    this._evalAt(this.moves.length);
    if (this._checkOver()) return;
    if (this.myTurn) this._myTurn(); else this._maiaTurn();
  }
  dispose() { this.disposed = true; this.board.setInteractive(null); }

  /** The child's move from the board. */
  attempt(m) {
    if (!this.myTurn || this.busy) { this.board.reject(m); return; }
    const ply = this.moves.length, view = this.view, uci = ChessCore.uci(m);
    this.board.setInteractive(null);
    this.board.clearGlyphs();   // only the last move of the child keeps its mark
    this._play(m, true);
    if (this.judge) view.then(v => {   // Maia on the child's move — only when judging
      let top = null;
      for (const [u, p] of v.moves) if (!top || p > top.share) top = { uci: u, share: p };
      const prev = this.states[ply];
      top.san = GameController.san(prev, ChessCore.findMove(prev, top.uci));
      this.emit('share', { ply, uci, share: v.moves.get(uci) || 0, top });
    }).catch(error => this.emit('error', { engine: 'maia', error }));
    this._judge(ply, true);
    if (!this._checkOver()) this._maiaTurn();
  }

  resign() { if (this.over) return; this._finish({ winner: this.color === 'w' ? 'b' : 'w', reason: 'resign' }); }

  /* ---------- the flow ---------- */
  _myTurn() {
    const s = this.state;
    this.view = this.engines.ask(ChessCore.toFEN(s), this.moves, this.me, this.elo);
    this.view.catch(error => this.emit('error', { engine: 'maia', error }));
    this.board.setInteractive(this.color);
    this.emit('turn', { me: true });
  }
  async _maiaTurn() {
    this.busy = true;
    this.emit('turn', { me: false });
    const t0 = Date.now(), s = this.state;
    let v;
    try { v = await this.engines.ask(ChessCore.toFEN(s), this.moves, this.elo, this.me); }
    catch (error) { this.busy = false; this.emit('error', { engine: 'maia', error }); return; }
    const wait = this.delayMs - (Date.now() - t0);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    if (this.disposed || this.over) return;
    const m = ChessCore.findMove(s, v.move) || ChessCore.legal(s)[0];
    const ply = this.moves.length;
    this._play(m, false);
    this._judge(ply, false);
    this.busy = false;
    if (!this._checkOver()) this._myTurn();
  }

  _play(m, me) {
    const prev = this.state, san = GameController.san(prev, m), next = ChessCore.make(prev, m);
    const ply = this.moves.length;
    this.board.playMove(m);
    this.states.push(next); this.moves.push(ChessCore.uci(m)); this.keys.push(GameController.key(next));
    this._evalAt(ply + 1);
    this.emit('move', { me, move: m, san, ply });
  }

  /** Stockfish's score of states[i], asked once. */
  _evalAt(i) {
    if (!this.evals[i]) {
      this.evals[i] = this.engines.evaluate(ChessCore.toFEN(this.states[i]));
      this.evals[i].catch(error => this.emit('error', { engine: 'sf', error }));
    }
    return this.evals[i];
  }
  /** Stockfish on ply `ply`: the balance before and after, from the child's side, and the mark. */
  _judge(ply, me) {
    if (!this.judge) return;
    Promise.all([this._evalAt(ply), this._evalAt(ply + 1)]).then(([a, b]) => {
      const before = this._mine(a), after = this._mine(b);
      let mark = null;
      if (me) {
        const drop = GameController.chances(before) - GameController.chances(after);
        for (const [k, v] of Object.entries(CONFIG.game.marks)) if (drop >= v) mark = k;
        if (mark) this.board.showGlyph(ChessCore.sqIdx(this.moves[ply].slice(2, 4)), mark);
      }
      this.emit('eval', { ply, me, before, after, mark });
    }).catch(() => {});
  }
  /** A score from White's side → from the child's: { cp } or { mate, mine }. */
  _mine(sc) {
    if (sc.mate != null) return { mate: sc.mate, mine: sc.win === this.color };
    return { cp: this.color === 'w' ? sc.cp : -sc.cp };
  }

  _checkOver() {
    const o = GameController.outcome(this.states, this.keys);
    if (o) this._finish(o);
    return !!o;
  }
  _finish(o) {
    this.over = o;
    this.board.setInteractive(null);
    const result = o.winner ? (o.winner === this.color ? 'win' : 'loss') : 'draw';
    this.emit('over', { result, reason: o.reason });
  }

  /* ---------- rules a game needs beyond ChessCore ---------- */

  /** The winning chances of a score from one side, −1…1 (as Lichess counts them). */
  static chances(sc) {
    if (sc.mate != null) return sc.mine ? 1 : -1;
    return 2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, sc.cp)))) - 1;
  }

  /** The key of a position for repetitions: pieces, side to move, castling, en passant only if possible. */
  static key(s) {
    const ep = s.ep >= 0 && ChessCore.legal(s).some(m => m.flag === 'e') ? s.ep : -1;
    return ChessCore.toFEN(Object.assign({}, s, { ep, half: 0, full: 1 })).split(' ').slice(0, 4).join(' ');
  }

  /** Neither side can mate: kings only, a king and one minor piece, or bishops all on squares of one colour. */
  static insufficient(board) {
    const rest = [];
    for (let i = 0; i < 64; i++) { const p = board[i]; if (p && p.toLowerCase() !== 'k') rest.push([p.toLowerCase(), i]); }
    if (rest.some(([t]) => t === 'p' || t === 'r' || t === 'q')) return false;
    if (rest.length <= 1) return true;
    if (rest.every(([t]) => t === 'b')) { const c = ([, i]) => ((i >> 3) + (i & 7)) % 2; return rest.every(x => c(x) === c(rest[0])); }
    return false;
  }

  /** Is the game over after the last position: { winner: 'w'|'b'|null, reason } or null. */
  static outcome(states, keys) {
    const s = states[states.length - 1], st = ChessCore.status(s);
    if (st === 'mate') return { winner: ChessCore.other(s.turn), reason: 'mate' };
    if (st === 'stalemate') return { winner: null, reason: 'stalemate' };
    if (GameController.insufficient(s.board)) return { winner: null, reason: 'material' };
    const k = keys[keys.length - 1];
    if (keys.filter(x => x === k).length >= 3) return { winner: null, reason: 'repetition' };
    if (s.half >= 100) return { winner: null, reason: 'fifty' };
    return null;
  }

  /** A move in short notation: Nf3, exd5, Nbd2, O-O, e8=Q+, Qh5#. */
  static san(s, m) {
    const sq = ChessCore.sqName, type = ChessCore.typeOf(s.board[m.from]);
    let t;
    if (m.flag === 'k') t = 'O-O';
    else if (m.flag === 'q') t = 'O-O-O';
    else if (type === 'p') t = (m.captured ? sq(m.from)[0] + 'x' : '') + sq(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    else {
      const twins = ChessCore.legal(s).filter(o => o.to === m.to && o.from !== m.from && s.board[o.from] === s.board[m.from]);
      const f = sq(m.from);
      const dis = !twins.length ? '' : !twins.some(o => sq(o.from)[0] === f[0]) ? f[0] : !twins.some(o => sq(o.from)[1] === f[1]) ? f[1] : f;
      t = type.toUpperCase() + dis + (m.captured ? 'x' : '') + sq(m.to);
    }
    const st = ChessCore.status(ChessCore.make(s, m));
    return t + (st === 'mate' ? '#' : st === 'check' ? '+' : '');
  }
}
