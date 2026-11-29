// Rubiks-cube-solver-01 entry: a multi-view Kociemba two-phase solver.
//
// Approach (my own search, search2.mjs, over the kit baseline's Kociemba
// tables in twophase.mjs):
//   * a first two-phase solution per cube (the baseline's solve, first hit);
//   * then a stronger search in 12 views of the cube (6 whole-cube rotations
//     x the cube and its inverse): enumerate phase 1 once to depth 11,
//     rank the H-states by d1 + dist2, and run phase 2 on the most
//     promising first, tightening the target length whenever a shorter
//     solution is found.
// Everything is budgeted in search nodes, never the wall clock, so two
// executions write the same bytes (deterministic).
//
// Cube model (cube.mjs) and two-phase tables (twophase.mjs) are the kit's
// baseline port of cubejs 1.3.2 (MIT, see NOTICE); rot.mjs (whole-cube
// rotations) and search2.mjs (the search) are my own code.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';
import { enumeratePhase1, attemptPhase2 } from './search2.mjs';
import { ROTATIONS, rotateFacelets, unrotateMoves, inverseCube, invertMoves } from './rot.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---- deterministic work budgets (node counts, never the clock) ----
// A per-cube budget keeps every cube's share fair: an early cube cannot
// starve a later one. TOTAL_BUDGET is only a backstop for the whole set.
const TOTAL_BUDGET = 200000000; // whole set, all cubes and views
const CUBE_BUDGET = 20000000;   // one cube, fallback included
const ENUM_NODES = 2500000;     // one phase-1 enumeration (depth 11 ~1.7M)
const ATT_NODES = 2000000;      // one attempt round on a view's candidates
const ROUNDS = 3;               // tightening rounds per view

let spentTotal = 0;

// The 6 axis views: one rotation per face becoming U.
const AXIS = [];
for (let f = 0; f < 6; f++) AXIS.push(ROTATIONS.find((r) => r.sigma[f] === 0));

initTables();

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);

  // Fallback: a first two-phase solution (always valid, always kept).
  let spentCube = 0;
  let r = solve(cube, { maxLength: 22, first: true });
  spentTotal += r.nodes;
  spentCube += r.nodes;
  let best = r.moves.length;
  let bestMoves = r.moves;

  const tryView = (c2, mapBack) => {
    if (spentTotal >= TOTAL_BUDGET || spentCube >= CUBE_BUDGET || best <= 16) return;
    const e = enumeratePhase1(c2, { d1max: 11, nodes: ENUM_NODES, maxTotal: 22 });
    spentTotal += e.nodes;
    spentCube += e.nodes;
    if (e.candidates.length === 0) return;
    for (let round = 0; round < ROUNDS && best > 16; round++) {
      if (spentTotal >= TOTAL_BUDGET || spentCube >= CUBE_BUDGET) break;
      const a = attemptPhase2(e.candidates, best - 1, ATT_NODES);
      spentTotal += a.nodes;
      spentCube += a.nodes;
      if (!a.moves) break;
      best = a.moves.length;
      bestMoves = mapBack(a.moves);
    }
  };

  if (best > 16) {
    for (const rot of AXIS) {
      const c2 = Cube.fromFacelets(rotateFacelets(facelets, rot));
      tryView(c2, (mv) => unrotateMoves(mv, rot));
      if (best <= 16 || spentTotal >= TOTAL_BUDGET || spentCube >= CUBE_BUDGET) break;
    }
  }
  if (best > 17 && spentTotal < TOTAL_BUDGET && spentCube < CUBE_BUDGET) {
    const invFacelets = inverseCube(cube).toFacelets();
    for (const rot of AXIS) {
      const c2 = Cube.fromFacelets(rotateFacelets(invFacelets, rot));
      tryView(c2, (mv) => invertMoves(unrotateMoves(mv, rot)));
      if (best <= 16 || spentTotal >= TOTAL_BUDGET || spentCube >= CUBE_BUDGET) break;
    }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), bestMoves.map(moveName).join(' ') + '\n');
}
