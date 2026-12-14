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
import { isTouchSelecting, TOUCH_HOLD_MS } from './selection.js';

const useContextMenu = create(() => ({
  open: false,
  x: 0,
  y: 0,
  anchor: null,
  anchorEl: null,
  items: [],
  title: '',
  openedAt: 0,
  touch: false,
}));

/**
 * @param {{ clientX?: number, clientY?: number, preventDefault?: () => void } | { x: number, y: number } | null} at
 * @param {Array<object|'-'>} items
 * @param {{ title?: string, touch?: boolean, anchor?: Element }} [opts]
 *   anchor: open next to this element (e.g. a "⋯" button) instead of at the pointer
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
  const r = opts.anchor?.getBoundingClientRect();
  useContextMenu.setState({
    open: true,
    anchor: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null,
    anchorEl: opts.anchor ?? null,
    x: at?.clientX ?? at?.x ?? (r ? r.right : window.innerWidth / 2),
    y: at?.clientY ?? at?.y ?? (r ? r.bottom : window.innerHeight / 2),
    items: visible,
    title: opts.title ?? '',
    openedAt: now,
    touch: !!opts.touch || at?.pointerType === 'touch' || at?.nativeEvent?.pointerType === 'touch',
  });
}

export const closeContextMenu = () => useContextMenu.setState({ open: false, anchorEl: null });

/** Whether the menu is open next to the element in `ref` (to show its button as pressed). */
export const useContextMenuAnchor = (ref) => useContextMenu((s) => s.open && !!s.anchorEl && s.anchorEl === ref.current);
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

/** Visible part of the screen (excludes the on-screen keyboard), with a margin. */
export function visibleBounds(pad = 8) {
  const vv = window.visualViewport;
  const left = vv ? vv.offsetLeft : 0;
  const top = vv ? vv.offsetTop : 0;
  const width = vv ? vv.width : window.innerWidth;
  const height = vv ? vv.height : window.innerHeight;
  return { left: left + pad, top: top + pad, right: left + width - pad, bottom: top + height - pad };
}

/**
 * Where a menu of `w`×`h` goes so it stays fully on screen: next to the pointer (flipping
 * to the other side when there is no room) or below/above an anchor, aligned to its end.
 * When it is taller than the room available it gets a max height and scrolls.
 */
export function placeMenu({ x, y, anchor }, w, h) {
  const b = visibleBounds();
  const gap = anchor ? 4 : 2;
  const clampX = (v) => Math.min(Math.max(v, b.left), Math.max(b.left, b.right - w));
  let left;
  let top;
  let maxHeight = b.bottom - b.top;
  if (anchor) {
    const below = b.bottom - anchor.bottom - gap;
    const above = anchor.top - gap - b.top;
    const down = h <= below || below >= above;
    maxHeight = Math.max(120, down ? below : above);
    const height = Math.min(h, maxHeight);
    top = down ? anchor.bottom + gap : anchor.top - gap - height;
    left = anchor.right - w;
    if (left < b.left) left = anchor.left;
    left = clampX(left);
    top = Math.min(Math.max(top, b.top), Math.max(b.top, b.bottom - height));
  } else {
    left = x + gap + w <= b.right ? x + gap : x - gap - w;
    left = clampX(left);
    const height = Math.min(h, maxHeight);
    if (y + gap + height <= b.bottom) top = y + gap;
    else if (y - gap - height >= b.top) top = y - gap - height;
    else top = Math.max(b.top, b.bottom - height);
  }
  const originX = left + w / 2 < x ? 'right' : 'left';
  const originY = top + Math.min(h, maxHeight) / 2 < y ? 'bottom' : 'top';
  return { left, top, maxHeight, origin: `${originX} ${originY}` };
}

/** Mounted once in App. */
export function ContextMenuHost() {
  const { open, x, y, anchor, items, title, touch } = useContextMenu();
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
    // layout sizes: the opening animation scales the box, which would skew a measured rect
    setPos(placeMenu({ x, y, anchor }, el.offsetWidth, el.scrollHeight));
  }, [open, asSheet, x, y, anchor, items]);

  useEffect(() => {
    if (!open || asSheet) return;
    pushLayer(id);
    const onDown = (e) => {
      // a press on the button that opened it is left to that button (it closes the menu)
      if (useContextMenu.getState().anchorEl?.contains(e.target)) return;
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
            style=${{
              left: pos?.left ?? x,
              top: pos?.top ?? y,
              maxHeight: pos?.maxHeight,
              visibility: pos ? 'visible' : 'hidden',
              transformOrigin: pos?.origin,
            }}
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
 * Opens a context menu with right click (mouse) and with a long press (touch). Spread the
 * returned handlers on the element.
 *
 * Long press: after `delay` ms without moving the item is "pressed" (haptic + highlight).
 * Lifting the finger then, or holding until `openAfter`, opens the menu. Dragging once pressed
 * draws a selection box instead (see useMarquee), so the menu is dropped. The click that ends a
 * long press is swallowed so the item does not also open.
 * @param {(at: { clientX: number, clientY: number, pointerType?: string }) => void} onOpen
 * @param {{ delay?: number, openAfter?: number, longPress?: boolean }} [opts]  longPress: false
 *   when something else already handles the long press
 */
export function useContextTrigger(onOpen, { delay = TOUCH_HOLD_MS, openAfter = 700, longPress = true } = {}) {
  const state = useRef({ timer: 0, timer2: 0, id: null, x: 0, y: 0, armed: false, fired: false, el: null });
  const cbRef = useRef(onOpen);
  cbRef.current = onOpen;
  const reset = () => {
    const st = state.current;
    clearTimeout(st.timer);
    clearTimeout(st.timer2);
    st.armed = false;
    st.id = null;
    st.el?.classList.remove('is-pressing');
    st.el = null;
  };
  useEffect(() => reset, []);
  const fire = () => {
    const st = state.current;
    const at = { clientX: st.x, clientY: st.y, pointerType: 'touch' };
    const skip = st.fired || isTouchSelecting();
    reset();
    if (skip) return;
    st.fired = true;
    cbRef.current(at);
  };
  const touchOf = (e) => [...e.changedTouches].find((t) => t.identifier === state.current.id);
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
    // touch events rather than pointer events: the browser cancels a pointer when it thinks
    // the finger is scrolling or selecting text, which would lose the hold
    onTouchStart: (e) => {
      reset();
      if (e.touches.length !== 1) return;
      const st = state.current;
      const t = e.touches[0];
      st.fired = false;
      st.id = t.identifier;
      st.x = t.clientX;
      st.y = t.clientY;
      st.el = e.currentTarget;
      st.timer = window.setTimeout(() => {
        st.armed = true;
        st.el?.classList.add('is-pressing');
        haptic(8);
        st.timer2 = window.setTimeout(fire, Math.max(0, openAfter - delay));
      }, delay);
    },
    onTouchMove: (e) => {
      const t = touchOf(e);
      if (t && Math.hypot(t.clientX - state.current.x, t.clientY - state.current.y) > 10) reset();
    },
    onTouchEnd: (e) => {
      if (!touchOf(e)) return;
      if (state.current.armed) fire();
      else reset();
    },
    onTouchCancel: reset,
    onClickCapture: (e) => {
      if (state.current.fired) {
        state.current.fired = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };
}
