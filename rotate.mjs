// Whole-cube orientations for CubeSolve. Kociemba's two phases are built around one
// axis (the U/D axis: phase 2 turns U and D freely and the side faces by half turns
// only), so the same cube solved with a different axis upright follows a different
// search and often a shorter solution. This module builds the rotations from the
// cube's 3D geometry (cube.mjs): three orientations put each axis upright, and three
// more add a half turn about the upright axis, which changes the search again without
// changing the axis. A solution found in a rotated frame is mapped back move by move:
// a rotation keeps turn directions, so only the face letters change.

import { FACES, FACELET_POS, FACELET_NORMAL, faceletIndex } from './cube.mjs';

function makeRotation(rotate) {
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    perm[i] = faceletIndex(rotate(FACELET_POS[i]), rotate(FACELET_NORMAL[i]));
  }
  // Which original face each rotated-frame face letter names: the face whose outward
  // normal is the rotated frame's normal for that letter.
  const faceOf = new Array(6);
  for (let face = 0; face < 6; face++) {
    const center = face * 9 + 4;
    faceOf[face] = (perm[center] / 9) | 0;
  }
  const invFace = new Array(6);
  for (let face = 0; face < 6; face++) invFace[faceOf[face]] = face;
  // Colours are renamed with the faces, so the turned cube still reads as an ordinary
  // cube (centres U, R, F, D, L, B in place) in the new orientation.
  const relabel = faceOf.map((face) => FACES[face]);
  return { perm, invFace, relabel };
}

const identity = makeRotation((v) => v);
const yaw90 = makeRotation((v) => [-v[2], v[1], v[0]]);
const yaw180 = makeRotation((v) => [-v[0], v[1], -v[2]]);
const yaw270 = makeRotation((v) => [v[2], v[1], -v[0]]);
const pitch = makeRotation((v) => [v[0], v[2], -v[1]]); // U/D axis to the F/B axis
const pitchYaw90 = makeRotation((v) => [-v[2], v[0], -v[1]]);
const pitchYaw = makeRotation((v) => [-v[0], -v[2], -v[1]]);
const pitchYaw270 = makeRotation((v) => [v[2], -v[0], -v[1]]);
const roll = makeRotation((v) => [-v[1], v[0], v[2]]); // U/D axis to the R/L axis
const rollYaw90 = makeRotation((v) => [-v[1], -v[2], v[0]]);
const rollYaw = makeRotation((v) => [-v[1], -v[0], -v[2]]);
const rollYaw270 = makeRotation((v) => [-v[1], v[2], -v[0]]);

/** The three axis orientations: U/D, F/B and R/L upright. */
export const ORIENTATIONS = [identity, pitch, roll];
/** The three axes again, each with a half turn about the upright axis. */
export const ORIENTATIONS_YAW180 = [yaw180, pitchYaw, rollYaw];
/** All six: the three axes, each with and without a half turn about the upright axis. */
export const ORIENTATIONS6 = [identity, pitch, roll, yaw180, pitchYaw, rollYaw];
/** Twelve: the three axes at four twists about the upright axis. */
export const ORIENTATIONS12 = [
  identity, pitch, roll,
  yaw180, pitchYaw, rollYaw,
  yaw90, pitchYaw90, rollYaw90,
  yaw270, pitchYaw270, rollYaw270,
];

/** The facelet string of the cube turned by a whole-cube rotation. */
export function transformString(s, rotation) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[rotation.perm[i]] = rotation.relabel[FACES.indexOf(s[i])];
  return out.join('');
}

/** Move numbers found in the rotated frame, as move numbers of the original cube. */
export function mapMovesBack(moves, rotation) {
  return moves.map((m) => rotation.invFace[(m / 3) | 0] * 3 + (m % 3));
}

export { FACES };
