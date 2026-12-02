import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";

const schema = z.object({
  name: z.string().trim().min(2).max(150), tradeName: z.string().trim().max(150).optional().nullable(),
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/).transform(v => v.toUpperCase()),
  description: z.string().trim().max(1000).optional().nullable(),
  statusKey: z.string().trim().min(2).max(40), logoUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")), secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().nullable(), email: z.union([z.string().trim().email().max(150), z.literal("")]).optional(),
  address: z.string().trim().max(500).optional().nullable(), province: z.string().trim().max(100).optional().nullable(), city: z.string().trim().max(100).optional().nullable(),
  timezone: z.string().trim().min(3).max(80).default("Asia/Tehran"), locale: z.string().trim().min(2).max(20).default("fa-IR"),
  calendarType: z.string().trim().min(3).max(20).default("JALALI"), currencyCode: z.string().trim().length(3).default("IRR"), moduleIds: z.array(z.string()).default([])
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSystemAdminApi();
  if ("response" in auth) return auth.response;
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات واردشده معتبر نیست.", details: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;
  const current = await prisma.organization.findFirst({ where: { id, deletedAt: null }, include: { moduleAccess: true } });
  if (!current) return NextResponse.json({ error: "مجموعه پیدا نشد." }, { status: 404 });
  const duplicate = await prisma.organization.findFirst({ where: { code: data.code, id: { not: id } } });
  if (duplicate) return NextResponse.json({ error: "این کد مجموعه قبلاً ثبت شده است." }, { status: 409 });
  const status = await prisma.lookupItem.findFirst({ where: { key: data.statusKey, group: { key: "ORGANIZATION_STATUS" }, isActive: true } });
  if (!status) return NextResponse.json({ error: "وضعیت انتخاب‌شده معتبر نیست." }, { status: 400 });
  const validModules = await prisma.module.findMany({ where: { id: { in: data.moduleIds }, isActive: true }, select: { id: true } });
  const moduleIds = new Set(validModules.map(m => m.id));
  const updated = await prisma.$transaction(async tx => {
    const org = await tx.organization.update({ where: { id }, data: {
      name: data.name, tradeName: data.tradeName || null, code: data.code,
      description: data.description || null, statusId: status.id, logoUrl: data.logoUrl || null,
      primaryColor: data.primaryColor || null, secondaryColor: data.secondaryColor || null,
      phone: data.phone || null, email: data.email || null, address: data.address || null,
      province: data.province || null, city: data.city || null, timezone: data.timezone,
      locale: data.locale, calendarType: data.calendarType, currencyCode: data.currencyCode
    } });
    for (const module of await tx.module.findMany({ where: { isActive: true }, select: { id: true } })) {
      await tx.organizationModule.upsert({
        where: { organizationId_moduleId: { organizationId: id, moduleId: module.id } },
        create: { organizationId: id, moduleId: module.id, isEnabled: moduleIds.has(module.id), disabledAt: moduleIds.has(module.id) ? null : new Date() },
        update: { isEnabled: moduleIds.has(module.id), disabledAt: moduleIds.has(module.id) ? null : new Date(), enabledAt: moduleIds.has(module.id) ? new Date() : undefined }
      });
    }
    const before = { name: current.name, code: current.code, statusId: current.statusId, moduleIds: current.moduleAccess.filter(m => m.isEnabled).map(m => m.moduleId) };
    await tx.auditLog.create({ data: { userId: auth.user.id, organizationId: id, moduleKey: "organizations", entityName: "Organization", recordId: id, actionKey: "update", changes: { before, after: { name: org.name, code: org.code, statusId: org.statusId, moduleIds: [...moduleIds] } } } });
    return org;
  });
  return NextResponse.json({ organization: updated });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSystemAdminApi();
  if ("response" in auth) return auth.response;
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const { id } = await params;
  const current = await prisma.organization.findFirst({ where: { id, deletedAt: null } });
  if (!current) return NextResponse.json({ error: "مجموعه پیدا نشد." }, { status: 404 });
  const activeMembers = await prisma.organizationMember.count({ where: { organizationId: id, status: { key: "ACTIVE" } } });
  if (activeMembers > 0) return NextResponse.json({ error: `این مجموعه ${activeMembers} عضویت فعال دارد. ابتدا عضویت‌ها را تعیین تکلیف کنید.` }, { status: 409 });
  await prisma.$transaction(async tx => {
    await tx.organization.update({ where: { id }, data: { deletedAt: new Date() } });
    await tx.auditLog.create({ data: { userId: auth.user.id, organizationId: id, moduleKey: "organizations", entityName: "Organization", recordId: id, actionKey: "soft_delete", changes: { before: { name: current.name, code: current.code }, after: { deletedAt: new Date().toISOString() } } } });
  });
  return NextResponse.json({ success: true });
}
