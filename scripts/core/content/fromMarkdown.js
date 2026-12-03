import { Marked } from '../../../libs/marked.js';
import { emptyDoc } from './types.js';

/**
 * Converts Markdown (GFM) into a TipTap document.
 * Supported extensions: ==highlight==, <u>, <mark>, <br>, @[youtube](url),
 * and a YouTube URL alone on a line becomes an embedded video.
 */

const highlightExt = {
  name: 'highlight',
  level: 'inline',
  start(src) {
    const i = src.indexOf('==');
    return i < 0 ? undefined : i;
  },
  tokenizer(src) {
    const m = /^==(?=\S)([\s\S]*?\S)==/.exec(src);
    if (!m) return undefined;
    return { type: 'highlight', raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
  },
};
const youtubeExt = {
  name: 'youtube',
  level: 'block',
  start(src) {
    const i = src.indexOf('@[');
    return i < 0 ? undefined : i;
  },
  tokenizer(src) {
    const m = /^@\[(?:youtube|video)\]\(\s*<?([^)\s>]+)>?\s*\)[ \t]*(?:\n+|$)/i.exec(src);
    if (!m) return undefined;
    return { type: 'youtube', raw: m[0], src: m[1] };
  },
};
const md = new Marked({ gfm: true, breaks: false });
md.use({ extensions: [highlightExt, youtubeExt] });
const YOUTUBE_RE = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?|embed\/|shorts\/|live\/)|youtu\.be\/)/i;
export const isYoutubeUrl = (url) => YOUTUBE_RE.test(url.trim());
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&nbsp;': ' ' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (e) => ENTITIES[e] ?? e);
const HTML_MARKS = {
  u: 'underline',
  ins: 'underline',
  mark: 'highlight',
  b: 'bold',
  strong: 'bold',
  i: 'italic',
  em: 'italic',
  s: 'strike',
  del: 'strike',
  strike: 'strike',
  code: 'code',
};
function addMark(marks, mark) {
  return marks.some((m) => m.type === mark.type) ? marks : [...marks, mark];
}
function textNode(text, marks) {
  if (!text) return null;
  const node = { type: 'text', text };
  if (marks.length) node.marks = marks;
  return node;
}

/** Inline nodes; images (blocks) are split out of the paragraph later. */

function inline(tokens, baseMarks = []) {
  const out = [];
  let marks = baseMarks;
  const htmlStack = [];
  for (const tok of tokens ?? []) {
    const t = tok;
    switch (t.type) {
      case 'text':
        if (Array.isArray(t.tokens) && t.tokens.length) out.push(...inline(t.tokens, marks));
        else {
          const n = textNode(decode(String(t.text ?? '')), marks);
          if (n) out.push(n);
        }
        break;
      case 'escape': {
        const n = textNode(decode(String(t.text ?? '')), marks);
        if (n) out.push(n);
        break;
      }
      case 'strong':
        out.push(...inline(t.tokens, addMark(marks, { type: 'bold' })));
        break;
      case 'em':
        out.push(...inline(t.tokens, addMark(marks, { type: 'italic' })));
        break;
      case 'del':
        out.push(...inline(t.tokens, addMark(marks, { type: 'strike' })));
        break;
      case 'highlight':
        out.push(...inline(t.tokens, addMark(marks, { type: 'highlight' })));
        break;
      case 'codespan': {
        const n = textNode(decode(String(t.text ?? '')), addMark(marks, { type: 'code' }));
        if (n) out.push(n);
        break;
      }
      case 'link':
        out.push(
          ...inline(
            t.tokens,
            addMark(marks, { type: 'link', attrs: { href: String(t.href ?? ''), target: '_blank' } }),
          ),
        );
        break;
      case 'image':
        out.push({
          type: 'image',
          attrs: { src: String(t.href ?? ''), alt: String(t.text ?? '') || null, title: t.title ?? null },
        });
        break;
      case 'br':
        out.push({ type: 'hardBreak' });
        break;
      case 'checkbox':
        break;
      case 'html': {
        const raw = String(t.raw ?? t.text ?? '');
        const tag = /^<\s*(\/)?\s*([a-z]+)[^>]*?(\/)?\s*>$/i.exec(raw.trim());
        if (tag) {
          const [, closing, nameRaw] = tag;
          const name = nameRaw.toLowerCase();
          if (name === 'br') {
            out.push({ type: 'hardBreak' });
            break;
          }
          const markType = HTML_MARKS[name];
          if (markType) {
            if (closing) {
              const idx = htmlStack.lastIndexOf(markType);
              if (idx >= 0) {
                htmlStack.splice(idx, 1);
                marks = marks.filter((m) => m.type !== markType || baseMarks.some((b) => b.type === markType));
              }
            } else {
              htmlStack.push(markType);
              marks = addMark(marks, { type: markType });
            }
            break;
          }
        }
        const n = textNode(decode(raw.replace(/<[^>]+>/g, '')), marks);
        if (n) out.push(n);
        break;
      }
      default: {
        if (Array.isArray(t.tokens)) out.push(...inline(t.tokens, marks));
        else if (typeof t.text === 'string') {
          const n = textNode(decode(t.text), marks);
          if (n) out.push(n);
        }
      }
    }
  }
  return out;
}

/** Paragraph(s) from inline content, splitting out images and videos. */
function paragraphs(nodes, attrs) {
  // a lone YouTube URL → embedded video
  const meaningful = nodes.filter((n) => !(n.type === 'text' && !n.text?.trim()));
  if (meaningful.length === 1 && meaningful[0].type === 'text') {
    const n = meaningful[0];
    const link = n.marks?.find((m) => m.type === 'link');
    const url = String(link?.attrs?.href ?? n.text ?? '').trim();
    if (isYoutubeUrl(url) && (link || /^\S+$/.test(url))) return [{ type: 'youtube', attrs: { src: url } }];
  }
  const out = [];
  let current = [];
  const flush = () => {
    // drop leftover line breaks at the start/end
    while (current[0]?.type === 'hardBreak') current.shift();
    while (current[current.length - 1]?.type === 'hardBreak') current.pop();
    if (current.length) out.push({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: current });
    current = [];
  };
  for (const n of nodes) {
    if (n.type === 'image') {
      flush();
      out.push(n);
    } else current.push(n);
  }
  flush();
  return out;
}
function ensureLeadingParagraph(nodes) {
  if (!nodes.length || nodes[0].type !== 'paragraph') return [{ type: 'paragraph' }, ...nodes];
  return nodes;
}
function blocks(tokens) {
  const out = [];
  for (const tok of tokens ?? []) {
    const t = tok;
    switch (t.type) {
      case 'space':
      case 'def':
        break;
      case 'heading':
        out.push({
          type: 'heading',
          attrs: { level: Math.min(3, Math.max(1, Number(t.depth) || 1)) },
          content: inline(t.tokens).filter((n) => n.type !== 'image'),
        });
        break;
      case 'paragraph':
        out.push(...paragraphs(inline(t.tokens)));
        break;
      case 'text':
        out.push(...paragraphs(Array.isArray(t.tokens) ? inline(t.tokens) : inline([t])));
        break;
      case 'list': {
        const list = t;
        const isTask = list.items.some((i) => i.task);
        const itemType = isTask ? 'taskItem' : 'listItem';
        const content = list.items.map((item) => {
          const inner = ensureLeadingParagraph(blocks(item.tokens.filter((x) => x.type !== 'checkbox')));
          // strip a leftover "[ ] " when the lexer kept it
          const first = inner[0]?.content?.[0];
          if (isTask && first?.type === 'text' && first.text) first.text = first.text.replace(/^\[[ xX]\]\s+/, '');
          return { type: itemType, ...(isTask ? { attrs: { checked: !!item.checked } } : {}), content: inner };
        });
        if (isTask) out.push({ type: 'taskList', content });
        else if (list.ordered) out.push({ type: 'orderedList', attrs: { start: Number(list.start) || 1 }, content });
        else out.push({ type: 'bulletList', content });
        break;
      }
      case 'blockquote': {
        const inner = blocks(t.tokens);
        out.push({ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph' }] });
        break;
      }
      case 'code': {
        const text = String(t.text ?? '');
        out.push({
          type: 'codeBlock',
          attrs: { language: t.lang || null },
          ...(text ? { content: [{ type: 'text', text }] } : {}),
        });
        break;
      }
      case 'hr':
        out.push({ type: 'horizontalRule' });
        break;
      case 'youtube':
        out.push({ type: 'youtube', attrs: { src: String(t.src) } });
        break;
      case 'table': {
        const table = t;
        const alignAttr = (i) => {
          const a = table.align[i];
          return a === 'center' || a === 'right' ? { textAlign: a } : undefined;
        };
        const cell = (c, i, type) => {
          const content = inline(c.tokens).filter((n) => n.type !== 'image');
          const attrs = alignAttr(i);
          return {
            type,
            content: [{ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) }],
          };
        };
        out.push({
          type: 'table',
          content: [
            { type: 'tableRow', content: table.header.map((c, i) => cell(c, i, 'tableHeader')) },
            ...table.rows.map((row) => ({ type: 'tableRow', content: row.map((c, i) => cell(c, i, 'tableCell')) })),
          ],
        });
        break;
      }
      case 'html': {
        const raw = String(t.text ?? t.raw ?? '').trim();
        if (/^<hr\s*\/?>$/i.test(raw)) out.push({ type: 'horizontalRule' });
        else {
          const text = decode(raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
          if (text) out.push({ type: 'paragraph', content: [{ type: 'text', text }] });
        }
        break;
      }
      default:
        if (Array.isArray(t.tokens)) out.push(...paragraphs(inline(t.tokens)));
        else if (typeof t.text === 'string' && t.text.trim())
          out.push({ type: 'paragraph', content: [{ type: 'text', text: decode(t.text) }] });
    }
  }
  return out;
}
export function markdownToDoc(markdown) {
  const src = (markdown ?? '').replace(/\r\n?/g, '\n');
  if (!src.trim()) return emptyDoc();
  const tokens = md.lexer(src);
  const content = blocks(tokens);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Plain text → document (one paragraph per line, Markdown is not parsed). */
export function plainTextToDoc(text) {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const content = lines.map((line) =>
    line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' },
  );
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}
