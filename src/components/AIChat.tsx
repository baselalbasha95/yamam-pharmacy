import { zoom } from '../zoom';
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { db, uid, addShortage, recordPayment, deviceId, getCurrentUser, usableMap, type ChatAction, type ChatMsg, type Customer, type DoAction, type Role, type Feedback } from '../db';
import { actsRule, answerTo, decide, isAct, named, oneItem, prepare, soon } from '../aiActions';
import { MAX_ROUNDS, runTool, splitTools, toolsRule } from '../aiTools';
import { sendNote } from '../feedbackRemote';
import { queueCart, type CartAdd } from '../cartQueue';
import { partPrice, splits } from '../parts';
import { useNav } from '../App';
import { fullName, today } from '../util';
import { matchMedicine } from '../match';
import { useSettings, type AppSettings as Settings } from '../settings';
import { Icon, Money, useOnce } from './ui';
import { aiChat, pharmacySnapshot, SAFETY_NOTE_AR, type AIMsg } from '../ai';
import { imageToDataURL } from '../util';
import { useAuth, MATRIX, type Perm } from '../auth';
import { MicButton } from './Voice';
import { RichText } from './RichText';
import { listen, speak, voiceSupported, canSpeak, hasVoiceFor, type Listening } from '../voice';

export type Mode = 'data' | 'clinical';
type LFn = (ar: string, en: string) => string;

type Who = { name: string; role: Role; perms: Perm[]; gender?: 'f' | 'm' };
const ROLE_AR: Record<Role, string> = { owner: 'المالك/ة (صاحب/ة الصيدلية)', admin: 'أدمن (مدير النظام، بيشوف كل شي)', pharmacist: 'صيدلي/ة', cashier: 'كاشير' };

/** One assistant for everything: the pharmacy's own data (if this user may see it) and drug questions, addressed to the person logged in. */
function systemFor(s: Settings, who: Who | null) {
  const ar = s.lang === 'ar';
  const withData = !!who && who.perms.includes('ai.data');
  const user = who ? `The person talking to you is "${who.name}", role: ${who.role} (${ROLE_AR[who.role]}). Their permissions: ${who.perms.join(', ') || 'selling, customers, prescriptions only'}. Address them by their first name now and then (naturally, not in every sentence), and fit your answer to their role: a cashier gets short practical answers and is told to ask the pharmacist for anything clinical that needs a decision; the owner can get business advice.${who.gender ? ` In Arabic always address them in the ${who.gender === 'm' ? 'masculine (اكتب، شوف، بدك)' : 'feminine (اكتبي، شوفي، فيكي)'}, whatever form other texts use.` : ''}` : '';
  return `You are the AI assistant built into the management app of the pharmacy "${s.pharmacyName}" in Syria. Answer in ${ar ? 'Arabic (Syrian-friendly, clear)' : 'the language with code ' + s.lang}. Currency: ${s.currency.code} (${s.currency.symbol}).
${user}
You handle both kinds of questions and decide from the question which one it is (some mix both, e.g. "what can I give instead that we have in stock?"):
1) THE PHARMACY'S OWN DATA (sales, stock, debts, expiry, suppliers, orders): ${s.ai.provider === 'ollama' ? 'look it up with the TOOLS below, never from memory; do the arithmetic carefully, and say so when it is not there.' : withData ? 'you receive a JSON snapshot of live data with each question; answer ONLY from it, do the arithmetic carefully, and say so when the data does not contain the answer. The snapshot includes items (with barcode and addedOn), itemsAddedLast7Days (barcode "NONE" = no barcode), drugReference (uploaded price lists: a reference, not stock) and shortagesAndOrders' + (who!.perms.includes('profit') ? ', and recentActivity (audit log).' : '. This user may not see profit, margins, costs or the activity log: they are not in the data. If asked, say kindly that the owner can see that; do not estimate them.') : 'this user\'s role does not include the business data (profits, debts, reports). You only get the item list (names, prices, in stock). If they ask for business figures, tell them kindly that the owner or the pharmacist can see that.'}
2) CLINICAL DRUG QUESTIONS (the asker works in the pharmacy and asks about a customer, not about themselves; say clearly when something is contraindicated and why): interactions, doses by age/weight per the label, contraindications, pregnancy/breastfeeding, alternatives by active ingredient (prefer ones in stock), counselling points. Use international non-proprietary names next to trade names. When unsure, say so; point out when a case needs a doctor. End clinical answers with: "${SAFETY_NOTE_AR}"
Keep answers short; use bullet lists for lists.`;
}
/** The part that is the same for every question of this person (a local model keeps it in its memory, so the later answers are quick). */
const instructions = (s: Settings, who: Who | null) => systemFor(s, who) + toolsRule(who?.perms || []) + actsRule(who?.perms || []);
let warmed = 0;
/** The model on the pharmacy PC reads the instructions while the question is still being typed: on a PC without a strong graphics card that is a minute or more. */
export async function warmAI(s: Settings) {
  if (s.ai.provider !== 'ollama' || Date.now() - warmed < 600_000) return; warmed = Date.now();
  try { await aiChat({ ...s.ai }, instructions(s, await whoIsTalking()), [{ role: 'user', text: '.' }], { maxTokens: 1 }); } catch { warmed = 0; }
}


/** These three have their own cards (OldCard): the shortages list, the open invoice, a note to the developer. The model asks for them like any other tool. */
const OWN_CARD = ['add_shortage', 'add_to_cart', 'send_feedback'];
async function ownCard(name: string, args: Record<string, unknown>) {
  if (name !== 'add_to_cart') return 'READY (not saved yet): the card is under your message.';
  try { const it = await oneItem(args.name); args.name = fullName(it); return `DONE: ${args.name} is on the open invoice.`; } // a ref becomes the name on the card
  catch (e) { return `PROBLEM: ${(e as Error).message.split(':')[0]}. If several fit they are shown as buttons under your message: ask the user to tap the right one.`; }
}

/** Pull the <<ACTIONS [...]>> line out of a reply. */
export function splitActions(text: string): { text: string; actions?: ChatAction[] } {
  const m = text.match(/<<\s*ACTIONS\s*(\[[\s\S]*?\])\s*>>/);
  if (!m) return { text };
  try {
    const raw = JSON.parse(m[1]) as Partial<ChatAction>[];
    const T = ['add_shortage', 'add_to_cart', 'record_payment', 'send_feedback'];
    const M = ['cash', 'shamcash', 'syriatel', 'mtn', 'card'];
    const actions: ChatAction[] = raw.filter((a) => a && T.includes(a.type || '') && (a.name || a.text) && (a.type !== 'record_payment' || Number(a.amount) >= 0.005)).map((a) => ({
      type: a.type!, name: String(a.name || '').slice(0, 120), qty: Math.max(1, Number(a.qty) || 1), customerName: a.customerName, phone: a.phone, status: 'pending' as const, ...(a.type === 'add_to_cart' && a.unit === 'strip' ? { unit: 'strip' as const } : {}),
      ...(a.type === 'record_payment' ? { amount: Math.round(Number(a.amount) * 100) / 100, method: (M.includes(String(a.method)) ? a.method : 'cash') as ChatAction['method'] } : {}),
      ...(a.type === 'send_feedback' ? { text: String(a.text || a.name).slice(0, 4000) } : {}),
    }));
    return { text: text.replace(m[0], '').trim(), actions: actions.length ? actions : undefined };
  } catch { return { text: text.replace(m[0], '').trim() }; }
}

/** Run (or cancel) the actions attached to one assistant message. A payment is recorded only for the customer shown on the card (`payer`). */
export async function resolveActions(msg: ChatMsg, ok: boolean, payer: Record<number, Customer | undefined> = {}) {
  // taken in one step, from the saved message: a second tap, or the same card open in two places, finds nothing left to do
  const mine = await db.transaction('rw', db.chats, async () => {
    const list = (await db.chats.get(msg.id))?.actions || [];
    const take = list.map((_, i) => i).filter((i) => list[i].status === 'pending' && (!ok || list[i].type !== 'record_payment' || payer[i]));
    const next = list.map((a, i) => (take.includes(i) ? { ...a, status: ok ? ('done' as const) : ('cancelled' as const), ...(ok && payer[i] ? { customerId: payer[i]!.id, name: payer[i]!.name } : {}) } : a));
    if (take.length) await db.chats.update(msg.id, { actions: next });
    return take.map((i) => ({ i, a: next[i] }));
  });
  if (ok) for (const { i, a } of mine) try {
    if (a.type === 'record_payment') await recordPayment({ customerId: a.customerId, amount: a.amount || 0, method: a.method || 'cash', note: 'AI' });
    else if (a.type === 'send_feedback') {
      const f: Feedback = { id: uid(), at: Date.now(), userId: getCurrentUser(), device: deviceId(), route: 'assistant', kind: 'note', text: (a.name ? a.name + '\n' : '') + (a.text || ''), status: 'new' };
      await db.feedback.add(f);
      const u = await db.users.get(f.userId || ''); void sendNote(f, { name: u?.name, role: u?.role });
    } else await addShortage(a);
  } catch (e) { // not saved: it can be confirmed again
    await db.chats.where('id').equals(msg.id).modify((m) => { m.actions![i].status = 'pending'; }); throw e;
  }
}

/** What the assistant got ready: the details, and one tap to do it (or not). */
function DoCards({ msg }: { msg: ChatMsg }) {
  const { L, dir } = useSettings(); const { go } = useNav(); const { user } = useAuth();
  const now = (v: string) => (v.includes('←') ? <bdi className="do-v" dir={dir}>{dir === 'ltr' ? v.replace('←', '→') : v}</bdi> : <bdi className="do-v">{v}</bdi>); // old ← new, in reading order
  const [busy, once] = useOnce(); const [err, setErr] = useState(''), dos = msg.dos || [], waiting = dos.map((_, i) => i).filter((i) => dos[i].status === 'pending');
  const run = (is: number[], ok: boolean) => once(async () => { setErr(''); try { for (const i of is) { const d = await decide(msg.id, i, ok, MATRIX[user.role] || []); if (d?.link) window.open(d.link, '_blank', 'noopener'); if (ok && !d) break; } } catch (e) { setErr((e as Error).message); } });
  return <>
    {dos.map((d, i) => (
      <div key={i} className={'card col action-card do-card ' + d.status} data-act={d.act}>
        <div className="spread"><b>{d.title}</b><span className={'pill ' + (d.status === 'done' ? 'g' : d.status === 'pending' ? 'a' : '')}>{d.status === 'done' ? L('خلص ✓', 'Done ✓') : d.status === 'cancelled' ? L('انلغى', 'Cancelled') : d.status === 'running' ? L('عم ينحفظ…', 'Saving…') : L('بدو تأكيد', 'Needs confirming')}</span></div>
        {d.rows.map((r, k) => <div key={k} className="spread do-row"><bdi>{r[0]}</bdi>{r[1] && now(r[1])}</div>)}
        {d.status !== 'cancelled' && d.warn?.map((w, k) => <div key={k} className="alert r small"><bdi>{w}</bdi></div>)}
        {d.note && <span className="small muted">{d.note}</span>}
        {d.status === 'running' && Date.now() - d.at > 60_000 && <span className="small muted">{L('انقطع بالنص: تأكدي من الصفحة إذا انحفظ قبل ما تعيدي.', 'It was interrupted: check on its page whether it was saved before asking again.')}</span>}
        {d.status === 'pending' && <div className="row" style={{ gap: 6 }}><button className="btn sm pri" data-tour="ai-confirm" disabled={busy} onClick={() => run([i], true)}>{L('تأكيد', 'Confirm')}</button><button className="btn sm ghost" disabled={busy} onClick={() => run([i], false)}>{L('إلغاء', 'Cancel')}</button></div>}
        {d.status === 'done' && (d.link || d.go) && <div className="row">{d.link ? <a className="btn sm" target="_blank" rel="noreferrer" href={d.link}>{L('افتحي واتساب', 'Open WhatsApp')}</a> : <button className="btn sm ghost" onClick={() => go(d.go![0] as Parameters<typeof go>[0], d.go![1])}>{L('شوفيها', 'Show it')}</button>}</div>}
      </div>))}
    {waiting.length > 1 && <button className="btn sm pri" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(waiting, true)}>{L('أكدي الكل', 'Confirm all')} (<span className="num">{waiting.length}</span>)</button>}
    {err && <div className="alert r small">{err}</div>}
  </>;
}

/** The cards under an assistant message. */
export function ActionCard(p: { msg: ChatMsg; onOpen?: () => void }) { return <>{!!p.msg.dos?.length && <DoCards msg={p.msg} />}<OldCard {...p} /></>; }

/** Shortages, invoice lines, notes to the developer (and payments of older conversations). */
function OldCard({ msg, onOpen }: { msg: ChatMsg; onOpen?: () => void }) {
  const { L } = useSettings();
  const { go } = useNav();
  const [busy, once] = useOnce(); const [picked, setPicked] = useState<Record<number, string>>({}); const [err, setErr] = useState('');
  const isPay = !!msg.actions?.some((a) => a.type === 'record_payment' && a.status === 'pending'), noItem = !!msg.actions?.some((a) => a.type === 'add_to_cart' && a.status === 'notfound');
  const cs = useLiveQuery(async () => (isPay ? db.customers.toArray() : undefined), [isPay]);
  const items = useLiveQuery(async () => (noItem ? db.items.toArray() : undefined), [noItem]) || [];
  if (!msg.actions?.length) return null;
  const cartLines = msg.actions.filter((a) => a.type === 'add_to_cart');
  if (cartLines.length) return (
    <div className="card col action-card" style={{ alignSelf: 'flex-start', maxWidth: '94%', gap: 6, padding: 10 }}>
      <b className="small">{L('الفاتورة', 'Invoice')}</b>
      {msg.actions.map((a, i) => { if (a.type !== 'add_to_cart') return null; const opts = a.status === 'notfound' ? matchMedicine(items, a.name).options : [];
        return <div key={i} className="col small" style={{ gap: 4 }}><div className="spread"><span>{a.name}</span><span>× <span className="num">{a.qty}</span> {a.unit === 'strip' && L('ظرف', 'strip')} {a.status === 'done' ? '✓' : opts.length ? L('أي واحد منهن؟', 'Which one?') : a.noStrip ? L('مش معرّف إنو بينباع بالظرف', 'not set up to be sold by the strip') : L('مش موجود بالأصناف', 'not in your items')}</span></div>
          {opts.length > 0 && <div className="chips" data-tour="ai-pick-item">{opts.map((o) => <button key={o.id} className="chip" disabled={busy} onClick={() => once(async () => { await db.chats.update(msg.id, { actions: msg.actions!.map((x, j) => (j === i ? { ...x, status: 'done' as const, itemId: o.id, name: fullName(o) } : x)) }); queueCart([{ itemId: o.id, qty: a.qty || 1, strip: a.unit === 'strip' }]); go('pos'); })}>{fullName(o)}</button>)}</div>}</div>; })}
      {cartLines.some((a) => a.status === 'done') && <button className="btn sm pri" onClick={() => go('pos')}>{L('روح عالفاتورة', 'Go to the invoice')}</button>}
    </div>
  );
  const choices = msg.actions.map((a) => (a.type === 'record_payment' && a.status === 'pending' ? named(cs || [], a.name) : []));
  const payer = Object.fromEntries(choices.map((c, i) => [i, c.length === 1 ? c[0] : c.find((x) => x.id === picked[i])]));
  const unclear = msg.actions.some((a, i) => a.type === 'record_payment' && a.status === 'pending' && !payer[i]);
  const run = (ok: boolean) => once(async () => { setErr(''); try { await resolveActions(msg, ok, payer); } catch (e) { setErr((e as Error).message); } });
  const pending = msg.actions.some((a) => a.status === 'pending');
  const kind = msg.actions[0].type;
  const title = kind === 'record_payment' ? L('بدو تأكيد: تسجيل دفعة', 'Needs confirmation: record a payment') : kind === 'send_feedback' ? L('بدو تأكيد: إرسال ملاحظة للمطوّر', 'Needs confirmation: send a note to the developer') : L('بدو تأكيد: إضافة لدفتر النواقص', 'Needs confirmation: add to the shortages list');
  const mark = (a: ChatAction) => a.status === 'done' ? '✓' : a.status === 'cancelled' ? '✗' : a.status === 'notfound' ? L('ما لقيت هالزبون', 'customer not found') : '';
  const doneMsg = kind === 'record_payment' ? L('انسجّلت الدفعة ونقص الدين.', 'Payment recorded, debt reduced.') : kind === 'send_feedback' ? L('انبعتت الملاحظة. بتلاقيها بصفحة الملاحظات مع حالتها.', 'Note sent. Its state is on the Notes page.') : L('انضاف لدفتر النواقص (الزبائن › النواقص).', 'Added to the shortages list (Customers › Shortages).');
  return (
    <div className="card col action-card" style={{ alignSelf: 'flex-start', maxWidth: '94%', gap: 6, padding: 10 }}>
      <b className="small">{title}</b>
      {msg.actions.map((a, i) => a.type === 'send_feedback'
        ? <div key={i} className="col small" style={{ gap: 2 }}><b>{a.name}</b><span style={{ whiteSpace: 'pre-wrap' }}>{a.text}</span><span>{mark(a)}</span></div>
        : a.type === 'record_payment'
          ? <div key={i} className="col small" style={{ gap: 4 }}>
            <div className="spread"><b>{payer[i]?.name || a.name}</b><span><Money v={a.amount || 0} /> {mark(a)}</span></div>
            {payer[i] && choices[i].length === 1 && <CustomerLine c={payer[i]!} />}
            {choices[i].length > 1 && <div className="col" style={{ gap: 4, maxHeight: 260, overflowY: 'auto' }} data-tour="ai-pick-customer"><span className="muted">{L('في أكتر من زبون بهالاسم. مين اللي دفع؟', 'Several customers have this name. Who paid?')}</span>
              {choices[i].map((c) => <label key={c.id} className="check"><input type="radio" name={msg.id + i} checked={picked[i] === c.id} onChange={() => setPicked({ ...picked, [i]: c.id })} /><span><b>{c.name}</b> <CustomerLine c={c} /></span></label>)}</div>}
            {cs && a.status === 'pending' && !choices[i].length && <span style={{ color: 'var(--red)' }}>{L('ما لقيت زبون بهالاسم. سجّلي الدفعة من صفحة الزبائن.', 'No customer with this name. Record the payment on the Customers page.')}</span>}
          </div>
          : <div key={i} className="spread small"><span>{a.name}{a.customerName ? ` · ${a.customerName}` : ''}</span><span>× <span className="num">{a.qty}</span> {mark(a)}</span></div>)}
      {pending ? <div className="row" style={{ gap: 6 }}><button className="btn sm pri" disabled={busy || unclear} onClick={() => run(true)}>{kind === 'send_feedback' ? L('ابعتها', 'Send it') : L('تأكيد', 'Confirm')}</button><button className="btn sm ghost" disabled={busy} onClick={() => run(false)}>{L('إلغاء', 'Cancel')}</button></div>
        : msg.actions.some((a) => a.status === 'done') ? <div className="row small" style={{ gap: 6 }}><span>{doneMsg}</span>{onOpen && kind === 'add_shortage' && <button className="btn sm ghost" onClick={onOpen}>{L('افتحو', 'Open')}</button>}</div>
        : <span className="small muted">{msg.actions.some((a) => a.status === 'notfound') ? L('ما انعمل شي', 'Nothing done') : L('انلغى', 'Cancelled')}</span>}
      {err && <div className="alert r small">{err}</div>}
    </div>
  );
}

const CustomerLine = ({ c }: { c: Customer }) => { const { L } = useSettings(); return <span className="muted">{c.phone && <><span className="num">{c.phone}</span> · </>}{c.balance < 0 ? L('إلو عنا', 'We owe') : L('عليه', 'Owes')} <Money v={Math.abs(c.balance)} /></span>; };

/** Save the question, ask the AI with recent history (plus live data in data mode), save and return the answer. Shared by the page, the floating chat and the call. */
export const THREAD = 'main'; // up to v0.37.1 everybody wrote in this one
/** One conversation per person: what the owner asked is not for whoever logs in next. The old shared one stays with the owner / admin. */
const threadOf = (id?: string) => `${THREAD}:${id || ''}`;
const threadsFor = (id?: string, role?: Role) => (role === 'owner' || role === 'admin' ? [threadOf(id), THREAD] : [threadOf(id)]);
async function whoIsTalking(): Promise<Who | null> {
  const u = await db.users.get(getCurrentUser() || '');
  return u ? { name: u.name, role: u.role, perms: MATRIX[u.role] || [], gender: u.gender } : null;
}
export async function askAI(_mode: Mode, q: string, s: Settings, L: LFn, opts: { image?: string; voice?: boolean } = {}) {
  const who = await whoIsTalking(), mode = threadOf(getCurrentUser());
  const before = (await db.chats.where('thread').equals(mode).sortBy('at')).pop(), said = opts.image ? null : answerTo(q);
  await db.chats.add({ id: uid(), at: Date.now(), thread: mode, role: 'user', text: q || L('(صورة)', '(image)') });
  if (said !== null && before?.dos?.some((d) => d.status === 'pending' && soon(d.at))) { // "أكد" / "لا" after a card: decided here, the model is not asked
    const out: string[] = [];
    for (let i = 0; i < before.dos.length; i++) if (before.dos[i].status === 'pending') {
      try { const d = await decide(before.id, i, said, who?.perms || []); if (!said) out.push(L('انلغى.', 'Cancelled.')); else if (d) out.push(d.text + (d.link ? '\n' + d.link : '')); else { out.push(L('تغيّر شي من وقتها. راجعي البطاقة وأكدي مرة تانية.', 'Something changed meanwhile. Check the card and confirm again.')); break; } } catch (e) { out.push(L('ما انعمل: ', 'Not done: ') + (e as Error).message); break; }
    }
    const m: ChatMsg = { id: uid(), at: Date.now(), thread: mode, role: 'assistant', text: [...new Set(out)].join('\n') };
    await db.chats.add(m); return m;
  }
  const prev = await db.chats.where('thread').anyOf(threadsFor(getCurrentUser(), who?.role)).sortBy('at');
  // What was asked of the app earlier is shown as it was asked: with only its own sentences to go by, a model learns to say "ready" without asking for anything.
  const history: AIMsg[] = prev.slice(-12).flatMap((m): AIMsg[] => [...(m.dos?.length ? [
    { role: 'assistant', text: m.dos.map((d) => `<<TOOL ${JSON.stringify({ name: d.act, args: d.args })}>>`).join('\n') },
    { role: 'user', text: m.dos.map((d) => `[TOOL RESULT ${d.act}]\n${d.status === 'done' ? 'READY, then confirmed by the user' : d.status === 'cancelled' ? 'READY, then cancelled by the user' : 'READY (not saved yet)'}`).join('\n\n') }] as AIMsg[] : []), { role: m.role, text: m.text }]);
  const last = history[history.length - 1];
  // A model on the pharmacy PC reads slowly: it gets no big summary, it looks things up with the tools. What it read stays in its memory between
  // questions as long as the beginning does not change, so nothing that changes goes in the instructions.
  if (s.ai.provider === 'ollama') last.text += `\n\n[NOW ${today()} ${new Date().toTimeString().slice(0, 5)}. No summary is attached: use the TOOLS for anything about the pharmacy's own data, never guess it.]`;
  else if (who?.perms.includes('ai.data')) last.text = `${last.text}\n\n[PHARMACY DATA ${new Date().toISOString()}] (a summary: top items only; use TOOLS for anything not in it)\n${JSON.stringify(await pharmacySnapshot(120, who.perms.includes('profit')))}`;
  else { const [items, sm] = await Promise.all([db.items.toArray(), usableMap()]); last.text = `${last.text}\n\n[ITEMS]\n${JSON.stringify(items.map((i) => ({ name: i.name, strength: i.strength, generic: i.generic, price: i.price, ...(splits(i) ? { stripsPerBox: splits(i), stripPrice: partPrice(i) } : {}), inStock: (sm.get(i.id) || 0) > 0 })))}`; }
  if (opts.image) last.image = opts.image;
  const perms = who?.perms || [];
  const sys = instructions(s, who) + (opts.voice ? `\nThis is a live VOICE CALL: reply in 1 to 3 short spoken sentences, like a colleague talking, ${s.lang === 'ar' ? 'in Syrian Arabic dialect' : ''}. No lists, no markdown, no symbols. Say numbers plainly. Ask a short question if you need more details.` : `\nFORMAT (written chat on a phone screen): be short and tidy. When you list several items that each have details (expiry, stock, price, quantity…), use a markdown table with a header row and short columns (| الدوا | ينتهي | المخزون |) instead of long bullet lines. Use **bold** sparingly and short bullets for simple lists. No long introductions.`);
  const dos: DoAction[] = [], from: number[] = [], own: Record<string, unknown>[] = [], known = (n: string) => isAct(n), local = s.ai.provider === 'ollama'; let nudged = false, quick = '';
  const chat = async () => (await aiChat(s.ai, sys, history)).split('[TOOL RESULT')[0]; // only the app writes results: one the model made up is dropped
  let raw = await chat();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const calls = splitTools(raw, known);
    if (!calls.length) {
      if (nudged || dos.length || own.length || !CLAIMS.test(raw) || /<<\s*ACTIONS/.test(raw)) break; // it says "ready" or "done", but asked the app for nothing
      nudged = true; history.push({ role: 'assistant', text: raw }, { role: 'user', text: '[APP: nothing was done or prepared. If the user asked for something to be done, write its TOOL line now, or ask for what is missing. If not, write your answer again.]' }); raw = await chat(); continue;
    }
    const results: string[] = [];
    for (const c of calls.slice(0, 8)) {
      let r: string;
      if (OWN_CARD.includes(c.name)) { r = await ownCard(c.name, c.args); const o = { ...c.args, type: c.name }; if (!own.some((x) => JSON.stringify(x) === JSON.stringify(o))) own.push(o); }
      else if (isAct(c.name)) { // one after the other; a card corrected in a later round replaces the first one
        const p = await prepare(c.name, c.args, perms); r = p.reply;
        if (p.done) quick = L('تمام ✓', 'Done ✓'); if (p.card) { const n = p.card, same = dos.findIndex((d, i) => d.act === n.act && (from[i] < round ? d.rows[0]?.[0] === n.rows[0]?.[0] : JSON.stringify(d.args) === JSON.stringify(n.args))), at = same >= 0 ? same : dos.length; dos[at] = n; from[at] = round; }
      } else r = await runTool(c.name, c.args, perms);
      if (s.ai.provider === 'ollama' && r.length > 8000) r = r.slice(0, 8000) + '…(cut: ask for less)'; // a local model has a short memory
      results.push(`[TOOL RESULT ${c.name} ${JSON.stringify(c.args)}]\n${r}`);
    }
    history.push({ role: 'assistant', text: raw }, { role: 'user', text: results.join('\n\n') + (round === MAX_ROUNDS - 1 ? '\n\nNow answer the user (no more tools).' : '') });
    if (local && results.every((r) => /^\[TOOL RESULT .*\]\n(READY|DONE)/.test(r))) { raw = ''; break; } // the card says it all: no second wait for the PC
    raw = await chat();
  }
  raw = raw.replace(/<<\s*TOOL[\s\S]*?(>>|$)/g, '').trim();
  if (own.length && !/<<\s*ACTIONS/.test(raw)) raw += `\n<<ACTIONS ${JSON.stringify(own)}>>`;
  const { text: said1, actions } = splitActions(raw), out = said1.replace(/(?:[^\s(:]+:\s*)?#[0-9a-f]{8}-[0-9a-f-]{27}/gi, '').replace(/\(\s*[,،]?\s*\)/g, '').trim(); // the app's inner numbers are not for people
  if (actions?.some((a) => a.type === 'add_to_cart')) {
    const items = await db.items.toArray();
    const add: CartAdd[] = [];
    for (const a of actions) if (a.type === 'add_to_cart') { const it = matchMedicine(items, a.name, { barcode: a.name }).item; if (it && a.unit === 'strip' && !splits(it)) { a.name = fullName(it); a.status = 'notfound'; a.noStrip = true; } else if (it) { a.itemId = it.id; a.name = fullName(it); a.status = 'done'; add.push({ itemId: it.id, qty: a.qty || 1, strip: a.unit === 'strip' }); } else a.status = 'notfound'; }
    if (add.length) queueCart(add);
  }
  const ready = dos.length ? L('جاهز، راجعي البطاقة وأكدي.', 'Ready: check the card and confirm.') : '', warns = opts.voice ? dos.flatMap((d) => d.warn || []) : [];
  const msg: ChatMsg = { id: uid(), at: Date.now(), thread: mode, role: 'assistant', text: [out || ready || quick || (own.length ? L('تمام، شوفي البطاقة.', 'Here it is, see the card.') : ''), ...warns].filter(Boolean).join('\n'), actions, ...(dos.length ? { dos } : {}) };
  await db.chats.add(msg);
  return msg;
}

/** An answer that sounds as if something was prepared or done. */
const CLAIMS = /تأكيد|تأكدي|أكّ?دي? |confirm|^\W*(تم |تمّ|انفتح|انضاف|سجّ?لت|ضفت|حطيت|غيّ?رت|جهّ?زت|done\b|ready\b)/i;

export const noAIKey = (s: Settings) => s.ai.provider === 'none' || (s.ai.provider !== 'ollama' && !s.ai.apiKey);

const PhoneIcon = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>;

/** The chat itself: mode tabs, messages, input. Used full size on the AI page and compact in the floating panel. */
export function ChatPanel({ compact, onSettings, onShortages, onSell, onCallStart, initialMode }: { compact?: boolean; onSettings: () => void; onShortages?: () => void; onSell?: () => void; onCallStart?: () => void; initialMode?: Mode }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const { can, user } = useAuth();
  const call = useCall(); const threads = threadsFor(user.id, user.role);
  const mode: Mode = can('ai.data') ? 'data' : 'clinical'; void initialMode; // one assistant; what it may see depends on the user's role
  const [text, setText] = useState(''); const [img, setImg] = useState<string>(); const [micReset, setMicReset] = useState(0);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null);
  /** Scroll only the messages box (scrollIntoView also scrolled the page, so the title and the top went out of sight). */
  const toEnd = (smooth?: boolean) => setTimeout(() => { const b = box.current; if (b) b.scrollTo({ top: b.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); }, 50);
  const msgs = useLiveQuery(() => db.chats.where('thread').anyOf(threads).sortBy('at'), [threads.join()]) || [];
  useEffect(() => { toEnd(); }, [msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const starters = [
    ...(can('ai.data') ? [can('profit') ? L('شو أكتر 5 أصناف ربحاً هالشهر؟', 'Top 5 most profitable items this month?') : L('شو أكتر 5 أصناف مبيعاً هالشهر؟', 'Top 5 best sellers this month?'), L('شو الأدوية اللي لازم بيعها قبل ما تنتهي؟', 'What should I sell before it expires?')] : [L('شو عنا متوفر للسعال؟', 'What do we have in stock for a cough?')]),
    L('هل في تداخل بين الوارفارين والأسبرين؟', 'Is there an interaction between warfarin and aspirin?'),
    L('جرعة الباراسيتامول لطفل وزنه 15 كغ', 'Paracetamol dose for a 15 kg child'),
  ];

  async function send(q = text) {
    if (!q.trim() && !img) return;
    setErr(''); setText(''); setMicReset((n) => n + 1); setBusy(true); toEnd(true);
    try { const m = await askAI(mode, q, s, L, { image: img }); setImg(undefined); if (m.actions?.some((a) => a.type === 'add_to_cart' && a.status === 'done')) { onSell?.(); if (location.hash !== '#pos') go('pos'); } } catch (e) { setErr((e as Error).message); }
    setBusy(false); toEnd(true);
  }
  const noKey = noAIKey(s);
  useEffect(() => { void warmAI(s); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const title = L('المساعد الذكي', 'AI assistant');

  return (
    <div className={'col' + (compact ? ' aipanel-body' : ' chat-page')} style={{ gap: 10 }}>
      <div className="row" style={{ gap: 6 }}>
        {msgs.length > 0 && <button className="btn sm ghost" onClick={() => db.chats.where('thread').anyOf(threads).delete()}>{L('محادثة جديدة', 'New chat')}</button>}
        {voiceSupported(s.ai) && !noKey && <button className={'btn pri' + (compact ? ' sm' : '')} data-tour={compact ? undefined : 'ai-call'} disabled={!!call.active} onClick={() => { call.start(mode, title); onCallStart?.(); }}><PhoneIcon />{L('مكالمة صوتية', 'Voice call')}</button>}
      </div>
      {noKey && <div className="alert">{L('لازم تحط مفتاح الذكاء الاصطناعي بالإعدادات أول مرة.', 'Add your AI key in Settings first.')} <button className="btn sm" onClick={onSettings}>{L('الإعدادات', 'Settings')}</button></div>}
      <div ref={box} className={'chat' + (compact ? ' aipanel-msgs' : '')}>
        {!msgs.length && <div className="card col"><b>{L('اسألني عن الصيدلية (مبيعات، مخزون، ديون) أو عن الأدوية (تداخلات، جرعات، بدائل)، أو قلّي "بيع…"، "افتحي الصندوق"، "غيّري سعر…"، وأي شي بتعمليه بالكبسة', 'Ask about the pharmacy (sales, stock, debts) or about medicines (interactions, doses, alternatives), or say "sell…", "open the drawer", "change the price of…": anything you can do with a tap')}</b><div className="chips">{starters.map((q) => <button key={q} className="chip" onClick={() => send(q)}>{q}</button>)}</div></div>}
        {msgs.map((m) => <Fragment key={m.id}>{m.role === 'user' ? <div className="bubble u">{m.text}</div> : <div className="bubble a rich-b"><RichText text={m.text} /></div>}<ActionCard msg={m} onOpen={onShortages} /></Fragment>)}
        {busy && <div className="bubble a"><span className="spin" /></div>}
        {err && <div className="alert r">{err}</div>}
      </div>
      <div className={compact ? 'col' : 'card col chat-input'} style={compact ? { gap: 6 } : undefined}>
        {img && <div className="row"><img src={img} alt="" style={{ height: 60, borderRadius: 8 }} /><button className="btn sm ghost" onClick={() => setImg(undefined)}>{L('شيل الصورة', 'Remove image')}</button></div>}
        <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
          <label className="btn" aria-label={L('أرفق صورة', 'Attach image')}><Icon n="camera" /><input type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && setImg(await imageToDataURL(e.target.files[0]))} /></label>
          <MicButton current={text} reset={micReset} onText={setText} />
          <textarea className="in" rows={1} style={{ minHeight: 44 }} placeholder={L('اكتب سؤالك…', 'Type your question…')} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label={L('السؤال', 'Question')} />
          <button className="btn pri" onClick={() => send()} disabled={busy} aria-label={L('إرسال', 'Send')}><Icon n="send" /></button>
        </div>
      </div>
    </div>
  );
}

/** Small round button on every page that opens the chat in a side panel / bottom sheet. */
export function AIFab({ route, onSettings, onShortages }: { route: string; onSettings: () => void; onShortages: () => void }) {
  const { L, s } = useSettings();
  const { can } = useAuth();
  const call = useCall();
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<Mode | null>(null);
  useEffect(() => { setMenu(false); if (route !== 'pos') setOpen(null); }, [route]);
  if (route === 'ai') return null;
  const dataOk = can('ai.data');
  const canCall = voiceSupported(s.ai) && !noAIKey(s);
  const startCall = () => { setMenu(false); setOpen(null); const m: Mode = dataOk ? 'data' : 'clinical'; call.start(m, L('المساعد الذكي', 'AI assistant')); };
  const opts: { k: string; label: string; icon: ReactNode; run: () => void }[] = [
    ...(canCall && !call.active ? [{ k: 'call', label: L('مكالمة صوتية', 'Voice call'), icon: <PhoneIcon />, run: startCall }] : []),
    { k: 'chat', label: L('اكتب للمساعد', 'Chat with the assistant'), icon: <Icon n="chat" />, run: () => { setMenu(false); setOpen(dataOk ? 'data' : 'clinical'); } },
  ];
  return (
    <>
      {menu && <div className="ai-menu-bg" onClick={() => setMenu(false)} />}
      {menu && (
        <div className={'ai-menu'} role="menu" aria-label={L('المساعد الذكي', 'AI assistant')}>
          {opts.map((o, i) => <button key={o.k} role="menuitem" className={'ai-menu-item' + (o.k === 'call' ? ' is-call' : '')} style={{ animationDelay: `${(opts.length - 1 - i) * 45}ms` }} onClick={o.run}><span>{o.label}</span><i>{o.icon}</i></button>)}
        </div>
      )}
      {route !== 'pos' && <button className={'fab ai-fab' + (menu ? ' on' : '')} onClick={() => { if (open) { setOpen(null); return; } setMenu((v) => !v); }} aria-label={L('المساعد الذكي', 'AI assistant')} aria-expanded={menu || !!open}><Icon n={menu || open ? 'x' : 'spark'} /></button>}
      {open && (
        <div className="aipanel" role="dialog" aria-label={L('المساعد الذكي', 'AI assistant')}>
          <div className="spread"><b>{L('المساعد الذكي', 'AI assistant')}</b><button className="btn sm ghost" onClick={() => setOpen(null)} aria-label={L('سكّر', 'Close')}><Icon n="x" /></button></div>
          <ChatPanel compact onSettings={() => { setOpen(null); onSettings(); }} onShortages={() => { setOpen(null); onShortages(); }} onSell={() => setOpen(null)} onCallStart={() => setOpen(null)} />
        </div>
      )}
    </>
  );
}

/* ---------- Voice call: runs app-wide, shown as a small bar at the top ---------- */

type CallInfo = { mode: Mode; title: string };
const CallCtx = createContext<{ active: CallInfo | null; start: (mode: Mode, title: string) => void }>({ active: null, start: () => {} });
export const useCall = () => useContext(CallCtx);

export function CallProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<CallInfo | null>(null);
  return (
    <CallCtx.Provider value={{ active, start: (mode, title) => setActive({ mode, title }) }}>
      {children}
      {active && <CallBar info={active} onClose={() => setActive(null)} />}
    </CallCtx.Provider>
  );
}

type CallState = 'listening' | 'thinking' | 'speaking' | 'paused' | 'error';

/** Hands-free call (listen → ask → speak → listen) as a floating bar at the top; tap it to see what was said. */
function CallBar({ info, onClose }: { info: CallInfo; onClose: () => void }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const [st, setSt] = useState<CallState>('listening');
  const [heard, setHeard] = useState(''); const [reply, setReply] = useState(''); const [err, setErr] = useState('');
  const [open, setOpen] = useState(false); const [lastId, setLastId] = useState(''); const [textH, setTextH] = useState(Math.round((innerHeight * 0.3) / zoom()));
  const lastMsg = useLiveQuery(() => (lastId ? db.chats.get(lastId) : undefined), [lastId]);
  const alive = useRef(true); const paused = useRef(false);
  const lis = useRef<Listening | null>(null); const talk = useRef<{ cancel: () => void } | null>(null);
  const voiceOk = canSpeak() && hasVoiceFor(s.lang);

  /** Voice call: wait this long after she stops talking before answering, so a short breath mid-sentence does not cut her off. */
  const CALL_PAUSE_MS = 2200;
  async function loop() {
    let quiet = 0;
    while (alive.current) {
      if (paused.current) { setSt('paused'); return; }
      setSt('listening'); setHeard('');
      const l = listen({ lang: s.lang, ai: s.ai, onInterim: setHeard, pauseMs: CALL_PAUSE_MS });
      lis.current = l;
      let q = '';
      try { q = await l.done; } catch (e) { setErr((e as Error).message); setSt('error'); return; }
      if (!alive.current || paused.current) { if (paused.current) setSt('paused'); return; }
      if (!q) { if (++quiet >= 3) { paused.current = true; setSt('paused'); return; } continue; }
      quiet = 0; setHeard(q); setSt('thinking'); setReply('');
      let a = '';
      try { const m = await askAI(info.mode, q, s, L, { voice: true }); a = m.text; setLastId(m.id); if (m.actions?.some((x) => x.type === 'add_to_cart' && x.status === 'done')) { if (location.hash !== '#pos') go('pos'); } else if (m.actions || m.dos) setOpen(true); } catch (e) { setErr((e as Error).message); setSt('error'); return; }
      if (!alive.current) return;
      setReply(a); setSt('speaking');
      if (!voiceOk) setOpen(true);
      const t = speak(a, s.lang); talk.current = t;
      await t.done; talk.current = null;
    }
  }
  useEffect(() => { alive.current = true; loop(); return () => { alive.current = false; lis.current?.stop(); talk.current?.cancel(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hangUp = () => { alive.current = false; lis.current?.stop(); talk.current?.cancel(); onClose(); };
  const togglePause = () => { paused.current = !paused.current; if (paused.current) { lis.current?.stop(); talk.current?.cancel(); setSt('paused'); } else { setErr(''); loop(); } };
  const tapOrb = () => {
    if (st === 'speaking') { talk.current?.cancel(); return; }   // interrupt the answer
    if (st === 'listening') { lis.current?.stop(); return; }     // done talking
    if (st === 'paused' || st === 'error') { paused.current = false; setErr(''); loop(); }
  };
  // drag the little handle down to open the text (and make it taller), up to fold it back into a small bar
  const drag = (e: { clientY: number }) => {
    const y0 = e.clientY; const h0 = open ? textH : 0; let moved = false;
    const mv = (ev: PointerEvent) => { const dy = (ev.clientY - y0) / zoom(); if (Math.abs(dy) > 6) moved = true; if (!moved) return; const h = Math.max(0, Math.min((innerHeight * 0.75) / zoom(), h0 + dy)); setOpen(h > 40); if (h > 40) setTextH(h); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) setOpen((o) => !o); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const label = { listening: L('عم يسمعك… احكي', 'Listening… speak'), thinking: L('عم يفكّر…', 'Thinking…'), speaking: L('عم يحكي', 'Speaking'), paused: L('موقّفة', 'Paused'), error: L('صار خطأ', 'Error') }[st];
  return (
    <div className="callbar" role="region" aria-label={L('مكالمة صوتية', 'Voice call')}>
      <div className="callbar-row">
        <button className={'call-dot ' + st} onClick={tapOrb} aria-label={st === 'speaking' ? L('قاطعه', 'Interrupt') : label}><span /></button>
        <button className="callbar-info" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <b>{label}</b><span className="small">{info.title}</span>
        </button>
        <button className="callbar-btn" onClick={togglePause} aria-label={st === 'paused' ? L('كمّل', 'Resume') : L('إيقاف مؤقت', 'Pause')} title={st === 'paused' ? L('كمّل', 'Resume') : L('إيقاف مؤقت', 'Pause')}>
          {st === 'paused'
            ? <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
            : <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1" /><rect x="14" y="4.5" width="4" height="15" rx="1" /></svg>}
        </button>
        <button className="callbar-btn end" onClick={hangUp} aria-label={L('إنهاء المكالمة', 'Hang up')} title={L('إنهاء المكالمة', 'Hang up')}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 9c-3.3 0-6.3.9-8.7 2.6-.6.4-.8 1.2-.5 1.9l1 2c.3.6 1 .9 1.7.7l2.6-.8c.6-.2 1-.8 1-1.4v-1.6c1-.3 1.9-.4 2.9-.4s2 .1 2.9.4V14c0 .6.4 1.2 1 1.4l2.6.8c.7.2 1.4-.1 1.7-.7l1-2c.3-.7.1-1.5-.5-1.9C18.3 9.9 15.3 9 12 9z" /></svg>
        </button>
      </div>
      {open && (
        <div className="callbar-text" style={{ height: textH }}>
          {heard && <div className="call-you">{heard}</div>}
          {reply && <div className="call-ai">{reply}</div>}
          {(lastMsg?.actions || lastMsg?.dos) && <div style={{ color: 'var(--ink)' }}><ActionCard msg={lastMsg} /></div>}
          {!heard && !reply && <div className="small" style={{ opacity: 0.8 }}>{L('احكي سؤالك، وبس تخلصي بيجاوبك بالصوت. فيك تتنقلي بين الصفحات والمكالمة شغالة.', 'Say your question; it answers aloud. You can move between pages during the call.')}</div>}
          {err && <div className="alert r small">{err}</div>}
          {!voiceOk && <div className="small" style={{ opacity: 0.8 }}>{L('ما في صوت عربي على هالجهاز، فالرد بيطلع مكتوب هون. فيك تنزّلي صوت عربي من إعدادات التلفون (تحويل النص إلى كلام).', 'No voice for this language on this device, so replies show here as text.')}</div>}
        </div>
      )}
      <button className="callbar-grip" onPointerDown={drag} aria-expanded={open} aria-label={open ? L('صغّر', 'Fold up') : L('اسحب لتحت لتشوف الحكي', 'Pull down to see the text')} title={open ? L('اسحب لفوق لتصغّر', 'Drag up to fold') : L('اسحب لتحت لتشوف الحكي', 'Drag down to see the text')}><i /></button>
    </div>
  );
}
