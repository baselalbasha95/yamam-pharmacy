// Demo build switches, set only on the build command (never commit a key):
//   VITE_DEMO=1                 demo mode: sample data loads by itself on a fresh device
//   VITE_DEMO_AI_KEY=...        AI key baked into this build as the default (visible to anyone who opens the site!)
//   VITE_DEMO_RESET=<any text>  change it to wipe every device once, the next time it opens the link
//   VITE_DEMO_FEEDBACK_PHONE=+… WhatsApp number that receives test notes (kept out of the public repo)
// npm run build:demo reads them from the environment.
export const DEMO = import.meta.env.VITE_DEMO === '1';
export const DEMO_AI_KEY: string = import.meta.env.VITE_DEMO_AI_KEY || '';
export const DEMO_RESET: string = import.meta.env.VITE_DEMO_RESET || '';
export const DEMO_FEEDBACK_PHONE: string = import.meta.env.VITE_DEMO_FEEDBACK_PHONE || '';

/** Wipe this device once per DEMO_RESET value: database, saved settings, session. */
export async function demoResetIfNeeded(deleteDb: () => Promise<void>) {
  if (!DEMO_RESET) return;
  let done = '';
  try { done = localStorage.getItem('demoReset') || ''; } catch { /* */ }
  if (done === DEMO_RESET) return;
  await deleteDb();
  try { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('demoReset', DEMO_RESET); } catch { /* */ }
}
