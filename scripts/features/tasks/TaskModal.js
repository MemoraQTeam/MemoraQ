import { html, useEffect, useMemo, useRef, useState } from '../../../libs/react.js';
import { useNavigate } from '../../../libs/react-router.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { ArrowUpRight, CalendarPlus, ChevronDown, Inbox, Trash2, X } from '../../../libs/icons.js';
import { TASK_STATUSES, isDocEmpty, parseDocJson } from '../../core/index.js';
import { useProjects, useProjectsMap, useScheduleByTask, useTask } from '../../data/hooks.js';
import { createTask, deleteTask, loadContent, saveTaskFull } from '../../data/repo.js';
import { isOfflineUnavailable, useSync } from '../../data/sync.js';
import { CloudOff } from '../../ui/extraIcons.js';
import { reportError } from '../../utils/errors.js';
import { relativeDayLabel, timeAgo } from '../../utils/dates.js';
import { cx, haptic, modKey } from '../../utils/utils.js';
import { getLanguage, t } from '../../i18n/index.js';
import { RichEditor } from '../../editor/RichEditor.js';
import { Modal } from '../../ui/Modal.js';
import { Button } from '../../ui/Button.js';
import { Popover } from '../../ui/Popover.js';
import { MenuItem, MenuLabel, MenuSeparator } from '../../ui/Menu.js';
import { MiniCalendar } from '../../ui/MiniCalendar.js';
import { TagPicker } from '../../ui/Tags.js';
import { AutoTextarea, Kbd, Segmented } from '../../ui/misc.js';
import { closeTask, confirm, toast, useUI } from '../../ui/uiStore.js';

/**
 * Task editor, opened from anywhere through `openTask(id)` / `openNewTask(draft)`.
 * Keeps the last request mounted while the closing animation plays.
 */
export function TaskModal() {
  const req = useUI((s) => s.taskModal);
  const [last, setLast] = useState(req);
  const [seq, setSeq] = useState(0);
  useEffect(() => {
    if (req) {
      setLast(req);
      setSeq((s) => s + 1);
    }
  }, [req]);
  if (!last) return null;
  return html`<${TaskEditorModal} key=${seq} req=${last} open=${!!req} />`;
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

function TaskEditorModal({ req, open }) {
  const isNew = !req.taskId;
  const task = useTask(req.taskId);
  const schedule = useScheduleByTask();
  const projects = useProjects();
  const projectsMap = useProjectsMap();
  const navigate = useNavigate();

  // dates when the modal opened, to know what to add/remove on save
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const origDates = useMemo(() => (req.taskId ? [...(schedule.get(req.taskId) ?? [])] : []), [req.taskId]);

  const [title, setTitle] = useState(task?.title ?? req.draft?.title ?? '');
  const [status, setStatus] = useState(task?.status ?? 'todo');
  const [projectId, setProjectId] = useState(task ? task.projectId : (req.draft?.projectId ?? null));
  const [tagIds, setTagIds] = useState(task?.tagIds ?? []);
  const [dates, setDates] = useState(task ? origDates : (req.draft?.dates ?? []));
  const [desc, setDesc] = useState({ loaded: isNew || !task?.hasContent, doc: null });
  const docRef = useRef(null);
  const [descDirty, setDescDirty] = useState(false);
  const [shake, setShake] = useState(0);
  const titleRef = useRef(null);

  // load the existing description
  useEffect(() => {
    if (desc.loaded || !req.taskId) return;
    let alive = true;
    loadContent('task', req.taskId)
      .then((c) => alive && setDesc({ loaded: true, doc: c ? parseDocJson(c.json) : null }))
      .catch((e) => {
        if (!isOfflineUnavailable(e)) reportError(e, t('errors.loadDescription'));
        // no editor then: an empty one would replace the real description when saved
        if (alive) setDesc({ loaded: true, doc: null, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [req.taskId, desc.loaded]);

  // the connection came back: load it again
  const online = useSync((s) => s.online);
  useEffect(() => {
    if (online && desc.failed) setDesc({ loaded: false, doc: null });
  }, [online, desc.failed]);

  // the task was deleted somewhere else
  useEffect(() => {
    if (open && !isNew && !task) closeTask();
  }, [open, isNew, task]);

  const dirty = isNew
    ? !!title.trim() || descDirty
    : !!task &&
      (title.trim() !== task.title ||
        status !== task.status ||
        projectId !== task.projectId ||
        !sameSet(tagIds, task.tagIds) ||
        !sameSet(dates, origDates) ||
        descDirty);

  const save = () => {
    const clean = title.trim();
    if (!clean) {
      setShake((s) => s + 1);
      titleRef.current?.focus();
      haptic([10, 40, 10]);
      return;
    }
    const doc = descDirty ? docRef.current : null;
    if (isNew) {
      createTask({ title: clean, projectId, status, tagIds, dates, description: doc && !isDocEmpty(doc) ? doc : null });
      toast(t('tasks.created'), { tone: 'success' });
    } else if (task) {
      if (!dirty) return closeTask();
      const patch = {};
      if (clean !== task.title) patch.title = clean;
      if (status !== task.status) patch.status = status;
      if (projectId !== task.projectId) patch.projectId = projectId;
      if (!sameSet(tagIds, task.tagIds)) patch.tagIds = tagIds;
      saveTaskFull(task, patch, doc, {
        add: dates.filter((d) => !origDates.includes(d)),
        remove: origDates.filter((d) => !dates.includes(d)),
      }).catch((e) => reportError(e, t('errors.saveTask')));
      toast(t('common.changesSaved'), { tone: 'success' });
    }
    haptic(10);
    closeTask();
  };

  const discard = async () => {
    if (dirty) {
      const ok = await confirm({
        title: t('tasks.discardTitle'),
        message: t('tasks.discardMessage'),
        confirmLabel: t('common.discard'),
        cancelLabel: t('common.keepEditing'),
        danger: true,
      });
      if (!ok) return;
    }
    closeTask();
  };

  const remove = async () => {
    if (!task) return;
    const ok = await confirm({
      title: t('tasks.deleteTitle'),
      message: t('tasks.deleteMessage'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    closeTask();
    try {
      const undo = await deleteTask(task.id);
      toast(t('tasks.deleted'), { action: { label: t('common.undo'), onClick: () => undo().catch((e) => reportError(e)) } });
    } catch (e) {
      reportError(e, t('errors.deleteTask'));
    }
  };

  // Save with Ctrl/⌘+S or Ctrl/⌘+Enter (capture phase: before the editor sees it)
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const project = projectId ? projectsMap.get(projectId) : undefined;
  const sortedDates = [...dates].sort();
  const lang = getLanguage();
  const movable = projects
    .filter((p) => p.status !== 'archived' || p.id === projectId)
    .sort((a, b) => a.name.localeCompare(b.name, lang));

  const projectPicker = html`
    <${Popover}
      title=${t('tasks.project')}
      trigger=${(p, o) => html`
        <button ...${p} type="button" className=${cx('project-switch', o && 'is-open')}>
          ${project ? html`<span className="emoji">${project.icon}</span>` : html`<${Inbox} size=${16} />`}
          <span className="truncate">${project ? project.name : t('tasks.noProject')}</span>
          <${ChevronDown} size=${14} />
        </button>
      `}
    >
      ${(close) => html`
        <div className="menu menu--wide menu--scroll">
          ${project &&
          html`
            <${MenuItem}
              icon=${html`<${ArrowUpRight} size=${16} />`}
              onSelect=${() => {
                close();
                closeTask();
                navigate(`/projects/${project.id}?tab=tasks`);
              }}
            >
              ${t('tasks.goToProject')}
            </${MenuItem}>
            <${MenuSeparator} />
          `}
          <${MenuLabel}>${t('tasks.moveTo')}</${MenuLabel}>
          <${MenuItem}
            icon=${html`<${Inbox} size=${16} />`}
            selected=${!projectId}
            onSelect=${() => {
              setProjectId(null);
              close();
            }}
          >
            ${t('tasks.noProjectGeneric')}
          </${MenuItem}>
          ${movable.map(
            (p) => html`
              <${MenuItem}
                key=${p.id}
                icon=${html`<span className="emoji">${p.icon}</span>`}
                selected=${p.id === projectId}
                hint=${p.status !== 'active' ? t(`projectStatus.${p.status}`) : undefined}
                onSelect=${() => {
                  setProjectId(p.id);
                  close();
                }}
              >
                ${p.name}
              </${MenuItem}>
            `,
          )}
        </div>
      `}
    </${Popover}>
  `;

  const footer = html`
    <div className="row">
      ${!isNew &&
      html`
        <${Button} variant="ghost" size="icon" onClick=${() => void remove()} aria-label=${t('tasks.delete')} className="text-danger">
          <${Trash2} size=${18} />
        </${Button}>
      `}
      ${task && html`<span className="text-xs subtle hide-phone">${t('tasks.createdAgo', { time: timeAgo(task.createdAt) })}</span>`}
      <div className="row grow row--end">
        <${Button} variant="ghost" onClick=${() => void discard()}>${t('common.discard')}</${Button}>
        <${Button} variant="primary" onClick=${save} disabled=${!isNew && !dirty}>
          ${isNew ? t('tasks.create') : t('common.save')}
          <${Kbd} className="kbd--on-inverse hide-phone">${modKey}S</${Kbd}>
        </${Button}>
      </div>
    </div>
  `;

  return html`
    <${Modal} open=${open} onClose=${closeTask} onRequestClose=${() => void discard()} size="lg" title=${projectPicker} footer=${footer}>
      <${motion.div} key=${shake} animate=${shake ? { x: [0, -8, 8, -5, 5, 0] } : {}} transition=${{ duration: 0.35 }}>
        <${AutoTextarea}
          ref=${titleRef}
          data-autofocus=${isNew ? true : undefined}
          value=${title}
          onChange=${(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
          onKeyDown=${(e) => {
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              document.querySelector('.task-modal__desc .ProseMirror')?.focus();
            }
          }}
          placeholder=${t('tasks.titlePlaceholder')}
          maxLength=${500}
          className="title-input"
        />
      </${motion.div}>

      <div className="props task-modal__props">
        <${PropRow} label=${t('tasks.status')}>
          <${Segmented}
            layoutId="task-status"
            size="sm"
            value=${status}
            onChange=${(s) => {
              setStatus(s);
              if (s === 'done') haptic([6, 30, 10]);
            }}
            options=${TASK_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
          />
        </${PropRow}>
        <${PropRow} label=${t('nav.agenda')}>
          <div className="row row--wrap gap-1">
            <${Popover}
              title=${t('tasks.scheduleOn')}
              trigger=${(p, o) => html`
                <button ...${p} type="button" className=${cx('chip-btn chip-btn--sm', o && 'is-active')}>
                  <${CalendarPlus} size=${14} /> ${dates.length ? t('tasks.addDay') : t('tasks.schedule')}
                </button>
              `}
            >
              <${MiniCalendar}
                selected=${dates}
                onSelect=${(d) => setDates((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))}
              />
              <p className="popover__hint">${t('tasks.scheduleHint')}</p>
            </${Popover}>
            <${AnimatePresence} initial=${false}>
              ${sortedDates.map(
                (d) => html`
                  <${motion.span}
                    key=${d}
                    layout
                    initial=${{ opacity: 0, scale: 0.7 }}
                    animate=${{ opacity: 1, scale: 1 }}
                    exit=${{ opacity: 0, scale: 0.7 }}
                    className="date-pill"
                  >
                    ${relativeDayLabel(d)}
                    <button
                      type="button"
                      onClick=${() => setDates((ds) => ds.filter((x) => x !== d))}
                      className="date-pill__remove"
                      aria-label=${t('tasks.removeDate')}
                    >
                      <${X} size=${12} />
                    </button>
                  </${motion.span}>
                `,
              )}
            </${AnimatePresence}>
          </div>
        </${PropRow}>
        <${PropRow} label=${t('tags.title')}>
          <${TagPicker} value=${tagIds} onChange=${setTagIds} />
        </${PropRow}>
      </div>

      <div className="task-modal__desc">
        ${desc.failed
          ? html`
              <div className="content-unavailable">
                <${CloudOff} size=${16} />
                <span className="grow">${t('offline.descriptionUnavailable')}</span>
                <${Button} size="sm" variant="ghost" onClick=${() => setDesc({ loaded: false, doc: null })}>${t('offline.retry')}</${Button}>
              </div>
            `
          : desc.loaded
          ? html`
              <${RichEditor}
                compact
                initialContent=${desc.doc}
                placeholder=${t('tasks.descriptionPlaceholder')}
                onChange=${(d) => {
                  docRef.current = d;
                  setDescDirty(true);
                }}
              />
            `
          : html`
              <div className="stack gap-3">
                <div className="skeleton skeleton--line" style=${{ width: '83%' }} />
                <div className="skeleton skeleton--line" style=${{ width: '66%' }} />
              </div>
            `}
      </div>
    </${Modal}>
  `;
}

function PropRow({ label, children }) {
  return html`
    <div className="props__row">
      <span className="props__label">${label}</span>
      <div className="props__value">${children}</div>
    </div>
  `;
}
