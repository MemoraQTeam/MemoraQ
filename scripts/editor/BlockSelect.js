/**
 * Block selection for the rich text editor.
 *
 *  - Mouse: drag on an empty part of the page (side margins, the space between or below the
 *    blocks) to draw a box. Every block it crosses is selected, as a normal editor selection,
 *    so Delete, Ctrl+C / Ctrl+X, typing, the toolbar and the right-click menu act on them.
 *  - Fingers: press and hold on an empty part, then drag.
 *  - A plain click on an empty part puts the cursor on the nearest line, or at the end when
 *    the click is below the text.
 *
 * Selected blocks are highlighted by a layer drawn over the editor (outside ProseMirror's DOM,
 * which must not be touched), until the selection changes.
 */
import { useEffect } from '../../libs/react.js';
import { haptic, isTypingTarget } from '../utils/utils.js';
import { anyLayerOpen } from '../ui/layers.js';
import { TOUCH_HOLD_MS } from '../ui/selection.js';

/** Presses on these keep their own behavior. */
const CONTROLS =
  'a,button,input,textarea,select,label,[role="button"],[role="link"],[role="tab"],[data-select-id],[data-no-marquee],.editor__toolbar,.media-toolbar,.mtb,.popover,.context-menu,.selection-bar';

/**
 * Puts the cursor at the end of the document. When the document ends with something that
 * cannot hold text (image, video, table, list…), an empty paragraph is added first.
 */
export function focusEnd(editor) {
  const last = editor.state.doc.lastChild;
  const chain = editor.chain();
  if (last && !(last.type.name === 'paragraph' || last.type.name === 'heading')) {
    chain.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' });
  }
  chain.focus('end').run();
}

function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return null; // the page itself
}

/** Top-level blocks of the document with their DOM element. */
function blocksOf(view) {
  const out = [];
  view.state.doc.forEach((node, pos) => {
    const dom = view.nodeDOM(pos);
    if (dom instanceof Element) out.push({ pos, node, dom });
  });
  return out;
}

/**
 * @param {any} editor                 Tiptap editor
 * @param {{ current: HTMLElement|null }} wrapperRef  the `.editor` element
 * @param {{ current: HTMLElement|null }} layerRef    empty element inside it for the highlights
 * @param {{ zone?: string }} [opts]   selector of a larger ancestor where a drag may start
 */
export function useBlockSelect(editor, wrapperRef, layerRef, { zone } = {}) {
  useEffect(() => {
    if (!editor) return;
    const view = editor.view;
    /** { from, to, blocks: [{ pos, size }] } while blocks chosen with a box are selected */
    let active = null;
    /** gesture in progress */
    let g = null;

    const zoneEl = () => {
      const w = wrapperRef.current;
      return w ? (zone && w.closest(zone)) || w : null;
    };
    const eligible = (target) => {
      const z = zoneEl();
      if (!editor.isEditable || !(target instanceof Element) || !z?.contains(target) || anyLayerOpen()) return false;
      if (target === view.dom) return true;
      if (view.dom.contains(target)) return false; // text, images, tables…
      if (target.closest(CONTROLS) || isTypingTarget(target)) return false;
      return true;
    };

    /* ── coordinates relative to the scrolled content, so the box grows while it scrolls ── */
    const origin = (sc) => {
      if (!sc) return { x: -window.scrollX, y: -window.scrollY };
      const r = sc.getBoundingClientRect();
      return { x: r.left - sc.scrollLeft, y: r.top - sc.scrollTop };
    };
    const toContent = (x, y) => {
      const o = origin(g.scroller);
      return { x: x - o.x, y: y - o.y };
    };

    /* ── highlight layer ── */
    const drawHighlights = (doms) => {
      const layer = layerRef.current;
      const wrap = wrapperRef.current;
      if (!layer || !wrap) return;
      const base = wrap.getBoundingClientRect();
      const parts = doms.map((dom) => {
        const r = dom.getBoundingClientRect();
        return `<div class="block-select__item" style="transform:translate(${Math.round(r.left - base.left - 6)}px,${Math.round(
          r.top - base.top - 3,
        )}px);width:${Math.round(r.width + 12)}px;height:${Math.round(r.height + 6)}px"></div>`;
      });
      layer.innerHTML = parts.join('');
      // (on the layer, not the wrapper: React owns the wrapper's class names)
      if (doms.length) layer.dataset.active = '';
      else delete layer.dataset.active;
    };
    const clearActive = () => {
      active = null;
      drawHighlights([]);
    };
    const redrawActive = () => {
      if (!active) return;
      const doms = active.blocks.map((b) => view.nodeDOM(b.pos)).filter((d) => d instanceof Element);
      drawHighlights(doms);
    };

    /* ── the box ── */
    const hitBlocks = () => {
      const a = g.start;
      const b = toContent(g.last.x, g.last.y);
      const o = origin(g.scroller);
      // blocks are picked by height only: a box drawn in the margin beside them selects them too
      const top = Math.min(a.y, b.y) + o.y;
      const bottom = Math.max(a.y, b.y) + o.y;
      return blocksOf(view).filter(({ dom }) => {
        const r = dom.getBoundingClientRect();
        return r.bottom > top && r.top < bottom;
      });
    };
    const paint = () => {
      g.raf = 0;
      const a = g.start;
      const b = toContent(g.last.x, g.last.y);
      const o = origin(g.scroller);
      const left = Math.min(a.x, b.x) + o.x;
      const top = Math.min(a.y, b.y) + o.y;
      g.box.style.transform = `translate(${left}px, ${top}px)`;
      g.box.style.width = `${Math.abs(a.x - b.x)}px`;
      g.box.style.height = `${Math.abs(a.y - b.y)}px`;
      g.hits = hitBlocks();
      drawHighlights(g.hits.map((h) => h.dom));
    };
    const schedule = () => {
      if (g && !g.raf) g.raf = requestAnimationFrame(paint);
    };
    const beginBox = () => {
      g.moved = true;
      g.box = document.createElement('div');
      g.box.className = 'marquee';
      document.body.appendChild(g.box);
      document.documentElement.classList.add('is-marquee');
      window.getSelection()?.removeAllRanges();
      active = null;
      g.scrollTimer = window.setInterval(() => {
        if (!g) return;
        const bounds = g.scroller ? g.scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
        const edgeTop = g.touch ? 72 : 48;
        const edgeBottom = g.touch ? 120 : 48;
        const dy = g.last.y < bounds.top + edgeTop ? -12 : g.last.y > bounds.bottom - edgeBottom ? 12 : 0;
        if (!dy) return;
        if (g.scroller) g.scroller.scrollTop += dy;
        else window.scrollBy(0, dy);
        schedule();
      }, 16);
    };

    /** Turns the blocks under the box into the editor selection. */
    const commit = (hits) => {
      if (!hits.length) return;
      const first = hits[0];
      const last = hits[hits.length - 1];
      const from = first.pos;
      const to = last.pos + last.node.nodeSize;
      const chain = editor.chain().focus(undefined, { scrollIntoView: false });
      if (hits.length === 1 && first.node.isAtom) chain.setNodeSelection(from);
      else chain.setTextSelection({ from, to });
      chain.run();
      const sel = editor.state.selection;
      active = { from: sel.from, to: sel.to, blocks: hits.map((h) => ({ pos: h.pos })) };
      redrawActive();
    };

    /** A click (no drag) on an empty part: cursor on the nearest line, or at the end. */
    const placeCursor = (x, y) => {
      const r = view.dom.getBoundingClientRect();
      const lastBlock = view.dom.lastElementChild?.getBoundingClientRect();
      if (y > (lastBlock ? lastBlock.bottom : r.top)) return focusEnd(editor);
      if (y < r.top) return;
      const hit = view.posAtCoords({ left: Math.min(Math.max(x, r.left + 2), r.right - 2), top: y });
      if (!hit) return;
      const node = hit.inside >= 0 ? editor.state.doc.nodeAt(hit.inside) : null;
      const chain = editor.chain().focus(undefined, { scrollIntoView: false });
      if (node?.isAtom && !node.isInline) chain.setNodeSelection(hit.inside);
      else chain.setTextSelection(hit.pos);
      chain.run();
    };

    const finish = (commitBox) => {
      if (!g) return;
      clearTimeout(g.holdTimer);
      clearInterval(g.scrollTimer);
      cancelAnimationFrame(g.raf);
      const { moved, box } = g;
      if (moved) {
        box?.remove();
        document.documentElement.classList.remove('is-marquee');
        if (commitBox) {
          paint();
          commit(g.hits);
        } else drawHighlights([]);
        // the click that ends the drag must not move the cursor
        const swallow = (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), g.touch ? 400 : 0);
      }
      g = null;
    };

    /* ── mouse (and the mouse events a tap produces) ── */
    const onMouseMove = (e) => {
      if (!g) return;
      g.last = { x: e.clientX, y: e.clientY };
      if (!g.moved) {
        if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
        beginBox();
      }
      schedule();
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (!g) return;
      const clicked = !g.moved;
      const { x, y } = g;
      finish(true);
      if (clicked) {
        // after the browser's own handling of the press, so the cursor is not moved again
        requestAnimationFrame(() => placeCursor(x, y));
      }
    };
    const onMouseDown = (e) => {
      if (e.button !== 0 || g || !eligible(e.target)) return;
      if (e.clientX >= document.documentElement.clientWidth) return; // page scrollbar
      // inside the editor the press must not start a text selection or move the cursor
      if (wrapperRef.current?.contains(e.target)) e.preventDefault();
      g = { touch: false, x: e.clientX, y: e.clientY, last: { x: e.clientX, y: e.clientY }, moved: false, raf: 0, hits: [] };
      g.scroller = scrollParent(view.dom);
      g.start = toContent(e.clientX, e.clientY);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };

    /* ── fingers: hold still, then drag ── */
    const touchOf = (e) => (g ? [...e.changedTouches].find((t) => t.identifier === g.id) : null);
    const endTouch = (commitBox) => {
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchCancel);
      finish(commitBox);
    };
    const onTouchMove = (e) => {
      const t = touchOf(e);
      if (!t) return;
      if (!g.armed) {
        if (Math.hypot(t.clientX - g.x, t.clientY - g.y) > 10) endTouch(false); // a scroll
        return;
      }
      if (e.cancelable) e.preventDefault();
      g.last = { x: t.clientX, y: t.clientY };
      if (!g.moved) {
        if (Math.hypot(t.clientX - g.x, t.clientY - g.y) < 8) return;
        beginBox();
      }
      schedule();
    };
    const onTouchEnd = (e) => {
      if (touchOf(e)) endTouch(true);
    };
    const onTouchCancel = () => endTouch(false);
    const onTouchStart = (e) => {
      if (g) endTouch(false);
      if (e.touches.length !== 1 || !eligible(e.target)) return;
      const t = e.touches[0];
      g = { touch: true, id: t.identifier, x: t.clientX, y: t.clientY, last: { x: t.clientX, y: t.clientY }, moved: false, armed: false, raf: 0, hits: [] };
      g.scroller = scrollParent(view.dom);
      g.start = toContent(t.clientX, t.clientY);
      g.holdTimer = window.setTimeout(() => {
        if (!g) return;
        g.armed = true;
        haptic(8);
      }, TOUCH_HOLD_MS);
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      document.addEventListener('touchend', onTouchEnd);
      document.addEventListener('touchcancel', onTouchCancel);
    };

    /* ── keep the highlight in step with the editor ── */
    const onTransaction = ({ transaction }) => {
      if (!active) return;
      const sel = editor.state.selection;
      if (transaction.docChanged || sel.from !== active.from || sel.to !== active.to) clearActive();
      else redrawActive();
    };
    const onKey = (e) => {
      if (active && e.key === 'Escape' && view.hasFocus()) {
        e.preventDefault();
        editor.commands.setTextSelection(active.from);
      }
    };
    const onResize = () => redrawActive();

    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    editor.on('transaction', onTransaction);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      editor.off('transaction', onTransaction);
      if (g) endTouch(false);
    };
  }, [editor, wrapperRef, layerRef, zone]);
}
