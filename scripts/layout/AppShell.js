import { html, useMemo, useState } from '../../libs/react.js';
import { NavLink, useLocation, useNavigate } from '../../libs/react-router.js';
import { AnimatePresence, motion } from '../../libs/motion.js';
import { CalendarDays, FolderKanban, Moon, Search, Settings, Sun } from '../../libs/icons.js';
import { PRIORITY_META, todayKey } from '../core/index.js';
import { useAgendaByDate, useProjects, useSettings, useTasksMap } from '../data/hooks.js';
import { updateSettings } from '../data/repo.js';
import { cx, modKey } from '../utils/utils.js';
import { t } from '../i18n/index.js';
import { useAuth } from '../features/auth/auth.js';
import { openPalette } from '../ui/uiStore.js';
import { Kbd } from '../ui/misc.js';
import { Logo } from '../ui/Logo.js';
import { SyncNotices, SyncStatus } from './SyncStatus.js';

/** Main sections (label = i18n key). */
const NAV = [
  { to: '/projects', label: 'nav.projects', icon: FolderKanban },
  { to: '/agenda', label: 'nav.agenda', icon: CalendarDays },
];

/** Pending agenda items for today (badge on "Agenda"). */
function useTodayPending() {
  const byDate = useAgendaByDate();
  const tasks = useTasksMap();
  return (byDate.get(todayKey()) ?? []).filter((i) => tasks.get(i.taskId)?.status !== 'done').length;
}

export function ThemeToggle() {
  const { theme } = useSettings();
  const dark = theme === 'dark' || (theme === 'system' && document.documentElement.dataset.theme === 'dark');
  return html`
    <${motion.button}
      type="button"
      whileTap=${{ scale: 0.85, rotate: -30 }}
      onClick=${() => updateSettings({ theme: dark ? 'light' : 'dark' })}
      className="icon-btn"
      aria-label=${t('settings.theme.toggle')}
      title=${t('settings.theme.toggle')}
    >
      <${AnimatePresence} mode="wait" initial=${false}>
        <${motion.span}
          key=${dark ? 'dark' : 'light'}
          className="center"
          initial=${{ rotate: -90, opacity: 0, scale: 0.5 }}
          animate=${{ rotate: 0, opacity: 1, scale: 1 }}
          exit=${{ rotate: 90, opacity: 0, scale: 0.5 }}
          transition=${{ duration: 0.2 }}
        >
          ${dark ? html`<${Moon} size=${17} />` : html`<${Sun} size=${17} />`}
        </${motion.span}>
      </${AnimatePresence}>
    </${motion.button}>
  `;
}

/** Desktop sidebar (≥ 1024px). */
function Sidebar() {
  const projects = useProjects();
  const todayCount = useTodayPending();
  const location = useLocation();
  const user = useAuth((s) => s.user);
  // the account photo comes from Google: offline it can't load
  const [photoFailed, setPhotoFailed] = useState(false);
  const active = useMemo(
    () =>
      projects
        .filter((p) => p.status === 'active')
        .sort((a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight || b.updatedAt - a.updatedAt)
        .slice(0, 14),
    [projects],
  );

  return html`
    <${motion.aside} layoutRoot className="sidebar">
      <div className="sidebar__brand">
        <${Logo} size=${32} />
        <span>MemoraQ</span>
      </div>

      <button type="button" onClick=${openPalette} className="sidebar__search tap">
        <${Search} size=${15} />
        <span className="grow">${t('nav.search')}</span>
        <${Kbd}>${modKey}K</${Kbd}>
      </button>

      <nav className="sidebar__nav">
        ${NAV.map(({ to, label, icon: Icon }) => {
          const isActive = location.pathname.startsWith(to);
          return html`
            <${NavLink} key=${to} to=${to} className=${cx('sidebar__link tap', isActive && 'is-active')}>
              ${isActive &&
              html`<${motion.span}
                layoutId="sidebar-active"
                className="sidebar__link-bg"
                transition=${{ type: 'spring', stiffness: 500, damping: 40 }}
              />`}
              <${Icon} size=${17} className="sidebar__link-icon" />
              <span className="sidebar__link-label">${t(label)}</span>
              ${to === '/agenda' && todayCount > 0 && html`<span className="count-badge">${todayCount}</span>`}
            </${NavLink}>
          `;
        })}
      </nav>

      <div className="sidebar__heading">${t('nav.activeProjects')}</div>
      <div className="sidebar__projects">
        ${active.map(
          (p) => html`
            <${NavLink}
              key=${p.id}
              to=${`/projects/${p.id}`}
              className=${cx('sidebar__project tap', location.pathname === `/projects/${p.id}` && 'is-active')}
            >
              <span className="sidebar__project-icon">${p.icon}</span>
              <span className="truncate">${p.name}</span>
            </${NavLink}>
          `,
        )}
        ${!active.length && html`<p className="sidebar__empty">${t('nav.noActiveProjects')}</p>`}
      </div>

      <${SyncStatus} placement="sidebar" />

      <div className="sidebar__footer">
        <${NavLink} to="/settings" className=${({ isActive }) => cx('sidebar__settings tap', isActive && 'is-active')}>
          ${user?.photoURL && !photoFailed
            ? html`<img
                src=${user.photoURL}
                alt=""
                className="avatar avatar--sm"
                referrerPolicy="no-referrer"
                onError=${() => setPhotoFailed(true)}
              />`
            : html`<${Settings} size=${17} />`}
          <span className="truncate">${t('nav.settings')}</span>
        </${NavLink}>
        <${ThemeToggle} />
      </div>
    </${motion.aside}>
  `;
}

/** Bottom tab bar (phones and tablets). */
function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const todayCount = useTodayPending();
  const items = [
    ...NAV.map((n) => ({ ...n, onClick: () => navigate(n.to), active: location.pathname.startsWith(n.to) })),
    { to: 'search', label: 'nav.searchShort', icon: Search, onClick: openPalette, active: false },
    {
      to: '/settings',
      label: 'nav.settings',
      icon: Settings,
      onClick: () => navigate('/settings'),
      active: location.pathname.startsWith('/settings'),
    },
  ];
  // layoutRoot: the active pill is measured against the fixed bar itself, not the page, so
  // scrolling the page never makes it drift (Motion needs this inside position: fixed).
  return html`
    <${motion.nav} layoutRoot className="bottom-nav">
      <div className="bottom-nav__inner">
        ${items.map(
          ({ to, label, icon: Icon, onClick, active }) => html`
            <${motion.button}
              key=${to}
              type="button"
              whileTap=${{ scale: 0.88 }}
              onClick=${onClick}
              className=${cx('bottom-nav__item tap', active && 'is-active')}
              aria-label=${t(label)}
            >
              ${active &&
              html`<${motion.span}
                layoutId="bottom-active"
                className="bottom-nav__pill"
                transition=${{ type: 'spring', stiffness: 500, damping: 36 }}
              />`}
              <span className="bottom-nav__icon">
                <${Icon} size=${21} strokeWidth=${active ? 2.3 : 1.8} />
                ${to === '/agenda' && todayCount > 0 && html`<span className="count-badge count-badge--corner">${todayCount}</span>`}
              </span>
              <span className="bottom-nav__label">${t(label)}</span>
            </${motion.button}>
          `,
        )}
      </div>
    </${motion.nav}>
  `;
}

/** Layout of the signed-in app: sidebar on desktop, bottom tabs elsewhere. */
export function AppShell({ children }) {
  return html`
    <div className="shell">
      <${Sidebar} />
      <main className="shell__main">${children}</main>
      <${BottomNav} />
      <${SyncStatus} placement="floating" />
      <${SyncNotices} />
    </div>
  `;
}
