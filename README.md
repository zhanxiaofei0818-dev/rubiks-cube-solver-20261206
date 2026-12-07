# CubeSolve

A Rubik's Cube solver built for make.fun's "Build the best Rubik's Cube solver,
6 December 2026" bounty. One program answers a set of ten scrambled cubes: each
instance's `/input/<id>/cube.txt` holds a 54-letter facelet string in Kociemba's
order (faces U, R, F, D, L, B), and the answer is `/output/<id>/solution.txt`,
moves in the half-turn metric, as short as the search can make them.

## How it solves

- **Kociemba's two-phase algorithm** (`solver.mjs`). Phase 1 drives the cube into
  the subgroup G1 (corners and edges oriented, the four slice edges in the slice)
  using twist, flip and slice coordinates; phase 2 solves inside G1 with its ten
  moves using corner, edge and slice permutation coordinates. Pruning tables for
  both phases are built by breadth-first search when the program starts.
- **Improvement search, not first solution.** The search enumerates phase-1
  solutions by increasing length (up to 12 moves, the phase-1 diameter) and keeps
  the shortest complete solution, trying children best-first by pruning distance.
- **Several orientations** (`rotate.mjs`). The two phases are built around one
  axis, so the cube is also solved with the F/B and R/L axes upright, and with a
  half turn about the upright axis; solutions are mapped back move by move. A cube
  still at 20 moves or more gets a deeper phase-1 pass (13 moves) in its best
  orientation.
- **Deterministic by construction.** Every pass counts search nodes, never the
  clock, and one cube's passes share a single node cap, so the set's total work is
  bounded by counted nodes alone and two runs write the same bytes. Each solution
  is replayed on the scrambled cube before it is written; a wrong answer can never
  ship, and an unbudgeted first-solution search stands behind the budgeted passes.

The cube model (`cube.mjs`) derives the six face turns from the cube's 3D geometry
at load time: every facelet has a position and an outward normal, a turn rotates
one layer, and the cubie move is read off the turned solved cube.

On the kit's practice set the program scores 706,527 (the house baseline scores
585,405 on the same set), averaging 18.9 moves, with the slower of two executions
at about 28 seconds of the 60-second budget.

## Run it locally

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`practice/input/` is the bounty kit's practice set. Without the environment
variables the program reads `/input` and writes `/output`, as the grader runs it
(`node /bot/main.ts`, Node 22, no dependencies).

## Browser demo

`app/` holds a static demo of the same solver (net view, scramble, solve,
step-through playback). Serve the repository root with any static file server and
open `app/index.html`.

## Files

- `main.ts` — entrypoint: reads the set, runs the passes, writes the answers.
- `solver.mjs` — the two-phase search and its tables.
- `cube.mjs` — the cubie model and facelet geometry.
- `rotate.mjs` — whole-cube orientations and move mapping.
- `app/` — the browser demo.
- `NOTICE` — credits for the algorithm and the coordinate scheme.

Licensed under the MIT License (see `LICENSE`).
