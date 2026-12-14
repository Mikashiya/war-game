import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getPrismaClient } from "@/lib/prisma";

const cookieName = "warroom_session";
const sessionLifetimeMs = 365 * 24 * 60 * 60 * 1000;

export type PlayerSession = {
  playerId: string;
  token: string;
  isNew: boolean;
};

function getToken(cookieHeader: string | null) {
  const cookie = cookieHeader
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${cookieName}=`));
  const token = cookie?.slice(cookieName.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function resolvePlayerSession(cookieHeader: string | null): Promise<PlayerSession> {
  const prisma = getPrismaClient();
  const token = getToken(cookieHeader);

  if (token) {
    const stored = await prisma.playerSession.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (stored && stored.expiresAt.getTime() > Date.now()) {
      return { playerId: stored.playerId, token, isNew: false };
    }
  }

  const newToken = randomBytes(32).toString("base64url");
  const playerId = randomUUID();
  await prisma.playerSession.create({
    data: {
      tokenHash: hashToken(newToken),
      playerId,
      expiresAt: new Date(Date.now() + sessionLifetimeMs),
    },
  });
  return { playerId, token: newToken, isNew: true };
}

export function setPlayerSessionCookie(response: Response, session: PlayerSession) {
  if (!session.isNew) return response;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.headers.set(
    "Set-Cookie",
    `${cookieName}=${session.token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetimeMs / 1000}${secure}`,
  );
  return response;
}
