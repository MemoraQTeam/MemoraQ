/**
 * Connection status: "Offline" while there is no connection (changes stay on the device and
 * sync later) and "Syncing…" while saved changes are still on their way to the server.
 */
import { html, useEffect, useRef, useState } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { hasUnsynced, useSync } from '../data/sync.js';
import { t } from '../i18n/index.js';
import { toast } from '../ui/uiStore.js';
import { CloudOff, RefreshCw } from '../ui/extraIcons.js';
import { cx } from '../utils/utils.js';

/** Shown only when syncing takes a moment, so ordinary saves don't flash it. */
const SYNCING_DELAY = 1200;

/** @returns {{ state: 'offline' | 'syncing' | null, unsynced: boolean }} */
function useSyncState() {
  const online = useSync((s) => s.online);
  const unsynced = useSync(hasUnsynced);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!online || !unsynced) return undefined;
    const id = window.setTimeout(() => setSlow(true), SYNCING_DELAY);
    return () => clearTimeout(id);
  }, [online, unsynced]);
  return { state: !online ? 'offline' : unsynced && slow ? 'syncing' : null, unsynced };
}

/** Toasts when the connection drops and when the changes made meanwhile have been sent. */
function useSyncNotices(state, unsynced) {
  const online = state !== 'offline';
  const owed = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (!online) toast(t('offline.wentOffline'), { duration: 5000 });
  }, [online]);
  useEffect(() => {
    if ((state === 'offline' && unsynced) || state === 'syncing') owed.current = true;
    if (online && !unsynced && owed.current) {
      owed.current = false;
      toast(t('offline.synced'), { tone: 'success' });
    }
  }, [state, online, unsynced]);
}

function Content({ state, unsynced }) {
  const Icon = state === 'offline' ? CloudOff : RefreshCw;
  const label = state === 'offline' ? t('offline.status') : t('offline.syncing');
  const detail = state === 'offline' ? (unsynced ? t('offline.savedHere') : t('offline.keepWorking')) : t('offline.syncingDetail');
  return html`
    <${Icon} size=${15} className=${cx('sync-status__icon', state === 'syncing' && 'is-spinning')} />
    <span className="sync-status__text">
      <span className="sync-status__label">${label}</span>
      <span className="sync-status__detail">${detail}</span>
    </span>
  `;
}

/**
 * @param {{ placement: 'sidebar' | 'floating' }} props  the sidebar row on desktop; a small
 *        pill on the edge of the tab bar on phones and tablets
 */
export function SyncStatus({ placement }) {
  const { state, unsynced } = useSyncState();
  return html`
    <div className=${`sync-status-host sync-status-host--${placement}`} role="status" aria-live="polite">
      <${AnimatePresence} mode="wait">
        ${state &&
        html`
          <${motion.div}
            key=${state}
            initial=${{ opacity: 0, y: 4 }}
            animate=${{ opacity: 1, y: 0 }}
            exit=${{ opacity: 0 }}
            transition=${{ duration: 0.18 }}
            className=${`sync-status sync-status--${placement} sync-status--${state}`}
            title=${state === 'offline' ? t('offline.explain') : undefined}
          >
            <${Content} state=${state} unsynced=${unsynced} />
          </${motion.div}>
        `}
      </${AnimatePresence}>
    </div>
  `;
}

/** Renders nothing: shows the connection toasts once for the whole app. */
export function SyncNotices() {
  const { state, unsynced } = useSyncState();
  useSyncNotices(state, unsynced);
  return null;
}
