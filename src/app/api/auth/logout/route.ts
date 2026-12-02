import { NextResponse } from "next/server";
import { revokeCurrentSession, verifySameOrigin } from "@/lib/auth/session";
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ message: "درخواست نامعتبر است." }, { status: 403 });
  await revokeCurrentSession();
  return NextResponse.json({ ok: true, redirectTo: "/login" });
}
