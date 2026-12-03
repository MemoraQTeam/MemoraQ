import {
  initializeApp,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from '../../libs/firebase.js';
import { FIREBASE_CONFIG } from '../config.js';

export const app = initializeApp(FIREBASE_CONFIG);

// The session is stored on the device (IndexedDB, with localStorage as a fallback):
// once started, it stays open until the user signs out from Settings.
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Offline cache shared between tabs: the app keeps working without a connection.
export const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
