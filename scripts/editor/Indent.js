import { Extension } from '../../libs/tiptap.js';

/**
 * Indentation for paragraphs and headings (`indent` attribute, 0..max).
 * Tab / Shift+Tab: nests lists, moves between table cells, inserts spaces in code blocks,
 * and indents everything else.
 */
export const Indent = Extension.create({
  name: 'indent',

  addOptions() {
    return { types: ['paragraph', 'heading'], max: 8 };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => Number(el.getAttribute('data-indent')) || 0,
            renderHTML: (attrs) =>
              attrs.indent ? { 'data-indent': attrs.indent, style: `margin-left: ${attrs.indent * 1.6}em` } : {},
          },
        },
      },
    ];
  },

  addCommands() {
    const change =
      (delta) =>
      () =>
      ({ tr, state, dispatch }) => {
        const { from, to } = state.selection;
        let changed = false;
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (!this.options.types.includes(node.type.name)) return true;
          const cur = Number(node.attrs.indent) || 0;
          const next = Math.min(this.options.max, Math.max(0, cur + delta));
          if (next !== cur) {
            if (dispatch) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
            changed = true;
          }
          return false;
        });
        return changed;
      };
    return { indent: change(1), outdent: change(-1) };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const e = this.editor;
        if (e.isActive('table')) return false;
        if (e.isActive('codeBlock')) return e.commands.insertContent('  ');
        if (e.isActive('taskItem')) return e.commands.sinkListItem('taskItem') || true;
        if (e.isActive('listItem')) return e.commands.sinkListItem('listItem') || true;
        e.commands.indent();
        return true;
      },
      'Shift-Tab': () => {
        const e = this.editor;
        if (e.isActive('table')) return false;
        if (e.isActive('taskItem')) return e.commands.liftListItem('taskItem') || true;
        if (e.isActive('listItem')) return e.commands.liftListItem('listItem') || true;
        e.commands.outdent();
        return true;
      },
    };
  },
});
