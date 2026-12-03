import { html, createPortal, useEffect, useId, useRef } from '../../libs/react.js';
import { AnimatePresence, motion, useDragControls } from '../../libs/motion.js';
import { X } from '../../libs/icons.js';
import { cx } from '../utils/utils.js';
import { useIsMobile } from '../hooks/useMediaQuery.js';
import { t } from '../i18n/index.js';
import { isTopLayer, popLayer, pushLayer } from './layers.js';

/** Stops events from a portal bubbling up to React parents (cards, draggable rows…). */
const stop = (e) => e.stopPropagation();
export const stopBubbling = {
  onClick: stop,
  onPointerDown: stop,
  onMouseDown: stop,
  onTouchStart: stop,
  onKeyDown: stop,
};

/**
 * Dialog. On phones it becomes a draggable bottom sheet (unless `sheet` is false).
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {any} [props.title]
 * @param {'sm'|'md'|'lg'|'xl'} [props.size]
 * @param {boolean} [props.sheet]
 * @param {boolean} [props.hideClose]
 * @param {any} [props.footer]          content pinned to the bottom (buttons)
 * @param {() => void} [props.onRequestClose] called instead of onClose by Escape/backdrop (e.g. unsaved changes)
 */
export function Modal({ open, onClose, children, title, size = 'md', sheet = true, className, hideClose, footer, onRequestClose }) {
  const id = useId();
  const isMobile = useIsMobile();
  const asSheet = sheet && isMobile;
  const dragControls = useDragControls();
  const panelRef = useRef(null);
  const requestClose = onRequestClose ?? onClose;
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    if (!open) return;
    pushLayer(id);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const active = document.activeElement;
    // the element that gets focus back on close can never be inside the modal itself
    const prevFocus = active && !panelRef.current?.contains(active) ? active : null;
    const onKey = (e) => {
      if (e.key === 'Escape' && isTopLayer(id)) {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    // initial focus: right away (so no keystrokes are lost) and again on the next frame
    const focusInitial = () => {
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      const auto = panel.querySelector('[data-autofocus]');
      (auto ?? panel).focus({ preventScroll: true });
    };
    focusInitial();
    const raf = requestAnimationFrame(focusInitial);
    return () => {
      cancelAnimationFrame(raf);
      popLayer(id);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey, true);
      // Give focus back; otherwise move it out of the closing modal
      // (it stays mounted during the exit animation and would block global shortcuts).
      if (prevFocus && prevFocus !== document.body && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
      const ae = document.activeElement;
      if (ae && panelRef.current?.contains(ae)) ae.blur();
    };
  }, [open, id]);

  const onDragEnd = (_, info) => {
    if (info.offset.y > 110 || info.velocity.y > 600) requestClose();
  };
  const startDrag = (e) => dragControls.start(e);

  return createPortal(
    html`
      <${AnimatePresence}>
        ${open &&
        html`
          <div className="modal" role="presentation" ...${stopBubbling}>
            <${motion.div}
              className="modal__backdrop"
              initial=${{ opacity: 0 }}
              animate=${{ opacity: 1 }}
              exit=${{ opacity: 0 }}
              transition=${{ duration: 0.2 }}
              onClick=${requestClose}
            />
            <${motion.div}
              ref=${panelRef}
              role="dialog"
              aria-modal="true"
              tabIndex=${-1}
              className=${cx('modal__panel', `modal__panel--${size}`, asSheet && 'modal__panel--sheet', className)}
              initial=${asSheet ? { y: '100%' } : { opacity: 0, scale: 0.94, y: 12 }}
              animate=${asSheet ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
              exit=${asSheet ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 8 }}
              transition=${{ type: 'spring', stiffness: 420, damping: 36, mass: 0.9 }}
              drag=${asSheet ? 'y' : false}
              dragControls=${dragControls}
              dragListener=${false}
              dragConstraints=${{ top: 0, bottom: 0 }}
              dragElastic=${{ top: 0, bottom: 0.6 }}
              onDragEnd=${onDragEnd}
            >
              ${asSheet &&
              html`<div className="modal__grabber" onPointerDown=${startDrag}><span className="modal__grabber-bar" /></div>`}
              ${(title || !hideClose) &&
              html`
                <div className="modal__header" onPointerDown=${asSheet ? startDrag : undefined}>
                  <div className="modal__title">${title}</div>
                  ${!hideClose &&
                  html`<${motion.button}
                    whileTap=${{ scale: 0.88 }}
                    onClick=${requestClose}
                    className="icon-btn icon-btn--round modal__close"
                    aria-label=${t('common.close')}
                  >
                    <${X} size=${18} />
                  </${motion.button}>`}
                </div>
              `}
              <div className="modal__body">${children}</div>
              ${footer && html`<div className="modal__footer">${footer}</div>`}
            </${motion.div}>
          </div>
        `}
      </${AnimatePresence}>
    `,
    document.body,
  );
}
