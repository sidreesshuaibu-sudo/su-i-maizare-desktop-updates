import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  enableNetwork,
  disableNetwork,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

export const app = initializeApp(firebaseConfig);

function canUsePersistentCache(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    if (typeof window.indexedDB === 'undefined' || window.indexedDB === null) {
      return false;
    }
    if (!window.localStorage) {
      return false;
    }
    const probeKey = '__su_maizare_firestore_cache_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

const isBrowser = typeof window !== 'undefined';

// Initialize Firestore with persistent IndexedDB cache for offline sales/purchases/expenses
// when both IndexedDB and LocalStorage are available; otherwise fall back cleanly to memory cache.
const localCacheSetting = canUsePersistentCache()
  ? persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    })
  : memoryLocalCache();

// Force HTTP long-polling in browsers to avoid 10s WebChannel stalls behind proxies,
// iframes, or mobile carriers. Never pass browser-only polling flags in Node.js (server.ts).
export const db = initializeFirestore(
  app,
  isBrowser
    ? {
        localCache: localCacheSetting,
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 20,
        },
      }
    : {
        localCache: memoryLocalCache(),
      },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);

// Initialize Firebase Storage
export const storage = getStorage(app);

/**
 * Validates connection to Firestore
 */
export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    // Simple test: check if we can reach the server
    await getDocFromServer(doc(db, '_health_check_', 'ping'));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      message.includes('the client is offline') ||
      message.includes('Could not reach Cloud Firestore backend') ||
      message.includes('unavailable')
    ) {
      console.warn('Firestore is temporarily operating in offline cache mode.');
    }
    return false;
  }
}

// Keep Firestore network state synchronized with browser online/offline status
// to avoid 10-second WebChannel timeout errors while offline.
if (isBrowser) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    disableNetwork(db).catch(() => {});
  } else {
    testConnection().catch(() => {});
  }

  window.addEventListener('offline', () => {
    disableNetwork(db).catch(() => {});
  });

  window.addEventListener('online', () => {
    enableNetwork(db)
      .then(() => testConnection())
      .catch(() => {});
  });
}
