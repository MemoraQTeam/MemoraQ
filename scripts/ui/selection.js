/**
 * Multiple selection for lists and grids (projects, tasks).
 *
 *  - Mouse: drag on an empty area to draw a selection box; Ctrl/⌘-click toggles one item,
 *    Shift-click selects a range. Escape or a click on an empty area clears it.
 *  - Touch: "Select" in an item's context menu (long press) turns on selection mode, where
 *    taps toggle items until the selection is empty or the user taps "Done".
 *
 * A selection belongs to one `scope` (e.g. "projects" or "tasks:<projectId>"), so selecting
 * in one list never mixes with another. Items are found by their `data-select-id` attribute.
 */
import { useEffect, useRef } from '../../libs/react.js';
import { create } from '../../libs/zustand.js';
import { isTypingTarget } from '../utils/utils.js';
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

/**
 * Draws a selection box when the user drags with the mouse on an empty part of `ref`.
 * @param {{ current: HTMLElement|null }} ref  element holding the selectable items
 * @param {string} scope
 * @param {{ enabled?: boolean, from?: string }} [opts]  `from`: selector of a larger ancestor
 *   where the drag may also start (e.g. the page margins around a list)
 */
export function useMarquee(ref, scope, { enabled = true, from } = {}) {
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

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
      setSelection(scopeRef.current, [...base, ...hit]);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };

    const autoScroll = () => {
      clearInterval(scrollTimer);
      scrollTimer = window.setInterval(() => {
        if (!lastPointer) return;
        const edge = 48;
        const dy = lastPointer.y < edge ? -12 : lastPointer.y > window.innerHeight - edge ? 12 : 0;
        if (dy) {
          window.scrollBy(0, dy);
          schedule();
        }
      }, 16);
    };

    const onMove = (e) => {
      lastPointer = { x: e.clientX, y: e.clientY };
      if (!moved) {
        if (Math.hypot(e.clientX + window.scrollX - start.x, e.clientY + window.scrollY - start.y) < 5) return;
        moved = true;
        box = document.createElement('div');
        box.className = 'marquee';
        document.body.appendChild(box);
        document.documentElement.classList.add('is-marquee');
        window.getSelection()?.removeAllRanges();
        autoScroll();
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
        // the click that follows the drag must not clear what was just selected
        const swallow = (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      } else if (!base.length) {
        // a plain click on an empty area clears the selection
        if (getSelection().scope === scopeRef.current) clearSelection();
      }
      start = null;
      box = null;
      moved = false;
    };

    const onDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      area = ref.current;
      const zone = area && ((from && area.closest(from)) || area);
      if (!zone?.contains(e.target)) return;
      if (e.target.closest(INTERACTIVE) || isTypingTarget(e.target)) return;
      if (e.target.closest('.modal, .popover, .context-menu, .selection-bar, .rich-text, .editor')) return;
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
    return () => {
      document.removeEventListener('pointerdown', onDown);
      end();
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
