export type Side = 'w' | 'b';
export type Role = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Promotion = 'q' | 'r' | 'b' | 'n';
export type Piece = { side: Side; role: Role };
export type Move = {
  from: number;
  to: number;
  piece: Piece;
  capture?: Piece;
  promotion?: Promotion;
  special?: 'en passant' | 'king castle' | 'queen castle';
};
export type Position = {
  board: (Piece | null)[];
  turn: Side;
  castling: string;
  enPassant: number | null;
  halfmoves: number;
  fullmove: number;
};
export type RecordedMove = Move & { san: string; number: number };
export type DrawClaim = 'Threefold repetition' | 'Fifty-move rule';

export const FILES = 'abcdefgh';
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const PROMOTIONS: readonly Promotion[] = ['q', 'r', 'b', 'n'];
export const ROLES: Record<Role, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};
export const other = (side: Side): Side => side === 'w' ? 'b' : 'w';
export const col = (square: number) => square % 8;
export const row = (square: number) => Math.floor(square / 8);
export const name = (square: number) => FILES[col(square)] + (8 - row(square));
export const index = (square: string) => (8 - Number(square[1])) * 8 + FILES.indexOf(square[0]);

const STRAIGHT = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const DIAGONAL = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
const ADJACENT = [...STRAIGHT, ...DIAGONAL];
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const ROOK_RIGHTS: Partial<Record<number, string>> = { 0: 'q', 7: 'k', 56: 'Q', 63: 'K' };

function shift(square: number, x: number, y: number): number | null {
  const file = col(square) + x;
  const rank = row(square) + y;
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? rank * 8 + file : null;
}

function readPosition(fen: string): Position {
  const [layout, turn, rights, ep, halfmoves, fullmove] = fen.split(' ');
  const board: Position['board'] = [];
  for (const token of layout.replaceAll('/', '')) {
    if (/^[1-8]$/.test(token)) {
      board.push(...Array<null>(Number(token)).fill(null));
    } else {
      board.push({ side: token === token.toUpperCase() ? 'w' : 'b', role: token.toLowerCase() as Role });
    }
  }
  return {
    board,
    turn: turn as Side,
    castling: rights === '-' ? '' : rights,
    enPassant: ep === '-' ? null : index(ep),
    halfmoves: Number(halfmoves),
    fullmove: Number(fullmove),
  };
}

function attacked(board: Position['board'], square: number, side: Side): boolean {
  const has = (target: number | null, role: Role) =>
    target !== null && board[target]?.side === side && board[target]?.role === role;
  const pawnRow = side === 'w' ? 1 : -1;
  if (has(shift(square, -1, pawnRow), 'p') || has(shift(square, 1, pawnRow), 'p')) return true;
  if (KNIGHT.some(([x, y]) => has(shift(square, x, y), 'n'))) return true;

  return ADJACENT.some(([x, y]) => {
    let target = shift(square, x, y);
    if (has(target, 'k')) return true;
    while (target !== null && !board[target]) target = shift(target, x, y);
    return has(target, 'q') || has(target, x && y ? 'b' : 'r');
  });
}

export function checkedKing(position: Position): number | null {
  const king = position.board.findIndex(piece => piece?.side === position.turn && piece.role === 'k');
  return attacked(position.board, king, other(position.turn)) ? king : null;
}

function pseudoMoves(position: Position, from: number, piece: Piece): Move[] {
  const { board, enPassant } = position;
  const moves: Move[] = [];
  function add(to: number, special?: Move['special'], capture = board[to] ?? undefined) {
    if (capture?.side === piece.side || capture?.role === 'k') return;
    if (piece.role === 'p' && (row(to) === 0 || row(to) === 7)) {
      for (const promotion of PROMOTIONS) moves.push({ from, to, piece, capture, promotion });
    } else {
      moves.push({ from, to, piece, capture, special });
    }
  }

  if (piece.role === 'p') {
    const direction = piece.side === 'w' ? -1 : 1;
    const one = shift(from, 0, direction);
    if (one !== null && !board[one]) {
      add(one);
      const two = shift(one, 0, direction);
      if (row(from) === (piece.side === 'w' ? 6 : 1) && two !== null && !board[two]) add(two);
    }
    for (const x of [-1, 1]) {
      const to = shift(from, x, direction);
      if (to === null) continue;
      if (board[to]) add(to);
      const passed = board[from + x];
      if (to === enPassant && !board[to] && passed?.role === 'p' && passed.side !== piece.side) {
        add(to, 'en passant', passed);
      }
    }
    return moves;
  }

  const directions = { n: KNIGHT, b: DIAGONAL, r: STRAIGHT, q: ADJACENT, k: ADJACENT }[piece.role];
  for (const [x, y] of directions) {
    let to = shift(from, x, y);
    while (to !== null) {
      add(to);
      if (board[to] || piece.role === 'n' || piece.role === 'k') break;
      to = shift(to, x, y);
    }
  }

  if (piece.role !== 'k' || from !== (piece.side === 'w' ? 60 : 4)) return moves;
  const enemy = other(piece.side);
  if (attacked(board, from, enemy)) return moves;
  for (const direction of [1, -1]) {
    const kingSide = direction === 1;
    const rookSquare = from + (kingSide ? 3 : -4);
    const rook = board[rookSquare];
    if (!position.castling.includes(ROOK_RIGHTS[rookSquare] ?? '') || rook?.side !== piece.side || rook.role !== 'r') continue;
    const path = (kingSide ? [1, 2] : [-1, -2, -3]).map(offset => from + offset);
    if (path.some(square => board[square])) continue;
    const through = board.slice();
    through[from] = null;
    through[path[0]] = piece;
    if (!attacked(through, path[0], enemy)) add(path[1], kingSide ? 'king castle' : 'queen castle');
  }
  return moves;
}

export function afterMove(position: Position, move: Move): Position {
  const { from, to, piece, capture, special, promotion } = move;
  const board = position.board.slice();
  board[from] = null;
  board[to] = promotion ? { side: piece.side, role: promotion } : piece;
  if (special === 'en passant') board[row(from) * 8 + col(to)] = null;
  if (special === 'king castle') {
    board[from + 1] = board[from + 3];
    board[from + 3] = null;
  } else if (special === 'queen castle') {
    board[from - 1] = board[from - 4];
    board[from - 4] = null;
  }

  let castling = position.castling;
  if (piece.role === 'k') castling = castling.replace(piece.side === 'w' ? /[KQ]/g : /[kq]/g, '');
  if (piece.role === 'r' && ROOK_RIGHTS[from]) castling = castling.replace(ROOK_RIGHTS[from], '');
  if (capture?.role === 'r' && ROOK_RIGHTS[to]) castling = castling.replace(ROOK_RIGHTS[to], '');

  return {
    board,
    castling,
    turn: other(piece.side),
    enPassant: piece.role === 'p' && Math.abs(from - to) === 16 ? (from + to) / 2 : null,
    halfmoves: piece.role === 'p' || capture ? 0 : position.halfmoves + 1,
    fullmove: position.fullmove + (piece.side === 'b' ? 1 : 0),
  };
}

export function legalMoves(position: Position): Move[] {
  const { board, turn } = position;
  const king = board.findIndex(piece => piece?.side === turn && piece.role === 'k');
  const result: Move[] = [];
  board.forEach((piece, from) => {
    if (piece?.side !== turn) return;
    for (const move of pseudoMoves(position, from, piece)) {
      const target = piece.role === 'k' ? move.to : king;
      if (!attacked(afterMove(position, move).board, target, other(turn))) result.push(move);
    }
  });
  return result;
}

function notation(move: Move, legal: Move[], suffix: string): string {
  const { piece, from, to, capture, promotion, special } = move;
  if (special === 'king castle') return 'O-O' + suffix;
  if (special === 'queen castle') return 'O-O-O' + suffix;

  let prefix = piece.role === 'p' ? '' : piece.role.toUpperCase();
  if (piece.role === 'p' && capture) {
    prefix = FILES[col(from)];
  } else if (piece.role !== 'p') {
    const rivals = legal.filter(candidate => candidate.from !== from && candidate.to === to && candidate.piece.role === piece.role);
    if (rivals.length) {
      if (rivals.every(candidate => col(candidate.from) !== col(from))) prefix += FILES[col(from)];
      else if (rivals.every(candidate => row(candidate.from) !== row(from))) prefix += 8 - row(from);
      else prefix += name(from);
    }
  }
  return prefix + (capture ? 'x' : '') + name(to) + (promotion ? '=' + promotion.toUpperCase() : '') + suffix;
}

function signature(position: Position, moves: Move[]): string {
  const pieces = position.board.map(piece => piece ? (piece.side === 'w' ? piece.role.toUpperCase() : piece.role) : '.').join('');
  // A nominal en passant square changes the position only if the capture is legal.
  const ep = moves.some(move => move.special === 'en passant') ? position.enPassant : '-';
  return [pieces, position.turn, position.castling, ep].join(' ');
}

function insufficientMaterial(position: Position): boolean {
  const pieces = position.board.flatMap((piece, square) => piece && piece.role !== 'k' ? [{ role: piece.role, square }] : []);
  if (!pieces.length) return true;
  if (pieces.length === 1) return pieces[0].role === 'n' || pieces[0].role === 'b';
  return pieces.every(({ role, square }) => role === 'b' && (col(square) + row(square)) % 2 === (col(pieces[0].square) + row(pieces[0].square)) % 2);
}

export class ChessGame {
  readonly history: RecordedMove[] = [];
  private readonly repetitions = new Map<string, number>();
  private position: Position;
  private moves: Move[];
  private claimed: DrawClaim | null = null;

  constructor(fen = START) {
    this.position = readPosition(fen);
    this.moves = legalMoves(this.position);
    this.recordPosition();
  }

  get state(): Position { return this.position; }
  get check(): number | null { return checkedKing(this.position); }
  get legal(): Move[] { return this.result ? [] : this.moves; }

  get claimable(): DrawClaim | null {
    if (this.result) return null;
    return this.claimFor(this.position, this.occurrences);
  }

  get result(): { title: string; detail: string } | null {
    if (this.claimed) return { title: 'Draw', detail: this.claimed };
    if (!this.moves.length) {
      if (this.check !== null) {
        return { title: this.position.turn === 'w' ? 'Black wins' : 'White wins', detail: 'Checkmate' };
      }
      return { title: 'Draw', detail: 'Stalemate' };
    }
    if (insufficientMaterial(this.position)) return { title: 'Draw', detail: 'Insufficient material' };
    if (this.occurrences >= 5) return { title: 'Draw', detail: 'Fivefold repetition' };
    if (this.position.halfmoves >= 150) return { title: 'Draw', detail: 'Seventy-five-move rule' };
    return null;
  }

  play(from: number, to: number, promotion?: Promotion): RecordedMove | null {
    const move = this.findMove(from, to, promotion);
    if (!move) return null;
    const previous = this.moves;
    const number = this.position.fullmove;
    this.position = afterMove(this.position, move);
    this.moves = legalMoves(this.position);
    const san = notation(move, previous, this.check === null ? '' : this.moves.length ? '+' : '#');
    const record = { ...move, san, number };
    this.history.push(record);
    this.recordPosition();
    return record;
  }

  claimAfter(from: number, to: number, promotion?: Promotion): DrawClaim | null {
    const move = this.findMove(from, to, promotion);
    if (!move) return null;
    const next = afterMove(this.position, move);
    const key = signature(next, next.enPassant === null ? [] : legalMoves(next));
    return this.claimFor(next, (this.repetitions.get(key) ?? 0) + 1);
  }

  claimDraw(from?: number, to?: number, promotion?: Promotion): boolean {
    const reason = from === undefined || to === undefined ? this.claimable : this.claimAfter(from, to, promotion);
    if (!reason) return false;
    this.claimed = reason;
    return true;
  }

  private findMove(from: number, to: number, promotion?: Promotion): Move | undefined {
    return this.legal.find(move => move.from === from && move.to === to && move.promotion === promotion);
  }

  private claimFor(position: Position, occurrences: number): DrawClaim | null {
    if (occurrences >= 3) return 'Threefold repetition';
    if (position.halfmoves >= 100) return 'Fifty-move rule';
    return null;
  }

  private get occurrences(): number {
    return this.repetitions.get(signature(this.position, this.moves)) ?? 0;
  }

  private recordPosition(): void {
    const key = signature(this.position, this.moves);
    this.repetitions.set(key, (this.repetitions.get(key) ?? 0) + 1);
  }
}
