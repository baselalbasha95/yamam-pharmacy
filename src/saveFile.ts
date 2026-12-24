// Saving a file on the device. In a browser: a normal download. In the Android app a WebView ignores blob: links, so the app's
// own native code (android/…/FileSaverPlugin.java, window.Capacitor.Plugins.FileSaver) asks where to put the file.
// An app installed before that code existed cannot save at all: it says so, and never pretends that a copy was kept.
import { APK_URL, inNativeApp } from './components/AppLinks';
import { markBusy } from './update';

interface FileSaver { write(o: { data: string; first: boolean }): Promise<void>; save(o: { name: string; type: string }): Promise<{ saved: boolean }> }
const saver = () => (window as unknown as { Capacitor?: { Plugins?: { FileSaver?: FileSaver } } }).Capacitor?.Plugins?.FileSaver;
const say = (ar: string, en: string) => (document.documentElement.lang === 'ar' || !document.documentElement.lang ? ar : en);
const PIECE = 3 * 128 * 1024; // a multiple of 3, so the base64 pieces have no padding inside

async function base64(b: Blob) {
  const u = new Uint8Array(await b.arrayBuffer()); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

/** true: saved (in a browser: handed to its downloads). false: not saved, and she was told why unless she went back herself. */
export async function saveFile(name: string, blob: Blob): Promise<boolean> {
  if (!inNativeApp()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return true;
  }
  const p = saver();
  if (!p) {
    if (confirm(say('التطبيق المثبّت على هالجهاز قديم وما بيقدر يحفظ ملفات، فما انحفظ شي.\nموافق: منفتحلك تنزيل النسخة الجديدة. ثبّتيها فوق القديمة، والبيانات بتضل.\nأو افتحي الموقع من Chrome ونزّلي الملف من هنيك.',
      'The app installed on this device is old and cannot save files, so nothing was saved.\nOK: opens the download of the new version. Install it over the old one; your data stays.\nOr open the site in Chrome and download the file there.'))) window.open(APK_URL, '_blank');
    return false;
  }
  try {
    return await markBusy((async () => {
      for (let i = 0; i === 0 || i < blob.size; i += PIECE) await p.write({ data: await base64(blob.slice(i, i + PIECE)), first: i === 0 });
      return (await p.save({ name, type: blob.type.split(';')[0] || 'application/octet-stream' })).saved === true;
    })());
  } catch (e) {
    alert(say('ما انحفظ الملف. جرّبي مرة تانية أو اختاري مكان تاني.', 'The file was not saved. Try again or choose another place.') + '\n' + ((e as Error)?.message || e));
    return false;
  }
}
export const downloadText = (name: string, text: string, type = 'text/plain') => saveFile(name, new Blob([text], { type }));
