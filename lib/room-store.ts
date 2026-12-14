import { Prisma } from "@/generated/prisma/client";
import type { GameRoom, Objective, Player, RoomAction, Unit } from "@/lib/game";
import { applyRoomAction, createRoom } from "@/lib/game";
import { getPrismaClient } from "@/lib/prisma";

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
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.hp === "number" &&
    typeof value.ap === "number" &&
    typeof value.guarded === "boolean"
  );
}

function isObjective(value: Prisma.JsonValue): value is Objective {
  if (!isJsonRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    (typeof value.ownerId === "string" || value.ownerId === null)
  );
}

function isGameRoom(state: Prisma.JsonValue): state is GameRoom {
  if (!isJsonRecord(state)) return false;
  return (
    typeof state.id === "string" &&
    typeof state.name === "string" &&
    (state.status === "waiting" || state.status === "playing" || state.status === "finished") &&
    Array.isArray(state.players) &&
    state.players.every(isPlayer) &&
    Array.isArray(state.units) &&
    state.units.every(isUnit) &&
    Array.isArray(state.objectives) &&
    state.objectives.every(isObjective) &&
    (typeof state.currentTurnPlayerId === "string" || state.currentTurnPlayerId === null) &&
    typeof state.round === "number" &&
    (typeof state.winnerId === "string" || state.winnerId === null) &&
    Array.isArray(state.log) &&
    state.log.every((line) => typeof line === "string") &&
    typeof state.createdAt === "string" &&
    typeof state.updatedAt === "string"
  );
}

function decodeRoom(state: Prisma.JsonValue): GameRoom {
  if (!isGameRoom(state)) throw new Error("Data room di database tidak valid.");
  return state;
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
