import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GameRoom, RoomAction } from "@/lib/game";
import { applyRoomAction, createRoom } from "@/lib/game";

const dataDirectory = path.join(process.cwd(), "data");
const roomsFile = path.join(dataDirectory, "rooms.json");
let writeQueue: Promise<void> = Promise.resolve();

async function readRooms(): Promise<GameRoom[]> {
  try {
    const contents = await readFile(roomsFile, "utf8");
    const rooms: unknown = JSON.parse(contents);
    if (!Array.isArray(rooms)) throw new Error("Format data room tidak valid.");
    return rooms as GameRoom[];
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeRooms(rooms: GameRoom[]) {
  await mkdir(dataDirectory, { recursive: true });
  const tempFile = `${roomsFile}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempFile, JSON.stringify(rooms, null, 2), "utf8");
  await rename(tempFile, roomsFile);
}

async function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export async function listRooms() {
  const rooms = await readRooms();
  return rooms
    .filter((room) => room.status !== "finished")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ id, name, status, players, round, updatedAt }) => ({
      id,
      name,
      status,
      players,
      round,
      updatedAt,
    }));
}

export async function getRoom(roomId: string) {
  return (await readRooms()).find((room) => room.id === roomId) ?? null;
}

export async function createStoredRoom(name: string, playerId: string, playerName: string) {
  return serialize(async () => {
    const rooms = await readRooms();
    const room = createRoom(name, playerId, playerName);
    rooms.push(room);
    await writeRooms(rooms);
    return room;
  });
}

export async function updateRoom(roomId: string, action: RoomAction) {
  return serialize(async () => {
    const rooms = await readRooms();
    const room = rooms.find((item) => item.id === roomId);
    if (!room) throw new Error("Room tidak ditemukan.");
    applyRoomAction(room, action);
    await writeRooms(rooms);
    return room;
  });
}
