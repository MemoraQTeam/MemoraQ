import { markdownToDoc, plainTextToDoc } from './fromMarkdown.js';
import { docToMarkdown } from './toMarkdown.js';
import { docToText, excerptFromText } from './text.js';
import { emptyDoc, isDocEmpty, isPMDoc, parseDocJson } from './types.js';

export * from './types.js';
export * from './text.js';
export { docToMarkdown } from './toMarkdown.js';
export { markdownToDoc, plainTextToDoc, isYoutubeUrl } from './fromMarkdown.js';

export const CONTENT_FORMATS = /** @type {const} */ (['json', 'markdown', 'text']);

/**
 * Flexible content input for the API:
 *  - string → read as Markdown
 *  - TipTap document `{ type: 'doc', content: [...] }`
 *  - explicit `{ format, value }`
 */
export function contentInputToDoc(input) {
  if (input == null) return emptyDoc();
  if (typeof input === 'string') return markdownToDoc(input);
  if (isPMDoc(input)) return input;
  const { format, value } = input;
  if (format === 'json') {
    if (typeof value === 'string') return parseDocJson(value);
    return isPMDoc(value) ? value : emptyDoc();
  }
  if (typeof value !== 'string') return isPMDoc(value) ? value : emptyDoc();
  return format === 'text' ? plainTextToDoc(value) : markdownToDoc(value);
}

/** @returns {{ json: string, text: string, excerpt: string, empty: boolean }} */
export function serializeDoc(doc) {
  const text = docToText(doc);
  return { json: JSON.stringify(doc), text, excerpt: excerptFromText(text), empty: isDocEmpty(doc) };
}

export function renderDoc(doc, format) {
  if (format === 'json') return doc;
  if (format === 'text') return docToText(doc);
  return docToMarkdown(doc);
}

/** Appends the blocks of `addition` to the end of `doc` (dropping trailing empty paragraphs). */
export function appendDoc(doc, addition) {
  const base = isDocEmpty(doc) ? [] : [...doc.content];
  while (base.length) {
    const last = base[base.length - 1];
    if (last.type === 'paragraph' && !last.content?.length) base.pop();
    else break;
  }
  return { type: 'doc', content: [...base, ...addition.content] };
}

export function prependDoc(doc, addition) {
  const base = isDocEmpty(doc) ? [] : doc.content;
  return { type: 'doc', content: [...addition.content, ...base] };
}
