const LEAF_BLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'horizontalRule', 'image', 'youtube']);

function inlineText(node) {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(inlineText).join('');
}

function walk(node, out) {
  if (node.type === 'tableRow') {
    const cells = (node.content ?? []).map((cell) =>
      (cell.content ?? [])
        .map((c) => inlineText(c))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    );
    out.push(cells.join(' | '));
    return;
  }
  if (node.type === 'image') {
    const alt = node.attrs?.alt || '';
    if (alt) out.push(alt);
    return;
  }
  if (LEAF_BLOCKS.has(node.type)) {
    const t = inlineText(node);
    if (t.trim()) out.push(t);
    return;
  }
  if (node.type === 'text' || node.type === 'hardBreak') {
    out.push(inlineText(node));
    return;
  }
  node.content?.forEach((c) => walk(c, out));
}

/** Plain text of a document (one block per line). */
export function docToText(doc) {
  const out = [];
  walk(doc, out);
  return out.join('\n').trim();
}

/** Short single-line excerpt. */
export function excerptFromText(text, max = 160) {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

export function countWords(text) {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}
