import { html, useMemo, useState } from '../../../libs/react.js';
import { motion } from '../../../libs/motion.js';
import { CalendarClock, CalendarX2, Clock, ExternalLink, Link2, MoreHorizontal, Trash2 } from '../../../libs/icons.js';
import { addDaysToKey, todayKey } from '../../core/index.js';
import { useAgendaByDate, useProjectsMap, useScheduleByTask, useTasksMap } from '../../data/hooks.js';
import {
  addGenericTaskToDay,
  deleteTask,
  moveAgendaItem,
  moveAgendaItemToIndex,
  unschedule,
  updateAgendaItem,
} from '../../data/repo.js';
import { getData } from '../../data/store.js';
import { longDayLabel, relativeDayLabel } from '../../utils/dates.js';
import { reportError } from '../../utils/errors.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Button } from '../../ui/Button.js';
import { Popover } from '../../ui/Popover.js';
import { MenuItem, MenuSeparator } from '../../ui/Menu.js';
import { MiniCalendar } from '../../ui/MiniCalendar.js';
import { EmptyState, ProgressRing } from '../../ui/misc.js';
import { celebrate, openNewTask, openTask, toast } from '../../ui/uiStore.js';
import { SortableList } from '../tasks/SortableList.js';
import { TaskRow } from '../tasks/TaskRow.js';
import { QuickAdd } from '../tasks/QuickAdd.js';
import { useCompleting } from '../tasks/TaskList.js';
import { AttachTaskDialog } from './AttachTaskDialog.js';

const TIME_PREFIX = /^(\d{1,2})[:.h](\d{2})\s+(.+)$/i;

/** "15:30 Call Ana" → { title: 'Call Ana', time: '15:30' } */
export function parseTimedTitle(input) {
  const m = TIME_PREFIX.exec(input.trim());
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 24 && min < 60) return { title: m[3].trim(), time: `${String(h).padStart(2, '0')}:${m[2]}` };
  }
  return { title: input.trim(), time: null };
}

/** Small caption above the date: "Today", "Tomorrow", "Yesterday" or "Day". */
function dayCaption(date, today) {
  const near = [today, addDaysToKey(today, 1), addDaysToKey(today, -1)];
  return near.includes(date) ? relativeDayLabel(date, today) : t('agenda.day');
}

/** To-dos of one day: reorderable, with times, quick add and "attach a project task". */
export function DayPanel({ date }) {
  const byDate = useAgendaByDate();
  const tasks = useTasksMap();
  const projects = useProjectsMap();
  const schedule = useScheduleByTask();
  const { completing, toggle } = useCompleting();
  const [attachOpen, setAttachOpen] = useState(false);
  const today = todayKey();

  const rows = useMemo(
    () =>
      (byDate.get(date) ?? []).map((item) => ({ id: item.id, item, task: tasks.get(item.taskId) })).filter((r) => r.task),
    [byDate, tasks, date],
  );
  const done = rows.filter((r) => r.task.status === 'done' || completing[r.task.id]).length;

  const checkDay = () => {
    const { agenda, tasks: all } = getData();
    const dayItems = agenda.filter((a) => a.date === date);
    const allDone = dayItems.length >= 2 && dayItems.every((a) => all.find((task) => task.id === a.taskId)?.status === 'done');
    if (allDone) {
      celebrate();
      toast(date === today ? t('agenda.dayDoneToday') : t('agenda.dayDone'), { tone: 'success' });
    }
  };

  const row = (r, overlay = false) => {
    const proj = r.task.projectId ? projects.get(r.task.projectId) : undefined;
    return html`
      <${TaskRow}
        task=${r.task}
        overlay=${overlay}
        status=${completing[r.task.id] ? 'done' : undefined}
        onToggle=${() => toggle(r.task, checkDay)}
        onOpen=${() => openTask(r.task.id)}
        leading=${r.item.time ? html`<span className="task-row__time tabular">${r.item.time}</span>` : null}
        meta=${proj
          ? html`
              <span className="chip chip--project">
                <span>${proj.icon}</span>
                <span className="truncate">${proj.name}</span>
              </span>
            `
          : null}
        trailing=${!overlay && html`<${ItemMenu} item=${r.item} task=${r.task} scheduledCount=${schedule.get(r.task.id)?.length ?? 1} />`}
      />
    `;
  };

  return html`
    <section className="day-panel">
      <header className="day-panel__header">
        <div className="grow">
          <${motion.div} key=${date} initial=${{ opacity: 0, y: 6 }} animate=${{ opacity: 1, y: 0 }}>
            <div className="eyebrow">${dayCaption(date, today)}</div>
            <h2 className="day-panel__title truncate">${longDayLabel(date)}</h2>
          </${motion.div}>
          <p className="text-sm muted">${rows.length ? t('agenda.doneOf', { done, total: rows.length }) : t('agenda.nothingPending')}</p>
        </div>
        ${rows.length > 0 &&
        html`
          <div className="day-panel__ring">
            <${ProgressRing} value=${done / rows.length} size=${44} stroke=${3.5} />
            <span className="day-panel__percent tabular">${Math.round((done / rows.length) * 100)}%</span>
          </div>
        `}
      </header>

      ${rows.length
        ? html`
            <div className="day-panel__list">
              <${SortableList}
                items=${rows}
                onMove=${(r, to, list) =>
                  moveAgendaItemToIndex(
                    r.item,
                    to,
                    list.map((x) => x.item),
                  )}
                renderItem=${(r) => row(r)}
                renderOverlay=${(r) => row(r, true)}
              />
            </div>
          `
        : html`<${EmptyState} className="empty-state--compact" icon="☀️" title=${t('agenda.emptyTitle')} description=${t('agenda.emptyText')} />`}

      <${QuickAdd}
        className="day-panel__add"
        placeholder=${t('agenda.addPlaceholder')}
        onAdd=${(input) => {
          const { title, time } = parseTimedTitle(input);
          if (title) addGenericTaskToDay(date, title, time);
        }}
        onExpand=${(title) => openNewTask({ dates: [date], projectId: null, title })}
      />
      <${Button} variant="ghost" size="md" className="btn--block muted" icon=${html`<${Link2} size=${16} />`} onClick=${() => setAttachOpen(true)}>
        ${t('agenda.attachTask')}
      </${Button}>
      <${AttachTaskDialog} date=${date} open=${attachOpen} onClose=${() => setAttachOpen(false)} />
    </section>
  `;
}

/** "⋯" menu of an agenda item: open, set time, move to another day, remove. */
function ItemMenu({ item, task, scheduledCount }) {
  const [mode, setMode] = useState('menu'); // menu | time | move
  const [time, setTime] = useState(item.time ?? '');
  // a task without project that only lives on this day is deleted instead of unscheduled
  const deletes = !task.projectId && scheduledCount <= 1;

  const withUndo = async (run, doneMessage, errorMessage) => {
    try {
      const undo = await run();
      toast(doneMessage, { action: { label: t('common.undo'), onClick: () => undo().catch((e) => reportError(e)) } });
    } catch (e) {
      reportError(e, errorMessage);
    }
  };

  const title = mode === 'move' ? t('agenda.moveTo') : mode === 'time' ? t('agenda.time') : task.title;

  return html`
    <${Popover}
      placement="bottom-end"
      title=${title}
      onOpenChange=${(o) => {
        if (o) {
          setMode('menu');
          setTime(item.time ?? '');
        }
      }}
      trigger=${(p, open) => html`
        <button
          ...${p}
          type="button"
          onPointerDown=${(e) => e.stopPropagation()}
          className=${cx('icon-btn', open && 'is-active')}
          aria-label=${t('common.options')}
        >
          <${MoreHorizontal} size=${17} />
        </button>
      `}
    >
      ${(close) =>
        mode === 'move'
          ? html`
              <${MiniCalendar}
                selected=${[item.date]}
                onSelect=${(d) => {
                  moveAgendaItem(item, d);
                  toast(t('agenda.movedTo', { day: relativeDayLabel(d).toLowerCase() }));
                  close();
                }}
              />
            `
          : mode === 'time'
            ? html`
                <form
                  className="time-form"
                  onSubmit=${(e) => {
                    e.preventDefault();
                    updateAgendaItem(item, { time: time || null });
                    close();
                  }}
                >
                  <input type="time" autoFocus value=${time} onChange=${(e) => setTime(e.target.value)} className="input" />
                  <div className="row">
                    ${item.time &&
                    html`
                      <${Button}
                        variant="ghost"
                        className="grow"
                        onClick=${() => {
                          updateAgendaItem(item, { time: null });
                          close();
                        }}
                      >
                        ${t('common.remove')}
                      </${Button}>
                    `}
                    <${Button} variant="primary" type="submit" className="grow">${t('common.save')}</${Button}>
                  </div>
                </form>
              `
            : html`
                <div className="menu menu--wide">
                  <${MenuItem}
                    icon=${html`<${ExternalLink} size=${16} />`}
                    onSelect=${() => {
                      close();
                      openTask(task.id);
                    }}
                  >
                    ${t('agenda.openTask')}
                  </${MenuItem}>
                  <${MenuItem} icon=${html`<${Clock} size=${16} />`} hint=${item.time ?? undefined} onSelect=${() => setMode('time')}>
                    ${item.time ? t('agenda.changeTime') : t('agenda.setTime')}
                  </${MenuItem}>
                  <${MenuItem} icon=${html`<${CalendarClock} size=${16} />`} onSelect=${() => setMode('move')}>
                    ${t('agenda.moveToAnotherDay')}
                  </${MenuItem}>
                  <${MenuSeparator} />
                  ${deletes
                    ? html`
                        <${MenuItem}
                          danger
                          icon=${html`<${Trash2} size=${16} />`}
                          onSelect=${() => {
                            close();
                            void withUndo(() => deleteTask(task.id), t('agenda.todoDeleted'), t('errors.delete'));
                          }}
                        >
                          ${t('agenda.deleteTodo')}
                        </${MenuItem}>
                      `
                    : html`
                        <${MenuItem}
                          icon=${html`<${CalendarX2} size=${16} />`}
                          onSelect=${() => {
                            close();
                            void withUndo(() => unschedule(item), t('agenda.removedFromDay'), t('errors.remove'));
                          }}
                        >
                          ${t('agenda.removeFromDay')}
                        </${MenuItem}>
                      `}
                </div>
              `}
    </${Popover}>
  `;
}
