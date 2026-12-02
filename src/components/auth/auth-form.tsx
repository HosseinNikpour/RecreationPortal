"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type Mode = "login" | "forgot" | "reset" | "change";
export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: string) => setValues((old) => ({ ...old, [key]: value }));
  const field = (key: string, label: string, type = "text", placeholder = "") => (
    <label className="auth-field"><span>{label}</span><input className="app-input" type={type} autoComplete={type === "password" ? (key === "currentPassword" ? "current-password" : "new-password") : "username"} placeholder={placeholder} minLength={key === "newPassword" || (key === "password" && mode === "reset") ? 8 : undefined} value={values[key] || ""} onChange={(e) => set(key, e.target.value)} required /></label>
  );
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    if (mode === "reset" && values.password !== values.confirmPassword) { setError("تکرار رمز عبور مطابقت ندارد."); setBusy(false); return; }
    const endpoints: Record<Mode, string> = { login: "/api/auth/login", forgot: "/api/auth/forgot-password", reset: "/api/auth/reset-password", change: "/api/auth/change-password" };
    const payload: Record<string, string> = { ...values };
    if (mode === "reset") payload.token = new URLSearchParams(window.location.search).get("token") || "";
    try {
      const response = await fetch(endpoints[mode], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "خطایی رخ داد.");
      setMessage(result.message || "با موفقیت انجام شد.");
      if (result.redirectTo) router.replace(result.redirectTo);
      else if (mode === "reset") setTimeout(() => router.replace("/login"), 1600);
    } catch (e) { setError(e instanceof Error ? e.message : "ارتباط با سرور برقرار نشد."); }
    finally { setBusy(false); }
  }
  return <form className="auth-form" onSubmit={submit}>
    {mode === "login" && <>{field("username", "نام کاربری", "text", "نام کاربری خود را وارد کنید")}{field("password", "رمز عبور", "password", "رمز عبور")}</>}
    {mode === "forgot" && <>{field("identifier", "نام کاربری یا ایمیل", "text", "نام کاربری یا ایمیل ثبت‌شده")}</>}
    {mode === "reset" && <>{field("password", "رمز عبور جدید", "password", "حداقل ۸ کاراکتر")}{field("confirmPassword", "تکرار رمز عبور", "password", "رمز عبور جدید را تکرار کنید")}</>}
    {mode === "change" && <>{field("currentPassword", "رمز عبور فعلی", "password")}{field("newPassword", "رمز عبور جدید", "password", "حداقل ۸ کاراکتر")}</>}
    {error && <div className="auth-alert auth-alert--error">{error}</div>}
    {message && <div className="auth-alert auth-alert--success">{message}</div>}
    <button className="app-button app-button--primary auth-submit" disabled={busy}>{busy ? "در حال پردازش..." : mode === "login" ? "ورود به سامانه" : mode === "forgot" ? "ارسال راهنمای بازیابی" : mode === "reset" ? "ثبت رمز جدید" : "تغییر رمز عبور"}</button>
    {mode === "login" && <a className="auth-link" href="/forgot-password">رمز عبور را فراموش کرده‌اید؟</a>}
    {mode !== "login" && <a className="auth-link" href="/login">بازگشت به صفحه ورود</a>}
    {mode === "reset" && values.password && values.confirmPassword && values.password !== values.confirmPassword && <span className="field__error">تکرار رمز عبور مطابقت ندارد.</span>}
  </form>;
}
