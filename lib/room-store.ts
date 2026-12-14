import { Prisma } from "@/generated/prisma/client";
import type {
  Base,
  GameRoom,
  GameLogEntry,
  HexTile,
  Objective,
  Player,
  RoomAction,
  ScoutOrder,
  Unit,
  UnitRole,
} from "@/lib/game";
import { applyRoomAction, createHexTiles, createRoom } from "@/lib/game";
import { hexDistance } from "@/lib/game-rules";
import { getPrismaClient } from "@/lib/prisma";

type LegacyUnit = {
  id: string;
  ownerId: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  ap: number;
  guarded: boolean;
};

type LegacyObjective = {
  id: string;
  x: number;
  y: number;
  ownerId: string | null;
};

type LegacyGameRoom = {
  id: string;
  name: string;
  status: GameRoom["status"];
  players: Player[];
  units: LegacyUnit[];
  objectives: LegacyObjective[];
  currentTurnPlayerId: string | null;
  round: number;
  winnerId: string | null;
  log: string[];
  createdAt: string;
  updatedAt: string;
};

type HexGameRoomV2 = Omit<GameRoom, "schemaVersion" | "scoutOrders" | "log"> & {
  schemaVersion: 2;
  log: string[];
};

function isJsonRecord(value: Prisma.JsonValue): value is Prisma.JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isPlayer(value: Prisma.JsonValue): value is Player {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    (value.side === 0 || value.side === 1) &&
    typeof value.budget === "number" &&
    typeof value.score === "number"
  );
}

function isUnit(value: Prisma.JsonValue): value is Unit {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.ownerId === "string" &&
    typeof value.name === "string" &&
    (value.role === "vanguard" || value.role === "ranger" || value.role === "sentinel") &&
    typeof value.q === "number" &&
    typeof value.r === "number" &&
    typeof value.hp === "number" &&
    typeof value.ap === "number" &&
    typeof value.guarded === "boolean"
  );
}

function isObjective(value: Prisma.JsonValue): value is Objective {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.q === "number" &&
    typeof value.r === "number" &&
    (typeof value.ownerId === "string" || value.ownerId === null)
  );
}

function isTile(value: Prisma.JsonValue): value is HexTile {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.q === "number" &&
    typeof value.r === "number" &&
    (value.terrain === "plain" || value.terrain === "cover")
  );
}

function isBase(value: Prisma.JsonValue): value is Base {
  if (!isJsonRecord(value)) return false;
  return (
    (typeof value.ownerId === "string" || value.ownerId === null) &&
    typeof value.q === "number" &&
    typeof value.r === "number"
  );
}

function isScoutOrder(value: Prisma.JsonValue): value is ScoutOrder {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.ownerId === "string" &&
    typeof value.unitId === "string" &&
    typeof value.q === "number" &&
    typeof value.r === "number" &&
    typeof value.expiresOnPlayerId === "string"
  );
}

function isGameLogEntry(value: Prisma.JsonValue): value is GameLogEntry {
  if (!isJsonRecord(value)) return false;
  return (
    (typeof value.playerId === "string" || value.playerId === null) &&
    typeof value.message === "string"
  );
}

function isGameRoom(state: Prisma.JsonValue): state is GameRoom {
  if (!isJsonRecord(state)) return false;
  return (
    state.schemaVersion === 3 &&
    typeof state.id === "string" &&
    typeof state.name === "string" &&
    (state.status === "waiting" || state.status === "playing" || state.status === "finished") &&
    Array.isArray(state.players) &&
    state.players.every(isPlayer) &&
    Array.isArray(state.units) &&
    state.units.every(isUnit) &&
    Array.isArray(state.objectives) &&
    state.objectives.every(isObjective) &&
    Array.isArray(state.tiles) &&
    state.tiles.every(isTile) &&
    Array.isArray(state.bases) &&
    state.bases.every(isBase) &&
    Array.isArray(state.scoutOrders) &&
    state.scoutOrders.every(isScoutOrder) &&
    (typeof state.currentTurnPlayerId === "string" || state.currentTurnPlayerId === null) &&
    typeof state.round === "number" &&
    (typeof state.winnerId === "string" || state.winnerId === null) &&
    Array.isArray(state.log) &&
    state.log.every(isGameLogEntry) &&
    typeof state.createdAt === "string" &&
    typeof state.updatedAt === "string"
  );
}

function isHexGameRoomV2(state: Prisma.JsonValue): state is HexGameRoomV2 {
  if (!isJsonRecord(state)) return false;
  return (
    state.schemaVersion === 2 &&
    typeof state.id === "string" &&
    typeof state.name === "string" &&
    (state.status === "waiting" || state.status === "playing" || state.status === "finished") &&
    Array.isArray(state.players) &&
    state.players.every(isPlayer) &&
    Array.isArray(state.units) &&
    state.units.every(isUnit) &&
    Array.isArray(state.objectives) &&
    state.objectives.every(isObjective) &&
    Array.isArray(state.tiles) &&
    state.tiles.every(isTile) &&
    Array.isArray(state.bases) &&
    state.bases.every(isBase) &&
    (typeof state.currentTurnPlayerId === "string" || state.currentTurnPlayerId === null) &&
    typeof state.round === "number" &&
    (typeof state.winnerId === "string" || state.winnerId === null) &&
    Array.isArray(state.log) &&
    state.log.every((line) => typeof line === "string") &&
    typeof state.createdAt === "string" &&
    typeof state.updatedAt === "string"
  );
}

function isLegacyUnit(value: Prisma.JsonValue): value is LegacyUnit {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.ownerId === "string" &&
    typeof value.name === "string" &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.hp === "number" &&
    typeof value.ap === "number" &&
    typeof value.guarded === "boolean"
  );
}

function isLegacyObjective(value: Prisma.JsonValue): value is LegacyObjective {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    (typeof value.ownerId === "string" || value.ownerId === null)
  );
}

function isLegacyRoom(state: Prisma.JsonValue): state is LegacyGameRoom {
  if (!isJsonRecord(state)) return false;
  return (
    typeof state.id === "string" &&
    typeof state.name === "string" &&
    (state.status === "waiting" || state.status === "playing" || state.status === "finished") &&
    Array.isArray(state.players) &&
    state.players.every(isPlayer) &&
    Array.isArray(state.units) &&
    state.units.every(isLegacyUnit) &&
    Array.isArray(state.objectives) &&
    state.objectives.every(isLegacyObjective) &&
    (typeof state.currentTurnPlayerId === "string" || state.currentTurnPlayerId === null) &&
    typeof state.round === "number" &&
    (typeof state.winnerId === "string" || state.winnerId === null) &&
    Array.isArray(state.log) &&
    state.log.every((line) => typeof line === "string") &&
    typeof state.createdAt === "string" &&
    typeof state.updatedAt === "string"
  );
}

const sectorCoordinates = [
  [-1, -2],
  [1, -2],
  [-1, 2],
  [1, 2],
] as const;

function inferRole(name: string): UnitRole {
  const normalizedName = name.toLowerCase();
  if (normalizedName.includes("ranger")) return "ranger";
  if (normalizedName.includes("sentinel")) return "sentinel";
  return "vanguard";
}

function migrateLegacyRoom(state: LegacyGameRoom): GameRoom {
  const tiles = createHexTiles();
  const bases: Base[] = [
    { ownerId: state.players.find((player) => player.side === 0)?.id ?? null, q: -6, r: 0 },
    { ownerId: state.players.find((player) => player.side === 1)?.id ?? null, q: 6, r: 0 },
  ];
  const occupied = new Set(bases.map((base) => `${base.q},${base.r}`));
  const units: Unit[] = state.units.map((unit) => {
    const preferred = {
      q: Math.max(-3, Math.min(3, Math.round((unit.x - 3.5) * (6 / 7)))),
      r: Math.max(-3, Math.min(3, Math.round((unit.y - 3.5) * (6 / 7)))),
    };
    const position = tiles
      .filter((tile) => !occupied.has(`${tile.q},${tile.r}`))
      .sort((a, b) => hexDistance(a, preferred) - hexDistance(b, preferred))[0];
    if (!position) throw new Error("Tidak ada hex kosong untuk migrasi unit.");
    occupied.add(`${position.q},${position.r}`);
    return {
      id: unit.id,
      ownerId: unit.ownerId,
      name: unit.name,
      role: inferRole(unit.name),
      q: position.q,
      r: position.r,
      hp: unit.hp,
      ap: unit.ap,
      guarded: unit.guarded,
    };
  });
  const objectives: Objective[] = sectorCoordinates.map(([q, r], index) => ({
    id: `sector-${index + 1}`,
    q,
    r,
    ownerId: state.objectives[index]?.ownerId ?? null,
  }));
  return {
    schemaVersion: 3,
    id: state.id,
    name: state.name,
    status: state.status,
    players: state.players,
    units,
    objectives,
    tiles,
    bases,
    scoutOrders: [],
    currentTurnPlayerId: state.currentTurnPlayerId,
    round: state.round,
    winnerId: state.winnerId,
    log: [{ playerId: null, message: "Peta operasi diperbarui ke command center." }],
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
  };
}

function migrateHexRoomV2(state: HexGameRoomV2): GameRoom {
  return {
    ...state,
    schemaVersion: 3,
    tiles: createHexTiles(),
    bases: [
      { ownerId: state.players.find((player) => player.side === 0)?.id ?? null, q: -6, r: 0 },
      { ownerId: state.players.find((player) => player.side === 1)?.id ?? null, q: 6, r: 0 },
    ],
    scoutOrders: [],
    log: [{ playerId: null, message: "Peta operasi diperbarui ke command center." }],
  };
}

function decodeRoom(state: Prisma.JsonValue): GameRoom {
  if (isGameRoom(state)) return state;
  if (isHexGameRoomV2(state)) return migrateHexRoomV2(state);
  if (isLegacyRoom(state)) return migrateLegacyRoom(state);
  throw new Error("Data room di database tidak valid.");
}

function encodeRoom(room: GameRoom): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(room));
}

export async function listRooms() {
  const rows = await getPrismaClient().gameRoom.findMany({
    where: { status: { not: "finished" } },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map(({ state }) => {
    const room = decodeRoom(state);
    return {
      id: room.id,
      name: room.name,
      status: room.status,
      players: room.players,
      round: room.round,
      updatedAt: room.updatedAt,
    };
  });
}

export async function getRoom(roomId: string) {
  const row = await getPrismaClient().gameRoom.findUnique({ where: { id: roomId } });
  return row ? decodeRoom(row.state) : null;
}

export async function createStoredRoom(name: string, playerId: string, playerName: string) {
  const room = createRoom(name, playerId, playerName);
  await getPrismaClient().gameRoom.create({
    data: {
      id: room.id,
      name: room.name,
      status: room.status,
      round: room.round,
      state: encodeRoom(room),
      createdAt: new Date(room.createdAt),
    },
  });
  return room;
}

export async function updateRoom(roomId: string, action: RoomAction) {
  const prisma = getPrismaClient();
  return prisma.$transaction(
    async (transaction) => {
      const row = await transaction.gameRoom.findUnique({ where: { id: roomId } });
      if (!row) throw new Error("Room tidak ditemukan.");
      const room = decodeRoom(row.state);
      applyRoomAction(room, action);
      await transaction.gameRoom.update({
        where: { id: roomId },
        data: {
          name: room.name,
          status: room.status,
          round: room.round,
          state: encodeRoom(room),
        },
      });
      return room;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
