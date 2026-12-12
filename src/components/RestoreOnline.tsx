// Restore from the daily online backup with the recovery code (Settings › Backup, and the first-run screen on a new device).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '../settings';
import { listBackups, restoreBackup } from '../cloudBackup';
import { Field, Modal } from './ui';

export function RestoreOnline({ onClose }: { onClose: () => void }) {
  const { L } = useSettings();
  const [code, setCode] = useState(''); const [dates, setDates] = useState<{ d: string; size: number }[] | null>(null);
  const [day, setDay] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function find() {
    setErr(''); setBusy(true);
    try { const d = await listBackups(code); setDates(d); setDay(d[0]?.d || ''); if (!d.length) setErr(L('ما لقينا نسخ بهالرمز. تأكدي منو.', 'No backups found for this code. Check it.')); }
    catch { setErr(L('الرمز غلط أو ما في نت.', 'Wrong code or no internet.')); }
    setBusy(false);
  }
  async function go() {
    if (!confirm(L('الاسترجاع بيمسح البيانات الحالية على هالجهاز وبيحط بيانات النسخة. متأكدة؟', 'Restoring replaces all data on this device. Continue?'))) return;
    setBusy(true); setErr('');
    try { await restoreBackup(code, day); location.reload(); }
    catch (e) { setErr((e as Error).message === 'wrong code' ? L('الرمز ما بيفتح هالنسخة.', 'This code does not open that backup.') : (e as Error).message); setBusy(false); }
  }
  // portal: on the first-run screen the window would sit inside a card that has effects (transform) and get clipped
  return createPortal(
    <Modal title={L('استرجاع من النسخة الأونلاين', 'Restore from online backup')} onClose={onClose} footer={dates?.length ? <button className="btn pri" disabled={busy || !day} onClick={go}>{L('استرجع هالنسخة', 'Restore this backup')}</button> : <button className="btn pri" disabled={busy || code.trim().length < 20} onClick={find}>{L('دوّري', 'Find')}</button>}>
      <div className="small muted">{L('اكتبي "رمز الاسترجاع" اللي حفظتيه من الإعدادات › النسخ الاحتياطي.', 'Enter the recovery code you saved from Settings › Backup.')}</div>
      <Field label={L('رمز الاسترجاع', 'Recovery code')} wide><input className="in" dir="ltr" autoComplete="off" value={code} onChange={(e) => { setCode(e.target.value); setDates(null); }} /></Field>
      {dates && dates.length > 0 && <Field label={L('النسخة', 'Backup')} wide><select className="in" value={day} onChange={(e) => setDay(e.target.value)}>{dates.map((x) => <option key={x.d} value={x.d}>{x.d} · {Math.max(1, Math.round(x.size / 1024))} KB</option>)}</select></Field>}
      {busy && <span className="spin" />}
      {err && <div className="alert r">{err}</div>}
    </Modal>, document.body);
}
