import { t } from '../i18n/index.js';

let handler = (message, error) => console.error(message, error);

/** Sets who shows errors to the user (the app shows a toast). */
export function setErrorHandler(h) {
  handler = h;
}

export function reportError(error, message = t('errors.generic')) {
  handler(message, error);
}

/** Runs a promise without blocking the UI; errors are reported. */
export function fire(promise, message) {
  promise.catch((e) => reportError(e, message));
}
