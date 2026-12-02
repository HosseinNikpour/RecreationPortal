export type SheetRow = string[];
const decoder = new TextDecoder();
async function inflateRaw(data: Uint8Array) {
  const stream = new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(file: ArrayBuffer) {
  const bytes = new Uint8Array(file); const view = new DataView(file); let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("ساختار فایل اکسل معتبر نیست.");
  const count = view.getUint16(eocd + 10, true); let cursor = view.getUint32(eocd + 16, true); const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true), compressed = view.getUint32(cursor + 20, true), nameLen = view.getUint16(cursor + 28, true), extraLen = view.getUint16(cursor + 30, true), commentLen = view.getUint16(cursor + 32, true), local = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLen));
    if (!name.endsWith("/")) {
      const localName = view.getUint16(local + 26, true), localExtra = view.getUint16(local + 28, true), start = local + 30 + localName + localExtra; const raw = bytes.slice(start, start + compressed);
      files.set(name, method === 0 ? raw : method === 8 ? await inflateRaw(raw) : new Uint8Array());
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}
function xml(text: string) { return new DOMParser().parseFromString(text, "application/xml"); }
function colIndex(ref: string) { const letters = ref.match(/[A-Z]+/i)?.[0]?.toUpperCase() || "A"; let n=0; for(const c of letters)n=n*26+c.charCodeAt(0)-64; return n-1; }
export async function readXlsx(file: File, requestedSheet?: string | null): Promise<{ sheetNames: string[]; rows: SheetRow[]; sheetName: string }> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw new Error("فعلاً فقط فایل‌های Excel با پسوند .xlsx پشتیبانی می‌شوند.");
  const files = await unzip(await file.arrayBuffer()); const get = (path:string) => { const value=files.get(path); if(!value)throw new Error(`بخش ${path} در فایل اکسل پیدا نشد.`); return decoder.decode(value); };
  const workbook = xml(get("xl/workbook.xml")); const rels = xml(get("xl/_rels/workbook.xml.rels"));
  const relationMap = new Map<string,string>(Array.from(rels.getElementsByTagName("Relationship")).map(el=>[el.getAttribute("Id")||"",el.getAttribute("Target")||""] as [string,string]));
  const sheets = Array.from(workbook.getElementsByTagName("sheet")).map(el=>({name:el.getAttribute("name")||"",target:relationMap.get(el.getAttribute("r:id")||"")||""}));
  if(!sheets.length)throw new Error("هیچ شیتی در فایل اکسل پیدا نشد.");
  const selected = (requestedSheet && sheets.find(s=>s.name===requestedSheet)) || sheets[0];
  const target = selected.target.replace(/^\//, "").replace(/^\.\//, ""); const path = target.startsWith("xl/") ? target : `xl/${target}`;
  const shared = files.has("xl/sharedStrings.xml") ? Array.from(xml(get("xl/sharedStrings.xml")).getElementsByTagName("si")).map(si=>Array.from(si.getElementsByTagName("t")).map(t=>t.textContent||"").join("")) : [];
  const doc = xml(get(path)); const rows: SheetRow[]=[];
  for(const row of Array.from(doc.getElementsByTagName("row"))){const cells=Array.from(row.getElementsByTagName("c"));const values:string[]=[];for(const cell of cells){const ref=cell.getAttribute("r")||"A1",idx=colIndex(ref),type=cell.getAttribute("t"),v=cell.getElementsByTagName("v")[0]?.textContent||"";let value=v;if(type==="s")value=shared[Number(v)]||"";else if(type==="inlineStr")value=Array.from(cell.getElementsByTagName("t")).map(t=>t.textContent||"").join("");values[idx]=value;}rows.push(values.map(v=>v??""));}
  return {sheetNames:sheets.map(s=>s.name),rows,sheetName:selected.name};
}
export function resolveColumn(row:string[], mapping:string, header?:string[]) { const key=mapping.trim(); if(!key)return ""; if(header){const i=header.findIndex(h=>h.trim().toLowerCase()===key.toLowerCase());if(i>=0)return row[i]||"";} if(/^\d+$/.test(key))return row[Number(key)]||""; if(/^[A-Z]+$/i.test(key)){let n=0;for(const c of key.toUpperCase())n=n*26+c.charCodeAt(0)-64;return row[n-1]||"";}return ""; }
