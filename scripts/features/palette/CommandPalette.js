import { html, useEffect, useMemo, useRef, useState } from '../../../libs/react.js';
import { useLocation, useNavigate } from '../../../libs/react-router.js';
import { motion } from '../../../libs/motion.js';
import {
  CalendarCheck,
  CalendarDays,
  FolderKanban,
  FolderPlus,
  KeyRound,
  Keyboard,
  Languages,
  ListPlus,
  Moon,
  Search,
  Settings,
} from '../../../libs/icons.js';
import { PRIORITY_META, scoreMatch } from '../../core/index.js';
import { useProjects, useProjectsMap, useSettings, useTasks } from '../../data/hooks.js';
import { updateSettings } from '../../data/repo.js';
import { cx } from '../../utils/utils.js';
import { getLanguage, setLanguage, t } from '../../i18n/index.js';
import { Modal } from '../../ui/Modal.js';
import { Kbd } from '../../ui/misc.js';
import { openCreateProject, openNewTask, openShortcuts, openTask, useUI } from '../../ui/uiStore.js';
import { TaskCheck } from '../../ui/TaskCheck.js';

/**
 * @typedef {object} PaletteItem
 * @property {string} id
 * @property {string} group
 * @property {string} label
 * @property {string} [hint]
 * @property {any} icon
 * @property {number} [score]
 * @property {() => void} run
 */

const emoji = (e) => html`<span className="emoji emoji--lg">${e}</span>`;

/** Search and command palette (Ctrl/⌘+K). */
export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const close = () => useUI.setState({ paletteOpen: false });
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const projects = useProjects();
  const projectsMap = useProjectsMap();
  const tasks = useTasks();
  const settings = useSettings();
  const listRef = useRef(null);

  // Reset the search in the same render it opens (not in an effect), so keys typed
  // right after Ctrl+K never mix with the previous search.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQ('');
      setIndex(0);
    }
  }

  const currentProjectId = /^\/projects\/([^/]+)/.exec(location.pathname)?.[1];

  const items = useMemo(() => {
    const go = (fn) => () => {
      close();
      fn();
    };
    const actions = t('palette.groups.actions');
    const goTo = t('palette.groups.goTo');
    const nextLanguage = getLanguage() === 'es' ? 'en' : 'es';
    /** @type {PaletteItem[]} */
    const commands = [
      { id: 'c-new-project', group: actions, label: t('projects.new'), icon: html`<${FolderPlus} size=${17} />`, run: go(openCreateProject) },
      {
        id: 'c-new-task',
        group: actions,
        label: currentProjectId ? t('palette.newTaskInProject') : t('palette.newTask'),
        icon: html`<${ListPlus} size=${17} />`,
        run: go(() => openNewTask({ projectId: currentProjectId ?? null })),
      },
      {
        id: 'c-today',
        group: goTo,
        label: t('palette.todayAgenda'),
        icon: html`<${CalendarCheck} size=${17} />`,
        hint: 'G A',
        run: go(() => navigate('/agenda')),
      },
      {
        id: 'c-projects',
        group: goTo,
        label: t('nav.projects'),
        icon: html`<${FolderKanban} size=${17} />`,
        hint: 'G P',
        run: go(() => navigate('/projects')),
      },
      {
        id: 'c-settings',
        group: goTo,
        label: t('nav.settings'),
        icon: html`<${Settings} size=${17} />`,
        hint: 'G S',
        run: go(() => navigate('/settings')),
      },
      { id: 'c-api', group: goTo, label: t('settings.api.title'), icon: html`<${KeyRound} size=${17} />`, run: go(() => navigate('/settings#api')) },
      {
        id: 'c-theme',
        group: actions,
        label: t('palette.toggleTheme'),
        icon: html`<${Moon} size=${17} />`,
        run: go(() => updateSettings({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })),
      },
      {
        id: 'c-language',
        group: actions,
        label: t('palette.switchLanguage', { language: t(`languages.${nextLanguage}`) }),
        icon: html`<${Languages} size=${17} />`,
        run: go(() => {
          setLanguage(nextLanguage);
          updateSettings({ language: nextLanguage });
        }),
      },
      { id: 'c-keys', group: actions, label: t('shortcuts.title'), icon: html`<${Keyboard} size=${17} />`, hint: '?', run: go(openShortcuts) },
    ];
    const query = q.trim();
    if (!query) {
      const recent = [...projects]
        .filter((p) => p.status !== 'archived')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 5)
        .map((p) => ({
          id: `p-${p.id}`,
          group: t('palette.groups.recent'),
          label: p.name,
          icon: emoji(p.icon),
          run: go(() => navigate(`/projects/${p.id}`)),
        }));
      return [...commands.slice(0, 2), ...recent, ...commands.slice(2)];
    }
    const byScore = (a, b) => (b.score ?? 0) - (a.score ?? 0);
    const cmd = commands.map((c) => ({ ...c, score: scoreMatch(query, [{ text: c.label, weight: 2 }]) })).filter((c) => c.score > 0);
    const proj = projects
      .map((p) => ({
        id: `p-${p.id}`,
        group: t('nav.projects'),
        label: p.name,
        hint:
          p.status === 'archived'
            ? t('projectStatus.archived')
            : PRIORITY_META[p.priority].weight
              ? t(`priority.${p.priority}`)
              : undefined,
        icon: emoji(p.icon),
        score: scoreMatch(query, [{ text: p.name, weight: 3 }, { text: p.description }]) * (p.status === 'archived' ? 0.5 : 1),
        run: go(() => navigate(`/projects/${p.id}`)),
      }))
      .filter((i) => i.score > 0)
      .sort(byScore)
      .slice(0, 6);
    const tk = tasks
      .map((task) => {
        const p = task.projectId ? projectsMap.get(task.projectId) : undefined;
        return {
          id: `t-${task.id}`,
          group: t('palette.groups.tasks'),
          label: task.title,
          hint: p ? `${p.icon} ${p.name}` : t('tasks.noProject'),
          icon: html`<${TaskCheck} size=${15} status=${task.status} onToggle=${() => {}} className="no-pointer" />`,
          score: scoreMatch(query, [{ text: task.title, weight: 3 }, { text: task.excerpt }]) * (task.status === 'done' ? 0.6 : 1),
          run: go(() => openTask(task.id)),
        };
      })
      .filter((i) => i.score > 0)
      .sort(byScore)
      .slice(0, 10);
    return [...proj, ...tk, ...cmd];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, projects, tasks, projectsMap, currentProjectId, settings.theme, settings.language]);

  useEffect(() => setIndex(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  let lastGroup = '';
  return html`
    <${Modal} open=${open} onClose=${close} size="lg" hideClose className="palette">
      <div className="palette__inner">
        <div className="palette__search">
          <${Search} size=${18} className="muted" />
          <input
            data-autofocus
            value=${q}
            onChange=${(e) => setQ(e.target.value)}
            onKeyDown=${(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                items[index]?.run();
              }
            }}
            placeholder=${t('palette.placeholder')}
            className="palette__input"
          />
          <${Kbd} className="hide-phone">Esc</${Kbd}>
        </div>
        <div ref=${listRef} className="palette__list">
          ${items.length === 0 && html`<p className="palette__empty">${t('palette.noResults', { query: q })}</p>`}
          ${items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return html`
              <div key=${it.id}>
                ${header && html`<div className="menu-label">${header}</div>`}
                <button
                  type="button"
                  data-i=${i}
                  onMouseMove=${() => setIndex(i)}
                  onClick=${it.run}
                  className=${cx('palette__item tap', i === index && 'is-active')}
                >
                  ${i === index &&
                  html`<${motion.span}
                    layoutId="palette-active"
                    className="palette__highlight"
                    transition=${{ type: 'spring', stiffness: 700, damping: 45 }}
                  />`}
                  <span className="palette__icon">${it.icon}</span>
                  <span className="palette__label truncate">${it.label}</span>
                  ${it.hint && html`<span className="palette__hint truncate">${it.hint}</span>`}
                </button>
              </div>
            `;
          })}
        </div>
        <div className="palette__footer hide-phone">
          <span className="row gap-1"><${Kbd}>↑</${Kbd}><${Kbd}>↓</${Kbd}> ${t('palette.navigate')}</span>
          <span className="row gap-1"><${Kbd}>Enter</${Kbd}> ${t('palette.open')}</span>
          <span className="row gap-1 palette__brand"><${CalendarDays} size=${12} /> MemoraQ</span>
        </div>
      </div>
    </${Modal}>
  `;
}
