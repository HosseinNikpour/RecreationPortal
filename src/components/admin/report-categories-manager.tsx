"use client";
import { useEffect, useMemo, useState } from "react";
import { AppButton } from "@/components/ui/button";
import { AppInput } from "@/components/ui/input";
type Category = { id: string; name: string; sortOrder: number; isActive: boolean; _count: { items: number } };
export function ReportCategoriesManager({ organizationId }: { organizationId: string }) {
  const orgId = organizationId;
  const [rows, setRows] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [sortOrder, setSortOrder] = useState("0");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const filtered = useMemo(() => rows.filter((row) => row.name.toLowerCase().includes(query.toLowerCase())), [rows, query]);
  async function load() {
    if (!orgId) { setRows([]); return; }
    const response = await fetch(`/api/admin/report-categories?organizationId=${encodeURIComponent(orgId)}`);
    const data = await response.json();
    if (!response.ok) { setError(data.error || "دریافت گروه‌ها ناموفق بود."); return; }
    setRows(data.categories); setError("");
  }
  useEffect(() => { reset(); setQuery(""); setError(""); void load(); }, [orgId]);
  function reset() { setEditing(null); setName(""); setSortOrder("0"); setFormVisible(false); }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(editing ? `/api/admin/report-categories/${editing}` : "/api/admin/report-categories", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { name, sortOrder: Number(sortOrder), isActive: true } : { organizationId: orgId, name, sortOrder: Number(sortOrder) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "ذخیره گروه انجام نشد.");
      reset(); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "خطا در ذخیره"); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!confirm("گروه حذف شود؟ اقلام وابسته بدون گروه باقی می‌مانند.")) return;
    const response = await fetch(`/api/admin/report-categories/${id}`, { method: "DELETE" }); const data = await response.json();
    if (!response.ok) { setError(data.error || "حذف انجام نشد."); return; } await load();
  }
  return <div>
    <div className="section-card__heading" style={{ marginTop: 16 }}><div><h3>گروه‌های گزارش فروش</h3><p>گروه‌ها برای هر مجموعه جداگانه نگهداری می‌شوند.</p></div></div>
    {error && <div className="org-alert org-alert--error">{error}</div>}
    <div className="lookup-table-toolbar"><strong>فهرست گروه‌ها</strong><div className="lookup-table-toolbar__actions"><input className="app-input org-search" placeholder="جستجو در گروه‌ها..." value={query} onChange={(event) => setQuery(event.target.value)} /><AppButton onClick={() => { setEditing(null); setName(""); setSortOrder("0"); setFormVisible(true); }}>＋ افزودن گروه</AppButton></div></div>
    <div className="table-wrap"><table className="data-table"><thead><tr><th>گروه گزارش</th><th>ترتیب</th><th>تعداد اقلام</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.sortOrder}</td><td>{row._count.items.toLocaleString("fa-IR")}</td><td>{row.isActive ? "فعال" : "غیرفعال"}</td><td><div className="row-actions"><button type="button" onClick={() => { setEditing(row.id); setName(row.name); setSortOrder(String(row.sortOrder)); setFormVisible(true); }}>ویرایش</button><button type="button" className="danger-text" onClick={() => void remove(row.id)}>حذف</button></div></td></tr>)}{!filtered.length && <tr><td colSpan={5} className="empty-row">گروهی پیدا نشد.</td></tr>}</tbody></table></div>
    {formVisible && <section className="form-panel org-form-panel" style={{ marginTop: 20 }}><div className="form-panel__heading"><div><h3>{editing ? "ویرایش گروه" : "افزودن گروه جدید"}</h3><span>فرم ورود اطلاعات زیر جدول قرار دارد.</span></div><button type="button" className="text-button" onClick={reset}>پاک‌کردن فرم ×</button></div>
      <form onSubmit={save} className="report-category-form"><AppInput label="نام گروه" value={name} onChange={(event) => setName(event.target.value)} required /><AppInput label="ترتیب نمایش" inputMode="numeric" value={sortOrder} onChange={(event) => setSortOrder(event.target.value.replace(/[^0-9]/g, ""))} /><div className="form-actions"><AppButton type="submit" disabled={busy || !orgId}>{busy ? "در حال ذخیره..." : editing ? "ذخیره تغییرات" : "افزودن گروه"}</AppButton>{editing && <AppButton type="button" variant="secondary" onClick={reset}>انصراف</AppButton>}</div></form>
    </section>}
  </div>;
}
