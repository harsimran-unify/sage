import { topics, topicProgress } from '../content/registry';
import { getAtlasLast } from '../state/progress';
import { blobPath, layoutDisciplines, wrapTitle, type AtlasDiscipline, type AtlasTopic } from './layout';
import { escapeHtml, plural } from '../ui/dom';
import { navigate } from '../router';

export function renderAtlas(host: HTMLElement): void {
  const disciplines = layoutDisciplines(topics);
  const last = getAtlasLast();
  const lastTopic = last ? topics.find((t) => t.slug === last.topic) : undefined;
  const lastLesson = lastTopic?.lessonById.get(last?.lessonId ?? '');
  const totalLessons = topics.reduce((n, t) => n + t.lessons.length, 0);

  const topicBlob = (t: AtlasTopic): string => {
    const { topic } = t.entry;
    const progress = topicProgress(t.entry.slug);
    const lines = wrapTitle(topic.title, 13);
    const labelW = Math.max(...lines.map((l) => l.length)) * 8.2 + 26;
    const labelH = 26 + lines.length * 15;
    const search = `${topic.title} ${topic.subtitle} ${topic.domain}`.toLowerCase();
    return `
      <g class="atlas-region" data-topic="${t.entry.slug}" data-search="${escapeHtml(search)}" tabindex="0" role="link"
         aria-label="Open ${escapeHtml(topic.title)} — ${plural(t.entry.lessons.length, 'lesson')}">
        <path class="topic-halo" d="${blobPath(t.cx, t.cy, t.r + 7, t.seed, 0.14)}" fill="#fbf7f1" opacity=".32"/><path class="topic-blob" d="${blobPath(t.cx, t.cy, t.r, t.seed, 0.14)}" fill="${t.color}" stroke="${t.dark}" stroke-width="2.2"/>
        <path class="topic-texture" d="${blobPath(t.cx, t.cy, t.r, t.seed, 0.14)}" fill="url(#atlas-dots)" opacity=".2"/>
        <g class="atlas-label" transform="translate(${t.cx} ${t.cy})">
          <rect x="${-labelW / 2}" y="${-labelH / 2}" width="${labelW}" height="${labelH}" rx="8" fill="#fbf7f1" stroke="#1d1b18" stroke-width="1.6"/>
          ${lines
            .map(
              (line, i) =>
                `<text x="0" y="${-labelH / 2 + 16 + i * 16}" text-anchor="middle" font-family="inherit" font-size="13.5" font-weight="800" fill="#1d1b18">${escapeHtml(line)}</text>`,
            )
            .join('')}
          <text x="0" y="${labelH / 2 - 5}" text-anchor="middle" font-family="inherit" font-size="8" font-weight="800" letter-spacing=".7" fill="#6f6961">${progress.done} / ${progress.total} LESSONS</text>
        </g>
      </g>`;
  };

  const disciplineGroup = (d: AtlasDiscipline): string => {
    const title = d.discipline.title;
    const labelW = title.length * 14 + 36;
    const labelH = 46;
    const labelY = d.cy - d.r * 0.6;
    return `
      <g class="atlas-discipline" data-discipline="${d.key}">
        <path class="discipline-blob" d="${blobPath(d.cx, d.cy, d.r, d.seed, 0.12)}" fill="${d.color}" fill-opacity=".62" stroke="${d.dark}" stroke-width="2.6"/>
        <path class="discipline-texture" d="${blobPath(d.cx, d.cy, d.r, d.seed, 0.12)}" fill="url(#atlas-dots)" opacity=".14"/>
        ${d.cells
          .map(
            (c) =>
              `<path class="atlas-cell" d="${blobPath(c.x, c.y, c.r, c.seed, 0.3)}" fill="${d.color}" fill-opacity=".45" stroke="none"/>`,
          )
          .join('')}
        <g class="discipline-label" transform="translate(${d.cx} ${labelY})">
          <rect x="${-labelW / 2}" y="${-labelH / 2}" width="${labelW}" height="${labelH}" rx="9" fill="${d.color}" stroke="#1d1b18" stroke-width="2"/>
          <text x="0" y="8" text-anchor="middle" font-family="inherit" font-size="24" font-weight="800" letter-spacing="-.6" fill="#14161b">${escapeHtml(title)}</text>
        </g>
        ${d.topics.map(topicBlob).join('')}
      </g>`;
  };

  const topicCard = (entry: (typeof topics)[number]): string => {
    const p = topicProgress(entry.slug);
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    return `<a class="topic-card" href="#/t/${entry.slug}" data-search="${escapeHtml(`${entry.topic.title} ${entry.topic.subtitle} ${entry.topic.domain}`.toLowerCase())}">
      <span class="topic-card__swatch" style="--accent:${entry.topic.accent.startsWith('#') ? entry.topic.accent : `var(--tone-${entry.topic.accent})`}"></span>
      <span class="topic-card__body">
        <span class="topic-card__domain">${escapeHtml(entry.topic.domain.replace('-', ' '))}</span>
        <span class="topic-card__title">${escapeHtml(entry.topic.title)}</span>
        <span class="topic-card__sub">${escapeHtml(entry.topic.subtitle)}</span>
        <span class="topic-card__meta">${plural(entry.lessons.length, 'lesson')} · ${plural(entry.practice.length, 'practice')}</span>
        <span class="progress-bar"><span style="width:${Math.max(pct, 2)}%"></span></span>
      </span>
      <span class="topic-card__pct">${p.done}/${p.total}</span>
    </a>`;
  };

  const sections = disciplines
    .map(
      (d) => `<section class="discipline-group" data-discipline="${d.key}">
        <div class="discipline-heading">
          <span class="discipline-heading__swatch" style="--accent:var(--tone-${d.discipline.color})"></span>
          <h3>${escapeHtml(d.discipline.title)}</h3>
          <span class="discipline-heading__blurb">${escapeHtml(d.discipline.blurb)}</span>
          <span class="discipline-heading__count">${plural(d.topics.length, 'topic')}</span>
        </div>
        <div class="topic-grid${d.topics.length === 1 ? ' is-single' : ''}">
          ${d.topics.map((t) => topicCard(t.entry)).join('')}
        </div>
      </section>`,
    )
    .join('');

  const mobileGroups = disciplines
    .map(
      (d) => `<div class="atlas-mobile-discipline" data-discipline="${d.key}">
        <div class="mobile-discipline-head">
          <span class="discipline-heading__swatch" style="--accent:var(--tone-${d.discipline.color})"></span>
          <h3>${escapeHtml(d.discipline.title)}</h3>
        </div>
        ${d.topics
          .map((t) => {
            const p = topicProgress(t.entry.slug);
            return `<a class="atlas-tile" href="#/t/${t.entry.slug}" data-search="${escapeHtml(`${t.entry.topic.title} ${t.entry.topic.subtitle} ${t.entry.topic.domain}`.toLowerCase())}" style="--tile:${t.color}">
              <span class="atlas-tile__title">${escapeHtml(t.entry.topic.title)}</span>
              <span class="atlas-tile__sub">${escapeHtml(t.entry.topic.subtitle)}</span>
              <span class="atlas-tile__meta">${plural(t.entry.lessons.length, 'lesson')} · ${p.done} done</span>
            </a>`;
          })
          .join('')}
      </div>`,
    )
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
        <svg class="atlas-map" viewBox="0 0 1600 900" role="group" aria-label="Knowledge map of disciplines and topics">
          <defs>
            <pattern id="atlas-dots" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.1" fill="#ffffff"/>
              <circle cx="10" cy="9" r=".8" fill="#ffffff"/>
            </pattern>
          </defs>
          <g class="atlas-disciplines">${disciplines.map(disciplineGroup).join('')}</g>
        </svg>
        <p class="atlas-hint">Pick a discipline, then a topic inside it</p>
      </section>

      <div class="atlas-mobile-map" aria-label="Topics by discipline">${mobileGroups}</div>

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
