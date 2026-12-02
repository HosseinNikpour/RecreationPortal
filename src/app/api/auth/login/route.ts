import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clearLoginFailures, isLoginLocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { createSession, verifySameOrigin } from "@/lib/auth/session";

const schema = z.object({ username: z.string().trim().min(1).max(100), password: z.string().min(1).max(200) });
const genericError = () => NextResponse.json({ message: "نام کاربری یا رمز عبور صحیح نیست." }, { status: 401 });

export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "اطلاعات ارسالی نامعتبر است." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "نام کاربری و رمز عبور را وارد کنید." }, { status: 400 });

  const username = parsed.data.username.toLowerCase();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const key = `${ip}:${username}`;
  if (await isLoginLocked(key)) return NextResponse.json({ message: "تعداد تلاش‌ها بیش از حد مجاز است. ۱۵ دقیقه دیگر تلاش کنید." }, { status: 429 });

  const user = await prisma.user.findUnique({ where: { username }, include: { status: true } });
  const valid = !!user && !user.deletedAt && user.status?.key === "ACTIVE" && await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!valid || !user) {
    await recordLoginFailure(key);
    return genericError();
  }
  await clearLoginFailures(key);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession(user.id, request);
  return NextResponse.json({ ok: true, redirectTo: "/dashboard" });
}
