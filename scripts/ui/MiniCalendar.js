import { html, useState } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { ChevronLeft, ChevronRight } from '../../libs/icons.js';
import { todayKey } from '../core/index.js';
import { addMonthsToKey, dayOfMonth, monthMatrix, sameMonth } from '../utils/calendar.js';
import { monthLabel, weekdayShort } from '../utils/dates.js';
import { useSettings } from '../data/hooks.js';
import { cx, haptic } from '../utils/utils.js';
import { t } from '../i18n/index.js';

/** Compact calendar to pick one or more dates. */
export function MiniCalendar({ selected, onSelect, initialMonth }) {
  const { weekStartsOn } = useSettings();
  const today = todayKey();
  const [month, setMonth] = useState(initialMonth ?? selected[0] ?? today);
  const [dir, setDir] = useState(0);
  const days = monthMatrix(month, weekStartsOn);
  const go = (n) => {
    setDir(n);
    setMonth((m) => addMonthsToKey(m, n));
  };

  return html`
    <div className="mini-cal">
      <div className="mini-cal__header">
        <button type="button" onClick=${() => go(-1)} className="icon-btn" aria-label=${t('calendar.prevMonth')}>
          <${ChevronLeft} size=${18} />
        </button>
        <div className="mini-cal__month">${monthLabel(month)}</div>
        <button type="button" onClick=${() => go(1)} className="icon-btn" aria-label=${t('calendar.nextMonth')}>
          <${ChevronRight} size=${18} />
        </button>
      </div>
      <div className="mini-cal__weekdays">
        ${weekdayShort(weekStartsOn).map((d, i) => html`<div key=${i}>${d}</div>`)}
      </div>
      <div className="mini-cal__viewport">
        <${AnimatePresence} mode="popLayout" initial=${false} custom=${dir}>
          <${motion.div}
            key=${month.slice(0, 7)}
            custom=${dir}
            initial=${{ x: dir * 40, opacity: 0 }}
            animate=${{ x: 0, opacity: 1 }}
            exit=${{ x: dir * -40, opacity: 0 }}
            transition=${{ type: 'spring', stiffness: 500, damping: 40 }}
            className="mini-cal__grid"
          >
            ${days.map((d) => {
              const isSel = selected.includes(d);
              return html`
                <${motion.button}
                  key=${d}
                  type="button"
                  whileTap=${{ scale: 0.82 }}
                  onClick=${() => {
                    haptic(5);
                    onSelect(d);
                  }}
                  className=${cx(
                    'mini-cal__day',
                    !sameMonth(d, month) && 'is-outside',
                    isSel && 'is-selected',
                    d === today && 'is-today',
                  )}
                >
                  ${dayOfMonth(d)}
                </${motion.button}>
              `;
            })}
          </${motion.div}>
        </${AnimatePresence}>
      </div>
    </div>
  `;
}
