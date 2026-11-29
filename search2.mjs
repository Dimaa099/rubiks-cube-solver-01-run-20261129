// My own two-phase search for the Rubik's solver (v2).
//
// The kit baseline's solve() runs phase 2 to exhaustion inside the phase-1
// DFS, in move order, so a few hopeless H-states eat the whole node budget
// before the promising ones are ever tried. This search instead:
//   (1) enumerates phase 1 once to a depth cap, collecting every H-state it
//       reaches, ranked by d1 + dist2 (a lower bound on the total length
//       through that state);
//   (2) runs phase 2 on the most promising states first, each under its own
//       node cap, in two passes (cheap sweep, then deep retry on the best).
// The enumeration is reused across tightening rounds: a tighter target only
// filters the same candidate list.
// Deterministic: every budget is a node count, never the clock.
//
// Tables and coordinates come from twophase.mjs (the kit's baseline port of
// cubejs's Kociemba tables); the search strategy and driver here are mine.
import { T, COORD, NEXT1, NEXT2, MOVES2, PARITY_MOVE } from './twophase.mjs';

const N_SLICE1 = 495;
const N_SLICE2 = 24;

const dist1 = (flip, twist, slice) =>
  Math.max(T.sliceFlip[N_SLICE1 * flip + slice], T.sliceTwist[N_SLICE1 * twist + slice]);
const dist2 = (urtodf, urftodlf, frtobr, parity) =>
  Math.max(
    T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
    T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
  );

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

/**
 * Enumerate phase 1 to depth `d1max` for `cube`. Returns {candidates, nodes}:
 * every H-state reached (as a phase-2 start), with its lower-bound total.
 * `maxTotal`: only keep states with d1 + dist2 <= maxTotal (22 covers all).
 * Node budget `nodes` caps the enumeration (deterministic stop).
 */
export function enumeratePhase1(cube, { d1max = 11, nodes = 5000000, maxTotal = 22 } = {}) {
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  let spent = 0;
  let stop = false;
  const path = new Int8Array(32);
  const candidates = [];

  function phase1(depth, flip, twist, slice, urftodlf, frtobr, parity, urtoul, ubtodf, last) {
    if (stop) return;
    if (++spent > nodes) { stop = true; return; }
    const d1 = dist1(flip, twist, slice);
    if (d1 === 0) {
      const urtodf = T.merge[urtoul * 336 + ubtodf];
      const d2 = dist2(urtodf, urftodlf, frtobr, parity);
      if (depth + d2 <= maxTotal) {
        candidates.push({
          total: depth + d2, d1: depth, d2,
          urtodf, urftodlf, frtobr, parity, last,
          path: Array.from(path.subarray(0, depth)),
        });
      }
    }
    if (depth === d1max) return;
    if (d1 > d1max - depth) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        T.flip[flip * 18 + m], T.twist[twist * 18 + m],
        (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0,
        T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m],
        PARITY_MOVE[parity][m],
        T.URtoUL[urtoul * 18 + m], T.UBtoDF[ubtodf * 18 + m],
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  phase1(0, flip0, twist0, slice0, urftodlf0, frtobr0, parity0, urtoul0, ubtodf0, 6);
  candidates.sort((a, b) => a.total - b.total || a.d1 - b.d1);
  const seen = new Set();
  const uniq = [];
  for (const c of candidates) {
    const key = c.urtodf + ',' + c.urftodlf + ',' + c.frtobr + ',' + c.parity + ',' + c.last;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(c);
  }
  return { candidates: uniq, nodes: spent, complete: !stop };
}

/**
 * Try to solve from the enumerated candidates with total <= `target`.
 * Two passes: a cheap sweep over all candidates, then a deep retry on the
 * few best. Returns {moves, nodes} (moves null when nothing fits).
 */
export function attemptPhase2(candidates, target, nodes) {
  let spent = 0;
  let stop = false;
  const p2path = new Int8Array(32);

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last, cap, start) {
    if (++spent > nodes || spent - start > cap) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const moves = last === 6 ? MOVES2 : NEXT2[last];
    for (let k = 0; k < moves.length; k++) {
      const m = moves[k];
      p2path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0, cap, start)) return true;
      if (stop) return false;
    }
    return false;
  }

  const pool = candidates.filter((c) => c.total <= target);
  if (pool.length === 0) return { moves: null, nodes: 0 };

  // Pass 1: cheap sweep, small cap each.
  const sweepCap = 30000;
  for (const c of pool) {
    if (spent >= nodes) break;
    for (let d2 = c.d2; d2 <= target - c.d1; d2++) {
      const start = spent;
      stop = false;
      if (phase2(0, d2, c.urtodf, c.urftodlf, c.frtobr, c.parity, 6, sweepCap, start)) {
        return { moves: c.path.concat(Array.from(p2path.subarray(0, d2))), nodes: spent };
      }
      if (stop && spent - start >= sweepCap) break; // cap hit: next candidate
      if (spent >= nodes) break;
    }
    stop = false;
  }
  // Pass 2: deep retry on the best few with the remaining budget.
  const deepCap = Math.max(100000, nodes - spent);
  for (const c of pool.slice(0, 12)) {
    if (spent >= nodes) break;
    for (let d2 = c.d2; d2 <= target - c.d1; d2++) {
      const start = spent;
      stop = false;
      if (phase2(0, d2, c.urtodf, c.urftodlf, c.frtobr, c.parity, 6, deepCap, start)) {
        return { moves: c.path.concat(Array.from(p2path.subarray(0, d2))), nodes: spent };
      }
      if (stop) break;
      if (spent >= nodes) break;
    }
    stop = false;
  }
  return { moves: null, nodes: spent };
}
