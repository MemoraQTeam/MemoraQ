/**
 * Clipboard for tasks and projects (copy / cut / paste inside the app).
 *
 * The items are kept here and their names are also written to the system clipboard as plain
 * text, so pasting into another app gives a readable list. When the system clipboard later
 * holds other text, pasting in the app uses that text instead (one new task per line).
 */
import { create } from '../../libs/zustand.js';
import { copyToClipboard } from '../utils/utils.js';

export const useClipboard = create(() => ({
  /** @type {'tasks'|'projects'|null} */
  kind: null,
  /** @type {object[]} snapshots of the copied items */
  items: [],
  cut: false,
  /** text written to the system clipboard ('' when that failed) */
  text: '',
}));

export const getClipboard = () => useClipboard.getState();

/**
 * @param {'tasks'|'projects'} kind
 * @param {object[]} items
 * @param {{ cut?: boolean, text: string }} opts
 */
export async function putOnClipboard(kind, items, { cut = false, text }) {
  useClipboard.setState({ kind, items, cut, text: '' });
  const ok = await copyToClipboard(text);
  if (ok && getClipboard().items === items) useClipboard.setState({ text });
}

export const clearClipboard = () => useClipboard.setState({ kind: null, items: [], cut: false, text: '' });

/**
 * Whether a paste should use the app's clipboard (true) or the pasted system text (false).
 * @param {'tasks'|'projects'} kind
 * @param {string|null} systemText  null when the system clipboard cannot be read
 */
export function usesAppClipboard(kind, systemText) {
  const c = getClipboard();
  if (c.kind !== kind || !c.items.length) return false;
  if (systemText == null || !c.text) return true;
  return systemText.trim() === '' || systemText.replace(/\r\n/g, '\n').trim() === c.text.trim();
}

/** Ids currently cut (shown faded until pasted). */
export const useIsCut = (kind, id) => useClipboard((s) => s.cut && s.kind === kind && s.items.some((x) => x.id === id));

/** Reads the system clipboard (asks for permission in some browsers); null when not allowed. */
export async function readSystemText() {
  try {
    return (await navigator.clipboard?.readText?.()) ?? null;
  } catch {
    return null;
  }
}
