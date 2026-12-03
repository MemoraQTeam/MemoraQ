import { useEffect } from '../../libs/react.js';
import { useSettings } from '../data/hooks.js';
import { useMediaQuery } from './useMediaQuery.js';

/** Applies the theme (light/dark/system) to <html data-theme>. */
export function useApplyTheme() {
  const { theme } = useSettings();
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const dark = theme === 'dark' || (theme === 'system' && prefersDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((m) => m.setAttribute('content', dark ? '#0a0a0a' : '#ffffff'));
  }, [dark]);
  return dark;
}
