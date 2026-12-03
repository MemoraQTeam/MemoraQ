import { create } from '../../../libs/zustand.js';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut } from '../../../libs/firebase.js';
import { auth, googleProvider } from '../../data/firebase.js';
import { useData } from '../../data/store.js';
import { ensureUserProfile } from '../../data/repo.js';
import { t } from '../../i18n/index.js';

/** { user: firebase User | null, status: 'loading' | 'signedIn' | 'signedOut' } */
export const useAuth = create(() => ({ user: null, status: 'loading' }));

onAuthStateChanged(auth, (user) => {
  useAuth.setState({ user, status: user ? 'signedIn' : 'signedOut' });
  if (user) {
    useData.getState().start(user.uid);
    ensureUserProfile();
  } else {
    useData.getState().stop();
  }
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
