import { getPractice, getTopic } from '../content/registry';
import type { Drill, Incident, Quiz, Spot } from '../content/schema';
import { destroyAllStages, SceneStage } from '../engine/scene';
import { practiceHash } from '../router';
import { getPracticeResults, savePracticeResult } from '../state/progress';
import { escapeHtml, formatMetric } from '../ui/dom';

const KIND_LABEL: Record<string, string> = {
  quiz: 'Quick check',
  incident: 'Fix the incident',
  spot: 'Spot the weak point',
  drill: 'Do the math',
};

function seeHref(topic: string, see?: string): string {
  if (!see) return '';
  if (see.startsWith('#')) return see;
  const [lesson, step] = see.split('/');
  return `#/t/${topic}/${lesson}/${step ?? '1'}`;
}

export function renderPracticeList(host: HTMLElement, topicSlug: string): void {
  const entry = getTopic(topicSlug);
  if (!entry) {
    host.innerHTML = '<div class="error-page"><h1>Topic not found</h1><a href="#/">Back to the atlas</a></div>';
    return;
  }
  const results = getPracticeResults(topicSlug);
  const done = entry.practice.filter((p) => results[p.id]?.done).length;
  host.innerHTML = `
    <div class="practice-page">
      <header class="practice-head">
        <a class="back-link" href="#/t/${topicSlug}">← ${escapeHtml(entry.topic.title)}</a>
        <span class="eyebrow">Practice · ${done} of ${entry.practice.length} done</span>
        <h1>Put it to work</h1>
        <p>Short exercises on what the lessons taught. Answers, explanations and best scores stay in this browser.</p>
      </header>
      ${
        entry.practice.length
          ? `<div class="practice-grid">${entry.practice
              .map((p) => {
                const r = results[p.id];
                return `<a class="practice-card" href="${practiceHash(topicSlug, p.id)}">
                  <span class="practice-card__kind">${KIND_LABEL[p.kind] ?? p.kind}</span>
                  <span class="practice-card__title">${escapeHtml(p.title)}</span>
                  <span class="practice-card__blurb">${escapeHtml(p.blurb)}</span>
                  <span class="practice-card__meta">${p.minutes} min${r?.done ? ` · ${r.best !== undefined ? `best ${r.best}/${r.of}` : 'done'}` : ''}</span>
                </a>`;
              })
              .join('')}</div>`
          : '<div class="empty-state"><h2>No exercises yet</h2><p>Ask Sage to add a practice set for this topic.</p></div>'
      }
    </div>`;
}

export function renderExercise(host: HTMLElement, topicSlug: string, id: string): void {
  const practice = getPractice(topicSlug, id);
  const entry = getTopic(topicSlug);
  if (!practice || !entry) {
    host.innerHTML = '<div class="error-page"><h1>Exercise not found</h1><a href="#/">Back to the atlas</a></div>';
    return;
  }
  document.title = `${practice.title} · Practice · Sage`;
  const wrapper = document.createElement('div');
  wrapper.className = 'exercise-page';
  wrapper.innerHTML = `
    <header class="exercise-head">
      <div class="crumb"><a href="#/t/${topicSlug}/practice">Practice</a> / ${KIND_LABEL[practice.kind]}</div>
      <div class="exercise-head__row">
        <h1>${escapeHtml(practice.title)}</h1>
        <div class="tags"><span class="tag tag--sand">${practice.minutes} min</span><span class="tag tag--mint">${KIND_LABEL[practice.kind]}</span></div>
      </div>
      <p class="subtitle">${escapeHtml(practice.blurb)}</p>
    </header>
    <div id="exercise-body"></div>`;
  host.replaceChildren(wrapper);
  const body = wrapper.querySelector<HTMLElement>('#exercise-body');
  if (!body) return;
  if (practice.kind === 'quiz') renderQuiz(body, topicSlug, practice);
  else if (practice.kind === 'incident') renderIncident(body, topicSlug, practice);
  else if (practice.kind === 'spot') renderSpot(body, topicSlug, practice);
  else renderDrill(body, topicSlug, practice);
}

function renderQuiz(host: HTMLElement, topicSlug: string, quiz: Quiz): void {
  const results = getPracticeResults(topicSlug);
  const prevBest = results[quiz.id]?.best ?? 0;
  let answered = 0;
  let correct = 0;
  host.innerHTML = `
    <div class="quiz">
      ${quiz.questions
        .map(
          (q, i) => `<section class="card quiz-q" data-q="${i}">
            <div class="quiz-q__num">${i + 1} / ${quiz.questions.length}</div>
            <h2>${escapeHtml(q.q)}</h2>
            <div class="quiz-options">${q.options
              .map((o, oi) => `<button class="quiz-opt" type="button" data-opt="${oi}">${escapeHtml(o)}</button>`)
              .join('')}</div>
            <div class="quiz-feedback" hidden></div>
          </section>`,
        )
        .join('')}
      <section class="card quiz-result" hidden>
        <span class="eyebrow">Result</span>
        <h2></h2>
        <p class="quiz-result__hint"></p>
        <div class="quiz-result__actions">
          <button class="btn btn--pop" type="button" data-retry>Try again</button>
          <a class="btn btn--ghost" href="${seeHref(topicSlug, quiz.questions[0]?.see)}" ${quiz.questions[0]?.see ? '' : 'hidden'}>See the lesson</a>
        </div>
      </section>
    </div>`;

  const result = host.querySelector<HTMLElement>('.quiz-result');
  const finish = () => {
    if (!result) return;
    result.hidden = false;
    const best = Math.max(prevBest, correct);
    savePracticeResult(topicSlug, quiz.id, { done: true, best, of: quiz.questions.length });
    const h2 = result.querySelector('h2');
    if (h2) h2.textContent = `${correct} of ${quiz.questions.length} right`;
    const hint = result.querySelector('.quiz-result__hint');
    if (hint) hint.textContent = correct === quiz.questions.length ? 'Clean sweep.' : `Previous best: ${prevBest} of ${quiz.questions.length}. The explanations are the lesson.`;
  };

  host.querySelectorAll<HTMLElement>('.quiz-q').forEach((card) => {
    const idx = Number(card.dataset.q);
    const q = quiz.questions[idx];
    const feedback = card.querySelector<HTMLElement>('.quiz-feedback');
    card.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (card.dataset.answered) return;
        card.dataset.answered = '1';
        const picked = Number(btn.dataset.opt);
        const right = picked === q.answer;
        if (right) correct++;
        answered++;
        card.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((b) => {
          b.disabled = true;
          if (Number(b.dataset.opt) === q.answer) b.classList.add('is-right');
          else if (b === btn) b.classList.add('is-wrong');
        });
        if (feedback) {
          feedback.hidden = false;
          feedback.innerHTML = `<p><b>${right ? 'Right.' : 'Not quite.'}</b> ${escapeHtml(q.why)}</p>${
            q.see ? `<a class="see-link" href="${seeHref(topicSlug, q.see)}">See the step →</a>` : ''
          }`;
        }
        if (answered === quiz.questions.length) finish();
      });
    });
  });

  result?.querySelector('[data-retry]')?.addEventListener('click', () => renderQuiz(host, topicSlug, quiz));
}

function gaugeRow(
  gauges: Incident['gauges'],
  values: Record<string, string | number>,
): string {
  return `<div class="gauge-row">${gauges
    .map(
      (g) => `<span class="gauge"><span class="gauge__label">${escapeHtml(g.label)}</span><span class="gauge__value" data-gauge="${g.key}" data-fmt="${g.fmt}">${escapeHtml(formatMetric(values[g.key], g.fmt))}</span></span>`,
    )
    .join('')}</div>`;
}

function setGauges(host: HTMLElement, values: Record<string, string | number>): void {
  for (const el of host.querySelectorAll<HTMLElement>('[data-gauge]')) {
    const key = el.dataset.gauge ?? '';
    const fmt = (el.dataset.fmt ?? 'text') as 'count' | 'ms' | 'pct' | 'rate' | 'money' | 'text';
    el.textContent = formatMetric(values[key], fmt);
  }
}

function renderIncident(host: HTMLElement, topicSlug: string, ex: Incident): void {
  host.innerHTML = `
    <div class="incident">
      ${gaugeRow(ex.gauges, ex.start.values)}
      <div class="practice-stage-layout">
        <section class="card stage-card practice-stage">
          <div class="stage-canvas" id="practice-stage"></div>
          <div class="stage-toolbar"><button class="tool" type="button" data-practice-replay>↺ Reset traffic</button></div>
        </section>
        <aside class="card incident-panel">
          <span class="eyebrow">The incident</span>
          ${ex.brief.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
          <h3>${escapeHtml(ex.ask)}</h3>
          <div class="incident-options">${ex.options
            .map((o, i) => `<button class="incident-opt" type="button" data-opt="${i}"><b>${String.fromCharCode(65 + i)}</b> ${escapeHtml(o.text)}</button>`)
            .join('')}</div>
          <div class="incident-feedback" role="status" aria-live="polite" hidden></div>
          <div class="incident-actions"><button class="btn btn--ghost" type="button" data-reset hidden>Try another</button></div>
        </aside>
      </div>
    </div>`;

  const canvas = host.querySelector<HTMLElement>('#practice-stage');
  if (!canvas) return;
  const stage = new SceneStage(canvas);
  stage.setMotionProfile(getTopic(topicSlug)?.topic.domain ?? 'system-design');
  stage.frame([ex.start.scene, ...ex.options.map((o) => o.scene)]);
  stage.goTo(ex.start.scene);
  let firstPick = true;

  const reset = () => {
    stage.goTo(ex.start.scene);
    setGauges(host, ex.start.values);
    host.querySelectorAll<HTMLButtonElement>('.incident-opt').forEach((b) => {
      b.disabled = false;
      b.classList.remove('is-chosen', 'is-best', 'is-bad');
    });
    const fb = host.querySelector<HTMLElement>('.incident-feedback');
    if (fb) fb.hidden = true;
    const actions = host.querySelector<HTMLElement>('.incident-actions [data-reset]');
    if (actions) actions.hidden = true;
  };

  host.querySelector('[data-practice-replay]')?.addEventListener('click', () => stage.replay());
  host.querySelector('[data-reset]')?.addEventListener('click', reset);

  host.querySelectorAll<HTMLButtonElement>('.incident-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      const opt = ex.options[Number(btn.dataset.opt)];
      btn.classList.add('is-chosen');
      host.querySelectorAll<HTMLButtonElement>('.incident-opt').forEach((b) => (b.disabled = true));
      btn.classList.add(opt.verdict === 'best' ? 'is-best' : 'is-bad');
      stage.goTo(opt.scene);
      setGauges(host, opt.values);
      const fb = host.querySelector<HTMLElement>('.incident-feedback');
      if (fb) {
        fb.hidden = false;
        fb.innerHTML = `<div class="verdict verdict--${opt.verdict}"><span class="verdict__tag">${opt.verdict === 'best' ? 'That’s the fix' : opt.verdict === 'ok' ? 'It works, for now' : 'Not the first move'}</span><h3>${escapeHtml(opt.title)}</h3>${opt.why
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join('')}${opt.see ? `<a class="see-link" href="${seeHref(topicSlug, opt.see)}">See the lesson →</a>` : ''}</div>`;
      }
      const resetBtn = host.querySelector<HTMLElement>('.incident-actions [data-reset]');
      if (resetBtn) resetBtn.hidden = false;
      const right = opt.verdict === 'best';
      const patch = firstPick ? { done: true, firstTry: right } : { done: true };
      savePracticeResult(topicSlug, ex.id, patch);
      firstPick = false;
    });
  });
}

function renderSpot(host: HTMLElement, topicSlug: string, ex: Spot): void {
  host.innerHTML = `
    <div class="incident">
      <div class="practice-stage-layout">
        <section class="card stage-card practice-stage">
          <div class="stage-canvas" id="practice-stage"></div>
        </section>
        <aside class="card incident-panel">
          <span class="eyebrow">Spot the weak point</span>
          ${ex.brief.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
          <h3>${escapeHtml(ex.ask)}</h3>
          <div class="spot-status"><span data-found>0</span> / ${Object.values(ex.targets).filter((t) => t.right).length} found</div>
          <div class="incident-feedback" role="status" aria-live="polite" hidden></div>
          <div class="incident-actions"><button class="btn btn--ghost" type="button" data-reset hidden>Try again</button></div>
        </aside>
      </div>
    </div>`;

  const canvas = host.querySelector<HTMLElement>('#practice-stage');
  if (!canvas) return;
  const stage = new SceneStage(canvas);
  stage.setMotionProfile(getTopic(topicSlug)?.topic.domain ?? 'system-design');
  stage.frame([ex.start]);
  stage.goTo(ex.start);

  // The spot stage is interactive, not an image: expose the targets to
  // keyboards and assistive tech (finding 39).
  const svg = canvas.querySelector('svg');
  if (svg) {
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', `${ex.title}. ${ex.ask}`);
  }

  const totalRight = Object.values(ex.targets).filter((t) => t.right).length;
  let found = 0;
  let misses = 0;
  const clicked = new Set<string>();
  const enhanced: SVGGElement[] = [];

  const feedback = host.querySelector<HTMLElement>('.incident-feedback');
  const foundEl = host.querySelector<HTMLElement>('[data-found]');
  const resetBtn = host.querySelector<HTMLElement>('[data-reset]');

  const entityLabel = (id: string): string => {
    const t = ex.targets[id];
    if (t?.name) return t.name;
    if (t?.title) return t.title;
    const ent = ex.start.entities[id];
    const l = ent?.label;
    if (typeof l === 'string' && l) return l;
    if (Array.isArray(l) && l.length) return l[0];
    return ent?.title || (ent ? ent.type : '') || id || 'Diagram element';
  };

  const pick = (el: Element): void => {
    const id = el.getAttribute('data-id') ?? '';
    const spec = ex.targets[id];
    if (!spec || clicked.has(id)) return;
    clicked.add(id);
    const g = el as SVGGElement;
    g.classList.add(spec.right ? 'is-found' : 'is-wrong');
    if (spec.right) found++;
    else misses++;
    // Resolved targets leave the tab order and are marked disabled.
    g.tabIndex = -1;
    g.setAttribute('aria-disabled', 'true');
    if (foundEl) foundEl.textContent = String(found);
    if (feedback) {
      feedback.hidden = false;
      feedback.innerHTML = `<div class="verdict verdict--${spec.right ? 'best' : 'bad'}"><span class="verdict__tag">${spec.right ? 'Found it' : 'Still standing'}</span><h3>${escapeHtml(spec.title)}</h3>${spec.why
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('')}${spec.see ? `<a class="see-link" href="${seeHref(topicSlug, spec.see)}">See the lesson →</a>` : ''}</div>`;
    }
    if (found === totalRight) {
      savePracticeResult(topicSlug, ex.id, { done: true, misses });
      if (resetBtn) resetBtn.hidden = false;
    }
  };

  const onClick = (e: Event) => {
    const target = (e.target as Element | null)?.closest?.('[data-id]');
    if (!target) return;
    pick(target);
  };
  canvas.addEventListener('click', onClick);

  const onEntKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const el = e.currentTarget as Element | null;
    if (el) pick(el);
  };

  canvas.querySelectorAll<SVGGElement>('.ent').forEach((el) => {
    el.classList.add('is-clickable');
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', entityLabel(el.dataset.id ?? ''));
    el.addEventListener('keydown', onEntKey);
    enhanced.push(el);
  });

  /** Strip the added a11y attributes/listeners when the exercise is torn down. */
  const teardownTargets = () => {
    for (const el of enhanced) {
      el.removeEventListener('keydown', onEntKey);
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
      el.removeAttribute('aria-disabled');
      el.classList.remove('is-clickable');
    }
    enhanced.length = 0;
  };

  resetBtn?.addEventListener('click', () => {
    teardownTargets();
    destroyAllStages();
    renderSpot(host, topicSlug, ex);
  });
}

function renderDrill(host: HTMLElement, topicSlug: string, drill: Drill): void {
  const results = getPracticeResults(topicSlug);
  const prevBest = results[drill.id]?.best ?? 0;
  host.innerHTML = `
    <div class="drill">
      <div class="callout callout--tip drill-rule"><span class="callout__icon">✦</span><div>${escapeHtml(drill.rule)}</div></div>
      ${drill.handy.length ? `<div class="handy">${drill.handy.map((h) => `<span>${escapeHtml(h)}</span>`).join('')}</div>` : ''}
      ${drill.questions
        .map(
          (q, i) => `<section class="card drill-q" data-q="${i}">
            <div class="quiz-q__num">${i + 1} / ${drill.questions.length}</div>
            <h2>${escapeHtml(q.q)}</h2>
            <label class="drill-input"><input type="text" inputmode="decimal" placeholder="your estimate" /> <span>${escapeHtml(q.unit ?? '')}</span></label>
            <div class="drill-feedback" hidden></div>
          </section>`,
        )
        .join('')}
      <div class="drill-actions"><button class="btn btn--pop" type="button" data-check>Check answers</button></div>
      <section class="card quiz-result" hidden><span class="eyebrow">Result</span><h2></h2><p></p></section>
    </div>`;

  host.querySelector('[data-check]')?.addEventListener('click', () => {
    let close = 0;
    host.querySelectorAll<HTMLElement>('.drill-q').forEach((card) => {
      const i = Number(card.dataset.q);
      const q = drill.questions[i];
      const input = card.querySelector('input');
      const raw = input?.value.trim().replace(/,/g, '') ?? '';
      const n = Number.parseFloat(raw);
      const feedback = card.querySelector<HTMLElement>('.drill-feedback');
      if (!feedback) return;
      const ok =
        Number.isFinite(n) &&
        (q.tolerance !== undefined
          ? Math.abs(n - q.answer) <= q.tolerance
          : n >= q.answer / 2 && n <= q.answer * 2);
      if (ok) close++;
      feedback.hidden = false;
      feedback.innerHTML = `<b class="${ok ? 'good' : 'bad'}">${ok ? 'Close enough.' : 'Not this time.'}</b> Answer: ${q.answer.toLocaleString()} ${escapeHtml(q.unit ?? '')}`;
      card.classList.toggle('is-right', ok);
    });
    const result = host.querySelector<HTMLElement>('.quiz-result');
    if (result) {
      result.hidden = false;
      const best = Math.max(prevBest, close);
      savePracticeResult(topicSlug, drill.id, { done: true, best, of: drill.questions.length });
      const h = result.querySelector('h2');
      if (h) h.textContent = `${close} of ${drill.questions.length} close enough`;
      const p = result.querySelector('p');
      if (p) p.textContent = `Previous best: ${prevBest}. Within a factor of two counts.`;
    }
  });
}

// Re-exported so the topic page can link consistently.
export { KIND_LABEL };
