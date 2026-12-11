// "What's new" tour: after an update, the app opens a short tour of ONLY the changes since this device last looked.
// RULE (CLAUDE.md): every change the testers can see adds an entry at the TOP of WHATS_NEW (newest first, id = date + letter),
// with steps that point at the changed element (data-tour / CSS selector) or a centred card when there is nothing to point at.
// Steps can use an existing HELP topic, or their own title/body.
export type T = [string, string];
export interface NewsStep { sel?: string; route?: string; topic?: string; t?: T; b?: T }
export interface News { id: string; steps: NewsStep[] }

export const WHATS_NEW: News[] = [
  { id: '2026-12-11d', steps: [
    { sel: '[data-tour="topbar-note"], .fab:not(.ai-fab)', route: 'home', topic: 'feedback' },
    { route: 'feedback', t: ['كبّري الصورة', 'Enlarge the picture'], b: ['أي صورة بالملاحظة (صورة الشاشة أو اللي رفعتيها) اكبسي عليها بتكبر عالشاشة كلها لتتأكدي منها. اكبسي مرة تانية لتسكّريها.', 'Tap any note picture (screenshot or uploaded) to see it full screen; tap again to close.'] },
  ] },
  { id: '2026-12-11c', steps: [
    { t: ['شو الجديد', "What's new"], b: ['صار في تحديث. رح فرجيكي بسرعة شو تغيّر، وبعدين بتكمّلي شغلك.', 'The app was updated. Here is a quick look at what changed.'] },
    { sel: '[data-tour="topbar-note"], .fab:not(.ai-fab)', route: 'home', t: ['ملاحظاتك بتوصل لحالها', 'Your notes go straight to the developer'], b: ['لما تكتبي ملاحظة، بتوصل للمطوّر لحالها، ما عاد في داعي تبعتيها واتساب. التعديلات الصغيرة (شكل وكلام) بتنعمل لحالها مرتين باليوم، وبيطلعلك هون "انعمل، حدّثي الصفحة". والأكبر بيراجعها باسل أول.', 'Notes now reach the developer by themselves. Small look-and-text fixes are applied twice a day and you get "done, refresh"; bigger ones are reviewed first.'] },
    { sel: '.ai-fab', route: 'home', topic: 'ai.fab' },
    { sel: '[data-tour="nav-ai"]', route: 'ai', topic: 'ai' },
    { t: ['الطباعة انصلحت', 'Printing fixed'], b: ['فاتورة البيع ما عادت تطلع فاضية بالطباعة: ورق أبيض وحبر أسود وبأول الصفحة.', 'Receipts no longer print blank: white paper, black text, at the top of the page.'] },
    { sel: '[data-tour="suppliers-receive"]', route: 'suppliers', t: ['المورد بينضاف لحالو', 'New suppliers are added for you'], b: ['لما تصوّري فاتورة من مستودع مش موجود عندك، بينختار "مورد جديد" باسمو ورقمو، وبينضاف لما تحفظي. وفي زرين: صوّر، أو من الصور.', 'When an invoice comes from a supplier you do not have yet, it is picked as a new supplier and added on save. You can also choose the invoice from the gallery.'] },
  ] },
];

const KEY = 'newsSeen';
/** Steps the user has not seen yet (all versions newer than the last one seen), newest first. */
export async function unseenNews(get: (k: string) => Promise<unknown>): Promise<{ steps: NewsStep[]; latest: string } | null> {
  const seen = String((await get(KEY)) || '');
  const fresh = WHATS_NEW.filter((n) => n.id > seen);
  if (!fresh.length) return null;
  return { steps: fresh.flatMap((n) => n.steps), latest: WHATS_NEW[0].id };
}
export const NEWS_KEY = KEY;
export const LATEST_NEWS = WHATS_NEW[0]?.id || '';
