// Voice: speech-to-text (browser SpeechRecognition, or record + Gemini transcription as a fallback)
// and text-to-speech (browser speechSynthesis). Both need https (or localhost) and microphone permission.
import type { AppSettings } from './settings';
import { aiChat } from './ai';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

export const speechLang = (lang: string) => (lang === 'ar' ? 'ar-SY' : lang === 'en' ? 'en-US' : lang);
export const hasBrowserSTT = () => !!SR;
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
export const voiceSupported = (ai: AppSettings['ai']) => hasBrowserSTT() || (canRecord() && ai.provider === 'gemini');

export interface Listening { done: Promise<string>; stop: () => void }

/** Listen for one utterance. Resolves with the final text ('' if nothing was said). */
/** `long`: dictation (notes, chat box): one open session that keeps listening until she taps the microphone again or sends (v0.29.2).
 *  `pauseMs` (voice call): keeps listening until she has been quiet that long after speaking (waits up to 8 s for her to start).
 *  Neither: stops at the end of one sentence. */
export function listen(opts: { lang: string; ai: AppSettings['ai']; onInterim?: (t: string) => void; onLevel?: (v: number) => void; maxMs?: number; long?: boolean; pauseMs?: number }): Listening {
  if (SR) return listenBrowser(opts);
  if (canRecord() && opts.ai.provider === 'gemini') return listenRecord(opts);
  return { done: Promise.reject(new Error('Voice input is not supported on this browser')), stop: () => {} };
}

function listenBrowser({ lang, onInterim, long, pauseMs, maxMs = long ? 15 * 60000 : 180000 }: { lang: string; onInterim?: (t: string) => void; long?: boolean; pauseMs?: number; maxMs?: number }): Listening {
  // Dictation (`long`) never stops for silence (Basel, note #19: the microphone kept cutting out): only her tap, sending, or 15 minutes.
  const SILENCE = pauseMs || (long ? maxMs : 4000); // how long a pause may be before we stop
  const WAIT = pauseMs ? 8000 : SILENCE; // before she starts talking
  const cont = !!long || !!pauseMs;
  let prev = '', final = '', interim = '', user = false, spoke = false, last = Date.now(); const start = Date.now();
  const quietFor = () => (spoke ? Date.now() - last : Date.now() - start);
  const limit = () => (spoke ? SILENCE : WAIT);
  let rec: any; let timer = 0;
  const text = () => (final + ' ' + interim).replace(/\s+/g, ' ').trim();
  const done = new Promise<string>((resolve, reject) => {
    const finish = () => { clearInterval(timer); resolve(text()); };
    const begin = () => {
      rec = new SR();
      rec.lang = speechLang(lang); rec.interimResults = true; rec.continuous = cont; rec.maxAlternatives = 1;
      rec.onresult = (e: any) => {
        interim = ''; last = Date.now(); spoke = true;
        // this session's words are rebuilt from all its results: some Android browsers repeat the previous final inside each new one
        const fin: string[] = [];
        for (let i = 0; i < e.results.length; i++) { const t = String(e.results[i][0].transcript).trim(); if (!t) continue; if (!e.results[i].isFinal) { interim += ' ' + t; continue; } if (fin.length && t.startsWith(fin[fin.length - 1])) fin[fin.length - 1] = t; else fin.push(t); }
        final = (prev + ' ' + fin.join(' ')).trim();
        onInterim?.(text());
      };
      rec.onerror = (e: any) => { if (e.error === 'no-speech' || e.error === 'aborted') return; clearInterval(timer); reject(new Error(e.error === 'not-allowed' ? 'Microphone permission denied' : 'Speech recognition error: ' + e.error)); };
      rec.onend = () => {
        // phones end the session at every pause even in continuous mode: start again unless she stopped or stayed quiet long enough
        if (cont && !user && quietFor() < limit() && Date.now() - start < maxMs) { if (interim) { final += (final ? ' ' : '') + interim.trim(); interim = ''; } prev = final; try { begin(); return; } catch { /* fall through */ } }
        finish();
      };
      try { rec.start(); } catch { /* already started */ }
    };
    begin();
    if (cont) timer = window.setInterval(() => { if (quietFor() > limit() + 500 || Date.now() - start > maxMs) { user = true; try { rec.stop(); } catch { /* */ } } }, 500);
  });
  return { done, stop: () => { user = true; try { rec.stop(); } catch { /* */ } } };
}

/** Fallback: record until a pause after speech (1.4 s, or `pauseMs`, or 4 s for dictation) or stop, then let Gemini transcribe it. */
function listenRecord({ lang, ai, onLevel, long, pauseMs, maxMs = long ? 180000 : 60000 }: { lang: string; ai: AppSettings['ai']; onLevel?: (v: number) => void; maxMs?: number; long?: boolean; pauseMs?: number }): Listening {
  let stopFn = () => {};
  const done = (async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    let spoke = false, lastLoud = Date.now(); const start = Date.now();
    const stopped = new Promise<void>((res) => { mr.onstop = () => res(); });
    stopFn = () => { if (mr.state !== 'inactive') mr.stop(); };
    mr.start(250);
    const tick = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length); onLevel?.(Math.min(1, rms * 6));
      if (rms > 0.04) { spoke = true; lastLoud = Date.now(); }
      if ((spoke && Date.now() - lastLoud > (long ? 4000 : pauseMs || 1400)) || Date.now() - start > maxMs || (!spoke && Date.now() - start > 8000)) stopFn();
    }, 100);
    await stopped;
    clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); ctx.close();
    if (!spoke) return '';
    const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
    const dataUrl = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(blob); });
    const text = await aiChat(ai, 'You are a speech-to-text engine. Write exactly what is said in the audio, in the language and dialect spoken (often Syrian Arabic, with medicine names in English or French). Output only the transcript, no quotes or comments. If nothing intelligible is said, output nothing.', [{ role: 'user', text: `Transcribe this recording (expected language: ${lang}).`, file: dataUrl }]);
    return text.trim();
  })();
  return { done, stop: () => stopFn() };
}

// ---------- text to speech ----------
// Inside the Android app the WebView has no voices, so the phone's own speech engine is used (plugin
// @capacitor-community/text-to-speech, called through window.Capacitor so the site bundle does not carry it).
type NativeTTS = { speak: (o: { text: string; lang: string; rate?: number }) => Promise<void>; stop: () => Promise<void>; isLanguageSupported: (o: { lang: string }) => Promise<{ supported: boolean }> };
function nativeTTS(): NativeTTS | null {
  const c = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor;
  const p = c?.isNativePlatform?.() ? c.Plugins?.TextToSpeech as NativeTTS | undefined : undefined;
  return p && typeof p.speak === 'function' ? p : null;
}
const nativeLangs: Record<string, boolean> = {};
if (typeof window !== 'undefined') setTimeout(() => { const t = nativeTTS(); if (t) for (const l of ['ar', 'en']) t.isLanguageSupported({ lang: speechLang(l) }).then((r) => { nativeLangs[l] = r.supported; }).catch(() => {}); }, 0);
export const canSpeak = () => typeof window !== 'undefined' && (!!nativeTTS() || 'speechSynthesis' in window);

function pickVoice(lang: string) {
  const vs = speechSynthesis.getVoices();
  const want = speechLang(lang).toLowerCase(), base = want.split('-')[0];
  return vs.find((v) => v.lang.toLowerCase() === want) || vs.find((v) => v.lang.toLowerCase().startsWith(base + '-') && /google|natural|online/i.test(v.name)) || vs.find((v) => v.lang.toLowerCase().startsWith(base));
}
export const hasVoiceFor = (lang: string) => (nativeTTS() ? nativeLangs[lang] !== false : canSpeak() && !!pickVoice(lang));

/** Speak text; resolves when finished or cancelled. Markdown and long lists are flattened for listening. */
export function speak(text: string, lang: string): { done: Promise<void>; cancel: () => void } {
  if (!canSpeak()) return { done: Promise.resolve(), cancel: () => {} };
  const tts = nativeTTS();
  if (tts) {
    const clean = text.replace(/[*#_`>|]/g, ' ').replace(/\[(.*?)\]\(.*?\)/g, '$1').replace(/\s+/g, ' ').trim();
    void tts.stop().catch(() => {});
    return { done: tts.speak({ text: clean, lang: speechLang(lang), rate: 1.0 }).catch(() => {}), cancel: () => { void tts.stop().catch(() => {}); } };
  }
  speechSynthesis.cancel();
  const clean = text.replace(/[*#_`>|]/g, ' ').replace(/\[(.*?)\]\(.*?\)/g, '$1').replace(/\s+\n/g, '\n').trim();
  // Chrome cuts long utterances: speak sentence by sentence
  const parts = clean.split(/(?<=[.!?؟،\n])\s+/).reduce<string[]>((a, p) => { if (a.length && (a[a.length - 1] + ' ' + p).length < 180) a[a.length - 1] += ' ' + p; else a.push(p); return a; }, []).filter((p) => p.trim());
  let cancelled = false;
  const voice = pickVoice(lang);
  const done = (async () => {
    for (const p of parts) {
      if (cancelled) return;
      await new Promise<void>((res) => {
        const u = new SpeechSynthesisUtterance(p);
        u.lang = voice?.lang || speechLang(lang); if (voice) u.voice = voice; u.rate = 1.02;
        u.onend = () => res(); u.onerror = () => res();
        speechSynthesis.speak(u);
      });
    }
  })();
  return { done, cancel: () => { cancelled = true; speechSynthesis.cancel(); } };
}
// voices load asynchronously on some browsers
if (typeof window !== 'undefined' && 'speechSynthesis' in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); }
