import assert from 'node:assert/strict';
import test from 'node:test';
import { ChessGame, afterMove, index, legalMoves, name } from '../src/chess.ts';

const play = (game, ...moves) => moves.map(([from, to, promotion]) => {
  const move = game.play(index(from), index(to), promotion);
  assert.ok(move, from + ' to ' + to + ' should be legal');
  return move.san;
});

const destinations = (game, from) => game.legal.filter(move => move.from === index(from)).map(move => name(move.to));
const boardPiece = (game, square) => game.state.board[index(square)];

function perft(position, depth) {
  const moves = legalMoves(position);
  if (depth === 1) return moves.length;
  return moves.reduce((count, move) => count + perft(afterMove(position, move), depth - 1), 0);
}

test('standard move generation counts for the opening and Kiwipete', () => {
  const starting = new ChessGame().state;
  assert.equal(perft(starting, 4), 197281);
  const kiwipete = new ChessGame('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1').state;
  assert.equal(perft(kiwipete, 3), 97862);
  const enPassantEndgame = new ChessGame('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1').state;
  assert.equal(perft(enPassantEndgame, 4), 43238);
});

test('both castles move the rook, and an attacked crossing square blocks castling', () => {
  const game = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.deepEqual(play(game, ['e1', 'g1'], ['e8', 'c8']), ['O-O', 'O-O-O']);
  assert.deepEqual(boardPiece(game, 'f1'), { side: 'w', role: 'r' });
  assert.deepEqual(boardPiece(game, 'd8'), { side: 'b', role: 'r' });
  assert.equal(boardPiece(game, 'h1'), null);
  assert.equal(boardPiece(game, 'a8'), null);
  const throughCheck = new ChessGame('r3kr1r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.ok(!destinations(throughCheck, 'e1').includes('g1'));
  assert.ok(destinations(throughCheck, 'e1').includes('c1'));
});

test('en passant removes the passed pawn and expires after one turn', () => {
  const sequence = [['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5']];
  const game = new ChessGame();
  play(game, ...sequence);
  assert.deepEqual(play(game, ['e5', 'd6']), ['exd6']);
  assert.equal(boardPiece(game, 'd5'), null);
  assert.deepEqual(boardPiece(game, 'd6'), { side: 'w', role: 'p' });

  const delayed = new ChessGame();
  play(delayed, ...sequence, ['h2', 'h3'], ['a6', 'a5']);
  assert.ok(!destinations(delayed, 'e5').includes('d6'));
  const pinned = new ChessGame('k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  assert.ok(!destinations(pinned, 'e5').includes('d6'));
});

test('promotion requires a choice and supports underpromotion', () => {
  const game = new ChessGame('7k/P7/8/8/8/8/8/7K w - - 0 1');
  const promotions = game.legal.filter(move => move.to === index('a8')).map(move => move.promotion);
  assert.deepEqual(promotions, ['q', 'r', 'b', 'n']);
  assert.equal(game.play(index('a7'), index('a8')), null);
  assert.deepEqual(play(game, ['a7', 'a8', 'n']), ['a8=N']);
  assert.deepEqual(boardPiece(game, 'a8'), { side: 'w', role: 'n' });
  assert.deepEqual(game.result, { title: 'Draw', detail: 'Insufficient material' });
});

test('notation disambiguates two legal moves, and distinguishes mate from stalemate', () => {
  const rivals = new ChessGame('4k3/8/8/8/8/8/3N3N/4K3 w - - 0 1');
  assert.deepEqual(play(rivals, ['d2', 'f3']), ['Ndf3']);
  const game = new ChessGame();
  assert.deepEqual(play(game, ['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']), ['f3', 'e5', 'g4', 'Qh4#']);
  assert.deepEqual(game.result, { title: 'Black wins', detail: 'Checkmate' });
  assert.equal(game.legal.length, 0);
  const stalled = new ChessGame('k7/8/1QK5/8/8/8/8/8 b - - 0 1');
  assert.deepEqual(stalled.result, { title: 'Draw', detail: 'Stalemate' });
});

test('draws can be claimed by an intended move or automatically end after fivefold repetition', () => {
  const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
  const game = new ChessGame();
  play(game, ...cycle, ...cycle.slice(0, 3));
  assert.equal(game.claimable, null);
  assert.equal(game.claimAfter(index('f6'), index('g8')), 'Threefold repetition');
  assert.ok(game.claimDraw(index('f6'), index('g8')));
  assert.equal(game.history.length, 7);
  assert.deepEqual(game.result, { title: 'Draw', detail: 'Threefold repetition' });

  const repeated = new ChessGame();
  for (let i = 0; i < 4; i++) play(repeated, ...cycle);
  assert.deepEqual(repeated.result, { title: 'Draw', detail: 'Fivefold repetition' });
});

test('fifty-move claims and the automatic seventy-five-move draw preserve mate priority', () => {
  const game = new ChessGame('7k/8/8/8/8/8/8/R6K w - - 99 50');
  assert.equal(game.claimAfter(index('a1'), index('a2')), 'Fifty-move rule');
  play(game, ['a1', 'a2']);
  assert.equal(game.claimable, 'Fifty-move rule');
  const automatic = new ChessGame('7k/8/8/8/8/8/8/R6K w - - 149 75');
  play(automatic, ['a1', 'a2']);
  assert.deepEqual(automatic.result, { title: 'Draw', detail: 'Seventy-five-move rule' });
  const mate = new ChessGame('7k/8/5KQ1/8/8/8/8/8 w - - 149 75');
  assert.deepEqual(play(mate, ['g6', 'g7']), ['Qg7#']);
  assert.deepEqual(mate.result, { title: 'White wins', detail: 'Checkmate' });
});
