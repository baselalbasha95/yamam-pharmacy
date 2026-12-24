import { DoveMark } from './components/DoveMark';
import { retryUploads } from './docs';
import { onUpdate, startAutoUpdate, updateNow, updateReady } from './update';
import { createContext, useContext, useEffect, useState, useRef } from 'react';
import { useAuth, roleLabel, type Perm } from './auth';
import { onSyncState, syncNow, type SyncState } from './sync';
import { morningCheck } from './notify';
import { morningAuto } from './auto';
import { Tour } from './components/Help';
import { db } from './db';
import { THEME_COLORS, useSettings } from './settings';
import { Icon, Modal } from './components/ui';
import { StartPage } from './components/GettingStarted';
import Dashboard from './pages/Dashboard';
import POS from './pages/POS';
import Inventory from './pages/Inventory';
import Customers from './pages/Customers';
import Prescriptions from './pages/Prescriptions';
import Suppliers from './pages/Suppliers';
import Reports from './pages/Reports';
import Assistant from './pages/Assistant';
import Settings from './pages/Settings';
import Cash from './pages/Cash';
import ShopView from './pages/ShopView';
import CustomerDisplay from './pages/CustomerDisplay';
import FeedbackPage, { FeedbackFab, NoteModal } from './pages/Feedback';
import Guide from './pages/Guide';
import { startFeedbackSync } from './feedbackRemote';
import { useLiveQuery } from 'dexie-react-hooks';
import { PAGE_TOURS } from './pageTours';
import { startOrderSync } from './orders';
import { startRate } from './dollar';
import { startStorePublish } from './storePublish';
import { autoCloud } from './site';
import { InstallButton } from './components/InstallButton';
import { isInstalled } from './install';
import { APK_URL, inNativeApp } from './components/AppLinks';
import { unseenNews, NEWS_KEY, LATEST_NEWS, NOTES_TOUR, type NewsStep } from './whatsnew';
import { AIFab, CallProvider } from './components/AIChat';
import { usePresenceBeat } from './presence';
import { revealChange } from './fx';

export type Route = 'display' | 'shop' | 'start' | 'home' | 'pos' | 'cash' | 'feedback' | 'guide' | 'items' | 'customers' | 'rx' | 'suppliers' | 'reports' | 'ai' | 'settings';
const ROUTES: Route[] = ['display', 'shop', 'start', 'home', 'pos', 'cash', 'feedback', 'guide', 'items', 'customers', 'rx', 'suppliers', 'reports', 'ai', 'settings'];

interface Nav { go: (r: Route, param?: string) => void; param?: string; label?: (r: string) => string }
const NavCtx = createContext<Nav>({ go: () => {} });
export const useNav = () => useContext(NavCtx);

export default function App() {
  const { L, s, save } = useSettings();
  const { user, can, lock } = useAuth();
  const [sync, setSync] = useState<SyncState>({ status: 'off' });
  useEffect(() => onSyncState(setSync), []);
  useEffect(() => { morningCheck(s, L); const t = setInterval(() => morningCheck(s, L), 30 * 60000); return () => clearInterval(t); }, [s.pharmacyName]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = (): Route => { const h = location.hash.slice(1) as Route; return ROUTES.includes(h) ? h : 'home'; };
  const [route, setRoute] = useState<Route>(read);
  const [param, setParam] = useState<string | undefined>();
  const [topMenu, setTopMenu] = useState(false);
  const [mini, setMini] = useState(() => { try { return localStorage.getItem('navMini') === '1'; } catch { return false; } });
  const toggleMini = () => setMini((v) => { try { localStorage.setItem('navMini', v ? '0' : '1'); } catch { /* private mode */ } return !v; });
  usePresenceBeat(user, route);
  const [more, setMore] = useState(false);
  const [tour, setTour] = useState(false);
  const [note, setNote] = useState(false);
  const [news, setNews] = useState<NewsStep[] | null>(null);
  const [pageTour, setPageTour] = useState(false);
  const sRef = useRef(s); sRef.current = s;
  useEffect(() => { // the day's prepared work + one morning notification (briefing, order, anomalies)
    if (!user) return;
    const run = () => void morningAuto(sRef.current, L, { canData: can('ai.data'), owner: can('settings') });
    const t0 = setTimeout(run, 15000); const t = setInterval(run, 30 * 60000); return () => { clearTimeout(t0); clearInterval(t); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { startFeedbackSync(); startOrderSync(() => sRef.current); startStorePublish(() => sRef.current); startRate(); void autoCloud(); setTimeout(() => void retryUploads(), 20000); startAutoUpdate(); addEventListener('online', () => void retryUploads()); }, []);
  const [upd, setUpd] = useState(updateReady()); useEffect(() => onUpdate(() => setUpd(true)), []);
  const [asks, setAsks] = useState(0); useEffect(() => { void import('./shopAsk').then((m) => m.waitingAsks()).then(setAsks); }, []); // a reviewer's question under one of her design notes
  const doneNotes = useLiveQuery(() => db.feedback.filter((f) => f.remoteState === 'done' && !f.seenDone && f.status !== 'deleted').toArray(), []) || [];
  useEffect(() => {
    (async () => {
      const done = (await db.settings.get('tourDone'))?.value;
      if (!done) { await db.settings.put({ key: NEWS_KEY, value: LATEST_NEWS }); setTimeout(() => setTour(true), 800); return; } // first time: full tour, and nothing counts as "new"
      const n = await unseenNews(async (k) => (await db.settings.get(k))?.value);
      if (n) setTimeout(() => setNews(n.steps), 900);
    })();
  }, []);
  // after the first-run tour (finished or skipped) always show how notes work, so testers know their notes get applied
  const endTour = () => { setTour(false); db.settings.put({ key: 'tourDone', value: true }); db.settings.put({ key: NEWS_KEY, value: LATEST_NEWS }); setTimeout(() => setNews(NOTES_TOUR), 500); };
  const endNews = () => { setNews(null); db.settings.put({ key: NEWS_KEY, value: LATEST_NEWS }); };
  useEffect(() => { const f = () => setRoute(read()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const go = (r: Route, p?: string) => { setParam(p); setMore(false); if (location.hash !== '#' + r) location.hash = r; else setRoute(r); document.querySelector('.main')?.scrollTo(0, 0); };

  // the menu in groups (Basel: "every thing with its own sections"), same groups on the computer side menu and the phone's "More"
  type G = 'day' | 'stock' | 'people' | 'app';
  const GROUPS: { g: G; label: string }[] = [
    { g: 'day', label: L('الشغل اليومي', 'Daily work') }, { g: 'stock', label: L('الأدوية والموردين', 'Medicines & suppliers') },
    { g: 'people', label: L('الزبائن والوصفات', 'Customers & prescriptions') }, { g: 'app', label: L('الإدارة', 'Management') },
  ];
  const all: { r: Route; icon: string; label: string; perm?: Perm; g: G; sub?: boolean }[] = [ // sub: a tab of the Help page, not in the menu
    { r: 'home', icon: 'home', label: L('الرئيسية', 'Home'), g: 'day' },
    { r: 'pos', icon: 'cart', label: L('البيع', 'Sell'), g: 'day' },
    { r: 'cash', icon: 'cash', label: L('الصندوق', 'Cash drawer'), g: 'day' },
    { r: 'items', icon: 'pill', label: L('الأدوية والمخزون', 'Medicines'), g: 'stock' },
    { r: 'suppliers', icon: 'truck', label: L('الموردين والمشتريات', 'Suppliers'), perm: 'suppliers', g: 'stock' },
    { r: 'customers', icon: 'users', label: L('الزبائن والديون', 'Customers'), g: 'people' },
    { r: 'rx', icon: 'file', label: L('الوصفات', 'Prescriptions'), g: 'people' },
    { r: 'reports', icon: 'chart', label: L('التقارير', 'Reports'), perm: 'reports', g: 'app' },
    { r: 'ai', icon: 'spark', label: L('المساعد الذكي', 'Assistant'), g: 'app' },
    { r: 'settings', icon: 'gear', label: L('الإعدادات', 'Settings'), g: 'app' },
    { r: 'shop', icon: 'home', label: L('المحل 3D', 'Shop in 3D'), g: 'app' },
    { r: 'guide', icon: 'book', label: L('المساعدة', 'Help'), g: 'app' },
    { r: 'feedback', icon: 'chat', label: L('ملاحظات التجربة', 'Test notes'), g: 'app', sub: true },
    { r: 'start', icon: 'home', label: L('كيف تبلّشي', 'Getting started'), perm: 'settings', g: 'app', sub: true },
  ];
  const items = all.filter((i) => !i.perm || can(i.perm));
  const menu = items.filter((i) => !i.sub);
  const HELP: Route[] = ['guide', 'start', 'feedback'];
  const navOn = (r: Route) => route === r || (r === 'guide' && HELP.includes(route));
  const helpTabs = HELP.includes(route) ? <div className="tabs" data-tour="help-tabs">{([['feedback', L('ملاحظاتي', 'My notes')], ['guide', L('دليل الاستخدام', 'User guide')], ['start', L('كيف تبلّشي', 'Getting started')]] as [Route, string][]).filter(([r]) => items.some((i) => i.r === r)).map(([r, label]) => <button key={r} className={'tab' + (route === r ? ' on' : '')} onClick={() => go(r)}>{label}</button>)}</div> : null;
  const mobile: Route[] = ['home', 'pos', 'items', 'ai'];
  const allowed = items.some((i) => i.r === route);

  const Page = !allowed ? Dashboard : { display: CustomerDisplay, home: Dashboard, pos: POS, cash: Cash, feedback: FeedbackPage, guide: () => <Guide onTour={() => setTour(true)} />, start: StartPage, shop: ShopView, items: Inventory, customers: Customers, rx: Prescriptions, suppliers: Suppliers, reports: Reports, ai: Assistant, settings: Settings }[route];
  const syncDot = { off: '', idle: 'var(--green)', syncing: 'var(--amber)', error: 'var(--red)', offline: 'var(--muted)' }[sync.status];
  const syncText = { off: '', idle: L('متزامن', 'Synced'), syncing: L('عم يزامن…', 'Syncing…'), error: L('خطأ بالمزامنة', 'Sync error'), offline: L('بدون اتصال', 'Offline') }[sync.status];
  const UserBox = () => (
    <div className="col" data-tour="user-box" style={{ gap: 6, marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
      {sync.status !== 'off' && <button className="nav small" onClick={() => syncNow()} title={sync.error || ''}><span style={{ width: 10, height: 10, borderRadius: 5, background: syncDot, flex: 'none' }} />{syncText}{!!sync.pending && <span className="pill"><span className="num">{sync.pending}</span></span>}</button>}
      <div className="spread" style={{ padding: '0 12px' }}><div className="col" style={{ gap: 0 }}><b>{user.name}</b><span className="small muted">{roleLabel(user.role, L)}</span></div><button className="btn sm" onClick={lock}>{L('قفل', 'Lock')}</button></div>
    </div>
  );

  if (route === 'display') return <CustomerDisplay />; // idea 13: full screen, no menus
  return (
    <NavCtx.Provider value={{ go, param, label: (r) => items.find((i) => i.r === r)?.label || r }}>
      <CallProvider>
      <div className={'app' + (mini ? ' nav-is-mini' : '')}>
        <nav className={'side' + (mini ? ' mini' : '')} aria-label={L('القائمة', 'Menu')}>
          <div className="brand"><DoveMark size={40} /><span className="brand-name">{s.pharmacyName}</span></div>
          <button className="nav small nav-mini" data-tour="nav-mini" onClick={toggleMini} title={mini ? L('وسّعي القائمة', 'Expand the menu') : L('صغّري القائمة', 'Collapse the menu')} aria-pressed={mini}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M15 4v16" /></svg>{mini ? L('وسّعي القائمة', 'Expand the menu') : L('صغّري القائمة', 'Collapse the menu')}</button>
          {GROUPS.map((gr) => { const its = menu.filter((i) => i.g === gr.g); return its.length ? <div key={gr.g} className="nav-group" data-tour={'navg-' + gr.g}><span className="nav-head">{gr.label}</span>{its.map((i) => <button key={i.r} data-tour={'nav-' + i.r} className={'nav' + (navOn(i.r) ? ' on' : '')} title={i.label} onClick={() => go(i.r === 'guide' && items.some((x) => x.r === 'feedback') ? 'feedback' : i.r)}><Icon n={i.icon} />{i.label}</button>)}</div> : null; })}
          <button className="nav small" title={L('جولة تعريفية', 'Guided tour')} onClick={() => setTour(true)}><span className="help-btn" style={{ margin: 0 }}>?</span>{L('جولة تعريفية', 'Guided tour')}</button>
          <UserBox />
        </nav>
        <main className="main">
          <header className="topbar">
            <div className="topbar-start">
              <span className="topbar-brand"><DoveMark size={40} /></span>
              <div className="col" style={{ gap: 0 }}><span className="topbar-crumb">{s.pharmacyName}</span><b className="topbar-title">{items.find((i) => i.r === route)?.label}</b></div>
            </div>
            <div className="topbar-end" data-tour="topbar">
              {sync.status !== 'off' && sync.status !== 'idle' && <button className="topbar-chip" onClick={() => syncNow()} title={sync.error || syncText}><span style={{ width: 8, height: 8, borderRadius: 4, background: syncDot }} /><span className="hide-sm">{syncText}</span></button>}
              {route !== 'pos' && <button className="btn sm pri topbar-sell" onClick={() => go('pos')}><Icon n="cart" /><span className="hide-sm">{L('بيع', 'Sell')}</span></button>}
              <button className="topbar-user" data-tour="topbar-menu" title={user.name} aria-haspopup="menu" aria-expanded={topMenu} aria-label={L('قائمتك', 'Your menu')} onClick={() => setTopMenu((v) => !v)}>{user.name.trim().charAt(0)}{sync.status !== 'off' && <i className="topbar-sync" style={{ background: syncDot }} />}</button>
              {topMenu && <><div className="top-menu-bg" onClick={() => setTopMenu(false)} /><div className="top-menu" role="menu" onClick={() => setTopMenu(false)}>
                <div className="top-menu-me"><b>{user.name}</b><span className="small muted">{roleLabel(user.role, L)}</span></div>
                {PAGE_TOURS[route] && <button role="menuitem" onClick={() => setPageTour(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></svg>{L('جولة على هالصفحة', 'Tour of this page')}</button>}
                <div className="top-menu-look" data-tour="topbar-look" onClick={(e) => e.stopPropagation()}>
                  {(() => { const dark = s.scheme === 'dark' || (s.scheme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); const setScheme = (v: 'light' | 'dark', e: React.MouseEvent) => { if ((v === 'dark') === dark) return; revealChange(() => { document.documentElement.dataset.scheme = v; void save({ scheme: v }); }, e.clientX, e.clientY); }; return <div className="seg"><button className={!dark ? 'on' : ''} onClick={(e) => setScheme('light', e)}>{L('فاتح', 'Light')}</button><button className={dark ? 'on' : ''} onClick={(e) => setScheme('dark', e)}>{L('غامق', 'Dark')}</button></div>; })()}
                  {can('settings') && <><span className="small muted">{L('لون الصيدلية (لكل الأجهزة وصفحة الزبائن)', 'Pharmacy colour (every device and the customer page)')}</span>
                    <div className="top-menu-colors" role="radiogroup" aria-label={L('لون التطبيق', 'App colour')}>{THEME_COLORS.map(([k, n, c]) => <button key={k} role="radio" aria-checked={s.theme === k} title={L(n[0], n[1])} aria-label={L(n[0], n[1])} className={s.theme === k ? 'on' : ''} style={{ background: c }} onClick={(e) => revealChange(() => { document.documentElement.dataset.theme = k; void save({ theme: k }); }, e.clientX, e.clientY)} />)}</div></>}
                </div>
                {!inNativeApp() && (/Android/i.test(navigator.userAgent) || !isInstalled()) && <div className="top-menu-install" data-tour="topbar-install" onClick={(e) => e.stopPropagation()}>
                  {/Android/i.test(navigator.userAgent) ? <a className="btn pri" href={APK_URL}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>{L('نزّلي تطبيق الأندرويد', 'Download the Android app')}</a> : <InstallButton />}
                </div>}
                {sync.status !== 'off' && <button role="menuitem" onClick={() => syncNow()}><span className="top-menu-dot" style={{ background: syncDot }} />{syncText}{L(' · زامني هلق', ' · sync now')}</button>}
                <button role="menuitem" onClick={lock}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>{L('قفل', 'Lock')}</button>
              </div></>}
            </div>
          </header>
          {asks > 0 && route !== 'shop' && <div className="alert a done-banner upd-float in-app" data-tour="ask-bar"><span>{L('في سؤال عن ملاحظتك عالمحل 3D ناطر جوابك حتى نكمّل التعديل.', 'A question about your 3D-shop note is waiting for your answer.')}</span><button className="btn sm pri" onClick={() => { setAsks(0); go('shop'); }}>{L('شوفي وردّي', 'See and answer')}</button></div>}
          {upd && <div className="alert g done-banner upd-float in-app" data-tour="update-bar"><span>{L('في نسخة جديدة من التطبيق. رح تتحدّث لحالها أول ما تخلصي اللي بإيدك.', 'A new version is ready. It updates by itself as soon as you finish what you are doing.')}</span><button className="btn sm pri" onClick={updateNow}>{L('حدّث هلق', 'Update now')}</button></div>}
          {doneNotes.length > 0 && <div className="alert g done-banner"><span>{doneNotes[0].reply ? doneNotes[0].reply.split('\n')[0].slice(0, 160) : (doneNotes.length === 1 ? L('انعمل التعديل اللي طلبتيه. حدّثي الصفحة لتشوفيه.', 'Your requested change is done. Refresh to see it.') : L('انعملت تعديلات طلبتيها. حدّثي الصفحة لتشوفيها.', 'Changes you asked for are done. Refresh to see them.'))}{doneNotes.length > 1 && doneNotes[0].reply ? ` (+${doneNotes.length - 1})` : ''}</span><span className="row" style={{ gap: 6 }}><button className="btn sm pri" onClick={async () => { for (const f of doneNotes) await db.feedback.update(f.id, { seenDone: true }); location.reload(); }}>{L('حدّث', 'Refresh')}</button><button className="btn sm ghost" onClick={async () => { for (const f of doneNotes) await db.feedback.update(f.id, { seenDone: true }); }}>{L('تمام', 'OK')}</button></span></div>}
          <div className="wrap">{helpTabs}<Page key={route + (param || '') + user.id} /></div></main>
        <nav className="bottom" aria-label={L('القائمة', 'Menu')}>
          {mobile.map((r) => { const i = items.find((x) => x.r === r)!; return <button key={r} data-tour={'nav-' + r} className={'nav' + (route === r ? ' on' : '')} onClick={() => go(r)}><Icon n={i.icon} />{i.label.split(' ')[0]}</button>; })}
          <button className={'nav' + (!mobile.includes(route) ? ' on' : '')} onClick={() => setMore(true)}><Icon n="more" />{L('المزيد', 'More')}</button>
        </nav>
        <FeedbackFab route={route} onList={() => go('feedback')} />
        <AIFab route={route} onSettings={() => go('settings')} onShortages={() => go('customers', 'shortages')} />
        {note && <NoteModal route={route} onClose={() => setNote(false)} onList={() => { setNote(false); go('feedback'); }} />}
        {tour && <Tour go={(r) => go(r as Route)} onClose={endTour} />}
        {!tour && news && <Tour go={(r) => go(r as Route)} onClose={endNews} steps={news} />}
        {pageTour && !tour && !news && <Tour key={route} go={() => {}} onClose={() => setPageTour(false)} steps={PAGE_TOURS[route]} skipMissing />}
        {more && (
          <Modal title={L('المزيد', 'More')} onClose={() => setMore(false)}>
            <div className="col" data-tour="more-groups">{GROUPS.map((gr) => { const its = menu.filter((i) => i.g === gr.g); return its.length ? <div key={gr.g} className="nav-group"><span className="nav-head">{gr.label}</span><div className="more-grid">{its.map((i) => <button key={i.r} className={'more-tile' + (navOn(i.r) ? ' on' : '')} onClick={() => go(i.r === 'guide' && items.some((x) => x.r === 'feedback') ? 'feedback' : i.r)}><Icon n={i.icon} /><span>{i.label}</span></button>)}</div></div> : null; })}<button className="nav" onClick={() => { setMore(false); setTour(true); }}><span className="help-btn" style={{ margin: 0 }}>?</span>{L('جولة تعريفية', 'Guided tour')}</button><UserBox /></div>
          </Modal>
        )}
      </div>
      </CallProvider>
    </NavCtx.Provider>
  );
}
