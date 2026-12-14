import { randomUUID } from "node:crypto";
import {
  getAttackRange,
  getMovementRange,
  hexDistance,
  isCoverHex,
  isHexCoordinate,
  type UnitRole,
} from "@/lib/game-rules";

export type { UnitRole } from "@/lib/game-rules";

export type Player = {
  id: string;
  name: string;
  side: 0 | 1;
  budget: number;
  score: number;
};

export type Unit = {
  id: string;
  ownerId: string;
  name: string;
  role: UnitRole;
  q: number;
  r: number;
  hp: number;
  ap: number;
  guarded: boolean;
};

export type Objective = {
  id: string;
  q: number;
  r: number;
  ownerId: string | null;
};

export type HexTile = {
  q: number;
  r: number;
  terrain: "plain" | "cover";
};

export type Base = {
  ownerId: string | null;
  q: number;
  r: number;
};

export type GameRoom = {
  schemaVersion: 2;
  id: string;
  name: string;
  status: "waiting" | "playing" | "finished";
  players: Player[];
  units: Unit[];
  objectives: Objective[];
  tiles: HexTile[];
  bases: Base[];
  currentTurnPlayerId: string | null;
  round: number;
  winnerId: string | null;
  log: string[];
  createdAt: string;
  updatedAt: string;
};

export type RoomAction =
  | { type: "join"; playerId: string; playerName: string }
  | { type: "move"; playerId: string; unitId: string; q: number; r: number }
  | { type: "attack"; playerId: string; unitId: string; targetId: string }
  | { type: "capture"; playerId: string; unitId: string; objectiveId: string }
  | { type: "guard"; playerId: string; unitId: string }
  | { type: "recruit"; playerId: string }
  | { type: "end_turn"; playerId: string };

const MAX_ROUNDS = 12;
const SCORE_TO_WIN = 10;
export const objectivesAt = [
  [-1, -2],
  [1, -2],
  [-1, 2],
  [1, 2],
] as const;
function createUnits(player: Player): Unit[] {
  const q = player.side === 0 ? -3 : 3;
  const startingUnits: Array<{ name: string; role: UnitRole; hp: number }> = [
    { name: "Vanguard", role: "vanguard", hp: 3 },
    { name: "Ranger", role: "ranger", hp: 3 },
    { name: "Sentinel", role: "sentinel", hp: 4 },
  ];
  return [-1, 0, 1].map((r, index) => ({
    id: randomUUID(),
    ownerId: player.id,
    name: startingUnits[index].name,
    role: startingUnits[index].role,
    q,
    r,
    hp: startingUnits[index].hp,
    ap: 2,
    guarded: false,
  }));
}

export function createHexTiles(): HexTile[] {
  const tiles: HexTile[] = [];
  for (let q = -4; q <= 4; q += 1) {
    for (let r = -4; r <= 4; r += 1) {
      if (!isHexCoordinate(q, r)) continue;
      tiles.push({
        q,
        r,
        terrain: isCoverHex(q, r) ? "cover" : "plain",
      });
    }
  }
  return tiles;
}

function addLog(room: GameRoom, message: string) {
  room.log = [message, ...room.log].slice(0, 30);
}

function getPlayer(room: GameRoom, playerId: string) {
  const player = room.players.find((item) => item.id === playerId);
  if (!player) throw new Error("Pemain tidak ditemukan di room ini.");
  return player;
}

function requireTurn(room: GameRoom, playerId: string) {
  if (room.status !== "playing") throw new Error("Game belum dimulai.");
  if (room.currentTurnPlayerId !== playerId) {
    throw new Error("Belum giliranmu.");
  }
  return getPlayer(room, playerId);
}

function getUnit(room: GameRoom, playerId: string, unitId: string) {
  const unit = room.units.find((item) => item.id === unitId);
  if (!unit || unit.ownerId !== playerId) {
    throw new Error("Unit tidak valid atau bukan milikmu.");
  }
  if (unit.ap < 1) throw new Error("AP unit ini sudah habis.");
  return unit;
}

function finishIfNeeded(room: GameRoom) {
  const eliminated = room.players.find(
    (player) => !room.units.some((unit) => unit.ownerId === player.id),
  );
  if (eliminated) {
    room.winnerId = room.players.find((player) => player.id !== eliminated.id)?.id ?? null;
  } else {
    const scored = room.players.find((player) => player.score >= SCORE_TO_WIN);
    if (scored) room.winnerId = scored.id;
  }

  if (room.winnerId || room.round > MAX_ROUNDS) {
    if (!room.winnerId) {
      const [first, second] = room.players;
      room.winnerId =
        first.score === second.score
          ? first.budget >= second.budget
            ? first.id
            : second.id
          : first.score > second.score
            ? first.id
            : second.id;
    }
    room.status = "finished";
    const winner = room.players.find((player) => player.id === room.winnerId);
    addLog(room, `${winner?.name ?? "Pemain"} memenangkan operasi.`);
  }
}

export function createRoom(name: string, playerId: string, playerName: string): GameRoom {
  const player: Player = {
    id: playerId,
    name: playerName,
    side: 0,
    budget: 8,
    score: 0,
  };
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    id: randomUUID().slice(0, 8).toUpperCase(),
    name,
    status: "waiting",
    players: [player],
    units: createUnits(player),
    objectives: objectivesAt.map(([q, r], index) => ({
      id: `sector-${index + 1}`,
      q,
      r,
      ownerId: null,
    })),
    tiles: createHexTiles(),
    bases: [{ ownerId: player.id, q: -4, r: 0 }, { ownerId: null, q: 4, r: 0 }],
    currentTurnPlayerId: null,
    round: 1,
    winnerId: null,
    log: [`${player.name} membuka room ${name}.`],
    createdAt: now,
    updatedAt: now,
  };
}

export function applyRoomAction(room: GameRoom, action: RoomAction) {
  if (action.type === "join") {
    if (room.status !== "waiting") throw new Error("Room ini sudah dimulai.");
    if (room.players.some((player) => player.id === action.playerId)) {
      throw new Error("Kamu sudah bergabung di room ini.");
    }
    if (room.players.length >= 2) throw new Error("Room ini sudah penuh.");

    const player: Player = {
      id: action.playerId,
      name: action.playerName,
      side: 1,
      budget: 8,
      score: 0,
    };
    const enemyBase = room.bases.find((base) => base.ownerId === null);
    if (enemyBase) enemyBase.ownerId = player.id;
    else room.bases.push({ ownerId: player.id, q: 4, r: 0 });
    room.players.push(player);
    room.units.push(...createUnits(player));
    room.currentTurnPlayerId = room.players[0].id;
    room.status = "playing";
    addLog(room, `${player.name} bergabung. Operasi dimulai.`);
    room.updatedAt = new Date().toISOString();
    return;
  }

  const player = requireTurn(room, action.playerId);
  if (action.type === "move") {
    const unit = getUnit(room, player.id, action.unitId);
    if (
      !Number.isInteger(action.q) ||
      !Number.isInteger(action.r) ||
      !isHexCoordinate(action.q, action.r)
    ) {
      throw new Error("Petak tujuan tidak valid.");
    }
    if (room.bases.some((base) => base.q === action.q && base.r === action.r)) {
      throw new Error("Unit tidak bisa menempati hex base.");
    }
    if (room.units.some((other) => other.q === action.q && other.r === action.r)) {
      throw new Error("Petak tersebut sudah ditempati unit.");
    }
    const steps = hexDistance(unit, { q: action.q, r: action.r });
    const movementRange = getMovementRange(unit.role);
    if (steps < 1 || steps > movementRange) {
      throw new Error(`Jarak gerak maksimal ${movementRange} hex.`);
    }
    unit.q = action.q;
    unit.r = action.r;
    unit.ap -= 1;
    addLog(room, `${unit.name} bergerak ${steps} hex.`);
  } else if (action.type === "attack") {
    const unit = getUnit(room, player.id, action.unitId);
    const target = room.units.find((item) => item.id === action.targetId);
    if (!target || target.ownerId === player.id) throw new Error("Target serangan tidak valid.");
    const attackDistance = hexDistance(unit, target);
    if (attackDistance < 1 || attackDistance > getAttackRange(unit.role)) {
      throw new Error("Target berada di luar jarak serang.");
    }
    const targetInCover = isCoverHex(target.q, target.r);
    const roleBonus = unit.role === "vanguard" && attackDistance === 1 ? 1 : 0;
    const guardBonus = target.guarded ? (target.role === "sentinel" ? 2 : 1) : 0;
    const damage = Math.max(1, 2 + roleBonus - Number(targetInCover) - guardBonus);
    target.hp -= damage;
    unit.ap -= 1;
    target.guarded = false;
    addLog(
      room,
      `${unit.name} menyerang ${target.name} (${damage} damage${target.hp <= 0 ? ", unit tumbang" : ""}).`,
    );
    if (target.hp <= 0) room.units = room.units.filter((item) => item.id !== target.id);
    finishIfNeeded(room);
  } else if (action.type === "capture") {
    const unit = getUnit(room, player.id, action.unitId);
    const objective = room.objectives.find((item) => item.id === action.objectiveId);
    if (!objective || hexDistance(unit, objective) > 1) {
      throw new Error("Unit harus berada di samping objective untuk menguasainya.");
    }
    if (objective.ownerId === player.id) throw new Error("Objective ini sudah kamu kuasai.");
    objective.ownerId = player.id;
    unit.ap -= 1;
    addLog(room, `${player.name} menguasai sektor ${objective.id.split("-")[1]}.`);
  } else if (action.type === "guard") {
    const unit = getUnit(room, player.id, action.unitId);
    unit.guarded = true;
    unit.ap -= 1;
    addLog(room, `${unit.name} mengambil posisi bertahan.`);
  } else if (action.type === "recruit") {
    if (player.budget < 6) throw new Error("Budget tidak cukup untuk merekrut unit.");
    if (room.units.filter((unit) => unit.ownerId === player.id).length >= 6) {
      throw new Error("Batas unit tercapai.");
    }
    const base = room.bases.find((item) => item.ownerId === player.id);
    if (!base) throw new Error("Base pemain tidak ditemukan.");
    const inward = player.side === 0 ? 1 : -1;
    const spawnCoordinates = [
      { q: base.q + inward, r: base.r },
      { q: base.q + inward, r: base.r - 1 },
      { q: base.q + inward, r: base.r + 1 },
      { q: base.q, r: base.r - 1 },
      { q: base.q, r: base.r + 1 },
      { q: base.q - inward, r: base.r },
    ];
    const spawnCoordinate = spawnCoordinates.find(
      (candidate) =>
        isHexCoordinate(candidate.q, candidate.r) &&
        !room.units.some((unit) => unit.q === candidate.q && unit.r === candidate.r) &&
        !room.bases.some((item) => item.q === candidate.q && item.r === candidate.r),
    );
    if (!spawnCoordinate) throw new Error("Area deployment penuh.");
    player.budget -= 6;
    room.units.push({
      id: randomUUID(),
      ownerId: player.id,
      name: "Vanguard",
      role: "vanguard",
      q: spawnCoordinate.q,
      r: spawnCoordinate.r,
      hp: 3,
      ap: 0,
      guarded: false,
    });
    addLog(room, `${player.name} merekrut unit baru (-6 budget).`);
  } else if (action.type === "end_turn") {
    const ownedObjectives = room.objectives.filter((item) => item.ownerId === player.id).length;
    player.budget += 3 + ownedObjectives * 2;
    player.score += ownedObjectives;
    const nextPlayer = room.players.find((item) => item.id !== player.id);
    if (!nextPlayer) throw new Error("Menunggu pemain kedua.");
    for (const unit of room.units.filter((item) => item.ownerId === nextPlayer.id)) {
      unit.ap = 2;
      unit.guarded = false;
    }
    room.currentTurnPlayerId = nextPlayer.id;
    if (nextPlayer.side === 0) room.round += 1;
    addLog(
      room,
      `${player.name} mengakhiri giliran (+${3 + ownedObjectives * 2} budget, +${ownedObjectives} skor).`,
    );
    finishIfNeeded(room);
  }

  room.updatedAt = new Date().toISOString();
}
