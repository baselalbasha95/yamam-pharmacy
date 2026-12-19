// Download links of the two Android apps, built by .github/workflows/android.yml and published as GitHub releases.
// Both apps open the live site (updates arrive by themselves); a new APK is only needed when the app itself changes.
const REL = 'https://github.com/baselalbasha95/yamam-pharmacy/releases/download';
/** The pharmacy's own app (staff: sell, stock, reports…). */
export const APK_URL = `${REL}/android/yamam-pharmacy.apk`;
/** The customers' app (the customer page /store). */
export const STORE_APK_URL = `${REL}/android-store/yamam-store.apk`;
/** Inside one of the apps already (no need to offer the download). */
export const inNativeApp = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
