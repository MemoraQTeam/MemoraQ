/** UI state shared across screens: toasts, confirmations, open modals. */
import { create } from '../../libs/zustand.js';

/**
 * @typedef {{ id: number, message: string, tone?: 'default'|'success'|'error',
 *   action?: { label: string, onClick: () => void }, duration?: number }} Toast
 * @typedef {{ title: string, message?: string, confirmLabel?: string, cancelLabel?: string,
 *   danger?: boolean, resolve: (ok: boolean) => void }} ConfirmRequest
 * @typedef {{ taskId?: string, draft?: { projectId?: string|null, dates?: string[], title?: string } }} TaskModalRequest
 */

export const useUI = create(() => ({
  /** @type {Toast[]} */
  toasts: [],
  /** @type {ConfirmRequest|null} */
  confirmReq: null,
  /** @type {TaskModalRequest|null} an existing task or a new one with initial values */
  taskModal: null,
  paletteOpen: false,
  shortcutsOpen: false,
  /** @type {{ mode: 'create' } | { mode: 'edit', projectId: string } | null} */
  projectDialog: null,
  celebrateKey: 0,
}));

let toastId = 0;

export function toast(message, opts = {}) {
  const id = ++toastId;
  useUI.setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, ...opts }] }));
  const duration = opts.duration ?? (opts.action ? 6000 : 3200);
  setTimeout(() => dismissToast(id), duration);
  return id;
}

export function dismissToast(id) {
  useUI.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
}

/** Asks for confirmation; resolves to true when accepted. */
export function confirm(req) {
  return new Promise((resolve) => useUI.setState({ confirmReq: { ...req, resolve } }));
}

export const openTask = (taskId) => useUI.setState({ taskModal: { taskId } });
export const openNewTask = (draft = {}) => useUI.setState({ taskModal: { draft } });
export const closeTask = () => useUI.setState({ taskModal: null });
export const openPalette = () => useUI.setState({ paletteOpen: true });
export const openShortcuts = () => useUI.setState({ shortcutsOpen: true });
export const openCreateProject = () => useUI.setState({ projectDialog: { mode: 'create' } });
export const openEditProject = (projectId) => useUI.setState({ projectDialog: { mode: 'edit', projectId } });
export const celebrate = () => useUI.setState((s) => ({ celebrateKey: s.celebrateKey + 1 }));
