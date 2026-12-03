import {
  Animator, Engine, GameObject, Light, Material, createCube, createPlane, raycastScene,
  type AnimationClip, type Texture, type Vec3,
} from '../../messier-engine/src/engine/index';
import { FILES, ROLES, col, row, type Move, type Piece, type Position } from './chess.ts';
import { removeCapture, revealPromotion, travel } from './motion.ts';
import { meshObject, sculptPiece } from './pieces.ts';
import { makeWoodGrain, veneerTiles } from './wood.ts';

export type Mark = 'plain' | 'selected' | 'move' | 'capture' | 'last' | 'check';
type DisplayPiece = { piece: Piece; object: GameObject };
type Motion = { animator: Animator; clip: AnimationClip; finish: (continueAnimation: boolean) => void };

const stageColor: Vec3 = [0.075, 0.134, 0.11];
const boardPoint = (square: number): Vec3 => [col(square) - 3.5, 0, row(square) - 3.5];

function material(name: string, color: Vec3, roughness: number, metallic = 0): Material {
  return new Material(name, { baseColor: [...color, 1], roughness, metallic });
}

export class Board3D {
  static async create(canvas: HTMLCanvasElement, labels: HTMLElement): Promise<Board3D> {
    const [engine, grain] = await Promise.all([Engine.create(canvas), makeWoodGrain()]);
    return new Board3D(engine, canvas, labels, grain);
  }

  private readonly squares: GameObject[] = [];
  private readonly focusOutline = new GameObject('Keyboard focus');
  private readonly pieces: (DisplayPiece | null)[] = new Array(64).fill(null);
  private readonly hitSquares = new Map<GameObject, number>();
  private readonly motions = new Map<GameObject, Motion>();
  private pendingLanding: (() => void) | null = null;
  private readonly themes = {
    plain: [material('Maple veneer', [0.63, 0.46, 0.3], 0.66), material('Walnut veneer', [0.21, 0.107, 0.054], 0.63)],
    last: [material('Last move on maple', [0.64, 0.44, 0.15], 0.65), material('Last move on walnut', [0.38, 0.225, 0.067], 0.65)],
    selected: [material('Selected', [0.77, 0.53, 0.16], 0.7)],
    move: [material('Legal tile', [0.10, 0.43, 0.28], 0.7)],
    capture: [material('Capture tile', [0.61, 0.19, 0.12], 0.7)],
    check: [material('Check tile', [0.73, 0.085, 0.12], 0.7)],
  };
  private readonly ivory = material('Polished boxwood', [0.85, 0.72, 0.53], 0.37);
  private readonly ebony = material('Polished ebony', [0.052, 0.033, 0.019], 0.34);
  private readonly paleBronze = material('Champagne brass', [0.63, 0.42, 0.20], 0.35, 0.68);
  private readonly darkBronze = material('Aged brass', [0.38, 0.23, 0.10], 0.38, 0.58);
  private readonly labelNodes: HTMLElement[];
  private flipped = false;
  private active = false;

  private constructor(
    private readonly engine: Engine,
    private readonly canvas: HTMLCanvasElement,
    labels: HTMLElement,
    grain: Texture | null,
  ) {
    const { scene, camera } = engine;
    engine.showGrid = false;
    engine.useSceneCamera = false;
    scene.background = stageColor;
    scene.exposure = 1.03;
    scene.ambientColor = [0.78, 0.75, 0.66];
    scene.ambientIntensity = 0.54;
    scene.shadowDistance = 32;
    scene.shadowCascades = 2;

    const cube = createCube();
    const wood = material('Walnut frame', [0.111, 0.045, 0.023], 0.49);
    const edge = material('Brass inlay', [0.65, 0.40, 0.17], 0.40, 0.58);
    wood.baseColorTexture = grain;
    for (const veneer of [...this.themes.plain, ...this.themes.last]) veneer.baseColorTexture = grain;
    const felt = meshObject('Green baize', createPlane(100), material('Green baize', [0.018, 0.048, 0.035], 1), [0, -0.58, 0]);
    felt.castShadows = false;
    scene.add(felt);
    scene.add(meshObject('Board foot', cube, wood, [0, -0.49, 0], [8.64, 0.16, 8.64]));
    scene.add(meshObject('Board base', cube, wood, [0, -0.30, 0], [8.88, 0.30, 8.88]));
    scene.add(meshObject('Brass seam', cube, edge, [0, -0.19, 0], [8.91, 0.026, 8.91]));
    scene.add(meshObject('Board rim', cube, wood, [0, -0.090, 0], [8.83, 0.176, 8.83]));
    for (const offset of [-4.045, 4.045]) {
      scene.add(meshObject('File inlay', cube, edge, [0, 0.002, offset], [8.11, 0.009, 0.021])).castShadows = false;
      scene.add(meshObject('Rank inlay', cube, edge, [offset, 0.002, 0], [0.021, 0.009, 8.11])).castShadows = false;
    }

    const veneers = veneerTiles(cube);
    for (let square = 0; square < 64; square++) {
      const [x, , z] = boardPoint(square);
      const veneer = veneers[(row(square) * 2 + col(square) * 3 + Math.floor(col(square) / 3)) % veneers.length];
      const tile = meshObject('Square', veneer, this.tileMaterial(square, 'plain'), [x, -0.055, z], [0.998, 0.11, 0.998]);
      if (row(square) % 2) tile.transform.setEulerDeg(0, 180, 0);
      tile.castShadows = false;
      this.squares.push(scene.add(tile));
    }
    const focusMaterial = new Material('Focus outline', { baseColor: [1, 0.86, 0.56, 1], unlit: true });
    for (const edge of [-0.46, 0.46]) {
      this.focusOutline.add(meshObject('Outline edge', cube, focusMaterial, [edge, 0.012, 0], [0.036, 0.024, 0.95])).castShadows = false;
      this.focusOutline.add(meshObject('Outline edge', cube, focusMaterial, [0, 0.012, edge], [0.90, 0.024, 0.036])).castShadows = false;
    }
    this.focusOutline.visible = false;
    scene.add(this.focusOutline);
    const key = new GameObject('Warm key');
    key.light = new Light('directional', [1, 0.86, 0.68], 2.3);
    key.light.castShadows = true;
    key.transform.setEulerDeg(-64, -34, 0);
    scene.add(key);
    const fill = new GameObject('Window fill');
    fill.light = new Light('directional', [0.82, 0.91, 1], 0.77);
    fill.transform.setEulerDeg(-32, 144, 0);
    scene.add(fill);

    camera.orthographic = true;
    camera.target = [0, 0.025, 0];
    camera.far = 50;
    this.labelNodes = Array.from({ length: 16 }, () => {
      const label = document.createElement('span');
      labels.append(label);
      return label;
    });
    this.setFlipped(false);
    engine.setPlaying(true);
    engine.onAfterRender(() => {
      for (const [object, motion] of this.motions) {
        if (!motion.animator.isPlaying) this.endMotion(object, motion, true);
      }
      if (!this.motions.size) engine.stop();
    });
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  setFlipped(flipped: boolean): void {
    this.flipped = flipped;
    this.engine.camera.position = [0, 13, flipped ? -9.1 : 9.1];
    this.redraw();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.redraw();
    else {
      this.finishAnimations();
      this.engine.stop();
    }
  }

  playMove(move: Move, position: Position, animate: boolean, onLand: () => void): void {
    this.finishAnimations();
    const piece = this.pieces[move.from];
    const next = position.board[move.to];
    if (!this.active || !animate || !piece || !next) {
      onLand();
      return;
    }

    const capturedAt = move.special === 'en passant' ? row(move.from) * 8 + col(move.to) : move.to;
    const captured = this.pieces[capturedAt];
    if (captured) {
      this.pieces[capturedAt] = null;
      this.hitSquares.delete(captured.object);
      this.startMotion(captured.object, removeCapture(boardPoint(capturedAt)), () => GameObject.destroy(captured.object));
    }

    const relocate = (from: number, to: number, displayed: DisplayPiece, lane: number, settle: Motion['finish']) => {
      this.pieces[from] = null;
      this.pieces[to] = displayed;
      this.hitSquares.delete(displayed.object);
      this.startMotion(displayed.object, travel(boardPoint(from), boardPoint(to), displayed.piece.role, lane), settled => {
        this.hitSquares.set(displayed.object, to);
        settle(settled);
      });
    };
    const castle = move.special === 'king castle' || move.special === 'queen castle';
    const inward = move.piece.side === 'w' ? -1 : 1;
    if (castle) {
      const kingSide = move.special === 'king castle';
      const from = move.from + (kingSide ? 3 : -4);
      const rook = this.pieces[from];
      if (rook) relocate(from, move.from + (kingSide ? 1 : -1), rook, -inward * 0.40, () => {});
    }

    this.pendingLanding = onLand;
    relocate(move.from, move.to, piece, castle ? inward * 0.39 : 0, animated => {
      if (move.promotion) {
        this.hitSquares.delete(piece.object);
        GameObject.destroy(piece.object);
        const promoted = this.addPiece(move.to, next);
        this.pieces[move.to] = promoted;
        if (animated) this.startMotion(promoted.object, revealPromotion(), () => {});
      }
      const landing = this.pendingLanding;
      this.pendingLanding = null;
      landing?.();
    });
    piece.piece = next;
    this.redraw();
  }

  finishAnimations(notify = true): void {
    if (!notify) this.pendingLanding = null;
    for (const [object, motion] of this.motions) this.endMotion(object, motion, false);
  }

  private startMotion(object: GameObject, clip: AnimationClip, finish: Motion['finish']): void {
    const animator = object.addComponent(Animator, { clips: [clip], loop: false, playOnStart: false });
    clip.sample(0, clip.bind(object));
    animator.play(clip.name);
    this.motions.set(object, { animator, clip, finish });
  }

  private endMotion(object: GameObject, motion: Motion, continueAnimation: boolean): void {
    this.motions.delete(object);
    motion.animator.stop();
    object.removeComponent(motion.animator);
    motion.clip.sample(motion.clip.duration, motion.clip.bind(object));
    motion.finish(continueAnimation);
  }

  sync(position: Position, marks: Mark[], focused: number | null): void {
    for (let square = 0; square < 64; square++) {
      const piece = position.board[square];
      const displayed = this.pieces[square];
      if ((displayed?.piece ?? null) !== piece) {
        if (displayed) {
          this.hitSquares.delete(displayed.object);
          GameObject.destroy(displayed.object);
        }
        this.pieces[square] = piece ? this.addPiece(square, piece) : null;
      }
      this.squares[square].material = this.tileMaterial(square, marks[square]);
    }
    this.focusOutline.visible = focused !== null;
    if (focused !== null) this.focusOutline.transform.position = boardPoint(focused);
    this.redraw();
  }

  pick(clientX: number, clientY: number): number | null {
    const bounds = this.canvas.getBoundingClientRect();
    const ray = this.engine.camera.screenRay(clientX - bounds.left, clientY - bounds.top, bounds.width, bounds.height);
    const piece = raycastScene(this.engine.scene, ray, object => object.parent !== null && this.hitSquares.has(object.parent));
    if (piece?.object.parent) return this.hitSquares.get(piece.object.parent) ?? null;

    const t = -ray.origin[1] / ray.dir[1];
    const x = Math.floor(ray.origin[0] + ray.dir[0] * t + 4);
    const z = Math.floor(ray.origin[2] + ray.dir[2] * t + 4);
    return t >= 0 && x >= 0 && x < 8 && z >= 0 && z < 8 ? z * 8 + x : null;
  }

  private tileMaterial(square: number, mark: Mark): Material {
    const colors = this.themes[mark];
    return colors[(row(square) + col(square)) % colors.length];
  }

  private addPiece(square: number, piece: Piece): DisplayPiece {
    const light = piece.side === 'w';
    const object = sculptPiece(piece.role, light ? this.ivory : this.ebony, light ? this.paleBronze : this.darkBronze);
    object.name = (light ? 'White ' : 'Black ') + ROLES[piece.role];
    object.transform.position = boardPoint(square);
    if (!light && piece.role === 'n') object.transform.setEulerDeg(0, 180, 0);
    this.engine.scene.add(object);
    this.hitSquares.set(object, square);
    return { piece, object };
  }

  private redraw(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!this.active || !width || !height) return;
    const { camera } = this.engine;
    camera.aspect = width / height;
    camera.orthoSize = Math.max(4.55, 4.82 / camera.aspect);
    const sign = this.flipped ? -1 : 1;
    const project = (i: number, text: string, point: Vec3) => {
      const screen = camera.worldToScreen(point, width, height);
      if (!screen) return;
      const label = this.labelNodes[i];
      label.textContent = text;
      label.style.left = screen[0] + 'px';
      label.style.top = screen[1] + 'px';
    };
    for (let i = 0; i < 8; i++) {
      project(i, FILES[i], [i - 3.5, 0, 4.22 * sign]);
      project(i + 8, String(8 - i), [-4.23 * sign, 0, i - 3.5]);
    }
    this.engine.start();
  }

  get deviceLost(): Promise<GPUDeviceLostInfo> { return this.engine.renderer.device.lost; }
}

