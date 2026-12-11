// Read spreadsheet files into rows of text without any library:
// CSV/TSV (quotes, ; , or tab) and Excel .xlsx (a zip of XML, unzipped with the browser's DecompressionStream).
// Old binary .xls is not supported: save it as .xlsx or .csv.

export async function readTable(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || file.type.includes('spreadsheetml')) return readXlsx(await file.arrayBuffer());
  if (name.endsWith('.xls')) throw new Error('XLS (Excel 97-2003) is not supported. Open it in Excel and save as .xlsx or .csv');
  return parseCSV((await file.text()).replace(/^﻿/, ''));
}

export function parseCSV(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = (c: string) => first.split(c).length - 1;
  const sep = count('\t') > count(',') && count('\t') > count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); cell = ''; if (row.some((c) => c)) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some((c) => c)) rows.push(row);
  return rows;
}

// ---------- minimal .xlsx reader ----------
async function unzip(buf: ArrayBuffer, want: RegExp = /^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml)$/): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), out = new Map<string, Uint8Array>();
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a valid .xlsx file');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extra = dv.getUint16(p + 30, true), comment = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extra + comment;
    if (!want.test(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = u8.subarray(start, start + csize);
    if (method === 0) out.set(name, data);
    else if (method === 8) out.set(name, new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
  }
  return out;
}

async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open .xlsx files; save the file as .csv');
  const files = await unzip(buf);
  const xml = (k: string) => { const f = files.get(k); return f ? new DOMParser().parseFromString(new TextDecoder().decode(f), 'application/xml') : null; };
  const shared = [...(xml('xl/sharedStrings.xml')?.getElementsByTagName('si') || [])].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent || '').join(''));
  const sheetName = [...files.keys()].filter((k) => k.startsWith('xl/worksheets/')).sort()[0];
  const sheet = sheetName ? xml(sheetName) : null;
  if (!sheet) throw new Error('No sheet found in the .xlsx file');
  const col = (ref: string) => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  const rows: string[][] = [];
  for (const r of sheet.getElementsByTagName('row')) {
    const row: string[] = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const val = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map((x) => x.textContent).join('') : v;
      row[col(c.getAttribute('r') || 'A1')] = String(val).trim();
    }
    const filled = Array.from(row, (x) => x ?? '');
    if (filled.some((x) => x)) rows.push(filled);
  }
  return rows;
}

/** Find the header row (first row among the top 15 that has the wanted columns) and return a column finder. */
export function findColumns(rows: string[][], norm: (s: string) => string, want: Record<string, string[]>) {
  for (let h = 0; h < Math.min(15, rows.length); h++) {
    const head = rows[h].map((x) => norm(x || ''));
    const idx: Record<string, number> = {};
    for (const [k, keys] of Object.entries(want)) idx[k] = head.findIndex((c) => keys.some((key) => c.includes(norm(key))));
    if (Object.values(idx).filter((i) => i >= 0).length >= 2) return { header: h, idx };
  }
  return null;
}

/** Plain text of a Word .docx (paragraphs and table cells), for the AI to read. */
export async function readDocxText(buf: ArrayBuffer): Promise<string> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open .docx files');
  const f = (await unzip(buf, /^word\/document\.xml$/)).get('word/document.xml');
  if (!f) throw new Error('Not a valid .docx file');
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(f), 'application/xml');
  const out: string[] = [];
  for (const p of doc.getElementsByTagName('w:p')) {
    const t = [...p.getElementsByTagName('w:t')].map((x) => x.textContent).join('');
    const inCell = p.parentElement?.localName === 'tc';
    if (t.trim()) out.push(inCell ? t + ' |' : t);
    if (p.parentElement?.localName === 'tc' && p.parentElement.nextElementSibling === null && p.nextElementSibling === null) out.push('\n');
  }
  return out.join(' ').replace(/\| \n/g, '\n').replace(/[ \t]+/g, ' ');
}

/** Turn Excel serial dates, 05/2027, 2027/05, 31-05-2027 … into YYYY-MM-DD (end of month when no day). */
export function normDate(v: string): string {
  const s = (v || '').trim();
  if (!s) return '';
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 864e5); return d.toISOString().slice(0, 10); }
  const endOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})[-/.](\d{1,2})$/); if (m) return endOfMonth(+m[1], +m[2]);
  m = s.match(/^(\d{1,2})[-/.](\d{2,4})$/); if (m) return endOfMonth(m[2].length === 2 ? 2000 + +m[2] : +m[2], +m[1]);
  return '';
}

export type FileKind = 'table' | 'pdf' | 'image' | 'docx' | 'text';
export function fileKind(f: File): FileKind {
  const n = f.name.toLowerCase();
  if (f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|gif|bmp)$/.test(n)) return 'image';
  if (n.endsWith('.pdf') || f.type === 'application/pdf') return 'pdf';
  if (n.endsWith('.docx')) return 'docx';
  if (/\.(xlsx|csv|tsv)$/.test(n) || f.type.includes('spreadsheet') || f.type === 'text/csv') return 'table';
  return 'text';
}
export const ANY_FILE_ACCEPT = '.xlsx,.csv,.tsv,.txt,.pdf,.docx,image/*,text/*,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
