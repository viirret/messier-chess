import './style.css';
import {
  ChessGame, FILES, ROLES, col, name, row,
  type Move, type Piece, type Promotion, type Role, type Side,
} from './chess.ts';
import type { Board3D, Mark } from './board3d.ts';
import { playDrawSound, playMoveSound, setSoundEnabled, stopSounds, unlockSound } from './sound.ts';

const symbols: Record<Side, Record<Role, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};
const sides: Record<Side, string> = { w: 'White', b: 'Black' };

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const match = document.getElementById(id);
  if (!match) throw new Error('Missing element: ' + id);
  return match as T;
}

const canvas = element<HTMLCanvasElement>('scene');
const coordinates = element('coordinates');
const flatView = element('flat-view');
const flatBoard = element('flat-board');
const flatFiles = element('flat-files');
const flatRanks = element('flat-ranks');
const viewButton = element<HTMLButtonElement>('view');
const restartButton = element<HTMLButtonElement>('restart');
const soundButton = element<HTMLButtonElement>('sound');
const flipButton = element<HTMLButtonElement>('flip');
const copyButton = element<HTMLButtonElement>('copy');
const claimButton = element<HTMLButtonElement>('claim');
const promotionDialog = element<HTMLDialogElement>('promotion');
const resetDialog = element<HTMLDialogElement>('reset-dialog');
const promotionOptions = element('promotion-options');
const log = element<HTMLTableSectionElement>('moves');
const scoreScroll = element('score-scroll');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const soundSetting = 'messier-chess-sound';

function savedSoundEnabled(): boolean {
  try { return window.localStorage.getItem(soundSetting) !== 'off'; }
  catch { return true; }
}

let soundEnabled = savedSoundEnabled();

function updateSoundControl() {
  setSoundEnabled(soundEnabled);
  soundButton.setAttribute('aria-pressed', String(soundEnabled));
  soundButton.textContent = soundEnabled ? 'Sound on' : 'Sound off';
}

let game = new ChessGame();
let board: Board3D | null = null;
let view3d = false;
let flipped = false;
let selected: number | null = null;
let focused = 52;
let keyboardMode = false;
let prospectiveClaims: Move[] = [];
let claimMode = false;
let showCopyStatus = 0;
let logLength = -1;

const cells = Array.from({ length: 64 }, (_, square) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'square';
  button.dataset.square = name(square);
  const piece = document.createElement('span');
  piece.setAttribute('aria-hidden', 'true');
  button.append(piece);
  button.addEventListener('focus', () => { focused = square; });
  button.addEventListener('click', () => choose(square));
  return button;
});

function arrangeFlatBoard() {
  flatBoard.append(...(flipped ? cells.slice().reverse() : cells));
  const order = Array.from({ length: 8 }, (_, i) => flipped ? 7 - i : i);
  for (const [region, entries] of [
    [flatFiles, order.map(i => FILES[i])],
    [flatRanks, order.map(i => String(8 - i))],
  ] as const) {
    region.replaceChildren(...entries.map(text => {
      const label = document.createElement('span');
      label.textContent = text;
      return label;
    }));
  }
}

function updateClaims() {
  prospectiveClaims = game.claimable ? [] : game.legal.filter(move => game.claimAfter(move.from, move.to, move.promotion));
}

function selectableMoves(): Move[] {
  return claimMode ? prospectiveClaims : game.legal;
}

function fromSelection(): Move[] {
  return selectableMoves().filter(move => move.from === selected);
}

function choose(square: number | null) {
  if (game.result) return;
  if (square === null || square === selected) {
    selected = null;
    render();
    return;
  }

  focused = square;
  const destinations = fromSelection().filter(move => move.to === square);
  if (destinations.length) {
    if (destinations[0].promotion && !claimMode) promote(destinations);
    else commit(destinations[0]);
    return;
  }

  const piece = game.state.board[square];
  selected = piece?.side === game.state.turn ? square : null;
  render();
}

function promote(moves: Move[]) {
  promotionOptions.replaceChildren();
  for (const move of moves) {
    const role = move.promotion as Promotion;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'promotion-option';
    const symbol = document.createElement('span');
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = symbols[move.piece.side][role];
    const label = document.createElement('span');
    label.textContent = ROLES[role];
    button.append(symbol, label);
    button.addEventListener('click', () => {
      promotionDialog.close();
      commit(move);
    });
    promotionOptions.append(button);
  }
  promotionDialog.showModal();
}

function commit(move: Move) {
  if (claimMode) {
    if (!game.claimDraw(move.from, move.to, move.promotion)) return;
    board?.finishAnimations();
    playDrawSound();
  } else {
    const played = game.play(move.from, move.to, move.promotion);
    if (!played) return;
    const inCheck = game.check !== null;
    const finished = game.result !== null;
    const landing = () => playMoveSound(played, inCheck, finished);
    if (board) board.playMove(played, game.state, !reducedMotion.matches, landing);
    else landing();
  }
  selected = null;
  claimMode = false;
  updateClaims();
  render();
}

function focusDescription(piece: Piece | null, square: number, mark: Mark): string {
  const descriptions: Partial<Record<Mark, string>> = {
    capture: 'capture', move: 'legal move', check: 'in check', last: 'last move', selected: 'selected',
  };
  return [name(square), piece ? sides[piece.side] + ' ' + ROLES[piece.role] : 'empty', descriptions[mark]].filter(Boolean).join(', ');
}

function render() {
  const { board: position, turn } = game.state;
  const result = game.result;
  const marks: Mark[] = new Array(64).fill('plain');
  const last = game.history.at(-1);
  if (last) {
    marks[last.from] = 'last';
    marks[last.to] = 'last';
  }
  for (const move of fromSelection()) marks[move.to] = move.capture ? 'capture' : 'move';
  if (game.check !== null) marks[game.check] = 'check';
  if (selected !== null) marks[selected] = 'selected';

  cells.forEach((cell, square) => {
    const piece = position[square];
    cell.dataset.tone = (row(square) + col(square)) % 2 ? 'dark' : 'light';
    cell.dataset.mark = marks[square];
    cell.dataset.side = piece?.side ?? '';
    cell.firstElementChild!.textContent = piece ? symbols[piece.side][piece.role] : '';
    cell.setAttribute('aria-label', focusDescription(piece, square, marks[square]));
    cell.setAttribute('aria-pressed', String(square === selected));
    cell.tabIndex = square === focused ? 0 : -1;
  });
  const keyboardFocus = keyboardMode && document.activeElement === canvas ? focused : null;
  board?.sync(game.state, marks, keyboardFocus);

  const disc = element('turn-disc');
  disc.dataset.side = result ? '' : turn;
  element('turn-title').textContent = result?.title ?? sides[turn] + ' to move';
  let detail = result?.detail ?? 'Select a piece to see its legal moves.';
  if (!result && game.check !== null) detail = 'Your king is in check.';
  if (!result && selected !== null) {
    const destinations = new Set(fromSelection().map(move => move.to)).size;
    detail = destinations ? 'Select a highlighted square.' : 'This piece has no legal moves.';
  }
  if (claimMode) detail = selected === null ? 'Select a piece to claim a draw by its next move.' : fromSelection().length
    ? 'Select a highlighted square to claim the draw.'
    : 'This piece has no move that can claim a draw.';
  element('turn-detail').textContent = detail;
  if (view3d && keyboardFocus !== null) {
    element('square-status').textContent = focusDescription(position[focused], focused, marks[focused]);
  }

  copyButton.disabled = !game.history.length;
  claimButton.hidden = !game.claimable && !prospectiveClaims.length;
  claimButton.textContent = claimMode ? 'Cancel claim' : 'Claim draw';
  renderLog();
}

function renderLog() {
  if (game.history.length === logLength) return;
  logLength = game.history.length;
  const rows = new Map<number, HTMLTableRowElement>();
  log.replaceChildren();
  for (const move of game.history) {
    let line = rows.get(move.number);
    if (!line) {
      line = log.insertRow();
      const number = document.createElement('th');
      number.scope = 'row';
      number.textContent = String(move.number);
      line.append(number);
      line.insertCell();
      line.insertCell();
      rows.set(move.number, line);
    }
    const cell = line.cells[move.piece.side === 'w' ? 1 : 2];
    cell.textContent = move.san;
    if (move === game.history.at(-1)) cell.className = 'recent';
  }
  element('empty-log').hidden = logLength > 0;
  element('move-count').textContent = logLength + (logLength === 1 ? ' move' : ' moves');
  renderCaptures();
  scoreScroll.scrollTop = scoreScroll.scrollHeight;
}

function renderCaptures() {
  const taken: Record<Side, Piece[]> = { w: [], b: [] };
  for (const move of game.history) {
    if (move.capture) taken[move.piece.side].push(move.capture);
  }
  element('captures').hidden = !taken.w.length && !taken.b.length;
  for (const [side, id] of [['w', 'captured-white'], ['b', 'captured-black']] as const) {
    const pieces = taken[side];
    const group = element(id);
    const display = document.createElement('span');
    const description = document.createElement('span');
    display.setAttribute('aria-hidden', 'true');
    display.textContent = pieces.length ? pieces.map(piece => symbols[piece.side][piece.role]).join('') : '—';
    description.className = 'sr-only';
    description.textContent = pieces.length ? pieces.map(piece => ROLES[piece.role]).join(', ') : 'None';
    group.replaceChildren(display, description);
  }
}

function keyboard(event: KeyboardEvent, is3d: boolean) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const direction = flipped ? -1 : 1;
  const moves: Record<string, number[]> = {
    ArrowUp: [0, -direction], ArrowDown: [0, direction],
    ArrowLeft: [-direction, 0], ArrowRight: [direction, 0],
  };
  if (event.key in moves) {
    event.preventDefault();
    keyboardMode = true;
    const [dx, dy] = moves[event.key];
    const nextCol = Math.max(0, Math.min(7, col(focused) + dx));
    const nextRow = Math.max(0, Math.min(7, row(focused) + dy));
    focused = nextRow * 8 + nextCol;
    render();
    if (!is3d) cells[focused].focus();
  } else if (is3d && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    keyboardMode = true;
    choose(focused);
  } else if (event.key === 'Escape') {
    claimMode = false;
    choose(null);
  }
}

function switchView(use3d: boolean) {
  view3d = use3d;
  canvas.hidden = !use3d;
  coordinates.hidden = !use3d;
  flatView.hidden = use3d;
  viewButton.textContent = use3d ? '2D view' : '3D view';
  board?.setActive(use3d);
  render();
}

function restart() {
  board?.finishAnimations(false);
  stopSounds();
  game = new ChessGame();
  selected = null;
  claimMode = false;
  focused = 52;
  updateClaims();
  render();
}

canvas.addEventListener('keydown', event => keyboard(event, true));
canvas.addEventListener('focus', () => {
  keyboardMode = canvas.matches(':focus-visible');
  render();
});
canvas.addEventListener('blur', () => { keyboardMode = false; render(); });
canvas.addEventListener('click', event => {
  keyboardMode = false;
  choose(board?.pick(event.clientX, event.clientY) ?? null);
});
flatBoard.addEventListener('keydown', event => keyboard(event, false));
document.addEventListener('pointerdown', unlockSound, { capture: true });
document.addEventListener('keydown', unlockSound, { capture: true });
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    board?.finishAnimations();
    render();
  }
});
soundButton.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  updateSoundControl();
  try { window.localStorage.setItem(soundSetting, soundEnabled ? 'on' : 'off'); } catch { /* No persistent storage. */ }
  if (soundEnabled) unlockSound();
});
viewButton.addEventListener('click', () => switchView(!view3d));
flipButton.addEventListener('click', () => {
  flipped = !flipped;
  arrangeFlatBoard();
  board?.setFlipped(flipped);
  render();
});
restartButton.addEventListener('click', () => {
  if (game.history.length && !game.result) {
    resetDialog.returnValue = '';
    resetDialog.showModal();
  } else {
    restart();
  }
});
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue === 'reset') restart();
});
claimButton.addEventListener('click', () => {
  if (game.claimable) {
    if (game.claimDraw()) {
      board?.finishAnimations();
      playDrawSound();
    }
  } else claimMode = !claimMode;
  selected = null;
  updateClaims();
  render();
  if (claimMode || claimButton.hidden) {
    if (view3d) canvas.focus();
    else cells[focused].focus();
  }
});
copyButton.addEventListener('click', async () => {
  const notation = game.history.map(move => (move.piece.side === 'w' ? move.number + '. ' : '') + move.san).join(' ');
  const status = element('copy-status');
  try {
    await navigator.clipboard.writeText(notation);
    status.textContent = 'Copied';
  } catch {
    status.textContent = 'Could not copy';
  }
  window.clearTimeout(showCopyStatus);
  showCopyStatus = window.setTimeout(() => { status.textContent = ''; }, 2500);
});

arrangeFlatBoard();
updateSoundControl();
updateClaims();
render();

function useFallback() {
  switchView(false);
  board = null;
  viewButton.disabled = true;
  viewButton.hidden = true;
  element('renderer-status').textContent = '2D view · WebGPU unavailable';
}

if (navigator.gpu) {
  const status = element('renderer-status');
  status.textContent = 'Starting 3D view…';
  import('./board3d.ts')
    .then(({ Board3D }) => Board3D.create(canvas, coordinates))
    .then(renderer => {
      board = renderer;
      viewButton.disabled = false;
      status.textContent = '';
      switchView(true);
      void renderer.deviceLost.then(useFallback);
    })
    .catch(useFallback);
} else {
  useFallback();
}
