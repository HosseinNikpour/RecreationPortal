import { AppShell } from "@/components/layout/app-shell";
import { SalesItemsManager } from "@/components/sales/sales-items-manager";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
export default async function SalesItemsPage({searchParams}:{searchParams:Promise<{organizationId?:string}>}){
 const user=await requireUser();const query=await searchParams;
 const organizations=await prisma.organization.findMany({where:{deletedAt:null,...(user.isSystemAdmin?{}:{members:{some:{userId:user.id,status:{key:"ACTIVE"}}}})},select:{id:true,name:true},orderBy:{name:"asc"}});
 const initial=organizations.some(o=>o.id===query.organizationId)?query.organizationId!:organizations[0]?.id||"";
 return <AppShell>{organizations.length?<SalesItemsManager organizations={organizations} initialOrganizationId={initial}/>:<div className="section-card"><h2>مجموعه‌ای در دسترس نیست</h2><p>برای استفاده از ماژول فروش، ابتدا باید عضو یک مجموعه فعال باشید و ماژول فروش برای آن مجموعه فعال شده باشد.</p></div>}</AppShell>;
}
