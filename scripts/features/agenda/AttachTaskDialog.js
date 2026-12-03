import { html, useEffect, useMemo, useState } from '../../../libs/react.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { Check, Inbox, Search } from '../../../libs/icons.js';
import { PRIORITY_META, scoreMatch, sortByOrder } from '../../core/index.js';
import { useAgendaByDate, useProjects, useTasks } from '../../data/hooks.js';
import { scheduleTasks } from '../../data/repo.js';
import { relativeDayLabel } from '../../utils/dates.js';
import { cx, haptic } from '../../utils/utils.js';
import { getLanguage, t } from '../../i18n/index.js';
import { Modal } from '../../ui/Modal.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/misc.js';
import { toast } from '../../ui/uiStore.js';

/** Picks existing pending tasks (from projects or without project) to schedule on a day. */
export function AttachTaskDialog({ date, open, onClose }) {
  const tasks = useTasks();
  const projects = useProjects();
  const byDate = useAgendaByDate();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState([]);

  useEffect(() => {
    if (open) {
      setQ('');
      setPicked([]);
    }
  }, [open]);

  const groups = useMemo(() => {
    const onDay = new Set((byDate.get(date) ?? []).map((i) => i.taskId));
    const candidates = tasks.filter((task) => task.status !== 'done' && !onDay.has(task.id));
    const matches = (task) => !q.trim() || scoreMatch(q, [{ text: task.title, weight: 2 }, { text: task.excerpt }]) > 0;
    const lang = getLanguage();
    const out = [];
    const visibleProjects = projects
      .filter((p) => p.status === 'active' || p.status === 'paused')
      .sort((a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight || a.name.localeCompare(b.name, lang));
    for (const p of visibleProjects) {
      // a project whose name matches shows all of its tasks
      const projectMatch = q.trim() && scoreMatch(q, [{ text: p.name }]) > 0;
      const list = sortByOrder(candidates.filter((task) => task.projectId === p.id && (projectMatch || matches(task))));
      if (list.length) out.push({ key: p.id, icon: p.icon, name: p.name, tasks: list });
    }
    const generic = sortByOrder(candidates.filter((task) => !task.projectId && matches(task)));
    if (generic.length) out.push({ key: 'none', icon: html`<${Inbox} size=${16} />`, name: t('tasks.noProject'), tasks: generic });
    return out;
  }, [tasks, projects, byDate, date, q]);

  const toggle = (id) => {
    haptic(5);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const attach = () => {
    scheduleTasks(picked, date);
    toast(t('agenda.attached', { count: picked.length }), { tone: 'success' });
    onClose();
  };

  const footer = html`
    <div className="row row--end">
      <${Button} variant="ghost" onClick=${onClose}>${t('common.cancel')}</${Button}>
      <${Button} variant="primary" disabled=${!picked.length} onClick=${attach}>
        ${picked.length ? t('agenda.attachCount', { count: picked.length }) : t('agenda.attach')}
      </${Button}>
    </div>
  `;

  return html`
    <${Modal}
      open=${open}
      onClose=${onClose}
      size="md"
      title=${t('agenda.attachTo', { day: relativeDayLabel(date).toLowerCase() })}
      footer=${footer}
    >
      <div className="sticky-search">
        <div className="search-field">
          <${Search} size=${16} className="search-field__icon" />
          <input
            data-autofocus
            value=${q}
            onChange=${(e) => setQ(e.target.value)}
            placeholder=${t('agenda.searchTasks')}
            className="search-field__input"
          />
        </div>
      </div>
      ${groups.length
        ? html`
            <div className="stack gap-4">
              ${groups.map(
                (g) => html`
                  <div key=${g.key}>
                    <div className="group-label">
                      <span className="emoji">${g.icon}</span>
                      <span className="truncate">${g.name}</span>
                      <span className="subtle">${g.tasks.length}</span>
                    </div>
                    ${g.tasks.map((task) => {
                      const on = picked.includes(task.id);
                      return html`
                        <${motion.button}
                          key=${task.id}
                          type="button"
                          whileTap=${{ scale: 0.98 }}
                          onClick=${() => toggle(task.id)}
                          className=${cx('pick-row', on && 'is-picked')}
                        >
                          <span className=${cx('checkbox', on && 'is-checked')}>
                            <${AnimatePresence}>
                              ${on &&
                              html`
                                <${motion.span} initial=${{ scale: 0 }} animate=${{ scale: 1 }} exit=${{ scale: 0 }} className="center">
                                  <${Check} size=${13} strokeWidth=${3} />
                                </${motion.span}>
                              `}
                            </${AnimatePresence}>
                          </span>
                          <span className="grow">
                            <span className="pick-row__title truncate">${task.title}</span>
                            ${task.excerpt && html`<span className="pick-row__excerpt truncate">${task.excerpt}</span>`}
                          </span>
                        </${motion.button}>
                      `;
                    })}
                  </div>
                `,
              )}
            </div>
          `
        : html`<${EmptyState} icon="🗂️" title=${t('agenda.noTasksTitle')} description=${t('agenda.noTasksText')} />`}
    </${Modal}>
  `;
}
