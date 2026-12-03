import { html } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { Check, CircleAlert } from '../../libs/icons.js';
import { dismissToast, useUI } from './uiStore.js';

/** Stack of short notifications; swipe sideways to dismiss. */
export function Toaster() {
  const toasts = useUI((s) => s.toasts);
  return html`
    <div className="toaster">
      <${AnimatePresence} initial=${false}>
        ${toasts.map(
          (item) => html`
            <${motion.div}
              key=${item.id}
              layout
              initial=${{ opacity: 0, y: 24, scale: 0.9 }}
              animate=${{ opacity: 1, y: 0, scale: 1 }}
              exit=${{ opacity: 0, y: 12, scale: 0.92, transition: { duration: 0.18 } }}
              transition=${{ type: 'spring', stiffness: 520, damping: 34 }}
              drag="x"
              dragConstraints=${{ left: 0, right: 0 }}
              dragElastic=${0.6}
              onDragEnd=${(_, info) => Math.abs(info.offset.x) > 80 && dismissToast(item.id)}
              className="toast"
            >
              ${item.tone === 'success' && html`<${Check} size=${16} className="toast__icon" />`}
              ${item.tone === 'error' && html`<${CircleAlert} size=${16} className="toast__icon" />`}
              <span className="toast__message">${item.message}</span>
              ${item.action &&
              html`<${motion.button}
                whileTap=${{ scale: 0.92 }}
                onClick=${() => {
                  item.action.onClick();
                  dismissToast(item.id);
                }}
                className="toast__action"
              >
                ${item.action.label}
              </${motion.button}>`}
            </${motion.div}>
          `,
        )}
      </${AnimatePresence}>
    </div>
  `;
}
