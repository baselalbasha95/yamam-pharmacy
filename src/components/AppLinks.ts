// Download links of the two Android apps, built by .github/workflows/android.yml and published as GitHub releases.
// Both apps open the live site (updates arrive by themselves); a new APK is only needed when the app itself changes.
const REL = 'https://github.com/baselalbasha95/yamam-pharmacy/releases/download';
/** The pharmacy's own app (staff: sell, stock, reports…). */
export const APK_URL = `${REL}/android/yamam-pharmacy.apk`;
/** The customers' app (the customer page /store). */
export const STORE_APK_URL = `${REL}/android-store/yamam-store.apk`;
/** Inside one of the apps already (no need to offer the download). */
export const inNativeApp = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

/** First open of the Android app: ask once for the camera (barcodes, photos) and the microphone (voice), so the
 *  phone's permission dialogs come up right away instead of failing later. The WebView's request makes Capacitor
 *  ask Android for CAMERA / RECORD_AUDIO (declared in AndroidManifest.xml). Notifications are asked by notify.ts. */
export async function askAppPermissions() {
  if (!inNativeApp()) return;
  try { if (localStorage.getItem('appPerms1')) return; localStorage.setItem('appPerms1', '1'); } catch { return; }
  for (const c of [{ video: true }, { audio: true }] as MediaStreamConstraints[]) {
    try { const st = await navigator.mediaDevices.getUserMedia(c); st.getTracks().forEach((t) => t.stop()); } catch { /* refused: asked again when the feature is used */ }
  }
  try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch { /* */ }
}
