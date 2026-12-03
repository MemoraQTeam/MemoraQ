/**
 * Floating bar over the selected image or video: layout in the text (like Word's "Layout
 * options"), quick sizes, open and delete. Not shown on phones, where media always take the
 * full width.
 */
import { html, createPortal, useLayoutEffect, useRef } from '../../libs/react.js';
import { autoUpdate, computePosition, flip, offset, shift, useEditorState } from '../../libs/tiptap.js';
import { ExternalLink, Trash2 } from '../../libs/icons.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { useIsMobile } from '../hooks/useMediaQuery.js';
import { MediaCenter, MediaLeft, MediaRight, RotateCcw, WrapLeft, WrapRight } from '../ui/extraIcons.js';
import { MEDIA_TYPES, setMediaAttrs } from './Media.js';

export const ALIGN_OPTIONS = [
  ['left', MediaLeft],
  ['center', MediaCenter],
  ['right', MediaRight],
  ['wrapLeft', WrapLeft],
  ['wrapRight', WrapRight],
];
export const SIZE_OPTIONS = [25, 50, 75, 100];

/** The selected media node, or null. */
export function selectedMedia(editor) {
  const sel = editor.state.selection;
  const node = sel.node;
  if (!node || !MEDIA_TYPES.includes(node.type.name)) return null;
  return { pos: sel.from, node, type: node.type.name, align: node.attrs.align ?? 'center', size: node.attrs.size ?? null, src: node.attrs.src };
}

export function MediaToolbar({ editor }) {
  const isMobile = useIsMobile();
  const media = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const m = e.isEditable && e.isFocused ? selectedMedia(e) : null;
      return m && { pos: m.pos, type: m.type, align: m.align, size: m.size, src: m.src };
    },
  });
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!media || !el) return;
    const reference = editor.view.nodeDOM(media.pos);
    if (!(reference instanceof Element)) return;
    const update = () =>
      computePosition(reference, el, {
        strategy: 'fixed',
        placement: 'top',
        middleware: [offset(10), flip({ padding: 64 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.visibility = 'visible';
      });
    return autoUpdate(reference, el, update);
  }, [editor, media?.pos, media?.size, media?.align]);

  if (!media || isMobile) return null;
  const set = (attrs) => setMediaAttrs(editor, media.pos, attrs);
  const keep = (e) => e.preventDefault();

  return createPortal(
    html`
      <div ref=${ref} className="media-toolbar" role="toolbar" aria-label=${t('editor.media.toolbar')} onMouseDown=${keep}>
        <div className="media-toolbar__group">
          ${ALIGN_OPTIONS.map(
            ([id, Icon]) => html`
              <button
                key=${id}
                type="button"
                className=${cx('media-toolbar__btn', media.align === id && 'is-active')}
                onClick=${() => set({ align: id })}
                title=${t(`editor.media.${id}`)}
                aria-label=${t(`editor.media.${id}`)}
                aria-pressed=${media.align === id}
              >
                <${Icon} size=${17} />
              </button>
            `,
          )}
        </div>
        <span className="media-toolbar__sep" />
        <div className="media-toolbar__group">
          ${SIZE_OPTIONS.map(
            (size) => html`
              <button
                key=${size}
                type="button"
                className=${cx('media-toolbar__btn media-toolbar__btn--text', (media.size ?? (media.type === 'youtube' ? 100 : null)) === size && 'is-active')}
                onClick=${() => set({ size })}
                title=${t('editor.media.sizeTo', { size })}
              >
                ${size}%
              </button>
            `,
          )}
          ${media.type === 'image' &&
          html`
            <button
              type="button"
              className="media-toolbar__btn"
              disabled=${!media.size}
              onClick=${() => set({ size: null })}
              title=${t('editor.media.original')}
              aria-label=${t('editor.media.original')}
            >
              <${RotateCcw} size=${15} />
            </button>
          `}
        </div>
        <span className="media-toolbar__sep" />
        <div className="media-toolbar__group">
          <button
            type="button"
            className="media-toolbar__btn"
            onClick=${() => window.open(media.src, '_blank', 'noopener')}
            title=${t('editor.media.open')}
            aria-label=${t('editor.media.open')}
          >
            <${ExternalLink} size=${16} />
          </button>
          <button
            type="button"
            className="media-toolbar__btn is-danger"
            onClick=${() => editor.chain().focus().deleteSelection().run()}
            title=${t('common.delete')}
            aria-label=${t('common.delete')}
          >
            <${Trash2} size=${16} />
          </button>
        </div>
      </div>
    `,
    document.body,
  );
}
