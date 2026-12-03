import { html } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { PRIORITIES, PRIORITY_META } from '../core/index.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { Popover } from './Popover.js';
import { MenuItem } from './Menu.js';

/** Priority shown as signal bars (monochrome); urgent is a "!" badge. */
export function PriorityIcon({ priority, size = 14, className }) {
  const label = t(`priority.${priority}`);
  if (priority === 'urgent') {
    return html`
      <span
        className=${cx('priority-urgent', className)}
        style=${{ width: size, height: size, fontSize: size * 0.72 }}
        aria-label=${label}
      >!</span>
    `;
  }
  const bars = PRIORITY_META[priority].bars;
  return html`
    <svg width=${size} height=${size} viewBox="0 0 16 16" className=${className} aria-label=${label}>
      ${[0, 1, 2].map(
        (i) => html`
          <rect
            key=${i}
            x=${2 + i * 4.5}
            y=${10 - i * 3.5}
            width=${3}
            height=${4 + i * 3.5}
            rx=${1}
            fill="currentColor"
            opacity=${i < bars ? 1 : 0.22}
          />
        `,
      )}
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
          className=${cx('chip-btn', open && 'is-active', value === 'none' && 'chip-btn--muted')}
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
