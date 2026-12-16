import { topics, topicProgress } from '../content/registry';
import { getAtlasLast } from '../state/progress';
import { layoutTerritories, type AtlasTerritory } from './layout';
import { territoryFor, areaFor, territoryOrder } from './taxonomy';
import { escapeHtml, plural } from '../ui/dom';

/** Span a single bento row across the 12-column grid: proportional to the
 *  territories' topic counts, clamped to 3..6, drift absorbed by the widest. */
function rowSpans(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const spans = counts.map((c) => Math.max(3, Math.min(6, Math.round((12 * c) / total))));
  const diff = 12 - spans.reduce((a, b) => a + b, 0);
  const big = spans.indexOf(Math.max(...spans));
  spans[big] = Math.max(3, spans[big] + diff);
  return spans;
}

/** Rows of three sum to 12, so CSS grid wraps naturally. */
function bentoSpans(counts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < counts.length; i += 3) {
    const row = counts.slice(i, i + 3);
    if (row.length === 1) out.push(12);
    else if (row.length === 2) out.push(7, 5);
    else out.push(...rowSpans(row));
  }
  return out;
}

function toneCss(color: string): string {
  return /^#/.test(color) ? color : `var(--tone-${color})`;
}

export function renderAtlas(host: HTMLElement): void {
  // layoutTerritories supplies the grouping (bare topics + areas in taxonomy
  // order); the bento ignores its geometry.
  const grouped = layoutTerritories(topics);
  const territories = [...grouped].sort(
    (a, b) => b.topics.length - a.topics.length || territoryOrder(a.territory.id) - territoryOrder(b.territory.id),
  );
  const spans = bentoSpans(territories.map((t) => t.topics.length));
  const last = getAtlasLast();
  const lastTopic = last ? topics.find((t) => t.slug === last.topic) : undefined;
  const lastLesson = lastTopic?.lessonById.get(last?.lessonId ?? '');
  const totalLessons = topics.reduce((n, t) => n + t.lessons.length, 0);

  const searchTerms = (slug: string): string => {
    const entry = topics.find((t) => t.slug === slug)!;
    const territory = territoryFor(entry.topic);
    const area = areaFor(entry.topic);
    return `${entry.topic.title} ${entry.topic.subtitle} ${territory.title} ${area?.title ?? ''}`.toLowerCase();
  };

  const topicCard = (entry: (typeof topics)[number]): string => {
    const p = topicProgress(entry.slug);
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    const territory = territoryFor(entry.topic);
    const area = areaFor(entry.topic);
    const chip = (area ?? territory).title;
    return `<a class="topic-card" href="#/t/${entry.slug}" data-search="${escapeHtml(searchTerms(entry.slug))}" data-area-key="${area?.id ?? ''}">
      <span class="topic-card__swatch" style="--accent:${entry.topic.accent.startsWith('#') ? entry.topic.accent : `var(--tone-${entry.topic.accent})`}"></span>
      <span class="topic-card__body">
        <span class="topic-card__domain">${escapeHtml(chip)}</span>
        <span class="topic-card__title">${escapeHtml(entry.topic.title)}</span>
        <span class="topic-card__sub">${escapeHtml(entry.topic.subtitle)}</span>
        <span class="topic-card__meta">${plural(entry.lessons.length, 'lesson')} · ${plural(entry.practice.length, 'practice')}</span>
        <span class="progress-bar"><span style="width:${Math.max(pct, 2)}%"></span></span>
      </span>
      <span class="topic-card__pct">${p.done}/${p.total}</span>
    </a>`;
  };

  const panel = (d: AtlasTerritory, span: number): string => {
    const body = [
      ...d.bare.map((t) => topicCard(t.entry)),
      ...d.areas.flatMap((a) => [
        `<h4 class="area-heading" data-area-key="${a.area.id}"><span>${escapeHtml(a.area.title)}</span></h4>`,
        ...a.topics.map((t) => topicCard(t.entry)),
      ]),
    ].join('');
    const compact = d.topics.length <= 3 ? ' compact' : '';
    return `<section class="bento-panel" data-discipline="${d.key}" style="--panel:${toneCss(d.territory.color)};--span:${span}">
      <div class="bento-head">
        <h3>${escapeHtml(d.territory.title)}</h3>
        <span class="bento-head__count">${plural(d.topics.length, 'topic')} · ${plural(d.topics.reduce((n, t) => n + t.entry.lessons.length, 0), 'lesson')}</span>
        <span class="bento-head__blurb">${escapeHtml(d.territory.blurb)}</span>
      </div>
      <div class="bento-body${compact}">${body}</div>
    </section>`;
  };

  host.innerHTML = `
    <div class="atlas-page">
      <header class="atlas-hero">
        <div class="atlas-hero__copy">
          <span class="eyebrow eyebrow--dark">The Atlas · ${plural(topics.length, 'topic')}</span>
          <h1>What do you want <br/>to learn?</h1>
          <p>Every topic is a course you step through: short explanations, one animated diagram at a time. Pick a territory, then a topic inside it — or ask Sage to add a new one.</p>
        </div>
        <div class="atlas-hero__search">
          <label class="atlas-search">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
            <input id="atlas-filter" type="search" placeholder="Filter the atlas…" autocomplete="off" />
            <kbd>${plural(totalLessons, 'lesson')}</kbd>
          </label>
          ${
            last && lastTopic && lastLesson
              ? `<a class="continue-card" href="#/t/${lastTopic.slug}/${lastLesson.id}/${Math.min((last?.step ?? 0) + 1, lastLesson.steps.length)}">
                  <span class="continue-card__eyebrow">Continue</span>
                  <span class="continue-card__title">${escapeHtml(lastLesson.title)}</span>
                  <span class="continue-card__meta">${escapeHtml(lastTopic.topic.title)} · step ${Math.min((last?.step ?? 0) + 1, lastLesson.steps.length)} of ${lastLesson.steps.length}</span>
                  <span class="continue-card__arrow">→</span>
                </a>`
              : ''
          }
        </div>
      </header>

      <section class="bento" aria-label="Topics by territory">${territories.map((d, i) => panel(d, spans[i])).join('')}</section>
      <p class="atlas-empty" hidden>No topics match that filter.</p>
    </div>
  `;

  const filter = host.querySelector<HTMLInputElement>('#atlas-filter');
  filter?.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    let visible = 0;
    for (const el of host.querySelectorAll<HTMLElement>('[data-search]')) {
      const match = !q || (el.getAttribute('data-search') ?? '').includes(q);
      el.classList.toggle('is-dim', !match);
      el.hidden = !match;
      if (match) visible++;
    }
    // A sub-header goes away when none of its topics match.
    for (const head of host.querySelectorAll<HTMLElement>('.area-heading[data-area-key]')) {
      const key = head.getAttribute('data-area-key');
      const body = head.closest('.bento-body');
      const anyVisible = body
        ? [...body.querySelectorAll<HTMLElement>(`[data-area-key="${key}"][data-search]`)].some((el) => !el.hidden)
        : false;
      head.hidden = q.length > 0 && !anyVisible;
    }
    for (const panelEl of host.querySelectorAll<HTMLElement>('.bento-panel')) {
      const anyVisible = [...panelEl.querySelectorAll<HTMLElement>('[data-search]')].some((el) => !el.hidden);
      panelEl.classList.toggle('is-empty', q.length > 0 && !anyVisible);
    }
    const empty = host.querySelector<HTMLElement>('.atlas-empty');
    if (empty) empty.hidden = visible > 0 || !q;
  });
}
