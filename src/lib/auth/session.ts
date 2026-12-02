import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE = "recreation_portal_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export function createOpaqueToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export async function createSession(userId: string, request?: Request) {
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const forwarded = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  await prisma.userSession.create({
    data: {
      userId,
      tokenHash: sha256(token),
      expiresAt,
      ipAddress: forwarded || request?.headers.get("x-real-ip") || null,
      userAgent: request?.headers.get("user-agent") || null
    }
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt
  });
}

export async function revokeCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.userSession.updateMany({
      where: { tokenHash: sha256(token), revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }
  cookieStore.delete(SESSION_COOKIE);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.userSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { status: true } } }
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.deletedAt || session.user.status?.key !== "ACTIVE") {
    if (session && !session.revokedAt) await prisma.userSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    return null;
  }
  await prisma.userSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  return session.user;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function verifySameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const expected = new URL(request.url).origin;
    return new URL(origin).origin === expected;
  } catch {
    return false;
  }
}

export async function getRequestMetadata() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent") || null
  };
}

export { sha256 };
