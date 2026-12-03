import {
  Engine, GameObject, Light, Material, createCube, raycastScene, type Vec3,
} from '../../messier-engine/src/engine/index';
import { FILES, ROLES, col, row, type Piece, type Position } from './chess.ts';
import { meshObject, sculptPiece } from './pieces.ts';

export type Mark = 'plain' | 'selected' | 'move' | 'capture' | 'last' | 'check';
type DisplayPiece = { piece: Piece; object: GameObject };

const stageColor: Vec3 = [0.086, 0.078, 0.1];
const boardPoint = (square: number): Vec3 => [col(square) - 3.5, 0, row(square) - 3.5];

function material(name: string, color: Vec3, roughness: number, metallic = 0): Material {
  return new Material(name, { baseColor: [...color, 1], roughness, metallic });
}

export class Board3D {
  static async create(canvas: HTMLCanvasElement, labels: HTMLElement): Promise<Board3D> {
    return new Board3D(await Engine.create(canvas), canvas, labels);
  }

  private readonly squares: GameObject[] = [];
  private readonly focusOutline = new GameObject('Keyboard focus');
  private readonly pieces: (DisplayPiece | null)[] = new Array(64).fill(null);
  private readonly hitSquares = new Map<GameObject, number>();
  private readonly themes = {
    plain: [material('Warm limestone', [0.56, 0.45, 0.36], 0.77), material('Plum slate', [0.16, 0.12, 0.19], 0.77)],
    last: [material('Trail honey', [0.54, 0.34, 0.13], 0.72), material('Trail amber', [0.29, 0.18, 0.075], 0.72)],
    selected: [material('Selected', [0.79, 0.52, 0.16], 0.7)],
    move: [material('Legal tile', [0.10, 0.43, 0.28], 0.7)],
    capture: [material('Capture tile', [0.61, 0.19, 0.12], 0.7)],
    check: [material('Check tile', [0.73, 0.085, 0.12], 0.7)],
  };
  private readonly ivory = material('Ivory ceramic', [0.79, 0.67, 0.50], 0.32);
  private readonly obsidian = material('Obsidian ceramic', [0.066, 0.065, 0.102], 0.30, 0.15);
  private readonly paleBronze = material('Pale bronze', [0.66, 0.39, 0.16], 0.3, 0.63);
  private readonly darkBronze = material('Dark bronze', [0.39, 0.22, 0.13], 0.31, 0.55);
  private readonly labelNodes: HTMLElement[];
  private flipped = false;
  private active = false;

  private constructor(
    private readonly engine: Engine,
    private readonly canvas: HTMLCanvasElement,
    labels: HTMLElement,
  ) {
    const { scene, camera } = engine;
    engine.showGrid = false;
    engine.useSceneCamera = false;
    scene.background = stageColor;
    scene.exposure = 1.08;
    scene.ambientColor = [0.69, 0.65, 0.85];
    scene.ambientIntensity = 0.68;
    scene.shadowDistance = 32;
    scene.shadowCascades = 2;

    const cube = createCube();
    const wood = material('Dark walnut', [0.075, 0.031, 0.023], 0.46);
    const edge = material('Brass trim', [0.52, 0.29, 0.11], 0.34, 0.62);
    scene.add(meshObject('Board base', cube, wood, [0, -0.34, 0], [8.62, 0.37, 8.62]));
    scene.add(meshObject('Brass seam', cube, edge, [0, -0.19, 0], [8.67, 0.055, 8.67]));
    scene.add(meshObject('Board rim', cube, wood, [0, -0.10, 0], [8.57, 0.17, 8.57]));

    for (let square = 0; square < 64; square++) {
      const [x, , z] = boardPoint(square);
      const tile = meshObject('Square', cube, this.tileMaterial(square, 'plain'), [x, -0.055, z], [0.998, 0.11, 0.998]);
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
    key.light = new Light('directional', [1, 0.83, 0.65], 2.4);
    key.light.castShadows = true;
    key.transform.setEulerDeg(-56, -34, 0);
    scene.add(key);
    const fill = new GameObject('Cool fill');
    fill.light = new Light('directional', [0.69, 0.75, 1], 1.05);
    fill.transform.setEulerDeg(-32, 144, 0);
    scene.add(fill);

    camera.orthographic = true;
    camera.target = [0, 0.06, 0];
    camera.far = 50;
    this.labelNodes = Array.from({ length: 16 }, () => {
      const label = document.createElement('span');
      labels.append(label);
      return label;
    });
    this.setFlipped(false);
    engine.onAfterRender(() => engine.stop());
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  setFlipped(flipped: boolean): void {
    this.flipped = flipped;
    this.engine.camera.position = [0, 13.5, flipped ? -8.0 : 8.0];
    this.redraw();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.redraw();
    else this.engine.stop();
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
    const object = sculptPiece(piece.role, light ? this.ivory : this.obsidian, light ? this.paleBronze : this.darkBronze);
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
    camera.orthoSize = Math.max(4.65, 4.93 / camera.aspect);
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
      project(i, FILES[i], [i - 3.5, 0, 4.46 * sign]);
      project(i + 8, String(8 - i), [-4.47 * sign, 0, i - 3.5]);
    }
    // A turn changes the scene once. Future motion can keep frames running while a transition is active.
    this.engine.start();
  }

  get deviceLost(): Promise<GPUDeviceLostInfo> { return this.engine.renderer.device.lost; }
}

