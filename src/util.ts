export const today = () => localDate(new Date());
export const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return localDate(d); };
export const daysUntil = (iso: string) => Math.round((new Date(iso + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 864e5);
export const startOfDay = (iso: string) => new Date(iso + 'T00:00:00').getTime();
export const fmtDate = (ms: number) => localDate(new Date(ms));
export const fmtTime = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function downloadText(name: string, text: string, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function toCSV(rows: (string | number)[][]) {
  const esc = (v: string | number) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\n');
}

/** Read an image file and shrink it (keeps prescriptions small in the local database and cheap to send to the AI). */
export function imageToDataURL(file: File, max = 1400, quality = 0.82): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // transparent PNGs (QR codes, logos) stay readable as JPEG
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

/** Name with its pack/strength. Use it wherever a person has to know which box is meant. */
export const fullName = (i: { name: string; strength?: string }) => (i.strength && !i.name.includes(i.strength) ? `${i.name} ${i.strength}` : i.name);
export const norm = (s: string) => (s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
export const matches = (q: string, ...fields: (string | undefined)[]) => { const n = norm(q); return !n || fields.some((f) => norm(f || '').includes(n)); };

/** Touch screen (phone/tablet): don't auto-focus inputs there, it pops the keyboard up over the page. */
export const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
