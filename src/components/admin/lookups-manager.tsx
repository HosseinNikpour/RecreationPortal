"use client";
import { useEffect, useMemo, useState } from "react";
import { ReportCategoriesManager } from "@/components/admin/report-categories-manager";
type Group = { id: string; key: string; name: string; description: string | null; isSystem: boolean; _count: { items: number } };
type Item = { id: string; key: string; value: string; description: string | null; sortOrder: number; isDefault: boolean; isActive: boolean };
type Org = { id: string; name: string };
type Form = { key: string; value: string; description: string; sortOrder: string; isActive: boolean };
const empty: Form = { key: "", value: "", description: "", sortOrder: "0", isActive: true };
export function LookupsManager({ initialGroups, organizations }: { initialGroups: Group[]; organizations: Org[] }) {
  const [groups, setGroups] = useState(initialGroups);
  const [selected, setSelected] = useState(initialGroups[0]?.id || "REPORT_CATEGORIES");
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id || "");
  const [rows, setRows] = useState<Item[]>([]);
  const [form, setForm] = useState<Form>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const isReport = selected === "REPORT_CATEGORIES";
  const activeGroup = groups.find((group) => group.id === selected);
  const filtered = useMemo(() => rows.filter((row) => `${row.value} ${row.key} ${row.description || ""}`.toLowerCase().includes(query.toLowerCase())), [rows, query]);
  async function load() {
    if (!selected || isReport) return;
    const response = await fetch(`/api/admin/lookups?groupId=${encodeURIComponent(selected)}`);
    const data = await response.json();
    if (!response.ok) { setError(data.error || "دریافت اطلاعات ناموفق بود."); return; }
    setRows(data.group.items); setError("");
  }
  useEffect(() => { setForm(empty); setEditing(null); setFormVisible(false); setQuery(""); if (!isReport) void load(); }, [selected]);
  function reset() { setForm(empty); setEditing(null); setFormVisible(false); }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!activeGroup) return; setBusy(true); setError(""); setMessage("");
    try {
      const wasEditing = Boolean(editing);
      const payload = { ...form, sortOrder: Number(form.sortOrder), groupId: selected };
      const response = await fetch(editing ? `/api/admin/lookups/items/${editing}` : "/api/admin/lookups", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "ذخیره انجام نشد.");
      reset(); await load(); setMessage(wasEditing ? "مورد ویرایش شد." : "مورد جدید اضافه شد.");
      setGroups((old) => old.map((group) => group.id === selected ? { ...group, _count: { items: group._count.items + (wasEditing ? 0 : 1) } } : group));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "خطای نامشخص"); } finally { setBusy(false); }
  }
  async function remove(item: Item) {
    if (!confirm(`«${item.value}» حذف شود؟`)) return;
    const response = await fetch(`/api/admin/lookups/items/${item.id}`, { method: "DELETE" }); const data = await response.json();
    if (!response.ok) { setError(data.error || "حذف انجام نشد."); return; }
    await load(); setGroups((old) => old.map((group) => group.id === selected ? { ...group, _count: { items: Math.max(0, group._count.items - 1) } } : group)); setMessage("مورد حذف شد.");
  }
  return <div dir="rtl">
    <div className="page-heading"><div><span className="page-kicker">داده‌های مرجع سامانه</span><h1>اطلاعات پایه</h1><p>از فهرست زیر نوع اطلاعات را انتخاب کنید؛ فقط جدول انتخاب‌شده نمایش داده می‌شود.</p></div></div>
    <section className="section-card org-list-card">
      <div className="lookup-topbar">
        <label className="field"><span className="field__label">نوع جدول</span><select className="app-input" value={selected} onChange={(event) => { setSelected(event.target.value); setError(""); setMessage(""); }}>
          {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
          <option value="REPORT_CATEGORIES">گروه‌های گزارش فروش</option>
        </select></label>
        <label className="field"><span className="field__label">مجموعه (برای گروه‌های گزارش)</span><select className="app-input" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}><option value="">انتخاب مجموعه</option>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>
      </div>
      <p className="lookup-description">{activeGroup?.description || (isReport ? "گروه‌های گزارش فروش به تفکیک مجموعه" : "مدیریت مقادیر جدول انتخاب‌شده")}</p>
      {isReport ? <ReportCategoriesManager organizationId={organizationId} /> : <>
        <div className="lookup-table-toolbar"><strong>{activeGroup?.name || ""}</strong><div className="lookup-table-toolbar__actions"><input className="app-input org-search" placeholder="جستجو در جدول..." value={query} onChange={(event) => setQuery(event.target.value)} /><button type="button" className="app-button app-button--primary" onClick={() => { setEditing(null); setForm(empty); setFormVisible(true); }}>＋ افزودن مورد</button></div></div>
        {(error || message) && <div className={`org-alert ${error ? "org-alert--error" : "org-alert--success"}`}>{error || message}</div>}
        <div className="table-wrap"><table className="data-table"><thead><tr><th>عنوان</th><th>کلید</th><th>ترتیب</th><th>پیش‌فرض</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
          {filtered.map((item) => <tr key={item.id}><td><strong>{item.value}</strong></td><td><code>{item.key}</code></td><td>{item.sortOrder}</td><td>{item.isDefault ? "بله" : "خیر"}</td><td>{item.isActive ? "فعال" : "غیرفعال"}</td><td><div className="row-actions"><button type="button" onClick={() => { setEditing(item.id); setForm({ key: item.key, value: item.value, description: item.description || "", sortOrder: String(item.sortOrder), isActive: item.isActive }); setFormVisible(true); }}>ویرایش</button><button type="button" className="danger-text" onClick={() => void remove(item)}>حذف</button></div></td></tr>)}
          {!filtered.length && <tr><td colSpan={6} className="empty-row">موردی در این جدول پیدا نشد.</td></tr>}
        </tbody></table></div>
        {formVisible && <section className="form-panel org-form-panel" style={{ marginTop: 20 }}><div className="form-panel__heading"><div><h3>{editing ? "ویرایش مورد" : "افزودن مورد جدید"}</h3><span>فرم ثبت اطلاعات زیر جدول قرار دارد.</span></div><button type="button" className="text-button" onClick={reset}>پاک‌کردن فرم ×</button></div>
          <form onSubmit={save}><div className="form-grid"><label className="field"><span className="field__label">عنوان نمایشی *</span><input className="app-input" required value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} /></label><label className="field"><span className="field__label">کلید انگلیسی *</span><input className="app-input ltr-input" required pattern="[A-Za-z0-9_-]+" value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} /></label><label className="field"><span className="field__label">ترتیب نمایش</span><input className="app-input" inputMode="numeric" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value.replace(/[^0-9]/g, "") })} /></label><label className="field"><span className="field__label">توضیحات</span><input className="app-input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label><label className="module-check"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /><span>فعال</span></label></div><div className="form-actions"><button className="app-button app-button--primary" disabled={busy}>{busy ? "در حال ذخیره..." : editing ? "ذخیره تغییرات" : "افزودن مورد"}</button>{editing && <button type="button" className="app-button app-button--secondary" onClick={reset}>انصراف</button>}</div></form>
        </section>}
      </>}
    </section>
  </div>;
}
