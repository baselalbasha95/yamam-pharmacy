// A small file chip ("الملف الأصلي") that opens the original file: picture or PDF in a window, other files download.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../db';
import { useSettings } from '../settings';
import { openDoc } from '../docs';
import { saveFile } from '../saveFile';
import { Modal } from './ui';

const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

export function DocLink({ id, label }: { id?: string; label?: string }) {
  const { L } = useSettings();
  const doc = useLiveQuery(() => (id ? db.docs.get(id) : undefined), [id]);
  const [open, setOpen] = useState(false);
  if (!id || !doc) return null;
  return (<>
    <button type="button" className="doc-chip" data-tour="doc-link" onClick={() => setOpen(true)} title={doc.name}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4" /></svg>
      <span>{label || L('الملف الأصلي', 'Original file')}</span><span className="muted num">{kb(doc.size)}</span>
    </button>
    {open && <DocViewer id={id} onClose={() => setOpen(false)} />}
  </>);
}

export function DocViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const { L } = useSettings();
  const [st, setSt] = useState<{ url: string; type: string; name: string } | 'none' | null>(null);
  useEffect(() => {
    let url = '';
    openDoc(id).then((r) => { if (!r) { setSt('none'); return; } url = URL.createObjectURL(r.blob); setSt({ url, type: r.doc.type, name: r.doc.name }); }).catch(() => setSt('none'));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return createPortal(
    <Modal title={st && st !== 'none' ? st.name : L('الملف الأصلي', 'Original file')} onClose={onClose} footer={st && st !== 'none' ? <button className="btn" onClick={() => { void fetch(st.url).then((r) => r.blob()).then((b) => saveFile(st.name, b)); }}>{L('نزّل الملف', 'Download')}</button> : undefined}>
      {st === null ? <span className="spin" /> : st === 'none' ? <div className="alert a">{L('الملف مش موجود على هالجهاز، وما قدرنا نجيبو من السحابة (ما في نت، أو الملف ما انرفع لسا من الجهاز اللي انحفظ عليه).', 'The file is not on this device and could not be fetched from the cloud (offline, or not uploaded yet from the device that saved it).')}</div>
        : st.type.startsWith('image/') ? <img src={st.url} alt="" style={{ maxWidth: '100%', borderRadius: 10 }} />
        : st.type === 'application/pdf' ? <iframe src={st.url} title={st.name} style={{ width: '100%', height: '70vh', border: 0, borderRadius: 10 }} />
        : <div className="small">{L('هالنوع من الملفات بيتفتح بعد التنزيل (Excel، Word…).', 'This kind of file opens after downloading (Excel, Word…).')}</div>}
    </Modal>, document.body);
}
