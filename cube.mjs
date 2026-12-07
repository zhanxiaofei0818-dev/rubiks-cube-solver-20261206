// CubeSolve's cube model: a 3x3x3 cube in cubie form (corner and edge permutation plus
// orientation), in Herbert Kociemba's facelet layout as cubejs 1.3.2 publishes it
// (MIT; see NOTICE). The six face turns are derived from the cube's 3D geometry when this
// module loads: every facelet has a position and an outward normal, a turn rotates one
// layer by a quarter turn, and the cubie move is read off the turned solved cube. Nothing
// here reads the clock, the environment or anything random: same input, same cube.

export const FACES = 'URFDLB';
export const SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

// Facelet numbering: faces U, R, F, D, L, B in that order, nine facelets a face, read row
// by row as the face is seen from outside (U up for the side faces, F at the bottom of
// U's picture and at the top of D's). Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB and
// edges UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR, numbered so.
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
export const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
export const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// ------------------------------------------------------------------ geometry
// Coordinates: x to the R side, y to the U side, z to the F side, each in {-1, 0, 1}.
function faceletGeometry(face, row, col) {
  switch (face) {
    case 'U': return { pos: [col - 1, 1, row - 1], normal: [0, 1, 0] };
    case 'D': return { pos: [col - 1, -1, 1 - row], normal: [0, -1, 0] };
    case 'F': return { pos: [col - 1, 1 - row, 1], normal: [0, 0, 1] };
    case 'B': return { pos: [1 - col, 1 - row, -1], normal: [0, 0, -1] };
    case 'R': return { pos: [1, 1 - row, 1 - col], normal: [1, 0, 0] };
    case 'L': return { pos: [-1, 1 - row, col - 1], normal: [-1, 0, 0] };
  }
}

export const FACELET_POS = new Array(54);
export const FACELET_NORMAL = new Array(54);
const FACELET_INDEX = new Map();
const vkey = (p, n) => `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
for (let face = 0; face < 6; face++) {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const i = face * 9 + row * 3 + col;
      const g = faceletGeometry(FACES[face], row, col);
      FACELET_POS[i] = g.pos;
      FACELET_NORMAL[i] = g.normal;
      FACELET_INDEX.set(vkey(g.pos, g.normal), i);
    }
  }
}

export function faceletIndex(pos, normal) {
  return FACELET_INDEX.get(vkey(pos, normal));
}

// A clockwise quarter turn of a face, seen looking at that face from outside, as a
// rotation of 3D vectors; and the layer it turns.
const TURN_ROTATE = {
  U: (v) => [-v[2], v[1], v[0]],
  D: (v) => [v[2], v[1], -v[0]],
  F: (v) => [v[1], -v[0], v[2]],
  B: (v) => [-v[1], v[0], v[2]],
  R: (v) => [v[0], v[2], -v[1]],
  L: (v) => [v[0], -v[2], v[1]],
};
const TURN_LAYER = {
  U: (p) => p[1] === 1, D: (p) => p[1] === -1,
  F: (p) => p[2] === 1, B: (p) => p[2] === -1,
  R: (p) => p[0] === 1, L: (p) => p[0] === -1,
};

/** The facelet permutation of one clockwise quarter turn: perm[src] is where src goes. */
export function faceletPermForTurn(faceLetter) {
  const rotate = TURN_ROTATE[faceLetter];
  const inLayer = TURN_LAYER[faceLetter];
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    perm[i] = inLayer(FACELET_POS[i])
      ? faceletIndex(rotate(FACELET_POS[i]), rotate(FACELET_NORMAL[i]))
      : i;
  }
  return perm;
}

export const FACELET_PERM = FACES.split('').map(faceletPermForTurn);

export function applyFaceletPerm(s, perm) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[perm[i]] = s[i];
  return out.join('');
}

/** Replays move numbers (face x 3 + power) on a facelet string, geometrically. */
export function applyFaceletMoves(s, moves) {
  let cur = s;
  for (const m of moves) {
    const perm = FACELET_PERM[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) cur = applyFaceletPerm(cur, perm);
  }
  return cur;
}

// ------------------------------------------------------------------ cubies
function faceletsFromCubies(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

/** The cubies a facelet string names, or null when no cube can be in that state. */
export function cubiesFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    const triple = CORNER_FACELET[i];
    let ori = 0;
    while (ori < 3 && s[triple[ori]] !== 'U' && s[triple[ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const colors = s[triple[ori]] + s[triple[(ori + 1) % 3]] + s[triple[(ori + 2) % 3]];
    const j = CORNER_COLOR.indexOf(colors);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.indexOf(a + b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.indexOf(b + a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (faceletsFromCubies(c) !== s) return null;
  return c;
}

// The six face turns as cubie moves, read off the geometrically turned solved cube.
export const BASIC = FACELET_PERM.map((perm) => cubiesFromFacelets(applyFaceletPerm(SOLVED, perm)));

/** A cube in cubie form: cp, co (8 corners), ep, eo (12 edges). */
export class Cube {
  constructor(cubies) {
    this.cp = cubies ? cubies.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = cubies ? cubies.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = cubies ? cubies.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = cubies ? cubies.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  clone() {
    return new Cube(this);
  }

  /** This cube times the cubie move m: the cubie now at `to` came from m's `from`. */
  multiply(m) {
    const cp = new Array(8);
    const co = new Array(8);
    const ep = new Array(12);
    const eo = new Array(12);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.cp = cp;
    this.co = co;
    this.ep = ep;
    this.eo = eo;
    return this;
  }

  /** Applies move number m: face x 3 + power (0 quarter, 1 half, 2 counter-quarter). */
  turn(m) {
    const basic = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.multiply(basic);
    return this;
  }

  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  toFacelets() {
    return faceletsFromCubies(this);
  }

  static fromFacelets(s) {
    const c = cubiesFromFacelets(s);
    return c ? new Cube(c) : null;
  }
}

/** The name of move number m: U, U2, U', R, ... */
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

/** A move string (moves separated by white space) as move numbers, or null. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}
