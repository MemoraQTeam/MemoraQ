import { html, useEffect, useMemo, useState } from '../../../libs/react.js';
import { useSearchParams } from '../../../libs/react-router.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { CalendarDays, ChevronLeft, ChevronRight, Rows3 } from '../../../libs/icons.js';
import { addDaysToKey, isDateKey, startOfWeekKey, todayKey } from '../../core/index.js';
import { useAgendaByDate, useProjectsMap, useSettings, useTasksMap } from '../../data/hooks.js';
import { useData } from '../../data/store.js';
import { useHotkeys } from '../../hooks/useHotkeys.js';
import { addMonthsToKey, monthMatrix, sameMonth, weekDays } from '../../utils/calendar.js';
import { dayMonthLabel, monthLabel } from '../../utils/dates.js';
import { haptic } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Button } from '../../ui/Button.js';
import { Segmented } from '../../ui/misc.js';
import { MonthGrid, WeekGrid } from './CalendarGrids.js';
import { DayPanel } from './DayPanel.js';

const VIEW_KEY = 'mq-agenda-view';

function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'week' ? 'week' : 'month';
  } catch {
    return 'month';
  }
}

/** Month / week calendar with the selected day's panel. The day lives in the URL (`?date=YYYY-MM-DD`). */
export function AgendaPage() {
  const [params, setParams] = useSearchParams();
  const today = todayKey();
  const raw = params.get('date');
  const selected = isDateKey(raw) ? raw : today;
  const { weekStartsOn } = useSettings();
  const [view, setViewState] = useState(readView);
  const [cursor, setCursor] = useState(selected);
  const [dir, setDir] = useState(0);
  const byDate = useAgendaByDate();
  const tasks = useTasksMap();
  const projects = useProjectsMap();
  const ensureAgendaFrom = useData((s) => s.ensureAgendaFrom);

  const setView = (v) => {
    setViewState(v);
    setCursor(selected);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage unavailable */
    }
  };

  const select = (d) => {
    setParams(
      (p) => {
        if (d === today) p.delete('date');
        else p.set('date', d);
        return p;
      },
      { replace: true },
    );
  };

  // keep the shown period on the selected day
  useEffect(() => {
    const inView =
      view === 'month' ? sameMonth(selected, cursor) : startOfWeekKey(selected, weekStartsOn) === startOfWeekKey(cursor, weekStartsOn);
    if (!inView) {
      setDir(selected > cursor ? 1 : -1);
      setCursor(selected);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, view]);

  const days = useMemo(
    () => (view === 'month' ? monthMatrix(cursor, weekStartsOn) : weekDays(cursor, weekStartsOn)),
    [view, cursor, weekStartsOn],
  );

  // load older agenda items when browsing into the past
  useEffect(() => {
    ensureAgendaFrom(days[0]);
  }, [days, ensureAgendaFrom]);

  const shift = (n) => {
    haptic(6);
    setDir(n);
    const next = view === 'month' ? addMonthsToKey(cursor, n) : addDaysToKey(cursor, 7 * n);
    setCursor(next);
    // select the same relative day in the new period
    if (view === 'week') select(addDaysToKey(selected, 7 * n));
    else {
      const targetMonth = next.slice(0, 7);
      const day = Math.min(Number(selected.slice(8)), 28);
      select(targetMonth === today.slice(0, 7) ? today : `${targetMonth}-${String(day).padStart(2, '0')}`);
    }
  };
  const goToday = () => {
    setDir(today > cursor ? 1 : -1);
    setCursor(today);
    select(today);
  };

  useHotkeys({
    ArrowLeft: () => select(addDaysToKey(selected, -1)),
    ArrowRight: () => select(addDaysToKey(selected, 1)),
    ArrowUp: () => select(addDaysToKey(selected, -7)),
    ArrowDown: () => select(addDaysToKey(selected, 7)),
    PageUp: () => shift(-1),
    PageDown: () => shift(1),
    t: goToday,
    m: () => setView('month'),
    w: () => setView('week'),
    n: () => window.dispatchEvent(new CustomEvent('mq:quickadd')),
  });

  const title = view === 'month' ? monthLabel(cursor) : t('agenda.weekOf', { date: dayMonthLabel(days[0]) });
  const gridProps = { days, cursor, selected, today, dir, weekStartsOn, byDate, tasks, projects, onSelect: select, onSwipe: shift };

  return html`
    <div className="page page--xwide">
      <header className="page-header page-header--wrap">
        <div className="grow">
          <h1 className="page-title">${t('nav.agenda')}</h1>
          <div className="agenda-period">
            <${AnimatePresence} mode="popLayout" initial=${false} custom=${dir}>
              <${motion.p}
                key=${title}
                custom=${dir}
                initial=${{ y: dir >= 0 ? 16 : -16, opacity: 0 }}
                animate=${{ y: 0, opacity: 1 }}
                exit=${{ y: dir >= 0 ? -16 : 16, opacity: 0 }}
                transition=${{ type: 'spring', stiffness: 500, damping: 40 }}
                className="agenda-period__label"
              >
                ${title}
              </${motion.p}>
            </${AnimatePresence}>
          </div>
        </div>
        <div className="page-header__controls">
          <${Segmented}
            layoutId="agenda-view"
            className="segmented--block"
            value=${view}
            onChange=${setView}
            options=${[
              { value: 'month', label: html`<${CalendarDays} size=${15} /> ${t('agenda.month')}` },
              { value: 'week', label: html`<${Rows3} size=${15} /> ${t('agenda.week')}` },
            ]}
          />
          <div className="button-group">
            <${Button} variant="ghost" size="icon" onClick=${() => shift(-1)} aria-label=${t('agenda.previous')}>
              <${ChevronLeft} size=${18} />
            </${Button}>
            <${Button} variant="ghost" onClick=${goToday}>${t('dates.today')}</${Button}>
            <${Button} variant="ghost" size="icon" onClick=${() => shift(1)} aria-label=${t('agenda.next')}>
              <${ChevronRight} size=${18} />
            </${Button}>
          </div>
        </div>
      </header>

      <div className="agenda-layout">
        <section>${view === 'month' ? html`<${MonthGrid} ...${gridProps} />` : html`<${WeekGrid} ...${gridProps} />`}</section>
        <aside className="agenda-layout__aside">
          <${DayPanel} date=${selected} />
        </aside>
      </div>
    </div>
  `;
}
