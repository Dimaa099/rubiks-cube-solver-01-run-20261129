// Whole-cube rotations for the Rubik's solver (my own code).
// A rotation is a proper 3x3 signed-permutation matrix M acting on the
// facelet positions. The rotated cube's facelet string is the position
// permutation plus a relabelling of colours by the induced face map sigma,
// so the centres match the fixed frame again (a rotated cube is a valid
// cube in the standard frame). A move on face g of the rotated cube is a
// move on face sigma^-1(g) of the original cube, same suffix.
import { Cube } from './cube.mjs';

export const FACES = 'URFDLB';

// position (x,y,z) of facelet (face, row, col), rows read as seen from outside.
function posOf(face, r, c) {
  switch (face) {
    case 0: return [c - 1, 1, r - 1];      // U
    case 1: return [1, 1 - r, 1 - c];      // R
    case 2: return [c - 1, 1 - r, 1];      // F
    case 3: return [c - 1, -1, 1 - r];     // D
    case 4: return [-1, 1 - r, c - 1];     // L
    case 5: return [1 - c, 1 - r, -1];     // B
  }
}
const NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const keyOf = (p, n) => p.join(',') + '|' + n.join(',');
const INDEX = new Map();
for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
  INDEX.set(keyOf(posOf(f, r, c), NORMAL[f]), f * 9 + r * 3 + c);

const matVec = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
const matMul = (A, B) => A.map((row) => B[0].map((_, j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
const matKey = (M) => M.flat().join(',');

// Build one rotation from a matrix: {perm, sigma, sigmaInv}.
// perm[newIdx] = oldIdx; sigma[oldFace] = newFace; rotated string s2[perm[i]] = sigmaLetter(s[i]).
function fromMatrix(M) {
  const perm = new Array(54);
  const sigma = new Array(6);
  for (let f = 0; f < 6; f++) {
    const n2 = matVec(M, NORMAL[f]);
    sigma[f] = NORMAL.findIndex((n) => n[0] === n2[0] && n[1] === n2[1] && n[2] === n2[2]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const oldIdx = f * 9 + r * 3 + c;
      const newIdx = INDEX.get(keyOf(matVec(M, posOf(f, r, c)), n2));
      perm[newIdx] = oldIdx;
    }
  }
  const sigmaInv = new Array(6);
  for (let f = 0; f < 6; f++) sigmaInv[sigma[f]] = f;
  return { perm, sigma, sigmaInv, key: matKey(M) };
}

const ROT_X = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]; // +90 deg about +x
const ROT_Y = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]; // +90 deg about +y
const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** All 24 whole-cube rotations, identity first. */
export const ROTATIONS = (() => {
  const seen = new Map();
  const queue = [ID];
  seen.set(matKey(ID), ID);
  while (queue.length) {
    const M = queue.shift();
    for (const G of [ROT_X, ROT_Y]) {
      const N = matMul(G, M);
      if (!seen.has(matKey(N))) { seen.set(matKey(N), N); queue.push(N); }
    }
  }
  return [...seen.values()].map(fromMatrix);
})();

/** Facelet string of the cube rotated by rot (relabelled so centres match). */
export function rotateFacelets(s, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = FACES[rot.sigma[FACES.indexOf(s[rot.perm[i]])]];
  return out.join('');
}

/** Map a move number of the rotated frame back to the original frame. */
export function unrotateMove(m, rot) {
  const face = (m / 3) | 0;
  return rot.sigmaInv[face] * 3 + (m % 3);
}
export const unrotateMoves = (moves, rot) => moves.map((m) => unrotateMove(m, rot));

/** Inverse cube (cubie level): solving it and inverting the solution solves the original. */
export function inverseCube(cube) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[cube.cp[i]] = i;
    inv.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[cube.ep[i]] = i;
    inv.eo[cube.ep[i]] = cube.eo[i];
  }
  return inv;
}

/** Invert a move sequence: reverse order, quarter <-> counter-quarter. */
export function invertMoves(moves) {
  return moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (m % 3 === 0 ? 2 : m % 3 === 2 ? 0 : 1));
}
