import { html, useEffect, useRef, useState } from '../../../libs/react.js';
import { motion } from '../../../libs/motion.js';
import { CornerDownLeft, Maximize2, Plus } from '../../../libs/icons.js';
import { cx, haptic } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';

/** Strips list markers ("- ", "1. ", "[ ] ") from a pasted line. */
export const cleanLine = (l) => l.replace(/^\s*([-*•]|\d+[.)]|\[[ xX]\])\s+/, '').trim();

/**
 * Quick-add field. Enter creates a task; pasting several lines creates several tasks.
 * Listens to the global `mq:quickadd` event to take focus (shortcut N).
 */
export function QuickAdd({ onAdd, onAddMany, onExpand, placeholder, className }) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const focus = () => ref.current?.focus();
    window.addEventListener('mq:quickadd', focus);
    return () => window.removeEventListener('mq:quickadd', focus);
  }, []);

  const submit = () => {
    const title = value.trim();
    if (!title) return;
    haptic(8);
    onAdd(title);
    setValue('');
  };

  return html`
    <div className=${cx('quick-add', focused && 'is-focused', className)} onClick=${() => ref.current?.focus()}>
      <${motion.span} animate=${{ rotate: focused ? 90 : 0 }} className="quick-add__icon">
        <${Plus} size=${18} />
      </${motion.span}>
      <input
        ref=${ref}
        value=${value}
        onChange=${(e) => setValue(e.target.value)}
        onFocus=${() => setFocused(true)}
        onBlur=${() => setFocused(false)}
        onKeyDown=${(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (e.metaKey || e.ctrlKey) onExpand?.(value.trim());
            else submit();
          }
          if (e.key === 'Escape') {
            setValue('');
            e.currentTarget.blur();
          }
        }}
        onPaste=${(e) => {
          const lines = e.clipboardData.getData('text/plain').split(/\r?\n/).map(cleanLine).filter(Boolean);
          if (lines.length > 1) {
            e.preventDefault();
            if (onAddMany) onAddMany(lines.slice(0, 100));
            else lines.slice(0, 100).forEach((l) => onAdd(l));
            haptic([6, 20, 6]);
          }
        }}
        placeholder=${placeholder ?? t('tasks.addPlaceholder')}
        enterKeyHint="done"
        className="quick-add__input"
      />
      ${value.trim()
        ? html`
            <${motion.button}
              type="button"
              initial=${{ scale: 0.6, opacity: 0 }}
              animate=${{ scale: 1, opacity: 1 }}
              whileTap=${{ scale: 0.85 }}
              onMouseDown=${(e) => e.preventDefault()}
              onClick=${submit}
              className="quick-add__submit"
              aria-label=${t('common.add')}
            >
              <${CornerDownLeft} size=${16} />
            </${motion.button}>
          `
        : onExpand &&
          html`
            <button
              type="button"
              onMouseDown=${(e) => e.preventDefault()}
              onClick=${(e) => {
                e.stopPropagation();
                onExpand('');
              }}
              className="quick-add__expand"
              aria-label=${t('tasks.createWithDetails')}
              title=${t('tasks.createWithDetails')}
            >
              <${Maximize2} size=${15} />
            </button>
          `}
    </div>
  `;
}
