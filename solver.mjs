// CubeSolve's solver: Herbert Kociemba's two-phase algorithm, implemented here on
// coordinates and pruning tables built at load time (the coordinate scheme follows the
// one cubejs 1.3.2 publishes; MIT, see NOTICE). Phase 1 drives the cube into the
// subgroup G1 (corners and edges oriented, the four slice edges in the slice); phase 2
// solves inside G1 with its ten moves. Unlike a first-solution driver, solveCube()
// keeps searching after its first solution for shorter ones, as Kociemba's own Cube
// Explorer does, until a node budget is spent. Children are tried best-first by their
// pruning-table distance, so the budget reaches short solutions sooner.
//
// Deterministic throughout: the search counts nodes, never the clock, and every tie is
// broken by move number, so two runs of the same cube answer byte for byte the same.
//
//   buildTables()                              builds the tables once (about two seconds)
//   solveCube(cube, {maxLength, nodes, first, d1min, d1max})
//                                              {moves, nodes, nodes1, nodes2, g1Hits,
//                                              exhausted}: the shortest solution found
//                                              within maxLength moves and `nodes` search
//                                              nodes, enumerating phase-1 depths from
//                                              d1min to d1max (12 by default, the phase-1
//                                              diameter); with `first`, the first complete
//                                              solution instead

import { BASIC } from './cube.mjs';

// ------------------------------------------------------------------ small tables
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187];
const CNK = [];
for (let n = 0; n <= 12; n++) {
  CNK.push(new Array(13).fill(0));
  for (let k = 0; k <= n; k++) CNK[n][k] = k === 0 || k === n ? 1 : CNK[n - 1][k - 1] + CNK[n - 1][k];
}

// The 18 moves as cubie transforms: BASIC powers composed (apply a, then b).
function compose(a, b) {
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    cp[to] = a.cp[b.cp[to]];
    co[to] = (a.co[b.cp[to]] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    ep[to] = a.ep[b.ep[to]];
    eo[to] = (a.eo[b.ep[to]] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

const MOVES = [];
for (let face = 0; face < 6; face++) {
  let t = BASIC[face];
  MOVES.push(t);
  t = compose(t, BASIC[face]);
  MOVES.push(t);
  t = compose(t, BASIC[face]);
  MOVES.push(t);
}

// Phase 2 moves: U, U2, U', D, D2, D', R2, F2, L2, B2 (move numbers).
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const P2FACE = P2MOVES.map((m) => (m / 3) | 0);

// Moves allowed after a previous face (index prevFace + 1; 0 = no previous move): never
// the same face twice, and on one axis only in face order, since opposite turns commute.
const ALLOWED1 = [];
const ALLOWED2 = [];
for (let prev = -1; prev < 6; prev++) {
  const list1 = [];
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prev) continue;
    if (prev >= 0 && face % 3 === prev % 3 && face < prev) continue;
    list1.push(m);
  }
  ALLOWED1.push(Int32Array.from(list1));
  const list2 = [];
  for (let i = 0; i < 10; i++) {
    const face = P2FACE[i];
    if (face === prev) continue;
    if (prev >= 0 && face % 3 === prev % 3 && face < prev) continue;
    list2.push(i);
  }
  ALLOWED2.push(Int32Array.from(list2));
}

// ------------------------------------------------------------------ coordinates
function twistEncode(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t += co[i] * POW3[i];
  return t;
}
function twistDecode(t, co) {
  let s = 0;
  for (let i = 0; i < 7; i++) { co[i] = t % 3; t = (t / 3) | 0; s += co[i]; }
  co[7] = (3 - (s % 3)) % 3;
}
function flipEncode(eo) {
  let t = 0;
  for (let i = 0; i < 11; i++) t += eo[i] << i;
  return t;
}
function flipDecode(t, eo) {
  let s = 0;
  for (let i = 0; i < 11; i++) { eo[i] = t & 1; t >>= 1; s += eo[i]; }
  eo[11] = s & 1;
}
// Slice coordinate: which four of the twelve edge positions hold the slice edges
// (FR, FL, BL, BR = cubies 8..11), ranked as a combination.
function sliceEncode(ep) {
  const q = [];
  for (let p = 0; p < 12; p++) if (ep[p] >= 8) q.push(p);
  return CNK[q[0]][1] + CNK[q[1]][2] + CNK[q[2]][3] + CNK[q[3]][4];
}
function sliceDecode(rank, ep) {
  const q = [0, 0, 0, 0];
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (CNK[p + 1][k] <= rank) p++;
    q[k - 1] = p;
    rank -= CNK[p][k];
  }
  let ud = 0;
  let sl = 0;
  for (let p = 0; p < 12; p++) ep[p] = p === q[sl] ? 8 + sl++ : ud++;
}
const SLICE_GOAL = sliceEncode([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

function permRank(p, n) {
  let rank = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++;
    rank += cnt * FACT[n - 1 - i];
  }
  return rank;
}
function permUnrank(rank, n, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = (rank / f) | 0;
    rank %= f;
    out[i] = avail.splice(idx, 1)[0];
  }
}
const cornerRank = (cp) => permRank(cp, 8);
const edgeRank = (ep) => permRank(ep.slice(0, 8), 8);
const slicePermRank = (ep) => permRank([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);

// ------------------------------------------------------------------ tables
let twistMove;
let flipMove;
let sliceMove;
let cornerMove;
let edgeMove;
let slicePermMove;
let sliceTwistPrun;
let sliceFlipPrun;
let twistFlipPrun;
let cornerSlicePrun;
let edgeSlicePrun;
let tablesBuilt = false;

function bfs(size, goal, expand) {
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[goal] = 0;
  queue[tail++] = goal;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur] + 1;
    expand(cur, (next) => {
      if (dist[next] === 255) {
        dist[next] = d;
        queue[tail++] = next;
      }
    });
  }
  return dist;
}

export function buildTables() {
  if (tablesBuilt) return;
  tablesBuilt = true;

  twistMove = new Int32Array(2187 * 18);
  {
    const co = new Array(8);
    const co2 = new Array(8);
    for (let t = 0; t < 2187; t++) {
      twistDecode(t, co);
      for (let m = 0; m < 18; m++) {
        const mv = MOVES[m];
        for (let to = 0; to < 8; to++) co2[to] = (co[mv.cp[to]] + mv.co[to]) % 3;
        twistMove[t * 18 + m] = twistEncode(co2);
      }
    }
  }
  flipMove = new Int32Array(2048 * 18);
  {
    const eo = new Array(12);
    const eo2 = new Array(12);
    for (let t = 0; t < 2048; t++) {
      flipDecode(t, eo);
      for (let m = 0; m < 18; m++) {
        const mv = MOVES[m];
        for (let to = 0; to < 12; to++) eo2[to] = (eo[mv.ep[to]] + mv.eo[to]) % 2;
        flipMove[t * 18 + m] = flipEncode(eo2);
      }
    }
  }
  sliceMove = new Int32Array(495 * 18);
  {
    const ep = new Array(12);
    const ep2 = new Array(12);
    for (let s = 0; s < 495; s++) {
      sliceDecode(s, ep);
      for (let m = 0; m < 18; m++) {
        const mv = MOVES[m];
        for (let to = 0; to < 12; to++) ep2[to] = ep[mv.ep[to]];
        sliceMove[s * 18 + m] = sliceEncode(ep2);
      }
    }
  }
  cornerMove = new Int32Array(40320 * 10);
  {
    const cp = new Array(8);
    const cp2 = new Array(8);
    for (let r = 0; r < 40320; r++) {
      permUnrank(r, 8, cp);
      for (let i = 0; i < 10; i++) {
        const mv = MOVES[P2MOVES[i]];
        for (let to = 0; to < 8; to++) cp2[to] = cp[mv.cp[to]];
        cornerMove[r * 10 + i] = cornerRank(cp2);
      }
    }
  }
  edgeMove = new Int32Array(40320 * 10);
  {
    const ud = new Array(8);
    const ep = new Array(12);
    const ep2 = new Array(12);
    for (let r = 0; r < 40320; r++) {
      permUnrank(r, 8, ud);
      for (let i = 0; i < 8; i++) ep[i] = ud[i];
      for (let i = 8; i < 12; i++) ep[i] = i;
      for (let i = 0; i < 10; i++) {
        const mv = MOVES[P2MOVES[i]];
        for (let to = 0; to < 12; to++) ep2[to] = ep[mv.ep[to]];
        edgeMove[r * 10 + i] = edgeRank(ep2);
      }
    }
  }
  slicePermMove = new Int32Array(24 * 10);
  {
    const sp = new Array(4);
    const ep = new Array(12);
    const ep2 = new Array(12);
    for (let r = 0; r < 24; r++) {
      permUnrank(r, 4, sp);
      for (let i = 0; i < 8; i++) ep[i] = i;
      for (let i = 0; i < 4; i++) ep[8 + i] = sp[i] + 8;
      for (let i = 0; i < 10; i++) {
        const mv = MOVES[P2MOVES[i]];
        for (let to = 0; to < 12; to++) ep2[to] = ep[mv.ep[to]];
        slicePermMove[r * 10 + i] = slicePermRank(ep2);
      }
    }
  }

  sliceTwistPrun = bfs(495 * 2187, SLICE_GOAL * 2187, (cur, emit) => {
    const s = (cur / 2187) | 0;
    const t = cur % 2187;
    for (let m = 0; m < 18; m++) emit(sliceMove[s * 18 + m] * 2187 + twistMove[t * 18 + m]);
  });
  sliceFlipPrun = bfs(495 * 2048, SLICE_GOAL * 2048, (cur, emit) => {
    const s = (cur / 2048) | 0;
    const t = cur % 2048;
    for (let m = 0; m < 18; m++) emit(sliceMove[s * 18 + m] * 2048 + flipMove[t * 18 + m]);
  });
  twistFlipPrun = bfs(2187 * 2048, 0, (cur, emit) => {
    const t = (cur / 2048) | 0;
    const fl = cur % 2048;
    for (let m = 0; m < 18; m++) emit(twistMove[t * 18 + m] * 2048 + flipMove[fl * 18 + m]);
  });
  cornerSlicePrun = bfs(40320 * 24, 0, (cur, emit) => {
    const cp = (cur / 24) | 0;
    const sp = cur % 24;
    for (let i = 0; i < 10; i++) emit(cornerMove[cp * 10 + i] * 24 + slicePermMove[sp * 10 + i]);
  });
  edgeSlicePrun = bfs(40320 * 24, 0, (cur, emit) => {
    const ep = (cur / 24) | 0;
    const sp = cur % 24;
    for (let i = 0; i < 10; i++) emit(edgeMove[ep * 10 + i] * 24 + slicePermMove[sp * 10 + i]);
  });
}

// ------------------------------------------------------------------ search
// Depth-indexed child scratch, so the search allocates nothing per node.
const MAX_DEPTH = 40;
const p1Move = new Int32Array(MAX_DEPTH * 18);
const p1Lb = new Int32Array(MAX_DEPTH * 18);
const p1Twist = new Int32Array(MAX_DEPTH * 18);
const p1Flip = new Int32Array(MAX_DEPTH * 18);
const p1Slice = new Int32Array(MAX_DEPTH * 18);
const p2Move = new Int32Array(MAX_DEPTH * 10);
const p2Lb = new Int32Array(MAX_DEPTH * 10);
const p2Cp = new Int32Array(MAX_DEPTH * 10);
const p2Ep = new Int32Array(MAX_DEPTH * 10);
const p2Sp = new Int32Array(MAX_DEPTH * 10);
// Best-first child order by pruning distance, insertion-sorted into per-phase order
// arrays (held across recursion, so each phase has its own). Ties keep move order,
// which keeps the search deterministic.
const p1Ord = new Int32Array(MAX_DEPTH * 18);
const p2Ord = new Int32Array(MAX_DEPTH * 10);

function orderChildren(base, n, lb, ord) {
  for (let k = 0; k < n; k++) ord[base + k] = k;
  for (let i = 1; i < n; i++) {
    const k = ord[base + i];
    const d = lb[base + k];
    let j = i - 1;
    while (j >= 0 && lb[base + ord[base + j]] > d) {
      ord[base + j + 1] = ord[base + j];
      j--;
    }
    ord[base + j + 1] = k;
  }
}

export function solveCube(cube, opts = {}) {
  buildTables();
  const maxLength = opts.maxLength ?? 22;
  const budget = opts.nodes ?? Infinity;
  const first = !!opts.first;
  let nodes1 = 0;
  let nodes2 = 0;
  let g1Hits = 0;
  let aborted = false;
  let best = maxLength + 1;
  let bestMoves = null;

  // Table locals: the hot loops below read these, not the module bindings.
  const tMove = twistMove;
  const fMove = flipMove;
  const sMove = sliceMove;
  const cMove = cornerMove;
  const eMove = edgeMove;
  const spMove = slicePermMove;
  const stPrun = sliceTwistPrun;
  const sfPrun = sliceFlipPrun;
  const tfPrun = twistFlipPrun;
  const csPrun = cornerSlicePrun;
  const esPrun = edgeSlicePrun;

  const useTwistFlip = opts.twistFlip !== false;
  const lb1 = (slice, twist, flip) => {
    const a = stPrun[slice * 2187 + twist];
    const b = sfPrun[slice * 2048 + flip];
    let m = a > b ? a : b;
    if (useTwistFlip) {
      const c = tfPrun[twist * 2048 + flip];
      if (c > m) m = c;
    }
    return m;
  };
  const lb2 = (cp, ep, sp) => {
    const a = csPrun[cp * 24 + sp];
    const b = esPrun[ep * 24 + sp];
    return a > b ? a : b;
  };

  const twist0 = twistEncode(cube.co);
  const flip0 = flipEncode(cube.eo);
  const slice0 = sliceEncode(cube.ep);
  const path1 = new Int32Array(MAX_DEPTH);
  const out2 = new Int32Array(MAX_DEPTH);
  // Scratch cubies for rebuilding the G1 state at a phase-1 hit, allocation-free.
  const scp = new Array(8);
  const sco = new Array(8);
  const sep = new Array(12);
  const seo = new Array(12);
  const tcp = new Array(8);
  const tco = new Array(8);
  const tep = new Array(12);
  const teo = new Array(12);

  function dfs2(cp, ep, sp, lb, rem, prevFace, depth) {
    if (cp === 0 && ep === 0 && sp === 0) return depth;
    if (rem === 0 || lb > rem) return -1;
    if (++nodes2 + nodes1 > budget) { aborted = true; return -1; }
    const base = depth * 10;
    const cpBase = cp * 10;
    const epBase = ep * 10;
    const spBase = sp * 10;
    let n = 0;
    const allowed = ALLOWED2[prevFace + 1];
    for (let ai = 0; ai < allowed.length; ai++) {
      const i = allowed[ai];
      const cp2 = cMove[cpBase + i];
      const ep2 = eMove[epBase + i];
      const sp2 = spMove[spBase + i];
      const a = csPrun[cp2 * 24 + sp2];
      const b = esPrun[ep2 * 24 + sp2];
      const lbChild = a > b ? a : b;
      if (lbChild > rem - 1) continue;
      p2Move[base + n] = P2MOVES[i];
      p2Lb[base + n] = lbChild;
      p2Cp[base + n] = cp2;
      p2Ep[base + n] = ep2;
      p2Sp[base + n] = sp2;
      n++;
    }
    // Best-first: children in ascending pruning distance, move order inside a band.
    orderChildren(base, n, p2Lb, p2Ord);
    for (let pos = 0; pos < n; pos++) {
      const k = p2Ord[base + pos];
      out2[depth] = p2Move[base + k];
      const r = dfs2(p2Cp[base + k], p2Ep[base + k], p2Sp[base + k], p2Lb[base + k], rem - 1, (p2Move[base + k] / 3) | 0, depth + 1);
      if (r >= 0) return r;
      if (aborted) return -1;
    }
    return -1;
  }

  function phase2(cp, ep, sp, maxDepth) {
    const lb = lb2(cp, ep, sp);
    for (let d = lb; d <= maxDepth; d++) {
      const r = dfs2(cp, ep, sp, lb, d, -1, 0);
      if (r >= 0) return r;
      if (aborted) return -1;
    }
    return -1;
  }

  function g1Hit(d1) {
    g1Hits++;
    for (let i = 0; i < 8; i++) { scp[i] = cube.cp[i]; sco[i] = cube.co[i]; }
    for (let i = 0; i < 12; i++) { sep[i] = cube.ep[i]; seo[i] = cube.eo[i]; }
    for (let s = 0; s < d1; s++) {
      const mv = MOVES[path1[s]];
      for (let to = 0; to < 8; to++) {
        tcp[to] = scp[mv.cp[to]];
        tco[to] = (sco[mv.cp[to]] + mv.co[to]) % 3;
      }
      for (let to = 0; to < 12; to++) {
        tep[to] = sep[mv.ep[to]];
        teo[to] = (seo[mv.ep[to]] + mv.eo[to]) % 2;
      }
      for (let i = 0; i < 8; i++) { scp[i] = tcp[i]; sco[i] = tco[i]; }
      for (let i = 0; i < 12; i++) { sep[i] = tep[i]; seo[i] = teo[i]; }
    }
    const maxD2 = best - 1 - d1;
    if (maxD2 < 0) return;
    const len2 = phase2(cornerRank(scp), edgeRank(sep), slicePermRank(sep), maxD2);
    if (len2 >= 0 && d1 + len2 < best) {
      best = d1 + len2;
      bestMoves = Array.from(path1.slice(0, d1)).concat(Array.from(out2.slice(0, len2)));
      if (first) aborted = true; // unwind: the first complete solution is enough
    }
  }

  function dfs1(twist, flip, slice, lb, rem, prevFace, depth) {
    if (aborted) return;
    if (rem === 0) {
      if (twist === 0 && flip === 0 && slice === SLICE_GOAL) g1Hit(depth);
      return;
    }
    if (lb > rem) return;
    if (++nodes1 + nodes2 > budget) { aborted = true; return; }
    const base = depth * 18;
    const tBase = twist * 18;
    const fBase = flip * 18;
    const sBase = slice * 18;
    let n = 0;
    const allowed = ALLOWED1[prevFace + 1];
    for (let ai = 0; ai < allowed.length; ai++) {
      const m = allowed[ai];
      const twist2 = tMove[tBase + m];
      const flip2 = fMove[fBase + m];
      const slice2 = sMove[sBase + m];
      const a = stPrun[slice2 * 2187 + twist2];
      const b = sfPrun[slice2 * 2048 + flip2];
      let lbChild = a > b ? a : b;
      if (useTwistFlip) {
        const c = tfPrun[twist2 * 2048 + flip2];
        if (c > lbChild) lbChild = c;
      }
      if (lbChild > rem - 1) continue;
      p1Move[base + n] = m;
      p1Lb[base + n] = lbChild;
      p1Twist[base + n] = twist2;
      p1Flip[base + n] = flip2;
      p1Slice[base + n] = slice2;
      n++;
    }
    orderChildren(base, n, p1Lb, p1Ord);
    for (let pos = 0; pos < n; pos++) {
      const k = p1Ord[base + pos];
      path1[depth] = p1Move[base + k];
      dfs1(p1Twist[base + k], p1Flip[base + k], p1Slice[base + k], p1Lb[base + k], rem - 1, (p1Move[base + k] / 3) | 0, depth + 1);
      if (aborted) return;
    }
  }

  // Phase 1 never needs more than 12 moves to reach G1 (its diameter), and every G1
  // state a longer phase 1 could reach is also reached within 12, so the improvement
  // search enumerates phase-1 depths up to 12 and spends its budget there and in
  // phase 2. The first-solution fallback keeps the full range for safety.
  const d1Cap = first ? maxLength : (opts.d1max ?? 12);
  const lb10 = lb1(slice0, twist0, flip0);
  const d1Start = Math.max(lb10, opts.d1min ?? lb10);
  for (let d1 = d1Start; d1 < best && d1 <= d1Cap && !aborted; d1++) {
    dfs1(twist0, flip0, slice0, lb10, d1, -1, 0);
  }
  return { moves: bestMoves, nodes: nodes1 + nodes2, nodes1, nodes2, g1Hits, exhausted: aborted && !first };
}
