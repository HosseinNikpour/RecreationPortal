import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, revokeCurrentSession, verifySameOrigin } from "@/lib/auth/session";
const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(200) });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد سامانه شوید." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "رمز جدید باید حداقل ۸ کاراکتر باشد." }, { status: 400 });
  if (!(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) return NextResponse.json({ message: "رمز فعلی صحیح نیست." }, { status: 400 });
  if (parsed.data.currentPassword === parsed.data.newPassword) return NextResponse.json({ message: "رمز جدید باید با رمز فعلی متفاوت باشد." }, { status: 400 });
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) } });
  await prisma.userSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await revokeCurrentSession();
  return NextResponse.json({ ok: true, message: "رمز عبور تغییر کرد. لطفاً دوباره وارد شوید.", redirectTo: "/login" });
}
