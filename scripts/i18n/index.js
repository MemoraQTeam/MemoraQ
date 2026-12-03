/**
 * Interface translations.
 *
 * - `t('key', { name })` returns the text in the current language; `{name}` placeholders are filled in.
 *   With a `count` param, `key.one` / `key.other` are used when they exist.
 * - The language comes from the account setting (Settings → Language). When it is not set,
 *   the browser language is used. The last one is remembered on this device for the sign-in screen.
 * - Adding a language: create `xx.js` with the same keys as `en.js` and register it below.
 */
import { create } from '../../libs/zustand.js';
import { enUS, es as esDateLocale } from '../../libs/date-fns.js';
import en from './en.js';
import es from './es.js';

const DICTIONARIES = { en, es };
const DATE_LOCALES = { en: enUS, es: esDateLocale };
const STORAGE_KEY = 'mq-language';

/** Names shown in the language picker (each in its own language). */
export const LANGUAGE_NAMES = { en: 'English', es: 'Español' };

const isSupported = (lang) => Object.hasOwn(DICTIONARIES, lang);

/** First supported language in the browser preferences, or English. */
export function detectLanguage() {
  const prefs = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : [];
  for (const p of prefs) {
    const base = String(p ?? '').toLowerCase().split('-')[0];
    if (isSupported(base)) return base;
  }
  return 'en';
}

function storedLanguage() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isSupported(v) ? v : null;
  } catch {
    return null;
  }
}

export const useI18n = create(() => ({ lang: storedLanguage() ?? detectLanguage() }));

if (typeof document !== 'undefined') document.documentElement.lang = useI18n.getState().lang;

/**
 * Applies a language preference: 'en', 'es' or null (follow the browser).
 * @param {string|null|undefined} preference
 */
export function setLanguage(preference) {
  const lang = isSupported(preference) ? preference : detectLanguage();
  try {
    if (isSupported(preference)) localStorage.setItem(STORAGE_KEY, preference);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  if (useI18n.getState().lang !== lang) useI18n.setState({ lang });
}

export const getLanguage = () => useI18n.getState().lang;

/** Current language, as a hook (re-renders when it changes). */
export const useLanguage = () => useI18n((s) => s.lang);

/** date-fns locale for the current language. */
export const dateLocale = () => DATE_LOCALES[getLanguage()] ?? enUS;

/**
 * Translates a key.
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 * @returns {string}
 */
export function t(key, params) {
  const dict = DICTIONARIES[getLanguage()] ?? en;
  let text;
  if (params && typeof params.count === 'number') {
    const form = params.count === 1 ? 'one' : 'other';
    text = dict[`${key}.${form}`] ?? en[`${key}.${form}`];
  }
  text ??= dict[key] ?? en[key];
  if (text === undefined) {
    console.warn(`[i18n] missing key: ${key}`);
    return key;
  }
  return params ? text.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m)) : text;
}
