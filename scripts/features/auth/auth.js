import { create } from '../../../libs/zustand.js';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut } from '../../../libs/firebase.js';
import { auth, googleProvider } from '../../data/firebase.js';
import { useData } from '../../data/store.js';
import { copyPagesForOffline, ensureUserProfile } from '../../data/repo.js';
import { resetSync, watchQueue } from '../../data/sync.js';
import { t } from '../../i18n/index.js';

/** { user: firebase User | null, status: 'loading' | 'signedIn' | 'signedOut' } */
export const useAuth = create(() => ({ user: null, status: 'loading' }));

let copyTimer = 0;

onAuthStateChanged(auth, (user) => {
  useAuth.setState({ user, status: user ? 'signedIn' : 'signedOut' });
  clearTimeout(copyTimer);
  if (user) {
    useData.getState().start(user.uid);
    ensureUserProfile();
    // once the first screen is up, copy the pages to this device so they open offline
    copyTimer = window.setTimeout(() => copyPagesForOffline({ force: true }), 4000);
  } else {
    useData.getState().stop();
    resetSync();
  }
});

// Back online: Firestore sends what was saved meanwhile; show it until done and refresh the copy.
window.addEventListener('online', () => {
  if (!auth.currentUser) return;
  watchQueue();
  copyPagesForOffline({ force: true });
});
// Coming back to the app after a while
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && auth.currentUser) copyPagesForOffline();
});

/** The only sign-in method: Google. The session stays on the device. */
export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);

export const signOut = () => fbSignOut(auth);

/** Readable message for sign-in errors ('' when nothing should be shown). */
export function signInErrorMessage(e) {
  const code = e?.code ?? '';
  if (code.includes('popup-closed') || code.includes('cancelled-popup-request')) return '';
  if (code.includes('popup-blocked')) return t('login.errors.popupBlocked');
  if (code.includes('unauthorized-domain')) return t('login.errors.unauthorizedDomain', { host: location.hostname });
  if (code.includes('operation-not-allowed')) return t('login.errors.notEnabled');
  if (code.includes('network-request-failed')) return t('login.errors.network');
  return t('login.errors.generic');
}
