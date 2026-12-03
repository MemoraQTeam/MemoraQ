/** Project actions that need a confirmation or an undo toast. */
import { deleteProject, duplicateProject, updateProject } from '../../data/repo.js';
import { getData } from '../../data/store.js';
import { reportError } from '../../utils/errors.js';
import { t } from '../../i18n/index.js';
import { confirm, toast } from '../../ui/uiStore.js';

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
