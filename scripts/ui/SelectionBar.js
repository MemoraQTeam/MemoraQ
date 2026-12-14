/**
 * Bar shown while several items are selected: how many, and what can be done with them.
 * Desktop: a floating pill at the bottom. Phones: a bar that covers the bottom navigation,
 * with the less common actions under "More".
 */
import { html, createPortal } from '../../libs/react.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { MoreHorizontal, X } from '../../libs/icons.js';
import { cx } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { useIsMobile } from '../hooks/useMediaQuery.js';
import { openContextMenu } from './ContextMenu.js';
import { CheckCheck } from './extraIcons.js';

/**
 * @param {object} props
 * @param {number} props.count
 * @param {{ label: string, icon: any, onSelect: () => void, danger?: boolean, hint?: string }[]} props.actions
 * @param {() => void} props.onClear
 * @param {() => void} [props.onSelectAll]
 * @param {boolean} [props.allSelected]
 * @param {boolean} [props.active]  touch selection mode is on (shown even with nothing selected yet)
 */
export function SelectionBar({ count, actions, onClear, onSelectAll, allSelected, active = false }) {
  const isMobile = useIsMobile();
  const inline = isMobile ? actions.slice(0, 3) : actions;
  const overflow = isMobile ? actions.slice(3) : [];

  return createPortal(
    html`
      <${AnimatePresence}>
        ${(count > 0 || active) &&
        html`
          <${motion.div}
            role="toolbar"
            aria-label=${t('selection.count', { count })}
            className="selection-bar"
            initial=${{ y: 24, opacity: 0 }}
            animate=${{ y: 0, opacity: 1 }}
            exit=${{ y: 24, opacity: 0, transition: { duration: 0.15 } }}
            transition=${{ type: 'spring', stiffness: 520, damping: 38 }}
            onContextMenu=${(e) => e.preventDefault()}
          >
            <button type="button" className="selection-bar__close icon-btn icon-btn--sm" onClick=${onClear} aria-label=${t('selection.clear')} title=${t('selection.clear')}>
              <${X} size=${17} />
            </button>
            <${motion.span} key=${count} initial=${{ y: -6, opacity: 0 }} animate=${{ y: 0, opacity: 1 }} className="selection-bar__count tabular">
              ${t('selection.count', { count })}
            </${motion.span}>
            ${onSelectAll &&
            !allSelected &&
            html`
              <button type="button" className="selection-bar__all" onClick=${onSelectAll}>
                <${CheckCheck} size=${15} /><span>${t('selection.all')}</span>
              </button>
            `}
            <span className="selection-bar__sep" aria-hidden="true" />
            <div className="selection-bar__actions">
              ${inline.map(
                (a) => html`
                  <${motion.button}
                    key=${a.label}
                    type="button"
                    whileTap=${{ scale: 0.9 }}
                    className=${cx('selection-bar__action', a.danger && 'is-danger')}
                    onClick=${a.onSelect}
                    title=${a.hint ? `${a.label} (${a.hint})` : a.label}
                    aria-label=${a.label}
                  >
                    ${a.icon}
                    <span className="selection-bar__label">${a.label}</span>
                  </${motion.button}>
                `,
              )}
              ${overflow.length > 0 &&
              html`
                <button
                  type="button"
                  className="selection-bar__action"
                  aria-label=${t('common.more')}
                  onClick=${(e) =>
                    openContextMenu(null, overflow, { title: t('selection.count', { count }), touch: true, anchor: e.currentTarget })}
                >
                  <${MoreHorizontal} size=${18} />
                  <span className="selection-bar__label">${t('common.more')}</span>
                </button>
              `}
            </div>
          </${motion.div}>
        `}
      </${AnimatePresence}>
    `,
    document.body,
  );
}
