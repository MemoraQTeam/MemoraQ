import { html, useEffect, useRef, useState } from '../../../libs/react.js';
import { Link, useNavigate, useParams, useSearchParams } from '../../../libs/react-router.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { Check, ChevronDown, ChevronLeft, FileText, ListChecks } from '../../../libs/icons.js';
import { PROJECT_STATUSES, parseDocJson } from '../../core/index.js';
import { useProject, useProjectStats } from '../../data/hooks.js';
import { useData } from '../../data/store.js';
import { loadContent, saveContent, updateProject } from '../../data/repo.js';
import { isOfflineUnavailable, useSync } from '../../data/sync.js';
import { useHotkeys } from '../../hooks/useHotkeys.js';
import { timeAgo } from '../../utils/dates.js';
import { reportError } from '../../utils/errors.js';
import { cx } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { RichEditor } from '../../editor/RichEditor.js';
import { Popover } from '../../ui/Popover.js';
import { MenuItem } from '../../ui/Menu.js';
import { EmojiPicker } from '../../ui/EmojiPicker.js';
import { PrioritySelect } from '../../ui/Priority.js';
import { TagPicker } from '../../ui/Tags.js';
import { AutoTextarea, EmptyState, ProgressRing, Segmented } from '../../ui/misc.js';
import { Button } from '../../ui/Button.js';
import { CloudOff } from '../../ui/extraIcons.js';
import { TaskList } from '../tasks/TaskList.js';
import { ProjectMenu } from './ProjectMenu.js';

/** A project: header, rich page ("Page" tab) and TO-DO list ("Tasks" tab, `?tab=tasks`). */
export function ProjectPage() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const loaded = useData((s) => s.loaded.projects);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'tasks' ? 'tasks' : 'page';
  const setTab = (next) =>
    setParams(
      (p) => {
        if (next === 'tasks') p.set('tab', 'tasks');
        else p.delete('tab');
        return p;
      },
      { replace: true },
    );
  const stats = useProjectStats().get(projectId);

  useHotkeys({
    1: () => setTab('page'),
    2: () => setTab('tasks'),
    n: () => {
      setTab('tasks');
      setTimeout(() => window.dispatchEvent(new CustomEvent('mq:quickadd')), 60);
    },
  });

  if (!loaded) {
    return html`
      <div className="page stack gap-4">
        <div className="skeleton skeleton--icon" />
        <div className="skeleton skeleton--title" />
        <div className="skeleton skeleton--line" style=${{ width: '50%' }} />
        <div className="skeleton skeleton--block" />
      </div>
    `;
  }
  if (!project) {
    return html`
      <${EmptyState}
        className="empty-state--page"
        icon="🫥"
        title=${t('projects.notFoundTitle')}
        description=${t('projects.notFoundText')}
        action=${html`<${Button} onClick=${() => navigate('/projects')}>${t('projects.backToProjects')}</${Button}>`}
      />
    `;
  }

  return html`
    <div className="page">
      <div className="page-topbar">
        <${Link} to="/projects" className="back-link">
          <${ChevronLeft} size=${18} /> ${t('nav.projects')}
        </${Link}>
        <${ProjectMenu} project=${project} inPage onDeleted=${() => navigate('/projects')} />
      </div>

      <${Header} project=${project} />

      <div className="tabs-bar">
        <${Segmented}
          layoutId="project-tab"
          value=${tab}
          onChange=${setTab}
          options=${[
            { value: 'page', label: html`<${FileText} size=${15} /> ${t('projects.tabPage')}` },
            {
              value: 'tasks',
              label: html`
                <${ListChecks} size=${15} /> ${t('projects.tabTasks')}
                ${stats?.pending ? html`<span className="count-badge">${stats.pending}</span>` : null}
              `,
            },
          ]}
        />
        ${stats?.total
          ? html`
              <div className="row text-xs muted">
                <${ProgressRing} value=${stats.progress} size=${22} />
                <span className="tabular">${stats.done}/${stats.total}</span>
              </div>
            `
          : null}
      </div>

      <${AnimatePresence} mode="wait" initial=${false}>
        <${motion.div}
          key=${tab}
          initial=${{ opacity: 0, x: tab === 'tasks' ? 16 : -16 }}
          animate=${{ opacity: 1, x: 0 }}
          exit=${{ opacity: 0, x: tab === 'tasks' ? -16 : 16 }}
          transition=${{ duration: 0.18, ease: 'easeOut' }}
        >
          ${tab === 'page' ? html`<${ProjectContent} projectId=${project.id} />` : html`<${TaskList} projectId=${project.id} />`}
        </${motion.div}>
      </${AnimatePresence}>
    </div>
  `;
}

/** Text field that saves after a pause and follows remote changes while not focused. */
function useSyncedField(remote, save, delay = 600) {
  const [value, setValue] = useState(remote);
  const focused = useRef(false);
  const timer = useRef(0);
  const last = useRef(remote);
  useEffect(() => {
    if (!focused.current && remote !== last.current) {
      setValue(remote);
      last.current = remote;
    }
  }, [remote]);
  const commit = (v) => {
    clearTimeout(timer.current);
    if (v !== last.current) {
      last.current = v;
      save(v);
    }
  };
  return {
    value,
    onChange: (v) => {
      setValue(v);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => commit(v), delay);
    },
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      commit(value);
    },
  };
}

function Header({ project }) {
  const name = useSyncedField(project.name, (v) => v.trim() && updateProject(project.id, { name: v.trim() }));
  const desc = useSyncedField(project.description, (v) => updateProject(project.id, { description: v }));

  return html`
    <header className="project-header">
      <${Popover}
        title=${t('projects.icon')}
        trigger=${(p, open) => html`
          <${motion.button}
            ...${p}
            type="button"
            whileHover=${{ scale: 1.08, rotate: -4 }}
            whileTap=${{ scale: 0.88 }}
            className=${cx('project-header__icon', open && 'is-open')}
            aria-label=${t('projects.changeIcon')}
          >
            <${motion.span}
              key=${project.icon}
              initial=${{ scale: 0.3, rotate: -40 }}
              animate=${{ scale: 1, rotate: 0 }}
              transition=${{ type: 'spring', stiffness: 400, damping: 12 }}
            >
              ${project.icon}
            </${motion.span}>
          </${motion.button}>
        `}
      >
        ${(close) => html`
          <${EmojiPicker}
            value=${project.icon}
            onSelect=${(e) => {
              updateProject(project.id, { icon: e });
              close();
            }}
          />
        `}
      </${Popover}>
      <${AutoTextarea}
        value=${name.value}
        onChange=${(e) => name.onChange(e.target.value.replace(/\n/g, ' '))}
        onFocus=${name.onFocus}
        onBlur=${name.onBlur}
        onKeyDown=${(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.closest('.project-header')?.querySelector('textarea[data-desc]')?.focus();
          }
        }}
        placeholder=${t('common.untitled')}
        aria-label=${t('projects.name')}
        className="project-header__name"
      />
      <${AutoTextarea}
        data-desc
        value=${desc.value}
        onChange=${(e) => desc.onChange(e.target.value)}
        onFocus=${desc.onFocus}
        onBlur=${desc.onBlur}
        placeholder=${t('projects.addDescription')}
        aria-label=${t('projects.description')}
        className="project-header__description"
      />
      <div className="project-header__props">
        <${PrioritySelect} value=${project.priority} onChange=${(priority) => updateProject(project.id, { priority })} />
        <${Popover}
          title=${t('projects.status')}
          trigger=${(p, open) => html`
            <button ...${p} type="button" className=${cx('chip-btn', open && 'is-active')}>
              <span className=${`status-dot status-dot--${project.status}`} />
              ${t(`projectStatus.${project.status}`)}
              <${ChevronDown} size=${13} className="muted" />
            </button>
          `}
        >
          ${(close) => html`
            <div className="menu">
              ${PROJECT_STATUSES.map(
                (s) => html`
                  <${MenuItem}
                    key=${s}
                    selected=${project.status === s}
                    onSelect=${() => {
                      updateProject(project.id, { status: s });
                      close();
                    }}
                  >
                    ${t(`projectStatus.${s}`)}
                  </${MenuItem}>
                `,
              )}
            </div>
          `}
        </${Popover}>
        <${TagPicker} value=${project.tagIds} onChange=${(tagIds) => updateProject(project.id, { tagIds })} />
        <span className="project-header__edited">${t('projects.editedAgo', { time: timeAgo(project.updatedAt) })}</span>
      </div>
    </header>
  `;
}

/**
 * The project page: loads the content once, autosaves after a pause and when leaving.
 * When the page can't be loaded (e.g. offline and not on this device) no editor is shown:
 * an empty one would replace the real page when saved.
 */
function ProjectContent({ projectId }) {
  const [initial, setInitial] = useState(null); // null (loading) | { doc } | { failed: 'offline' | 'error' }
  const [attempt, setAttempt] = useState(0);
  const [saveState, setSaveState] = useState('idle'); // idle | pending | saved
  const pending = useRef(null);
  const timer = useRef(0);
  const flushRef = useRef(() => {});
  const online = useSync((s) => s.online);

  useEffect(() => {
    let alive = true;
    setInitial(null);
    loadContent('project', projectId)
      .then((c) => alive && setInitial({ doc: c ? parseDocJson(c.json) : null }))
      .catch((e) => {
        if (!isOfflineUnavailable(e)) reportError(e, t('errors.loadPage'));
        if (alive) setInitial({ failed: isOfflineUnavailable(e) ? 'offline' : 'error' });
      });
    return () => {
      alive = false;
    };
  }, [projectId, attempt]);

  // the connection came back: try again
  const failed = initial?.failed;
  useEffect(() => {
    if (online && failed) setAttempt((a) => a + 1);
  }, [online, failed]);

  useEffect(() => {
    const flush = () => {
      clearTimeout(timer.current);
      const d = pending.current;
      if (!d) return;
      pending.current = null;
      saveContent('project', projectId, d).catch((e) => reportError(e, t('errors.savePage')));
      setSaveState('saved');
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onHide);
    flushRef.current = flush;
    return () => {
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [projectId]);

  if (!initial) {
    return html`
      <div className="stack gap-3">
        <div className="skeleton skeleton--line" style=${{ width: '92%' }} />
        <div className="skeleton skeleton--line" style=${{ width: '75%' }} />
        <div className="skeleton skeleton--line" style=${{ width: '83%' }} />
      </div>
    `;
  }

  if (initial.failed) {
    const offline = initial.failed === 'offline';
    return html`
      <${EmptyState}
        icon=${html`<${CloudOff} size=${26} />`}
        title=${offline ? t('offline.pageUnavailable.title') : t('errors.loadPage')}
        description=${offline ? t('offline.pageUnavailable.body') : t('offline.retryHint')}
        action=${html`<${Button} variant="secondary" onClick=${() => setAttempt((a) => a + 1)}>${t('offline.retry')}</${Button}>`}
      />
    `;
  }

  return html`
    <div className="project-content">
      <${AnimatePresence}>
        ${saveState !== 'idle' &&
        html`
          <${motion.div}
            key=${saveState}
            initial=${{ opacity: 0, y: -4 }}
            animate=${{ opacity: 1, y: 0 }}
            exit=${{ opacity: 0 }}
            className="save-indicator"
          >
            ${saveState === 'pending'
              ? html`<span className="save-indicator__dot" /> ${t('projects.saving')}`
              : html`<${Check} size=${12} /> ${t('projects.saved')}`}
          </${motion.div}>
        `}
      </${AnimatePresence}>
      <${RichEditor}
        key=${projectId}
        initialContent=${initial.doc}
        toolbarClassName="editor__toolbar--below-tabs"
        selectZone=".shell__main"
        onChange=${(d) => {
          pending.current = d;
          setSaveState('pending');
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            flushRef.current();
            window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 1600);
          }, 700);
        }}
      />
    </div>
  `;
}
