/** Project actions that need a confirmation or an undo toast. */
import { html } from '../../../libs/react.js';
import { Archive, ArchiveRestore, Copy, ExternalLink, Pencil, Trash2 } from '../../../libs/icons.js';
import { deleteProject, duplicateProject, updateProject } from '../../data/repo.js';
import { getData } from '../../data/store.js';
import { reportError } from '../../utils/errors.js';
import { modKey } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { confirm, openEditProject, toast } from '../../ui/uiStore.js';
import { openContextMenu } from '../../ui/ContextMenu.js';
import { getClipboard, putOnClipboard, usesAppClipboard } from '../../ui/clipboard.js';
import { clearSelection, getSelection, setSelection } from '../../ui/selection.js';
import { ClipboardPaste, CopyPlus, SquareDashed } from '../../ui/extraIcons.js';

/**
 * Asks for confirmation, deletes the project (with its tasks and page) and offers undo.
 * @param {object} project
 * @param {() => void} [after] runs right after confirming (e.g. navigate away)
 * @returns {Promise<boolean>} whether it was deleted
 */
export async function confirmDeleteProject(project, after) {
  const count = getData().tasks.filter((task) => task.projectId === project.id).length;
  const ok = await confirm({
    title: t('projects.deleteTitle', { name: project.name }),
    message: count ? t('projects.deleteMessageTasks', { count }) : t('projects.deleteMessage'),
    confirmLabel: t('common.delete'),
    danger: true,
  });
  if (!ok) return false;
  after?.();
  try {
    const undo = await deleteProject(project.id);
    toast(t('projects.deleted', { name: project.name }), {
      action: { label: t('common.undo'), onClick: () => undo().catch((e) => reportError(e, t('errors.restore'))) },
    });
  } catch (e) {
    reportError(e, t('errors.deleteProject'));
  }
  return true;
}

export function toggleArchive(project) {
  const archived = project.status === 'archived';
  updateProject(project.id, { status: archived ? 'active' : 'archived' });
  toast(archived ? t('projects.restored') : t('projects.archived'), {
    action: { label: t('common.undo'), onClick: () => updateProject(project.id, { status: project.status }) },
  });
}

/** @returns {string} id of the copy */
export function duplicate(project) {
  const id = duplicateProject(project);
  toast(t('projects.duplicated'), { tone: 'success' });
  return id;
}

/* ───────────── Several projects (selection, context menu, clipboard) ───────────── */

export const PROJECTS_SCOPE = 'projects';

const projectsByIds = (ids) => {
  const map = new Map(getData().projects.map((p) => [p.id, p]));
  return ids.map((id) => map.get(id)).filter(Boolean);
};
export { projectsByIds };

const undoAction = (fn) => ({
  label: t('common.undo'),
  onClick: () => Promise.resolve(fn()).catch((e) => reportError(e, t('errors.restore'))),
});

export function copyProjects(projects) {
  void putOnClipboard('projects', projects, { text: projects.map((p) => `${p.icon} ${p.name}`.trim()).join('\n') });
  toast(t('clipboard.copiedProjects', { count: projects.length }));
}

/** Pasting copied projects makes a copy of each one (with its tasks and page). */
export function pasteProjects(text) {
  if (!usesAppClipboard('projects', text)) return false;
  const live = new Map(getData().projects.map((p) => [p.id, p]));
  const sources = getClipboard().items.map((p) => live.get(p.id)).filter(Boolean);
  if (!sources.length) return false;
  duplicateMany(sources);
  return true;
}

export function duplicateMany(projects) {
  const ids = projects.map((p) => duplicateProject(p));
  setSelection(PROJECTS_SCOPE, ids);
  toast(t('clipboard.duplicatedProjects', { count: ids.length }), { tone: 'success' });
  return ids;
}

export function archiveMany(projects, archive) {
  const changing = projects.filter((p) => (p.status === 'archived') !== archive);
  if (!changing.length) return;
  changing.forEach((p) => updateProject(p.id, { status: archive ? 'archived' : 'active' }));
  clearSelection();
  toast(archive ? t('projects.archivedMany', { count: changing.length }) : t('projects.restoredMany', { count: changing.length }), {
    action: undoAction(() => changing.forEach((p) => updateProject(p.id, { status: p.status }))),
  });
}

export async function deleteMany(projects) {
  if (projects.length === 1) {
    const ok = await confirmDeleteProject(projects[0]);
    if (ok) clearSelection();
    return;
  }
  const ok = await confirm({
    title: t('projects.deleteManyTitle', { count: projects.length }),
    message: t('projects.deleteManyMessage'),
    confirmLabel: t('common.delete'),
    danger: true,
  });
  if (!ok) return;
  clearSelection();
  try {
    const undos = await Promise.all(projects.map((p) => deleteProject(p.id)));
    toast(t('projects.deletedMany', { count: projects.length }), {
      action: undoAction(() => Promise.all(undos.map((u) => u()))),
    });
  } catch (e) {
    reportError(e, t('errors.deleteProject'));
  }
}

/**
 * Context menu of a project card. Acts on the whole selection when the card is part of it.
 * @param {{ clientX: number, clientY: number, pointerType?: string }} at
 * @param {object} project
 * @param {(path: string) => void} navigate
 * @param {{ touch?: boolean }} [opts]
 */
export function openProjectMenu(at, project, navigate, { touch = false } = {}) {
  const sel = getSelection();
  const inSelection = sel.scope === PROJECTS_SCOPE && sel.ids.includes(project.id);
  if (!inSelection && !touch) setSelection(PROJECTS_SCOPE, [project.id], { anchor: project.id });
  const projects = inSelection ? projectsByIds(sel.ids) : [project];
  const many = projects.length > 1;
  const allArchived = projects.every((p) => p.status === 'archived');
  const ic = (C) => html`<${C} size=${16} />`;
  openContextMenu(
    at,
    [
      !many && { label: t('common.open'), icon: ic(ExternalLink), hint: 'Enter', onSelect: () => navigate(`/projects/${project.id}`) },
      !many && { label: t('projects.editDetails'), icon: ic(Pencil), onSelect: () => openEditProject(project.id) },
      '-',
      { label: t('common.copy'), icon: ic(Copy), hint: `${modKey}+C`, onSelect: () => copyProjects(projects) },
      {
        label: t('clipboard.paste'),
        icon: ic(ClipboardPaste),
        hint: `${modKey}+V`,
        disabled: getClipboard().kind !== 'projects',
        onSelect: () => pasteProjects(null),
      },
      { label: t('projects.duplicate'), icon: ic(CopyPlus), hint: `${modKey}+D`, onSelect: () => duplicateMany(projects) },
      '-',
      {
        label: allArchived ? t('projects.unarchive') : t('projects.archive'),
        icon: ic(allArchived ? ArchiveRestore : Archive),
        onSelect: () => archiveMany(projects, !allArchived),
      },
      touch && {
        label: t('selection.select'),
        icon: ic(SquareDashed),
        onSelect: () => setSelection(PROJECTS_SCOPE, inSelection ? sel.ids : [project.id], { anchor: project.id, mode: true }),
      },
      '-',
      {
        label: many ? t('projects.deleteMany', { count: projects.length }) : t('common.delete'),
        icon: ic(Trash2),
        hint: t('keys.delete'),
        danger: true,
        onSelect: () => deleteMany(projects),
      },
    ],
    { title: many ? t('selection.count', { count: projects.length }) : `${project.icon} ${project.name || t('common.untitled')}`, touch },
  );
}

/** Actions of the selection bar for selected projects. */
export function projectBarActions(ids) {
  const list = () => projectsByIds(ids);
  const allArchived = list().every((p) => p.status === 'archived');
  const ic = (C) => html`<${C} size=${16} />`;
  return [
    {
      label: allArchived ? t('projects.unarchive') : t('projects.archive'),
      icon: ic(allArchived ? ArchiveRestore : Archive),
      onSelect: () => archiveMany(list(), !allArchived),
    },
    { label: t('projects.duplicate'), icon: ic(CopyPlus), hint: `${modKey}+D`, onSelect: () => duplicateMany(list()) },
    { label: t('common.delete'), icon: ic(Trash2), danger: true, hint: t('keys.delete'), onSelect: () => deleteMany(list()) },
    { label: t('common.copy'), icon: ic(Copy), hint: `${modKey}+C`, onSelect: () => copyProjects(list()) },
  ];
}
