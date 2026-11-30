import { useEffect } from 'react';
import type { Theme } from '@aurelle/contracts';

const STORAGE_KEY = 'aurelle.theme'; // read by public/theme-init.js before first paint
const THEME_COLOR = { light: '#F5F0E6', dark: '#12110F' } as const;

/** Reflect the chosen theme on <html> and in the browser chrome colour. */
export function useApplyTheme(theme: Theme) {
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* private mode: theme still applies for this session */
    }

    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    metas.forEach((m) => {
      if (theme === 'system') {
        const dark = m.media.includes('dark');
        m.content = dark ? THEME_COLOR.dark : THEME_COLOR.light;
      } else {
        m.content = THEME_COLOR[theme];
      }
    });
  }, [theme]);
}
