import { applyTheme, toggleTheme } from '../state/theme';
import { on } from './dom';

export interface Shell {
  app: HTMLElement;
  page: HTMLElement;
  topbar: HTMLElement;
}

let shell: Shell | null = null;

const ICON_SUN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8Z"/></svg>';
const ICON_SEARCH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>';

export function mountShell(openSearch: () => void): Shell {
  if (shell) return shell;
  applyTheme();
  const app = document.getElementById('app');
  if (!app) throw new Error('Missing #app');
  app.innerHTML = `
    <div class="window">
      <a class="skip-link" href="#page">Skip to content</a>
      <header class="topbar">
        <a class="brand" href="#/" aria-label="Sage — the atlas">
          <svg class="brand-logo" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
            <path d="M16 28V17M16 17 7 12v5M16 17l9-5v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
            <rect x="9" y="3" width="14" height="8" rx="2.4" fill="#a9c5e8" stroke="currentColor" stroke-width="2"/>
            <rect x="2" y="16" width="11" height="8" rx="2.4" fill="#cfe3b2" stroke="currentColor" stroke-width="2"/>
            <rect x="19" y="16" width="11" height="8" rx="2.4" fill="#e2d6f2" stroke="currentColor" stroke-width="2"/>
          </svg>
          <span class="brand-name">Sage</span>
        </a>
        <div class="topbar-right">
          <button class="search-btn" type="button" aria-label="Search topics and lessons">
            ${ICON_SEARCH}<span class="search-btn__text">Search anything</span><kbd class="kbd">Ctrl K</kbd>
          </button>
          <button class="icon-btn theme-btn" type="button" aria-label="Toggle theme" title="Toggle theme">
            <span class="theme-icon theme-icon--light">${ICON_SUN}</span>
            <span class="theme-icon theme-icon--dark">${ICON_MOON}</span>
          </button>
        </div>
      </header>
      <main id="page" class="page"></main>
      <div class="toast" role="status" aria-live="polite"></div>
    </div>
  `;
  const page = app.querySelector<HTMLElement>('#page');
  if (!page) throw new Error('Missing #page');
  page.tabIndex = -1;
  on(app.querySelector('.skip-link') as Element, 'click', (e) => {
    e.preventDefault();
    page.focus();
  });
  on(app.querySelector('.theme-btn') as Element, 'click', () => toggleTheme());
  on(app.querySelector('.search-btn') as Element, 'click', openSearch);
  shell = { app, page, topbar: app.querySelector('.topbar') as HTMLElement };
  return shell;
}

export function setPageMode(mode: 'atlas' | 'paper'): void {
  document.documentElement.dataset.page = mode;
}

export function toast(message: string): void {
  const el = document.querySelector('.toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-on');
  window.setTimeout(() => el.classList.remove('is-on'), 2600);
}
