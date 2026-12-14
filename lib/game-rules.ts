export type UnitRole = "vanguard" | "ranger" | "sentinel";

export const HEX_RADIUS = 6;
export const SCOUT_RADIUS = 2;
const coverHexes = new Set(["-2,-2", "2,-2", "-2,2", "2,2", "0,-3", "0,3"]);

export function hexDistance(
  a: { q: number; r: number },
  b: { q: number; r: number },
) {
  const q = a.q - b.q;
  const r = a.r - b.r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

export function isHexCoordinate(q: number, r: number) {
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= HEX_RADIUS;
}

export function isCoverHex(q: number, r: number) {
  return coverHexes.has(`${q},${r}`);
}

export function hexLabel(q: number, r: number) {
  return `${String.fromCharCode(65 + q + HEX_RADIUS)}${r + HEX_RADIUS + 1}`;
}

export function getMovementRange(role: UnitRole) {
  return role === "sentinel" ? 2 : 3;
}

export function getAttackRange(role: UnitRole) {
  return role === "ranger" ? 3 : 2;
}
