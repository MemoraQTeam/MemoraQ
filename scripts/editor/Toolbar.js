import { html } from '../../libs/react.js';
import { HScroll } from '../ui/scrollHints.js';
import { motion } from '../../libs/motion.js';
import { useEditorState } from '../../libs/tiptap.js';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  Code2,
  Columns3,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  Youtube,
} from '../../libs/icons.js';
import { cx, haptic, modKey } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { Popover } from '../ui/Popover.js';
import { MenuItem, MenuSeparator } from '../ui/Menu.js';

export const ICON = 17;

/** Toolbar button. `title` doubles as the accessible name. */
export function ToolButton({ active, onClick, title, children, disabled }) {
  return html`
    <${motion.button}
      type="button"
      title=${title}
      aria-label=${title}
      aria-pressed=${active}
      disabled=${disabled}
      whileTap=${{ scale: 0.85 }}
      onMouseDown=${(e) => e.preventDefault()}
      onClick=${() => {
        haptic(4);
        onClick();
      }}
      className=${cx('toolbar__btn', active && 'is-active')}
    >
      ${children}
    </${motion.button}>
  `;
}

const Separator = () => html`<div className="toolbar__sep" />`;

/** Shortcut hint added to a title, e.g. "Bold (Ctrl+B)". */
const withKeys = (label, keys) => `${label} (${keys})`;

/** What the toolbar shows as active, updated on every editor change. */
export function useToolbarState(editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      highlight: e.isActive('highlight'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      table: e.isActive('table'),
      align: ['center', 'right', 'justify'].find((a) => e.isActive({ textAlign: a })) ?? 'left',
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
}

export function Toolbar({ editor, onRequest, className }) {
  const s = useToolbarState(editor);
  const c = () => editor.chain().focus();
  const block = s.h1 ? 'h1' : s.h2 ? 'h2' : s.h3 ? 'h3' : 'text';
  const AlignIcon = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[s.align] ?? AlignLeft;

  const blockOptions = [
    { id: 'text', run: () => c().setParagraph().run() },
    { id: 'h1', run: () => c().setNode('heading', { level: 1 }).run() },
    { id: 'h2', run: () => c().setNode('heading', { level: 2 }).run() },
    { id: 'h3', run: () => c().setNode('heading', { level: 3 }).run() },
  ];
  const alignOptions = [
    ['left', AlignLeft],
    ['center', AlignCenter],
    ['right', AlignRight],
    ['justify', AlignJustify],
  ];
  const tableOptions = [
    ['rowAbove', Rows3, () => c().addRowBefore().run()],
    ['rowBelow', Rows3, () => c().addRowAfter().run()],
    ['columnLeft', Columns3, () => c().addColumnBefore().run()],
    ['columnRight', Columns3, () => c().addColumnAfter().run()],
    ['toggleHeader', TableIcon, () => c().toggleHeaderRow().run()],
  ];
  const tableDeletes = [
    ['deleteRow', () => c().deleteRow().run()],
    ['deleteColumn', () => c().deleteColumn().run()],
    ['deleteTable', () => c().deleteTable().run()],
  ];

  return html`
    <${HScroll}
      className=${cx('toolbar', className)}
      wrapperClassName="hscroll--toolbar"
      onMouseDown=${(e) => {
        if (e.target.tagName !== 'INPUT') e.preventDefault();
      }}
    >
      <${ToolButton} title=${withKeys(t('editor.undo'), `${modKey}+Z`)} onClick=${() => c().undo().run()} disabled=${!s.canUndo}>
        <${Undo2} size=${ICON} />
      </${ToolButton}>
      <${ToolButton}
        title=${withKeys(t('editor.redo'), `${modKey}+Shift+Z`)}
        onClick=${() => c().redo().run()}
        disabled=${!s.canRedo}
      >
        <${Redo2} size=${ICON} />
      </${ToolButton}>
      <${Separator} />

      <${Popover}
        sheetOnMobile=${false}
        keepFocus
        title=${t('editor.blockType')}
        placement="bottom-start"
        trigger=${(p, open) => html`
          <button ...${p} type="button" className=${cx('toolbar__select', open && 'is-open')}>
            ${t(`editor.blocks.${block}.title`)}
            <${ChevronDown} size=${14} className="muted" />
          </button>
        `}
      >
        ${(close) => html`
          <div className="menu">
            ${blockOptions.map(
              (o) => html`
                <${MenuItem}
                  key=${o.id}
                  selected=${block === o.id}
                  onSelect=${() => {
                    o.run();
                    close();
                  }}
                >
                  <span className=${`toolbar__preview toolbar__preview--${o.id}`}>${t(`editor.blocks.${o.id}.title`)}</span>
                </${MenuItem}>
              `,
            )}
          </div>
        `}
      </${Popover}>
      <${Separator} />

      <${ToolButton} title=${withKeys(t('editor.bold'), `${modKey}+B`)} active=${s.bold} onClick=${() => c().toggleBold().run()}>
        <${Bold} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${withKeys(t('editor.italic'), `${modKey}+I`)} active=${s.italic} onClick=${() => c().toggleItalic().run()}>
        <${Italic} size=${ICON} />
      </${ToolButton}>
      <${ToolButton}
        title=${withKeys(t('editor.underline'), `${modKey}+U`)}
        active=${s.underline}
        onClick=${() => c().toggleUnderline().run()}
      >
        <${Underline} size=${ICON} />
      </${ToolButton}>
      <${ToolButton}
        title=${withKeys(t('editor.strike'), `${modKey}+Shift+S`)}
        active=${s.strike}
        onClick=${() => c().toggleStrike().run()}
      >
        <${Strikethrough} size=${ICON} />
      </${ToolButton}>
      <${ToolButton}
        title=${withKeys(t('editor.highlight'), `${modKey}+Shift+H`)}
        active=${s.highlight}
        onClick=${() => c().toggleHighlight().run()}
      >
        <${Highlighter} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${withKeys(t('editor.code'), `${modKey}+E`)} active=${s.code} onClick=${() => c().toggleCode().run()}>
        <${Code} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.link')} active=${s.link} onClick=${() => onRequest('link')}>
        <${Link2} size=${ICON} />
      </${ToolButton}>
      <${Separator} />

      <${Popover}
        sheetOnMobile=${false}
        keepFocus
        title=${t('editor.alignment')}
        trigger=${(p, open) => html`
          <button ...${p} type="button" title=${t('editor.alignment')} className=${cx('toolbar__select toolbar__select--icon', open && 'is-open')}>
            <${AlignIcon} size=${ICON} />
            <${ChevronDown} size=${12} />
          </button>
        `}
      >
        ${(close) => html`
          <div className="menu">
            ${alignOptions.map(
              ([a, Icon]) => html`
                <${MenuItem}
                  key=${a}
                  icon=${html`<${Icon} size=${16} />`}
                  selected=${s.align === a}
                  onSelect=${() => {
                    c().setTextAlign(a).run();
                    close();
                  }}
                >
                  ${t(`editor.align.${a}`)}
                </${MenuItem}>
              `,
            )}
          </div>
        `}
      </${Popover}>
      <${ToolButton} title=${t('editor.blocks.bullet.title')} active=${s.bullet} onClick=${() => c().toggleBulletList().run()}>
        <${List} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.blocks.ordered.title')} active=${s.ordered} onClick=${() => c().toggleOrderedList().run()}>
        <${ListOrdered} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.blocks.todo.title')} active=${s.task} onClick=${() => c().toggleTaskList().run()}>
        <${CheckSquare} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${withKeys(t('editor.outdent'), 'Shift+Tab')} onClick=${() => editor.commands.keyboardShortcut('Shift-Tab')}>
        <${IndentDecrease} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${withKeys(t('editor.indent'), 'Tab')} onClick=${() => editor.commands.keyboardShortcut('Tab')}>
        <${IndentIncrease} size=${ICON} />
      </${ToolButton}>
      <${Separator} />

      <${ToolButton} title=${t('editor.blocks.quote.title')} active=${s.quote} onClick=${() => c().toggleBlockquote().run()}>
        <${Quote} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.blocks.code.title')} active=${s.codeBlock} onClick=${() => c().toggleCodeBlock().run()}>
        <${Code2} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.blocks.divider.title')} onClick=${() => c().setHorizontalRule().run()}>
        <${Minus} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.insert.image')} onClick=${() => onRequest('image')}>
        <${ImageIcon} size=${ICON} />
      </${ToolButton}>
      <${ToolButton} title=${t('editor.insert.youtube')} onClick=${() => onRequest('youtube')}>
        <${Youtube} size=${ICON} />
      </${ToolButton}>
      ${s.table
        ? html`
            <${Popover}
              sheetOnMobile=${false}
              keepFocus
              title=${t('editor.table.title')}
              trigger=${(p) => html`
                <button ...${p} type="button" title=${t('editor.table.title')} className="toolbar__btn is-active">
                  <${TableIcon} size=${ICON} />
                </button>
              `}
            >
              ${(close) => html`
                <div className="menu menu--wide">
                  ${tableOptions.map(
                    ([key, Icon, run]) => html`
                      <${MenuItem}
                        key=${key}
                        icon=${html`<${Icon} size=${16} />`}
                        onSelect=${() => {
                          run();
                          close();
                        }}
                      >
                        ${t(`editor.table.${key}`)}
                      </${MenuItem}>
                    `,
                  )}
                  <${MenuSeparator} />
                  ${tableDeletes.map(
                    ([key, run]) => html`
                      <${MenuItem}
                        key=${key}
                        danger
                        icon=${html`<${Trash2} size=${16} />`}
                        onSelect=${() => {
                          run();
                          close();
                        }}
                      >
                        ${t(`editor.table.${key}`)}
                      </${MenuItem}>
                    `,
                  )}
                </div>
              `}
            </${Popover}>
          `
        : html`
            <${ToolButton}
              title=${t('editor.blocks.table.title')}
              onClick=${() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
            >
              <${TableIcon} size=${ICON} />
            </${ToolButton}>
          `}
    </${HScroll}>
  `;
}
