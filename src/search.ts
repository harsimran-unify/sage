import { topics } from './content/registry';
import { getAtlasLast } from './state/progress';
import { areaFor, territoryFor } from './atlas/taxonomy';
import { escapeHtml } from './ui/dom';
import { navigate } from './router';

interface Entry {
  kind: 'topic' | 'lesson' | 'step';
  title: string;
  subtitle: string;
  href: string;
  text: string;
}

let index: Entry[] | null = null;
let overlay: HTMLElement | null = null;
let input: HTMLInputElement | null = null;
let list: HTMLElement | null = null;
let active = 0;
let results: Entry[] = [];

function buildIndex(): Entry[] {
  if (index) return index;
  const out: Entry[] = [];
  for (const entry of topics) {
    const territory = territoryFor(entry.topic);
    const area = areaFor(entry.topic);
    const place = area ? `${territory.title} · ${area.title}` : territory.title;
    out.push({
      kind: 'topic',
      title: entry.topic.title,
      subtitle: `${entry.lessons.length} lessons · ${place}`,
      href: `#/t/${entry.slug}`,
      text: `${entry.topic.title} ${entry.topic.subtitle} ${place}`,
    });
    for (const lesson of entry.lessons) {
      out.push({
        kind: 'lesson',
        title: lesson.title,
        subtitle: `${entry.topic.title} · ${lesson.minutes} min`,
        href: `#/t/${entry.slug}/${lesson.id}/1`,
        text: `${lesson.title} ${lesson.summary} ${entry.topic.title}`,
      });
      lesson.steps.forEach((step, i) => {
        out.push({
          kind: 'step',
          title: step.title,
          subtitle: `${entry.topic.title} · ${lesson.title} · step ${i + 1}`,
          href: `#/t/${entry.slug}/${lesson.id}/${i + 1}`,
          text: `${step.title} ${step.short} ${step.body.join(' ')} ${step.callout?.text ?? ''} ${step.changes?.join(' ') ?? ''}`,
        });
      });
    }
  }
  index = out;
  return out;
}

function score(entry: Entry, terms: string[]): number {
  const hay = entry.text.toLowerCase();
  const title = entry.title.toLowerCase();
  let s = 0;
  for (const term of terms) {
    if (!hay.includes(term)) return -1;
    if (title.startsWith(term)) s += 12;
    else if (title.includes(term)) s += 8;
    else s += 2;
  }
  if (entry.kind === 'topic') s += 4;
  if (entry.kind === 'lesson') s += 2;
  return s;
}

function search(query: string): Entry[] {
  const q = query.trim().toLowerCase();
  const all = buildIndex();
  if (!q) {
    const last = getAtlasLast();
    const recent = last ? all.filter((e) => e.kind === 'lesson' && e.href.startsWith(`#/t/${last.topic}/`)).slice(0, 4) : [];
    const topicsOnly = all.filter((e) => e.kind === 'topic');
    return [...recent, ...topicsOnly];
  }
  const terms = q.split(/\s+/).filter(Boolean);
  return all
    .map((e) => ({ e, s: score(e, terms) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 24)
    .map((x) => x.e);
}

function renderResults(): void {
  if (!list) return;
  if (!results.length) {
    list.innerHTML = `<li class="search-empty">No matches. Try a topic, a lesson, or a concept.</li>`;
    return;
  }
  list.innerHTML = results
    .map(
      (e, i) => `<li class="search-result ${i === active ? 'is-active' : ''}" data-i="${i}" role="option" aria-selected="${i === active}">
        <span class="search-result__kind">${e.kind}</span>
        <span class="search-result__body"><span class="search-result__title">${escapeHtml(e.title)}</span><span class="search-result__sub">${escapeHtml(e.subtitle)}</span></span>
        <span class="search-result__enter">↵</span>
      </li>`,
    )
    .join('');
  list.querySelectorAll<HTMLElement>('.search-result').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      active = Number(el.dataset.i);
      renderResults();
    });
    el.addEventListener('click', () => choose(Number(el.dataset.i)));
  });
}

function choose(i: number): void {
  const entry = results[i];
  if (!entry) return;
  close();
  navigate(entry.href);
}

function open(): void {
  if (!overlay) return;
  overlay.hidden = false;
  document.documentElement.classList.add('search-open');
  active = 0;
  results = search('');
  renderResults();
  input?.focus();
  input?.select();
}

function close(): void {
  if (!overlay) return;
  overlay.hidden = true;
  document.documentElement.classList.remove('search-open');
}

export function mountSearch(): { open: () => void } {
  if (overlay) return { open };
  overlay = document.createElement('div');
  overlay.className = 'search-overlay';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="search-backdrop"></div>
    <div class="search-dialog" role="dialog" aria-modal="true" aria-label="Search topics and lessons">
      <div class="search-bar">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input class="search-input" type="text" placeholder="Search topics, lessons, steps…" role="combobox" aria-expanded="true" aria-controls="search-list" aria-autocomplete="list" />
        <kbd>esc</kbd>
      </div>
      <ul class="search-list" id="search-list" role="listbox"></ul>
      <div class="search-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span>${topics.length} topics indexed</span></div>
    </div>`;
  document.body.appendChild(overlay);
  input = overlay.querySelector('.search-input');
  list = overlay.querySelector('.search-list');
  overlay.querySelector('.search-backdrop')?.addEventListener('click', close);

  input?.addEventListener('input', () => {
    active = 0;
    results = search(input?.value ?? '');
    renderResults();
  });
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      active = Math.min(results.length - 1, active + 1);
      renderResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      active = Math.max(0, active - 1);
      renderResults();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    const typing = target?.closest('input, textarea, select, [contenteditable="true"]');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      overlay?.hidden ? open() : close();
    } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      open();
    } else if (e.key === 'Escape' && overlay && !overlay.hidden) {
      close();
    }
  });
  return { open };
}
