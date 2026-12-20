import { html, useEffect } from '../../../libs/react.js';
import { useLocation } from '../../../libs/react-router.js';
import { motion } from '../../../libs/motion.js';
import { Download, Keyboard, Languages, LogOut, Monitor, Moon, Sun } from '../../../libs/icons.js';
import { LANGUAGES, isValidTimeZone, todayKey } from '../../core/index.js';
import { FIREBASE_CONFIG } from '../../config.js';
import { useSettings } from '../../data/hooks.js';
import { exportAll, updateSettings } from '../../data/repo.js';
import { signOut, useAuth } from '../auth/auth.js';
import { reportError } from '../../utils/errors.js';
import { downloadJson } from '../../utils/utils.js';
import { LANGUAGE_NAMES, detectLanguage, setLanguage, t } from '../../i18n/index.js';
import { Button } from '../../ui/Button.js';
import { Segmented } from '../../ui/misc.js';
import { openShortcuts, toast } from '../../ui/uiStore.js';
import { TagManager } from './TagManager.js';
import { ApiKeys } from './ApiKeys.js';

function Section({ id, title, description, children }) {
  return html`
    <${motion.section} id=${id} initial=${{ opacity: 0, y: 12 }} animate=${{ opacity: 1, y: 0 }} className="settings-section">
      <h2 className="settings-section__title">${title}</h2>
      ${description && html`<p className="settings-section__description">${description}</p>`}
      <div className="settings-section__body">${children}</div>
    </${motion.section}>
  `;
}

function Row({ label, hint, children }) {
  return html`
    <div className="settings-row">
      <div className="settings-row__label">
        <span>${label}</span>
        ${hint && html`<span className="settings-row__hint">${hint}</span>`}
      </div>
      <div className="settings-row__control">${children}</div>
    </div>
  `;
}

/** Value of the language picker: 'auto' follows the browser. */
const AUTO = 'auto';

function changeLanguage(value) {
  const language = value === AUTO ? null : value;
  setLanguage(language);
  updateSettings({ language });
}

export function SettingsPage() {
  const settings = useSettings();
  const user = useAuth((s) => s.user);
  const location = useLocation();
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // /settings#tags, #api… scroll to the section
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [location.hash]);

  const exportData = async () => {
    try {
      downloadJson(`memoraq-${todayKey()}.json`, await exportAll());
      toast(t('settings.data.exported'), { tone: 'success' });
    } catch (e) {
      reportError(e, t('errors.export'));
    }
  };

  const languageOptions = [
    { value: AUTO, label: t('settings.language.auto', { language: LANGUAGE_NAMES[detectLanguage()] }) },
    ...LANGUAGES.map((l) => ({ value: l, label: html`<span lang=${l}>${LANGUAGE_NAMES[l]}</span>` })),
  ];

  return html`
    <div className="page stack gap-5">
      <h1 className="page-title">${t('nav.settings')}</h1>

      <${Section} id="account" title=${t('settings.account.title')}>
        <div className="account">
          ${user?.photoURL
            ? html`<img
                src=${user.photoURL}
                alt=""
                className="avatar"
                referrerPolicy="no-referrer"
                onError=${(e) => (e.currentTarget.style.visibility = 'hidden')}
              />`
            : html`<div className="avatar avatar--initial">${(user?.displayName ?? user?.email ?? '?').charAt(0).toUpperCase()}</div>`}
          <div className="grow">
            <div className="medium truncate">${user?.displayName ?? t('settings.account.user')}</div>
            <div className="text-sm muted truncate">${user?.email}</div>
          </div>
          <${Button} icon=${html`<${LogOut} size=${16} />`} onClick=${() => void signOut()}>${t('settings.account.signOut')}</${Button}>
        </div>
        <div className="divider-list">
          <${Row} label=${html`<${Languages} size=${15} /> ${t('settings.language.title')}`} hint=${t('settings.language.hint')}>
            <${Segmented}
              className="segmented--block"
              layoutId="language"
              value=${settings.language ?? AUTO}
              onChange=${changeLanguage}
              options=${languageOptions}
            />
          </${Row}>
        </div>
        <p className="settings-footnote">
          ${t('settings.account.firebaseProject')} <code className="mono">${FIREBASE_CONFIG.projectId}</code>
        </p>
      </${Section}>

      <${Section} id="appearance" title=${t('settings.appearance.title')}>
        <div className="divider-list">
          <${Row} label=${t('settings.theme.title')}>
            <${Segmented}
              className="segmented--block"
              layoutId="theme"
              value=${settings.theme}
              onChange=${(theme) => updateSettings({ theme })}
              options=${[
                { value: 'system', label: html`<${Monitor} size=${14} /> ${t('settings.theme.system')}` },
                { value: 'light', label: html`<${Sun} size=${14} /> ${t('settings.theme.light')}` },
                { value: 'dark', label: html`<${Moon} size=${14} /> ${t('settings.theme.dark')}` },
              ]}
            />
          </${Row}>
          <${Row} label=${t('settings.weekStart.title')}>
            <${Segmented}
              className="segmented--block"
              layoutId="week-start"
              value=${String(settings.weekStartsOn)}
              onChange=${(v) => updateSettings({ weekStartsOn: Number(v) })}
              options=${[
                { value: '1', label: t('settings.weekStart.monday') },
                { value: '0', label: t('settings.weekStart.sunday') },
              ]}
            />
          </${Row}>
          <${Row} label=${t('settings.timezone.title')} hint=${t('settings.timezone.hint')}>
            <div className="row row--wrap">
              <input
                key=${settings.timezone}
                defaultValue=${settings.timezone}
                aria-label=${t('settings.timezone.title')}
                onBlur=${(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== settings.timezone) {
                    if (isValidTimeZone(v)) updateSettings({ timezone: v });
                    else {
                      toast(t('settings.timezone.invalid'), { tone: 'error' });
                      e.target.value = settings.timezone;
                    }
                  }
                }}
                className="input input--sm settings-tz"
              />
              ${detectedTz &&
              detectedTz !== settings.timezone &&
              html`<${Button} size="sm" onClick=${() => updateSettings({ timezone: detectedTz })}>${t('settings.timezone.use', { zone: detectedTz })}</${Button}>`}
            </div>
          </${Row}>
          <${Row} label=${t('shortcuts.title')}>
            <${Button} size="sm" icon=${html`<${Keyboard} size=${15} />`} onClick=${openShortcuts}>${t('settings.shortcuts.view')}</${Button}>
          </${Row}>
        </div>
      </${Section}>

      <${Section} id="tags" title=${t('tags.title')} description=${t('settings.tags.description')}>
        <${TagManager} />
      </${Section}>

      <${Section} id="api" title=${t('settings.api.title')} description=${t('settings.api.description')}>
        <${ApiKeys} />
      </${Section}>

      <${Section} id="data" title=${t('settings.data.title')} description=${t('settings.data.description')}>
        <${Button} icon=${html`<${Download} size=${16} />`} onClick=${exportData}>${t('settings.data.export')}</${Button}>
      </${Section}>
    </div>
  `;
}
