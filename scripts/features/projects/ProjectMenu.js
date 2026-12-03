import { html } from '../../../libs/react.js';
import { motion } from '../../../libs/motion.js';
import { Archive, ArchiveRestore, Copy, MoreHorizontal, Pencil, Trash2 } from '../../../libs/icons.js';
import { useNavigate } from '../../../libs/react-router.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Popover } from '../../ui/Popover.js';
import { MenuItem, MenuSeparator } from '../../ui/Menu.js';
import { openEditProject } from '../../ui/uiStore.js';
import { confirmDeleteProject, duplicate, toggleArchive } from './actions.js';

/** "⋯" menu of a project: edit, duplicate, archive, delete. */
export function ProjectMenu({ project, onDeleted, className }) {
  const navigate = useNavigate();
  const archived = project.status === 'archived';
  return html`
    <${Popover}
      title=${project.name}
      placement="bottom-end"
      trigger=${(p, open) => html`
        <${motion.button}
          ...${p}
          type="button"
          whileTap=${{ scale: 0.85 }}
          onPointerDown=${(e) => e.stopPropagation()}
          className=${cx('icon-btn icon-btn--sm', open && 'is-active', className)}
          aria-label=${t('projects.options')}
        >
          <${MoreHorizontal} size=${18} />
        </${motion.button}>
      `}
    >
      ${(close) => html`
        <div className="menu menu--wide">
          <${MenuItem}
            icon=${html`<${Pencil} size=${16} />`}
            onSelect=${() => {
              close();
              openEditProject(project.id);
            }}
          >
            ${t('projects.editDetails')}
          </${MenuItem}>
          <${MenuItem}
            icon=${html`<${Copy} size=${16} />`}
            onSelect=${() => {
              close();
              navigate(`/projects/${duplicate(project)}`);
            }}
          >
            ${t('projects.duplicate')}
          </${MenuItem}>
          <${MenuItem}
            icon=${archived ? html`<${ArchiveRestore} size=${16} />` : html`<${Archive} size=${16} />`}
            onSelect=${() => {
              close();
              toggleArchive(project);
            }}
          >
            ${archived ? t('projects.unarchive') : t('projects.archive')}
          </${MenuItem}>
          <${MenuSeparator} />
          <${MenuItem}
            danger
            icon=${html`<${Trash2} size=${16} />`}
            onSelect=${() => {
              close();
              void confirmDeleteProject(project, onDeleted);
            }}
          >
            ${t('common.delete')}
          </${MenuItem}>
        </div>
      `}
    </${Popover}>
  `;
}
