import { html, useMemo, useState } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { Check, Plus, Settings2, Tag as TagIcon } from '../../libs/icons.js';
import { useNavigate } from '../../libs/react-router.js';
import { normalizeText, TAG_COLORS } from '../core/index.js';
import { useSortedTags, useTagsMap } from '../data/hooks.js';
import { createTag } from '../data/repo.js';
import { cx, haptic } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { Popover } from './Popover.js';

/** CSS color of a tag color name (defined in style.css). */
export const tagColor = (color) => `var(--tag-${color})`;

export function TagDot({ color, className }) {
  return html`<span className=${cx('tag-dot', className)} style=${{ background: tagColor(color) }} />`;
}

export function TagChip({ tag, size = 'sm', onRemove }) {
  return html`
    <${motion.span}
      layout
      initial=${{ opacity: 0, scale: 0.8 }}
      animate=${{ opacity: 1, scale: 1 }}
      exit=${{ opacity: 0, scale: 0.8 }}
      className=${cx('tag-chip', size === 'xs' && 'tag-chip--xs')}
    >
      <${TagDot} color=${tag.color} />
      <span className="truncate">${tag.name}</span>
      ${onRemove &&
      html`<button type="button" onClick=${onRemove} className="tag-chip__remove" aria-label=${t('common.remove')}>×</button>`}
    </${motion.span}>
  `;
}

export function TagList({ ids, max = 3, size = 'xs' }) {
  const map = useTagsMap();
  const tags = ids.map((id) => map.get(id)).filter(Boolean);
  if (!tags.length) return null;
  return html`
    <span className="tag-list">
      ${tags.slice(0, max).map((tag) => html`<${TagChip} key=${tag.id} tag=${tag} size=${size} />`)}
      ${tags.length > max && html`<span className="tag-list__more">+${tags.length - max}</span>`}
    </span>
  `;
}

/** Multi-select tag picker with search and inline creation. */
export function TagPicker({ value, onChange, trigger }) {
  const tags = useSortedTags();
  const map = useTagsMap();
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const filtered = useMemo(() => {
    const nq = normalizeText(q);
    return nq ? tags.filter((tag) => normalizeText(tag.name).includes(nq)) : tags;
  }, [tags, q]);
  const exact = tags.some((tag) => normalizeText(tag.name) === normalizeText(q));
  const toggle = (id) => {
    haptic(5);
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  };
  const create = () => {
    const name = q.trim();
    if (!name) return;
    const color = TAG_COLORS[(tags.length + 1) % TAG_COLORS.length];
    const id = createTag(name, color);
    onChange([...value, id]);
    setQ('');
  };
  const selected = value.map((id) => map.get(id)).filter(Boolean);

  return html`
    <${Popover}
      title=${t('tags.title')}
      trigger=${(p, open) => html`
        <${motion.button}
          ...${p}
          type="button"
          whileTap=${{ scale: 0.96 }}
          className=${cx('chip-btn chip-btn--wrap', open && 'is-active')}
        >
          ${trigger !== 'button' && selected.length
            ? html`<${AnimatePresence} initial=${false}>
                ${selected.map((tag) => html`<${TagChip} key=${tag.id} tag=${tag} />`)}
              </${AnimatePresence}>`
            : html`<span className="chip-btn__placeholder">
                <${TagIcon} size=${14} />
                ${selected.length ? t('tags.count', { count: selected.length }) : t('tags.title')}
              </span>`}
        </${motion.button}>
      `}
    >
      <div className="tag-picker">
        <input
          autoFocus
          value=${q}
          onChange=${(e) => setQ(e.target.value)}
          onKeyDown=${(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered.length) toggle(filtered[0].id);
              else create();
            }
          }}
          placeholder=${t('tags.searchOrCreate')}
          className="search-input"
        />
        <div className="tag-picker__list">
          ${filtered.map((tag) => {
            const on = value.includes(tag.id);
            return html`
              <button key=${tag.id} type="button" onClick=${() => toggle(tag.id)} className="option-row">
                <span className=${cx('checkbox', on && 'is-checked')}>${on && html`<${Check} size=${12} strokeWidth=${3} />`}</span>
                <${TagDot} color=${tag.color} className="tag-dot--md" />
                <span className="grow truncate">${tag.name}</span>
              </button>
            `;
          })}
          ${q.trim() &&
          !exact &&
          html`<button type="button" onClick=${create} className="option-row">
            <${Plus} size=${16} />
            ${t('tags.create', { name: q.trim() })}
          </button>`}
          ${!tags.length && !q && html`<p className="tag-picker__empty">${t('tags.typeToCreate')}</p>`}
        </div>
        <button type="button" onClick=${() => navigate('/settings#tags')} className="tag-picker__manage">
          <${Settings2} size=${14} /> ${t('tags.manage')}
        </button>
      </div>
    </${Popover}>
  `;
}
