/**
 * Actions on one or several tasks, shared by the context menu, the selection bar and the
 * keyboard shortcuts of a task list: open, complete, copy, cut, paste, duplicate, move, delete.
 */
import { html } from '../../../libs/react.js';
import { CheckSquare, Copy, ExternalLink, FolderKanban, Inbox, Trash2 } from '../../../libs/icons.js';
import { sortByOrder } from '../../core/index.js';
import { copyTasks, createTasks, deleteTasks, moveTasks, setTasksStatus } from '../../data/repo.js';
import { getData } from '../../data/store.js';
import { reportError } from '../../utils/errors.js';
import { modKey } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { confirm, openTask, toast } from '../../ui/uiStore.js';
import { openContextMenu } from '../../ui/ContextMenu.js';
import { clearClipboard, getClipboard, putOnClipboard, readSystemText, usesAppClipboard } from '../../ui/clipboard.js';
import { clearSelection, getSelection, setSelection } from '../../ui/selection.js';
import { ClipboardPaste, CopyPlus, RotateCcw, Scissors, SquareDashed } from '../../ui/extraIcons.js';
import { cleanLine } from './QuickAdd.js';

export const taskScope = (projectId) => `tasks:${projectId ?? 'inbox'}`;

const byIds = (ids) => {
  const set = new Set(ids);
  return sortByOrder(getData().tasks.filter((x) => set.has(x.id)));
};

const icon = (C) => html`<${C} size=${16} />`;
const undoAction = (fn) => ({
  label: t('common.undo'),
  onClick: () => Promise.resolve(fn()).catch((e) => reportError(e, t('errors.restore'))),
});

export function copyTasksToClipboard(tasks) {
  void putOnClipboard('tasks', tasks, { text: tasks.map((x) => x.title).join('\n') });
  toast(t('clipboard.copiedTasks', { count: tasks.length }));
}

export function cutTasks(tasks) {
  void putOnClipboard('tasks', tasks, { cut: true, text: tasks.map((x) => x.title).join('\n') });
  toast(t('clipboard.cutTasks', { count: tasks.length }));
}

/**
 * Pastes into the list of `projectId`: the tasks copied/cut in the app, or one new task per
 * line of `text`. Returns false when there was nothing to paste.
 * @param {string|null} projectId
 * @param {{ afterId?: string, text?: string|null }} [opts]  text: null = read the system clipboard
 */
export async function pasteTasks(projectId, { afterId, text } = {}) {
  const scope = taskScope(projectId);
  const systemText = text === undefined ? await readSystemText() : text;
  if (usesAppClipboard('tasks', systemText)) {
    const clip = getClipboard();
    const live = new Map(getData().tasks.map((x) => [x.id, x]));
    if (clip.cut) {
      const tasks = clip.items.map((x) => live.get(x.id)).filter(Boolean);
      clearClipboard();
      if (!tasks.length) return false;
      const undo = moveTasks(tasks, projectId, { afterId });
      setSelection(scope, tasks.map((x) => x.id));
      toast(t('clipboard.movedTasks', { count: tasks.length }), { action: undoAction(undo) });
      return true;
    }
    // copies of deleted tasks still work from the snapshot taken when copying
    const tasks = clip.items.map((x) => live.get(x.id) ?? x);
    const ids = copyTasks(tasks, projectId, { afterId });
    setSelection(scope, ids);
    toast(t('clipboard.pastedTasks', { count: ids.length }), { action: undoAction(() => removeQuietly(ids)) });
    return true;
  }
  const lines = (systemText ?? '').split(/\r?\n/).map(cleanLine).filter(Boolean).slice(0, 100);
  if (!lines.length) {
    if (systemText == null) toast(t('clipboard.pasteBlocked', { key: `${modKey}+V` }));
    return false;
  }
  const ids = createTasks(lines, projectId, { afterId });
  setSelection(scope, ids);
  toast(t('clipboard.pastedTasks', { count: ids.length }), { action: undoAction(() => removeQuietly(ids)) });
  return true;
}

async function removeQuietly(ids) {
  await deleteTasks(ids);
  clearSelection();
}

export function duplicateTasks(tasks) {
  if (!tasks.length) return;
  const projectId = tasks[0].projectId ?? null;
  const ids = copyTasks(tasks, projectId, { afterId: tasks[tasks.length - 1].id });
  setSelection(taskScope(projectId), ids);
  toast(t('clipboard.duplicatedTasks', { count: ids.length }), { action: undoAction(() => removeQuietly(ids)) });
}

export async function removeTasks(tasks) {
  if (!tasks.length) return;
  if (tasks.length > 1) {
    const ok = await confirm({
      title: t('tasks.deleteManyTitle', { count: tasks.length }),
      message: t('tasks.deleteManyMessage'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
  }
  clearSelection();
  try {
    const undo = await deleteTasks(tasks.map((x) => x.id));
    toast(tasks.length > 1 ? t('tasks.deletedMany', { count: tasks.length }) : t('tasks.deleted'), {
      action: undoAction(undo),
    });
  } catch (e) {
    reportError(e, t('errors.deleteTask'));
  }
}

export function setStatus(tasks, status) {
  const changing = tasks.filter((x) => x.status !== status);
  if (!changing.length) return;
  setTasksStatus(changing, status);
  if (changing.length > 1) {
    toast(status === 'done' ? t('tasks.completedMany', { count: changing.length }) : t('tasks.reopenedMany', { count: changing.length }), {
      action: undoAction(() => changing.forEach((x) => setTasksStatus([{ ...x, status }], x.status))),
    });
  }
}

/** Second menu: pick the list the tasks go to. */
export function openMoveMenu(at, tasks) {
  const from = tasks[0]?.projectId ?? null;
  const projects = sortByOrder(getData().projects.filter((p) => p.status === 'active' || p.status === 'paused'));
  const go = (projectId) => {
    const undo = moveTasks(tasks, projectId);
    clearSelection();
    const name = projectId ? getData().projects.find((p) => p.id === projectId)?.name : t('tasks.noProject');
    toast(t('clipboard.movedTo', { count: tasks.length, name: name || t('common.untitled') }), { action: undoAction(undo) });
  };
  openContextMenu(
    at,
    [
      ...projects.map((p) => ({
        label: p.name || t('common.untitled'),
        icon: html`<span className="menu-item__emoji">${p.icon}</span>`,
        disabled: p.id === from,
        onSelect: () => go(p.id),
      })),
      '-',
      { label: t('tasks.noProject'), icon: icon(Inbox), disabled: from === null, onSelect: () => go(null) },
    ],
    { title: t('tasks.moveTo'), touch: at?.pointerType === 'touch' },
  );
}

/**
 * Context menu of a task. When the task is part of a selection, the actions apply to the
 * whole selection; otherwise the task becomes the selection (like a file manager).
 * @param {{ clientX: number, clientY: number, pointerType?: string }} at
 * @param {object} task
 * @param {{ touch?: boolean }} [opts]
 */
export function openTaskMenu(at, task, { touch = false } = {}) {
  const projectId = task.projectId ?? null;
  const scope = taskScope(projectId);
  const sel = getSelection();
  const inSelection = sel.scope === scope && sel.ids.includes(task.id);
  const ids = inSelection ? sel.ids : [task.id];
  if (!inSelection && !touch) setSelection(scope, [task.id], { anchor: task.id });
  const tasks = byIds(ids);
  if (!tasks.length) return;
  const many = tasks.length > 1;
  const allDone = tasks.every((x) => x.status === 'done');
  const clip = getClipboard();
  const canPaste = (clip.kind === 'tasks' && clip.items.length > 0) || !!navigator.clipboard?.readText;
  const last = tasks[tasks.length - 1];
  const point = { clientX: at.clientX, clientY: at.clientY, pointerType: touch ? 'touch' : 'mouse' };

  openContextMenu(
    at,
    [
      !many && { label: t('common.open'), icon: icon(ExternalLink), hint: 'Enter', onSelect: () => openTask(task.id) },
      {
        label: allDone ? (many ? t('tasks.reopenAll') : t('tasks.markPending')) : many ? t('tasks.completeAll') : t('tasks.complete'),
        icon: icon(allDone ? RotateCcw : CheckSquare),
        onSelect: () => setStatus(tasks, allDone ? 'todo' : 'done'),
      },
      '-',
      { label: t('clipboard.cut'), icon: icon(Scissors), hint: `${modKey}+X`, onSelect: () => cutTasks(tasks) },
      { label: t('common.copy'), icon: icon(Copy), hint: `${modKey}+C`, onSelect: () => copyTasksToClipboard(tasks) },
      {
        label: t('clipboard.pasteBelow'),
        icon: icon(ClipboardPaste),
        hint: `${modKey}+V`,
        disabled: !canPaste,
        onSelect: () => pasteTasks(projectId, { afterId: last.id, text: undefined }),
      },
      { label: t('projects.duplicate'), icon: icon(CopyPlus), hint: `${modKey}+D`, onSelect: () => duplicateTasks(tasks) },
      '-',
      { label: `${t('tasks.moveTo')}…`, icon: icon(FolderKanban), onSelect: () => openMoveMenu(point, tasks) },
      touch && {
        label: t('selection.select'),
        icon: icon(SquareDashed),
        onSelect: () => setSelection(scope, inSelection ? sel.ids : [task.id], { anchor: task.id, mode: true }),
      },
      '-',
      {
        label: many ? t('tasks.deleteMany', { count: tasks.length }) : t('common.delete'),
        icon: icon(Trash2),
        hint: t('keys.delete'),
        danger: true,
        onSelect: () => removeTasks(tasks),
      },
    ],
    { title: many ? t('selection.count', { count: tasks.length }) : task.title || t('common.untitled'), touch },
  );
}

/** Actions of the selection bar for selected tasks. */
export function taskBarActions(ids) {
  const tasks = () => byIds(ids);
  const allDone = byIds(ids).every((x) => x.status === 'done');
  return [
    {
      label: allDone ? t('tasks.reopenAll') : t('tasks.completeAll'),
      icon: icon(allDone ? RotateCcw : CheckSquare),
      onSelect: () => {
        setStatus(tasks(), allDone ? 'todo' : 'done');
        clearSelection();
      },
    },
    {
      label: `${t('tasks.moveTo')}…`,
      icon: icon(FolderKanban),
      onSelect: (e) => {
        const r = e?.currentTarget?.getBoundingClientRect?.();
        openMoveMenu(r ? { clientX: r.left, clientY: r.top, pointerType: 'touch' } : { x: innerWidth / 2, y: innerHeight / 2 }, tasks());
      },
    },
    { label: t('common.delete'), icon: icon(Trash2), danger: true, hint: t('keys.delete'), onSelect: () => removeTasks(tasks()) },
    { label: t('clipboard.cut'), icon: icon(Scissors), hint: `${modKey}+X`, onSelect: () => cutTasks(tasks()) },
    { label: t('common.copy'), icon: icon(Copy), hint: `${modKey}+C`, onSelect: () => copyTasksToClipboard(tasks()) },
    { label: t('projects.duplicate'), icon: icon(CopyPlus), hint: `${modKey}+D`, onSelect: () => duplicateTasks(tasks()) },
  ];
}

export { byIds as tasksByIds };
