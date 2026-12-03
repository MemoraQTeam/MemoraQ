import { html } from '../../../libs/react.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { dayOfMonth, sameMonth } from '../../utils/calendar.js';
import { weekdayShort } from '../../utils/dates.js';
import { cx, haptic } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { useIsTouch } from '../../hooks/useMediaQuery.js';
import { TaskCheck } from '../../ui/TaskCheck.js';
import { setTaskStatus } from '../../data/repo.js';
import { openTask } from '../../ui/uiStore.js';

/**
 * @typedef {object} GridProps
 * @property {string[]} days
 * @property {string} cursor          a day inside the shown period
 * @property {string} selected
 * @property {string} today
 * @property {number} dir             slide direction of the last change (-1, 0, 1)
 * @property {0|1} weekStartsOn
 * @property {Map<string, object[]>} byDate   agenda items per day
 * @property {Map<string, object>} tasks
 * @property {Map<string, object>} projects
 * @property {(day: string) => void} onSelect
 * @property {(dir: 1|-1) => void} onSwipe
 */

const slide = {
  enter: (d) => ({ x: d * 48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d) => ({ x: d * -48, opacity: 0 }),
};
const slideTransition = { type: 'spring', stiffness: 420, damping: 38 };

/** Horizontal swipe to change period (touch screens only). */
function useSwipe(onSwipe) {
  const touch = useIsTouch();
  return {
    drag: touch ? 'x' : false,
    dragConstraints: { left: 0, right: 0 },
    dragElastic: 0.18,
    dragDirectionLock: true,
    onDragEnd: (_, info) => {
      if (info.offset.x < -60 || info.velocity.x < -500) onSwipe(1);
      else if (info.offset.x > 60 || info.velocity.x > 500) onSwipe(-1);
    },
  };
}

/** Agenda items of a day joined with their task (items whose task is gone are skipped). */
const rowsFor = (p, day) =>
  (p.byDate.get(day) ?? []).map((item) => ({ item, task: p.tasks.get(item.taskId) })).filter((r) => r.task);

function Weekdays({ weekStartsOn }) {
  return html`<div className="cal-weekdays">${weekdayShort(weekStartsOn).map((d, i) => html`<div key=${i}>${d}</div>`)}</div>`;
}

function DayNumber({ day, selected, today, layoutId }) {
  return html`
    <span className=${cx('day-number', selected && 'is-selected', today && 'is-today')}>
      ${selected &&
      html`<${motion.span} layoutId=${layoutId} className="day-number__bg" transition=${{ type: 'spring', stiffness: 520, damping: 34 }} />`}
      <span className="day-number__text">${dayOfMonth(day)}</span>
    </span>
  `;
}

/** Small dots for phones: filled = pending, outlined = done. */
function Dots({ rows }) {
  return html`
    <div className="cal-dots">
      ${rows.slice(0, 3).map(({ item, task }) => html`<span key=${item.id} className=${cx('cal-dot', task.status === 'done' && 'is-done')} />`)}
    </div>
  `;
}

/** @param {GridProps} p */
export function MonthGrid(p) {
  const swipe = useSwipe(p.onSwipe);
  return html`
    <div className="month">
      <${Weekdays} weekStartsOn=${p.weekStartsOn} />
      <div className="month__viewport">
        <${AnimatePresence} mode="popLayout" initial=${false} custom=${p.dir}>
          <${motion.div}
            key=${p.cursor.slice(0, 7)}
            custom=${p.dir}
            variants=${slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition=${slideTransition}
            ...${swipe}
            className="month__grid"
          >
            ${p.days.map((d) => {
              const rows = rowsFor(p, d);
              const isSel = d === p.selected;
              const doneCount = rows.filter((r) => r.task.status === 'done').length;
              return html`
                <${motion.button}
                  key=${d}
                  type="button"
                  whileTap=${{ scale: 0.94 }}
                  onClick=${() => {
                    haptic(4);
                    p.onSelect(d);
                  }}
                  className=${cx('month__day tap', !sameMonth(d, p.cursor) && 'is-outside', isSel && 'is-selected')}
                >
                  <div className="month__day-head">
                    <${DayNumber} day=${d} selected=${isSel} today=${d === p.today} layoutId="month-sel" />
                    ${rows.length > 0 && html`<span className="month__count tabular">${doneCount}/${rows.length}</span>`}
                  </div>
                  <${Dots} rows=${rows} />
                  <div className="month__items">
                    ${rows.slice(0, 3).map(({ item, task }) => {
                      const proj = task.projectId ? p.projects.get(task.projectId) : undefined;
                      return html`
                        <span key=${item.id} className=${cx('month__item', task.status === 'done' && 'is-done')}>
                          ${item.time && html`<span className="month__time tabular">${item.time}</span>`}
                          ${proj && html`<span className="shrink-0">${proj.icon}</span>`}
                          <span className="truncate">${task.title}</span>
                        </span>
                      `;
                    })}
                    ${rows.length > 3 && html`<span className="month__more">${t('agenda.more', { count: rows.length - 3 })}</span>`}
                  </div>
                </${motion.button}>
              `;
            })}
          </${motion.div}>
        </${AnimatePresence}>
      </div>
    </div>
  `;
}

/** @param {GridProps} p */
export function WeekGrid(p) {
  const swipe = useSwipe(p.onSwipe);
  const letters = weekdayShort(p.weekStartsOn);
  return html`
    <div className="week">
      <${AnimatePresence} mode="popLayout" initial=${false} custom=${p.dir}>
        <${motion.div}
          key=${p.days[0]}
          custom=${p.dir}
          variants=${slide}
          initial="enter"
          animate="center"
          exit="exit"
          transition=${slideTransition}
          ...${swipe}
          className="week__grid"
        >
          ${p.days.map((d, idx) => {
            const rows = rowsFor(p, d);
            const isSel = d === p.selected;
            return html`
              <div key=${d} onClick=${() => p.onSelect(d)} className=${cx('week__day tap', isSel && 'is-selected')}>
                <div className="week__day-head">
                  <span className="week__weekday">${letters[idx]}</span>
                  <${DayNumber} day=${d} selected=${isSel} today=${d === p.today} layoutId="week-sel" />
                </div>
                <${Dots} rows=${rows} />
                <div className="week__items">
                  ${rows.map(({ item, task }) => {
                    const proj = task.projectId ? p.projects.get(task.projectId) : undefined;
                    return html`
                      <div
                        key=${item.id}
                        onClick=${(e) => {
                          e.stopPropagation();
                          openTask(task.id);
                        }}
                        className="week__item"
                      >
                        <${TaskCheck}
                          size=${14}
                          status=${task.status}
                          onToggle=${() => setTaskStatus(task, task.status === 'done' ? 'todo' : 'done')}
                        />
                        <span className="grow">
                          <span className=${cx('week__title line-clamp-2', task.status === 'done' && 'is-done')}>${task.title}</span>
                          ${(item.time || proj) &&
                          html`
                            <span className="week__meta">
                              ${item.time && html`<b className="tabular">${item.time}</b>`}
                              ${proj && html`<span className="truncate">${proj.icon} ${proj.name}</span>`}
                            </span>
                          `}
                        </span>
                      </div>
                    `;
                  })}
                  ${!rows.length && d === p.today && html`<span className="week__free">${t('agenda.freeToday')}</span>`}
                </div>
              </div>
            `;
          })}
        </${motion.div}>
      </${AnimatePresence}>
    </div>
  `;
}
