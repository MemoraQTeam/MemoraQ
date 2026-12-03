import { html, forwardRef, useEffect, useImperativeHandle, useRef, useState } from '../../libs/react.js';
import { Extension, PluginKey, ReactRenderer, Suggestion, computePosition, flip, offset, shift } from '../../libs/tiptap.js';
import { normalizeText } from '../core/index.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { BLOCK_COMMANDS } from './commands.js';

/** The list shown while typing "/". */
const SlashList = forwardRef(function SlashList({ items, command }, ref) {
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  useEffect(() => setIndex(0), [items]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (!items.length) return false;
      if (event.key === 'ArrowDown') {
        setIndex((i) => (i + 1) % items.length);
        return true;
      }
      if (event.key === 'ArrowUp') {
        setIndex((i) => (i - 1 + items.length) % items.length);
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        command(items[index]);
        return true;
      }
      return false;
    },
  }));

  if (!items.length) return html`<div className="slash-menu slash-menu--empty">${t('common.noResults')}</div>`;

  return html`
    <div ref=${listRef} className="slash-menu">
      <div className="menu-label">${t('editor.blocksTitle')}</div>
      ${items.map(
        (item, i) => html`
          <button
            key=${item.id}
            data-i=${i}
            type="button"
            onMouseEnter=${() => setIndex(i)}
            onMouseDown=${(e) => {
              e.preventDefault();
              command(item);
            }}
            className=${cx('slash-menu__item', i === index && 'is-active')}
          >
            <span className="slash-menu__icon">${item.icon}</span>
            <span className="slash-menu__text">
              <span className="slash-menu__title">${t(`editor.blocks.${item.id}.title`)}</span>
              <span className="slash-menu__desc">${t(`editor.blocks.${item.id}.description`)}</span>
            </span>
          </button>
        `,
      )}
    </div>
  `;
});

/** Matches a block by its translated title or its keywords. */
function matches(cmd, q) {
  if (!q) return true;
  return normalizeText(t(`editor.blocks.${cmd.id}.title`)).includes(q) || cmd.keywords.includes(q);
}

/** "/" menu to insert blocks. Option `onRequest(kind)` opens the link/image/video dialog. */
export const SlashCommand = Extension.create({
  name: 'slashCommand',

  addOptions() {
    return { onRequest: () => {} };
  },

  addProseMirrorPlugins() {
    const onRequest = (kind) => this.options.onRequest(kind);
    return [
      Suggestion({
        pluginKey: new PluginKey('slashCommand'),
        editor: this.editor,
        char: '/',
        startOfLine: false,
        allowSpaces: false,
        items: ({ query }) => {
          const q = normalizeText(query);
          return BLOCK_COMMANDS.filter((c) => matches(c, q)).slice(0, 14);
        },
        command: ({ editor, range, props }) => props.run(editor, range, onRequest),
        render: () => {
          let renderer = null;
          let el = null;
          const place = (props) => {
            const rect = props.clientRect?.();
            if (!rect || !el) return;
            computePosition({ getBoundingClientRect: () => rect }, el, {
              placement: 'bottom-start',
              strategy: 'fixed',
              middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
            }).then(({ x, y }) => {
              if (el) el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
            });
          };
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashList, { props, editor: props.editor });
              el = renderer.element;
              el.classList.add('slash-menu-host');
              document.body.appendChild(el);
              place(props);
            },
            onUpdate: (props) => {
              renderer?.updateProps(props);
              place(props);
            },
            onKeyDown: (props) => {
              if (props.event.key === 'Escape') {
                el?.remove();
                return true;
              }
              return renderer?.ref?.onKeyDown(props) ?? false;
            },
            onExit: () => {
              el?.remove();
              renderer?.destroy();
              renderer = null;
              el = null;
            },
          };
        },
      }),
    ];
  },
});
