import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sha256, verifySameOrigin } from "@/lib/auth/session";
const schema = z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(200) });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "رمز عبور باید حداقل ۸ کاراکتر باشد." }, { status: 400 });
  const reset = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(parsed.data.token) }, include: { user: true } });
  if (!reset || reset.usedAt || reset.expiresAt <= new Date() || reset.user.deletedAt) return NextResponse.json({ message: "پیوند بازیابی نامعتبر یا منقضی شده است." }, { status: 400 });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: reset.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.userSession.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: new Date() } })
  ]);
  return NextResponse.json({ ok: true, message: "رمز عبور با موفقیت تغییر کرد." });
}
