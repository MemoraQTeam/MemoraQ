/**
 * Images and YouTube videos that can be resized and laid out in the text, like in a word
 * processor:
 *
 *   size   width in % of the page (10–100); null = natural size for images, full width for videos
 *   align  'left' | 'center' | 'right'      on their own line
 *          'wrapLeft' | 'wrapRight'         floating, with the text flowing around them
 *
 * Selecting a media node shows handles on its sides to resize it (the size snaps to 25/50/75/100%).
 * On phones media always take the full width and cannot be resized.
 */
import { Image, Youtube } from '../../libs/tiptap.js';

export const MEDIA_TYPES = ['image', 'youtube'];
export const ALIGNS = ['left', 'center', 'right', 'wrapLeft', 'wrapRight'];
const SNAPS = [25, 33, 50, 66, 75, 100];
const isPhone = () => window.matchMedia('(max-width: 639px)').matches;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const mediaAttributes = {
  size: {
    default: null,
    parseHTML: (el) => {
      const v = parseFloat(el.getAttribute('data-size') ?? '');
      return Number.isFinite(v) && v >= 10 && v <= 100 ? Math.round(v) : null;
    },
    renderHTML: (a) => (a.size ? { 'data-size': a.size, style: `width: ${a.size}%` } : {}),
  },
  align: {
    default: 'center',
    parseHTML: (el) => (ALIGNS.includes(el.getAttribute('data-align')) ? el.getAttribute('data-align') : 'center'),
    renderHTML: (a) => (a.align && a.align !== 'center' ? { 'data-align': a.align } : {}),
  },
};

/** YouTube URL → privacy-enhanced embed URL (null when it is not a video link). */
export function youtubeEmbedUrl(src) {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(src) ? src : `https://${src}`);
    let id = '';
    if (u.hostname.endsWith('youtu.be')) id = u.pathname.slice(1).split('/')[0];
    else if (u.pathname.startsWith('/watch')) id = u.searchParams.get('v') ?? '';
    else id = /\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname)?.[1] ?? '';
    if (!/^[\w-]{6,}$/.test(id)) return null;
    const params = new URLSearchParams({ rel: '0', modestbranding: '1' });
    const start = parseInt(u.searchParams.get('t') ?? u.searchParams.get('start') ?? '', 10);
    if (start > 0) params.set('start', String(start));
    return `https://www.youtube-nocookie.com/embed/${id}?${params}`;
  } catch {
    return null;
  }
}

/** Changes attributes of the media node at `pos` and keeps it selected. */
export function setMediaAttrs(editor, pos, attrs) {
  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      const node = tr.doc.nodeAt(pos);
      if (!node || !MEDIA_TYPES.includes(node.type.name)) return false;
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
      return true;
    })
    .setNodeSelection(pos)
    .run();
}

/** DOM node view shared by images and videos. */
class MediaView {
  constructor({ node, editor, getPos }) {
    this.node = node;
    this.editor = editor;
    this.getPos = getPos;
    const kind = node.type.name;

    this.dom = document.createElement('div');
    this.dom.className = `media media--${kind}`;
    this.dom.contentEditable = 'false';

    if (kind === 'image') {
      this.img = document.createElement('img');
      this.img.className = 'media__img';
      this.img.loading = 'lazy';
      this.img.decoding = 'async';
      this.dom.append(this.img);
    } else {
      this.frame = document.createElement('div');
      this.frame.className = 'media__frame';
      this.iframe = document.createElement('iframe');
      this.iframe.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
      this.iframe.allowFullscreen = true;
      this.iframe.loading = 'lazy';
      this.iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      // the shield turns the first click into "select the video"; once selected it can be played
      const shield = document.createElement('div');
      shield.className = 'media__shield';
      this.frame.append(this.iframe, shield);
      this.dom.append(this.frame);
    }

    for (const side of ['left', 'right']) {
      const h = document.createElement('span');
      h.className = `media__handle media__handle--${side}`;
      h.dataset.side = side;
      h.addEventListener('pointerdown', (e) => this.startResize(e, side));
      this.dom.append(h);
    }
    this.badge = document.createElement('span');
    this.badge.className = 'media__badge';
    this.dom.append(this.badge);

    this.render();
  }

  render() {
    const { size, align, src, alt, title } = this.node.attrs;
    this.dom.dataset.align = ALIGNS.includes(align) ? align : 'center';
    this.dom.style.width = size ? `${size}%` : '';
    this.dom.classList.toggle('has-size', !!size);
    if (this.img) {
      if (this.img.getAttribute('src') !== src) this.img.src = src ?? '';
      this.img.alt = alt ?? '';
      if (title) this.img.title = title;
      else this.img.removeAttribute('title');
    } else {
      const url = youtubeEmbedUrl(src ?? '') ?? 'about:blank';
      if (this.iframe.getAttribute('src') !== url) this.iframe.src = url;
    }
  }

  update(node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (!this.resizing) this.render();
    return true;
  }

  selectNode() {
    this.dom.classList.add('is-selected');
  }

  deselectNode() {
    this.dom.classList.remove('is-selected');
  }

  startResize(e, side) {
    if (isPhone() || e.button !== 0 || !this.editor.isEditable) return;
    e.preventDefault();
    e.stopPropagation();
    const root = this.editor.view.dom;
    const cs = getComputedStyle(root);
    const pageWidth = root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const startW = this.dom.getBoundingClientRect().width;
    const startX = e.clientX;
    const align = this.dom.dataset.align;
    // a centred item grows on both sides, so the pointer moves half as much
    const factor = align === 'center' ? 2 : 1;
    const dir = side === 'right' ? 1 : -1;
    let pct = (startW / pageWidth) * 100;
    this.resizing = true;
    this.dom.classList.add('is-resizing');
    document.documentElement.classList.add('is-resizing-media');
    e.target.setPointerCapture?.(e.pointerId);

    const move = (ev) => {
      const w = startW + (ev.clientX - startX) * dir * factor;
      pct = clamp((w / pageWidth) * 100, 10, 100);
      const snap = SNAPS.find((s) => Math.abs(s - pct) < 1.6);
      if (snap) pct = snap;
      this.dom.style.width = `${pct}%`;
      this.badge.textContent = `${Math.round(pct)}%`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.resizing = false;
      this.dom.classList.remove('is-resizing');
      document.documentElement.classList.remove('is-resizing-media');
      const pos = this.getPos();
      if (typeof pos === 'number') setMediaAttrs(this.editor, pos, { size: Math.round(pct) });
    };
    this.badge.textContent = `${Math.round(pct)}%`;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  stopEvent(e) {
    // the handles are ours; everything else (click to select, drag to move) goes to the editor
    return !!e.target?.closest?.('.media__handle');
  }

  ignoreMutation() {
    return true;
  }
}

const nodeView = () => (props) => new MediaView(props);

export const MediaImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), ...mediaAttributes };
  },
  addNodeView: nodeView,
});

export const MediaYoutube = Youtube.extend({
  addAttributes() {
    return { ...this.parent?.(), ...mediaAttributes };
  },
  addNodeView: nodeView,
});
