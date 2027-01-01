import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { Empty } from '../components/ui';
import { fmtDate, fmtTime, matches } from '../util';

export function actionLabel(a: string, L: (ar: string, en: string) => string) {
  return ({
    price: L('تغيير سعر', 'Price change'), 'edit-item': L('تعديل صنف', 'Item edited'), 'delete-item': L('حذف صنف', 'Item deleted'), 'delete-customer': L('حذف زبون', 'Customer deleted'), 'delete-supplier': L('حذف مورد', 'Supplier deleted'),
    return: L('مرتجع', 'Return'), discount: L('خصم', 'Discount'), adjust: L('تعديل جرد', 'Stock adjustment'), dispose: L('إتلاف أدوية', 'Medicines disposed of'), 'cash-diff': L('فرق بالصندوق', 'Cash difference'),
    user: L('تعديل موظف', 'Staff change'), settings: L('تغيير إعدادات', 'Settings changed'), wipe: L('مسح البيانات', 'Data wiped'), convert: L('تحويل كل المبالغ', 'All amounts converted'), 'delete-rx': L('حذف وصفة', 'Prescription deleted'), restore: L('استعادة نسخة', 'Backup restored'), count: L('جرد', 'Stock count'), usd: L('سعر الدولار', 'Dollar rate'), 'debt-limit': L('بيع فوق حد الدين', 'Sale over the debt limit'), 'price-import': L('استيراد أسعار', 'Price import'),
    'price-bulk': L('تغيير أسعار مجموعة', 'Group price change'), 'price-undo': L('تراجع عن تغيير أسعار', 'Group price change undone'), fridge: L('حرارة البراد', 'Fridge temperature'), ingredients: L('تعبئة المواد الفعالة', 'Ingredients filled in'),
  } as Record<string, string>)[a] || a;
}

export default function AuditLog() {
  const { L } = useSettings();
  const [q, setQ] = useState('');
  const users = useLiveQuery(() => db.users.toArray(), []) || [];
  const rows = useLiveQuery(() => db.audit.orderBy('at').reverse().limit(500).toArray(), []) || [];
  const who = (id?: string) => users.find((u) => u.id === id)?.name || '—';
  const list = rows.filter((r) => matches(q, r.detail, actionLabel(r.action, L), who(r.userId)));
  return (
    <div className="card col">
      <div className="spread"><h2>{L('سجل النشاط', 'Activity log')}<Help id="reports.audit" /></h2><input className="in" style={{ maxWidth: 260 }} placeholder={L('بحث…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('بحث', 'Search')} /></div>
      <div className="scroll"><table className="tbl stack"><thead><tr><th>{L('الوقت', 'Time')}</th><th>{L('الموظف', 'Staff')}</th><th>{L('العملية', 'Action')}</th><th>{L('التفاصيل', 'Details')}</th></tr></thead>
        <tbody>{list.map((r) => <tr key={r.id}><td data-l={L('الوقت', 'Time')}><span className="num small">{fmtDate(r.at)} {fmtTime(r.at)}</span></td><td data-l={L('الموظف', 'Staff')}>{who(r.userId)}</td><td data-l={L('العملية', 'Action')}><span className="pill">{actionLabel(r.action, L)}</span></td><td data-l={L('التفاصيل', 'Details')} className="small">{r.detail}</td></tr>)}</tbody></table></div>
      {!list.length && <Empty>{L('ما في نشاط مسجّل لسا', 'Nothing logged yet')}</Empty>}
    </div>
  );
}
