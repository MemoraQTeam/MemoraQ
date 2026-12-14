import { html, useRef } from '../../../libs/react.js';
import { motion } from '../../../libs/motion.js';
import { MoreHorizontal } from '../../../libs/icons.js';
import { useNavigate } from '../../../libs/react-router.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { closeContextMenu, fromTouch, useContextMenuAnchor, useContextTrigger } from '../../ui/ContextMenu.js';
import { openProjectMenu } from './actions.js';

/**
 * "⋯" button of a project. A tap, a click, a right click or a long press opens the project's
 * options menu below it (a sheet on phones).
 * @param {{ project: object, onDeleted?: () => void, className?: string, inPage?: boolean }} props
 *   inPage: the button sits on the project's own page
 */
export function ProjectMenu({ project, onDeleted, className, inPage = false }) {
  const navigate = useNavigate();
  const ref = useRef(null);
  const open = useContextMenuAnchor(ref);
  const show = (e) =>
    openProjectMenu(null, project, navigate, { anchor: ref.current, inPage, onDeleted, touch: fromTouch(e) });
  const trigger = useContextTrigger(show);
  return html`
    <${motion.button}
      ref=${ref}
      type="button"
      whileTap=${{ scale: 0.85 }}
      ...${trigger}
      onPointerDown=${(e) => {
        // a press here belongs to the button, not to the card (selection, drag, long press)
        e.stopPropagation();
      }}
      onTouchStart=${(e) => {
        e.stopPropagation();
        trigger.onTouchStart(e);
      }}
      onClick=${(e) => {
        e.stopPropagation();
        if (open) closeContextMenu();
        else show(e);
      }}
      onKeyDown=${(e) => e.key === 'Enter' && e.stopPropagation()}
      className=${cx('icon-btn icon-btn--sm', open && 'is-active', className)}
      aria-label=${t('projects.options')}
      aria-haspopup="menu"
      aria-expanded=${open}
    >
      <${MoreHorizontal} size=${18} />
    </${motion.button}>
  `;
}
