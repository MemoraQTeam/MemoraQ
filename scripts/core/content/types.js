/**
 * JSON shape of TipTap / ProseMirror documents.
 * @typedef {{ type: string, attrs?: Record<string, any> }} PMMark
 * @typedef {{ type: string, attrs?: Record<string, any>, content?: PMNode[], marks?: PMMark[], text?: string }} PMNode
 * @typedef {{ type: 'doc', content: PMNode[] }} PMDoc
 */

/** @returns {PMDoc} */
export const emptyDoc = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export function isPMDoc(value) {
  return typeof value === 'object' && value !== null && value.type === 'doc' && Array.isArray(value.content);
}

/** @returns {PMDoc} */
export function parseDocJson(json) {
  if (!json) return emptyDoc();
  try {
    const parsed = JSON.parse(json);
    return isPMDoc(parsed) ? parsed : emptyDoc();
  } catch {
    return emptyDoc();
  }
}

/** true when the document has no text and no visible nodes. */
export function isDocEmpty(doc) {
  if (!doc.content.length) return true;
  return doc.content.every(
    (n) => n.type === 'paragraph' && (!n.content || n.content.every((c) => c.type === 'text' && !c.text?.trim())),
  );
}
