import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";
const schema = z.object({ name: z.string().trim().min(2).max(120), code: z.string().trim().max(40).regex(/^[A-Za-z0-9_-]+$/).optional().or(z.literal("")), description: z.string().trim().max(500).optional().nullable() });
export async function POST(request: Request) {
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "اطلاعات گروه معتبر نیست." }, { status: 400 });
  const data = parsed.data; const code = data.code ? data.code.toUpperCase() : null;
  if (code && await prisma.organizationGroup.findUnique({ where: { code } })) return NextResponse.json({ error: "کد گروه تکراری است." }, { status: 409 });
  const group = await prisma.organizationGroup.create({ data: { name: data.name, code, description: data.description || null } });
  await prisma.auditLog.create({ data: { userId: auth.user.id, moduleKey: "organizations", entityName: "OrganizationGroup", recordId: group.id, actionKey: "create", changes: { after: { name: group.name, code: group.code } } } });
  return NextResponse.json({ group }, { status: 201 });
}
