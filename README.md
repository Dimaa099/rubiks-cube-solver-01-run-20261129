# Rubik's Cube solver — make.fun rubiks-cube-solver-01-run-20261129

A multi-view Kociemba two-phase solver. Practice-set score **715,552**
(house baseline two-phase 1.0.0: 564,967), all 10 practice cubes solved in
16–20 moves, deterministic, ~21 s for the whole set locally.

## How it works

1. **Fallback.** Each cube first gets a plain two-phase solution
   (`twophase.mjs` `solve`, first hit, ≤ 22 moves), so every instance is
   always answered.
2. **Multi-view search** (`search2.mjs`, my own code). The cube is tried in
   12 views — 6 whole-cube rotations (`rot.mjs`) × the cube and its inverse.
   Per view, phase 1 is enumerated once to depth 11 and every H-state it
   reaches is ranked by `d1 + dist2` (a lower bound on the total length
   through that state); phase 2 is then run on the most promising states
   first, each under its own node cap, in two passes (cheap sweep, then a
   deep retry on the best few). Whenever a shorter solution is found, the
   target tightens and the same enumeration is reused.
3. **Budgets are node counts, never the wall clock** — a fixed per-cube
   budget (20M nodes) keeps every cube's share fair and makes two runs
   byte-identical.

The key improvement over the baseline's search: the baseline runs phase 2
to exhaustion inside the phase-1 DFS, in move order, so a few hopeless
H-states eat the whole budget before the promising ones are tried. Ranking
H-states first fixes that.

## Files

- `main.ts` — entry point, view schedule and budgets.
- `search2.mjs` — the search (enumerate phase 1, rank H-states, phase 2).
- `rot.mjs` — whole-cube rotations (24 orientations) and cube inversion.
- `cube.mjs`, `twophase.mjs` — the kit baseline's port of cubejs 1.3.2
  (MIT, see `NOTICE`): the cubie model, Kociemba coordinates, move and
  pruning tables, and the fallback solver. `twophase.mjs` additionally
  exports its tables for `search2.mjs`.
- `LICENSE-cubejs-baseline` — cubejs's own MIT licence text as shipped in
  the kit.

## Run locally

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```
