// CubeSolve browser demo: the same solver the entry runs (../cube.mjs, ../solver.mjs,
// ../rotate.mjs), with a net view, a scramble button and step-through playback.
// No network, no build step: open index.html from any static server.
import { SOLVED, applyFaceletMoves, moveName, parseMoves } from '../cube.mjs';
import { buildTables, solveCube } from '../solver.mjs';
import { Cube } from '../cube.mjs';
import { ORIENTATIONS6, mapMovesBack, transformString } from '../rotate.mjs';

const COLORS = { U: '#f8f8f8', R: '#c41e3a', F: '#009b48', D: '#ffd500', L: '#ff5800', B: '#0051ba' };
// Net layout: face blocks on a 4x3 grid of faces (L F R B across, U above F, D below F).
const FACE_CELL = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };

let facelets = SOLVED;
let solution = [];
let step = 0;
let playing = false;
let tablesReady = false;

function randomScramble() {
  const moves = [];
  let prevFace = -1;
  let prevPrevFace = -1;
  while (moves.length < 18) {
    const face = (Math.random() * 6) | 0;
    if (face === prevFace) continue;
    if (face % 3 === prevFace % 3 && face === prevPrevFace) continue;
    moves.push(face * 3 + ((Math.random() * 3) | 0));
    prevPrevFace = prevFace;
    prevFace = face;
  }
  return moves;
}

function solveCurrent() {
  const cube = Cube.fromFacelets(facelets);
  if (!cube || cube.isSolved()) return [];
  let best = null;
  for (const rotation of ORIENTATIONS6) {
    const oriented = Cube.fromFacelets(transformString(facelets, rotation));
    const { moves } = solveCube(oriented, { maxLength: best ? best.length - 1 : 22, nodes: 900_000 });
    if (!moves) continue;
    const back = mapMovesBack(moves, rotation);
    if (applyFaceletMoves(facelets, back) === SOLVED && (!best || back.length < best.length)) best = back;
    if (best && best.length <= 14) break;
  }
  return best ?? [];
}

function shownFacelets() {
  return applyFaceletMoves(facelets, solution.slice(0, step));
}

function render() {
  const net = document.getElementById('net');
  const s = shownFacelets();
  net.textContent = '';
  for (const face of 'ULFRBD') {
    const [cx, cy] = FACE_CELL[face];
    const block = document.createElement('div');
    block.className = 'face';
    block.style.gridColumn = String(cx + 1);
    block.style.gridRow = String(cy + 1);
    const base = 'URFDLB'.indexOf(face) * 9;
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.style.background = COLORS[s[base + i]];
      cell.textContent = i === 4 ? face : '';
      block.appendChild(cell);
    }
    net.appendChild(block);
  }
  const status = document.getElementById('status');
  const names = solution.map(moveName);
  status.textContent = solution.length === 0
    ? (facelets === SOLVED ? 'Solved. Scramble, or type moves and press Apply.' : 'Scrambled. Press Solve.')
    : `Step ${step} of ${solution.length}: ${names.slice(0, step).join(' ') || '(start)'}${step < solution.length ? `  |  next: ${names[step]}` : '  |  solved'}`;
}

function stopPlay() {
  playing = false;
  document.getElementById('play').textContent = 'Play';
}

function init() {
  const $ = (id) => document.getElementById(id);
  $('scramble').addEventListener('click', () => {
    stopPlay();
    facelets = applyFaceletMoves(SOLVED, randomScramble());
    solution = [];
    step = 0;
    render();
  });
  $('solve').addEventListener('click', () => {
    stopPlay();
    const status = $('status');
    if (!tablesReady) {
      status.textContent = 'Building search tables (a few seconds)...';
      setTimeout(() => {
        buildTables();
        tablesReady = true;
        solution = solveCurrent();
        step = 0;
        render();
      }, 30);
      return;
    }
    solution = solveCurrent();
    step = 0;
    render();
  });
  $('prev').addEventListener('click', () => { stopPlay(); step = Math.max(0, step - 1); render(); });
  $('next').addEventListener('click', () => { stopPlay(); step = Math.min(solution.length, step + 1); render(); });
  $('play').addEventListener('click', () => {
    if (playing) { stopPlay(); return; }
    if (solution.length === 0) return;
    if (step >= solution.length) step = 0;
    playing = true;
    $('play').textContent = 'Pause';
    const tick = () => {
      if (!playing) return;
      step++;
      render();
      if (step >= solution.length) { stopPlay(); return; }
      setTimeout(tick, 450);
    };
    setTimeout(tick, 450);
  });
  $('apply').addEventListener('click', () => {
    const moves = parseMoves($('moves').value);
    if (moves === null) {
      $('status').textContent = 'Those are not moves: use U R F D L B with 2 or \' after a letter, separated by spaces.';
      return;
    }
    stopPlay();
    facelets = applyFaceletMoves(facelets, moves);
    solution = [];
    step = 0;
    render();
  });
  for (const face of 'URFDLB') {
    const btn = document.createElement('button');
    btn.textContent = face;
    btn.addEventListener('click', () => {
      stopPlay();
      facelets = applyFaceletMoves(facelets, parseMoves(face));
      solution = [];
      step = 0;
      render();
    });
    $('face-buttons').appendChild(btn);
  }
  render();
}

if (typeof document !== 'undefined') {
  init();
}
