import { AppShell } from "@/components/layout/app-shell";
import { CashManager } from "@/components/sales/cash-manager";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
export default async function SalesCashPage({searchParams}:{searchParams:Promise<{organizationId?:string}>}){
 const user=await requireUser();const query=await searchParams;
 const organizations=await prisma.organization.findMany({where:{deletedAt:null,...(user.isSystemAdmin?{}:{members:{some:{userId:user.id,status:{key:"ACTIVE"}}}})},select:{id:true,name:true},orderBy:{name:"asc"}});
 const initial=organizations.some(o=>o.id===query.organizationId)?query.organizationId!:organizations[0]?.id||"";
 return <AppShell>{organizations.length?<CashManager organizations={organizations} initialOrganizationId={initial}/>:<div className="section-card">برای مشاهده صندوق، ابتدا عضو یک مجموعه فعال شوید.</div>}</AppShell>;
}
