import { randomUUID } from "node:crypto";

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
  x: number;
  y: number;
  hp: number;
  ap: number;
  guarded: boolean;
};

export type Objective = {
  id: string;
  x: number;
  y: number;
  ownerId: string | null;
};

export type GameRoom = {
  id: string;
  name: string;
  status: "waiting" | "playing" | "finished";
  players: Player[];
  units: Unit[];
  objectives: Objective[];
  currentTurnPlayerId: string | null;
  round: number;
  winnerId: string | null;
  log: string[];
  createdAt: string;
  updatedAt: string;
};

export type RoomAction =
  | { type: "join"; playerId: string; playerName: string }
  | { type: "move"; playerId: string; unitId: string; x: number; y: number }
  | { type: "attack"; playerId: string; unitId: string; targetId: string }
  | { type: "capture"; playerId: string; unitId: string; objectiveId: string }
  | { type: "guard"; playerId: string; unitId: string }
  | { type: "recruit"; playerId: string }
  | { type: "end_turn"; playerId: string };

const BOARD_SIZE = 8;
const MAX_ROUNDS = 12;
const SCORE_TO_WIN = 10;
const objectivesAt = [
  [2, 2],
  [5, 2],
  [2, 5],
  [5, 5],
] as const;
const coverAt = new Set(["3,1", "4,1", "3,3", "4,4", "3,6", "4,6"]);

function createUnits(player: Player): Unit[] {
  const x = player.side === 0 ? 0 : BOARD_SIZE - 1;
  return [1, 3, 5].map((y, index) => ({
    id: randomUUID(),
    ownerId: player.id,
    name: ["Vanguard", "Ranger", "Sentinel"][index],
    x,
    y,
    hp: 3,
    ap: 2,
    guarded: false,
  }));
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

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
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
    id: randomUUID().slice(0, 8).toUpperCase(),
    name,
    status: "waiting",
    players: [player],
    units: createUnits(player),
    objectives: objectivesAt.map(([x, y], index) => ({
      id: `sector-${index + 1}`,
      x,
      y,
      ownerId: null,
    })),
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
      !Number.isInteger(action.x) ||
      !Number.isInteger(action.y) ||
      action.x < 0 ||
      action.y < 0 ||
      action.x >= BOARD_SIZE ||
      action.y >= BOARD_SIZE
    ) {
      throw new Error("Petak tujuan tidak valid.");
    }
    if (room.units.some((other) => other.x === action.x && other.y === action.y)) {
      throw new Error("Petak tersebut sudah ditempati unit.");
    }
    const steps = distance(unit, action);
    if (steps < 1 || steps > 3) throw new Error("Jarak gerak maksimal adalah 3 petak.");
    unit.x = action.x;
    unit.y = action.y;
    unit.ap -= 1;
    addLog(room, `${unit.name} bergerak ke sektor ${action.x + 1}-${action.y + 1}.`);
  } else if (action.type === "attack") {
    const unit = getUnit(room, player.id, action.unitId);
    const target = room.units.find((item) => item.id === action.targetId);
    if (!target || target.ownerId === player.id) throw new Error("Target serangan tidak valid.");
    if (distance(unit, target) < 1 || distance(unit, target) > 2) {
      throw new Error("Target berada di luar jarak serang.");
    }
    const targetInCover = coverAt.has(`${target.x},${target.y}`);
    const damage = Math.max(1, 2 - Number(targetInCover) - Number(target.guarded));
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
    if (!objective || distance(unit, objective) > 1) {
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
    const x = player.side === 0 ? 0 : BOARD_SIZE - 1;
    const spawn = [0, 2, 4, 6].find(
      (y) => !room.units.some((unit) => unit.x === x && unit.y === y),
    );
    if (spawn === undefined) throw new Error("Area deployment penuh.");
    player.budget -= 6;
    room.units.push({
      id: randomUUID(),
      ownerId: player.id,
      name: "Recruit",
      x,
      y: spawn,
      hp: 3,
      ap: 0,
      guarded: false,
    });
    addLog(room, `${player.name} merekrut unit baru (-6 budget).`);
  } else if (action.type === "end_turn") {
    const ownedObjectives = room.objectives.filter((item) => item.ownerId === player.id).length;
    player.budget += 3 + ownedObjectives * 2;
    player.score += ownedObjectives;
    for (const unit of room.units.filter((item) => item.ownerId === player.id)) {
      unit.ap = 2;
      unit.guarded = false;
    }
    const nextPlayer = room.players.find((item) => item.id !== player.id);
    if (!nextPlayer) throw new Error("Menunggu pemain kedua.");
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

export function isCover(x: number, y: number) {
  return coverAt.has(`${x},${y}`);
}
