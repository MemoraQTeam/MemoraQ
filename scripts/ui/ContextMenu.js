/**
 * Context menu: right click on desktop, long press on touch screens.
 * Desktop: a small menu at the pointer. Phones: a bottom sheet with larger targets.
 *
 *   openContextMenu(event, [
 *     { label: 'Copy', icon, hint: 'Ctrl+C', onSelect },
 *     '-',                                    // separator
 *     { heading: '3 selected' },
 *     { label: 'Delete', danger: true, onSelect },
 *   ], { title });
 */
import { html, createPortal, useEffect, useId, useLayoutEffect, useRef, useState } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { create } from '../../libs/zustand.js';
import { useLocation } from '../../libs/react-router.js';
import { cx, haptic } from '../utils/utils.js';
import { useIsMobile } from '../hooks/useMediaQuery.js';
import { Modal } from './Modal.js';
import { MenuItem, MenuLabel, MenuSeparator } from './Menu.js';
import { isTopLayer, popLayer, pushLayer } from './layers.js';

const useContextMenu = create(() => ({ open: false, x: 0, y: 0, items: [], title: '', openedAt: 0, touch: false }));

/**
 * @param {{ clientX?: number, clientY?: number, preventDefault?: () => void } | { x: number, y: number }} at
 * @param {Array<object|'-'>} items
 * @param {{ title?: string, touch?: boolean }} [opts]
 */
export function openContextMenu(at, items, opts = {}) {
  at?.preventDefault?.();
  at?.stopPropagation?.();
  const now = Date.now();
  const s = useContextMenu.getState();
  // Android sends both a long-press and a contextmenu event for one gesture
  if (s.open && now - s.openedAt < 600) return;
  const visible = items.filter(Boolean);
  if (!visible.some((i) => i !== '-' && !i.heading)) return;
  haptic(10);
  useContextMenu.setState({
    open: true,
    x: at?.clientX ?? at?.x ?? window.innerWidth / 2,
    y: at?.clientY ?? at?.y ?? window.innerHeight / 2,
    items: visible,
    title: opts.title ?? '',
    openedAt: now,
    touch: !!opts.touch || at?.pointerType === 'touch' || at?.nativeEvent?.pointerType === 'touch',
  });
}

export const closeContextMenu = () => useContextMenu.setState({ open: false });
export const isContextMenuOpen = () => useContextMenu.getState().open;

/** Separators only between groups: no leading, trailing or doubled ones. */
function tidy(items) {
  const out = [];
  for (const it of items) {
    if (it === '-' && (!out.length || out[out.length - 1] === '-')) continue;
    out.push(it);
  }
  while (out[out.length - 1] === '-') out.pop();
  return out;
}

function Items({ items, onClose }) {
  // when some rows have an icon, the others keep the same text column
  const anyIcon = items.some((it) => it && it !== '-' && it.icon);
  return tidy(items).map((it, i) => {
    if (it === '-') return html`<${MenuSeparator} key=${`s${i}`} />`;
    if (it.heading) return html`<${MenuLabel} key=${`h${i}`}>${it.heading}</${MenuLabel}>`;
    return html`
      <${MenuItem}
        key=${it.label}
        icon=${it.icon ?? (anyIcon ? html`<span />` : null)}
        hint=${it.hint}
        danger=${it.danger}
        disabled=${it.disabled}
        selected=${it.checked}
        onSelect=${() => {
          onClose();
          // run after the menu is gone so focus returns to the page first
          requestAnimationFrame(() => it.onSelect?.());
        }}
      >
        ${it.label}
      </${MenuItem}>
    `;
  });
}

/** Mounted once in App. */
export function ContextMenuHost() {
  const { open, x, y, items, title, touch } = useContextMenu();
  const isMobile = useIsMobile();
  const asSheet = isMobile || (touch && window.innerWidth < 900);
  const location = useLocation();
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const id = useId();

  // a different screen never keeps the menu of the previous one
  useEffect(() => closeContextMenu(), [location.pathname]);

  useLayoutEffect(() => {
    if (!open || asSheet) return setPos(null);
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x + 2;
    let top = y + 2;
    if (left + width > vw - pad) left = Math.max(pad, x - width - 2);
    if (top + height > vh - pad) top = Math.max(pad, vh - height - pad);
    setPos({ left, top, origin: `${left < x ? 'right' : 'left'} ${top < y ? 'bottom' : 'top'}` });
  }, [open, asSheet, x, y, items]);

  useEffect(() => {
    if (!open || asSheet) return;
    pushLayer(id);
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) closeContextMenu();
    };
    const onKey = (e) => {
      if (!isTopLayer(id)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeContextMenu();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const buttons = [...(ref.current?.querySelectorAll('button:not(:disabled)') ?? [])];
        if (!buttons.length) return;
        const i = buttons.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
        buttons[i < 0 ? 0 : next].focus();
      }
    };
    const onScroll = (e) => {
      if (!ref.current?.contains(e.target)) closeContextMenu();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', closeContextMenu);
    window.addEventListener('blur', closeContextMenu);
    return () => {
      popLayer(id);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', closeContextMenu);
      window.removeEventListener('blur', closeContextMenu);
    };
  }, [open, asSheet, id]);

  if (asSheet) {
    return html`
      <${Modal} open=${open} onClose=${closeContextMenu} title=${title} size="sm" className="context-sheet">
        <div className="menu menu--sheet"><${Items} items=${items} onClose=${closeContextMenu} /></div>
      </${Modal}>
    `;
  }

  return createPortal(
    html`
      <${AnimatePresence}>
        ${open &&
        html`
          <${motion.div}
            ref=${ref}
            role="menu"
            className=${cx('context-menu popover')}
            style=${{ left: pos?.left ?? x, top: pos?.top ?? y, visibility: pos ? 'visible' : 'hidden', transformOrigin: pos?.origin }}
            initial=${{ opacity: 0, scale: 0.95 }}
            animate=${{ opacity: 1, scale: 1 }}
            exit=${{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
            transition=${{ type: 'spring', stiffness: 800, damping: 40 }}
            onContextMenu=${(e) => e.preventDefault()}
            onMouseDown=${(e) => e.preventDefault()}
          >
            ${title && html`<div className="context-menu__title truncate">${title}</div>`}
            <div className="menu"><${Items} items=${items} onClose=${closeContextMenu} /></div>
          </${motion.div}>
        `}
      </${AnimatePresence}>
    `,
    document.body,
  );
}

/* A long press on Android also fires `contextmenu`; remember recent touches to tell them apart. */
let lastTouch = 0;
window.addEventListener('touchstart', () => (lastTouch = Date.now()), { capture: true, passive: true });

/** Whether a (context menu) event comes from a finger rather than a mouse. */
export const fromTouch = (e) =>
  e?.pointerType === 'touch' || e?.nativeEvent?.pointerType === 'touch' || Date.now() - lastTouch < 1000;

/**
 * Opens a context menu with right click (mouse) and with a long press (touch, about 450 ms
 * without moving). Spread the returned handlers on the element. The click that ends a long
 * press is swallowed so the item does not also open.
 * @param {(at: { clientX: number, clientY: number, pointerType?: string }) => void} onOpen
 * @param {{ delay?: number, longPress?: boolean }} [opts]  longPress: false when something else
 *   (e.g. drag and drop) already handles the long press
 */
export function useContextTrigger(onOpen, { delay = 450, longPress = true } = {}) {
  const state = useRef({ timer: 0, x: 0, y: 0, fired: false });
  const cbRef = useRef(onOpen);
  cbRef.current = onOpen;
  useEffect(() => () => clearTimeout(state.current.timer), []);
  const cancel = () => clearTimeout(state.current.timer);
  const handlers = {
    onContextMenu: (e) => {
      e.preventDefault();
      if (fromTouch(e)) return; // the long press handles fingers
      e.stopPropagation();
      cbRef.current(e);
    },
  };
  if (!longPress) return handlers;
  return {
    ...handlers,
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse') return;
      const st = state.current;
      st.fired = false;
      st.x = e.clientX;
      st.y = e.clientY;
      cancel();
      st.timer = window.setTimeout(() => {
        st.fired = true;
        cbRef.current({ clientX: st.x, clientY: st.y, pointerType: 'touch' });
      }, delay);
    },
    onPointerMove: (e) => {
      const st = state.current;
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e) => {
      if (state.current.fired) {
        state.current.fired = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };
}
