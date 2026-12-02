import { prisma } from "@/lib/prisma";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const LOCK_MS = 15 * 60 * 1000;

export async function isLoginLocked(key: string) {
  const row = await prisma.authRateLimit.findUnique({ where: { key } });
  return !!row?.lockedUntil && row.lockedUntil > new Date();
}

export async function recordLoginFailure(key: string) {
  const now = new Date();
  const existing = await prisma.authRateLimit.findUnique({ where: { key } });
  if (!existing || now.getTime() - existing.windowStart.getTime() > WINDOW_MS) {
    await prisma.authRateLimit.upsert({
      where: { key },
      create: { key, attempts: 1, windowStart: now },
      update: { attempts: 1, windowStart: now, lockedUntil: null }
    });
    return;
  }
  const attempts = existing.attempts + 1;
  await prisma.authRateLimit.update({
    where: { key },
    data: { attempts, lockedUntil: attempts >= MAX_ATTEMPTS ? new Date(now.getTime() + LOCK_MS) : null }
  });
}

export async function clearLoginFailures(key: string) {
  await prisma.authRateLimit.deleteMany({ where: { key } });
}
