import { createStoredRoom, listRooms } from "@/lib/room-store";

export async function GET() {
  try {
    return Response.json(await listRooms(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Gagal membaca daftar room." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Format request tidak valid." }, { status: 400 });
  }
  try {
    if (!body || typeof body !== "object") {
      return Response.json({ error: "Data room tidak valid." }, { status: 400 });
    }
    const { name, playerId, playerName } = body as Record<string, unknown>;
    if (
      typeof name !== "string" ||
      typeof playerId !== "string" ||
      typeof playerName !== "string" ||
      !name.trim() ||
      !playerId.trim() ||
      !playerName.trim()
    ) {
      return Response.json({ error: "Nama room dan pemain wajib diisi." }, { status: 400 });
    }
    const room = await createStoredRoom(name.trim().slice(0, 32), playerId, playerName.trim().slice(0, 20));
    return Response.json(room, { status: 201 });
  } catch {
    return Response.json({ error: "Gagal membuat room." }, { status: 500 });
  }
}
