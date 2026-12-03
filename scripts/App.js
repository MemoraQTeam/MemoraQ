import { html } from '../libs/react.js';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from '../libs/react-router.js';
import { AnimatePresence, motion } from '../libs/motion.js';
import { useAuth } from './features/auth/auth.js';
import { LoginScreen } from './features/auth/LoginScreen.js';
import { AppShell } from './layout/AppShell.js';
import { useApplyTheme } from './hooks/useTheme.js';
import { useHotkeys } from './hooks/useHotkeys.js';
import { useLanguage } from './i18n/index.js';
import { setErrorHandler } from './utils/errors.js';
import { Toaster } from './ui/Toaster.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';
import { Confetti } from './ui/Confetti.js';
import { ContextMenuHost } from './ui/ContextMenu.js';
import { openPalette, openShortcuts, toast } from './ui/uiStore.js';
import { ProjectsPage } from './features/projects/ProjectsPage.js';
import { ProjectPage } from './features/projects/ProjectPage.js';
import { ProjectDialog } from './features/projects/ProjectDialog.js';
import { TaskModal } from './features/tasks/TaskModal.js';
import { AgendaPage } from './features/agenda/AgendaPage.js';
import { SettingsPage } from './features/settings/SettingsPage.js';
import { CommandPalette } from './features/palette/CommandPalette.js';
import { ShortcutsHelp } from './features/palette/ShortcutsHelp.js';

// Errors reported with reportError() show up as a toast.
setErrorHandler((message, error) => {
  console.error(message, error);
  toast(message, { tone: 'error' });
});

function GlobalHotkeys() {
  const navigate = useNavigate();
  useHotkeys({
    'mod+k': () => openPalette(),
    '?': () => openShortcuts(),
    'g p': () => navigate('/projects'),
    'g a': () => navigate('/agenda'),
    'g s': () => navigate('/settings'),
  });
  return null;
}

/** Routes with a short fade between sections. */
function AnimatedRoutes() {
  const location = useLocation();
  const section = location.pathname.split('/').slice(0, 3).join('/');
  return html`
    <${AnimatePresence} mode="wait" initial=${false}>
      <${motion.div}
        key=${section}
        initial=${{ opacity: 0, y: 10 }}
        animate=${{ opacity: 1, y: 0 }}
        exit=${{ opacity: 0, y: -6 }}
        transition=${{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <${Routes} location=${location}>
          <${Route} path="/" element=${html`<${Navigate} to="/projects" replace />`} />
          <${Route} path="/projects" element=${html`<${ProjectsPage} />`} />
          <${Route} path="/projects/:projectId" element=${html`<${ProjectPage} />`} />
          <${Route} path="/agenda" element=${html`<${AgendaPage} />`} />
          <${Route} path="/settings" element=${html`<${SettingsPage} />`} />
          <${Route} path="*" element=${html`<${Navigate} to="/projects" replace />`} />
        </${Routes}>
      </${motion.div}>
    </${AnimatePresence}>
  `;
}

function Splash() {
  return html`<div className="splash"><div className="splash__dot pulse-ring" /></div>`;
}

/**
 * Root component. Uses a hash router (#/projects) so it works on any static host
 * without server rewrites. Re-renders everything when the language changes.
 */
export function App() {
  useApplyTheme();
  const status = useAuth((s) => s.status);
  const lang = useLanguage();

  return html`
    <${HashRouter}>
      <div key=${lang} className="app-root">
        ${status === 'loading'
          ? html`<${Splash} />`
          : status === 'signedOut'
            ? html`<${LoginScreen} />`
            : html`
                <${AppShell}><${AnimatedRoutes} /></${AppShell}>
                <${GlobalHotkeys} />
                <${TaskModal} />
                <${ProjectDialog} />
                <${CommandPalette} />
                <${ShortcutsHelp} />
              `}
        <${Toaster} />
        <${ConfirmDialog} />
        <${Confetti} />
        <${ContextMenuHost} />
      </div>
    </${HashRouter}>
  `;
}
