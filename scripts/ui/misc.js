/** Small presentational pieces: keys, segmented tabs, progress, empty states, form fields. */
import { html, forwardRef, useLayoutEffect, useRef } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { cx } from '../utils/utils.js';

export function Kbd({ children, className }) {
  return html`<kbd className=${cx('kbd', className)}>${children}</kbd>`;
}

/** Segmented tabs with a shared animated indicator. */
export function Segmented({ value, onChange, options, layoutId, className, size = 'md' }) {
  return html`
    <div className=${cx('segmented', size === 'sm' && 'segmented--sm', className)} role="tablist">
      ${options.map((o) => {
        const active = o.value === value;
        return html`
          <button
            key=${o.value}
            type="button"
            role="tab"
            aria-selected=${active}
            title=${o.title}
            aria-label=${o.title}
            onClick=${() => onChange(o.value)}
            className=${cx('segmented__tab', active && 'is-active')}
          >
            ${active &&
            html`<${motion.span}
              layoutId=${layoutId}
              className="segmented__indicator"
              transition=${{ type: 'spring', stiffness: 550, damping: 38 }}
            />`}
            <span className="segmented__label">${o.label}</span>
          </button>
        `;
      })}
    </div>
  `;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function ProgressRing({ value, size = 20, stroke = 2.5, className }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return html`
    <svg width=${size} height=${size} className=${cx('progress-ring', className)}>
      <circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke="var(--border-strong)" strokeWidth=${stroke} />
      <${motion.circle}
        cx=${size / 2}
        cy=${size / 2}
        r=${r}
        fill="none"
        stroke="var(--fg)"
        strokeWidth=${stroke}
        strokeLinecap="round"
        strokeDasharray=${c}
        initial=${false}
        animate=${{ strokeDashoffset: c * (1 - clamp01(value)) }}
        transition=${{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </svg>
  `;
}

export function ProgressBar({ value, className }) {
  return html`
    <div className=${cx('progress-bar', className)}>
      <${motion.div}
        className="progress-bar__fill"
        initial=${false}
        animate=${{ width: `${Math.round(clamp01(value) * 100)}%` }}
        transition=${{ type: 'spring', stiffness: 120, damping: 22 }}
      />
    </div>
  `;
}

/** Textarea that grows with its content. */
export const AutoTextarea = forwardRef(function AutoTextarea({ className, value, ...rest }, outerRef) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return html`
    <textarea
      ref=${(el) => {
        ref.current = el;
        if (typeof outerRef === 'function') outerRef(el);
        else if (outerRef) outerRef.current = el;
      }}
      rows=${1}
      value=${value}
      className=${cx('autotextarea', className)}
      ...${rest}
    />
  `;
});

export function EmptyState({ icon, title, description, action, className }) {
  return html`
    <${motion.div} initial=${{ opacity: 0, y: 10 }} animate=${{ opacity: 1, y: 0 }} className=${cx('empty-state', className)}>
      ${icon &&
      html`<${motion.div}
        initial=${{ scale: 0.6, rotate: -8 }}
        animate=${{ scale: 1, rotate: 0 }}
        transition=${{ type: 'spring', stiffness: 300, damping: 14, delay: 0.05 }}
        className="empty-state__icon"
      >
        ${icon}
      </${motion.div}>`}
      <h3 className="empty-state__title">${title}</h3>
      ${description && html`<p className="empty-state__text">${description}</p>`}
      ${action && html`<div className="empty-state__action">${action}</div>`}
    </${motion.div}>
  `;
}

export function Field({ label, children, hint }) {
  return html`
    <label className="field">
      <span className="field__label">${label}</span>
      ${children}
      ${hint && html`<span className="field__hint">${hint}</span>`}
    </label>
  `;
}
