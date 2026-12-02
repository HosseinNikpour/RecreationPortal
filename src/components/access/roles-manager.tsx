"use client";

import { useMemo, useState } from "react";

type Organization = { id: string; name: string; code: string };
type Permission = { id: string; key: string; name: string; moduleName: string; moduleKey: string; resourceName: string; actionName: string };
type Role = { id: string; name: string; key: string; description: string | null; organizationId: string; organizationName: string; permissionIds: string[]; permissionCount: number; userCount: number; isSystem: boolean; isActive: boolean };
type Props = { organizations: Organization[]; permissions: Permission[]; initialRoles: Role[] };
type FormMode = "create" | "edit" | "view";
type RoleForm = { organizationId: string; name: string; key: string; description: string; permissionIds: string[] };

const emptyForm = (organizationId = ""): RoleForm => ({ organizationId, name: "", key: "", description: "", permissionIds: [] });

export function RolesManager({ organizations, permissions, initialRoles }: Props) {
  const [roles, setRoles] = useState(initialRoles);
  const [query, setQuery] = useState("");
  const [organizationFilter, setOrganizationFilter] = useState("all");
  const [mode, setMode] = useState<FormMode | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RoleForm>(() => emptyForm(organizations[0]?.id || ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const grouped = useMemo(() => permissions.reduce<Record<string, Permission[]>>((acc, permission) => {
    (acc[permission.moduleName] ||= []).push(permission);
    return acc;
  }, {}), [permissions]);
  const filtered = roles.filter(role => {
    const term = query.trim().toLocaleLowerCase();
    const matchesText = !term || [role.name, role.key, role.organizationName, role.description || ""].some(value => value.toLocaleLowerCase().includes(term));
    return matchesText && (organizationFilter === "all" || role.organizationId === organizationFilter);
  });
  const selectedCount = form.permissionIds.length;
  const readonly = mode === "view";

  function setField<K extends keyof RoleForm>(field: K, value: RoleForm[K]) {
    setForm(current => ({ ...current, [field]: value }));
  }
  function togglePermission(id: string) {
    setField("permissionIds", form.permissionIds.includes(id) ? form.permissionIds.filter(item => item !== id) : [...form.permissionIds, id]);
  }
  function closeForm() { setMode(null); setEditingId(null); setError(""); }
  function beginCreate() {
    setEditingId(null);
    setForm(emptyForm(organizations[0]?.id || ""));
    setMode("create");
    setError("");
    document.getElementById("role-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function beginExisting(role: Role, nextMode: FormMode) {
    setEditingId(role.id);
    setForm({ organizationId: role.organizationId, name: role.name, key: role.key, description: role.description || "", permissionIds: [...role.permissionIds] });
    setMode(nextMode);
    setError("");
    requestAnimationFrame(() => document.getElementById("role-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  async function deactivateRole(role: Role) {
    if (!confirm(`نقش «${role.name}» غیرفعال شود؟ کاربران فعلی دیگر از مجوزهای این نقش استفاده نخواهند کرد.`)) return;
    setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/roles/${role.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "غیرفعال‌سازی نقش انجام نشد.");
      await refreshRoles();
      setMessage("نقش غیرفعال شد. سوابق و انتساب‌های قبلی آن حفظ شده‌اند.");
    } catch (e) { setError(e instanceof Error ? e.message : "خطای نامشخص"); }
  }

  async function refreshRoles() {
    const response = await fetch("/api/admin/roles", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "دریافت فهرست نقش‌ها ناموفق بود.");
    setRoles(result.roles);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (readonly) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(editingId ? `/api/admin/roles/${editingId}` : "/api/admin/roles", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, permissionIds: [...new Set(form.permissionIds)] })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "ذخیره نقش انجام نشد.");
      await refreshRoles();
      closeForm();
      setMessage(editingId ? "تغییرات نقش با موفقیت ذخیره شد." : "نقش جدید با موفقیت ایجاد شد.");
    } catch (e) { setError(e instanceof Error ? e.message : "خطای نامشخص"); }
    finally { setBusy(false); }
  }

  return <div dir="rtl">
    {(error || message) && <div className={`org-alert ${error ? "org-alert--error" : "org-alert--success"}`}>{error || message}<button type="button" onClick={() => { setError(""); setMessage(""); }}>×</button></div>}

    <div className="org-heading-actions" style={{ justifyContent: "flex-end", marginBottom: 14 }}>
      <span className="org-total">{roles.length.toLocaleString("fa-IR")} نقش</span>
      <button type="button" className="app-button app-button--primary" onClick={beginCreate}>＋ نقش جدید</button>
    </div>

    <section className="section-card org-list-card">
      <div className="section-card__heading">
        <div><h3>فهرست نقش‌ها</h3><p>برای مشاهده یا ویرایش، عملیات همان ردیف را انتخاب کنید. فرم فقط هنگام انتخاب عملیات نمایش داده می‌شود.</p></div>
        <div className="org-heading-actions">
          <input className="app-input org-search" placeholder="جستجو نام نقش، کلید یا مجموعه..." value={query} onChange={event => setQuery(event.target.value)} />
          <select className="app-input" value={organizationFilter} onChange={event => setOrganizationFilter(event.target.value)} aria-label="فیلتر مجموعه">
            <option value="all">همه مجموعه‌ها</option>
            {organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </div>
      </div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>نام نقش</th><th>کلید</th><th>مجموعه</th><th>کاربران</th><th>مجوزها</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
        {filtered.map(role => <tr key={role.id}>
          <td><strong>{role.name}</strong>{role.description && <small className="muted" style={{ display: "block" }}>{role.description}</small>}</td>
          <td><code>{role.key}</code></td><td>{role.organizationName}</td>
          <td>{role.userCount.toLocaleString("fa-IR")}</td><td>{role.permissionCount.toLocaleString("fa-IR")}</td>
          <td><span className={`org-status org-status--${role.isActive ? "active" : "inactive"}`}>{role.isActive ? "فعال" : "غیرفعال"}</span></td>
          <td><div className="row-actions"><button type="button" onClick={() => beginExisting(role, "view")}>مشاهده</button>{!role.isSystem && <button type="button" onClick={() => beginExisting(role, "edit")}>ویرایش</button>}{!role.isSystem && role.isActive && <button type="button" className="danger-text" onClick={() => deactivateRole(role)}>غیرفعال‌سازی</button>}{role.isSystem && <span className="muted">سیستمی</span>}</div></td>
        </tr>)}
        {!filtered.length && <tr><td colSpan={7} className="empty-row">نقشی با این مشخصات پیدا نشد.</td></tr>}
      </tbody></table></div>
    </section>

    {mode && <section className="form-panel org-form-panel" id="role-form">
      <div className="form-panel__heading"><div><h3>{mode === "create" ? "ایجاد نقش جدید" : mode === "edit" ? "ویرایش نقش" : "مشاهده اطلاعات نقش"}</h3><span>{readonly ? "اطلاعات نقش در حالت فقط‌خواندنی نمایش داده می‌شود." : "مشخصات نقش و مجوزهای قابل استفاده را تعیین کنید."}</span></div><button type="button" className="text-button" onClick={closeForm}>بستن ×</button></div>
      <form onSubmit={submit}><fieldset disabled={readonly || busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="org-form-section"><h4>اطلاعات اصلی نقش</h4><div className="form-grid">
          <label className="field"><span className="field__label">مجموعه *</span><select required className="app-input" value={form.organizationId} onChange={event => setField("organizationId", event.target.value)} disabled={mode !== "create"}><option value="">انتخاب مجموعه</option>{organizations.map(org => <option key={org.id} value={org.id}>{org.name} ({org.code})</option>)}</select></label>
          <label className="field"><span className="field__label">نام نقش *</span><input required maxLength={80} className="app-input" value={form.name} onChange={event => setField("name", event.target.value)} placeholder="مثلاً رسپشن" /></label>
          <label className="field"><span className="field__label">کلید انگلیسی *</span><input required minLength={2} maxLength={60} pattern="[a-z][a-z0-9._-]*" className="app-input ltr-input" value={form.key} onChange={event => setField("key", event.target.value.toLowerCase())} placeholder="reception" /></label>
          <label className="field"><span className="field__label">توضیحات</span><input maxLength={300} className="app-input" value={form.description} onChange={event => setField("description", event.target.value)} placeholder="توضیح کوتاه درباره این نقش" /></label>
        </div></div>
        <div className="org-form-section">
          <div className="form-panel__heading"><div><h4>مجوزهای نقش</h4><p className="section-hint">فقط مجوزهای موردنیاز این نقش را انتخاب کنید. دسترسی‌های انتخاب‌نشده برای این نقش فعال نخواهند بود.</p></div><span className="org-total">{selectedCount.toLocaleString("fa-IR")} مجوز انتخاب‌شده</span></div>
          {Object.entries(grouped).map(([moduleName, modulePermissions]) => <div className="permission-group" key={moduleName} style={{ marginBottom: 16 }}><strong style={{ display: "block", marginBottom: 9 }}>{moduleName}</strong><div className="module-check-grid">{modulePermissions.map(permission => <label className="module-check" key={permission.id}><input type="checkbox" checked={form.permissionIds.includes(permission.id)} onChange={() => togglePermission(permission.id)} /><span><strong>{permission.resourceName} - {permission.actionName}</strong><small><code>{permission.key}</code></small></span></label>)}</div></div>)}
          {!permissions.length && <p className="empty-row">مجوز فعالی در سامانه ثبت نشده است.</p>}
        </div>
      </fieldset>
      {!readonly && <div className="form-actions"><button type="button" className="app-button app-button--secondary" onClick={closeForm}>انصراف</button><button type="submit" className="app-button app-button--primary" disabled={busy || !form.organizationId || !form.name.trim() || !form.key.trim()}>{busy ? "در حال ذخیره..." : editingId ? "ذخیره تغییرات" : "ایجاد نقش"}</button></div>}
    </form></section>}
  </div>;
}
