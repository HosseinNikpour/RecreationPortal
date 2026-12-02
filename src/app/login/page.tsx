import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getCurrentUser } from "@/lib/auth/session";
export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return <main className="auth-page" dir="rtl"><section className="auth-card"><div className="auth-brand"><span>R</span><div><strong>Recreation Portal</strong><small>سامانه مدیریت مجموعه‌های تفریحی</small></div></div><div className="auth-title"><h1>ورود به سامانه</h1><p>برای ادامه، اطلاعات حساب کاربری خود را وارد کنید.</p></div><AuthForm mode="login" /><div className="auth-foot">دسترسی فقط برای کاربران تعریف‌شده توسط مدیر سامانه</div></section></main>;
}
