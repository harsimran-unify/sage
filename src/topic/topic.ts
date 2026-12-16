import { getTopic, topicProgress } from '../content/registry';
import { getProgress, getPracticeResults } from '../state/progress';
import { areaFor, territoryFor } from '../atlas/taxonomy';
import { escapeHtml, plural } from '../ui/dom';
import { lessonHash, navigate, practiceHash } from '../router';

export function renderTopic(host: HTMLElement, slug: string): void {
  const entry = getTopic(slug);
  if (!entry) {
    renderMissing(host, slug);
    return;
  }
  const { topic, lessons } = entry;
  const progress = getProgress(slug);
  const counts = topicProgress(slug);
  const pct = counts.total ? Math.round((counts.done / counts.total) * 100) : 0;
  const totalMinutes = lessons.reduce((n, l) => n + l.minutes, 0);
  const lastLesson = progress.last ? entry.lessonById.get(progress.last.lessonId) : undefined;
  const continueLesson = lastLesson ?? lessons[0];
  const continueStep = lastLesson && progress.last ? Math.min(progress.last.step + 1, continueLesson.steps.length) : 1;
  const results = getPracticeResults(slug);

  const modules = topic.modules
    .map((mod, mi) => {
      const rows = mod.lessons
        .map((id, index) => {
          const lesson = entry.lessonById.get(id);
          if (!lesson) return '';
          const done = progress.done.includes(lesson.id);
          const here = progress.last?.lessonId === lesson.id;
          const href = lessonHash(slug, lesson.id, here ? Math.min(progress.last!.step + 1, lesson.steps.length) : 1);
          return `<a class="lesson-row${done ? ' is-done' : ''}${here ? ' is-here' : ''}" href="${href}">
            <span class="lesson-row__index">${String(index + 1).padStart(2, '0')}</span>
            <span class="lesson-row__body">
              <span class="lesson-row__title">${escapeHtml(lesson.title)}</span>
              <span class="lesson-row__summary">${escapeHtml(lesson.summary)}</span>
              <span class="lesson-row__meta">${lesson.minutes} min · ${escapeHtml(lesson.level)} · ${lesson.steps.length} steps</span>
            </span>
            <span class="lesson-row__mark">${done ? '✓' : here ? '▸' : ''}</span>
          </a>`;
        })
        .join('');
      return `<section class="module-card">
        <header class="module-card__head">
          <span class="module-card__num">MODULE ${String(mi + 1).padStart(2, '0')}</span>
          <h2>${escapeHtml(mod.title)}</h2>
          <span class="module-card__count">${plural(mod.lessons.length, 'lesson')}</span>
        </header>
        <div class="module-card__lessons">${rows}</div>
      </section>`;
    })
    .join('');

  const practice = entry.practice.length
    ? `<section class="practice-section">
        <div class="section-head">
          <span class="eyebrow">Practice</span>
          <span class="section-head__hint">${plural(entry.practice.length, 'exercise')} · kept in this browser</span>
        </div>
        <div class="practice-grid">
          ${entry.practice
            .map((p) => {
              const r = results[p.id];
              const label = p.kind === 'quiz' ? 'Quick check' : p.kind === 'incident' ? 'Fix the incident' : p.kind === 'spot' ? 'Spot the weak point' : 'Do the math';
              return `<a class="practice-card" href="${practiceHash(slug, p.id)}">
                <span class="practice-card__kind">${label}</span>
                <span class="practice-card__title">${escapeHtml(p.title)}</span>
                <span class="practice-card__blurb">${escapeHtml(p.blurb)}</span>
                <span class="practice-card__meta">${p.minutes} min${r?.done ? ` · ${r.best !== undefined ? `best ${r.best}/${r.of}` : 'done'}` : ''}</span>
              </a>`;
            })
            .join('')}
        </div>
      </section>`
    : '';

  host.innerHTML = `
    <div class="topic-page">
      <header class="topic-head">
        <a class="back-link" href="#/">← Atlas</a>
        <div class="topic-head__row">
          <div class="topic-head__copy">
          <span class="eyebrow">${escapeHtml([territoryFor(topic).title, areaFor(topic)?.title].filter(Boolean).join(' · '))} · ${plural(lessons.length, 'lesson')} · ${totalMinutes} min</span>
            <h1>${escapeHtml(topic.title)}</h1>
            <p>${escapeHtml(topic.subtitle)}</p>
          </div>
          <div class="topic-head__progress">
            <span class="progress-ring" style="--pct:${pct}"><span>${pct}%</span></span>
            <span class="topic-head__done">${counts.done} of ${counts.total} complete</span>
          </div>
        </div>
        <div class="topic-actions">
          <a class="btn btn--pop" href="${lessonHash(slug, continueLesson.id, continueStep)}">${progress.last ? 'Continue' : 'Start the first lesson'} →</a>
          ${entry.practice.length ? `<a class="btn btn--ghost" href="#/t/${slug}/practice">Practice</a>` : ''}
        </div>
      </header>
      <div class="topic-body">
        <div class="module-list">${modules}</div>
        ${practice}
      </div>
    </div>
  `;

  host.querySelectorAll<HTMLAnchorElement>('.lesson-row').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(a.getAttribute('href') ?? '#/');
    });
  });
}

function renderMissing(host: HTMLElement, slug: string): void {
  host.innerHTML = `<div class="error-page">
    <span class="eyebrow">Topic not found</span>
    <h1>There is no “${escapeHtml(slug)}” in the atlas.</h1>
    <p>It may have been renamed, or its content folder has not been validated yet.</p>
    <a class="btn btn--pop" href="#/">Back to the atlas</a>
  </div>`;
}
