import { AppShell } from "@/components/layout/app-shell";
import { AuthForm } from "@/components/auth/auth-form";
export default function AccountSecurityPage() { return <AppShell><div className="page-heading"><div><div className="page-kicker">حساب کاربری</div><h1>امنیت حساب</h1><p>برای امنیت بیشتر، رمز عبور قوی و منحصربه‌فرد انتخاب کنید.</p></div></div><section className="section-card security-card"><AuthForm mode="change" /></section></AppShell>; }
