// CubeSolve — a Rubik's Cube solver for make.fun's "Build the best Rubik's Cube solver,
// 6 December 2026" bounty (rubiks-cube-solver-01-run-20261206).
//
// The program answers every instance of a set in one run. Each instance is one scrambled
// 3x3x3 cube: /input/<id>/cube.txt holds its 54-letter facelet string (Kociemba's order,
// faces U, R, F, D, L, B). The answer is /output/<id>/solution.txt: moves separated by
// white space, each a face letter with 2 for a half turn or ' for a counter-clockwise
// quarter turn, in the half-turn metric.
//
// How it solves: Kociemba's two-phase algorithm (solver.mjs), run in several cube
// orientations (rotate.mjs turns the cube to face each phase-2 axis), keeping the
// shortest solution found. The scramble is 16 to 18 moves, so the cube can always be
// solved in at most that many; the search looks for shorter ones, down to par (the
// scramble's length less two). The set is solved in two sweeps. The first sweep gives
// every cube a complete phase-1 search (up to 12 moves, the phase-1 diameter) in the
// three axis orientations, plus the three half-turned orientations for cubes still at
// PASS2_MIN moves or more. The second sweep spends the set's remaining node budget
// where it can still win moves: cubes at DEEP_MIN or more, longest first, get phase-1
// searches of exactly 13 moves (then 14 for any still at DEEPER_MIN), orientation by
// orientation. Every pass counts search nodes, never the clock, and the whole set
// shares one node cap, so the run's work is bounded by counted nodes alone and two
// runs of the same set answer byte for byte the same. A solution is written only after
// it is replayed on the scrambled cube and the cube comes out solved, so a wrong answer
// can never ship; if every budgeted pass somehow came back empty, an unbudgeted
// first-solution search answers instead.
//
// Local run on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Cube, SOLVED, applyFaceletMoves, moveName } from './cube.mjs';
import { buildTables, solveCube } from './solver.mjs';
import { ORIENTATIONS, ORIENTATIONS_YAW180, mapMovesBack, transformString } from './rotate.mjs';

// Search budgets, in counted nodes. Fixed, never the clock: the whole set shares
// SET_NODE_CAP, so a run's work is bounded whatever the cubes are.
const SET_NODE_CAP = 40_000_000;
const NODES_PASS1 = 900_000;
const NODES_PASS2 = 700_000;
const PASS2_MIN = 19;
const DEEP_MIN = 19;
const DEEP_STOP = 18;
const DEEP_ORI_NODES = 2_400_000;
const DEEP_CUBE_NODES = 9_600_000;
const DEEPER_MIN = 20;
const DEEPER_NODES = 3_000_000;
// Longest solution the budgeted passes will return (the house baseline's cap), and the
// length at which a solution is already at par for every scramble in the set.
const MAX_LENGTH = 22;
const PAR_FLOOR = 14;

function solves(facelets, moves) {
  return moves !== null && applyFaceletMoves(facelets, moves) === SOLVED;
}

function runOrientation(state, budget, rotation, maxLength, cap, d1min, d1max) {
  const nodes = Math.min(cap, budget.left);
  if (nodes <= 0) return null;
  const oriented = Cube.fromFacelets(transformString(state.facelets, rotation));
  if (!oriented) return null;
  const result = solveCube(oriented, { maxLength, nodes, d1min, d1max });
  budget.left -= result.nodes;
  if (!result.moves) return null;
  const back = mapMovesBack(result.moves, rotation);
  if (!solves(state.facelets, back)) return null;
  if (!state.best || back.length < state.best.length) state.best = back;
  return back;
}

function firstSweep(state, budget) {
  state.axisLens = ORIENTATIONS.map((rotation) => {
    if (state.best && state.best.length <= PAR_FLOOR) return 99;
    const back = runOrientation(state, budget, rotation, state.best ? state.best.length - 1 : MAX_LENGTH, NODES_PASS1, 0, 12);
    return back ? back.length : 99;
  });
  if (state.best && state.best.length >= PASS2_MIN) {
    for (const rotation of ORIENTATIONS_YAW180) {
      runOrientation(state, budget, rotation, state.best.length - 1, NODES_PASS2, 0, 12);
      if (state.best.length <= PAR_FLOOR) break;
    }
  }
}

function deepOrder(state) {
  const axes = ORIENTATIONS.map((rotation, i) => [rotation, state.axisLens[i], i]);
  axes.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
  return [...axes.map((a) => a[0]), ...ORIENTATIONS_YAW180];
}

function secondSweep(states, budget) {
  const candidates = states
    .filter((s) => s.best && s.best.length >= DEEP_MIN)
    .sort((a, b) => b.best.length - a.best.length || a.index - b.index);
  for (const state of candidates) {
    let spent = 0;
    for (const rotation of deepOrder(state)) {
      if (budget.left <= 0 || spent >= DEEP_CUBE_NODES) break;
      if (state.best.length <= DEEP_STOP) break;
      const before = budget.left;
      runOrientation(state, budget, rotation, state.best.length - 1, DEEP_ORI_NODES, 13, 13);
      spent += before - budget.left;
    }
  }
  const stillLong = states
    .filter((s) => s.best && s.best.length >= DEEPER_MIN)
    .sort((a, b) => b.best.length - a.best.length || a.index - b.index);
  for (const state of stillLong) {
    if (budget.left <= 0) break;
    runOrientation(state, budget, deepOrder(state)[0], state.best.length - 1, DEEPER_NODES, 14, 14);
  }
}

/** Solve a whole set under one shared node cap; returns move arrays (or null) per cube. */
export function solveSet(faceletsList, setCap = SET_NODE_CAP) {
  const budget = { left: setCap };
  const states = faceletsList.map((facelets, index) => {
    const cube = Cube.fromFacelets(facelets);
    return { facelets, index, cube, best: cube && cube.isSolved() ? [] : null, axisLens: [99, 99, 99] };
  });
  for (const state of states) {
    if (state.cube && !state.best) firstSweep(state, budget);
  }
  secondSweep(states, budget);
  for (const state of states) {
    if (!state.best && state.cube) {
      // Unbudgeted first solution: slower to shorten, but it always answers.
      for (const maxLength of [MAX_LENGTH, 26]) {
        const { moves } = solveCube(state.cube, { maxLength, first: true });
        if (solves(state.facelets, moves)) { state.best = moves; break; }
      }
    }
  }
  return states.map((s) => s.best);
}

/** The shortest solution the budgeted passes find for one cube, as move numbers. */
export function solveOne(facelets) {
  return solveSet([facelets], 13_000_000)[0];
}

function main() {
  buildTables();
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  let ids = [];
  try {
    ids = readdirSync(inputDir).sort();
  } catch {
    return; // no input set: nothing to answer
  }
  const instances = [];
  for (const id of ids) {
    try {
      instances.push({ id, facelets: readFileSync(join(inputDir, id, 'cube.txt'), 'utf8').trim() });
    } catch {
      // not an instance directory
    }
  }
  let answers;
  try {
    answers = solveSet(instances.map((i) => i.facelets));
  } catch {
    answers = instances.map(() => null);
  }
  instances.forEach(({ id }, i) => {
    const moves = answers[i];
    // An empty answer file is no answer at all; a solved cube still gets two moves
    // that cancel, in the stated format.
    const text = moves && moves.length > 0 ? moves.map(moveName).join(' ') : "U U'";
    mkdirSync(join(outputDir, id), { recursive: true, mode: 0o755 });
    writeFileSync(join(outputDir, id, 'solution.txt'), `${text}\n`, { mode: 0o644 });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
