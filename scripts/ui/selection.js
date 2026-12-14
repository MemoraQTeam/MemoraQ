/**
 * Multiple selection for lists and grids (projects, tasks).
 *
 *  - Mouse: drag on an empty area to draw a selection box; Ctrl/⌘-click toggles one item,
 *    Shift-click selects a range. Escape or a click on an empty area clears it.
 *  - Touch: press and hold (anywhere in the list), then drag to draw the same selection box.
 *    Holding without dragging opens the context menu instead. Once something is selected with
 *    a finger, selection mode is on: taps toggle items until the selection is empty or the
 *    user taps "Done". "Select" in an item's context menu turns it on too.
 *
 * A selection belongs to one `scope` (e.g. "projects" or "tasks:<projectId>"), so selecting
 * in one list never mixes with another. Items are found by their `data-select-id` attribute.
 */
import { useEffect, useRef } from '../../libs/react.js';
import { create } from '../../libs/zustand.js';
import { haptic, isTypingTarget } from '../utils/utils.js';
import { anyLayerOpen } from './layers.js';

export const useSelection = create(() => ({
  /** @type {string|null} */
  scope: null,
  /** @type {string[]} */
  ids: [],
  /** last item clicked, start of Shift-click ranges */
  anchor: null,
  /** touch selection mode: taps toggle instead of opening */
  mode: false,
}));

export const getSelection = () => useSelection.getState();

export function setSelection(scope, ids, { anchor, mode } = {}) {
  const s = getSelection();
  useSelection.setState({
    scope: ids.length || mode ? scope : null,
    ids: [...new Set(ids)],
    anchor: anchor ?? s.anchor,
    mode: mode ?? (s.scope === scope ? s.mode && ids.length > 0 : false),
  });
}

export function clearSelection() {
  useSelection.setState({ scope: null, ids: [], anchor: null, mode: false });
}

export function toggleSelected(scope, id) {
  const s = getSelection();
  const current = s.scope === scope ? s.ids : [];
  const ids = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  setSelection(scope, ids, { anchor: id, mode: s.scope === scope ? s.mode && ids.length > 0 : false });
}

/** Ids selected in `scope` (empty array when another scope is active). */
export const useSelectedIds = (scope) => useSelection((s) => (s.scope === scope ? s.ids : EMPTY));
export const useIsSelected = (scope, id) => useSelection((s) => s.scope === scope && s.ids.includes(id));
export const useSelectionMode = (scope) => useSelection((s) => s.scope === scope && s.mode);
const EMPTY = [];

/** Ids of the items currently rendered in `container`, in screen order. */
export function idsIn(container) {
  return [...(container?.querySelectorAll('[data-select-id]') ?? [])].map((el) => el.dataset.selectId);
}

/**
 * Handles a click on an item. Returns true when the click was used for selecting (the caller
 * must then not open the item).
 * @param {MouseEvent} e
 * @param {string} scope
 * @param {string} id
 * @param {() => string[]} orderedIds  all ids of the scope, in order (for Shift ranges)
 */
export function handleSelectClick(e, scope, id, orderedIds) {
  const s = getSelection();
  const inScope = s.scope === scope;
  if (e.shiftKey && inScope && s.anchor) {
    const list = orderedIds();
    const a = list.indexOf(s.anchor);
    const b = list.indexOf(id);
    if (a >= 0 && b >= 0) {
      const range = list.slice(Math.min(a, b), Math.max(a, b) + 1);
      setSelection(scope, e.ctrlKey || e.metaKey ? [...s.ids, ...range] : range, { anchor: s.anchor });
      return true;
    }
  }
  if (e.ctrlKey || e.metaKey || e.shiftKey || (inScope && s.mode)) {
    toggleSelected(scope, id);
    return true;
  }
  if (inScope && s.ids.length) clearSelection();
  return false;
}

/** Elements a selection box must never start on. */
const INTERACTIVE = 'a,button,input,textarea,select,label,[contenteditable="true"],[role="button"],[role="link"],[data-select-id],[data-no-marquee]';
/** With a finger the box may start on an item (lists are full of them), but not on controls. */
const TOUCH_BLOCKED = 'a,button,input,textarea,select,label,[contenteditable="true"],[role="button"],[data-no-marquee],[data-drag-handle]';
/** Parts of the screen that handle their own presses. */
const FOREIGN = '.modal, .popover, .context-menu, .selection-bar, .rich-text, .editor';

/** How long a finger must stay still before a drag selects instead of scrolling (ms). */
export const TOUCH_HOLD_MS = 400;

/** True while a finger is drawing a selection box. */
let touchBoxActive = false;
export const isTouchSelecting = () => touchBoxActive;

/**
 * Draws a selection box when the user drags with the mouse on an empty part of `ref`.
 * @param {{ current: HTMLElement|null }} ref  element holding the selectable items
 * @param {string} scope
 * @param {{ enabled?: boolean, from?: string }} [opts]  `from`: selector of a larger ancestor
 *   where the drag may also start (e.g. the page margins around a list)
 */
export function useMarquee(ref, scope, { enabled = true, from, onHold } = {}) {
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const holdRef = useRef(onHold);
  holdRef.current = onHold;

  useEffect(() => {
    if (!enabled) return;
    // the list may mount later (after loading), so it is looked up on each press
    let area = null;
    let start = null;
    let box = null;
    let base = [];
    let moved = false;
    let raf = 0;
    let lastPointer = null;
    let scrollTimer = 0;
    /** finger gesture: { id, x, y, armed, timer, onItem } */
    let touch = null;

    const rectOf = () => {
      // page coordinates so the box keeps growing while the page auto-scrolls
      const x2 = lastPointer.x + window.scrollX;
      const y2 = lastPointer.y + window.scrollY;
      return {
        left: Math.min(start.x, x2),
        top: Math.min(start.y, y2),
        right: Math.max(start.x, x2),
        bottom: Math.max(start.y, y2),
      };
    };

    const paint = () => {
      raf = 0;
      if (!start || !lastPointer) return;
      const r = rectOf();
      box.style.transform = `translate(${r.left - window.scrollX}px, ${r.top - window.scrollY}px)`;
      box.style.width = `${r.right - r.left}px`;
      box.style.height = `${r.bottom - r.top}px`;
      const hit = [];
      for (const el of area.querySelectorAll('[data-select-id]')) {
        const b = el.getBoundingClientRect();
        const left = b.left + window.scrollX;
        const top = b.top + window.scrollY;
        if (left < r.right && left + b.width > r.left && top < r.bottom && top + b.height > r.top) hit.push(el.dataset.selectId);
      }
      setSelection(scopeRef.current, [...base, ...hit], touch ? { mode: true } : undefined);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };

    const autoScroll = () => {
      clearInterval(scrollTimer);
      scrollTimer = window.setInterval(() => {
        if (!lastPointer) return;
        // fingers get a wider edge: the bottom bar and the thumb cover the last rows
        const top = touch ? 72 : 48;
        const bottom = touch ? 120 : 48;
        const dy = lastPointer.y < top ? -12 : lastPointer.y > window.innerHeight - bottom ? 12 : 0;
        if (dy) {
          window.scrollBy(0, dy);
          schedule();
        }
      }, 16);
    };

    const beginBox = () => {
      moved = true;
      box = document.createElement('div');
      box.className = 'marquee';
      document.body.appendChild(box);
      document.documentElement.classList.add('is-marquee');
      window.getSelection()?.removeAllRanges();
      autoScroll();
    };
    const swallowNextClick = (ms) => {
      // the click that follows the drag must not clear (or open) what was just selected
      const swallow = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), ms);
    };

    const onMove = (e) => {
      lastPointer = { x: e.clientX, y: e.clientY };
      if (!moved) {
        if (Math.hypot(e.clientX + window.scrollX - start.x, e.clientY + window.scrollY - start.y) < 5) return;
        beginBox();
      }
      schedule();
    };
    const end = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!start) return;
      clearInterval(scrollTimer);
      cancelAnimationFrame(raf);
      raf = 0;
      if (moved) {
        paint();
        box?.remove();
        document.documentElement.classList.remove('is-marquee');
        swallowNextClick(0);
      } else if (!base.length) {
        // a plain click on an empty area clears the selection
        if (getSelection().scope === scopeRef.current) clearSelection();
      }
      start = null;
      box = null;
      moved = false;
    };

    /* ── Finger: hold still, then drag. Touch events (not pointer events) so the gesture keeps
       reporting moves after the page would have started to scroll, which is cancelled. ── */
    const touchOf = (e) => [...e.changedTouches].find((t) => t.identifier === touch?.id);
    const endTouch = (commit) => {
      if (!touch) return;
      clearTimeout(touch.timer);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchCancel);
      clearInterval(scrollTimer);
      cancelAnimationFrame(raf);
      raf = 0;
      if (moved) {
        if (commit) paint();
        box?.remove();
        document.documentElement.classList.remove('is-marquee');
        swallowNextClick(400);
      }
      touchBoxActive = false;
      touch = null;
      start = null;
      box = null;
      moved = false;
    };
    const onTouchMove = (e) => {
      const t = touchOf(e);
      if (!t) return;
      if (!touch.armed) {
        // moving before the hold: it is a scroll, not a selection
        if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 10) endTouch(false);
        return;
      }
      // a menu opened by holding still owns the finger now
      if (anyLayerOpen() && !moved) return endTouch(false);
      if (e.cancelable) e.preventDefault();
      lastPointer = { x: t.clientX, y: t.clientY };
      if (!moved) {
        if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) < 8) return;
        touchBoxActive = true;
        beginBox();
      }
      schedule();
    };
    const onTouchEnd = (e) => {
      const t = touchOf(e);
      if (!t) return;
      if (touch.armed && !moved && !touch.onItem && holdRef.current && !anyLayerOpen()) {
        // held still on an empty area: that area's context menu
        holdRef.current({ clientX: t.clientX, clientY: t.clientY, pointerType: 'touch' });
      }
      endTouch(true);
    };
    const onTouchCancel = () => endTouch(false);
    const onTouchStart = (e) => {
      if (touch) endTouch(false);
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      area = ref.current;
      const zone = area && ((from && area.closest(from)) || area);
      const target = e.target instanceof Element ? e.target : null;
      if (!target || !zone?.contains(target)) return;
      // the wrapper of a sortable row says role="button" (keyboard reordering); it is still the row
      const control = target.closest(TOUCH_BLOCKED);
      if (control && !control.matches('[aria-roledescription="sortable"]')) return;
      if (target.closest(FOREIGN) || isTypingTarget(target) || anyLayerOpen()) return;
      const s = getSelection();
      base = s.scope === scopeRef.current && s.mode ? s.ids : [];
      start = { x: t.clientX + window.scrollX, y: t.clientY + window.scrollY };
      lastPointer = { x: t.clientX, y: t.clientY };
      moved = false;
      touch = {
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        armed: false,
        onItem: !!target.closest('[data-select-id]'),
        timer: window.setTimeout(() => {
          if (!touch) return;
          touch.armed = true;
          // items give their own feedback (context menu trigger); empty areas get it here
          if (!touch.onItem) haptic(8);
        }, TOUCH_HOLD_MS),
      };
      // not passive: once armed, moves must not scroll the page
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      document.addEventListener('touchend', onTouchEnd);
      document.addEventListener('touchcancel', onTouchCancel);
    };

    const onDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      area = ref.current;
      const zone = area && ((from && area.closest(from)) || area);
      if (!zone?.contains(e.target)) return;
      if (e.target.closest(INTERACTIVE) || isTypingTarget(e.target)) return;
      if (e.target.closest(FOREIGN)) return;
      // not on the page's scrollbar
      if (e.clientX >= document.documentElement.clientWidth) return;
      const s = getSelection();
      base = (e.shiftKey || e.ctrlKey || e.metaKey) && s.scope === scopeRef.current ? s.ids : [];
      start = { x: e.clientX + window.scrollX, y: e.clientY + window.scrollY };
      lastPointer = { x: e.clientX, y: e.clientY };
      moved = false;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    };

    document.addEventListener('pointerdown', onDown);
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('touchstart', onTouchStart);
      end();
      endTouch(false);
    };
  }, [ref, enabled, from]);
}

/**
 * Keyboard shortcuts for a selectable list. They only run while nothing is being typed and
 * no modal is open. Handlers receive the selected ids; `paste` receives the pasted text.
 * @param {string} scope
 * @param {{ all?: () => string[], copy?: Function, cut?: Function, paste?: (text: string) => boolean|void,
 *   duplicate?: Function, remove?: Function, open?: Function }} actions
 */
export function useSelectionHotkeys(scope, actions) {
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || isTypingTarget(e.target) || anyLayerOpen()) return;
      // text the user selected on the page keeps the browser's own copy
      if (String(window.getSelection() ?? '').trim()) return;
      const s = getSelection();
      const ids = s.scope === scope ? s.ids : [];
      const a = ref.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const run = (fn, ...args) => {
        if (!fn) return;
        e.preventDefault();
        fn(...args);
      };
      if (mod && key === 'a' && a.all) run(() => setSelection(scope, a.all()));
      else if (!ids.length) return;
      else if (e.key === 'Escape') run(clearSelection);
      else if (mod && key === 'c') run(a.copy, ids);
      else if (mod && key === 'x') run(a.cut, ids);
      else if (mod && key === 'd') run(a.duplicate, ids);
      else if (e.key === 'Delete' || e.key === 'Backspace') run(a.remove, ids);
      else if (e.key === 'Enter' && ids.length === 1 && !e.target.closest?.('button,a,[role="link"],[role="button"]')) run(a.open, ids);
    };
    // Paste uses the paste event (not Ctrl+V) so the text on the system clipboard comes with it
    const onPaste = (e) => {
      if (!ref.current.paste || isTypingTarget(e.target) || anyLayerOpen()) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (ref.current.paste(text) !== false) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('paste', onPaste);
    };
  }, [scope]);

  // leaving the screen drops its selection
  useEffect(() => () => {
    if (getSelection().scope === scope) clearSelection();
  }, [scope]);
}
