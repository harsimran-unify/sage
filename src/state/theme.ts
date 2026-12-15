import { readJson } from '../lib/storage';

export type Theme = 'light' | 'dark' | 'auto';

export function getTheme(): Theme {
  const v = readJson<Theme | null>('sage:theme', null);
  return v === 'light' || v === 'dark' ? v : 'auto';
}

export function applyTheme(): void {
  const theme = getTheme();
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const dark =
    theme === 'dark' ||
    (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0b0c11' : '#f4ebe0');
}

export function toggleTheme(): void {
  const current = document.documentElement.dataset.theme;
  const isDark =
    current === 'dark' ||
    (!current && matchMedia('(prefers-color-scheme: dark)').matches);
  const next: Theme = isDark ? 'light' : 'dark';
  try {
    localStorage.setItem('sage:theme', JSON.stringify(next));
  } catch {
    /* ignore */
  }
  document.documentElement.dataset.theme = next;
  applyTheme();
}
