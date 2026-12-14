import { html, useMemo, useRef, useState } from '../../../libs/react.js';
import { useNavigate } from '../../../libs/react-router.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { ArrowDownUp, Plus, Search, Tag as TagIcon, X } from '../../../libs/icons.js';
import { PRIORITY_META, scoreMatch } from '../../core/index.js';
import { useProjects, useProjectStats, useSortedTags } from '../../data/hooks.js';
import { useData } from '../../data/store.js';
import { useHotkeys } from '../../hooks/useHotkeys.js';
import { cx, modKey } from '../../utils/utils.js';
import { getLanguage, t } from '../../i18n/index.js';
import { Button } from '../../ui/Button.js';
import { Popover } from '../../ui/Popover.js';
import { MenuItem, MenuLabel } from '../../ui/Menu.js';
import { PriorityIcon } from '../../ui/Priority.js';
import { TagDot, TagList } from '../../ui/Tags.js';
import { EmptyState, Kbd, ProgressBar, ProgressRing, Segmented } from '../../ui/misc.js';
import { openCreateProject } from '../../ui/uiStore.js';
import { fromTouch, openContextMenu, useContextTrigger } from '../../ui/ContextMenu.js';
import { useIsCut } from '../../ui/clipboard.js';
import { SelectionBar } from '../../ui/SelectionBar.js';
import { HScroll } from '../../ui/scrollHints.js';
import { CheckCheck, ClipboardPaste, LayoutGrid, LayoutList, SquareDashed } from '../../ui/extraIcons.js';
import {
  clearSelection,
  handleSelectClick,
  idsIn,
  setSelection,
  useIsSelected,
  useMarquee,
  useSelectedIds,
  useSelectionHotkeys,
  useSelectionMode,
} from '../../ui/selection.js';
import { ProjectMenu } from './ProjectMenu.js';
import {
  copyProjects,
  deleteMany,
  duplicateMany,
  openProjectMenu,
  pasteProjects,
  projectBarActions,
  projectsByIds,
  PROJECTS_SCOPE,
} from './actions.js';

const STATUS_FILTERS = ['open', 'completed', 'archived', 'all'];
const SORTS = ['priority', 'updated', 'created', 'name', 'progress'];
const VIEWS = ['grid', 'list'];

/** useState that is remembered on this device (localStorage). */
function usePersisted(key, initial, allowed) {
  const [v, setV] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return allowed.includes(stored) ? stored : initial;
    } catch {
      return initial;
    }
  });
  const set = (nv) => {
    setV(nv);
    try {
      localStorage.setItem(key, nv);
    } catch {
      /* storage unavailable */
    }
  };
  return [v, set];
}

export function ProjectsPage() {
  const projects = useProjects();
  const loaded = useData((s) => s.loaded.projects);
  const stats = useProjectStats();
  const tags = useSortedTags();
  const [q, setQ] = useState('');
  const [status, setStatus] = usePersisted('mq-projects-status', 'open', STATUS_FILTERS);
  const [sort, setSort] = usePersisted('mq-projects-sort', 'priority', SORTS);
  const [view, setView] = usePersisted('mq-projects-view', 'grid', VIEWS);
  const [tagFilter, setTagFilter] = useState([]);
  const searchRef = useRef(null);
  const gridRef = useRef(null);
  const navigate = useNavigate();
  const selected = useSelectedIds(PROJECTS_SCOPE);
  const selectingMode = useSelectionMode(PROJECTS_SCOPE);
  const ordered = () => idsIn(gridRef.current);

  useHotkeys({
    n: () => openCreateProject(),
    '/': () => searchRef.current?.focus(),
  });

  useMarquee(gridRef, PROJECTS_SCOPE, { from: '.shell__main', onHold: (at) => openPageMenu(at) });
  useSelectionHotkeys(PROJECTS_SCOPE, {
    all: ordered,
    copy: (ids) => copyProjects(projectsByIds(ids)),
    paste: (text) => pasteProjects(text),
    duplicate: (ids) => duplicateMany(projectsByIds(ids)),
    remove: (ids) => deleteMany(projectsByIds(ids)),
    open: (ids) => navigate(`/projects/${ids[0]}`),
  });

  /** Right click on an empty part of the page. */
  const pageMenu = (e) => {
    if (e.target.closest('[data-select-id], input, textarea, button, a, [contenteditable="true"]')) return;
    e.preventDefault();
    if (fromTouch(e)) return; // fingers: useMarquee's onHold
    openPageMenu(e);
  };
  const openPageMenu = (at) => {
    const touch = at.pointerType === 'touch';
    openContextMenu(at, [
      { label: t('projects.new'), icon: html`<${Plus} size=${16} />`, hint: 'N', onSelect: openCreateProject },
      '-',
      { label: t('clipboard.paste'), icon: html`<${ClipboardPaste} size=${16} />`, hint: `${modKey}+V`, onSelect: () => pasteProjects(null) },
      visible.length > 0 && {
        label: t('selection.all'),
        icon: html`<${CheckCheck} size=${16} />`,
        hint: `${modKey}+A`,
        onSelect: () => setSelection(PROJECTS_SCOPE, ordered()),
      },
      touch &&
        visible.length > 0 && {
          label: t('selection.select'),
          icon: html`<${SquareDashed} size=${16} />`,
          onSelect: () => setSelection(PROJECTS_SCOPE, [], { mode: true }),
        },
      '-',
      {
        label: t('projects.view.grid'),
        icon: html`<${LayoutGrid} size=${16} />`,
        checked: view === 'grid',
        onSelect: () => setView('grid'),
      },
      {
        label: t('projects.view.list'),
        icon: html`<${LayoutList} size=${16} />`,
        checked: view === 'list',
        onSelect: () => setView('list'),
      },
    ], { touch });
  };

  const visible = useMemo(() => {
    let list = projects.filter((p) => {
      if (status === 'open' && !(p.status === 'active' || p.status === 'paused')) return false;
      if (status === 'completed' && p.status !== 'completed') return false;
      if (status === 'archived' && p.status !== 'archived') return false;
      if (tagFilter.length && !tagFilter.every((id) => p.tagIds.includes(id))) return false;
      return true;
    });
    const scores = new Map();
    if (q.trim()) {
      list = list.filter((p) => {
        const s = scoreMatch(q, [
          { text: p.name, weight: 3 },
          { text: p.description, weight: 1 },
        ]);
        scores.set(p.id, s);
        return s > 0;
      });
    }
    const lang = getLanguage();
    const compare = {
      priority: (a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight || b.updatedAt - a.updatedAt,
      updated: (a, b) => b.updatedAt - a.updatedAt,
      created: (a, b) => b.createdAt - a.createdAt,
      name: (a, b) => a.name.localeCompare(b.name, lang),
      progress: (a, b) => (stats.get(b.id)?.progress ?? 0) - (stats.get(a.id)?.progress ?? 0),
    };
    return [...list].sort((a, b) => (q.trim() ? (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) : 0) || compare[sort](a, b));
  }, [projects, status, tagFilter, q, sort, stats]);

  const activeCount = projects.filter((p) => p.status === 'active').length;
  const toggleTag = (id) => setTagFilter((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  return html`
    <div className="page page--wide" onContextMenu=${pageMenu}>
      <header className="page-header">
        <div>
          <h1 className="page-title">${t('nav.projects')}</h1>
          <p className="page-subtitle">${t('projects.summary', { active: activeCount, total: projects.length })}</p>
        </div>
        <${Button} variant="primary" onClick=${openCreateProject} icon=${html`<${Plus} size=${18} />`} className="hide-phone">
          ${t('projects.new')} <${Kbd} className="kbd--on-inverse">N</${Kbd}>
        </${Button}>
      </header>

      <div className="filters">
        <div className="search-field grow">
          <${Search} size=${16} className="search-field__icon" />
          <input
            ref=${searchRef}
            value=${q}
            onChange=${(e) => setQ(e.target.value)}
            onKeyDown=${(e) => {
              if (e.key === 'Escape') {
                setQ('');
                e.currentTarget.blur();
              }
            }}
            placeholder=${t('projects.searchPlaceholder')}
            className="search-field__input"
          />
          ${q &&
          html`
            <button type="button" onClick=${() => setQ('')} className="search-field__clear" aria-label=${t('common.clear')}>
              <${X} size=${15} />
            </button>
          `}
        </div>
        <${HScroll} className="filters__controls" wrapperClassName="filters__scroll">
          <${Segmented}
            layoutId="projects-status"
            value=${status}
            onChange=${setStatus}
            options=${STATUS_FILTERS.map((s) => ({ value: s, label: t(`projects.filter.${s}`) }))}
          />
          <${Popover}
            title=${t('projects.filterByTag')}
            placement="bottom-end"
            trigger=${(p, open) => html`
              <button
                ...${p}
                type="button"
                className=${cx('filter-btn', tagFilter.length && 'is-applied', open && 'is-open')}
                aria-label=${t('projects.filterByTag')}
              >
                <${TagIcon} size=${15} />
                ${tagFilter.length ? tagFilter.length : ''}
              </button>
            `}
          >
            <div className="menu menu--wide">
              <${MenuLabel}>${t('tags.title')}</${MenuLabel}>
              ${tags.map(
                (tag) => html`
                  <${MenuItem}
                    key=${tag.id}
                    icon=${html`<${TagDot} color=${tag.color} />`}
                    selected=${tagFilter.includes(tag.id)}
                    onSelect=${() => toggleTag(tag.id)}
                  >
                    ${tag.name}
                  </${MenuItem}>
                `,
              )}
              ${!tags.length && html`<p className="menu-empty">${t('tags.none')}</p>`}
              ${tagFilter.length > 0 &&
              html`<${MenuItem} icon=${html`<${X} size=${15} />`} onSelect=${() => setTagFilter([])}>${t('projects.clearFilter')}</${MenuItem}>`}
            </div>
          </${Popover}>
          <${Popover}
            title=${t('projects.sortBy')}
            placement="bottom-end"
            trigger=${(p, open) => html`
              <button ...${p} type="button" className=${cx('filter-btn', open && 'is-open')} aria-label=${t('projects.sortBy')}>
                <${ArrowDownUp} size=${15} />
                <span className="hide-phone">${t(`projects.sort.${sort}`)}</span>
              </button>
            `}
          >
            ${(close) => html`
              <div className="menu">
                ${SORTS.map(
                  (s) => html`
                    <${MenuItem}
                      key=${s}
                      selected=${s === sort}
                      onSelect=${() => {
                        setSort(s);
                        close();
                      }}
                    >
                      ${t(`projects.sort.${s}`)}
                    </${MenuItem}>
                  `,
                )}
              </div>
            `}
          </${Popover}>
          <${Segmented}
            layoutId="projects-view"
            size="sm"
            className="segmented--icons"
            value=${view}
            onChange=${setView}
            options=${[
              { value: 'grid', label: html`<${LayoutGrid} size=${16} />`, title: t('projects.view.grid') },
              { value: 'list', label: html`<${LayoutList} size=${16} />`, title: t('projects.view.list') },
            ]}
          />
        </${HScroll}>
      </div>

      ${!loaded
        ? view === 'list'
          ? html`<div className="project-list">${[0, 1, 2, 3, 4, 5].map((i) => html`<div key=${i} className="skeleton skeleton--row" />`)}</div>`
          : html`<div className="project-grid">${[0, 1, 2, 3, 4, 5].map((i) => html`<div key=${i} className="skeleton skeleton--card" />`)}</div>`
        : visible.length
          ? html`
              <${motion.div}
                layout
                key=${view}
                ref=${gridRef}
                className=${view === 'list' ? 'project-list' : 'project-grid'}
                role="list"
              >
                <${AnimatePresence} mode="popLayout" initial=${false}>
                  ${visible.map(
                    (p, i) => html`<${ProjectCard} key=${p.id} project=${p} index=${i} ordered=${ordered} list=${view === 'list'} />`,
                  )}
                </${AnimatePresence}>
              </${motion.div}>
            `
          : projects.length
            ? html`<${EmptyState} icon="🔍" title=${t('projects.noMatchTitle')} description=${t('projects.noMatchText')} />`
            : html`
                <${EmptyState}
                  icon="🧠"
                  title=${t('projects.emptyTitle')}
                  description=${t('projects.emptyText')}
                  action=${html`
                    <${Button} variant="primary" onClick=${openCreateProject} icon=${html`<${Plus} size=${18} />`}>
                      ${t('projects.create')}
                    </${Button}>
                  `}
                />
              `}

      <${motion.button}
        type="button"
        whileTap=${{ scale: 0.88 }}
        initial=${{ scale: 0 }}
        animate=${{ scale: 1 }}
        transition=${{ type: 'spring', stiffness: 400, damping: 18, delay: 0.2 }}
        onClick=${openCreateProject}
        className="fab only-phone"
        aria-label=${t('projects.new')}
      >
        <${Plus} size=${26} />
      </${motion.button}>

      <${SelectionBar}
        count=${selected.length}
        actions=${selected.length ? projectBarActions(selected) : []}
        onClear=${clearSelection}
        onSelectAll=${() => setSelection(PROJECTS_SCOPE, ordered())}
        allSelected=${selected.length >= visible.length}
        active=${selectingMode}
      />
    </div>
  `;
}

function ProjectCard({ project, index, ordered, list = false }) {
  const navigate = useNavigate();
  const stats = useProjectStats().get(project.id);
  const selected = useIsSelected(PROJECTS_SCOPE, project.id);
  const selecting = useSelectionMode(PROJECTS_SCOPE);
  const cut = useIsCut('projects', project.id);
  const trigger = useContextTrigger((at) => openProjectMenu(at, project, navigate, { touch: at.pointerType === 'touch' }));
  const open = (e) => {
    if (e && handleSelectClick(e, PROJECTS_SCOPE, project.id, ordered)) return;
    navigate(`/projects/${project.id}`);
  };
  const faded = project.status === 'archived' || project.status === 'completed';
  const priority = html`
    <span className="project-card__priority" title=${t(`priority.${project.priority}`)}>
      <${PriorityIcon} priority=${project.priority} size=${list ? 18 : 20} />
    </span>
  `;
  const progressText = stats?.total ? t('projects.tasksDone', { done: stats.done, total: stats.total }) : t('projects.noTasks');
  const statusText = project.status !== 'active' ? t(`projectStatus.${project.status}`) : '';
  const common = {
    ...trigger,
    'data-select-id': project.id,
    'aria-selected': selected,
    layout: true,
    exit: { opacity: 0, scale: 0.96, transition: { duration: 0.15 } },
    whileTap: { scale: 0.985 },
    onClick: open,
    role: 'listitem',
    tabIndex: 0,
    'aria-label': project.name || t('common.untitled'),
    onKeyDown: (e) => e.key === 'Enter' && e.target === e.currentTarget && open(),
  };
  const states = [faded && 'is-faded', selected && 'is-selected', selecting && 'is-selecting', cut && 'is-cut'];

  if (list) {
    return html`
      <${motion.div}
        ...${common}
        initial=${{ opacity: 0, y: 8 }}
        animate=${{ opacity: 1, y: 0, transition: { delay: Math.min(index, 12) * 0.02, type: 'spring', stiffness: 420, damping: 34 } }}
        className=${cx('project-row tap', ...states)}
      >
        <span className="project-row__icon">${project.icon}</span>
        <div className="project-row__main">
          <div className="project-row__name truncate">${project.name || t('common.untitled')}</div>
          <div className="project-row__sub truncate">
            ${project.description || t('projects.noDescription')}
          </div>
        </div>
        <div className="project-row__tags"><${TagList} ids=${project.tagIds} max=${2} /></div>
        <div className="project-row__progress" title=${progressText}>
          <${ProgressRing} value=${stats?.progress ?? 0} size=${18} />
          <span className="tabular">${stats?.total ? `${stats.done}/${stats.total}` : '—'}</span>
          ${statusText && html`<span className="project-row__status">${statusText}</span>`}
        </div>
        ${priority}
        <${ProjectMenu} project=${project} className="project-card__menu" />
      </${motion.div}>
    `;
  }

  return html`
    <${motion.div}
      ...${trigger}
      data-select-id=${project.id}
      aria-selected=${selected}
      layout
      initial=${{ opacity: 0, y: 16, scale: 0.97 }}
      animate=${{
        opacity: 1,
        y: 0,
        scale: 1,
        transition: { delay: Math.min(index, 10) * 0.03, type: 'spring', stiffness: 380, damping: 30 },
      }}
      exit=${{ opacity: 0, scale: 0.94, transition: { duration: 0.15 } }}
      whileHover=${{ y: -3 }}
      whileTap=${{ scale: 0.985 }}
      onClick=${open}
      role="listitem"
      aria-label=${project.name || t('common.untitled')}
      tabIndex=${0}
      onKeyDown=${(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}
      className=${cx('project-card tap', faded && 'is-faded', selected && 'is-selected', selecting && 'is-selecting', cut && 'is-cut')}
    >
      <div className="project-card__top">
        <${motion.span} className="project-card__icon" whileHover=${{ scale: 1.15, rotate: -8 }}>${project.icon}</${motion.span}>
        <div className="row gap-1">
          ${priority}
          <${ProjectMenu} project=${project} className="project-card__menu" />
        </div>
      </div>
      <h3 className="project-card__name truncate">${project.name || t('common.untitled')}</h3>
      ${project.description
        ? html`<p className="project-card__description line-clamp-2">${project.description}</p>`
        : html`<p className="project-card__description is-empty">${t('projects.noDescription')}</p>`}
      <div className="project-card__tags">
        <${TagList} ids=${project.tagIds} max=${3} />
      </div>
      <div className="project-card__footer">
        <div className="project-card__progress-label">
          <span>${progressText}${statusText && ` · ${statusText}`}</span>
          ${stats?.total ? html`<span className="medium tabular project-card__percent">${Math.round(stats.progress * 100)}%</span>` : null}
        </div>
        <${ProgressBar} value=${stats?.progress ?? 0} />
      </div>
    </${motion.div}>
  `;
}
