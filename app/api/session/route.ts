import { resolvePlayerSession, setPlayerSessionCookie } from "@/lib/player-session";

export async function GET(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  try {
    const session = await resolvePlayerSession(cookieHeader);
    const response = Response.json(
      { playerId: session.playerId },
      { headers: { "Cache-Control": "no-store" } },
    );
    return setPlayerSessionCookie(response, session);
  } catch (error) {
    console.error("Failed to resolve player session.", error);
    return Response.json({ error: "Gagal menyiapkan sesi pemain." }, { status: 500 });
  }
}
