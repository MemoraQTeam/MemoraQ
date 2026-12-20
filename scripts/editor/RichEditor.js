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
import { Bold, ExternalLink, Italic, Link2, Pencil, Trash2, Copy } from '../../libs/icons.js';
import { isYoutubeUrl } from '../core/index.js';
import { copyToClipboard, cx, modKey } from '../utils/utils.js';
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
import { useBlockSelect } from './BlockSelect.js';
import { LinkDialog, LinkDisplay, LinkPrompt, typeOutsideLink } from './Links.js';

/**
 * Rich text editor (Tiptap). Content is ProseMirror JSON.
 * The toolbar sticks to the top. On phones it is the compact editing bar, which moves right
 * above the keyboard while typing.
 * @param {object} props
 * @param {object|null} props.initialContent  ProseMirror document
 * @param {(doc: object) => void} [props.onChange]
 * @param {string} [props.placeholder]
 * @param {boolean} [props.compact]           smaller type (task descriptions)
 * @param {boolean} [props.autoFocus]
 * @param {string} [props.className]
 * @param {string} [props.toolbarClassName]   extra class for the sticky toolbar wrapper
 * @param {(editor: any) => void} [props.onReady]
 * @param {string} [props.selectZone]         selector of a larger area (e.g. the page) where a drag
 *                                            in the empty space selects blocks; default: the editor
 */
export function RichEditor({
  initialContent,
  onChange,
  placeholder,
  compact,
  autoFocus,
  className,
  toolbarClassName,
  onReady,
  selectZone,
}) {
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
      LinkDisplay,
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
      // a click on a link opens the link dialog; Ctrl/⌘+click opens the page
      handleClick: (view, _pos, event) => {
        const a = event.target.closest?.('a[href]');
        if (!a || !view.dom.contains(a)) return false;
        if (event.metaKey || event.ctrlKey) {
          window.open(a.href, '_blank', 'noopener');
          return true;
        }
        if (event.shiftKey || event.altKey || event.button !== 0 || !view.editable) return false;
        // after ProseMirror has put the cursor on the link (the dialog edits the link under it)
        window.setTimeout(() => requestRef.current('link'), 0);
        return false;
      },
      handleTextInput: typeOutsideLink,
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

  const wrapperRef = useRef(null);
  const layerRef = useRef(null);
  // presses on the empty space: cursor at the end / on the nearest line; drags select blocks
  useBlockSelect(editor, wrapperRef, layerRef, { zone: selectZone });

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

  return html`
    <div ref=${wrapperRef} className=${cx('editor', className)} onContextMenu=${(e) => editorMenu(e, editor, setDialog)}>
      ${!isMobile &&
      html`
        <div className=${cx('editor__toolbar', toolbarClassName)}>
          <${Toolbar} editor=${editor} onRequest=${setDialog} />
        </div>
      `}
      ${isMobile &&
      !focused &&
      html`
        <div className=${cx('editor__toolbar editor__toolbar--mobile', toolbarClassName)}>
          <${MobileToolbar} editor=${editor} onRequest=${setDialog} inline />
        </div>
      `}
      <${EditorContent} editor=${editor} />
      <div ref=${layerRef} className="block-select" aria-hidden="true" />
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
      <${LinkPrompt} editor=${editor} />
      <${LinkDialog} editor=${editor} open=${dialog === 'link'} onClose=${() => setDialog(null)} />
      <${InsertDialog} editor=${editor} kind=${dialog === 'link' ? null : dialog} onClose=${() => setDialog(null)} />
    </div>
  `;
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
  const linkEl = e.target.closest('a[href]');
  const linkItems = linkEl
    ? [
        {
          label: t('editor.linkMenu.edit'),
          icon: ic(Pencil),
          onSelect: () => {
            editor.chain().focus().setTextSelection(editor.view.posAtDOM(linkEl, 0)).run();
            onRequest('link');
          },
        },
        { label: t('editor.linkMenu.open'), icon: ic(ExternalLink), onSelect: () => window.open(linkEl.href, '_blank', 'noopener') },
        {
          label: t('editor.linkMenu.copy'),
          icon: ic(Copy),
          onSelect: () => copyToClipboard(linkEl.href).then((ok) => ok && toast(t('editor.linkDialog.copied'), { tone: 'success' })),
        },
        '-',
      ]
    : [];
  openContextMenu(e, [
    ...linkItems,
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

/** Dialog to insert an image by URL or a YouTube video (links have their own dialog). */
function InsertDialog({ editor, kind, onClose }) {
  const [url, setUrl] = useState('');
  const [alt, setAlt] = useState('');
  useEffect(() => {
    if (!kind) return;
    setAlt('');
    setUrl('');
  }, [kind, editor]);

  const trimmed = url.trim();
  const normalized = /^[a-z]+:\/\//i.test(trimmed) || !trimmed ? trimmed : `https://${trimmed}`;

  const submit = () => {
    if (!kind) return;
    const c = editor.chain().focus();
    if (kind === 'image' && normalized) {
      c.setImage({ src: normalized, alt: alt.trim() || undefined }).run();
    } else if (kind === 'youtube' && normalized) {
      c.setYoutubeVideo({ src: normalized }).run();
    }
    onClose();
  };

  const needsText = kind === 'image';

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
            placeholder=${t('editor.insert.altText')}
            className="input"
          />
        `}
        ${kind === 'youtube' && url && !isYoutubeUrl(normalized) && html`<p className="form-error">${t('editor.insert.notYoutube')}</p>`}
        <div className="row row--end">
          <${Button} variant="primary" type="submit" disabled=${!normalized}>${t('editor.insert.insert')}</${Button}>
        </div>
      </form>
    </${Modal}>
  `;
}
