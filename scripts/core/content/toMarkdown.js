/**
 * Serializes a TipTap document to Markdown (GFM + extensions):
 *  ==highlight==, <u>underline</u>, @[youtube](url), - [ ] tasks.
 * Alignment and indentation have no Markdown equivalent and are dropped.
 */

function escapeText(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/([*_`[\]])/g, '\\$1')
    .replace(/~~/g, '\\~\\~')
    .replace(/==/g, '\\=\\=')
    .replace(/</g, '&lt;');
}
function escapeLineStart(line) {
  return line.replace(/^(\s*)(#{1,6}\s|[-+]\s|\d+[.)]\s|>\s?)/, '$1\\$2');
}
const markOrder = ['link', 'bold', 'italic', 'strike', 'underline', 'highlight', 'code'];
function wrap(text, marks) {
  if (!text) return '';
  const code = marks.some((m) => m.type === 'code');
  let inner = code ? text : escapeText(text);
  if (code) {
    const ticks = text.includes('`') ? '``' : '`';
    inner = `${ticks}${text}${ticks}`;
  }
  // move spaces outside the delimiters
  const lead = inner.match(/^\s*/)?.[0] ?? '';
  const trail = inner.match(/\s*$/)?.[0] ?? '';
  let core = inner.slice(lead.length, inner.length - trail.length);
  if (!core) return inner;
  const sorted = [...marks].sort((a, b) => markOrder.indexOf(b.type) - markOrder.indexOf(a.type));
  for (const m of sorted) {
    switch (m.type) {
      case 'bold':
        core = `**${core}**`;
        break;
      case 'italic':
        core = `*${core}*`;
        break;
      case 'strike':
        core = `~~${core}~~`;
        break;
      case 'underline':
        core = `<u>${core}</u>`;
        break;
      case 'highlight':
        core = `==${core}==`;
        break;
    }
  }
  return lead + core + trail;
}
function inline(nodes, inTable = false) {
  if (!nodes) return '';
  let out = '';
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (node.type === 'hardBreak') {
      out += inTable ? '<br>' : '  \n';
      i++;
      continue;
    }
    if (node.type !== 'text') {
      i++;
      continue;
    }
    const link = node.marks?.find((m) => m.type === 'link');
    if (link) {
      const href = String(link.attrs?.href ?? '');
      let label = '';
      while (i < nodes.length && nodes[i].type === 'text') {
        const l = nodes[i].marks?.find((m) => m.type === 'link');
        if (!l || l.attrs?.href !== href) break;
        label += wrap(
          nodes[i].text ?? '',
          (nodes[i].marks ?? []).filter((m) => m.type !== 'link'),
        );
        i++;
      }
      out += `[${label}](${href.replace(/\)/g, '%29').replace(/ /g, '%20')})`;
      continue;
    }
    out += wrap(node.text ?? '', node.marks ?? []);
    i++;
  }
  return inTable ? out.replace(/\|/g, '\\|').replace(/\n/g, ' ') : out;
}
function indentLines(text, prefix, firstPrefix) {
  return text
    .split('\n')
    .map((line, idx) => (idx === 0 ? (firstPrefix ?? prefix) : line ? prefix : '') + (idx === 0 ? line : line))
    .join('\n');
}
function listItems(node, kind) {
  const start = Number(node.attrs?.start ?? 1) || 1;
  return (node.content ?? [])
    .map((item, idx) => {
      const marker =
        kind === 'ordered' ? `${start + idx}. ` : kind === 'task' ? `- [${item.attrs?.checked ? 'x' : ' '}] ` : '- ';
      const pad = ' '.repeat(kind === 'ordered' ? marker.length : 2);
      const body = (item.content ?? [])
        .map((c) => block(c))
        .filter((s) => s !== '')
        .join('\n');
      return indentLines(body || '', pad, marker);
    })
    .join('\n');
}
function table(node) {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map(
      (cell) =>
        (cell.content ?? [])
          .map((p) => inline(p.content, true))
          .join('<br>')
          .trim() || ' ',
    ),
  );
  if (!rows.length) return '';
  const cols = Math.max(...rows.map((r) => r.length));
  const norm = rows.map((r) => [...r, ...Array(cols - r.length).fill(' ')]);
  const firstRow = node.content?.[0];
  const aligns = (firstRow?.content ?? []).map((cell) => {
    const a = cell.content?.[0]?.attrs?.textAlign;
    return a === 'center' ? ':---:' : a === 'right' ? '---:' : '---';
  });
  while (aligns.length < cols) aligns.push('---');
  const line = (cells) => `| ${cells.join(' | ')} |`;
  return [line(norm[0]), line(aligns), ...norm.slice(1).map(line)].join('\n');
}
function block(node) {
  switch (node.type) {
    case 'paragraph':
      return escapeLineStart(inline(node.content));
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `${'#'.repeat(level)} ${inline(node.content)}`;
    }
    case 'blockquote': {
      const inner = (node.content ?? []).map(block).join('\n\n');
      return inner
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n');
    }
    case 'codeBlock': {
      const lang = node.attrs?.language || '';
      const code = (node.content ?? []).map((c) => c.text ?? '').join('');
      const fence = code.includes('```') ? '~~~' : '```';
      return `${fence}${lang}\n${code}\n${fence}`;
    }
    case 'horizontalRule':
      return '---';
    case 'image': {
      const src = String(node.attrs?.src ?? '');
      const alt = String(node.attrs?.alt ?? '');
      const title = node.attrs?.title ? ` "${String(node.attrs.title).replace(/"/g, '\\"')}"` : '';
      return src ? `![${alt}](${src}${title})` : '';
    }
    case 'youtube': {
      const src = String(node.attrs?.src ?? '');
      return src ? `@[youtube](${src})` : '';
    }
    case 'bulletList':
      return listItems(node, 'bullet');
    case 'orderedList':
      return listItems(node, 'ordered');
    case 'taskList':
      return listItems(node, 'task');
    case 'table':
      return table(node);
    default:
      return node.content ? node.content.map(block).join('\n\n') : (node.text ?? '');
  }
}
export function docToMarkdown(doc) {
  return (doc.content ?? [])
    .map(block)
    .filter((s) => s.trim() !== '')
    .join('\n\n')
    .trim();
}
