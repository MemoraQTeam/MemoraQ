import { html, createPortal, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { autoUpdate, computePosition, flip, offset, shift, size } from '../../libs/tiptap.js';
import { cx } from '../utils/utils.js';
import { useIsMobile } from '../hooks/useMediaQuery.js';
import { isTopLayer, popLayer, pushLayer } from './layers.js';
import { Modal, stopBubbling } from './Modal.js';

/**
 * Floating panel anchored to a trigger. On phones it opens as a bottom sheet.
 * @param {object} props
 * @param {(triggerProps: object, open: boolean) => any} props.trigger  render the trigger, spreading `triggerProps` on it
 * @param {any | ((close: () => void) => any)} props.children
 * @param {string} [props.placement]   floating-ui placement, e.g. 'bottom-start'
 * @param {string} [props.title]       sheet title on phones
 * @param {boolean} [props.sheetOnMobile]
 * @param {boolean} [props.open]       controlled mode
 * @param {(open: boolean) => void} [props.onOpenChange]
 * @param {boolean} [props.matchWidth] minimum width = trigger width
 * @param {boolean} [props.keepFocus]  do not steal focus on click (e.g. editor menus)
 */
export function Popover({
  trigger,
  children,
  placement = 'bottom-start',
  title,
  className,
  sheetOnMobile = true,
  open: openProp,
  onOpenChange,
  matchWidth,
  keepFocus,
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = useCallback(
    (v) => {
      if (openProp === undefined) setOpenState(v);
      onOpenChange?.(v);
    },
    [openProp, onOpenChange],
  );
  const close = useCallback(() => setOpen(false), [setOpen]);
  const isMobile = useIsMobile();
  const asSheet = sheetOnMobile && isMobile;

  const anchorRef = useRef(null);
  const floatingRef = useRef(null);
  const [pos, setPos] = useState(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open || asSheet) return;
    const anchor = anchorRef.current;
    const floating = floatingRef.current;
    if (!anchor || !floating) return;
    return autoUpdate(anchor, floating, () => {
      // the part of the screen the user sees (smaller than the window while a phone keyboard is up)
      const vv = window.visualViewport;
      const rootBoundary = vv
        ? { x: vv.offsetLeft, y: vv.offsetTop, width: vv.width, height: vv.height }
        : 'viewport';
      const edges = { padding: 8, rootBoundary };
      computePosition(anchor, floating, {
        placement,
        strategy: 'fixed',
        middleware: [
          offset(6),
          // the side with more room when neither fits whole
          flip({ ...edges, fallbackStrategy: 'bestFit' }),
          shift(edges),
          size({
            ...edges,
            apply({ availableHeight, availableWidth, rects, elements }) {
              // never taller or wider than the room left: the content scrolls instead
              Object.assign(elements.floating.style, {
                maxHeight: `${Math.max(96, Math.floor(availableHeight))}px`,
                maxWidth: `${Math.max(160, Math.floor(availableWidth))}px`,
              });
              if (matchWidth) elements.floating.style.minWidth = `${Math.min(rects.reference.width, availableWidth)}px`;
            },
          }),
        ],
      }).then(({ x, y, placement: p }) => setPos({ x, y, placement: p }));
    });
  }, [open, asSheet, placement, matchWidth]);

  useEffect(() => {
    if (!open || asSheet) return;
    pushLayer(id);
    const onKey = (e) => {
      if (e.key === 'Escape' && isTopLayer(id)) {
        e.preventDefault();
        e.stopPropagation();
        close();
        anchorRef.current?.focus();
      }
    };
    const onDown = (e) => {
      const target = e.target;
      if (floatingRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      if (!isTopLayer(id)) return;
      close();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      popLayer(id);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, asSheet, id, close]);

  const content = typeof children === 'function' ? children(close) : children;
  const origin = pos?.placement.startsWith('top') ? 'bottom' : 'top';

  const triggerEl = trigger(
    {
      ref: (el) => {
        anchorRef.current = el;
      },
      onClick: (e) => {
        e.stopPropagation();
        setOpen(!open);
      },
      'aria-expanded': open,
      'aria-haspopup': 'dialog',
    },
    open,
  );

  if (asSheet) {
    return html`${triggerEl}<${Modal} open=${open} onClose=${close} title=${title} size="sm">${content}</${Modal}>`;
  }

  return html`
    ${triggerEl}
    ${createPortal(
      html`
        <${AnimatePresence}>
          ${open &&
          html`
            <${motion.div}
              ref=${floatingRef}
              role="dialog"
              className=${cx('popover', className)}
              style=${{
                transform: pos ? `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px)` : undefined,
                visibility: pos ? 'visible' : 'hidden',
              }}
              ...${stopBubbling}
              onMouseDown=${(e) => {
                e.stopPropagation();
                if (keepFocus && e.target.tagName !== 'INPUT') e.preventDefault();
              }}
            >
              <${motion.div}
                initial=${{ opacity: 0, scale: 0.94, y: origin === 'top' ? -4 : 4 }}
                animate=${{ opacity: 1, scale: 1, y: 0 }}
                exit=${{ opacity: 0, scale: 0.96 }}
                transition=${{ type: 'spring', stiffness: 700, damping: 38 }}
                style=${{ transformOrigin: origin }}
              >
                ${content}
              </${motion.div}>
            </${motion.div}>
          `}
        </${AnimatePresence}>
      `,
      document.body,
    )}
  `;
}
