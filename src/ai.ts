// Provider-agnostic AI client. Calls go straight from the device to the provider (no server of ours).
// Supported: Google Gemini, OpenAI (or any OpenAI-compatible endpoint), Anthropic Claude, Ollama running on a PC in the pharmacy (offline, free).
import { partPrice, plainQty, splits } from './parts';
import type { AppSettings } from './settings';
import { db, stockSplit } from './db';
import { addDays, today, startOfDay, daysUntil } from './util';

export interface AIMsg { role: 'user' | 'assistant'; text: string; image?: string /* data URL */; file?: string /* PDF as data URL */ }

function splitDataURL(d: string) {
  const m = /^data:([^;]+);base64,(.*)$/.exec(d);
  return m ? { mime: m[1], data: m[2] } : { mime: 'image/jpeg', data: d };
}

/** Where Ollama is. When the app itself comes from the pharmacy PC, the AI is on that same PC, whatever its address is today. */
export const ollamaBase = (baseUrl = '') => (location.port === '8090' && (!baseUrl || /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(baseUrl)) ? `http://${location.hostname}:11434` : baseUrl || 'http://localhost:11434').replace(/\/$/, '');

/** Jais (Arabic, runs on the pharmacy PC) is the second choice there: natural Arabic, slower, and it cannot see pictures, so photos go to a second local model. */
export const isJais = (model: string) => /jais/i.test(model);
export const LOCAL_EYES = 'gemma4:e4b';
const plain = (t: string) => t.replace(/<\/?\|?ifm\|[^>]*>/g, ''); // text can never pose as another speaker

/** Jais thinks for minutes before every answer unless its turn starts after the thinking, and Ollama's chat address has no way to say so. */
async function jaisChat(base: string, model: string, system: string, msgs: AIMsg[], opts: { json?: boolean; maxTokens?: number; signal?: AbortSignal }) {
  const turn = (role: string, t: string) => `<|ifm|im_start|>${role}\n${t}<|ifm|im_end|>`, noThink = '<ifm|think_faster>\n</ifm|think_faster>';
  const res = await fetch(`${base}/api/generate`, {
    method: 'POST', signal: opts.signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, raw: true, stream: false, ...(opts.json ? { format: 'json' } : {}),
      options: { temperature: 0.2, top_k: 20, stop: ['<|ifm|im_end|>'], num_predict: opts.maxTokens ?? 2000 },
      prompt: turn('system', plain(system)) + msgs.map((m) => turn(m.role, (m.role === 'assistant' ? noThink : '') + plain(m.text))).join('') + '<|ifm|im_start|>assistant\n' + noThink,
    }),
  });
  const j = await readJSON(res);
  return String(j.response ?? '').trim();
}

export class AIError extends Error {}

export async function aiChat(cfg: AppSettings['ai'], system: string, msgs: AIMsg[], opts: { json?: boolean; maxTokens?: number; signal?: AbortSignal } = {}): Promise<string> {
  const { provider, apiKey, baseUrl } = cfg;
  const jais = provider === 'ollama' && isJais(cfg.model), model = jais && msgs.some((m) => m.image) ? LOCAL_EYES : cfg.model;
  if (provider === 'none') throw new AIError(document.documentElement.lang === 'ar' ? 'الذكاء الاصطناعي مطفي من الإعدادات.' : 'AI is turned off in settings');
  if (provider !== 'ollama' && !apiKey) throw new AIError(document.documentElement.lang === 'ar' ? 'الذكاء الاصطناعي لسا ما تفعّل: بدو مفتاح من الإعدادات.' : 'Missing API key in settings');
  if (provider === 'ollama' && msgs.some((m) => m.file)) throw new AIError('Ollama cannot read PDF files. Use Gemini or Claude for this, or save the price list as CSV.');
  let res: Response;
  try {
    if (provider === 'gemini') {
      const url = `${baseUrl || 'https://generativelanguage.googleapis.com'}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      res = await fetch(url, {
        method: 'POST', signal: opts.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: msgs.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [...[m.file, m.image].filter(Boolean).map((d) => ({ inline_data: { mime_type: splitDataURL(d!).mime, data: splitDataURL(d!).data } })), { text: m.text }],
          })),
          // Gemini 3.x models reject sampling params (temperature/top_p/top_k), so none are sent
          ...(opts.json ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
        }),
      });
      const j = await readJSON(res);
      return j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') ?? '';
    }
    if (provider === 'anthropic') {
      res = await fetch(`${baseUrl || 'https://api.anthropic.com'}/v1/messages`, {
        method: 'POST', signal: opts.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({
          model, max_tokens: 4096, system,
          messages: msgs.map((m) => ({
            role: m.role,
            content: [...(m.file ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: splitDataURL(m.file).data } }] : []), ...(m.image ? [{ type: 'image', source: { type: 'base64', media_type: splitDataURL(m.image).mime, data: splitDataURL(m.image).data } }] : []), { type: 'text', text: m.text }],
          })),
        }),
      });
      const j = await readJSON(res);
      return (j.content || []).map((c: { text?: string }) => c.text || '').join('');
    }
    if (jais && model === cfg.model) return await jaisChat(ollamaBase(baseUrl), model, system, msgs, opts);
    // OpenAI and Ollama share the OpenAI chat-completions format
    const base = provider === 'ollama' ? ollamaBase(baseUrl) : baseUrl || 'https://api.openai.com';
    res = await fetch(`${base.replace(/\/$/, '')}/v1/chat/completions`, {
      method: 'POST', signal: opts.signal,
      headers: { 'Content-Type': 'application/json', ...(apiKey && provider !== 'ollama' ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model, temperature: 0.3, ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
        ...(provider === 'ollama' ? { reasoning_effort: 'none' } : {}), // no long silent thinking: on a PC it takes minutes
        ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: system }, ...msgs.map((m) => ({
          role: m.role,
          content: m.image || m.file ? [...(m.file ? [{ type: 'file', file: { filename: 'document.pdf', file_data: m.file } }] : []), ...(m.image ? [{ type: 'image_url', image_url: { url: m.image } }] : []), { type: 'text', text: m.text }] : m.text,
        }))],
      }),
    });
    const j = await readJSON(res);
    return j.choices?.[0]?.message?.content ?? '';
  } catch (e) {
    if (e instanceof AIError) throw e;
    if ((e as Error).name === 'AbortError') throw e;
    throw new AIError('Could not reach the AI service. Check the internet connection, the key, or (for Ollama) that the PC is on: ' + (e as Error).message);
  }
}

async function readJSON(res: Response) {
  const text = await res.text();
  let j: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { j = JSON.parse(text); } catch { throw new AIError(`AI service error ${res.status}: ${text.slice(0, 200)}`); }
  if (!res.ok) throw new AIError(`AI service error ${res.status}: ${j.error?.message || (typeof j.error === 'string' && j.error) || j.message || text.slice(0, 200)}`);
  return j;
}

export function parseJSON<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch {
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new AIError('The AI answer was not valid JSON');
  }
}

/** A compact snapshot of the pharmacy for the AI: stock, prices, expiries, 30/90-day sales velocity, debts.
 *  Profit, cost and the activity log go in only with `profit` = the person it is for may see them (or nobody's in particular: leave it out). */
export async function pharmacySnapshot(maxItems = 400, profit = false) {
  const [items, sm, batches, sales, customers, suppliers, refs, audits, users] = await Promise.all([
    db.items.toArray(), stockSplit(), db.batches.toArray(), db.sales.where('at').above(startOfDay(addDays(today(), -90))).toArray(),
    db.customers.toArray(), db.suppliers.toArray(), db.drugref.toArray(), db.audit.orderBy('at').reverse().limit(40).toArray(), db.users.toArray(),
  ]);
  const reqs = await db.requests.toArray();
  const day = (t: number) => new Date(t).toLocaleDateString('en-CA');
  const since7 = startOfDay(addDays(today(), -7));
  const uname = new Map(users.map((u) => [u.id, u.name]));
  const since30 = startOfDay(addDays(today(), -30));
  const sold30 = new Map<string, number>(), sold90 = new Map<string, number>();
  let rev30 = 0, profit30 = 0;
  for (const s of sales) {
    if (s.returned) continue;
    for (const l of s.lines) {
      sold90.set(l.itemId, (sold90.get(l.itemId) || 0) + l.qty);
      if (s.at >= since30) { sold30.set(l.itemId, (sold30.get(l.itemId) || 0) + l.qty); }
    }
    if (s.at >= since30) { rev30 += s.total; profit30 += s.total - s.lines.reduce((a, l) => a + l.cost * l.qty, 0); }
  }
  const nearest = new Map<string, string>();
  for (const b of batches) if (b.qty > 0 && daysUntil(b.expiry) >= 0 && (!nearest.has(b.itemId) || b.expiry < nearest.get(b.itemId)!)) nearest.set(b.itemId, b.expiry);
  const rows = items
    .map((i) => ({ name: i.name, generic: i.generic || '', form: [i.form, i.strength].filter(Boolean).join(' '), company: i.company || '', barcode: i.barcode || '', price: i.price, officialPrice: i.officialPrice ?? null, addedOn: day(i.createdAt), stock: plainQty(sm.get(i.id)?.usable || 0), expired: plainQty(sm.get(i.id)?.expired || 0) || undefined, min: i.minStock, sold30: plainQty(sold30.get(i.id) || 0), sold90: plainQty(sold90.get(i.id) || 0), ...(splits(i) ? { stripsPerBox: splits(i), stripPrice: partPrice(i) } : {}), nearestExpiry: nearest.get(i.id) || '', daysToExpiry: nearest.has(i.id) ? daysUntil(nearest.get(i.id)!) : null, rx: i.rx }))
    .sort((a, b) => b.sold90 - a.sold90)
    .slice(0, maxItems);
  return {
    today: today(),
    totals: { items: items.length, revenueLast30Days: rev30, ...(profit ? { grossProfitLast30Days: profit30 } : {}), salesCountLast30Days: sales.filter((s) => s.at >= since30 && !s.returned).length },
    items: rows,
    customersWithDebt: customers.filter((c) => c.balance > 0).map((c) => ({ name: c.name, owes: c.balance, phone: c.phone })),
    suppliersWeOwe: suppliers.filter((s) => s.balance > 0).map((s) => ({ name: s.name, weOwe: s.balance })),
    itemsAddedLast7Days: items.filter((i) => i.createdAt >= since7).sort((a, b) => b.createdAt - a.createdAt).slice(0, 200)
      .map((i) => ({ name: i.name, strength: i.strength || '', barcode: i.barcode || 'NONE', price: i.price, addedOn: day(i.createdAt), stock: plainQty(sm.get(i.id)?.usable || 0) })),
    drugReference: {
      note: 'Price lists uploaded by the pharmacy (not necessarily in stock).',
      total: refs.length,
      bySource: Object.entries(refs.reduce((m, r) => { const k = r.source + ' (' + r.updatedOn + ')'; m[k] = (m[k] || 0) + 1; return m; }, {} as Record<string, number>)).map(([source, count]) => ({ source, count })),
      latest: refs.sort((a, b) => (b.updatedOn > a.updatedOn ? 1 : -1)).slice(0, 150).map((r) => ({ name: [r.name, r.strength].filter(Boolean).join(' '), barcode: r.barcode || 'NONE', price: r.price, ...(profit ? { pharmacistPrice: r.pharmacistPrice ?? null } : {}), source: r.source, on: r.updatedOn })),
    },
    shortagesAndOrders: reqs.filter((r) => r.status !== 'done').sort((a, b) => b.at - a.at).slice(0, 100).map((r) => ({ name: r.name, qty: r.qty || 1, status: r.status, customer: r.customerName || '', added: day(r.at) })),
    ...(profit ? { recentActivity: audits.map((a) => ({ at: new Date(a.at).toLocaleString('en-GB'), user: uname.get(a.userId || '') || '', action: a.action, detail: a.detail })) } : {}),
  };
}

export const SAFETY_NOTE_AR = 'هذه معلومات مساعدة للصيدلي وليست بديلاً عن حكمه المهني أو عن النشرة الرسمية للدواء.';
