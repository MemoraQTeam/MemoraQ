/**
 * Public settings of the MemoraQ Firebase project.
 * These values identify the project; they are not secrets.
 * Security is enforced by the Firestore rules (`firestore.rules`).
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDQIDMAR2MBGkFR3cjvfDtjto8iSwpm7Fk',
  authDomain: 'memoraq0.firebaseapp.com',
  projectId: 'memoraq0',
  storageBucket: 'memoraq0.firebasestorage.app',
  messagingSenderId: '973516902876',
  appId: '1:973516902876:web:f4269523a7056068d6bf19',
};

/** Public address of the app. */
export const APP_URL = 'https://memoraqteam.github.io/MemoraQ/';

/** Public address of the API module, served next to the app. */
export const API_URL = new URL('scripts/api/memoraq.js', APP_URL).href;
