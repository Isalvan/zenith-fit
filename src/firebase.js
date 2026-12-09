import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { resolveAppCheckConfig } from "./utils/appCheckConfig";
import { getAuth, initializeAuth, indexedDBLocalPersistence, GoogleAuthProvider } from "firebase/auth";
import { isNativeApp } from "./native/platform";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAmEpD_ViF1o09_HKYInclTV4BRmhy6Hg0",
  authDomain: "zenithfit-gym.firebaseapp.com",
  projectId: "zenithfit-gym",
  storageBucket: "zenithfit-gym.firebasestorage.app",
  messagingSenderId: "265958966535",
  appId: "1:265958966535:web:41a07184383c1d7e34b1a2",
  measurementId: "G-VLEBDMBT7X"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// App Check (#21): must be initialised before Auth/Firestore issue any request.
const appCheckConfig = resolveAppCheckConfig(import.meta.env);
if (appCheckConfig.enabled && typeof window !== 'undefined') {
  if (appCheckConfig.debugToken) {
    // Local development only (never set in production builds).
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = appCheckConfig.debugToken;
  }
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckConfig.siteKey),
      isTokenAutoRefreshEnabled: true
    });
  } catch (err) {
    console.warn('App Check could not be initialised:', err);
  }
}

// En la app Android no hay ventanas emergentes de Google (el login es nativo): sin el resolver de popups
// que trae getAuth y con la sesión en IndexedDB, como en la app de Flowt.
export const auth = isNativeApp() ? initializeAuth(app, { persistence: indexedDBLocalPersistence }) : getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// FORZAMOS LONG POLLING y HABILITAMOS OFFLINE CACHE: 
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  useFetchStreams: false,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

export default app;
