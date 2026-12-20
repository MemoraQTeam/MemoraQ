/**
 * Live account data. Subscribes to Firestore while signed in and keeps
 * projects, tasks, tags, agenda and settings in one store.
 */
import { create } from '../../libs/zustand.js';
import { collection, doc, onSnapshot, query, where } from '../../libs/firebase.js';
import { addDaysToKey, DEFAULT_SETTINGS, paths, todayKey } from '../core/index.js';
import { setLanguage, t } from '../i18n/index.js';
import { reportError } from '../utils/errors.js';
import { db } from './firebase.js';
import { toAgendaItem, toProject, toSettings, toTag, toTask } from './converters.js';
import { watchQueue } from './sync.js';

let unsubs = [];
let agendaUnsub = null;

const initialLoaded = { projects: false, tasks: false, tags: false, agenda: false, settings: false };

export const useData = create((set, get) => {
  const subscribeAgenda = (uid, from) => {
    agendaUnsub?.();
    const q = query(collection(db, paths.collection(uid, 'agenda')), where('date', '>=', from));
    agendaUnsub = onSnapshot(
      q,
      (snap) => set((s) => ({ agenda: snap.docs.map(toAgendaItem), loaded: { ...s.loaded, agenda: true } })),
      (e) => reportError(e, t('errors.loadAgenda')),
    );
  };

  return {
    uid: null,
    projects: [],
    tasks: [],
    tags: [],
    agenda: [],
    settings: DEFAULT_SETTINGS,
    loaded: initialLoaded,
    /** First agenda day loaded (sliding window into the past). */
    agendaFrom: addDaysToKey(todayKey(), -62),

    start(uid) {
      if (get().uid === uid) return;
      get().stop();
      set({ uid, loaded: initialLoaded });
      let first = true;
      const sub = (name, map) =>
        onSnapshot(
          collection(db, paths.collection(uid, name)),
          (snap) => {
            set((s) => ({ [name]: snap.docs.map(map), loaded: { ...s.loaded, [name]: true } }));
            // Firestore now works as this user: see whether changes from an earlier session
            // (e.g. made offline) are still waiting to be sent
            if (first) {
              first = false;
              watchQueue();
            }
          },
          (e) => reportError(e, t('errors.loadData')),
        );
      unsubs = [
        sub('projects', toProject),
        sub('tasks', toTask),
        sub('tags', toTag),
        onSnapshot(
          doc(db, paths.user(uid)),
          (snap) => {
            const settings = toSettings(snap);
            try {
              localStorage.setItem('mq-theme', settings.theme);
            } catch {
              /* storage unavailable */
            }
            // an account language wins; "auto" (null) keeps what this device uses
            if (settings.language) setLanguage(settings.language);
            set((s) => ({ settings, loaded: { ...s.loaded, settings: true } }));
          },
          (e) => reportError(e, t('errors.loadSettings')),
        ),
      ];
      subscribeAgenda(uid, get().agendaFrom);
    },

    stop() {
      unsubs.forEach((u) => u());
      unsubs = [];
      agendaUnsub?.();
      agendaUnsub = null;
      set({ uid: null, projects: [], tasks: [], tags: [], agenda: [], loaded: initialLoaded });
    },

    /** Extends the agenda subscription into the past when needed. */
    ensureAgendaFrom(from) {
      const { uid, agendaFrom } = get();
      if (!uid || from >= agendaFrom) return;
      const newFrom = addDaysToKey(from, -31);
      set({ agendaFrom: newFrom });
      subscribeAgenda(uid, newFrom);
    },
  };
});

export const getData = () => useData.getState();
