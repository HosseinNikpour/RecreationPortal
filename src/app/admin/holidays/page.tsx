import { AppShell } from "@/components/layout/app-shell";
import { HolidayCalendarManager } from "@/components/admin/holiday-calendar-manager";
import { requireSystemAdminPage } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
export default async function HolidaysPage(){await requireSystemAdminPage();const rows=await prisma.holidayDate.findMany({orderBy:{date:"asc"}});const initial=rows.map(row=>({...row,date:row.date.toISOString().slice(0,10)}));return <AppShell><HolidayCalendarManager initial={initial}/></AppShell>;}
