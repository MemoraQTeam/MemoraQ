import { html, createPortal, useEffect, useMemo, useRef, useState } from '../../libs/react.js';
import {
  CharacterCount,
  EditorContent,
  Highlight,
  Placeholder,
  StarterKit,
  Table,
  TableCell,
  TableHeader,
  TableRow,
  TaskItem,
  TaskList,
  TextAlign,
  useEditor,
} from '../../libs/tiptap.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { Bold, ExternalLink, Italic, Link2, Trash2, Copy } from '../../libs/icons.js';
import { isYoutubeUrl } from '../core/index.js';
import { cx, modKey } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { useIsMobile } from '../hooks/useMediaQuery.js';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { toast } from '../ui/uiStore.js';
import { fromTouch, openContextMenu } from '../ui/ContextMenu.js';
import { CheckCheck, ClipboardPaste, RotateCcw, Scissors, Type } from '../ui/extraIcons.js';
import { Indent } from './Indent.js';
import { SlashCommand } from './SlashCommand.js';
import { Toolbar } from './Toolbar.js';
import { MobileToolbar } from './MobileToolbar.js';
import { MediaImage, MediaYoutube, MEDIA_TYPES, setMediaAttrs } from './Media.js';
import { ALIGN_OPTIONS, MediaToolbar, SIZE_OPTIONS } from './MediaToolbar.js';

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
      MediaImage.configure({ inline: false, allowBase64: false }),
      MediaYoutube.configure({ nocookie: true, modestBranding: true, controls: true, width: 640, height: 360 }),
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
      // keep the cursor clear of the sticky toolbar (top) and the phone editing bar (bottom)
      scrollThreshold: { top: 96, bottom: 120, left: 0, right: 0 },
      scrollMargin: { top: 96, bottom: 120, left: 0, right: 0 },
      handleClick: (_view, _pos, event) => {
        const a = event.target.closest('a');
        if (a && (event.metaKey || event.ctrlKey)) {
          window.open(a.href, '_blank', 'noopener');
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        // a press below the last line puts the cursor at the end (adding a line when the
        // document ends with an image, a table or a list)
        mousedown: (view, event) => {
          if (event.button !== 0 || event.target !== view.dom || !editorRef.current) return false;
          const last = view.dom.lastElementChild;
          if (last && event.clientY <= last.getBoundingClientRect().bottom) return false;
          event.preventDefault();
          focusEnd(editorRef.current);
          return true;
        },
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

  const editorRef = useRef(null);
  editorRef.current = editor;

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

  if (!editor) return null;

  /** A press on the editor's empty space (outside the text) puts the cursor at the end. */
  const onEmptyPress = (e) => {
    if (e.button !== 0 || !editor.isEditable) return;
    // portals (toolbars, dialogs) bubble here through React but are not inside the editor
    if (!e.currentTarget.contains(e.target) || editor.view.dom.contains(e.target)) return;
    if (e.target.closest('.editor__toolbar, button, a, input, textarea')) return;
    e.preventDefault();
    focusEnd(editor);
  };

  return html`
    <div className=${cx('editor', className)} onMouseDown=${onEmptyPress} onContextMenu=${(e) => editorMenu(e, editor, setDialog)}>
      ${!isMobile &&
      html`
        <div className=${cx('editor__toolbar', toolbarClassName)}>
          <${Toolbar} editor=${editor} onRequest=${setDialog} />
        </div>
      `}
      <${EditorContent} editor=${editor} />
      <${MediaToolbar} editor=${editor} />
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
                onPointerDown=${() => clearTimeout(blurTimer.current)}
              >
                <${MobileToolbar} editor=${editor} onRequest=${setDialog} />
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

/**
 * Puts the cursor at the end of the document. When the document ends with something that
 * cannot hold text (image, video, table, list…), an empty paragraph is added first.
 */
function focusEnd(editor) {
  const last = editor.state.doc.lastChild;
  const chain = editor.chain();
  if (last && !(last.type.name === 'paragraph' || last.type.name === 'heading')) {
    chain.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' });
  }
  chain.focus('end').run();
}

/** Position of the media node drawn by `el`, or -1. */
function mediaPos(editor, el) {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found >= 0) return false;
    if (MEDIA_TYPES.includes(node.type.name) && editor.view.nodeDOM(pos) === el) found = pos;
    return true;
  });
  return found;
}

async function pasteFromClipboard(editor, plain) {
  editor.commands.focus();
  try {
    if (!plain && navigator.clipboard?.read) {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        if (item.types.includes('text/html')) {
          editor.view.pasteHTML(await (await item.getType('text/html')).text());
          return;
        }
      }
    }
    const text = await navigator.clipboard.readText();
    if (text) editor.view.pasteText(text);
  } catch {
    toast(t('clipboard.pasteBlocked', { key: `${modKey}+V` }));
  }
}

/** Right-click menu of the editor (mouse only: phones keep their own text menu). */
function editorMenu(e, editor, onRequest) {
  if (fromTouch(e) || !editor.isEditable) return;
  if (!editor.view.dom.contains(e.target)) return;
  e.preventDefault();
  const ic = (C) => html`<${C} size=${16} />`;
  const mediaEl = e.target.closest('.media');
  const exec = (cmd) => () => {
    editor.commands.focus();
    document.execCommand(cmd);
  };

  if (mediaEl) {
    const pos = mediaPos(editor, mediaEl);
    if (pos < 0) return;
    editor.chain().focus().setNodeSelection(pos).run();
    const node = editor.state.doc.nodeAt(pos);
    const phone = window.matchMedia('(max-width: 639px)').matches;
    const set = (attrs) => () => setMediaAttrs(editor, pos, attrs);
    openContextMenu(
      e,
      [
        ...(phone
          ? []
          : [
              ...ALIGN_OPTIONS.map(([id, Icon]) => ({
                label: t(`editor.media.${id}`),
                icon: ic(Icon),
                checked: (node.attrs.align ?? 'center') === id,
                onSelect: set({ align: id }),
              })),
              '-',
              ...SIZE_OPTIONS.map((size) => ({
                label: t('editor.media.sizeTo', { size }),
                checked: (node.attrs.size ?? (node.type.name === 'youtube' ? 100 : null)) === size,
                onSelect: set({ size }),
              })),
              node.type.name === 'image' && { label: t('editor.media.original'), icon: ic(RotateCcw), disabled: !node.attrs.size, onSelect: set({ size: null }) },
              '-',
            ]),
        { label: t('clipboard.cut'), icon: ic(Scissors), hint: `${modKey}+X`, onSelect: exec('cut') },
        { label: t('common.copy'), icon: ic(Copy), hint: `${modKey}+C`, onSelect: exec('copy') },
        { label: t('editor.media.open'), icon: ic(ExternalLink), onSelect: () => window.open(node.attrs.src, '_blank', 'noopener') },
        '-',
        { label: t('common.delete'), icon: ic(Trash2), hint: t('keys.delete'), danger: true, onSelect: () => editor.chain().focus().deleteSelection().run() },
      ],
      { title: t(node.type.name === 'image' ? 'editor.blocks.image.title' : 'editor.mobile.video') },
    );
    return;
  }

  const empty = editor.state.selection.empty;
  openContextMenu(e, [
    { label: t('clipboard.cut'), icon: ic(Scissors), hint: `${modKey}+X`, disabled: empty, onSelect: exec('cut') },
    { label: t('common.copy'), icon: ic(Copy), hint: `${modKey}+C`, disabled: empty, onSelect: exec('copy') },
    { label: t('clipboard.paste'), icon: ic(ClipboardPaste), hint: `${modKey}+V`, onSelect: () => pasteFromClipboard(editor, false) },
    { label: t('editor.pastePlain'), icon: ic(Type), hint: `${modKey}+Shift+V`, onSelect: () => pasteFromClipboard(editor, true) },
    '-',
    { label: t('editor.bold'), icon: ic(Bold), hint: `${modKey}+B`, checked: editor.isActive('bold'), onSelect: () => editor.chain().focus().toggleBold().run() },
    { label: t('editor.italic'), icon: ic(Italic), hint: `${modKey}+I`, checked: editor.isActive('italic'), onSelect: () => editor.chain().focus().toggleItalic().run() },
    { label: `${t('editor.link')}…`, icon: ic(Link2), onSelect: () => onRequest('link') },
    '-',
    { label: t('selection.all'), icon: ic(CheckCheck), hint: `${modKey}+A`, onSelect: () => editor.chain().focus().selectAll().run() },
    { label: t('common.delete'), icon: ic(Trash2), hint: t('keys.delete'), danger: true, disabled: empty, onSelect: () => editor.chain().focus().deleteSelection().run() },
  ]);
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
