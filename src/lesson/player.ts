import { getTopic, type TopicEntry } from '../content/registry';
import type { Chapter, Lesson, Step, Topic } from '../content/schema';
import { SceneStage } from '../engine/scene';
import { lessonHash, navigate } from '../router';
import { getProgress, markDone, markVisited } from '../state/progress';
import { escapeHtml, formatMetric, prefersReducedMotion } from '../ui/dom';

const CHAPTER_TONE: Record<Chapter, string> = {
  setup: 'sand',
  problem: 'red',
  solution: 'green',
  technique: 'blue',
  tradeoff: 'amber',
  insight: 'violet',
  recap: 'ink',
};

const CALLOUT_ICON: Record<string, string> = {
  tip: '✦',
  insight: '◉',
  warn: '!',
  next: '→',
};

const FLOW_META: Record<string, { label: string; cls: string }> = {
  req: { label: 'request', cls: 'req' },
  res: { label: 'response', cls: 'res' },
  heavy: { label: 'heavy work', cls: 'heavy' },
  write: { label: 'write', cls: 'write' },
  ping: { label: 'health check', cls: 'ping' },
  slow: { label: 'slow read', cls: 'slow' },
  msg: { label: 'message', cls: 'msg' },
  kill: { label: 'failure', cls: 'kill' },
};

export class LessonPlayer {
  private host: HTMLElement;
  private entry: TopicEntry;
  private topic: Topic;
  private lesson: Lesson;
  private step = 0;
  private stage: SceneStage | null = null;
  private keyHandler: (e: KeyboardEvent) => void;
  private hudValues = new Map<string, string | number | null>();
  private hudRafs = new Map<string, number>();
  private destroyed = false;
  private stageHost: HTMLElement | null = null;
  private onReduced: (() => void) | null = null;
  private chromeTimers = new Map<HTMLElement, number>();
  private showRafs = new Map<HTMLElement, number>();
  private swapTimer: number | null = null;
  private trafficOn = false;

  constructor(host: HTMLElement, topicSlug: string, lessonId: string, step: number) {
    const entry = getTopic(topicSlug);
    if (!entry) throw new Error(`Unknown topic: ${topicSlug}`);
    const lesson = entry.lessonById.get(lessonId);
    if (!lesson) throw new Error(`Unknown lesson: ${lessonId}`);
    this.host = host;
    this.entry = entry;
    this.topic = entry.topic;
    this.lesson = lesson;
    this.step = Math.max(0, Math.min(step - 1, lesson.steps.length - 1));
    this.render();
    this.bind();

    this.keyHandler = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.goRelative(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.goRelative(-1);
      } else if (e.key === ' ') {
        // Space activates the focused control (WCAG 2.1.1) — don't hijack it.
        if (target?.closest('button, a, [role="button"]')) return;
        e.preventDefault();
        this.togglePause();
      } else if (e.key === 'r' || e.key === 'R') {
        // Leave browser shortcuts (Ctrl/Cmd+R reload) alone.
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        this.stage?.replay();
      } else if (e.key === '0') {
        // Ctrl/Cmd+0 is the browser's zoom reset — not ours.
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        this.stage?.fit();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  setStep(step: number): void {
    if (this.destroyed) return;
    const next = Math.max(0, Math.min(step - 1, this.lesson.steps.length - 1));
    // Same step (e.g. clicking the current timeline dot): nothing to do —
    // re-running update would re-announce, re-flash the HUD and replay
    // focus glows for identical content.
    if (next === this.step) return;
    this.step = next;
    this.update(false);
    history.replaceState(null, '', lessonHash(this.topic.id, this.lesson.id, next + 1));
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('keydown', this.keyHandler);
    if (this.onReduced && this.stageHost) this.stageHost.removeEventListener('sagestage:reduced', this.onReduced);
    this.stage?.destroy();
    this.stage = null;
    for (const id of this.hudRafs.values()) cancelAnimationFrame(id);
    this.hudRafs.clear();
    for (const t of this.chromeTimers.values()) clearTimeout(t);
    this.chromeTimers.clear();
    for (const id of this.showRafs.values()) cancelAnimationFrame(id);
    this.showRafs.clear();
    if (this.swapTimer !== null) clearTimeout(this.swapTimer);
    this.swapTimer = null;
  }

  private render(): void {
    const lessonIndex = this.entry.lessons.findIndex((l) => l.id === this.lesson.id);
    const mod = this.entry.topic.modules.find((m) => m.lessons.includes(this.lesson.id));
    hostTitle(`${this.lesson.title} · ${this.topic.title} · Sage`);
    this.host.innerHTML = `
      <div class="lesson-page">
        <aside class="course-tree" aria-label="Course">
          <a class="course-tree__back" href="#/t/${this.topic.id}">← ${escapeHtml(this.topic.title)}</a>
          <div class="course-tree__progress">
            <span>${this.progressDone()} / ${this.entry.lessons.length} lessons</span>
            <span class="progress-bar"><span style="width:${Math.max(2, this.progressPct())}%"></span></span>
          </div>
          ${this.entry.topic.modules
            .map(
              (m) => `<section class="tree-module">
                <div class="tree-module__head">${escapeHtml(m.title)}</div>
                <ol class="tree-lessons">
                  ${m.lessons
                    .map((id) => {
                      const l = this.entry.lessonById.get(id);
                      if (!l) return '';
                      const done = getProgress(this.topic.id).done.includes(l.id);
                      const current = l.id === this.lesson.id;
                      return `<li class="${current ? 'is-current' : ''} ${done ? 'is-done' : ''}">
                        <a href="${lessonHash(this.topic.id, l.id, 1)}" data-lesson="${l.id}">
                          <span class="tree-lesson__mark">${done ? '✓' : current ? '▸' : ''}</span>
                          <span class="tree-lesson__title">${escapeHtml(l.title)}</span>
                        </a>
                      </li>`;
                    })
                    .join('')}
                </ol>
              </section>`,
            )
            .join('')}
        </aside>

        <main class="lesson-main">
          <header class="lesson-head">
            <div class="crumb">${escapeHtml(mod?.title ?? this.topic.title)} / Lesson ${lessonIndex + 1} of ${this.entry.lessons.length}</div>
            <div class="lesson-head__row">
              <div>
                <h1 class="title">${escapeHtml(this.lesson.title)}</h1>
                <p class="subtitle">${escapeHtml(this.lesson.summary)}</p>
              </div>
              <div class="tags">
                <span class="tag tag--sand">${this.lesson.minutes} min</span>
                <span class="tag tag--mint">${escapeHtml(this.lesson.level)}</span>
                <span class="tag tag--violet">${this.lesson.steps.length} steps</span>
              </div>
            </div>
          </header>

          <section class="card stage-card">
            <div class="stage-head">
              <div class="stage-hud" id="hud"></div>
              <div class="stage-toolbar">
                <button class="tool" type="button" data-tool="replay" title="Replay this step (R)">↺ Replay</button>
                <button class="tool" type="button" data-tool="pause" title="Pause traffic (Space)" hidden>❚❚ Pause</button>
                <button class="tool" type="button" data-tool="fit" title="Fit the diagram (0)">⤢ Fit</button>
              </div>
            </div>
            <div class="stage-canvas" id="stage"></div>
            <div class="stage-legend" id="legend" hidden></div>
          </section>

          <section class="card timeline-card" aria-label="Lesson steps">
            <div class="timeline-head">
              <span class="eyebrow">In this lesson</span>
              <span class="timeline-count" id="timeline-count"></span>
            </div>
            <div class="timeline-track" id="timeline"></div>
          </section>

          <div class="sr-only" role="status" aria-live="polite" id="step-announcer"></div>
        </main>

        <aside class="guide-rail">
          <section class="card guide-card">
            <div class="guide-meta">
              <span class="eyebrow" id="guide-step"></span>
              <span class="chapter" id="guide-chapter"></span>
            </div>
            <div class="guide-content" id="guide-content"></div>
            <div class="guide-nav">
              <button class="btn btn--ghost" type="button" data-nav="back">← Back</button>
              <button class="btn btn--pop" type="button" data-nav="next"></button>
            </div>
            <div class="guide-hint"><kbd>←</kbd><kbd>→</kbd> step · <kbd>R</kbd> replay · <kbd>Space</kbd> pause · <kbd>0</kbd> fit</div>
          </section>
          <section class="card goals-card">
            <div class="eyebrow">You’ll learn</div>
            <ul id="goals"></ul>
          </section>
        </aside>
      </div>
    `;

    const stageHost = this.host.querySelector<HTMLElement>('#stage');
    if (!stageHost) throw new Error('Missing stage');
    this.stage = new SceneStage(stageHost);
    // Per-domain motion profile + discipline skin (halo color, grid weight).
    this.stage.setMotionProfile(this.topic.domain);
    this.stage.frame(this.lesson.steps.map((s) => s.scene));
    this.stageHost = stageHost;
    // The stage announces reduced-motion flips; re-sync so the pause/legend
    // controls follow the live media query (the pause label too — the engine
    // force-pauses on reduce-ON and restores on reduce-OFF).
    this.onReduced = () => {
      this.syncTrafficControls(this.trafficOn);
      this.syncPauseButton();
    };
    stageHost.addEventListener('sagestage:reduced', this.onReduced);

    this.host.querySelector('[data-tool="replay"]')?.addEventListener('click', () => this.stage?.replay());
    this.host.querySelector('[data-tool="pause"]')?.addEventListener('click', () => this.togglePause());
    this.host.querySelector('[data-tool="fit"]')?.addEventListener('click', () => this.stage?.fit());
    this.host.querySelector('[data-nav="back"]')?.addEventListener('click', () => this.goRelative(-1));
    this.host.querySelector('[data-nav="next"]')?.addEventListener('click', () => this.goRelative(1));
    this.syncPauseButton();

    this.renderLegend();
    this.renderTimeline();
    this.update(true);
  }

  private update(initial: boolean): void {
    const step = this.lesson.steps[this.step];
    if (!step) return;
    markVisited(this.topic.id, this.lesson.id, this.step);
    if (this.step === this.lesson.steps.length - 1) markDone(this.topic.id, this.lesson.id);
    this.announce(step);
    this.updateHud(step, initial);
    this.renderGoals();
    this.updateTree();
    const chapterTraffic = ['problem', 'solution', 'technique'].includes(step.chapter);
    const traffic = step.motion?.traffic ?? (this.topic.domain === 'system-design' && chapterTraffic);
    const trafficOn = !!traffic && !step.motion?.quiet;
    this.stage?.setTraffic(trafficOn);
    this.syncTrafficControls(trafficOn);
    this.stage?.goTo(step.scene, { instant: initial, focus: step.motion?.focus, chapter: step.chapter, stepIndex: this.step });
    this.host.querySelector('.scene-svg')?.setAttribute('aria-label', `Diagram: ${step.title}`);
    hostTitle(`${this.lesson.title} · ${this.topic.title} · Sage`);

    if (initial) {
      this.clearSwapTimer();
      this.applyStepChrome(step);
      return;
    }

    // Chrome follows the scene: let the old guide text fade out, then swap
    // the guide / WHAT CHANGED / timeline together.
    if (this.swapTimer !== null) {
      // Advanced again mid-swap — skip the delay and apply right away.
      this.clearSwapTimer();
      this.applyStepChrome(step);
    } else {
      this.host.querySelector('#guide-content')?.classList.add('is-out');
      this.swapTimer = window.setTimeout(() => {
        this.swapTimer = null;
        this.applyStepChrome(step);
      }, 150);
    }
    if (document.documentElement.dataset.layout === 'stack') {
      this.host.querySelector<HTMLElement>('.stage-card')?.scrollIntoView({
        block: 'nearest',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    }
  }

  private applyStepChrome(step: Step): void {
    this.renderGuide(step);
    this.syncTimeline();
  }

  private clearSwapTimer(): void {
    if (this.swapTimer !== null) {
      clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }
  }

  /** Screen-reader announcement for the current step. */
  private announce(step: Step): void {
    const live = this.host.querySelector('#step-announcer');
    if (!live) return;
    let msg = `Step ${this.step + 1} of ${this.lesson.steps.length}: ${step.title}. ${plainText(step.body[0] ?? '')}`;
    if (step.changes?.length) msg += ` Changed: ${step.changes.map((c) => c.trim()).join('; ')}.`;
    live.textContent = msg;
  }

  private renderGuide(step: Step): void {
    const stepEl = this.host.querySelector('#guide-step');
    if (stepEl) stepEl.textContent = `Step ${this.step + 1} / ${this.lesson.steps.length}`;
    const chapter = this.host.querySelector('#guide-chapter');
    if (chapter) {
      chapter.textContent = step.chapter;
      chapter.className = `chapter chapter--${CHAPTER_TONE[step.chapter]}`;
    }
    const content = this.host.querySelector('#guide-content');
    if (!content) return;
    content.classList.remove('is-out', 'is-in');
    content.innerHTML = `
      <h2 class="guide-title">${escapeHtml(step.title)}</h2>
      <div class="guide-body">${step.body.map((p) => `<p>${rich(p)}</p>`).join('')}</div>
      ${
        step.callout
          ? `<div class="callout callout--${step.callout.kind}"><span class="callout__icon">${CALLOUT_ICON[step.callout.kind]}</span><div>${rich(step.callout.text)}</div></div>`
          : ''
      }
      ${
        step.changes?.length
          ? `<div class="changes"><div class="changes__head">What changed</div><ul>${step.changes
              .map((c) => {
                const sign = c.trim()[0];
                const cls = sign === '+' ? 'add' : 'mod';
                return `<li class="chg chg--${cls}"><b>${escapeHtml(sign)}</b><span>${escapeHtml(c.trim().slice(1).trim())}</span></li>`;
              })
              .join('')}</ul></div>`
          : ''
      }
    `;
    requestAnimationFrame(() => content.classList.add('is-in'));

    const next = this.host.querySelector<HTMLButtonElement>('[data-nav="next"]');
    if (next) {
      const nextStep = this.lesson.steps[this.step + 1];
      const nextLesson = this.entry.lessons[this.entry.lessons.findIndex((l) => l.id === this.lesson.id) + 1];
      const label = nextStep
        ? `Next: ${truncate(nextStep.short, 18)}`
        : nextLesson
          ? `Next: ${truncate(nextLesson.title, 16)}`
          : 'Finish lesson';
      next.innerHTML = `${escapeHtml(label)} →`;
      next.title = nextStep ? `Next: ${nextStep.short}` : nextLesson ? `Next lesson: ${nextLesson.title}` : 'Finish lesson';
    }
  }

  /** Rendered once per lesson; afterwards only syncTimeline touches it. */
  private renderTimeline(): void {
    const track = this.host.querySelector('#timeline');
    if (!track) return;
    track.innerHTML = `<div class="timeline-fill"><span></span></div>
      <ol class="timeline-steps">${this.lesson.steps
        .map(
          (s, i) => `<li>
            <button type="button" data-step="${i}" title="${escapeHtml(s.title)}">
              <span class="timeline-dot chapter-dot--${CHAPTER_TONE[s.chapter]}">${i + 1}</span>
              <span class="timeline-label">${escapeHtml(s.short)}</span>
            </button>
          </li>`,
        )
        .join('')}</ol>`;
    track.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const n = Number(btn.dataset.step) + 1;
        navigate(lessonHash(this.topic.id, this.lesson.id, n));
      });
    });
    this.syncTimeline();
  }

  /** Toggles classes/aria/fill on the existing skeleton — no rebuild, so keyboard focus survives. */
  private syncTimeline(): void {
    const track = this.host.querySelector('#timeline');
    if (!track) return;
    const fill = track.querySelector<HTMLElement>('.timeline-fill > span');
    if (fill) fill.style.width = `${(this.step / Math.max(1, this.lesson.steps.length - 1)) * 100}%`;
    track.querySelectorAll<HTMLLIElement>('.timeline-steps > li').forEach((li) => {
      const btn = li.querySelector<HTMLButtonElement>('button[data-step]');
      if (!btn) return;
      const i = Number(btn.dataset.step);
      const current = i === this.step;
      li.classList.toggle('is-current', current);
      li.classList.toggle('is-past', i < this.step);
      if (current) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
    const count = this.host.querySelector('#timeline-count');
    if (count) count.textContent = `Step ${this.step + 1} of ${this.lesson.steps.length}`;
  }

  private renderGoals(): void {
    const goals = this.host.querySelector('#goals');
    if (!goals) return;
    goals.innerHTML = this.lesson.goals
      .map(
        (g) => `<li class="${this.step >= g.step ? 'is-hit' : ''}"><span class="check">${this.step >= g.step ? '✓' : ''}</span>${escapeHtml(g.text)}</li>`,
      )
      .join('');
  }

  private updateHud(step: Step, initial: boolean): void {
    const hud = this.host.querySelector('#hud');
    if (!hud) return;
    hud.innerHTML = this.lesson.metrics
      .map(
        (m) => `<span class="chip" data-metric="${m.key}"><span class="chip__label">${escapeHtml(m.label)}</span><span class="chip__value" data-value="${m.key}">—</span></span>`,
      )
      .join('');
    for (const m of this.lesson.metrics) {
      const el = hud.querySelector<HTMLElement>(`[data-value="${m.key}"]`);
      if (!el) continue;
      const target = step.metrics[m.key] ?? null;
      this.animateMetric(el, m.fmt, target, initial);
    }
  }

  private animateMetric(el: HTMLElement, fmt: Lesson['metrics'][number]['fmt'], target: string | number | null, instant: boolean): void {
    const key = el.dataset.value ?? '';
    const prev = this.hudValues.get(key);
    const fromNum = typeof prev === 'number' ? prev : null;
    const toNum = typeof target === 'number' ? target : null;
    // Write the level first so the level-aware --flash color matches this value
    // on the first frame of the flash (finding 60).
    const level = metricLevel(target);
    el.dataset.level = level;
    el.closest<HTMLElement>('.chip')?.setAttribute('data-level', level);
    // A new count-up cancels the previous one for the same chip (race fix).
    const pending = this.hudRafs.get(key);
    if (pending !== undefined) {
      cancelAnimationFrame(pending);
      this.hudRafs.delete(key);
    }
    // Unchanged values: no count-up, no flash — chips only signal real changes.
    if (prev !== undefined && prev === target) {
      el.textContent = formatMetric(target, fmt);
      return;
    }
    this.hudValues.set(key, target);
    if (fromNum !== null && toNum !== null && !instant && !prefersReducedMotion()) {
      const start = performance.now();
      const dur = 650;
      const step = (now: number) => {
        if (this.destroyed) return;
        const t = Math.min(1, (now - start) / dur);
        const ease = 1 - Math.pow(1 - t, 3);
        el.textContent = formatMetric(fromNum + (toNum - fromNum) * ease, fmt);
        if (t < 1) this.hudRafs.set(key, requestAnimationFrame(step));
        else this.hudRafs.delete(key);
      };
      this.hudRafs.set(key, requestAnimationFrame(step));
    } else {
      el.textContent = formatMetric(target, fmt);
      if (!instant) {
        el.classList.remove('is-flash');
        void el.offsetWidth;
        el.classList.add('is-flash');
      }
    }
  }

  private renderLegend(): void {
    const legend = this.host.querySelector('#legend');
    if (!legend) return;
    const seen = new Set<string>();
    for (const s of this.lesson.steps) {
      for (const f of s.scene.flows ?? []) {
        const kinds = f.pattern?.length ? f.pattern : [f.kind ?? 'req'];
        for (const k of kinds) seen.add(k);
      }
    }
    const items = [...seen].filter((k) => FLOW_META[k]).slice(0, 5);
    legend.innerHTML = items.length
      ? items.map((k) => `<span class="lg lg--${FLOW_META[k].cls}">${FLOW_META[k].label}</span>`).join('')
      : '<span class="lg lg--req">request</span><span class="lg lg--res">response</span>';
  }

  private updateTree(): void {
    for (const a of this.host.querySelectorAll<HTMLAnchorElement>('.tree-lessons a')) {
      const id = a.dataset.lesson;
      const current = id === this.lesson.id;
      const done = id ? getProgress(this.topic.id).done.includes(id) : false;
      a.parentElement?.classList.toggle('is-current', current);
      a.parentElement?.classList.toggle('is-done', done);
      const mark = a.querySelector('.tree-lesson__mark');
      if (mark) mark.textContent = done ? '✓' : current ? '▸' : '';
    }
    const bar = this.host.querySelector<HTMLElement>('.course-tree__progress .progress-bar span');
    if (bar) bar.style.width = `${Math.max(2, this.progressPct())}%`;
    const count = this.host.querySelector('.course-tree__progress > span');
    if (count) count.textContent = `${this.progressDone()} / ${this.entry.lessons.length} lessons`;
    const lessonIndex = this.entry.lessons.findIndex((l) => l.id === this.lesson.id);
    const crumb = this.host.querySelector('.crumb');
    if (crumb) {
      const mod = this.topic.modules.find((m) => m.lessons.includes(this.lesson.id));
      crumb.textContent = `${mod?.title ?? this.topic.title} / Lesson ${lessonIndex + 1} of ${this.entry.lessons.length}`;
    }
  }

  private progressDone(): number {
    return getProgress(this.topic.id).done.length;
  }

  private progressPct(): number {
    return Math.round((this.progressDone() / this.entry.lessons.length) * 100);
  }

  private goRelative(delta: number): void {
    const next = this.step + delta;
    if (next >= 0 && next < this.lesson.steps.length) {
      navigate(lessonHash(this.topic.id, this.lesson.id, next + 1));
      return;
    }
    const lessonIndex = this.entry.lessons.findIndex((l) => l.id === this.lesson.id);
    if (delta > 0) {
      const nextLesson = this.entry.lessons[lessonIndex + 1];
      if (nextLesson) navigate(lessonHash(this.topic.id, nextLesson.id, 1));
      else navigate(`#/t/${this.topic.id}`);
    } else {
      const prevLesson = this.entry.lessons[lessonIndex - 1];
      if (prevLesson) navigate(lessonHash(this.topic.id, prevLesson.id, prevLesson.steps.length));
      else navigate(`#/t/${this.topic.id}`);
    }
  }

  private togglePause(): void {
    this.stage?.togglePaused();
    this.syncPauseButton();
  }

  private syncPauseButton(): void {
    const btn = this.host.querySelector<HTMLElement>('[data-tool="pause"]');
    if (!btn) return;
    const paused = this.stage?.isPaused ?? false;
    btn.textContent = paused ? '▶ Play' : '❚❚ Pause';
    btn.title = paused ? 'Resume traffic (Space)' : 'Pause traffic (Space)';
  }

  /** True when the stage has no traffic to show (reduced motion) — the pause control hides. */
  private trafficSuppressed(): boolean {
    // Feature-detected: SceneStage may not expose this getter yet (scene agent in flight).
    const stage = this.stage as (SceneStage & { suppressesTraffic?: boolean }) | null;
    return !!stage && stage.suppressesTraffic === true;
  }

  private syncTrafficControls(on: boolean): void {
    this.trafficOn = on;
    const pause = this.host.querySelector<HTMLElement>('[data-tool="pause"]');
    if (pause) {
      // Reduced users get no traffic and no play control (finding 12/75).
      if (on && !this.trafficSuppressed()) this.showChrome(pause);
      else this.hideChrome(pause);
    }
    const legend = this.host.querySelector<HTMLElement>('#legend');
    if (legend) {
      if (on) this.showChrome(legend);
      else this.hideChrome(legend);
    }
  }

  /** show: un-hide now, add .is-shown on the next frame (CSS transition contract). */
  private showChrome(el: HTMLElement): void {
    const t = this.chromeTimers.get(el);
    if (t !== undefined) {
      clearTimeout(t);
      this.chromeTimers.delete(el);
    }
    if (!el.hidden && el.classList.contains('is-shown')) return;
    el.hidden = false;
    const prev = this.showRafs.get(el);
    if (prev !== undefined) cancelAnimationFrame(prev);
    this.showRafs.set(
      el,
      requestAnimationFrame(() => {
        this.showRafs.delete(el);
        if (!this.destroyed) el.classList.add('is-shown');
      }),
    );
  }

  /** hide: drop .is-shown, then hidden after ~180ms (CSS transition contract). */
  private hideChrome(el: HTMLElement): void {
    const t = this.chromeTimers.get(el);
    if (t !== undefined) {
      clearTimeout(t);
      this.chromeTimers.delete(el);
    }
    // Cancel a pending show-rAF so a same-frame show→hide cannot re-add
    // .is-shown after the hide started.
    const s = this.showRafs.get(el);
    if (s !== undefined) {
      cancelAnimationFrame(s);
      this.showRafs.delete(el);
    }
    if (el.hidden) return;
    el.classList.remove('is-shown');
    this.chromeTimers.set(
      el,
      window.setTimeout(() => {
        this.chromeTimers.delete(el);
        el.hidden = true;
      }, 180),
    );
  }

  private bind(): void {
    this.host.querySelectorAll<HTMLAnchorElement>('.tree-lessons a').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(a.getAttribute('href') ?? '#/');
      });
    });
  }
}

/** Metric tone for the HUD chips: bad / good / none, from the metric text. */
function metricLevel(target: string | number | null): 'bad' | 'good' | 'none' {
  const raw = typeof target === 'string' ? target.toLowerCase() : '';
  if (raw.includes('down') || raw.includes('collide') || raw.includes('none') || raw === 'no') return 'bad';
  if (raw.includes('yes') || raw.includes('easy') || raw.includes('good')) return 'good';
  return 'none';
}

/** Authored prose may carry inline tags; strip them for plain-text surfaces. */
function plainText(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// Content is authored in this repo; allow a small inline vocabulary.
function rich(text: string): string {
  return text
    .replaceAll('<b>', '\u0001b\u0002')
    .replaceAll('</b>', '\u0001/b\u0002')
    .replaceAll('<em>', '\u0001i\u0002')
    .replaceAll('</em>', '\u0001/i\u0002')
    .replaceAll('<code>', '\u0001c\u0002')
    .replaceAll('</code>', '\u0001/c\u0002')
    .replaceAll('<span class="term">', '\u0001t\u0002')
    .replaceAll('</span>', '\u0001/t\u0002')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replaceAll('\u0001b\u0002', '<b>')
    .replaceAll('\u0001/b\u0002', '</b>')
    .replaceAll('\u0001i\u0002', '<em>')
    .replaceAll('\u0001/i\u0002', '</em>')
    .replaceAll('\u0001c\u0002', '<code>')
    .replaceAll('\u0001/c\u0002', '</code>')
    .replaceAll('\u0001t\u0002', '<span class="term">')
    .replaceAll('\u0001/t\u0002', '</span>');
}

function hostTitle(title: string): void {
  document.title = title;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
