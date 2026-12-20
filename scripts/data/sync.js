/**
 * Connection and sync state.
 *
 * Firestore applies every change to its local copy (IndexedDB) first and sends it to the
 * server when it can, also after the app is closed and opened again. This module:
 * - tells the UI whether the device is online and whether changes are still on their way,
 * - tracks writes without making the UI wait for the server,
 * - reads documents without hanging when there is no connection.
 */
import { create } from '../../libs/zustand.js';
import { getDoc, getDocFromCache, getDocs, getDocsFromCache, waitForPendingWrites } from '../../libs/firebase.js';
import { reportError } from '../utils/errors.js';
import { db } from './firebase.js';

const onlineNow = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/**
 * online:  the device has a connection
 * writing: writes sent in this session that the server has not confirmed yet
 * queued:  the local copy holds changes not on the server yet (also from earlier sessions)
 */
export const useSync = create(() => ({ online: onlineNow(), writing: 0, queued: false }));

export const isOnline = () => useSync.getState().online;
/** True while some change is only on this device. */
export const hasUnsynced = (s = useSync.getState()) => s.writing > 0 || s.queued;

window.addEventListener('online', () => useSync.setState({ online: true }));
window.addEventListener('offline', () => useSync.setState({ online: false }));

/**
 * Follows a write until the server confirms it. The UI never waits for this: Firestore has
 * already applied the change locally. Errors (e.g. rejected by the rules) are reported.
 */
export function track(promise, message) {
  useSync.setState((s) => ({ writing: s.writing + 1 }));
  promise
    .catch((e) => reportError(e, message))
    .finally(() => useSync.setState((s) => ({ writing: Math.max(0, s.writing - 1) })));
}

let queueWatch = 0;
/** Marks the local queue as pending until Firestore has sent everything (earlier sessions too). */
export function watchQueue() {
  const id = ++queueWatch;
  useSync.setState({ queued: true });
  waitForPendingWrites(db)
    .catch(() => {
      /* signed out or the app closed: nothing to report */
    })
    .finally(() => {
      if (id === queueWatch) useSync.setState({ queued: false });
    });
}

/** The live data said whether some documents still have local changes. */
export function noteLocalChanges(pending) {
  if (pending && !useSync.getState().queued) watchQueue();
}

export function resetSync() {
  queueWatch++;
  useSync.setState({ writing: 0, queued: false });
}

/** Error thrown when a document is not on this device and there is no connection. */
export class OfflineUnavailableError extends Error {
  constructor() {
    super('Not available offline');
    this.code = 'offline-unavailable';
  }
}
export const isOfflineUnavailable = (e) => e?.code === 'offline-unavailable';

/**
 * Reads a document: from the server when online (falling back to the local copy if the
 * network fails), from the local copy when offline. Resolves to null when the local copy
 * knows the document does not exist; throws OfflineUnavailableError when it is not on
 * this device at all.
 */
export async function readDoc(ref) {
  if (isOnline()) {
    try {
      return await getDoc(ref);
    } catch (e) {
      if (e?.code !== 'unavailable') throw e;
    }
  }
  try {
    return await getDocFromCache(ref);
  } catch {
    throw new OfflineUnavailableError();
  }
}

/** Same as readDoc for a query: offline, it returns what the local copy has. */
export async function readDocs(q) {
  if (isOnline()) {
    try {
      return await getDocs(q);
    } catch (e) {
      if (e?.code !== 'unavailable') throw e;
    }
  }
  return getDocsFromCache(q);
}
