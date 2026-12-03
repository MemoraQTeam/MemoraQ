import { html, createPortal, useEffect, useMemo, useRef, useState } from '../../libs/react.js';
import {
  CharacterCount,
  EditorContent,
  Highlight,
  Image,
  Placeholder,
  StarterKit,
  Table,
  TableCell,
  TableHeader,
  TableRow,
  TaskItem,
  TaskList,
  TextAlign,
  Youtube,
  useEditor,
} from '../../libs/tiptap.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { isYoutubeUrl } from '../core/index.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { useIsMobile, useKeyboardInset } from '../hooks/useMediaQuery.js';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Indent } from './Indent.js';
import { SlashCommand } from './SlashCommand.js';
import { Toolbar } from './Toolbar.js';

/**
 * Rich text editor (Tiptap). Content is ProseMirror JSON.
 * The toolbar sticks to the top on larger screens and sits above the keyboard on phones.
 * @param {object} props
 * @param {object|null} props.initialContent  ProseMirror document
 * @param {(doc: object) => void} [props.onChange]
 * @param {string} [props.placeholder]
 * @param {boolean} [props.compact]           smaller type (task descriptions)
 * @param {boolean} [props.autoFocus]
 * @param {string} [props.className]
 * @param {string} [props.toolbarClassName]   extra class for the sticky toolbar wrapper
 * @param {(editor: any) => void} [props.onReady]
 */
export function RichEditor({ initialContent, onChange, placeholder, compact, autoFocus, className, toolbarClassName, onReady }) {
  const [dialog, setDialog] = useState(null);
  const requestRef = useRef(() => {});
  requestRef.current = (k) => setDialog(k);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const placeholderText = placeholder ?? t('editor.placeholder');

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          defaultProtocol: 'https',
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
        },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight,
      Image.configure({ inline: false, allowBase64: false }),
      Youtube.configure({ nocookie: true, modestBranding: true, controls: true, width: 640, height: 360 }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === 'heading' ? t('editor.headingPlaceholder') : node.type.name === 'paragraph' ? placeholderText : '',
      }),
      CharacterCount,
      Indent,
      SlashCommand.configure({ onRequest: (k) => requestRef.current(k) }),
    ],
    // created once; the editor keeps its own state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const editor = useEditor({
    extensions,
    content: initialContent ?? undefined,
    autofocus: autoFocus ? 'end' : false,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: cx('rich-text', compact && 'rich-text--compact'), spellcheck: 'true' },
      handleClick: (_view, _pos, event) => {
        const a = event.target.closest('a');
        if (a && (event.metaKey || event.ctrlKey)) {
          window.open(a.href, '_blank', 'noopener');
          return true;
        }
        return false;
      },
      handlePaste: (view, event) => {
        // pasting a lone YouTube URL embeds the video
        const text = event.clipboardData?.getData('text/plain')?.trim();
        if (text && isYoutubeUrl(text) && !/\s/.test(text)) {
          const node = view.state.schema.nodes.youtube?.create({ src: text });
          if (node) {
            view.dispatch(view.state.tr.replaceSelectionWith(node));
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => onChangeRef.current?.(e.getJSON()),
  });

  useEffect(() => {
    if (editor) onReady?.(editor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // Toolbar placement: sticky on top for larger screens, above the keyboard on phones
  const isMobile = useIsMobile();
  const [focused, setFocused] = useState(false);
  const blurTimer = useRef(0);
  useEffect(() => {
    if (!editor) return;
    const onFocus = () => {
      clearTimeout(blurTimer.current);
      setFocused(true);
    };
    const onBlur = () => {
      blurTimer.current = window.setTimeout(() => setFocused(false), 180);
    };
    editor.on('focus', onFocus);
    editor.on('blur', onBlur);
    return () => {
      editor.off('focus', onFocus);
      editor.off('blur', onBlur);
    };
  }, [editor]);
  const inset = useKeyboardInset(isMobile && focused);

  if (!editor) return null;

  return html`
    <div className=${cx('editor', className)}>
      ${!isMobile &&
      html`
        <div className=${cx('editor__toolbar', toolbarClassName)}>
          <${Toolbar} editor=${editor} onRequest=${setDialog} />
        </div>
      `}
      <${EditorContent} editor=${editor} />
      ${isMobile &&
      createPortal(
        html`
          <${AnimatePresence}>
            ${focused &&
            !dialog &&
            html`
              <${motion.div}
                initial=${{ y: 60, opacity: 0 }}
                animate=${{ y: 0, opacity: 1 }}
                exit=${{ y: 60, opacity: 0 }}
                transition=${{ type: 'spring', stiffness: 500, damping: 40 }}
                className="editor__keyboard-bar"
                style=${{ bottom: inset }}
                onPointerDown=${() => clearTimeout(blurTimer.current)}
              >
                <${Toolbar} editor=${editor} onRequest=${setDialog} />
              </${motion.div}>
            `}
          </${AnimatePresence}>
        `,
        document.body,
      )}
      <${InsertDialog} editor=${editor} kind=${dialog} onClose=${() => setDialog(null)} />
    </div>
  `;
}

/** Dialog to insert or edit a link, an image URL or a YouTube video. */
function InsertDialog({ editor, kind, onClose }) {
  const [url, setUrl] = useState('');
  const [alt, setAlt] = useState('');
  useEffect(() => {
    if (!kind) return;
    setAlt('');
    setUrl(kind === 'link' ? (editor.getAttributes('link').href ?? '') : '');
  }, [kind, editor]);

  const trimmed = url.trim();
  const normalized = /^[a-z]+:\/\//i.test(trimmed) || !trimmed ? trimmed : `https://${trimmed}`;
  const editingLink = kind === 'link' && editor.isActive('link');

  const submit = () => {
    if (!kind) return;
    const c = editor.chain().focus();
    if (kind === 'link') {
      if (!normalized) c.extendMarkRange('link').unsetLink().run();
      else if (editor.state.selection.empty && !editor.isActive('link'))
        c.insertContent({ type: 'text', text: alt.trim() || normalized, marks: [{ type: 'link', attrs: { href: normalized } }] }).run();
      else c.extendMarkRange('link').setLink({ href: normalized }).run();
    } else if (kind === 'image' && normalized) {
      c.setImage({ src: normalized, alt: alt.trim() || undefined }).run();
    } else if (kind === 'youtube' && normalized) {
      c.setYoutubeVideo({ src: normalized }).run();
    }
    onClose();
  };

  const needsText = kind === 'image' || (kind === 'link' && editor.state.selection.empty && !editor.isActive('link'));

  return html`
    <${Modal} open=${!!kind} onClose=${onClose} title=${kind ? t(`editor.insert.${kind}`) : ''} size="sm">
      <form
        onSubmit=${(e) => {
          e.preventDefault();
          submit();
        }}
        className="stack gap-3"
      >
        <input
          data-autofocus
          value=${url}
          onChange=${(e) => setUrl(e.target.value)}
          placeholder=${kind === 'youtube' ? 'https://youtube.com/watch?v=…' : 'https://…'}
          inputMode="url"
          className="input"
        />
        ${needsText &&
        html`
          <input
            value=${alt}
            onChange=${(e) => setAlt(e.target.value)}
            placeholder=${kind === 'image' ? t('editor.insert.altText') : t('editor.insert.linkText')}
            className="input"
          />
        `}
        ${kind === 'youtube' && url && !isYoutubeUrl(normalized) && html`<p className="form-error">${t('editor.insert.notYoutube')}</p>`}
        <div className="row row--end">
          ${editingLink &&
          html`
            <${Button} variant="ghost" onClick=${() => window.open(normalized, '_blank', 'noopener')}>${t('editor.insert.open')}</${Button}>
            <${Button}
              variant="ghost"
              onClick=${() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                onClose();
              }}
            >
              ${t('common.remove')}
            </${Button}>
          `}
          <${Button} variant="primary" type="submit" disabled=${!normalized && kind !== 'link'}>
            ${editingLink ? t('common.save') : t('editor.insert.insert')}
          </${Button}>
        </div>
      </form>
    </${Modal}>
  `;
}
