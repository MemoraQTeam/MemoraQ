/**
 * Links in the editor.
 *
 * - A link can be shown as its highlighted URL or as the title of the page it points to
 *   (`display` attribute of the link mark: 'url' | 'title' | null for a plain link).
 * - When a URL is typed or pasted, a small menu offers both options.
 * - Clicking a link opens the link dialog (Ctrl/⌘+click opens the page).
 *
 * Page titles come from Microlink (api.microlink.io), only when the user asks for one: the
 * browser can't read other sites directly. Found titles are remembered on this device.
 */
import { html, createPortal, useEffect, useRef, useState } from '../../libs/react.js';
import { Extension, autoUpdate, computePosition, flip, offset, shift } from '../../libs/tiptap.js';
import { Copy, ExternalLink, Link2, Loader, X } from '../../libs/icons.js';
import { t } from '../i18n/index.js';
import { cx, copyToClipboard, modKey } from '../utils/utils.js';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Segmented } from '../ui/misc.js';
import { toast } from '../ui/uiStore.js';
import { Globe, Unlink } from '../ui/extraIcons.js';

/** Transactions made here: the link menu must not react to them. */
const LINK_META = 'mqLinkDisplay';
const DISPLAYS = ['url', 'title'];

/* ───────────── the `display` attribute ───────────── */

export const LinkDisplay = Extension.create({
  name: 'linkDisplay',
  addGlobalAttributes() {
    return [
      {
        types: ['link'],
        attributes: {
          display: {
            default: null,
            parseHTML: (el) => (DISPLAYS.includes(el.getAttribute('data-display')) ? el.getAttribute('data-display') : null),
            renderHTML: (attrs) => (attrs.display ? { 'data-display': attrs.display } : {}),
          },
        },
      },
    ];
  },
});

/* ───────────── URLs ───────────── */

/** Adds https:// to an address typed without a scheme. */
export function normalizeUrl(value) {
  const v = value.trim();
  if (!v) return '';
  return /^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^:/]+:\d/.test(v) ? v : `https://${v}`;
}

export function isValidUrl(href) {
  try {
    const u = new URL(href);
    if (u.protocol === 'mailto:' || u.protocol === 'tel:') return u.pathname.length > 0;
    return (u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname.includes('.') || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

const bare = (s) =>
  s
    .trim()
    .replace(/^[a-z]+:(\/\/)?/i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '')
    .toLowerCase();

/** True when `text` is the address itself (with or without https://, www. or a final /). */
export const sameUrl = (text, href) => !!text && !!href && bare(text) === bare(href);

const isWebUrl = (href) => /^https?:\/\//i.test(href ?? '');

/** A readable name from the address alone: "github.com", or "Getting started · nodejs.org". */
export function siteName(href) {
  try {
    const u = new URL(href);
    const host = u.hostname.replace(/^www\./, '');
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '')
      .replace(/\.[a-z0-9]{1,5}$/i, '')
      .replace(/[-_+]+/g, ' ')
      .trim();
    // only words, not ids
    if (/^[\p{L}][\p{L}\d ]{2,60}$/u.test(last) && last.includes(' ')) {
      return `${last.charAt(0).toUpperCase()}${last.slice(1)} · ${host}`;
    }
    return host || href;
  } catch {
    return href;
  }
}

/* ───────────── page titles ───────────── */

const TITLE_CACHE_KEY = 'mq-link-titles';
const TITLE_CACHE_LIMIT = 300;
const TITLE_TIMEOUT = 7000;
const pendingTitles = new Map();

function titleCache() {
  try {
    return JSON.parse(localStorage.getItem(TITLE_CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** The title already found for this address on this device, if any. */
export const cachedTitle = (href) => titleCache()[href] ?? null;

function rememberTitle(href, title) {
  try {
    const all = titleCache();
    delete all[href];
    all[href] = title;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - TITLE_CACHE_LIMIT))) delete all[k];
    localStorage.setItem(TITLE_CACHE_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable or full */
  }
}

/** Addresses no outside service can open (this device, the local network). */
function isPrivateHost(href) {
  try {
    const h = new URL(href).hostname;
    return (
      h === 'localhost' ||
      h.endsWith('.local') ||
      h.endsWith('.localhost') ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) ||
      h.startsWith('[')
    );
  } catch {
    return true;
  }
}

/** Title of the page at `href`, or null when it can't be found (offline, no title…). */
export function fetchLinkTitle(href) {
  const known = cachedTitle(href);
  if (known) return Promise.resolve(known);
  if (!isWebUrl(href) || isPrivateHost(href) || !navigator.onLine) return Promise.resolve(null);
  if (pendingTitles.has(href)) return pendingTitles.get(href);
  const promise = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TITLE_TIMEOUT);
    try {
      const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(href)}`, { signal: ctrl.signal });
      if (!res.ok) return null;
      const json = await res.json();
      const title = String(json?.data?.title ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200);
      if (!title || sameUrl(title, href)) return null;
      rememberTitle(href, title);
      return title;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      pendingTitles.delete(href);
    }
  })();
  pendingTitles.set(href, promise);
  return promise;
}

/* ───────────── link ranges ───────────── */

/**
 * Runs of text with the same link in the textblock around `pos`.
 * @returns {{ from: number, to: number, attrs: object, text: string }[]}
 */
function linkRunsAround(doc, pos) {
  const $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
  const block = $pos.parent;
  if (!block.isTextblock) return [];
  const start = $pos.start();
  const runs = [];
  let cur = null;
  block.forEach((node, offset) => {
    const from = start + offset;
    const mark = node.isText ? node.marks.find((m) => m.type.name === 'link') : null;
    if (mark && cur && cur.to === from && cur.attrs.href === mark.attrs.href) {
      cur.to = from + node.nodeSize;
      cur.text += node.text;
    } else if (mark) {
      cur = { from, to: from + node.nodeSize, attrs: mark.attrs, text: node.text };
      runs.push(cur);
    } else {
      cur = null;
    }
  });
  return runs;
}

/** The link that covers from…to (a cursor right before or after a link counts). */
export function linkAt(state, from = state.selection.from, to = state.selection.to) {
  return linkRunsAround(state.doc, from).find((r) => r.from <= from && to <= r.to) ?? null;
}

/**
 * Updates the link at `range` (still pointing to `href`): its address, how it is shown and,
 * when `text` changes, its text. Other marks (bold…) are kept.
 */
function updateLink(editor, range, { href, display, text }) {
  const { state } = editor;
  const type = state.schema.marks.link;
  const current = linkAt(state, range.from, range.to);
  if (!current || current.attrs.href !== range.href) return false;
  const mark = type.create({ ...current.attrs, href: href ?? current.attrs.href, display });
  const tr = state.tr;
  if (text == null || text === current.text) {
    tr.addMark(current.from, current.to, mark);
  } else {
    const keep = (state.doc.nodeAt(current.from)?.marks ?? []).filter((m) => m.type !== type);
    tr.replaceWith(current.from, current.to, state.schema.text(text, [...keep, mark]));
  }
  editor.view.dispatch(tr.setMeta(LINK_META, true).setMeta('preventAutolink', true));
  return true;
}

/** Shows a link as its page title: a provisional name at once, the real title when found. */
function showAsTitle(editor, range) {
  const known = cachedTitle(range.href);
  const provisional = known ?? siteName(range.href);
  if (!updateLink(editor, range, { display: 'title', text: provisional }) || known) return;
  fetchLinkTitle(range.href).then((title) => {
    if (!title || title === provisional || editor.isDestroyed) return;
    // find it again: the text may have moved since
    let found = null;
    editor.state.doc.descendants((node, pos) => {
      if (found || !node.isText || node.text !== provisional) return !found;
      const mark = node.marks.find((m) => m.type.name === 'link');
      if (mark?.attrs.href === range.href && mark.attrs.display === 'title') found = { from: pos, to: pos + node.nodeSize };
      return false;
    });
    if (found) updateLink(editor, { ...found, href: range.href }, { display: 'title', text: title });
  });
}

/**
 * `handleTextInput` prop: text typed right after a link goes outside it. (With autolink on,
 * Tiptap makes links grow as you type at their end.) Typing inside a link still edits it.
 */
export function typeOutsideLink(view, from, to, text) {
  const { state } = view;
  const type = state.schema.marks.link;
  if (!type || from !== to) return false;
  const $from = state.doc.resolve(from);
  const before = $from.nodeBefore && type.isInSet($from.nodeBefore.marks);
  const after = $from.nodeAfter && type.isInSet($from.nodeAfter.marks);
  if (!before || (after && after.attrs.href === before.attrs.href)) return false;
  const marks = (state.storedMarks ?? $from.marks()).filter((m) => m.type !== type);
  view.dispatch(state.tr.setStoredMarks(marks).insertText(text, from, to).scrollIntoView());
  return true;
}

/* ───────────── the menu after typing or pasting a URL ───────────── */

/** A link the autolink or the paste rule just made from a typed/pasted URL, or null. */
function newUrlLink(editor, trs) {
  if (!editor.isEditable || !editor.view.hasFocus()) return null;
  let found = null;
  trs.forEach((tr, i) => {
    tr.steps.forEach((step, j) => {
      const json = step.toJSON();
      if (json.stepType !== 'addMark' || json.mark?.type !== 'link' || json.mark.attrs?.display) return;
      let { from, to } = json;
      for (const m of [tr.mapping.slice(j + 1), ...trs.slice(i + 1).map((x) => x.mapping)]) {
        from = m.map(from, 1);
        to = m.map(to, -1);
      }
      if (from < to) found = { from, to, href: json.mark.attrs?.href };
    });
  });
  if (!found || !isWebUrl(found.href)) return null;
  const { doc, selection } = editor.state;
  if (!sameUrl(doc.textBetween(found.from, found.to, ''), found.href)) return null;
  // right after it: just typed (space/enter) or pasted
  if (selection.head < found.to || selection.head > found.to + 3) return null;
  return found;
}

/** Floating menu shown under a URL that was just typed or pasted. */
export function LinkPrompt({ editor }) {
  const [prompt, setPrompt] = useState(null); // { from, to, href }
  const [active, setActive] = useState(0);
  const promptRef = useRef(null);
  promptRef.current = prompt;
  const floatRef = useRef(null);

  useEffect(() => {
    if (!editor) return undefined;
    const onTransaction = ({ transaction, appendedTransactions = [] }) => {
      const trs = [transaction, ...appendedTransactions];
      if (trs.some((tr) => tr.getMeta(LINK_META))) return;
      if (trs.some((tr) => tr.docChanged)) {
        const found = newUrlLink(editor, trs);
        if (found) {
          setActive(0);
          setPrompt(found);
        } else if (promptRef.current) {
          setPrompt(null); // kept typing: it stays a plain link
        }
        return;
      }
      const p = promptRef.current;
      const head = editor.state.selection.head;
      if (p && (head < p.from || head > p.to + 3)) setPrompt(null);
    };
    const onBlur = () =>
      window.setTimeout(() => {
        if (!floatRef.current?.contains(document.activeElement)) setPrompt(null);
      }, 0);
    editor.on('transaction', onTransaction);
    editor.on('blur', onBlur);
    return () => {
      editor.off('transaction', onTransaction);
      editor.off('blur', onBlur);
    };
  }, [editor]);

  const choose = (kind) => {
    const p = promptRef.current;
    if (!p) return;
    setPrompt(null);
    if (kind === 'url') updateLink(editor, p, { display: 'url' });
    else showAsTitle(editor, p);
    if (!editor.view.hasFocus()) editor.view.focus();
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  // keyboard: ↑/↓ to move, Enter to choose, Esc to keep it as a plain link
  useEffect(() => {
    if (!prompt) return undefined;
    const onKey = (e) => {
      if (!editor.view.dom.contains(e.target)) return;
      const keys = { ArrowDown: 1, ArrowUp: -1, Tab: 1 };
      if (e.key in keys) {
        e.preventDefault();
        e.stopPropagation();
        setActive((a) => (a + keys[e.key] + 2) % 2);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        chooseRef.current(active === 0 ? 'url' : 'title');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPrompt(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [prompt, active, editor]);

  // stays under the end of the link while the page scrolls
  useEffect(() => {
    const floating = floatRef.current;
    if (!prompt || !floating) return undefined;
    const reference = {
      contextElement: editor.view.dom,
      getBoundingClientRect: () => {
        const end = Math.min(prompt.to, editor.state.doc.content.size);
        const c = editor.view.coordsAtPos(end, -1);
        return { x: c.left, y: c.top, left: c.left, top: c.top, right: c.left + 1, bottom: c.bottom, width: 1, height: c.bottom - c.top };
      },
    };
    return autoUpdate(reference, floating, () => {
      computePosition(reference, floating, {
        strategy: 'fixed',
        placement: 'bottom-start',
        middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        Object.assign(floating.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' });
      });
    });
  }, [prompt, editor]);

  if (!prompt) return null;
  const option = (index, kind, Icon, label) => html`
    <button
      type="button"
      role="option"
      aria-selected=${active === index}
      className=${cx('menu-item link-prompt__option', active === index && 'is-active')}
      onMouseEnter=${() => setActive(index)}
      onClick=${() => choose(kind)}
    >
      <span className="menu-item__icon"><${Icon} size=${16} /></span>
      <span className="menu-item__label">${label}</span>
    </button>
  `;
  return createPortal(
    html`
      <div
        ref=${floatRef}
        className="popover link-prompt"
        role="listbox"
        aria-label=${t('editor.linkPrompt.heading')}
        style=${{ visibility: 'hidden' }}
        onMouseDown=${(e) => e.preventDefault()}
      >
        <div className="link-prompt__head">
          <span className="menu-label">${t('editor.linkPrompt.heading')}</span>
          <button type="button" className="icon-btn link-prompt__close" aria-label=${t('common.close')} onClick=${() => setPrompt(null)}>
            <${X} size=${14} />
          </button>
        </div>
        ${option(0, 'url', Link2, t('editor.linkPrompt.url'))}
        ${option(1, 'title', Globe, t('editor.linkPrompt.title'))}
        <div className="link-prompt__hint">${t('editor.linkPrompt.dismiss')}</div>
      </div>
    `,
    document.body,
  );
}

/* ───────────── the link dialog ───────────── */

/**
 * Inserts or edits the link under the cursor/selection: address, shown as URL or title,
 * open, copy, remove.
 */
export function LinkDialog({ editor, open, onClose }) {
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState('url');
  const [text, setText] = useState('');
  const [range, setRange] = useState(null); // the link being edited, or the selected text
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    const { state } = editor;
    const sel = state.selection;
    const link = linkAt(state);
    setError('');
    setNote('');
    setBusy(false);
    if (link) {
      const display = link.attrs.display ?? (sameUrl(link.text, link.attrs.href) ? 'url' : 'title');
      setRange({ ...link, href: link.attrs.href, editing: true });
      setUrl(link.attrs.href);
      setMode(display);
      setText(display === 'title' ? link.text : '');
    } else {
      const selected = sel.empty ? '' : state.doc.textBetween(sel.from, sel.to, ' ');
      setRange(sel.empty ? null : { from: sel.from, to: sel.to, text: selected, editing: false });
      setUrl('');
      setMode(selected ? 'title' : 'url');
      setText(selected);
    }
  }, [open, editor]);

  const href = normalizeUrl(url);
  const editing = !!range?.editing;

  const findTitle = async () => {
    if (!isValidUrl(href)) return setError(t('editor.linkDialog.invalid'));
    setBusy(true);
    setNote('');
    const title = await fetchLinkTitle(href);
    setBusy(false);
    setText(title ?? siteName(href));
    if (!title) setNote(t('editor.linkDialog.noTitle'));
  };

  const removeLink = () => {
    if (!range?.editing) return;
    const type = editor.state.schema.marks.link;
    editor.view.dispatch(editor.state.tr.removeMark(range.from, range.to, type).setMeta(LINK_META, true));
    editor.view.focus();
    onClose();
  };

  const submit = async () => {
    if (!href) {
      if (editing) removeLink();
      else onClose();
      return;
    }
    if (!isValidUrl(href)) {
      setError(t('editor.linkDialog.invalid'));
      return;
    }
    let label;
    if (mode === 'url') {
      const typed = url.trim();
      label = editing && sameUrl(range.text, href) ? range.text : sameUrl(typed, href) ? typed : href;
    } else {
      label = text.trim();
      if (!label) {
        setBusy(true);
        label = (await fetchLinkTitle(href)) ?? siteName(href);
        setBusy(false);
      }
    }
    const type = editor.state.schema.marks.link;
    if (editing) {
      updateLink(editor, range, { href, display: mode, text: label });
    } else {
      const { state } = editor;
      const mark = type.create({ href, display: mode });
      const tr = state.tr;
      const sameBlock = range && state.doc.resolve(range.from).sameParent(state.doc.resolve(range.to));
      if (range && (label === range.text || !sameBlock)) {
        tr.addMark(range.from, range.to, mark);
      } else {
        const keep = range ? (state.doc.nodeAt(range.from)?.marks ?? []).filter((m) => m.type !== type) : [];
        tr.replaceSelectionWith(state.schema.text(label, [...keep, mark]), false);
      }
      // continue typing after the link, without it
      tr.removeStoredMark(type);
      editor.view.dispatch(tr.setMeta(LINK_META, true).setMeta('preventAutolink', true));
    }
    editor.view.focus();
    onClose();
  };

  const copy = async () => {
    if (await copyToClipboard(href)) toast(t('editor.linkDialog.copied'), { tone: 'success' });
  };

  const modeOptions = [
    { value: 'url', label: html`<${Link2} size=${14} /> ${t('editor.linkDialog.asUrl')}` },
    { value: 'title', label: html`<${Globe} size=${14} /> ${t('editor.linkDialog.asTitle')}` },
  ];

  return html`
    <${Modal} open=${open} onClose=${onClose} title=${t('editor.linkDialog.title')} size="sm">
      <form
        className="stack gap-3 link-dialog"
        onSubmit=${(e) => {
          e.preventDefault();
          if (!busy) submit();
        }}
      >
        <label className="field">
          <span className="field__label">${t('editor.linkDialog.url')}</span>
          <input
            data-autofocus
            value=${url}
            onChange=${(e) => {
              setUrl(e.target.value);
              setError('');
            }}
            placeholder="https://…"
            inputMode="url"
            autoComplete="off"
            spellCheck=${false}
            className="input"
            aria-invalid=${!!error}
          />
        </label>
        ${error && html`<p className="form-error">${error}</p>`}

        <div className="field">
          <span className="field__label">${t('editor.linkDialog.showAs')}</span>
          <${Segmented}
            value=${mode}
            onChange=${(next) => {
              setMode(next);
              // choosing "title" with no name yet: look it up right away
              if (next === 'title' && !text.trim() && !busy && isValidUrl(href)) {
                const known = cachedTitle(href);
                if (known) setText(known);
                else findTitle();
              }
            }}
            options=${modeOptions}
            layoutId="link-dialog-mode"
            size="sm"
            className="link-dialog__mode"
          />
        </div>

        ${mode === 'title' &&
        html`
          <div className="link-dialog__title-row">
            <input
              value=${text}
              onChange=${(e) => {
                setText(e.target.value);
                setNote('');
              }}
              placeholder=${t('editor.linkDialog.textPlaceholder')}
              aria-label=${t('editor.linkDialog.text')}
              className="input grow"
            />
            <${Button}
              variant="secondary"
              size="icon"
              onClick=${findTitle}
              disabled=${busy || !href}
              title=${t('editor.linkDialog.fetchTitle')}
              aria-label=${t('editor.linkDialog.fetchTitle')}
              icon=${busy ? html`<${Loader} size=${16} className="spin" />` : html`<${Globe} size=${16} />`}
            />
          </div>
          ${note && html`<p className="field__hint">${note}</p>`}
        `}

        ${editing && html`<p className="field__hint link-dialog__hint">${t('editor.linkDialog.openHint', { key: modKey })}</p>`}

        <div className="link-dialog__actions">
          ${editing &&
          html`
            <div className="link-dialog__tools">
              <${Button}
                variant="ghost"
                size="sm"
                icon=${html`<${ExternalLink} size=${15} />`}
                onClick=${() => isValidUrl(href) && window.open(href, '_blank', 'noopener,noreferrer')}
              >
                ${t('editor.insert.open')}
              </${Button}>
              <${Button} variant="ghost" size="sm" icon=${html`<${Copy} size=${15} />`} onClick=${copy}>
                ${t('editor.linkDialog.copy')}
              </${Button}>
              <${Button} variant="ghost" size="sm" icon=${html`<${Unlink} size=${15} />`} onClick=${removeLink}>
                ${t('editor.linkDialog.remove')}
              </${Button}>
            </div>
          `}
          <${Button} variant="primary" type="submit" disabled=${busy}>
            ${busy ? t('editor.linkDialog.fetching') : editing ? t('common.save') : t('editor.insert.insert')}
          </${Button}>
        </div>
      </form>
    </${Modal}>
  `;
}
