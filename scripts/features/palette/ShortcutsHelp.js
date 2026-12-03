import { html } from '../../../libs/react.js';
import { modKey } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Modal } from '../../ui/Modal.js';
import { Kbd } from '../../ui/misc.js';
import { useUI } from '../../ui/uiStore.js';

/** Shortcut groups: [keys, i18n key of the description]. Built on render so labels follow the language. */
const groups = () => [
  {
    title: t('shortcuts.groups.general'),
    items: [
      [[modKey, 'K'], 'shortcuts.search'],
      [['?'], 'shortcuts.showShortcuts'],
      [['G', 'P'], 'shortcuts.goProjects'],
      [['G', 'A'], 'shortcuts.goAgenda'],
      [['G', 'S'], 'shortcuts.goSettings'],
      [['N'], 'shortcuts.new'],
      [['Esc'], 'shortcuts.close'],
    ],
  },
  {
    title: t('nav.projects'),
    items: [
      [['/'], 'shortcuts.searchProjects'],
      [['1'], 'shortcuts.pageTab'],
      [['2'], 'shortcuts.tasksTab'],
    ],
  },
  {
    title: t('nav.agenda'),
    items: [
      [['←', '→'], 'shortcuts.prevNextDay'],
      [['↑', '↓'], 'shortcuts.prevNextWeek'],
      [[t('shortcuts.keys.pageUp'), t('shortcuts.keys.pageDown')], 'shortcuts.prevNextPeriod'],
      [['T'], 'shortcuts.goToday'],
      [['M'], 'shortcuts.monthView'],
      [['W'], 'shortcuts.weekView'],
    ],
  },
  {
    title: t('shortcuts.groups.openTask'),
    items: [
      [[modKey, 'S'], 'common.save'],
      [[modKey, 'Enter'], 'common.save'],
    ],
  },
  {
    title: t('shortcuts.groups.editor'),
    items: [
      [['/'], 'shortcuts.insertBlock'],
      [[modKey, 'B'], 'editor.bold'],
      [[modKey, 'I'], 'editor.italic'],
      [[modKey, 'U'], 'editor.underline'],
      [[modKey, 'Shift', 'S'], 'editor.strike'],
      [[modKey, 'Shift', 'H'], 'editor.highlight'],
      [[modKey, 'Alt', '1–3'], 'shortcuts.headings'],
      [[modKey, 'Shift', '7 / 8 / 9'], 'shortcuts.lists'],
      [[modKey, 'Shift', 'L / E / R / J'], 'shortcuts.align'],
      [['Tab'], 'shortcuts.indent'],
      [['Shift', 'Tab'], 'editor.outdent'],
    ],
  },
];

export function ShortcutsHelp() {
  const open = useUI((s) => s.shortcutsOpen);
  return html`
    <${Modal} open=${open} onClose=${() => useUI.setState({ shortcutsOpen: false })} size="lg" title=${t('shortcuts.title')}>
      <div className="shortcuts">
        ${groups().map(
          (g) => html`
            <div key=${g.title}>
              <h3 className="eyebrow">${g.title}</h3>
              <div className="stack gap-1">
                ${g.items.map(
                  ([keys, label]) => html`
                    <div key=${label + keys.join()} className="shortcuts__row">
                      <span className="muted">${t(label)}</span>
                      <span className="row gap-1 shrink-0">${keys.map((k, i) => html`<${Kbd} key=${i}>${k}</${Kbd}>`)}</span>
                    </div>
                  `,
                )}
              </div>
            </div>
          `,
        )}
      </div>
    </${Modal}>
  `;
}
