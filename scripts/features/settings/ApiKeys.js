import { html, useEffect, useMemo, useState } from '../../../libs/react.js';
import { collection, onSnapshot, query, where } from '../../../libs/firebase.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import { Check, Copy, Eye, EyeOff, KeyRound, Pencil, Plus, Trash2 } from '../../../libs/icons.js';
import {
  API_ACTIONS,
  API_RESOURCE_ACTIONS,
  API_RESOURCES,
  ROOT_COLLECTIONS,
  fullApiPermissions,
  readOnlyApiPermissions,
} from '../../core/index.js';
import { API_URL } from '../../config.js';
import { auth, db } from '../../data/firebase.js';
import { toApiKey } from '../../data/converters.js';
import { createApiKey, deleteApiKey, updateApiKey } from '../../data/repo.js';
import { shortDate, timeAgo } from '../../utils/dates.js';
import { reportError } from '../../utils/errors.js';
import { copyToClipboard, cx, haptic } from '../../utils/utils.js';
import { t } from '../../i18n/index.js';
import { Button } from '../../ui/Button.js';
import { Modal } from '../../ui/Modal.js';
import { Field, Segmented } from '../../ui/misc.js';
import { confirm, toast } from '../../ui/uiStore.js';

/** API keys of the signed-in user, newest first. */
function useApiKeys() {
  const [keys, setKeys] = useState([]);
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    return onSnapshot(
      query(collection(db, ROOT_COLLECTIONS.apiKeys), where('uid', '==', uid)),
      (s) => setKeys(s.docs.map(toApiKey).sort((a, b) => b.createdAt - a.createdAt)),
      (e) => reportError(e, t('errors.loadKeys')),
    );
  }, []);
  return keys;
}

/* ───────────── Small pieces ───────────── */

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  const text = label ?? t('common.copy');
  return html`
    <${motion.button}
      type="button"
      whileTap=${{ scale: 0.85 }}
      onClick=${async () => {
        if (await copyToClipboard(value)) {
          haptic();
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }
      }}
      className="icon-btn icon-btn--sm"
      aria-label=${text}
      title=${text}
    >
      <${AnimatePresence} mode="wait" initial=${false}>
        <${motion.span}
          key=${copied ? 'copied' : 'copy'}
          className="center"
          initial=${{ scale: 0.5, opacity: 0 }}
          animate=${{ scale: 1, opacity: 1 }}
          exit=${{ scale: 0.5, opacity: 0 }}
        >
          ${copied ? html`<${Check} size=${15} />` : html`<${Copy} size=${15} />`}
        </${motion.span}>
      </${AnimatePresence}>
    </${motion.button}>
  `;
}

/** Read-only value with copy (and optional show/hide) buttons. */
export function CopyField({ label, value, secret = false }) {
  const [shown, setShown] = useState(!secret);
  const visible = shown ? value : `${value.slice(0, 7)}${'•'.repeat(18)}${value.slice(-4)}`;
  return html`
    <div>
      <div className="field__label">${label}</div>
      <div className="copy-field">
        <code className="copy-field__value truncate">${visible}</code>
        ${secret &&
        html`
          <button
            type="button"
            onClick=${() => setShown((s) => !s)}
            className="icon-btn icon-btn--sm"
            aria-label=${shown ? t('common.hide') : t('common.show')}
          >
            ${shown ? html`<${EyeOff} size=${15} />` : html`<${Eye} size=${15} />`}
          </button>
        `}
        <${CopyButton} value=${value} />
      </div>
    </div>
  `;
}

function CodeBlock({ code }) {
  return html`
    <div className="code-block">
      <pre><code>${code}</code></pre>
      <div className="code-block__copy"><${CopyButton} value=${code} label=${t('settings.api.copyCode')} /></div>
    </div>
  `;
}

function Switch({ on, onChange, label }) {
  return html`
    <button
      type="button"
      role="switch"
      aria-checked=${on}
      aria-label=${label}
      title=${label}
      onClick=${() => {
        haptic();
        onChange(!on);
      }}
      className=${cx('switch tap', on && 'is-on')}
    >
      <${motion.span} className="switch__thumb" animate=${{ x: on ? 16 : 0 }} transition=${{ type: 'spring', stiffness: 700, damping: 32 }} />
    </button>
  `;
}

/** Example code. Comments stay in English: it is code the user copies. */
const usageSnippet = (key) => `import MemoraQ from '${API_URL}';

const mq = await MemoraQ.connect('${key}');

await mq.summary();                       // today's overview
await mq.projects.list({ status: 'active' });
await mq.tasks.create({ title: 'Call Ana', schedule: '2026-12-24' });
await mq.call('agenda.today');            // call an action by name
mq.tools();                               // tool definitions for your AI assistant`;

/** One-line description of a key's permissions. */
function permSummary(perms) {
  const full = API_RESOURCES.every((r) => API_RESOURCE_ACTIONS[r].every((a) => perms[r]?.includes(a)));
  if (full) return t('settings.api.fullAccess');
  const readOnly = API_RESOURCES.every((r) => perms[r]?.length === 1 && perms[r][0] === 'read');
  if (readOnly) return t('settings.api.readOnly');
  const parts = API_RESOURCES.filter((r) => perms[r]?.length).map(
    (r) => `${t(`settings.api.resources.${r}.label`)} (${perms[r].map((a) => t(`settings.api.actions.${a}`).toLowerCase()).join(', ')})`,
  );
  return parts.length ? parts.join(' · ') : t('settings.api.noPermissions');
}

/** active | inactive | expired */
const stateOf = (k) => (!k.active ? 'inactive' : k.expiresAt && k.expiresAt <= Date.now() ? 'expired' : 'active');

/* ───────────── Permission editor ───────────── */

function PermissionMatrix({ value, onChange }) {
  const toggle = (r, a) => {
    const cur = new Set(value[r]);
    if (cur.has(a)) {
      cur.delete(a);
      // without "read" nothing else works: removing it removes everything
      if (a === 'read') cur.clear();
    } else {
      cur.add(a);
      if (a !== 'read') cur.add('read');
    }
    haptic(6);
    onChange({ ...value, [r]: API_ACTIONS.filter((x) => cur.has(x)) });
  };
  return html`
    <div className="perm-matrix">
      ${API_RESOURCES.map(
        (r) => html`
          <div key=${r} className="perm-matrix__row">
            <div className="perm-matrix__resource">
              <div className="text-sm medium">${t(`settings.api.resources.${r}.label`)}</div>
              <div className="text-xs subtle truncate">${t(`settings.api.resources.${r}.description`)}</div>
            </div>
            <div className="row gap-1">
              ${API_ACTIONS.map((a) => {
                if (!API_RESOURCE_ACTIONS[r].includes(a)) return html`<span key=${a} className="perm-matrix__gap" />`;
                const on = value[r].includes(a);
                return html`
                  <${motion.button}
                    key=${a}
                    type="button"
                    whileTap=${{ scale: 0.9 }}
                    onClick=${() => toggle(r, a)}
                    aria-pressed=${on}
                    className=${cx('toggle-chip', on && 'is-on')}
                  >
                    ${t(`settings.api.actions.${a}`)}
                  </${motion.button}>
                `;
              })}
            </div>
          </div>
        `,
      )}
    </div>
  `;
}

const EXPIRY_OPTIONS = [
  { value: 'never', days: 0 },
  { value: '7', days: 7 },
  { value: '30', days: 30 },
  { value: '90', days: 90 },
  { value: '365', days: 365 },
];

function expiresAtFor(expiry) {
  const opt = EXPIRY_OPTIONS.find((o) => o.value === expiry);
  return opt && opt.days ? Date.now() + opt.days * 86_400_000 : null;
}

/** Create or edit a key: name, permissions (presets or per resource) and expiry. */
function KeyDialog({ open, editing, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [perms, setPerms] = useState(readOnlyApiPermissions);
  const [preset, setPreset] = useState('read'); // read | full | custom
  const [expiry, setExpiry] = useState('never'); // an EXPIRY_OPTIONS value, or 'keep' when editing
  const [busy, setBusy] = useState(false);

  // reset the form when it opens (during render, not in an effect)
  const [openedFor, setOpenedFor] = useState(null);
  const token = open ? (editing?.id ?? 'new') : null;
  if (token !== openedFor) {
    setOpenedFor(token);
    if (token) {
      setName(editing?.name ?? '');
      setPerms(editing?.perms ?? readOnlyApiPermissions());
      setPreset(editing ? 'custom' : 'read');
      setExpiry(editing ? 'keep' : 'never');
    }
  }

  const choosePreset = (p) => {
    setPreset(p);
    if (p === 'read') setPerms(readOnlyApiPermissions());
    if (p === 'full') setPerms(fullApiPermissions());
  };

  const hasAny = API_RESOURCES.some((r) => perms[r].length);
  const expiryOptions = [
    ...(editing
      ? [
          {
            value: 'keep',
            label: editing.expiresAt ? t('settings.api.expiry.keepUntil', { date: shortDate(editing.expiresAt) }) : t('settings.api.expiry.keepNever'),
          },
        ]
      : []),
    ...EXPIRY_OPTIONS.map((o) => ({ value: o.value, label: t(`settings.api.expiry.${o.value}`) })),
  ];

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !hasAny) return;
    setBusy(true);
    try {
      if (editing) {
        await updateApiKey(editing.id, { name, perms, ...(expiry !== 'keep' ? { expiresAt: expiresAtFor(expiry) } : {}) });
        toast(t('settings.api.updated'), { tone: 'success' });
        onClose();
      } else {
        onCreated(await createApiKey({ name, perms, expiresAt: expiresAtFor(expiry) }));
      }
    } catch (err) {
      reportError(err, err?.code === 'offline-required' ? err.message : editing ? t('errors.saveKey') : t('errors.createKey'));
    } finally {
      setBusy(false);
    }
  };

  return html`
    <${Modal} open=${open} onClose=${onClose} size="lg" title=${editing ? t('settings.api.editTitle', { name: editing.name }) : t('settings.api.new')}>
      <form className="stack gap-5" onSubmit=${submit}>
        <${Field} label=${t('settings.api.name')}>
          <input
            data-autofocus
            value=${name}
            onChange=${(e) => setName(e.target.value)}
            placeholder=${t('settings.api.namePlaceholder')}
            maxLength=${80}
            className="input"
          />
        </${Field}>

        <${Field} label=${t('settings.api.permissions')} hint=${t('settings.api.permissionsHint')}>
          <div className="stack gap-3">
            <${Segmented}
              value=${preset}
              onChange=${choosePreset}
              layoutId="api-key-preset"
              options=${[
                { value: 'read', label: t('settings.api.readOnly') },
                { value: 'full', label: t('settings.api.full') },
                { value: 'custom', label: t('settings.api.custom') },
              ]}
            />
            <${AnimatePresence} initial=${false}>
              ${preset === 'custom' &&
              html`
                <${motion.div} initial=${{ opacity: 0, height: 0 }} animate=${{ opacity: 1, height: 'auto' }} exit=${{ opacity: 0, height: 0 }} className="clip">
                  <${PermissionMatrix} value=${perms} onChange=${setPerms} />
                </${motion.div}>
              `}
            </${AnimatePresence}>
            ${preset !== 'custom' && html`<p className="text-xs muted">${t('settings.api.presetScope', { summary: permSummary(perms) })}</p>`}
          </div>
        </${Field}>

        <${Field} label=${t('settings.api.expiry.title')}>
          <div className="row row--wrap gap-1">
            ${expiryOptions.map(
              (o) => html`
                <button key=${o.value} type="button" onClick=${() => setExpiry(o.value)} className=${cx('toggle-chip toggle-chip--auto', expiry === o.value && 'is-on')}>
                  ${o.label}
                </button>
              `,
            )}
          </div>
        </${Field}>

        <${Button} variant="primary" type="submit" className="btn--block" disabled=${busy || !name.trim() || !hasAny}>
          ${busy ? t('common.saving') : editing ? t('common.saveChanges') : t('settings.api.create')}
        </${Button}>
      </form>
    </${Modal}>
  `;
}

/* ───────────── Panel ───────────── */

function KeyRow({ apiKey: k, onEdit }) {
  const state = stateOf(k);
  const [reveal, setReveal] = useState(false);
  const used = k.lastUsedAt ? t('settings.api.usedAgo', { time: timeAgo(k.lastUsedAt) }) : t('settings.api.neverUsed');
  const expires = k.expiresAt
    ? ` · ${t(state === 'expired' ? 'settings.api.expiredOn' : 'settings.api.expiresOn', { date: shortDate(k.expiresAt) })}`
    : '';

  const remove = async () => {
    const ok = await confirm({
      title: t('settings.api.deleteTitle', { name: k.name }),
      message: t('settings.api.deleteMessage'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (ok) deleteApiKey(k.id);
  };

  return html`
    <${motion.div}
      layout
      initial=${{ opacity: 0, y: 8 }}
      animate=${{ opacity: 1, y: 0 }}
      exit=${{ opacity: 0, height: 0, marginTop: 0 }}
      className=${cx('key-row', state !== 'active' && 'is-off')}
    >
      <div className="row gap-3">
        <${motion.span} animate=${{ scale: state === 'active' ? 1 : 0.92 }} className="key-row__icon">
          <${KeyRound} size=${16} />
        </${motion.span}>
        <div className="key-row__info">
          <div className="row text-sm medium">
            <span className="truncate">${k.name}</span>
            <span className="key-row__state">${t(`settings.api.state.${state}`)}</span>
          </div>
          <div className="text-xs subtle truncate">${permSummary(k.perms)} · ${used}${expires}</div>
        </div>
        <${Switch}
          on=${k.active}
          label=${k.active ? t('settings.api.deactivate') : t('settings.api.activate')}
          onChange=${(v) => {
            updateApiKey(k.id, { active: v });
            toast(t(v ? 'settings.api.activated' : 'settings.api.deactivated', { name: k.name }), { tone: v ? 'success' : 'default' });
          }}
        />
      </div>
      <div className="key-row__actions">
        <${Button}
          size="sm"
          variant="ghost"
          icon=${reveal ? html`<${EyeOff} size=${14} />` : html`<${Eye} size=${14} />`}
          onClick=${() => setReveal((r) => !r)}
        >
          ${reveal ? t('common.hide') : t('settings.api.showKey')}
        </${Button}>
        <${Button} size="sm" variant="ghost" icon=${html`<${Pencil} size=${14} />`} onClick=${onEdit}>${t('settings.api.permissions')}</${Button}>
        <${Button} size="sm" variant="ghost" className="key-row__delete" icon=${html`<${Trash2} size=${14} />`} onClick=${remove}>
          ${t('common.delete')}
        </${Button}>
      </div>
      <${AnimatePresence} initial=${false}>
        ${reveal &&
        html`
          <${motion.div} initial=${{ opacity: 0, height: 0 }} animate=${{ opacity: 1, height: 'auto' }} exit=${{ opacity: 0, height: 0 }} className="clip">
            <div className="key-row__secret"><${CopyField} label=${t('settings.api.key')} value=${k.id} /></div>
          </${motion.div}>
        `}
      </${AnimatePresence}>
    </${motion.div}>
  `;
}

/** "API" section of Settings: keys, their permissions and how to use them. */
export function ApiKeys() {
  const keys = useApiKeys();
  const [dialog, setDialog] = useState({ open: false, editing: null });
  const [secret, setSecret] = useState(null);
  // keep the edited key in sync with live updates
  const editing = useMemo(
    () => (dialog.editing ? (keys.find((k) => k.id === dialog.editing.id) ?? dialog.editing) : null),
    [dialog.editing, keys],
  );

  return html`
    <div className="stack gap-4">
      <p className="text-sm muted">${t('settings.api.intro')}</p>
      <${CopyField} label=${t('settings.api.moduleUrl')} value=${API_URL} />

      <div className="stack gap-2">
        <${AnimatePresence} initial=${false}>
          ${keys.map((k) => html`<${KeyRow} key=${k.id} apiKey=${k} onEdit=${() => setDialog({ open: true, editing: k })} />`)}
        </${AnimatePresence}>
        ${!keys.length && html`<p className="dashed-note">${t('settings.api.none')}</p>`}
      </div>

      <div>
        <${Button} icon=${html`<${Plus} size=${16} />`} onClick=${() => setDialog({ open: true, editing: null })}>${t('settings.api.new')}</${Button}>
      </div>

      <details className="disclosure-box">
        <summary className="tap">${t('settings.api.howTo')}</summary>
        <div className="stack gap-3 muted">
          <${CodeBlock} code=${usageSnippet('mq_…')} />
          <p>${t('settings.api.howToText')}</p>
        </div>
      </details>

      <${KeyDialog}
        open=${dialog.open}
        editing=${editing}
        onClose=${() => setDialog((d) => ({ ...d, open: false }))}
        onCreated=${(s) => {
          setDialog((d) => ({ ...d, open: false }));
          setSecret(s);
        }}
      />

      <${Modal} open=${!!secret} onClose=${() => setSecret(null)} size="lg" title=${t('settings.api.newKeyTitle')}>
        <p className="text-sm muted">${t('settings.api.newKeyText')}</p>
        ${secret &&
        html`
          <div className="stack gap-3">
            <${CopyField} label=${t('settings.api.key')} value=${secret} />
            <${CodeBlock} code=${usageSnippet(secret)} />
          </div>
        `}
        <${Button}
          variant="primary"
          className="btn--block"
          onClick=${() => {
            setSecret(null);
            toast(t('settings.api.created'), { tone: 'success' });
          }}
        >
          ${t('common.done')}
        </${Button}>
      </${Modal}>
    </div>
  `;
}
