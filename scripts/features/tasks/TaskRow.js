import { html, forwardRef } from '../../../libs/react.js';
import { motion } from '../../../libs/motion.js';
import { CalendarDays, ChevronRight, FileText, GripVertical, Loader } from '../../../libs/icons.js';
import { todayKey } from '../../core/index.js';
import { nextDate } from '../../data/hooks.js';
import { relativeDayLabel } from '../../utils/dates.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { TaskCheck } from '../../ui/TaskCheck.js';
import { TagList } from '../../ui/Tags.js';

/** Task title with an animated strike-through. */
export function TaskTitle({ title, done, className }) {
  return html`
    <span className=${cx('task-title', done && 'is-done', className)}>
      <span className="task-title__text">${title || t('common.untitled')}</span>
      <${motion.span}
        aria-hidden="true"
        className="task-title__strike"
        initial=${false}
        animate=${{ width: done ? '100%' : '0%' }}
        transition=${{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      />
    </span>
  `;
}

/** Next scheduled date. Inverted when overdue, outlined when today. */
export function DateChip({ date, done }) {
  const today = todayKey();
  const overdue = !done && date < today;
  return html`
    <span className=${cx('chip', overdue && 'chip--inverted', !overdue && date === today && 'chip--outline')}>
      <${CalendarDays} size=${11} />
      ${relativeDayLabel(date, today)}
    </span>
  `;
}

/**
 * One task in a list.
 * @param {object} props
 * @param {object} props.task
 * @param {number} [props.index]     position shown in sortable lists
 * @param {string[]} [props.dates]   agenda dates of the task
 * @param {string} [props.status]    overrides task.status (e.g. while the "done" animation plays)
 * @param {() => void} props.onToggle
 * @param {() => void} props.onOpen
 * @param {boolean} [props.overlay]  rendered as the dragged card
 * @param {boolean} [props.draggable]
 * @param {any} [props.leading]
 * @param {any} [props.trailing]
 * @param {any} [props.meta]
 */
export const TaskRow = forwardRef(function TaskRow(
  { task, index, dates, status, onToggle, onOpen, overlay, draggable, leading, trailing, meta, className, ...rest },
  ref,
) {
  const st = status ?? task.status;
  const done = st === 'done';
  const date = done ? null : nextDate(dates);
  const hasMeta = !!(date || task.hasContent || task.tagIds.length || st === 'in_progress' || meta);

  return html`
    <div ref=${ref} ...${rest} onClick=${onOpen} className=${cx('task-row tap', overlay && 'is-overlay', className)}>
      ${draggable &&
      html`
        <span className="task-row__handle" data-drag-handle>
          ${index != null && html`<span className="task-row__index tabular">${index + 1}</span>`}
          <${GripVertical} size=${16} className="task-row__grip" />
        </span>
      `}
      ${leading}
      <span className="task-row__check">
        <${TaskCheck} status=${st} onToggle=${onToggle} />
      </span>
      <div className="task-row__body">
        <div className="task-row__title truncate">
          <${TaskTitle} title=${task.title} done=${done} />
        </div>
        ${hasMeta &&
        html`
          <div className="task-row__meta">
            ${st === 'in_progress' && html`<span className="chip"><${Loader} size=${11} /> ${t('status.in_progress')}</span>`}
            ${date && html`<${DateChip} date=${date} />`}
            ${meta}
            ${task.hasContent &&
            html`
              <span className="task-row__excerpt">
                <${FileText} size=${12} />
                <span className="truncate hide-phone">${task.excerpt}</span>
              </span>
            `}
            <${TagList} ids=${task.tagIds} max=${2} />
          </div>
        `}
      </div>
      ${trailing}
      <${ChevronRight} size=${16} className="task-row__chevron hide-phone" />
    </div>
  `;
});
