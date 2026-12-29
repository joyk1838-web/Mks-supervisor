import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { 
  getFirestore,
  initializeFirestore, 
  memoryLocalCache,
  persistentLocalCache, 
  persistentMultipleTabManager,
  setLogLevel,
  enableNetwork,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Silence internal Firestore transport warnings (such as fallback and offline notifications)
setLogLevel('silent');

const FALLBACK_FIRESTORE_DATABASE_ID = 'ai-studio-23d41264-d2a4-4f0c-bc0f-cf26b21121bc';
const rawDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const firestoreDatabaseId =
  rawDatabaseId && rawDatabaseId.trim() && rawDatabaseId.trim() !== '(default)'
    ? rawDatabaseId.trim()
    : FALLBACK_FIRESTORE_DATABASE_ID;

const isInIframe = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

// Initialize Firestore with forced long-polling to prevent 10s WebChannel streaming timeout.
// Use memoryLocalCache inside preview iframes to avoid blocked/locked multi-tab IndexedDB
// causing "Failed to get document because the client is offline." errors.
let firestoreDb;
if (typeof window !== 'undefined') {
  try {
    firestoreDb = initializeFirestore(app, {
      experimentalForceLongPolling: true,
      ignoreUndefinedProperties: true,
      localCache: isInIframe
        ? memoryLocalCache()
        : persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
    }, firestoreDatabaseId);
  } catch {
    try {
      firestoreDb = initializeFirestore(app, {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
        localCache: memoryLocalCache(),
      }, firestoreDatabaseId);
    } catch {
      firestoreDb = getFirestore(app, firestoreDatabaseId);
    }
  }
} else {
  firestoreDb = getFirestore(app, firestoreDatabaseId);
}

export const db = firestoreDb;
export const auth = getAuth(app);
export { app };
export default app;

if (typeof window !== 'undefined') {
  const testConnection = async (attempt = 1): Promise<void> => {
    try {
      await enableNetwork(firestoreDb);
      await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('the client is offline') || msg.includes('unavailable')) {
        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          return testConnection(attempt + 1);
        }
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          console.warn('Firestore connection check could not reach server after retry. Please verify network/proxy access to firestore.googleapis.com.');
        }
      }
    }
  };
  void testConnection();
}
