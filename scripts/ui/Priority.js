import { html } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { PRIORITIES } from '../core/index.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { Popover } from './Popover.js';
import { MenuItem } from './Menu.js';

/** Glyph drawn inside the colored badge of each priority. */
const GLYPH = {
  // "!" — needs attention now.
  urgent: html`<path d="M8 4.2v4.6" /><circle cx="8" cy="11.4" r="0.6" fill="currentColor" stroke="none" />`,
  // Clock — waiting its turn.
  pending: html`<circle cx="8" cy="8" r="3.9" /><path d="M8 5.9V8l1.4 1" />`,
  // Pause — set aside for later.
  postpone: html`<path d="M6.4 5.2v5.6M9.6 5.2v5.6" />`,
};

/** Priority as a colored badge: red (urgent), yellow (pending) or green (postpone). */
export function PriorityIcon({ priority, size = 14, className }) {
  const p = Object.hasOwn(GLYPH, priority) ? priority : 'pending';
  const label = t(`priority.${p}`);
  return html`
    <svg
      width=${size}
      height=${size}
      viewBox="0 0 16 16"
      className=${cx('priority-icon', `priority-icon--${p}`, className)}
      role="img"
      aria-label=${label}
    >
      <rect width="16" height="16" rx="5" className="priority-icon__bg" />
      <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">${GLYPH[p]}</g>
    </svg>
  `;
}

export function PrioritySelect({ value, onChange, compact }) {
  return html`
    <${Popover}
      title=${t('priority.title')}
      trigger=${(p, open) => html`
        <${motion.button}
          ...${p}
          type="button"
          whileTap=${{ scale: 0.94 }}
          className=${cx('chip-btn', 'chip-btn--priority', `chip-btn--${value}`, open && 'is-active')}
        >
          <${PriorityIcon} priority=${value} />
          ${!compact && t(`priority.${value}`)}
        </${motion.button}>
      `}
    >
      ${(close) => html`
        <div className="menu menu--narrow">
          ${[...PRIORITIES].reverse().map(
            (p) => html`
              <${MenuItem}
                key=${p}
                icon=${html`<${PriorityIcon} priority=${p} />`}
                selected=${p === value}
                onSelect=${() => {
                  onChange(p);
                  close();
                }}
              >
                ${t(`priority.${p}`)}
              </${MenuItem}>
            `,
          )}
        </div>
      `}
    </${Popover}>
  `;
}
