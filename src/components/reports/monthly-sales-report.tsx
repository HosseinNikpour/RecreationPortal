"use client";

import { useEffect, useMemo, useState } from "react";

type Organization = { id: string; name: string };
type ItemRow = { id: string; name: string; code: string; categoryKey: string; categoryName: string; net: string; quantity: string; count: number; daily: { date: string; day: number; net: string; quantity: string }[] };
type CategoryRow = { key: string; name: string; net: string; quantity: string; count: number };
type DayRow = { date: string; day: number; weekday: number; isHoliday: boolean; net: string; quantity: string };
type MonthData = { start: string; end: string; net: string; quantity: string; normalAverage: string; holidayAverage: string; normalDays: number; holidayDays: number; daily: DayRow[]; categories: CategoryRow[]; items: ItemRow[] };
type ReportData = { organization: Organization; period: { year: number; month: number; monthName: string; previousYear: number; previousMonth: number; previousMonthName: string }; holidayWeekdays: number[]; canManageHolidays: boolean; current: MonthData; previous: MonthData };

const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
const WEEKDAYS = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
const money = (value: string | number | bigint) => Number(value).toLocaleString("fa-IR", { maximumFractionDigits: 0 });
const percentChange = (current: string, previous: string) => {
  const a = Number(current), b = Number(previous);
  if (!b) return null;
  return ((a - b) / b) * 100;
};
const pct = (value: number | null) => value === null ? "قابل محاسبه نیست" : `${value > 0 ? "+" : ""}${value.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪`;
const typeLabel = (_key: string, name: string) => name || "بدون گروه";

function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="report-change report-change--neutral">بدون مبنای مقایسه</span>;
  const positive = value > 0;
  const negative = value < 0;
  return <span className={`report-change ${positive ? "report-change--up" : negative ? "report-change--down" : "report-change--neutral"}`}>{value > 0 ? "↑" : value < 0 ? "↓" : "→"} {pct(value)} نسبت به ماه قبل</span>;
}
function Kpi({ title, value, change, note }: { title: string; value: string; change: number | null; note: string }) {
  return <article className="report-kpi"><span className="report-kpi__label">{title}</span><strong className="report-kpi__value">{money(value)} <small>ریال</small></strong><Change value={change}/><span className="report-kpi__note">{note}</span></article>;
}

export function MonthlySalesReport({ organizations, initialOrganizationId }: { organizations: Organization[]; initialOrganizationId: string }) {
  const currentJalali = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric", month: "numeric" }).formatToParts(new Date());
    return { year: Number(parts.find((part) => part.type === "year")?.value), month: Number(parts.find((part) => part.type === "month")?.value) };
  }, []);
  const [organizationId, setOrganizationId] = useState(initialOrganizationId);
  const [year, setYear] = useState(currentJalali.year);
  const [month, setMonth] = useState(currentJalali.month);
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | "days" | null>(null);
  const [selectedItem, setSelectedItem] = useState<string | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    setLoading(true); setError(""); setExpanded(null); setSelectedItem(null);
    fetch(`/api/reports/monthly?organizationId=${encodeURIComponent(organizationId)}&year=${year}&month=${month}`)
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "دریافت گزارش ناموفق بود."); return body as ReportData; })
      .then((result) => { if (active) { setData(result); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "دریافت گزارش با خطا مواجه شد."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [organizationId, year, month]);

  const groups = data?.current.categories ?? [];
  const selectedItems = useMemo(() => {
    if (!data || !expanded || expanded === "days") return [];
    return data.current.items.filter((item) => item.categoryKey === expanded);
  }, [data, expanded]);

  function toggleSection(section: string) {
    setExpanded((old) => old === section ? null : section);
    setSelectedItem(null);
  }

  if (!organizations.length) return <div className="section-card">مجموعه‌ای برای نمایش گزارش در دسترس نیست.</div>;
  const current = data?.current;
  const previous = data?.previous;

  return <div className="monthly-report" dir="rtl">
    <div className="page-heading">
      <div><span className="page-kicker">ماژول گزارش‌ها</span><h1>گزارش مدیریتی فروش</h1><p>نمای کلی عملکرد مجموعه و بررسی جزئیات با مقایسه ماهانه</p></div>
      <div className="report-filters">
        <label className="field"><span className="field__label">مجموعه</span><select className="app-input" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>
        <label className="field"><span className="field__label">سال</span><select className="app-input" value={year} onChange={(event) => setYear(Number(event.target.value))}>{Array.from({ length: 9 }, (_, index) => currentJalali.year - 4 + index).map((value) => <option key={value} value={value}>{value.toLocaleString("fa-IR")}</option>)}</select></label>
        <label className="field"><span className="field__label">ماه</span><select className="app-input" value={month} onChange={(event) => setMonth(Number(event.target.value))}>{MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></label>
      </div>
    </div>

    {loading && <div className="section-card report-state">در حال محاسبه گزارش مجموعه...</div>}
    {error && <div className="org-alert org-alert--error">{error}</div>}
    {!loading && data && current && previous && <>
      <div className="report-period-line"><span>گزارش {data.period.monthName} {data.period.year.toLocaleString("fa-IR")}</span><span>مقایسه با {data.period.previousMonthName} {data.period.previousYear.toLocaleString("fa-IR")}</span></div>

      {data.canManageHolidays && <section className="report-holiday-settings"><div className="report-holiday-settings__intro"><div><strong>تقویم تعطیلات رسمی و مناسبتی</strong><p>پنجشنبه و جمعه به‌صورت خودکار تعطیل‌اند؛ تاریخ‌های مناسبتی از تقویم سراسری سامانه اعمال می‌شوند.</p></div><a className="text-button" href="/admin/holidays">مدیریت تقویم تعطیلات ←</a></div></section>}

      <section className="report-kpi-grid report-kpi-grid--three">
        <Kpi title="فروش خالص ماه" value={current.net} change={percentChange(current.net, previous.net)} note={`ماه قبل: ${money(previous.net)} ریال`}/>
        <Kpi title="میانگین فروش روزهای عادی" value={current.normalAverage} change={percentChange(current.normalAverage, previous.normalAverage)} note={`${current.normalDays.toLocaleString("fa-IR")} روز عادی · ماه قبل ${money(previous.normalAverage)} ریال`}/>
        <Kpi title="میانگین فروش روزهای تعطیل" value={current.holidayAverage} change={percentChange(current.holidayAverage, previous.holidayAverage)} note={`${current.holidayDays.toLocaleString("fa-IR")} روز تعطیل · ماه قبل ${money(previous.holidayAverage)} ریال`}/>
      </section>

      <section className="report-section-card">
        <div className="report-section-heading"><div><h2>روند فروش خالص روزانه</h2><p>مبالغ بر اساس فروش خالص هر روز؛ روزهای تعطیل با رنگ متفاوت مشخص شده‌اند.</p></div></div>
        <div className="report-daily-chart">
          {current.daily.map((day) => {
            const max = Math.max(1, ...current.daily.map((row) => Number(row.net)));
            const height = Math.max(3, Number(day.net) / max * 100);
            return <div className={`report-daily-bar-wrap ${day.isHoliday ? "is-holiday" : ""}`} key={day.date} title={`${day.day.toLocaleString("fa-IR")} ${data.period.monthName} - ${WEEKDAYS[day.weekday]}: ${money(day.net)} ریال${day.isHoliday ? " (تعطیل)" : ""}`}><div className="report-daily-bar-track"><div className="report-daily-bar" style={{ height: `${height}%` }}/></div><span>{day.day.toLocaleString("fa-IR")}</span></div>;
          })}
        </div>
        <div className="report-chart-legend"><span><i className="report-legend-dot"/> روز عادی</span><span><i className="report-legend-dot report-legend-dot--holiday"/> روز تعطیل</span><span>برای مشاهده مبلغ، نشانگر را روی ستون قرار دهید.</span></div>
      </section>

      <section className="report-section-card">
        <div className="report-section-heading"><div><h2>ترکیب فروش خالص مجموعه</h2><p>برای ورود به جزئیات هر بخش روی کارت آن کلیک کنید.</p></div></div>
        <div className="report-segment-grid">
          {groups.map((group) => {
            const previousGroup = previous.categories.find((row) => row.key === group.key);
            const net = Number(group.net);
            return <button type="button" key={group.key} className={`report-segment-card ${expanded === group.key ? "is-active" : ""}`} onClick={() => toggleSection(group.key)}>
              <span className="report-segment-card__top"><strong>{group.name}</strong><span>مشاهده جزئیات ←</span></span>
              <strong className="report-segment-card__amount">{money(group.net)} <small>ریال</small></strong>
              <span className="report-segment-card__meta">{group.count.toLocaleString("fa-IR")} ردیف فروش</span>
              <Change value={percentChange(String(net), previousGroup?.net || "0")}/>
              <span className="report-segment-card__description">سهم این گروه از فروش خالص مجموعه</span>
            </button>;
          })}
          {!groups.length && <p className="report-state">برای این ماه گروه فروش دارای تراکنش ثبت نشده است.</p>}
        </div>
        {expanded && expanded !== "days" && <div className="report-drill-panel">
          <div className="report-drill-heading"><div><h3>جزئیات {groups.find((group) => group.key === expanded)?.name || "گروه فروش"}</h3><p>مقایسه فروش خالص اقلام با ماه قبل؛ برای مشاهده جزئیات قلم انتخاب کنید.</p></div><button className="text-button" onClick={() => { setExpanded(null); setSelectedItem(null); }}>بستن جزئیات ×</button></div>

          <div className="table-wrap report-table-wrap"><table className="data-table report-table"><thead><tr><th>قلم فروش</th><th>گروه</th><th>فروش خالص</th><th>تعداد</th><th>تغییر نسبت به ماه قبل</th><th>جزئیات</th></tr></thead><tbody>
            {selectedItems.map((item) => {
              const old = previous.items.find((row) => row.id === item.id);
              return <tr key={item.id}><td><strong>{item.name}</strong><small>{item.code}</small></td><td>{typeLabel(item.categoryKey, item.categoryName)}</td><td>{money(item.net)} ریال</td><td>{money(item.quantity)}</td><td><Change value={percentChange(item.net, old?.net || "0")}/></td><td><button className="text-button" onClick={() => setSelectedItem(item.id)}>نمایش ←</button></td></tr>;
            })}
            {!selectedItems.length && <tr><td colSpan={6} className="empty-cell">برای این بخش داده‌ای ثبت نشده است.</td></tr>}
          </tbody></table></div>
          {selectedItem && <div className="report-item-detail"><div className="report-drill-heading"><div><h4>{data.current.items.find((item) => item.id === selectedItem)?.name}</h4><p>خلاصه فروش قلم انتخاب‌شده در ماه جاری</p></div><button className="text-button" onClick={() => setSelectedItem(null)}>بستن ×</button></div><div className="report-item-detail__stats"><div><span>فروش خالص</span><strong>{money(data.current.items.find((item) => item.id === selectedItem)?.net || "0")} ریال</strong></div><div><span>تعداد</span><strong>{money(data.current.items.find((item) => item.id === selectedItem)?.quantity || "0")}</strong></div><div><span>ماه قبل</span><strong>{money(data.previous.items.find((item) => item.id === selectedItem)?.net || "0")} ریال</strong></div></div><div className="table-wrap report-table-wrap"><table className="data-table report-table"><thead><tr><th>روز</th><th>فروش خالص</th><th>تعداد</th></tr></thead><tbody>{(data.current.items.find((item) => item.id === selectedItem)?.daily || []).map((day) => <tr key={day.date}><td>{day.day.toLocaleString("fa-IR")} {data.period.monthName}</td><td>{money(day.net)} ریال</td><td>{money(day.quantity)}</td></tr>)}</tbody></table></div><p className="report-caveat">مبلغ خالص هر قلم به نسبت سهم آن از ردیف‌های همان روز محاسبه شده است تا مجموع اقلام با فروش خالص ثبت‌شده روز برابر باشد.</p></div>}
        </div>}
      </section>

      <section className="report-section-card">
        <div className="report-section-heading"><div><h2>جزئیات فروش خالص روزانه</h2><p>مبلغ خالص هر روز همراه با مشخص بودن روزهای تعطیل.</p></div><button className="text-button" onClick={() => toggleSection("days")}>{expanded === "days" ? "بستن جدول ×" : "نمایش جدول روزانه ←"}</button></div>
        {expanded === "days" && <div className="table-wrap report-table-wrap"><table className="data-table report-table"><thead><tr><th>تاریخ</th><th>روز هفته</th><th>نوع روز</th><th>فروش خالص</th><th>تعداد</th></tr></thead><tbody>{current.daily.map((day) => <tr key={day.date} className={day.isHoliday ? "report-holiday-row" : ""}><td>{day.day.toLocaleString("fa-IR")} {data.period.monthName}</td><td>{WEEKDAYS[day.weekday]}</td><td>{day.isHoliday ? "تعطیل" : "عادی"}</td><td><strong>{money(day.net)} ریال</strong></td><td>{money(day.quantity)}</td></tr>)}</tbody></table></div>}
      </section>
      <p className="report-caveat">میانگین روزهای عادی و تعطیل بر اساس تمام روزهای تقویمی همان نوع محاسبه می‌شود؛ روزهای بدون فروش نیز با مبلغ صفر در میانگین لحاظ می‌شوند. فروش خالص روزانه به نسبت مبلغ ردیف‌ها بین اقلام و گروه‌ها توزیع شده است؛ بنابراین جمع گروه‌ها با فروش خالص کل برابر می‌شود.</p>
    </>}
  </div>;
}
