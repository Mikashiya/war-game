import { updateRoom, getRoom } from "@/lib/room-store";
import type { RoomAction } from "@/lib/game";

function isRoomAction(value: unknown): value is RoomAction {
  if (!value || typeof value !== "object" || !("type" in value) || !("playerId" in value)) {
    return false;
  }
  const action = value as Record<string, unknown>;
  if (typeof action.playerId !== "string" || !action.playerId.trim()) return false;
  switch (action.type) {
    case "join":
      return typeof action.playerName === "string" && Boolean(action.playerName.trim());
    case "move":
      return (
        typeof action.unitId === "string" &&
        Number.isInteger(action.x) &&
        Number.isInteger(action.y)
      );
    case "attack":
      return typeof action.unitId === "string" && typeof action.targetId === "string";
    case "capture":
      return typeof action.unitId === "string" && typeof action.objectiveId === "string";
    case "guard":
      return typeof action.unitId === "string";
    case "recruit":
    case "end_turn":
      return true;
    default:
      return false;
  }
}

export async function GET(_request: Request, context: RouteContext<"/api/rooms/[roomId]">) {
  const { roomId } = await context.params;
  try {
    const room = await getRoom(roomId);
    if (!room) return Response.json({ error: "Room tidak ditemukan." }, { status: 404 });
    return Response.json(room, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Gagal membaca room." }, { status: 500 });
  }
}

export async function POST(request: Request, context: RouteContext<"/api/rooms/[roomId]">) {
  const { roomId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Format request tidak valid." }, { status: 400 });
  }
  try {
    if (!isRoomAction(body)) {
      return Response.json({ error: "Aksi tidak valid." }, { status: 400 });
    }
    const room = await updateRoom(roomId, body);
    return Response.json(room);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal memperbarui room.";
    const hasSystemCode = error !== null && typeof error === "object" && "code" in error;
    const status = hasSystemCode ? 500 : message.includes("tidak ditemukan") ? 404 : 400;
    return Response.json({ error: message }, { status });
  }
}
