import { getSite, siteLogin, type SiteUser } from './site';
import { getConfig, onSyncState, saveConfig, syncNow, type SyncState } from './sync';
import { connectPc, onPc, pcInfo } from './pc';
// Users, PIN login and role permissions.
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { setTalk } from './talk';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, importAll, uid, setCurrentUser, type Role, type User } from './db';
import { useSettings } from './settings';
import { loadSample } from './seed';
import { isTouch } from './util';
import { DEMO } from './demo';
import { InstallButton } from './components/InstallButton';

export type Perm = 'settings' | 'users' | 'reports' | 'profit' | 'suppliers' | 'items.edit' | 'returns' | 'discount' | 'ai.data' | 'delete' | 'system'; // system: AI and server/sync settings (admin only)

export const MATRIX: Record<Role, Perm[]> = {
  owner: ['settings', 'users', 'reports', 'profit', 'suppliers', 'items.edit', 'returns', 'discount', 'ai.data', 'delete'],
  admin: ['settings', 'users', 'reports', 'profit', 'suppliers', 'items.edit', 'returns', 'discount', 'ai.data', 'delete', 'system'],
  pharmacist: ['reports', 'suppliers', 'items.edit', 'returns', 'discount', 'ai.data'],
  cashier: [],
};

export const roleLabel = (r: Role, L: (a: string, e: string) => string) => ({ owner: L('المالك', 'Owner'), admin: L('أدمن (كل شي + النظام)', 'Admin (everything + system)'), pharmacist: L('صيدلي', 'Pharmacist'), cashier: L('كاشير', 'Cashier') })[r];

// ---- SHA-256 (works on plain-http LAN where crypto.subtle is missing) ----
function sha256(msg: string): string {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const bytes = new TextEncoder().encode(msg);
  const l = bytes.length, withPad = ((l + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(withPad); buf.set(bytes); buf[l] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(withPad - 4, l * 8); dv.setUint32(withPad - 8, Math.floor(l / 0x20000000));
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64), r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < withPad; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
export const hashPin = (pin: string, salt: string) => { let h = salt + ':' + pin; for (let i = 0; i < 2000; i++) h = sha256(h + salt); return h; };

export async function createUser(name: string, role: Role, pin: string) {
  const salt = uid();
  const u: User = { id: uid(), name, role, salt, pinHash: hashPin(pin, salt), active: true, createdAt: Date.now() };
  await db.users.add(u);
  return u;
}
export async function setPin(u: User, pin: string) { const salt = uid(); await db.users.update(u.id, { salt, pinHash: hashPin(pin, salt) }); }

// ---- context ----
interface AuthCtx { user: User; can: (p: Perm) => boolean; lock: () => void }
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error('AuthProvider missing'); return c; };

/** A device joining through a link waits here until the pharmacy's users arrive from the cloud. */
/** Sign in to the site's pharmacy from a new device: pick your name, type your PIN (checked by the cloud). */
function CloudLogin({ users, onDone, wipe }: { users: SiteUser[]; onDone: (id: string) => void; wipe?: () => Promise<void> }) {
  const { L, s } = useSettings();
  const [sel, setSel] = useState<SiteUser | null>(users.length === 1 ? users[0] : null);
  const [pin, setPin] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    if (!sel || pin.length < 4) return;
    setBusy(true); setErr('');
    const r = await siteLogin(sel.id, pin, wipe).catch(() => ({ ok: false, error: 'net' } as { ok: boolean; error?: string; wait?: number }));
    setBusy(false);
    if (r.ok) { onDone(sel.id); return; }
    setPin('');
    setErr(r.error === 'locked' ? L(`محاولات غلط كتير. جرّبي بعد ${r.wait || 15} دقيقة.`, `Too many wrong tries. Try again in ${r.wait || 15} min.`) : r.error === 'wrong' ? L('الرمز غلط', 'Wrong PIN') : L('ما قدرنا نوصل. تأكدي من النت.', 'Could not connect. Check the internet.'));
  }
  return (
    <div className="col" style={{ gap: 14 }} data-tour="cloud-login">
      <h1 style={{ margin: 0 }}>{s.pharmacyName}</h1>
      <p className="muted" style={{ margin: 0 }}>{L('هالصيدلية شغّالة على أجهزة تانية. اختاري اسمك واكتبي رمزك، وبتنزل كل البيانات على هالجهاز.', 'This pharmacy runs on other devices. Pick your name and enter your PIN to bring everything to this device.')}</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{users.map((u) => <button key={u.id} className={'btn' + (sel?.id === u.id ? ' pri' : '')} onClick={() => { setSel(u); setErr(''); }}>{u.name} <span className="small muted">· {roleLabel(u.role as Role, L)}</span></button>)}</div>
      {sel && <label className="field"><span>{L('رمز الدخول (PIN)', 'PIN')}</span><input className="in" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} onKeyDown={(e) => e.key === 'Enter' && go()} autoFocus /></label>}
      {err && <div className="alert r">{err}</div>}
      <button className="btn pri" disabled={!sel || pin.length < 4 || busy} onClick={go}>{busy ? <span className="spin" /> : L('دخول', 'Sign in')}</button>
    </div>
  );
}
function Joining() {
  const { L } = useSettings();
  const [st, setSt] = useState<SyncState>({ status: 'syncing' });
  useEffect(() => onSyncState(setSt), []);
  // still nobody a moment after a good sync: the server on the pharmacy PC is empty
  const [empty, setEmpty] = useState(false);
  useEffect(() => { if (!onPc() || !st.lastOk) return; const t = setTimeout(() => setEmpty(true), 1500); return () => clearTimeout(t); }, [st.lastOk]);
  if (empty) return <PcEmpty />;
  return (
    <div className="lock"><div className="card col" style={{ gap: 12, maxWidth: 380, textAlign: 'center', alignItems: 'center' }}>
      <span className="spin" /><b>{L('عم نجيب بيانات الصيدلية…', 'Getting the pharmacy data…')}</b>
      <span className="small muted">{L('أول مرة بتاخد شوي وقت. بعدها بيطلعلك تسجيل الدخول بنفس رمزك.', 'The first time takes a moment. Then sign in with your usual PIN.')}</span>
      {st.status === 'error' && <div className="alert r small">{st.error}</div>}
      {st.status === 'error' && <button className="btn" onClick={() => syncNow()}>{L('جرّب مرة تانية', 'Try again')}</button>}
      <button className="btn ghost sm" onClick={async () => { await db.settings.delete('joining'); await saveConfig({ enabled: false, url: '', key: '', intervalSec: 20 }); }}>{L('إلغاء، ابدأ صيدلية جديدة', 'Cancel, start a new pharmacy')}</button>
    </div></div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const users = useLiveQuery(() => db.users.toArray(), []);
  const joining = useLiveQuery(async () => (await db.settings.get('joining'))?.value === true, []);
  // a new device on a site that already has a pharmacy signs in to it (no links, no codes)
  const [site, setSite] = useState<Awaited<ReturnType<typeof getSite>> | undefined>(undefined);
  const empty = users !== undefined && !users.some((u) => u.active);
  useEffect(() => { if (empty && site === undefined) void getSite().then(setSite); }, [empty, site]);
  // the ready-made package on the pharmacy PC, and this device is not connected to it yet
  const [pc, setPc] = useState<boolean | undefined>(undefined);
  useEffect(() => { if (empty && !joining) void Promise.all([pcInfo(), getConfig()]).then(([i, c]) => setPc(!!i && !c.enabled)); }, [empty, joining]);
  useEffect(() => { if (joining && users?.some((u) => u.active)) void db.settings.delete('joining'); }, [joining, users]);
  const [userId, setUserId] = useState<string | null>(() => { try { return sessionStorage.getItem('uid'); } catch { return null; } });
  const { s } = useSettings();
  const user = users?.find((u) => u.id === userId && u.active);

  useEffect(() => { setCurrentUser(user?.id); }, [user?.id]);
  useLayoutEffect(() => { if (user) setTalk(user.gender); }, [user?.id, user?.gender]); // the lock screen keeps the last one
  const lock = () => { setUserId(null); try { sessionStorage.removeItem('uid'); } catch { /* */ } };
  const login = (id: string) => { setUserId(id); try { sessionStorage.setItem('uid', id); } catch { /* */ } };

  // auto-lock after inactivity
  useEffect(() => {
    if (!user || !s.autoLockMin || location.hash.startsWith('#display')) return; // the customer display (idea 13) stays signed in
    let t = setTimeout(lock, s.autoLockMin * 60000);
    const reset = () => { clearTimeout(t); t = setTimeout(lock, s.autoLockMin * 60000); };
    const ev = ['pointerdown', 'keydown', 'scroll'];
    ev.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(t); ev.forEach((e) => window.removeEventListener(e, reset)); };
  }, [user, s.autoLockMin]);

  if (!users || joining === undefined) return null;
  if (!users.some((u) => u.active) && joining) return <Joining />;
  if (!users.some((u) => u.active) && site === undefined) return <Shell><span className="spin" /></Shell>;
  if (!users.some((u) => u.active) && site?.claimed) return <Shell><CloudLogin users={site.users} onDone={login} /></Shell>;
  if (!users.some((u) => u.active) && pc === undefined) return <Shell><span className="spin" /></Shell>;
  if (!users.some((u) => u.active) && pc) return <PcConnect />;
  if (!users.some((u) => u.active)) return <FirstOwner onDone={login} />;
  if (!user) return <LockScreen users={users.filter((u) => u.active)} onLogin={login} />;
  const can = (p: Perm) => (MATRIX[user.role] || []).includes(p);
  return <Ctx.Provider value={{ user, can, lock }}>{children}</Ctx.Provider>;
}

function Shell({ children }: { children: ReactNode }) {
  return <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}><div className="card col" style={{ width: 'min(420px,100%)', gap: 16, padding: 24 }}>{children}</div></div>;
}

/** A device that opened the pharmacy PC's address without the code: connect it, so nobody starts a second pharmacy by mistake. */
function PcConnect() {
  const { L, s } = useSettings();
  const [key, setKey] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr('');
    try { if (!(await connectPc(key))) setErr(L('المفتاح غلط. انسخو متل ما هو من شاشة الكمبيوتر.', 'Wrong key. Copy it exactly from the PC\'s screen.')); }
    catch { setErr(L('ما وصلنا للكمبيوتر. تأكد إنو شغّال والنافذة السودا مفتوحة.', 'The PC was not reached. Is it on, with the black window open?')); }
    setBusy(false);
  }
  return <Shell><h1 style={{ margin: 0 }}>{s.pharmacyName}</h1>
    <b>{L('اربط هالجهاز بكمبيوتر الصيدلية', 'Connect this device to the pharmacy PC')}</b>
    <p className="muted" style={{ margin: 0 }}>{L('الأسهل: صوّر رمز الربط بكاميرا التلفون. بتلاقيه على الكمبيوتر: المزيد › كمبيوتر الصيدلية. أو اكتب مفتاح الربط المكتوب تحتو. وإذا هاد هو الكمبيوتر نفسو، افتح \u20682-START\u2069.', 'Easiest: scan the connect code with the phone\'s camera. It is on the PC: More › The pharmacy PC. Or type the connect key written under it. If this is the PC itself, open 2-START.')}</p>
    <label className="field"><span>{L('مفتاح الربط', 'Connect key')}</span><input className="in" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && key.trim() && void go()} /></label>
    {err && <div className="alert r" role="alert">{err}</div>}
    <button className="btn pri" disabled={busy || !key.trim()} onClick={() => void go()}>{busy ? <span className="spin" /> : L('اربط', 'Connect')}</button></Shell>;
}
/** The server works but holds no pharmacy yet: bring the data from a backup file, or start a new one. */
function PcEmpty() {
  const { L } = useSettings();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const here = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  async function restore(f: File) {
    setBusy(true); setErr('');
    try { await importAll(JSON.parse(await f.text())); await syncNow(); location.reload(); }
    catch (e) { setBusy(false); setErr(L('هالملف مش نسخة احتياطية من التطبيق. اختار ملف اسمو بيبلّش بـ pharmacy-backup.', 'This file is not a backup from the app. Choose the file whose name starts with pharmacy-backup.') + ' (' + (e as Error).message + ')'); }
  }
  return <Shell><h1 style={{ margin: 0 }}>{L('كمبيوتر الصيدلية جاهز ✓', 'The pharmacy PC is ready ✓')}</h1>
    {here ? <>
      <p className="muted" style={{ margin: 0 }}>{L('السيرفر شغّال، ولسا ما فيه بيانات. اختار ملف النسخة الاحتياطية اللي نزّلتو من التطبيق.', 'The server works and holds no data yet. Choose the backup file you downloaded from the app.')}</p>
      <label className={'btn pri' + (busy ? ' busy' : '')}>{busy ? <span className="spin" /> : L('رجّع بيانات الصيدلية من ملف', 'Bring the data back from a file')}<input type="file" accept="application/json,.json" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} /></label>
      {err && <div className="alert r" role="alert">{err}</div>}
      <button className="btn ghost sm" disabled={busy} onClick={() => void db.settings.delete('joining')}>{L('ما عندي بيانات، بدي ابدأ صيدلية جديدة', 'I have no data, start a new pharmacy')}</button>
    </> : <p className="muted" style={{ margin: 0 }}>{L('بس لسا ما فيه بيانات. كمّل على الكمبيوتر أول (رجّع البيانات من الملف)، وهالجهاز بيكمّل لحالو.', 'But it holds no data yet. Finish on the PC first (bring the data back from the file); this device then goes on by itself.')}</p>}
  </Shell>;
}

function FirstOwner({ onDone }: { onDone: (id: string) => void }) {
  const { L, s } = useSettings();
  const [name, setName] = useState(''); const [pin, setPinV] = useState(''); const [pin2, setPin2] = useState(''); const [err, setErr] = useState(''); const [sample, setSample] = useState(DEMO);
  async function go() {
    if (!name.trim()) return setErr(L('اكتب اسمك', 'Enter your name'));
    if (!/^\d{4,8}$/.test(pin)) return setErr(L('الرمز لازم يكون من ٤ لـ ٨ أرقام', 'PIN must be 4–8 digits'));
    if (pin !== pin2) return setErr(L('الرمزين مش متطابقين', 'PINs do not match'));
    const u = await createUser(name.trim(), (await pcInfo()) ? 'admin' : 'owner', pin); if (sample) await loadSample(); onDone(u.id);
  }
  return (
    <Shell>
      <h1>{L('أهلاً بك في', 'Welcome to')} {s.pharmacyName}</h1>
      <p className="muted" style={{ margin: 0 }}>{L('أنشئ حساب المالك. بعدين بتضيف الصيادلة والكاشير من الإعدادات.', 'Create the owner account. Add pharmacists and cashiers later in Settings.')}</p>
      <label className="field"><span>{L('الاسم', 'Name')}</span><input className="in" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label className="field"><span>{L('رمز الدخول (PIN)', 'PIN')}</span><input className="in" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPinV(e.target.value)} /></label>
      <label className="field"><span>{L('أعد الرمز', 'Repeat PIN')}</span><input className="in" type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} /></label>
      <label className="check"><input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} />{L('عبّي بيانات تجريبية لأجرّب التطبيق', 'Fill in sample data to try the app')}</label>
      {err && <div className="alert r">{err}</div>}
      <button className="btn pri" onClick={go}>{L('ابدأ', 'Start')}</button>
      <InstallButton banner />
      <p className="small muted" style={{ margin: 0 }}>{L('إذا عندك صيدلية شغّالة على جهاز تاني: فعّل المزامنة من هون بعد الدخول، وبتنزل كل البيانات والمستخدمين.', 'Already running on another device? After this, turn on sync in Settings and everything (users too) will download.')}</p>
    </Shell>
  );
}

function LockScreen({ users, onLogin }: { users: User[]; onLogin: (id: string) => void }) {
  const { L, s } = useSettings();
  const [sel, setSel] = useState<User | null>(users.length === 1 ? users[0] : null);
  const [pin, setPinV] = useState(''); const [err, setErr] = useState(''); const [fails, setFails] = useState(0); const [wait, setWait] = useState(0);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  function tryPin(p: string) {
    if (!sel || wait) return;
    if (hashPin(p, sel.salt) === sel.pinHash) { onLogin(sel.id); return; }
    const f = fails + 1; setFails(f); setPinV(''); setErr(L('رمز غلط', 'Wrong PIN'));
    if (f >= 5) { setWait(30); setFails(0); }
  }
  const press = (d: string) => { const p = (pin + d).slice(0, 8); setPinV(p); setErr(''); if (p.length >= 4 && hashPin(p, sel!.salt) === sel!.pinHash) onLogin(sel!.id); };
  return (
    <Shell>
      <div style={{ textAlign: 'center' }}><h1>{s.pharmacyName}</h1><div className="muted">{L('مين عم يشتغل؟', 'Who is working?')}</div></div>
      <div className="chips" style={{ justifyContent: 'center' }}>{users.map((u) => <button key={u.id} className={'tab' + (sel?.id === u.id ? ' on' : '')} onClick={() => { setSel(u); setPinV(''); setErr(''); }}>{u.name}</button>)}</div>
      {sel && <>
        <input className="in" type="password" inputMode="numeric" autoComplete="current-password" value={pin} aria-label={L('رمز الدخول', 'PIN')} placeholder="••••" style={{ textAlign: 'center', fontSize: 24, letterSpacing: 8 }} onChange={(e) => { setPinV(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && tryPin(pin)} autoFocus={!isTouch} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, direction: 'ltr' }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((k) => <button key={k} className={'btn' + (k === 'OK' ? ' pri' : '')} style={{ minHeight: 56, fontSize: 20 }} disabled={!!wait}
            onClick={() => (k === 'C' ? setPinV('') : k === 'OK' ? tryPin(pin) : press(k))}>{k === 'C' ? '⌫' : k === 'OK' ? L('دخول', 'Enter') : k}</button>)}
        </div>
      </>}
      {err && <div className="alert r">{err}</div>}
      {wait > 0 && <div className="alert">{L('محاولات كتير. استنى', 'Too many attempts. Wait')} <span className="num">{wait}</span></div>}
    </Shell>
  );
}
