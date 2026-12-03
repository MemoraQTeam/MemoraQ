/** React hooks over the data store. */
import { useMemo } from '../../libs/react.js';
import { compareTimes, sortByOrder, todayKey } from '../core/index.js';
import { useData } from './store.js';

export const useProjects = () => useData((s) => s.projects);
export const useTasks = () => useData((s) => s.tasks);
export const useTags = () => useData((s) => s.tags);
export const useAgenda = () => useData((s) => s.agenda);
export const useSettings = () => useData((s) => s.settings);

function useMap(items) {
  return useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
}

export const useProjectsMap = () => useMap(useProjects());
export const useTasksMap = () => useMap(useTasks());
export const useTagsMap = () => useMap(useTags());

export const useSortedTags = () => {
  const tags = useTags();
  return useMemo(() => sortByOrder(tags), [tags]);
};

export const useProject = (id) => useData((s) => (id ? s.projects.find((p) => p.id === id) : undefined));

export const useTask = (id) => useData((s) => (id ? s.tasks.find((t) => t.id === id) : undefined));

/** Tasks of a project (or standalone ones when projectId = null), split into pending/done. */
export function useTaskList(projectId) {
  const tasks = useTasks();
  return useMemo(() => {
    const all = tasks.filter((t) => t.projectId === projectId);
    const pending = sortByOrder(all.filter((t) => t.status !== 'done'));
    const done = all
      .filter((t) => t.status === 'done')
      .sort((a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt));
    return { pending, done, all };
  }, [tasks, projectId]);
}

/** Progress of every project: { total, done, pending, progress (0–1) }. */
export function useProjectStats() {
  const tasks = useTasks();
  return useMemo(() => {
    const map = new Map();
    for (const t of tasks) {
      if (!t.projectId) continue;
      const s = map.get(t.projectId) ?? { total: 0, done: 0, pending: 0, progress: 0 };
      s.total++;
      if (t.status === 'done') s.done++;
      else s.pending++;
      map.set(t.projectId, s);
    }
    for (const s of map.values()) s.progress = s.total ? s.done / s.total : 0;
    return map;
  }, [tasks]);
}

export const sortDayItems = (items) =>
  [...items].sort((a, b) => a.order - b.order || compareTimes(a.time, b.time) || a.createdAt - b.createdAt);

/** Agenda items grouped by date. */
export function useAgendaByDate() {
  const agenda = useAgenda();
  return useMemo(() => {
    const map = new Map();
    for (const item of agenda) {
      const arr = map.get(item.date) ?? [];
      arr.push(item);
      map.set(item.date, arr);
    }
    for (const [k, v] of map) map.set(k, sortDayItems(v));
    return map;
  }, [agenda]);
}

/** Dates on which each task is scheduled (sorted). */
export function useScheduleByTask() {
  const agenda = useAgenda();
  return useMemo(() => {
    const map = new Map();
    for (const a of agenda) {
      const arr = map.get(a.taskId) ?? [];
      arr.push(a.date);
      map.set(a.taskId, arr);
    }
    for (const v of map.values()) v.sort();
    return map;
  }, [agenda]);
}

/** Next date (>= today) or the last past one. */
export function nextDate(dates, today = todayKey()) {
  if (!dates?.length) return null;
  return dates.find((d) => d >= today) ?? dates[dates.length - 1];
}
