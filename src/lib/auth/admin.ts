import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";

export async function requireSystemAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.isSystemAdmin) redirect("/dashboard?error=forbidden");
  return user;
}

export async function requireSystemAdminApi() {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "برای ادامه وارد سامانه شوید." }, { status: 401 }) };
  if (!user.isSystemAdmin) return { response: NextResponse.json({ error: "دسترسی مجاز نیست." }, { status: 403 }) };
  return { user };
}
