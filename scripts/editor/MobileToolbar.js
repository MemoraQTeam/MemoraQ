/**
 * Editing bar for phones. While typing it sits right on top of the on-screen keyboard; the rest
 * of the time it sticks to the top of the editor (`inline`). It has two expandable panels:
 *
 *   Aa  format: block style, text marks, alignment, lists and indentation
 *   +   insert: image, video, link, table, quote, code, divider, checklist
 *
 * The most used actions (bold, italic, checklist, list, undo/redo) stay one tap away.
 * Every button keeps the focus (and the keyboard) in the editor.
 */
import { html, useEffect, useState } from '../../libs/react.js';
import { HScroll } from '../ui/scrollHints.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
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
  Strikethrough,
  Table as TableIcon,
  Underline,
  Undo2,
  Youtube,
} from '../../libs/icons.js';
import { cx, haptic } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { PlusCircle, Type } from '../ui/extraIcons.js';
import { useToolbarState } from './Toolbar.js';

const ICON = 19;
const keep = (e) => e.preventDefault();

function Btn({ active, onClick, label, children, disabled, className, wide }) {
  return html`
    <${motion.button}
      type="button"
      aria-label=${label}
      title=${label}
      aria-pressed=${active}
      disabled=${disabled}
      whileTap=${{ scale: 0.86 }}
      onMouseDown=${keep}
      onClick=${() => {
        haptic(4);
        onClick();
      }}
      className=${cx('mtb__btn', active && 'is-active', wide && 'mtb__btn--wide', className)}
    >
      ${children}
    </${motion.button}>
  `;
}

function Tile({ onClick, label, icon }) {
  return html`
    <${motion.button} type="button" whileTap=${{ scale: 0.94 }} onMouseDown=${keep} onClick=${onClick} className="mtb__tile">
      <span className="mtb__tile-icon">${icon}</span>
      <span className="mtb__tile-label">${label}</span>
    </${motion.button}>
  `;
}

/**
 * @param {object} props
 * @param {any} props.editor
 * @param {(kind: 'link'|'image'|'youtube') => void} props.onRequest
 * @param {boolean} [props.inline]  in the page above the text (panels open below the bar and
 *                                  there is no "done" button)
 */
export function MobileToolbar({ editor, onRequest, inline = false }) {
  const s = useToolbarState(editor);
  const [panel, setPanel] = useState(null);
  const c = () => editor.chain().focus();
  const toggle = (p) => setPanel((cur) => (cur === p ? null : p));
  const insert = (fn) => () => {
    fn();
    setPanel(null);
  };

  // a new selection with the panel open (e.g. tapping elsewhere in the text) keeps it open;
  // losing the editor closes it
  useEffect(() => {
    const onBlur = () => setPanel(null);
    editor.on('blur', onBlur);
    return () => editor.off('blur', onBlur);
  }, [editor]);

  const block = s.h1 ? 'h1' : s.h2 ? 'h2' : s.h3 ? 'h3' : 'text';
  const blocks = [
    ['text', () => c().setParagraph().run()],
    ['h1', () => c().setNode('heading', { level: 1 }).run()],
    ['h2', () => c().setNode('heading', { level: 2 }).run()],
    ['h3', () => c().setNode('heading', { level: 3 }).run()],
  ];
  const aligns = [
    ['left', AlignLeft],
    ['center', AlignCenter],
    ['right', AlignRight],
    ['justify', AlignJustify],
  ];

  return html`
    <div className=${cx('mtb', inline && 'mtb--inline')} onMouseDown=${keep}>
      <${AnimatePresence} initial=${false}>
        ${panel &&
        html`
          <${motion.div}
            key=${panel}
            className="mtb__panel"
            initial=${{ height: 0, opacity: 0 }}
            animate=${{ height: 'auto', opacity: 1 }}
            exit=${{ height: 0, opacity: 0 }}
            transition=${{ type: 'spring', stiffness: 520, damping: 42 }}
          >
            ${panel === 'format'
              ? html`
                  <div className="mtb__panel-inner">
                    <div className="mtb__blocks" role="radiogroup" aria-label=${t('editor.blockType')}>
                      ${blocks.map(
                        ([id, run]) => html`
                          <button
                            key=${id}
                            type="button"
                            role="radio"
                            aria-checked=${block === id}
                            onMouseDown=${keep}
                            onClick=${() => {
                              haptic(4);
                              run();
                            }}
                            className=${cx('mtb__block', `mtb__block--${id}`, block === id && 'is-active')}
                          >
                            ${t(`editor.blocks.${id}.title`)}
                          </button>
                        `,
                      )}
                    </div>
                    <div className="mtb__row">
                      <${Btn} label=${t('editor.bold')} active=${s.bold} onClick=${() => c().toggleBold().run()}><${Bold} size=${ICON} /></${Btn}>
                      <${Btn} label=${t('editor.italic')} active=${s.italic} onClick=${() => c().toggleItalic().run()}><${Italic} size=${ICON} /></${Btn}>
                      <${Btn} label=${t('editor.underline')} active=${s.underline} onClick=${() => c().toggleUnderline().run()}>
                        <${Underline} size=${ICON} />
                      </${Btn}>
                      <${Btn} label=${t('editor.strike')} active=${s.strike} onClick=${() => c().toggleStrike().run()}>
                        <${Strikethrough} size=${ICON} />
                      </${Btn}>
                      <${Btn} label=${t('editor.highlight')} active=${s.highlight} onClick=${() => c().toggleHighlight().run()}>
                        <${Highlighter} size=${ICON} />
                      </${Btn}>
                      <${Btn} label=${t('editor.code')} active=${s.code} onClick=${() => c().toggleCode().run()}><${Code} size=${ICON} /></${Btn}>
                    </div>
                    <div className="mtb__row">
                      <div className="mtb__seg" role="radiogroup" aria-label=${t('editor.alignment')}>
                        ${aligns.map(
                          ([a, Icon]) => html`
                            <${Btn} key=${a} label=${t(`editor.align.${a}`)} active=${s.align === a} onClick=${() => c().setTextAlign(a).run()}>
                              <${Icon} size=${ICON} />
                            </${Btn}>
                          `,
                        )}
                      </div>
                      <div className="mtb__seg">
                        <${Btn} label=${t('editor.outdent')} onClick=${() => editor.commands.keyboardShortcut('Shift-Tab')}>
                          <${IndentDecrease} size=${ICON} />
                        </${Btn}>
                        <${Btn} label=${t('editor.indent')} onClick=${() => editor.commands.keyboardShortcut('Tab')}>
                          <${IndentIncrease} size=${ICON} />
                        </${Btn}>
                      </div>
                    </div>
                  </div>
                `
              : html`
                  <div className="mtb__panel-inner mtb__grid">
                    <${Tile} label=${t('editor.blocks.image.title')} icon=${html`<${ImageIcon} size=${22} />`} onClick=${insert(() => onRequest('image'))} />
                    <${Tile} label=${t('editor.mobile.video')} icon=${html`<${Youtube} size=${22} />`} onClick=${insert(() => onRequest('youtube'))} />
                    <${Tile} label=${t('editor.link')} icon=${html`<${Link2} size=${22} />`} onClick=${insert(() => onRequest('link'))} />
                    <${Tile}
                      label=${t('editor.blocks.table.title')}
                      icon=${html`<${TableIcon} size=${22} />`}
                      onClick=${insert(() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
                    />
                    <${Tile} label=${t('editor.mobile.checklist')} icon=${html`<${CheckSquare} size=${22} />`} onClick=${insert(() => c().toggleTaskList().run())} />
                    <${Tile} label=${t('editor.blocks.quote.title')} icon=${html`<${Quote} size=${22} />`} onClick=${insert(() => c().toggleBlockquote().run())} />
                    <${Tile} label=${t('editor.blocks.code.title')} icon=${html`<${Code2} size=${22} />`} onClick=${insert(() => c().toggleCodeBlock().run())} />
                    <${Tile} label=${t('editor.blocks.divider.title')} icon=${html`<${Minus} size=${22} />`} onClick=${insert(() => c().setHorizontalRule().run())} />
                  </div>
                `}
          </${motion.div}>
        `}
      </${AnimatePresence}>

      <div className="mtb__bar">
        <${HScroll} className="mtb__scroll" wrapperClassName="mtb__scroller">
          <${Btn} label=${t('editor.mobile.format')} active=${panel === 'format'} onClick=${() => toggle('format')} className="mtb__btn--panel">
            <${Type} size=${ICON} />
          </${Btn}>
          <${Btn} label=${t('editor.mobile.insert')} active=${panel === 'insert'} onClick=${() => toggle('insert')} className="mtb__btn--panel">
            <${PlusCircle} size=${ICON} />
          </${Btn}>
          <span className="mtb__sep" />
          <${Btn} label=${t('editor.bold')} active=${s.bold} onClick=${() => c().toggleBold().run()}><${Bold} size=${ICON} /></${Btn}>
          <${Btn} label=${t('editor.italic')} active=${s.italic} onClick=${() => c().toggleItalic().run()}><${Italic} size=${ICON} /></${Btn}>
          <${Btn} label=${t('editor.blocks.todo.title')} active=${s.task} onClick=${() => c().toggleTaskList().run()}>
            <${CheckSquare} size=${ICON} />
          </${Btn}>
          <${Btn} label=${t('editor.blocks.bullet.title')} active=${s.bullet} onClick=${() => c().toggleBulletList().run()}><${List} size=${ICON} /></${Btn}>
          <${Btn} label=${t('editor.blocks.ordered.title')} active=${s.ordered} onClick=${() => c().toggleOrderedList().run()}>
            <${ListOrdered} size=${ICON} />
          </${Btn}>
          <${Btn} label=${t('editor.link')} active=${s.link} onClick=${() => onRequest('link')}><${Link2} size=${ICON} /></${Btn}>
          <span className="mtb__sep" />
          <${Btn} label=${t('editor.undo')} disabled=${!s.canUndo} onClick=${() => c().undo().run()}><${Undo2} size=${ICON} /></${Btn}>
          <${Btn} label=${t('editor.redo')} disabled=${!s.canRedo} onClick=${() => c().redo().run()}><${Redo2} size=${ICON} /></${Btn}>
        </${HScroll}>
        ${!inline &&
        html`
          <div className="mtb__end">
            <${Btn} label=${t('editor.mobile.done')} onClick=${() => editor.commands.blur()} className="mtb__btn--done">
              <${ChevronDown} size=${ICON} />
            </${Btn}>
          </div>
        `}
      </div>
    </div>
  `;
}
