/**
 * Hints for content that scrolls sideways (toolbars, tabs, filters, wide tables, code).
 *
 *  - Every horizontal scroller fades out on the side where more content is hidden. Elements are
 *    found automatically (see SELECTOR) and get `data-overflow="start end"`; the fade is CSS.
 *  - Rows of controls also scroll with the mouse wheel (a vertical wheel moves them sideways).
 *  - <HScroll> adds arrow buttons on both sides, for the main toolbars and filter rows.
 */
import { html, useEffect, useRef, useState } from '../../libs/react.js';
import { ChevronLeft, ChevronRight } from '../../libs/icons.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';

/** Rows of controls: they get the fade and the wheel. */
const ROWS = '.segmented, .scroll-x, .emoji-picker__tabs, [data-hscroll]';
/** Content (tables, code): only the fade, the wheel keeps scrolling the page. */
const CONTENT = '.rich-text .tableWrapper, .rich-text pre, .code-block pre';
const SELECTOR = `${ROWS}, ${CONTENT}`;

/**
 * Follows the horizontal overflow of `el` and reports which sides hide content.
 * @param {HTMLElement} el
 * @param {(state: { start: boolean, end: boolean }) => void} onChange
 * @param {{ wheel?: boolean }} [opts]  wheel: a vertical mouse wheel scrolls it sideways
 * @returns {() => void} stop
 */
export function watchOverflow(el, onChange, { wheel = false } = {}) {
  let last = '';
  let raf = 0;
  const measure = () => {
    raf = 0;
    const max = el.scrollWidth - el.clientWidth;
    // scrollLeft is negative in right-to-left layouts
    const pos = Math.abs(el.scrollLeft);
    const state = { start: max > 1 && pos > 1, end: max > 1 && pos < max - 1 };
    const key = `${state.start}${state.end}`;
    if (key === last) return;
    last = key;
    onChange(state);
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(measure);
  };
  const ro = new ResizeObserver(schedule);
  ro.observe(el);
  if (el.firstElementChild) ro.observe(el.firstElementChild);
  if (el.lastElementChild && el.lastElementChild !== el.firstElementChild) ro.observe(el.lastElementChild);
  const mo = new MutationObserver(schedule);
  mo.observe(el, { childList: true, subtree: true });
  const onWheel = (e) => {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 1) return;
    const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY));
    if (next === el.scrollLeft) return; // at the end: let the page scroll
    e.preventDefault();
    el.scrollLeft = next;
  };
  el.addEventListener('scroll', schedule, { passive: true });
  if (wheel) el.addEventListener('wheel', onWheel, { passive: false });
  schedule();
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    mo.disconnect();
    el.removeEventListener('scroll', schedule);
    el.removeEventListener('wheel', onWheel);
  };
}

/* ───────── automatic fades for every horizontal scroller ───────── */

const watched = new Map();

function attach(el) {
  if (watched.has(el) || el.hasAttribute('data-hscroll-managed')) return;
  const stop = watchOverflow(
    el,
    ({ start, end }) => {
      const v = [start && 'start', end && 'end'].filter(Boolean).join(' ');
      if (v) el.setAttribute('data-overflow', v);
      else el.removeAttribute('data-overflow');
    },
    { wheel: el.matches(ROWS) },
  );
  watched.set(el, stop);
}

function sweep() {
  for (const [el, stop] of watched) {
    if (!el.isConnected) {
      stop();
      watched.delete(el);
    }
  }
}

/** Starts watching the page (once, when the app starts). */
export function initScrollHints() {
  let pending = [];
  let raf = 0;
  const flush = () => {
    raf = 0;
    const roots = pending;
    pending = [];
    for (const root of roots) {
      if (!root.isConnected) continue;
      if (root.matches(SELECTOR)) attach(root);
      root.querySelectorAll(SELECTOR).forEach(attach);
    }
    sweep();
  };
  const mo = new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) if (n.nodeType === 1) pending.push(n);
      if (r.removedNodes.length && !raf) raf = requestAnimationFrame(flush);
    }
    if (pending.length && !raf) raf = requestAnimationFrame(flush);
  });
  mo.observe(document.body, { childList: true, subtree: true });
  pending.push(document.body);
  flush();
}

/* ───────── rows with arrow buttons ───────── */

/**
 * A row that scrolls sideways, with an arrow on each side that has hidden content. Extra props
 * go to the scrolling element.
 * @param {{ className?: string, wrapperClassName?: string, children?: any }} props
 */
export function HScroll({ className, wrapperClassName, children, ...rest }) {
  const ref = useRef(null);
  const [o, setO] = useState({ start: false, end: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchOverflow(el, setO, { wheel: true });
  }, []);
  const go = (dir) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(96, el.clientWidth * 0.7), behavior: 'smooth' });
  };
  // the arrows keep the focus (and the editor's selection) where it is: no focus on press
  const arrow = (side) => {
    const visible = side === 'start' ? o.start : o.end;
    return html`
      <button
        type="button"
        tabIndex=${-1}
        className=${cx('hscroll__arrow', `hscroll__arrow--${side}`, visible && 'is-visible')}
        aria-hidden=${!visible}
        aria-label=${side === 'start' ? t('common.scrollLeft') : t('common.scrollRight')}
        onMouseDown=${(e) => e.preventDefault()}
        onClick=${() => go(side === 'start' ? -1 : 1)}
      >
        ${side === 'start' ? html`<${ChevronLeft} size=${16} />` : html`<${ChevronRight} size=${16} />`}
      </button>
    `;
  };
  return html`
    <div className=${cx('hscroll', o.start && 'has-start', o.end && 'has-end', wrapperClassName)}>
      <div ref=${ref} data-hscroll-managed="" className=${cx(className, 'no-scrollbar')} ...${rest}>${children}</div>
      ${arrow('start')} ${arrow('end')}
    </div>
  `;
}
