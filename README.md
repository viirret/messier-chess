# Messier Chess

Play a local two-player match in the browser. White moves first. Select a piece, then select a highlighted destination. Green squares are legal moves to empty squares. Red squares are captures, including en passant. The move log uses standard algebraic notation and can be copied to the clipboard.

The game supports castling on either side, all four promotion choices, pins, checkmate, stalemate, and draws by insufficient material, repetition, or the move count. **Claim draw** appears when the current player can claim a draw, including when a specific intended move would qualify.

**Flip board** changes the viewing side. You can play with the mouse, touch, or the keyboard. Use the arrow keys to navigate, Enter or Space to select, and Escape to clear a selection. The game opens in 3D on a browser with WebGPU and offers a 2D view for other browsers and hardware. Use **Sound on/off** to mute or restore the piece and game sounds. The 3D board follows your system’s reduced motion setting.

## Run locally

Use Node.js 22+ and place the [Messier Engine](https://github.com/anteroul/messier-engine) checkout next to this repository. The game was built against engine commit `9a86ebc`. Install the engine dependencies once, then start the game from this directory.

```sh
npm ci --prefix ../messier-engine
npm run dev
```

Open the localhost URL printed by Vite. Run `npm test` for chess rules and `npm run build` to generate `dist/index.html`. Open that file directly in your browser to play offline. The same file can be served with `npm run preview` or on a static host.

## Source

- `src/chess.ts` handles positions, move legality, draw claims, and notation.
- `src/board3d.ts` maps the rules state to a Messier scene and handles picking. It uses walnut and maple squares, brass inlay, and a green baize table.
- `src/pieces.ts` builds meshes for the six piece types. `src/main.ts` connects the game state to the board, input, and move log.

- `src/motion.ts` defines Messier clips for piece movement, captures, castling, and promotion.
- `src/sound.ts` creates the wood taps and game cues with Messier’s sound synthesizer.
