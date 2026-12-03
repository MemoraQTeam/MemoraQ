import { html, useState } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { cx, haptic } from '../utils/utils.js';
import { t } from '../i18n/index.js';

const PARTICLES = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2 + (i % 2 ? 0.2 : -0.1);
  const dist = 16 + (i % 3) * 6;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, s: i % 3 === 0 ? 5 : 3.5 };
});

/** Animated round checkbox for tasks, with a particle burst when completed. */
export function TaskCheck({ status, onToggle, size = 22, className }) {
  const [burst, setBurst] = useState(0);
  const done = status === 'done';
  const progress = status === 'in_progress';

  return html`
    <${motion.button}
      type="button"
      role="checkbox"
      aria-checked=${done ? 'true' : progress ? 'mixed' : 'false'}
      aria-label=${done ? t('tasks.markPending') : t('tasks.complete')}
      onClick=${(e) => {
        e.stopPropagation();
        if (!done) {
          setBurst((b) => b + 1);
          haptic([6, 30, 10]);
        } else haptic(5);
        onToggle();
      }}
      onPointerDown=${(e) => e.stopPropagation()}
      whileTap=${{ scale: 0.78 }}
      transition=${{ type: 'spring', stiffness: 700, damping: 22 }}
      className=${cx('task-check', className)}
      style=${{ width: size + 14, height: size + 14, margin: -7 }}
    >
      <${motion.span}
        className="task-check__ring"
        style=${{ width: size, height: size }}
        animate=${done ? { scale: [1, 1.22, 1] } : { scale: 1 }}
        transition=${{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <${motion.span}
          className="task-check__fill"
          initial=${false}
          animate=${{ scale: done ? 1 : 0, opacity: done ? 1 : 0 }}
          transition=${{ type: 'spring', stiffness: 600, damping: 30 }}
        />
        ${progress && html`<span className="task-check__half" />`}
        <svg viewBox="0 0 24 24" className="task-check__mark" style=${{ width: size * 0.62, height: size * 0.62 }}>
          <${motion.path}
            d="M5 12.5l4.2 4.2L19 7"
            fill="none"
            stroke="var(--inv-fg)"
            strokeWidth=${3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial=${false}
            animate=${{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }}
            transition=${{ duration: 0.28, delay: done ? 0.08 : 0, ease: 'easeOut' }}
          />
        </svg>
      </${motion.span}>
      <${AnimatePresence}>
        ${burst > 0 &&
        done &&
        html`
          <span key=${burst} className="task-check__burst">
            ${PARTICLES.map(
              (p, i) => html`
                <${motion.span}
                  key=${i}
                  className="task-check__particle"
                  style=${{ width: p.s, height: p.s }}
                  initial=${{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate=${{ x: p.x, y: p.y, opacity: 0, scale: 0.3 }}
                  transition=${{ duration: 0.55, ease: [0.1, 0.8, 0.3, 1] }}
                />
              `,
            )}
            <${motion.span}
              className="task-check__wave"
              initial=${{ width: size, height: size, opacity: 0.6 }}
              animate=${{ width: size * 2.2, height: size * 2.2, opacity: 0 }}
              transition=${{ duration: 0.5, ease: 'easeOut' }}
            />
          </span>
        `}
      </${AnimatePresence}>
    </${motion.button}>
  `;
}
