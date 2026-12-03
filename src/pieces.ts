import { GameObject, Mesh, createCube, createSphere, type Material, type Vec3 } from '../../messier-engine/src/engine/index';
import type { Role } from './chess.ts';

type Ring = readonly [radius: number, height: number];

function turned(name: string, profile: readonly Ring[]): Mesh {
  const segments = 32;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  profile.forEach(([radius, height], i) => {
    const [r0, y0] = profile[Math.max(0, i - 1)];
    const [r1, y1] = profile[Math.min(profile.length - 1, i + 1)];
    const normalLength = Math.hypot(y1 - y0, r1 - r0);
    for (let j = 0; j <= segments; j++) {
      const angle = j * Math.PI * 2 / segments;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      positions.push(radius * x, height, radius * z);
      normals.push((y1 - y0) * x / normalLength, (r0 - r1) / normalLength, (y1 - y0) * z / normalLength);
      uvs.push(j / segments, i / (profile.length - 1));
      if (i && j) {
        const d = i * (segments + 1) + j;
        const b = d - segments - 1;
        indices.push(b - 1, b, d, b - 1, d, d - 1);
      }
    }
  });

  return Mesh.fromArrays(name, positions, normals, uvs, indices).fixWinding();
}

const footing: readonly Ring[] = [
  [0, 0.015], [0.30, 0.015], [0.34, 0.035], [0.34, 0.095],
  [0.31, 0.125], [0.30, 0.135], [0.28, 0.18], [0.22, 0.20],
];
const bodies: Record<Role, Mesh> = {
  p: turned('Pawn', [...footing, [0.17, 0.25], [0.115, 0.43], [0.14, 0.50], [0.185, 0.52], [0.185, 0.57], [0, 0.57]]),
  n: turned('Knight pedestal', [...footing, [0.20, 0.24], [0, 0.24]]),
  b: turned('Bishop', [...footing, [0.17, 0.29], [0.112, 0.57], [0.14, 0.66], [0.19, 0.69], [0.19, 0.74],
    [0.125, 0.77], [0.16, 0.83], [0.17, 0.91], [0.145, 0.99], [0.09, 1.09], [0.025, 1.15], [0, 1.15]]),
  r: turned('Rook', [...footing, [0.20, 0.28], [0.175, 0.59], [0.20, 0.68], [0.265, 0.72], [0.265, 0.85], [0, 0.85]]),
  q: turned('Queen', [...footing, [0.21, 0.27], [0.15, 0.55], [0.128, 0.76], [0.145, 0.85], [0.21, 0.87],
    [0.21, 0.93], [0.145, 0.96], [0.17, 1.045], [0.255, 1.18], [0.23, 1.22], [0, 1.22]]),
  k: turned('King', [...footing, [0.22, 0.29], [0.175, 0.48], [0.14, 0.75], [0.16, 0.87], [0.225, 0.92], [0.23, 0.98],
    [0.17, 1.015], [0.20, 1.125], [0.21, 1.20], [0.18, 1.25], [0, 1.25]]),
};

const cube = createCube();
const sphere = createSphere(1, 24, 16);
const inlay = turned('Base inlay', [[0.340, 0.065], [0.344, 0.071], [0.344, 0.090], [0.339, 0.098]]);

// A radial fan from the center of the knight's profile keeps the angular face and ears legible at board scale.
function knightHead(): Mesh {
  const profile = [
    [-0.22, 0.24], [-0.27, 0.48], [-0.24, 0.76], [-0.13, 0.95], [-0.10, 1.09],
    [-0.01, 1.035], [0.032, 1.11], [0.09, 0.96], [0.30, 0.77], [0.31, 0.67],
    [0.22, 0.62], [0.05, 0.70], [-0.015, 0.53], [0.12, 0.24],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const i = positions.length / 3;
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(x + 0.5, y);
    return i;
  };
  for (const side of [-1, 1]) {
    const center = vertex(-0.09, 0.64, side * 0.12, 0, 0, side);
    const rim = profile.map(([x, y]) => vertex(x, y, side * 0.12, 0, 0, side));
    rim.forEach((v, i) => indices.push(center, v, rim[(i + 1) % rim.length]));
  }
  profile.forEach(([x, y], i) => {
    const [nextX, nextY] = profile[(i + 1) % profile.length];
    const length = Math.hypot(nextX - x, nextY - y);
    const nx = (y - nextY) / length;
    const ny = (nextX - x) / length;
    const a = vertex(x, y, -0.12, nx, ny, 0);
    const b = vertex(nextX, nextY, -0.12, nx, ny, 0);
    const c = vertex(nextX, nextY, 0.12, nx, ny, 0);
    const d = vertex(x, y, 0.12, nx, ny, 0);
    indices.push(a, b, c, a, c, d);
  });
  return Mesh.fromArrays('Knight head', positions, normals, uvs, indices).fixWinding();
}

const horse = knightHead();

export function meshObject(name: string, mesh: Mesh, material: Material, position: Vec3, scale?: Vec3): GameObject {
  const object = new GameObject(name);
  object.mesh = mesh;
  object.material = material;
  object.transform.position = position;
  if (scale) object.transform.scale = scale;
  return object;
}

export function sculptPiece(role: Role, surface: Material, metal: Material): GameObject {
  const root = new GameObject(role);
  const part = (name: string, mesh: Mesh, at: Vec3, scale?: Vec3, material = surface) =>
    root.add(meshObject(name, mesh, material, at, scale));

  part('Body', bodies[role], [0, 0, 0]);
  part('Inlay', inlay, [0, 0, 0], undefined, metal).castShadows = false;
  switch (role) {
    case 'p':
      part('Finial', sphere, [0, 0.665, 0], [0.163, 0.161, 0.163]);
      break;
    case 'n':
      part('Head', horse, [0, 0, 0]);
      for (const z of [-0.125, 0.125]) part('Eye', sphere, [0.105, 0.846, z], [0.027, 0.027, 0.013], metal);
      break;
    case 'b':
      part('Finial', sphere, [0, 1.142, 0], [0.058, 0.058, 0.058], metal);
      part('Mitre inlay', cube, [0.066, 0.967, 0.126], [0.023, 0.18, 0.026], metal).transform.setEulerDeg(0, 17, -34);
      part('Mitre inlay', cube, [-0.066, 0.967, -0.126], [0.023, 0.18, 0.026], metal).transform.setEulerDeg(0, 197, -34);
      break;
    case 'r':
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        const tooth = part('Merlon', cube, [Math.cos(angle) * 0.195, 0.90, Math.sin(angle) * 0.195], [0.137, 0.13, 0.13]);
        tooth.transform.setEulerDeg(0, -angle * 180 / Math.PI, 0);
      }
      break;
    case 'q':
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        part('Crown point', sphere, [Math.cos(angle) * 0.202, 1.24, Math.sin(angle) * 0.202], [0.058, 0.070, 0.058]);
      }
      part('Crown jewel', sphere, [0, 1.278, 0], [0.075, 0.084, 0.075], metal);
      break;
    case 'k':
      part('Cross upright', cube, [0, 1.37, 0], [0.081, 0.279, 0.081], metal);
      part('Cross bar', cube, [0, 1.40, 0], [0.253, 0.075, 0.081], metal);
      break;
  }
  return root;
}
