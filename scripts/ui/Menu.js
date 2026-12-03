import { html } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { Check } from '../../libs/icons.js';
import { cx } from '../utils/utils.js';

export function MenuItem({ icon, children, onSelect, danger, selected, hint, disabled }) {
  return html`
    <${motion.button}
      type="button"
      whileTap=${{ scale: 0.97 }}
      disabled=${disabled}
      onClick=${onSelect}
      className=${cx('menu-item', danger && 'menu-item--danger')}
    >
      ${icon && html`<span className="menu-item__icon">${icon}</span>`}
      <span className="menu-item__label">${children}</span>
      ${hint && html`<span className="menu-item__hint">${hint}</span>`}
      ${selected && html`<${Check} size=${16} className="menu-item__check" />`}
    </${motion.button}>
  `;
}

export function MenuSeparator() {
  return html`<div className="menu-separator" />`;
}

export function MenuLabel({ children }) {
  return html`<div className="menu-label">${children}</div>`;
}
