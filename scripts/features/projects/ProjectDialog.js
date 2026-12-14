import { html, useEffect, useState } from '../../../libs/react.js';
import { useNavigate } from '../../../libs/react-router.js';
import { motion } from '../../../libs/motion.js';
import { DEFAULT_PRIORITY, DEFAULT_PROJECT_ICON, PROJECT_STATUSES } from '../../core/index.js';
import { useProject } from '../../data/hooks.js';
import { createProject, updateProject } from '../../data/repo.js';
import { cx, haptic, modKey } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Modal } from '../../ui/Modal.js';
import { Button } from '../../ui/Button.js';
import { Popover } from '../../ui/Popover.js';
import { EmojiPicker } from '../../ui/EmojiPicker.js';
import { PrioritySelect } from '../../ui/Priority.js';
import { TagPicker } from '../../ui/Tags.js';
import { AutoTextarea, Kbd, Segmented } from '../../ui/misc.js';
import { useUI } from '../../ui/uiStore.js';

/** Icons suggested for a new project (one is picked at random). */
const SUGGESTED = ['🚀', '💡', '🎯', '📚', '🧠', '💼', '🎨', '🌱', '💻', '🏠'];

/** Create / edit project dialog, opened through `openCreateProject()` / `openEditProject(id)`. */
export function ProjectDialog() {
  const req = useUI((s) => s.projectDialog);
  const editing = useProject(req?.mode === 'edit' ? req.projectId : undefined);
  const navigate = useNavigate();
  const [icon, setIcon] = useState(DEFAULT_PROJECT_ICON);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState(DEFAULT_PRIORITY);
  const [status, setStatus] = useState('active');
  const [tagIds, setTagIds] = useState([]);
  const isEdit = req?.mode === 'edit';

  useEffect(() => {
    if (!req) return;
    if (req.mode === 'edit' && editing) {
      setIcon(editing.icon);
      setName(editing.name);
      setDescription(editing.description);
      setPriority(editing.priority);
      setStatus(editing.status);
      setTagIds(editing.tagIds);
    } else if (req.mode === 'create') {
      setIcon(SUGGESTED[Math.floor(Math.random() * SUGGESTED.length)]);
      setName('');
      setDescription('');
      setPriority(DEFAULT_PRIORITY);
      setStatus('active');
      setTagIds([]);
    }
    // only when the request changes, not on every remote update of the project
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  const close = () => useUI.setState({ projectDialog: null });
  const submit = () => {
    if (!name.trim()) return;
    haptic(10);
    const data = { icon, name: name.trim(), description: description.trim(), priority, tagIds };
    if (isEdit && editing) {
      updateProject(editing.id, { ...data, status });
      close();
    } else {
      const id = createProject(data);
      close();
      navigate(`/projects/${id}`);
    }
  };

  const footer = html`
    <div className="row row--between">
      <span className="row gap-1 hide-phone">
        <${Kbd}>${modKey}</${Kbd}>
        <${Kbd}>Enter</${Kbd}>
      </span>
      <div className="row grow row--end">
        <${Button} variant="ghost" onClick=${close}>${t('common.cancel')}</${Button}>
        <${Button} variant="primary" onClick=${submit} disabled=${!name.trim()}>
          ${isEdit ? t('common.save') : t('projects.create')}
        </${Button}>
      </div>
    </div>
  `;

  return html`
    <${Modal}
      open=${!!req}
      onClose=${close}
      size="md"
      title=${isEdit ? t('projects.editTitle') : t('projects.newTitle')}
      footer=${footer}
    >
      <form
        onSubmit=${(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown=${(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        className="stack gap-4"
      >
        <div className="project-form__head">
          <${Popover}
            title=${t('projects.icon')}
            trigger=${(p, open) => html`
              <${motion.button}
                ...${p}
                type="button"
                whileTap=${{ scale: 0.88, rotate: -6 }}
                whileHover=${{ scale: 1.05 }}
                className=${cx('icon-well', open && 'is-open')}
                aria-label=${t('projects.changeIcon')}
              >
                <${motion.span}
                  key=${icon}
                  initial=${{ scale: 0.4, rotate: -30 }}
                  animate=${{ scale: 1, rotate: 0 }}
                  transition=${{ type: 'spring', stiffness: 500, damping: 15 }}
                >
                  ${icon}
                </${motion.span}>
              </${motion.button}>
            `}
          >
            ${(closePop) => html`
              <${EmojiPicker}
                value=${icon}
                onSelect=${(e) => {
                  setIcon(e);
                  closePop();
                }}
              />
            `}
          </${Popover}>
          <div className="grow">
            <input
              data-autofocus
              value=${name}
              onChange=${(e) => setName(e.target.value)}
              placeholder=${t('projects.namePlaceholder')}
              maxLength=${200}
              className="project-form__name"
            />
            <${AutoTextarea}
              value=${description}
              onChange=${(e) => setDescription(e.target.value)}
              placeholder=${t('projects.descriptionPlaceholder')}
              maxLength=${5000}
              className="project-form__description"
            />
          </div>
        </div>
        <div className="props props--inline">
          <${PrioritySelect} value=${priority} onChange=${setPriority} />
          <div className="divider-v" />
          <${TagPicker} value=${tagIds} onChange=${setTagIds} />
        </div>
        ${isEdit &&
        html`
          <div className="scroll-x no-scrollbar">
            <${Segmented}
              layoutId="project-status"
              value=${status}
              onChange=${setStatus}
              options=${PROJECT_STATUSES.map((s) => ({ value: s, label: t(`projectStatus.${s}`) }))}
            />
          </div>
        `}
        <button type="submit" hidden />
      </form>
    </${Modal}>
  `;
}
