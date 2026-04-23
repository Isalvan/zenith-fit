import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, connectAuthEmulator } from "firebase/auth";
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

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

// FORZAMOS LONG POLLING y HABILITAMOS OFFLINE CACHE: 
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  useFetchStreams: false,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

export default app;
