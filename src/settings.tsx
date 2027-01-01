import { onTalk, talk } from './talk';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { applyFx } from './fx';
import { applyZoom, type Zoom } from './zoom';
import { applyLook, knownLook, loadLook, type Look } from './looks';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { EXTRA_LANGS } from './i18n';
import { DEMO_AI_KEY, DEMO_FEEDBACK_PHONE } from './demo';

export type AIProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'none';

import type { DutyNight } from './duty';
export interface StoreInfo { about: string; opens: string; closes: string; closedDay: number; hoursNote: string; mapUrl: string; whatsapp: string; services: string; shopPhoto?: string; ownerPhoto?: string; ownerCut?: string; ownerName?: string; ownerTitle?: string; ownerNote?: string; showProducts?: boolean; showPrices?: boolean; deliveryOn?: boolean /* home delivery offered on the customer page (idea 8) */; deliveryFee?: number /* 0 = free */; duty?: DutyNight[] /* nights on duty */; theme?: AppSettings['theme'] /* the customer page's own colour */; }

export interface AppSettings {
  pharmacyName: string;
  address: string;
  phone: string;
  lang: string;                  // 'ar' | 'en' | any code in EXTRA_LANGS
  currency: { code: string; symbol: string; decimals: number; symbolAfter: boolean };
  expiryWarnDays: number;
  receiptFooter: string;
  autoLockMin: number;          // 0 = never
  effects: 'auto' | 'on' | 'off'; // glass + motion on this device (auto: off on weak phones / reduced motion)
  scheme: 'auto' | 'light' | 'dark'; // light/dark on this device
  zoom: Zoom;                   // how big everything is, on this device only (zoom.ts)
  look: Look;                   // the whole look of the app, on this device only (looks.ts)
  theme: 'green' | 'rose' | 'blue' | 'violet' | 'amber' | 'teal' | 'navy' | 'olive' | 'burgundy' | 'plum' | 'charcoal'; // accent colour, on this device only (the customer page has its own: store.theme)
  refillMsg: string;            // WhatsApp refill reminder; {name} {med} {pharmacy} {date}
  refillDaysBefore: number;     // remind this many days before the medicine runs out
  feedbackPhone: string;        // WhatsApp number that receives in-app feedback (the developer)
  feedbackButton: boolean;      // floating feedback button on every page
  walletQR: Partial<Record<'shamcash' | 'syriatel' | 'mtn', string>>; // the pharmacy's wallet QR pictures, shown at the till for wallet payments
  store: StoreInfo;             // public customer page (#store)
  loyalty: { enabled: boolean; earnPer: number; pointValue: number; minRedeem: number }; // 1 point per `earnPer` paid; 1 point = `pointValue` money
  ai: { provider: AIProvider; apiKey: string; model: string; baseUrl: string };
}

export const CURRENCY_PRESETS = [
  { code: 'SYP', symbol: 'ل.س', decimals: 0, symbolAfter: true },
  { code: 'USD', symbol: '$', decimals: 2, symbolAfter: false },
  { code: 'EUR', symbol: '€', decimals: 2, symbolAfter: true },
  { code: 'TRY', symbol: '₺', decimals: 2, symbolAfter: true },
  { code: 'AED', symbol: 'د.إ', decimals: 2, symbolAfter: true },
  { code: 'SAR', symbol: 'ر.س', decimals: 2, symbolAfter: true },
  { code: 'JOD', symbol: 'د.أ', decimals: 3, symbolAfter: true },
  { code: 'LBP', symbol: 'ل.ل', decimals: 0, symbolAfter: true },
];

export const DEFAULT_MODELS: Record<AIProvider, string> = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-sonnet-5-5',
  ollama: 'gemma4:e4b',
  none: '',
};

export const DEFAULTS: AppSettings = {
  pharmacyName: 'صيدلية يمام الباشا',
  address: '',
  phone: '',
  lang: 'ar',
  currency: CURRENCY_PRESETS[0],
  expiryWarnDays: 90,
  receiptFooter: 'نتمنى لكم الشفاء العاجل',
  autoLockMin: 15,
  effects: 'auto',
  scheme: 'auto',
  look: 'classic',
  zoom: 'auto',
  theme: 'green',
  refillMsg: 'مرحباً {name}، معك {pharmacy}. حسب حساباتنا دواءك {med} قرب يخلص (تقريباً {date}). بتحب نحضّرلك ياه؟ نتمنالك دوام الصحة.',
  refillDaysBefore: 3,
  walletQR: {},
  feedbackPhone: DEMO_FEEDBACK_PHONE || '+4915257542610', // the developer (Basel), receives test notes
  feedbackButton: true,
  store: { about: 'صيدلية بخدمتكم بكل الأدوية ومستلزمات العناية والأطفال، مع استشارة صيدلانية مجانية.', opens: '09:00', closes: '23:00', closedDay: -1, hoursNote: '', mapUrl: '', whatsapp: '', ownerPhoto: './owner.jpg', ownerName: 'يمام الباشا', ownerTitle: 'الصيدلانية المسؤولة', ownerNote: '', showProducts: true, showPrices: true, services: 'استشارة صيدلانية مجانية\nقياس الضغط والسكري\nأدوية الأمراض المزمنة\nمستلزمات الأطفال والعناية' },
  loyalty: { enabled: false, earnPer: 100, pointValue: 1, minRedeem: 50 },
  ai: { provider: 'gemini', apiKey: DEMO_AI_KEY, model: DEFAULT_MODELS.gemini, baseUrl: '' },
};

interface Ctx {
  s: AppSettings;
  save: (patch: Partial<AppSettings>) => Promise<void>;
  L: (ar: string, en: string) => string;
  money: (n: number) => string;
  moneyParts: (n: number) => { v: string; sym: string; after: boolean };
  num: (n: number) => string;
  dir: 'rtl' | 'ltr';
}

const SettingsCtx = createContext<Ctx | null>(null);
const RTL = ['ar', 'fa', 'ur', 'he', 'ku'];

// Google retired gemini-2.x for new keys: move old saved settings to the current default.
const RETIRED = /^gemini-(1\.|2\.)/;
function fixModel(ai: AppSettings['ai']): AppSettings['ai'] {
  return ai.provider === 'gemini' && (!ai.model || RETIRED.test(ai.model)) ? { ...ai, model: DEFAULT_MODELS.gemini } : ai;
}

// Shared by every device through sync (db.shared 'app'); the rest stays on this device (db.settings 'app').
const SHARED_KEYS = ['pharmacyName', 'address', 'phone', 'currency', 'expiryWarnDays', 'receiptFooter', 'ai', 'refillMsg', 'refillDaysBefore', 'loyalty', 'feedbackPhone', 'feedbackButton', 'store', 'walletQR'] as const; // ai: the owner sets the key once for every device

/** The accent colours, for the app (each device its own) and for the customer page (store.theme): key, [Arabic, English] name, swatch. */
export const THEME_COLORS: [AppSettings['theme'], [string, string], string][] = [['green', ['أخضر', 'Green'], '#0f6b4f'], ['rose', ['زهري', 'Rose'], '#d63a74'], ['blue', ['أزرق', 'Blue'], '#1f6fd1'], ['violet', ['بنفسجي', 'Violet'], '#6d4bd8'], ['amber', ['عسلي', 'Amber'], '#b26a00'], ['teal', ['فيروزي', 'Teal'], '#0e7c7b'], ['navy', ['كحلي', 'Navy'], '#1e3a6e'], ['olive', ['زيتي', 'Olive'], '#4d6b2f'], ['burgundy', ['خمري', 'Burgundy'], '#8e2a3b'], ['plum', ['برقوقي', 'Plum'], '#6a2c70'], ['charcoal', ['فحمي', 'Charcoal'], '#37474f']];

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [, spoken] = useState(0); useEffect(() => onTalk(() => spoken((n) => n + 1)), []); // another person signed in: every text is said to them
  const [local, setLocal] = useState<Partial<AppSettings> | null>(null);
  const sharedDb = useLiveQuery(async () => ((await db.shared.get('app'))?.value as Partial<AppSettings> | undefined) ?? {}, []);
  // A shared setting that was just saved is shown at once, before the database answers. Without this the page showed
  // the old value for a moment between the two writes (changing the colour made the whole screen blink: new, old, new).
  const [pending, setPending] = useState<Partial<AppSettings> | null>(null);
  useEffect(() => { setPending(null); }, [sharedDb]);
  const shared = sharedDb && pending ? { ...sharedDb, ...pending } : sharedDb;
  const [lookOk, setLookOk] = useState(true); // false: this device's look could not be downloaded, so the base look shows until the next opening
  useEffect(() => { db.settings.get('app').then(async (r) => {
    const v = (r?.value as Partial<AppSettings> | undefined) ?? {};
    if (knownLook(v.look) !== 'classic') setLookOk(await Promise.race([loadLook(knownLook(v.look)), new Promise<boolean>((ok) => setTimeout(() => ok(false), 6000))])); // before the first paint, so the base look does not flash
    setLocal(v);
  }); }, []);
  // Until v0.40 the colour was shared: that old value (kept as it was, never written again) is where a device, and the customer page, start.
  const oldTheme = (shared as Partial<AppSettings> | undefined)?.theme || DEFAULTS.theme;
  const s: AppSettings | null = local && shared ? { ...DEFAULTS, ...local, ...shared, look: lookOk ? knownLook(local.look) : 'classic', theme: local.theme || oldTheme, ai: fixModel({ ...DEFAULTS.ai, ...local.ai, ...shared.ai }), store: { ...DEFAULTS.store, theme: oldTheme, ...(shared.store as Partial<StoreInfo> | undefined) } } : null;
  const dir: 'rtl' | 'ltr' = s && !RTL.includes(s.lang) ? 'ltr' : 'rtl';
  useEffect(() => {
    if (!s) return;
    document.documentElement.lang = s.lang;
    document.documentElement.dir = dir;
    document.title = s.pharmacyName;
    applyFx(s.effects);
    applyZoom(s.zoom); applyLook(s.look, s.theme, s.scheme);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#0f6b4f');
  }, [s, dir]);
  if (!s) return null;

  const save = async (patch: Partial<AppSettings>) => {
    const next = { ...s, ...patch };
    const sh: Record<string, unknown> = {}, lo: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(next)) ((SHARED_KEYS as readonly string[]).includes(k) ? sh : lo)[k] = v;
    const sharedChanged = JSON.stringify(sh) !== JSON.stringify(Object.fromEntries(SHARED_KEYS.map((k) => [k, s[k]])));
    if (shared?.theme) sh.theme = shared.theme;
    if (next.theme === s.theme && !local?.theme) delete lo.theme; // not chosen here yet
    if (patch.look && patch.look !== s.look) setLookOk(true); else if (!lookOk && local?.look) lo.look = local.look; // not downloaded now is not "changed back"
    if (sharedChanged) setPending(sh as Partial<AppSettings>);
    setLocal(lo as Partial<AppSettings>);
    await db.settings.put({ key: 'app', value: lo });
    if (sharedChanged) await db.shared.put({ key: 'app', value: sh });
  };
  // English text doubles as the key for any extra language dictionary.
  const L = (ar: string, en: string) => (s.lang === 'ar' ? talk(ar) : s.lang === 'en' ? en : EXTRA_LANGS[s.lang]?.dict[en] ?? en);
  const fmt = (n: number, d: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n || 0);
  const money = (n: number) => {
    const v = fmt(n, s.currency.decimals);
    return s.currency.symbolAfter ? `${v} ${s.currency.symbol}` : `${s.currency.symbol}${v}`;
  };
  const moneyParts = (n: number) => ({ v: fmt(n, s.currency.decimals), sym: s.currency.symbol, after: s.currency.symbolAfter });
  const num = (n: number) => fmt(n, Number.isInteger(n) ? 0 : 2);
  return <SettingsCtx.Provider value={{ s, save, L, money, moneyParts, num, dir }}>{children}</SettingsCtx.Provider>;
}

export function useSettings() {
  const c = useContext(SettingsCtx);
  if (!c) throw new Error('SettingsProvider missing');
  return c;
}
