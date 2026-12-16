import { topics, topicProgress } from '../content/registry';
import { getAtlasLast } from '../state/progress';
import { blobPath, blobTop, layoutTerritories, wrapTitle, type AtlasArea, type AtlasTerritory, type AtlasTopic } from './layout';
import { areaFor, territoryFor } from './taxonomy';
import { escapeHtml, plural } from '../ui/dom';
import { navigate } from '../router';

export function renderAtlas(host: HTMLElement): void {
  const territories = layoutTerritories(topics);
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

  const topicLabel = (t: AtlasTopic): string => {
    const { topic } = t.entry;
    const progress = topicProgress(t.entry.slug);
    const lines = wrapTitle(topic.title, 13);
    const labelW = Math.max(...lines.map((l) => l.length)) * 8.2 + 26;
    const labelH = 26 + lines.length * 15;
    return `
      <g class="atlas-label" transform="translate(${t.cx} ${t.cy})">
        <rect x="${-labelW / 2}" y="${-labelH / 2}" width="${labelW}" height="${labelH}" rx="8" fill="#fbf7f1" stroke="#1d1b18" stroke-width="1.6"/>
        ${lines
          .map(
            (line, i) =>
              `<text x="0" y="${-labelH / 2 + 16 + i * 16}" text-anchor="middle" font-family="inherit" font-size="13.5" font-weight="800" fill="#1d1b18">${escapeHtml(line)}</text>`,
          )
          .join('')}
        <text x="0" y="${labelH / 2 - 5}" text-anchor="middle" font-family="inherit" font-size="8" font-weight="800" letter-spacing=".7" fill="#6f6961">${progress.done} / ${progress.total} LESSONS</text>
      </g>`;
  };

  /** A topic inside an area region: the region is the shape, the topic is its
   *  pinned label. Still a clickable .atlas-region. */
  const topicPin = (t: AtlasTopic): string => `
    <g class="atlas-region" data-topic="${t.entry.slug}" data-search="${escapeHtml(searchTerms(t.entry.slug))}" tabindex="0" role="link"
       aria-label="Open ${escapeHtml(t.entry.topic.title)} — ${plural(t.entry.lessons.length, 'lesson')}">
      ${topicLabel(t)}
    </g>`;

  const topicBlob = (t: AtlasTopic): string => `
    <g class="atlas-region" data-topic="${t.entry.slug}" data-search="${escapeHtml(searchTerms(t.entry.slug))}" tabindex="0" role="link"
       aria-label="Open ${escapeHtml(t.entry.topic.title)} — ${plural(t.entry.lessons.length, 'lesson')}">
      <path class="topic-blob" d="${blobPath(t.cx, t.cy, t.r, t.seed, 0.14)}" fill="${t.color}" stroke="${t.dark}" stroke-width="2.2"/>
      ${topicLabel(t)}
    </g>`;

  const areaRegion = (a: AtlasArea, t: AtlasTerritory): string => {
    const tag = a.area.title.toUpperCase();
    const tagW = tag.length * 7.8 + 24;
    const top = blobTop(a.cx, a.cy, a.r, a.seed, 0.12);
    return `
      <g class="atlas-area">
        <path class="area-blob" d="${blobPath(a.cx, a.cy, a.r, a.seed, 0.12)}" fill="${t.color}" fill-opacity=".58" stroke="${t.dark}" stroke-width="2.4"/>
        <g class="area-tag" transform="translate(${top.x.toFixed(1)} ${(top.y + 1).toFixed(1)})">
          <rect x="${-tagW / 2}" y="-11" width="${tagW}" height="22" rx="8" fill="#fbf7f1" stroke="#1d1b18" stroke-width="1.4"/>
          <text x="0" y="3.5" text-anchor="middle" font-family="inherit" font-size="9.5" font-weight="800" letter-spacing="1.3" fill="#1d1b18">${escapeHtml(tag)}</text>
        </g>
        ${a.topics.map(topicPin).join('')}
      </g>`;
  };

  const territoryGroup = (d: AtlasTerritory): string => {
    const title = d.territory.title;
    const labelW = title.length * 14 + 36;
    const labelH = 46;
    const labelY = d.cy - d.r * 0.6;
    const outline = blobPath(d.cx, d.cy, d.r, d.seed, 0.12);
    return `
      <g class="atlas-discipline" data-discipline="${d.key}">
        <path class="territory-blob" d="${outline}" fill="${d.color}" fill-opacity=".16"/>
        <path class="territory-glow" d="${outline}" fill="none" stroke="${d.color}" stroke-width="9" stroke-opacity=".22"/>
        <path class="territory-outline" d="${outline}" fill="none" stroke="${d.dark}" stroke-width="2.2" stroke-dasharray="16 12" stroke-linecap="round" opacity=".8"/>
        <g class="discipline-label" transform="translate(${d.cx} ${labelY})">
          <rect x="${-labelW / 2}" y="${-labelH / 2}" width="${labelW}" height="${labelH}" rx="9" fill="${d.color}" stroke="#1d1b18" stroke-width="2"/>
          <text x="0" y="8" text-anchor="middle" font-family="inherit" font-size="24" font-weight="800" letter-spacing="-.6" fill="#14161b">${escapeHtml(title)}</text>
        </g>
        ${d.areas.map((a) => areaRegion(a, d)).join('')}
        ${d.bare.map(topicBlob).join('')}
      </g>`;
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

  const sections = territories
    .map((d) => {
      const body = [
        ...d.bare.map((t) => topicCard(t.entry)),
        ...d.areas.flatMap((a) => [
          `<h4 class="area-heading" data-area-key="${a.area.id}"><span>${escapeHtml(a.area.title)}</span></h4>`,
          ...a.topics.map((t) => topicCard(t.entry)),
        ]),
      ].join('');
      return `<section class="discipline-group" data-discipline="${d.key}">
        <div class="discipline-heading">
          <span class="discipline-heading__swatch" style="--accent:var(--tone-${d.territory.color})"></span>
          <h3>${escapeHtml(d.territory.title)}</h3>
          <span class="discipline-heading__blurb">${escapeHtml(d.territory.blurb)}</span>
          <span class="discipline-heading__count">${plural(d.topics.length, 'topic')}</span>
        </div>
        <div class="topic-grid${d.topics.length === 1 ? ' is-single' : ''}">${body}</div>
      </section>`;
    })
    .join('');

  const mobileTile = (t: AtlasTopic): string => {
    const p = topicProgress(t.entry.slug);
    return `<a class="atlas-tile" href="#/t/${t.entry.slug}" data-search="${escapeHtml(searchTerms(t.entry.slug))}" data-area-key="${areaFor(t.entry.topic)?.id ?? ''}" style="--tile:${t.color}">
      <span class="atlas-tile__title">${escapeHtml(t.entry.topic.title)}</span>
      <span class="atlas-tile__sub">${escapeHtml(t.entry.topic.subtitle)}</span>
      <span class="atlas-tile__meta">${plural(t.entry.lessons.length, 'lesson')} · ${p.done} done</span>
    </a>`;
  };

  const mobileGroups = territories
    .map((d) => {
      const tiles = [
        ...d.bare.map((t) => mobileTile(t)),
        ...d.areas.flatMap((a) => [
          `<div class="area-head" data-area-key="${a.area.id}"><span>${escapeHtml(a.area.title)}</span></div>`,
          ...a.topics.map((t) => mobileTile(t)),
        ]),
      ].join('');
      return `<div class="atlas-mobile-discipline" data-discipline="${d.key}">
        <div class="mobile-discipline-head">
          <span class="discipline-heading__swatch" style="--accent:var(--tone-${d.territory.color})"></span>
          <h3>${escapeHtml(d.territory.title)}</h3>
        </div>
        ${tiles}
      </div>`;
    })
    .join('');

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

      <section class="atlas-map-wrap" aria-label="Topic map">
        <svg class="atlas-map" viewBox="0 0 1600 900" role="group" aria-label="Knowledge map of territories, areas and topics">
          <defs>
            <pattern id="atlas-dots" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.1" fill="#ffffff"/>
              <circle cx="10" cy="9" r=".8" fill="#ffffff"/>
            </pattern>
          </defs>
          <g class="atlas-disciplines">${territories.map(territoryGroup).join('')}</g>
        </svg>
        <p class="atlas-hint">Pick a territory, then a topic inside it</p>
      </section>

      <div class="atlas-mobile-map" aria-label="Topics by territory">${mobileGroups}</div>

      <section class="topic-section">
        <div class="section-head">
          <span class="eyebrow eyebrow--dark">Ready to study</span>
          <span class="section-head__hint">${plural(totalLessons, 'lesson')} across ${plural(topics.length, 'topic')}</span>
        </div>
        <div class="discipline-list" id="topic-grid">${sections}</div>
        <p class="atlas-empty" hidden>No topics match that filter.</p>
      </section>
    </div>
  `;

  const filter = host.querySelector<HTMLInputElement>('#atlas-filter');
  filter?.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    let visible = 0;
    for (const el of host.querySelectorAll<HTMLElement | SVGElement>('[data-search]')) {
      const match = !q || (el.getAttribute('data-search') ?? '').includes(q);
      el.classList.toggle('is-dim', !match);
      if (el instanceof HTMLElement) el.hidden = !match;
      if (match) visible++;
    }
    // A sub-header goes away when none of its topics match.
    for (const head of host.querySelectorAll<HTMLElement>('[data-area-key].area-heading, [data-area-key].area-head')) {
      const key = head.getAttribute('data-area-key');
      const grid = head.closest('.topic-grid, .atlas-mobile-discipline');
      const anyVisible = grid
        ? [...grid.querySelectorAll<HTMLElement>(`[data-area-key="${key}"][data-search]`)].some(
            (el) => !el.hidden && !el.classList.contains('is-dim'),
          )
        : false;
      head.hidden = q.length > 0 && !anyVisible;
    }
    for (const group of host.querySelectorAll<HTMLElement | SVGElement>('.atlas-discipline, .discipline-group, .atlas-mobile-discipline')) {
      const anyVisible = [...group.querySelectorAll<HTMLElement | SVGElement>('[data-search]')].some((el) => !el.classList.contains('is-dim') && !(el instanceof HTMLElement && el.hidden));
      group.classList.toggle('is-empty', q.length > 0 && !anyVisible);
    }
    const empty = host.querySelector<HTMLElement>('.atlas-empty');
    if (empty) empty.hidden = visible > 0 || !q;
  });

  for (const region of host.querySelectorAll<SVGGElement>('.atlas-region')) {
    const topic = region.getAttribute('data-topic') ?? '';
    const open = () => navigate(`#/t/${topic}`);
    region.addEventListener('click', open);
    region.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  }
}
