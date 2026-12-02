"use client";
import { useMemo, useState } from "react";

type Props = { value: string; onChange: (value: string) => void; label?: string };
const formatter = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });
function jalaliParts(date: Date) { const parts = formatter.formatToParts(date); return { year: Number(parts.find(p => p.type === "year")?.value), month: Number(parts.find(p => p.type === "month")?.value), day: Number(parts.find(p => p.type === "day")?.value) }; }
function toJalaliString(iso: string) { if (!iso) return ""; const p = jalaliParts(new Date(`${iso}T00:00:00Z`)); const fa=(n:number)=>new Intl.NumberFormat("fa-IR",{useGrouping:false}).format(n).padStart(2,"۰"); return `${fa(p.year)}/${fa(p.month)}/${fa(p.day)}`; }
function toGregorian(y: number, m: number, d: number) { const daysBefore = m <= 7 ? (m - 1) * 31 : 6 * 31 + (m - 7) * 30; const guess = Date.UTC(y + 621, 2, 20) + (daysBefore + d - 1) * 86400000; for (let offset = -3; offset <= 3; offset++) { const date = new Date(guess + offset * 86400000); const p = jalaliParts(date); if (p.year === y && p.month === m && p.day === d) return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}-${String(date.getUTCDate()).padStart(2,"0")}`; } return ""; }
const monthNames = ["", "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
export function PersianDatePicker({ value, onChange, label = "تاریخ فروش" }: Props) {
 const current = useMemo(() => value ? jalaliParts(new Date(`${value}T00:00:00Z`)) : jalaliParts(new Date()), [value]);
 const [open,setOpen] = useState(false); const [month,setMonth] = useState({year:current.year,month:current.month});
 const first = toGregorian(month.year,month.month,1); const offset = first ? (new Date(`${first}T00:00:00Z`).getUTCDay()+1)%7 : 0;
 const days = month.month <= 6 ? 31 : month.month <= 11 ? 30 : (toGregorian(month.year,12,30) ? 30 : 29);
 const cells = [...Array(offset).fill(0),...Array.from({length:days},(_,i)=>i+1)];
 function move(delta:number){let y=month.year,m=month.month+delta;if(m<1){m=12;y--;}if(m>12){m=1;y++;}setMonth({year:y,month:m});}
 return <div className="field persian-date-field"><span className="field__label">{label}</span><button type="button" className="app-input persian-date-trigger" onClick={()=>setOpen(!open)}><span>{toJalaliString(value)||"انتخاب تاریخ"}</span><span>▦</span></button>
 {open && <div className="persian-calendar" dir="rtl"><div className="persian-calendar__head"><button type="button" onClick={()=>move(1)}>›</button><strong>{monthNames[month.month]} {month.year.toLocaleString("fa-IR")}</strong><button type="button" onClick={()=>move(-1)}>‹</button></div><div className="persian-calendar__grid">{["ش","ی","د","س","چ","پ","ج"].map(x=><span className="persian-calendar__weekday" key={x}>{x}</span>)}{cells.map((day,i)=>day===0?<span key={`e${i}`}/>:<button type="button" key={day} className={toGregorian(month.year,month.month,day)===value?"is-selected":""} onClick={()=>{const iso=toGregorian(month.year,month.month,day);if(iso)onChange(iso);setOpen(false);}}>{day.toLocaleString("fa-IR")}</button>)}</div><div className="persian-calendar__foot"><button type="button" onClick={()=>{const now=new Date();const p=jalaliParts(now);setMonth({year:p.year,month:p.month});onChange(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`);setOpen(false);}}>امروز</button><button type="button" onClick={()=>setOpen(false)}>بستن</button></div></div>}
 </div>;
}
