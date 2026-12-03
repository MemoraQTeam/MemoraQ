import { html, useMemo, useState } from '../../../libs/react.js';
import { Plus, Trash2 } from '../../../libs/icons.js';
import { TAG_COLORS, moveToIndex } from '../../core/index.js';
import { useProjects, useSortedTags, useTasks } from '../../data/hooks.js';
import { createTag, deleteTag, updateTag } from '../../data/repo.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Popover } from '../../ui/Popover.js';
import { TagDot } from '../../ui/Tags.js';
import { EmptyState } from '../../ui/misc.js';
import { confirm, toast } from '../../ui/uiStore.js';
import { SortableList } from '../tasks/SortableList.js';

const stop = (e) => e.stopPropagation();

function ColorPicker({ value, onChange }) {
  return html`
    <${Popover}
      title=${t('tags.color')}
      trigger=${(p) => html`
        <button ...${p} type="button" onPointerDown=${stop} className="icon-btn" aria-label=${t('tags.color')}>
          <${TagDot} color=${value} className="tag-dot--md" />
        </button>
      `}
    >
      ${(close) => html`
        <div className="color-grid">
          ${TAG_COLORS.map(
            (c) => html`
              <button
                key=${c}
                type="button"
                onClick=${() => {
                  onChange(c);
                  close();
                }}
                className=${cx('color-grid__swatch tap', c === value && 'is-selected')}
                aria-label=${t(`tags.colors.${c}`)}
                title=${t(`tags.colors.${c}`)}
              >
                <${TagDot} color=${c} className="tag-dot--lg" />
              </button>
            `,
          )}
        </div>
      `}
    </${Popover}>
  `;
}

function TagRow({ tag, usage }) {
  const [name, setName] = useState(tag.name);

  const remove = async () => {
    const ok = await confirm({
      title: t('tags.deleteTitle', { name: tag.name }),
      message: usage ? t('tags.deleteMessage', { count: usage }) : undefined,
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (ok) {
      deleteTag(tag.id);
      toast(t('tags.deleted'));
    }
  };

  return html`
    <div className="tag-row">
      <${ColorPicker} value=${tag.color} onChange=${(color) => updateTag(tag.id, { color })} />
      <input
        value=${name}
        onChange=${(e) => setName(e.target.value)}
        onPointerDown=${stop}
        onKeyDown=${(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur=${() => {
          const v = name.trim();
          if (!v) setName(tag.name);
          else if (v !== tag.name) updateTag(tag.id, { name: v });
        }}
        aria-label=${t('tags.name')}
        className="tag-row__name"
      />
      <span className="tag-row__usage tabular">${t('tags.uses', { count: usage })}</span>
      <button type="button" onPointerDown=${stop} onClick=${remove} className="icon-btn icon-btn--danger" aria-label=${t('tags.delete')}>
        <${Trash2} size=${16} />
      </button>
    </div>
  `;
}

/** "Tags" section of Settings: rename, recolor, reorder and delete. */
export function TagManager() {
  const tags = useSortedTags();
  const projects = useProjects();
  const tasks = useTasks();
  const [name, setName] = useState('');
  const usage = useMemo(() => {
    const m = new Map();
    for (const e of [...projects, ...tasks]) for (const id of e.tagIds) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [projects, tasks]);

  return html`
    <div>
      ${tags.length
        ? html`
            <${SortableList}
              items=${tags}
              onMove=${(tag, to, list) => moveToIndex(list, tag.id, to).forEach((u) => updateTag(u.id, { order: u.order }))}
              renderItem=${(tag) => html`<${TagRow} tag=${tag} usage=${usage.get(tag.id) ?? 0} />`}
              renderOverlay=${(tag) => html`<div className="lifted"><${TagRow} tag=${tag} usage=${usage.get(tag.id) ?? 0} /></div>`}
            />
          `
        : html`<${EmptyState} className="empty-state--compact" icon="🏷️" title=${t('tags.emptyTitle')} description=${t('tags.emptyText')} />`}
      <form
        className="inline-form"
        onSubmit=${(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          createTag(name, TAG_COLORS[(tags.length + 1) % TAG_COLORS.length]);
          setName('');
        }}
      >
        <input value=${name} onChange=${(e) => setName(e.target.value)} placeholder=${t('tags.newPlaceholder')} maxLength=${60} className="input" />
        <button type="submit" className="square-btn" aria-label=${t('tags.create', { name: name.trim() })}>
          <${Plus} size=${18} />
        </button>
      </form>
    </div>
  `;
}
