"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const nav = [
  ["نمای کلی", "/dashboard"],
  ["مجموعه‌ها", "/admin/organizations"],
  ["کاربران", "/admin/users"],
  ["دسترسی کاربران", "/admin/access"],
  ["اطلاعات پایه", "/admin/lookups"],
  ["تقویم تعطیلات", "/admin/holidays"],
  ["پذیرش و صدور فاکتور", "/sales/pos"],
  ["صندوق روزانه", "/sales/cash"],
  ["ثبت فروش روزانه (قدیمی)", "/sales/daily"],
  ["گزارش مدیریتی فروش", "/reports/monthly"],
  ["مدیریت اقلام فروش", "/sales/items"],
  ["تنظیمات سامانه", "/admin/settings"]
] as const;
export function SidebarNav(){
 const pathname=usePathname();
 return <nav className="sidebar__nav">{nav.map(([label,href])=>{const active=pathname===href||pathname.startsWith(href+"/");return <Link className={active?"nav-link nav-link--active":"nav-link"} href={href} key={href} aria-current={active?"page":undefined}><span className="nav-link__dot" />{label}</Link>;})}</nav>;
}
