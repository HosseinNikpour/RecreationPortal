import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createOpaqueToken, sha256, verifySameOrigin } from "@/lib/auth/session";

const schema = z.object({ identifier: z.string().trim().min(1).max(150) });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "اطلاعات را بررسی کنید." }, { status: 400 });
  const identifier = parsed.data.identifier.toLowerCase();
  const user = await prisma.user.findFirst({
    where: { deletedAt: null, status: { is: { key: "ACTIVE" } }, OR: [{ username: identifier }, { email: identifier }] }
  });
  // Always return the same response to avoid account enumeration.
  if (user?.email && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD) {
    const token = createOpaqueToken(32);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt } });
    const appUrl = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
    });
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: user.email,
      subject: "بازیابی رمز عبور پورتال",
      text: `برای تعیین رمز جدید، حداکثر تا ۳۰ دقیقه دیگر از این پیوند استفاده کنید:\n${appUrl}/reset-password?token=${token}`
    });
  }
  return NextResponse.json({ ok: true, message: "اگر حساب فعالی با این مشخصات وجود داشته باشد، راهنمای بازیابی به ایمیل ثبت‌شده ارسال می‌شود." });
}
