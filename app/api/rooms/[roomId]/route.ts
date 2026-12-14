import { updateRoom, getRoom } from "@/lib/room-store";
import { getPlayerRoomView, type RoomAction } from "@/lib/game";
import { resolvePlayerSession, setPlayerSessionCookie, type PlayerSession } from "@/lib/player-session";

function parseRoomAction(value: unknown, playerId: string): RoomAction | null {
  if (!value || typeof value !== "object" || !("type" in value)) return null;
  const action = value as Record<string, unknown>;
  switch (action.type) {
    case "join":
      return typeof action.playerName === "string" && action.playerName.trim()
        ? { type: "join", playerId, playerName: action.playerName.trim().slice(0, 20) }
        : null;
    case "move":
      return (
        typeof action.unitId === "string" &&
        typeof action.q === "number" &&
        typeof action.r === "number" &&
        Number.isInteger(action.q) &&
        Number.isInteger(action.r)
      )
        ? { type: "move", playerId, unitId: action.unitId, q: action.q, r: action.r }
        : null;
    case "attack":
      return typeof action.unitId === "string" && typeof action.targetId === "string"
        ? { type: "attack", playerId, unitId: action.unitId, targetId: action.targetId }
        : null;
    case "scout":
      return typeof action.unitId === "string"
        ? { type: "scout", playerId, unitId: action.unitId }
        : null;
    case "capture":
      return typeof action.unitId === "string" && typeof action.objectiveId === "string"
        ? { type: "capture", playerId, unitId: action.unitId, objectiveId: action.objectiveId }
        : null;
    case "guard":
      return typeof action.unitId === "string"
        ? { type: "guard", playerId, unitId: action.unitId }
        : null;
    case "recruit":
    case "end_turn":
      return { type: action.type, playerId };
    default:
      return null;
  }
}

export async function GET(request: Request, context: RouteContext<"/api/rooms/[roomId]">) {
  const { roomId } = await context.params;
  const cookieHeader = request.headers.get("cookie");
  try {
    const room = await getRoom(roomId);
    if (!room) return Response.json({ error: "Room tidak ditemukan." }, { status: 404 });
    const session = await resolvePlayerSession(cookieHeader);
    const playerView = getPlayerRoomView(room, session.playerId);
    if (!playerView) return Response.json({ error: "Room tidak ditemukan." }, { status: 404 });
    const response = Response.json(playerView, { headers: { "Cache-Control": "no-store" } });
    return setPlayerSessionCookie(response, session);
  } catch (error) {
    console.error("Failed to read a game room.", error);
    return Response.json({ error: "Gagal membaca room." }, { status: 500 });
  }
}

export async function POST(request: Request, context: RouteContext<"/api/rooms/[roomId]">) {
  const { roomId } = await context.params;
  let session: PlayerSession | undefined;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Format request tidak valid." }, { status: 400 });
  }
  try {
    session = await resolvePlayerSession(request.headers.get("cookie"));
    const action = parseRoomAction(body, session.playerId);
    if (!action) {
      return Response.json({ error: "Aksi tidak valid." }, { status: 400 });
    }
    const room = await updateRoom(roomId, action);
    const playerView = getPlayerRoomView(room, session.playerId);
    if (!playerView) return Response.json({ error: "Room tidak ditemukan." }, { status: 404 });
    return setPlayerSessionCookie(Response.json(playerView), session);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal memperbarui room.";
    const hasSystemCode = error !== null && typeof error === "object" && "code" in error;
    if (hasSystemCode || message.startsWith("DATABASE_URL")) {
      console.error("Failed to update a game room.", error);
      const response = Response.json({ error: "Gagal memperbarui room." }, { status: 500 });
      return session ? setPlayerSessionCookie(response, session) : response;
    }
    const status = message.includes("tidak ditemukan") ? 404 : 400;
    const response = Response.json({ error: message }, { status });
    return session ? setPlayerSessionCookie(response, session) : response;
  }
}
