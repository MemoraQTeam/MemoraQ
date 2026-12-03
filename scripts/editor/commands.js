import { html } from '../../libs/react.js';
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table as TableIcon,
  Youtube,
} from '../../libs/icons.js';

/** @typedef {'link' | 'image' | 'youtube'} InsertKind */

/**
 * @typedef {object} BlockCommand
 * @property {string} id           also the i18n key: `editor.blocks.<id>.title` / `.description`
 * @property {string} keywords     extra search words (English and Spanish, so search works in both)
 * @property {any} icon
 * @property {(editor: any, range: any, request: (kind: InsertKind) => void) => void} run
 */

const chainAt = (editor, range) => {
  const c = editor.chain().focus();
  return range ? c.deleteRange(range) : c;
};

const icon = (Icon) => html`<${Icon} size=${18} />`;

/** Blocks that can be inserted (the "/" menu). @type {BlockCommand[]} */
export const BLOCK_COMMANDS = [
  {
    id: 'text',
    keywords: 'text paragraph p texto parrafo',
    icon: icon(Pilcrow),
    run: (e, r) => chainAt(e, r).setParagraph().run(),
  },
  {
    id: 'h1',
    keywords: 'title h1 heading titulo encabezado',
    icon: icon(Heading1),
    run: (e, r) => chainAt(e, r).setNode('heading', { level: 1 }).run(),
  },
  {
    id: 'h2',
    keywords: 'subtitle h2 heading subtitulo',
    icon: icon(Heading2),
    run: (e, r) => chainAt(e, r).setNode('heading', { level: 2 }).run(),
  },
  {
    id: 'h3',
    keywords: 'h3 heading section seccion encabezado',
    icon: icon(Heading3),
    run: (e, r) => chainAt(e, r).setNode('heading', { level: 3 }).run(),
  },
  {
    id: 'bullet',
    keywords: 'bullet list ul lista vinetas',
    icon: icon(List),
    run: (e, r) => chainAt(e, r).toggleBulletList().run(),
  },
  {
    id: 'ordered',
    keywords: 'numbered ordered list ol lista numerada numeros',
    icon: icon(ListOrdered),
    run: (e, r) => chainAt(e, r).toggleOrderedList().run(),
  },
  {
    id: 'todo',
    keywords: 'todo checklist tasks check tareas casillas',
    icon: icon(CheckSquare),
    run: (e, r) => chainAt(e, r).toggleTaskList().run(),
  },
  {
    id: 'quote',
    keywords: 'quote blockquote cita',
    icon: icon(Quote),
    run: (e, r) => chainAt(e, r).toggleBlockquote().run(),
  },
  {
    id: 'code',
    keywords: 'code pre codigo',
    icon: icon(Code2),
    run: (e, r) => chainAt(e, r).toggleCodeBlock().run(),
  },
  {
    id: 'divider',
    keywords: 'divider line hr separator separador linea',
    icon: icon(Minus),
    run: (e, r) => chainAt(e, r).setHorizontalRule().run(),
  },
  {
    id: 'table',
    keywords: 'table grid tabla',
    icon: icon(TableIcon),
    run: (e, r) => chainAt(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'image',
    keywords: 'image picture photo url imagen foto',
    icon: icon(ImageIcon),
    run: (e, r, req) => {
      chainAt(e, r).run();
      req('image');
    },
  },
  {
    id: 'youtube',
    keywords: 'youtube video embed',
    icon: icon(Youtube),
    run: (e, r, req) => {
      chainAt(e, r).run();
      req('youtube');
    },
  },
  {
    id: 'link',
    keywords: 'link url enlace',
    icon: icon(Link2),
    run: (e, r, req) => {
      chainAt(e, r).run();
      req('link');
    },
  },
];
