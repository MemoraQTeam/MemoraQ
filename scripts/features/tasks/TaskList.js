import { html, useEffect, useRef, useState } from '../../../libs/react.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { ChevronDown, MoreHorizontal, Trash2 } from '../../../libs/icons.js';
import { useScheduleByTask, useTaskList } from '../../data/hooks.js';
import { createTask, deleteTask, moveTaskToIndex, setTaskStatus } from '../../data/repo.js';
import { getData } from '../../data/store.js';
import { reportError } from '../../utils/errors.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Popover } from '../../ui/Popover.js';
import { MenuItem } from '../../ui/Menu.js';
import { EmptyState } from '../../ui/misc.js';
import { celebrate, confirm, openNewTask, openTask, toast } from '../../ui/uiStore.js';
import { SortableList } from './SortableList.js';
import { TaskRow } from './TaskRow.js';
import { QuickAdd } from './QuickAdd.js';

const SHOW_DONE_KEY = 'mq-show-done';

/** Delays the switch to "done" so the check animation plays before the row moves. */
export function useCompleting() {
  const [completing, setCompleting] = useState({});
  const timers = useRef({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const without = (id) => (c) => {
    const { [id]: _, ...rest } = c;
    return rest;
  };

  const toggle = (task, onAllDone) => {
    if (task.status === 'done') {
      setTaskStatus(task, 'todo');
      return;
    }
    if (completing[task.id]) {
      // second tap while animating: cancel
      clearTimeout(timers.current[task.id]);
      setCompleting(without(task.id));
      return;
    }
    setCompleting((c) => ({ ...c, [task.id]: true }));
    timers.current[task.id] = window.setTimeout(() => {
      setTaskStatus(task, 'done');
      setCompleting(without(task.id));
      onAllDone?.();
    }, 700);
  };
  return { completing, toggle };
}

function readShowDone() {
  try {
    return localStorage.getItem(SHOW_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

/** The TO-DO list of a project (or of the inbox when projectId is null). */
export function TaskList({ projectId }) {
  const { pending, done } = useTaskList(projectId);
  const schedule = useScheduleByTask();
  const { completing, toggle } = useCompleting();
  const [showDone, setShowDone] = useState(readShowDone);

  const checkAllDone = () => {
    const left = getData().tasks.filter((task) => task.projectId === projectId && task.status !== 'done').length;
    if (left === 0 && pending.length + done.length >= 2) {
      celebrate();
      toast(t('tasks.allDoneToast'), { tone: 'success' });
    }
  };

  const clearDone = async () => {
    const ok = await confirm({
      title: t('tasks.clearDoneTitle', { count: done.length }),
      message: t('tasks.clearDoneMessage'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await Promise.all(done.map((task) => deleteTask(task.id)));
      toast(t('tasks.clearDoneToast'));
    } catch (e) {
      reportError(e, t('errors.delete'));
    }
  };

  const toggleShowDone = () => {
    setShowDone((v) => {
      try {
        localStorage.setItem(SHOW_DONE_KEY, v ? '0' : '1');
      } catch {
        /* storage unavailable */
      }
      return !v;
    });
  };

  const row = (task, i, overlay = false) => html`
    <${TaskRow}
      task=${task}
      index=${i}
      draggable
      overlay=${overlay}
      dates=${schedule.get(task.id)}
      status=${completing[task.id] ? 'done' : undefined}
      onToggle=${() => toggle(task, checkAllDone)}
      onOpen=${() => openTask(task.id)}
    />
  `;

  return html`
    <div className="task-list">
      ${pending.length
        ? html`
            <${SortableList}
              items=${pending}
              onMove=${(task, to, list) => moveTaskToIndex(task, to, list)}
              renderItem=${(task, i) => row(task, i)}
              renderOverlay=${(task, i) => row(task, i, true)}
            />
          `
        : html`
            <${EmptyState}
              icon=${done.length ? '✨' : '📝'}
              title=${done.length ? t('tasks.allDoneTitle') : t('tasks.emptyTitle')}
              description=${done.length ? t('tasks.allDoneText') : t('tasks.emptyText')}
            />
          `}

      <${QuickAdd}
        className="task-list__add"
        onAdd=${(title) => createTask({ title, projectId, position: 'bottom' })}
        onExpand=${(title) => openNewTask({ projectId, title })}
      />
      ${pending.length > 1 && html`<p className="task-list__hint">${t('tasks.dragHint')}</p>`}

      ${done.length > 0 &&
      html`
        <section className="task-list__done">
          <div className="row row--between">
            <button type="button" onClick=${toggleShowDone} className="disclosure">
              <${motion.span} animate=${{ rotate: showDone ? 0 : -90 }} className="center">
                <${ChevronDown} size=${16} />
              </${motion.span}>
              ${t('tasks.completed')}
              <span className="count-pill tabular">${done.length}</span>
            </button>
            <${Popover}
              placement="bottom-end"
              title=${t('tasks.completed')}
              trigger=${(p, open) => html`
                <button ...${p} type="button" className=${cx('icon-btn icon-btn--sm', open && 'is-active')} aria-label=${t('tasks.completedOptions')}>
                  <${MoreHorizontal} size=${16} />
                </button>
              `}
            >
              ${(close) => html`
                <div className="menu">
                  <${MenuItem}
                    danger
                    icon=${html`<${Trash2} size=${16} />`}
                    onSelect=${() => {
                      close();
                      void clearDone();
                    }}
                  >
                    ${t('tasks.clearDone')}
                  </${MenuItem}>
                </div>
              `}
            </${Popover}>
          </div>
          <${AnimatePresence} initial=${false}>
            ${showDone &&
            html`
              <${motion.div}
                initial=${{ height: 0, opacity: 0 }}
                animate=${{ height: 'auto', opacity: 1 }}
                exit=${{ height: 0, opacity: 0 }}
                className="clip"
              >
                <${AnimatePresence} initial=${false}>
                  ${done.map(
                    (task) => html`
                      <${motion.div}
                        key=${task.id}
                        initial=${{ opacity: 0, height: 0 }}
                        animate=${{ opacity: 1, height: 'auto' }}
                        exit=${{ opacity: 0, height: 0 }}
                      >
                        <${TaskRow} task=${task} onToggle=${() => toggle(task)} onOpen=${() => openTask(task.id)} />
                      </${motion.div}>
                    `,
                  )}
                </${AnimatePresence}>
              </${motion.div}>
            `}
          </${AnimatePresence}>
        </section>
      `}
    </div>
  `;
}
