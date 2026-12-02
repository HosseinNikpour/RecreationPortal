import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth/session";
import { LogoutButton } from "@/components/auth/logout-button";
import { SidebarNav } from "@/components/layout/sidebar-nav";

export async function AppShell({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const displayName = user.fullName || `${user.firstName} ${user.lastName}`.trim();
  return (
    <div className="app-shell" dir="rtl">
      <aside className="sidebar">
        <div className="brand"><div className="brand__mark">R</div><div><strong>Recreation Portal</strong><small>سامانه مدیریت مجموعه‌ها</small></div></div>
        <div className="sidebar__caption">فضای مدیریت</div>
        <SidebarNav />
        <div className="sidebar__footer">نسخه ۰.۷ · مدیریت سامانه</div>
      </aside>
      <main className="main-area">
        <header className="topbar"><div><span className="topbar__eyebrow">پنل مدیریت</span><strong>فضای کاری سامانه</strong></div><div className="topbar__user"><span className="avatar">{displayName.slice(0, 1)}</span><span>{displayName}</span><a className="account-link" href="/account/security">امنیت حساب</a><LogoutButton /></div></header>
        <div className="page-content">{children}</div>
      </main>
    </div>
  );
}
