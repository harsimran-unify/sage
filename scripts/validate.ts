import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { LessonSchema, PracticeSchema, TaxonomySchema, TopicSchema, type Lesson, type Practice, type Topic } from '../src/content/schema';
import { project } from '../src/engine/iso';
import { auditScene, rectGap, visualRect, FILL_ERROR_SPARSE } from './layout-core';

const ROOT = process.cwd();
const CONTENT = path.join(ROOT, 'content', 'topics');
const TAXONOMY = path.join(ROOT, 'content', 'taxonomy.json');
const only = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : null;

type Level = 'error' | 'warn';
interface Issue { level: Level; where: string; message: string }

const issues: Issue[] = [];
const error = (where: string, message: string) => issues.push({ level: 'error', where, message });
const warn = (where: string, message: string) => issues.push({ level: 'warn', where, message });

function words(text: string): number {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean).length;
}

async function exists(p: string): Promise<boolean> {
  try { await stat(p); return true; } catch { return false; }
}

async function readJson(p: string): Promise<unknown> {
  const raw = await readFile(p, 'utf8');
  return JSON.parse(raw);
}

function zodIssues(where: string, result: { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }): void {
  for (const issue of result.error.issues) {
    const at = issue.path.length ? issue.path.join('.') : '(root)';
    error(where, `${at}: ${issue.message}`);
  }
}

function checkLesson(lesson: Lesson, where: string): void {
  const at = `${where}/${lesson.id}`;
  const labelHits: string[] = []; // one lesson-level warning caps the noise
  if (lesson.steps.length < 6) warn(at, `only ${lesson.steps.length} steps; target 8–14`);
  if (lesson.steps.length > 14) warn(at, `${lesson.steps.length} steps; target 8–14`);
  if (lesson.steps[lesson.steps.length - 1]?.chapter !== 'recap') {
    error(at, 'last step must have chapter "recap"');
  }
  for (const goal of lesson.goals) {
    if (goal.step < 0 || goal.step >= lesson.steps.length) {
      error(at, `goal "${goal.text}" points at step ${goal.step}, outside 0..${lesson.steps.length - 1}`);
    }
  }
  const metricKeys = new Set(lesson.metrics.map((m) => m.key));
  if (metricKeys.size !== lesson.metrics.length) error(at, 'duplicate metric keys');
  if (lesson.metrics.length < 3 || lesson.metrics.length > 5) warn(at, `${lesson.metrics.length} metrics; target 3–5`);

  lesson.steps.forEach((step, index) => {
    const sw = `${at}/step-${index + 1}`;
    for (const key of Object.keys(step.metrics)) {
      if (!metricKeys.has(key)) error(sw, `metric "${key}" is not declared in lesson.metrics`);
    }
    const bodyWords = step.body.reduce((n, p) => n + words(p), 0);
    if (bodyWords < 30) warn(sw, `${bodyWords} body words; target 40–90`);
    if (bodyWords > 120) warn(sw, `${bodyWords} body words; target 40–90`);
    if (step.body.length > 3) warn(sw, `${step.body.length} paragraphs; target 1–2`);
    if (!step.callout) warn(sw, 'no callout');
    if (step.changes && step.changes.length > 4) error(sw, `${step.changes.length} changes; max 4`);

    const entityIds = new Set(Object.keys(step.scene.entities));
    for (const [id, link] of Object.entries(step.scene.links)) {
      if (!entityIds.has(link.from)) error(sw, `link "${id}" from "${link.from}" has no entity`);
      if (!entityIds.has(link.to)) error(sw, `link "${id}" to "${link.to}" has no entity`);
    }
    for (const [fi, flow] of step.scene.flows.entries()) {
      for (const r of flow.route) {
        if (Array.isArray(r)) {
          for (const branch of r) if (!step.scene.links[branch]) error(sw, `flow ${fi} branch link "${branch}" does not exist`);
        } else if (!step.scene.links[r]) {
          error(sw, `flow ${fi} link "${r}" does not exist`);
        }
      }
    }

    const cards = Object.entries(step.scene.entities).filter(([, e]) => e.type === 'panel' || e.type === 'card' || e.type === 'quote');
    for (let a = 0; a < cards.length; a++) {
      for (let b = a + 1; b < cards.length; b++) {
        const [aid, ae] = cards[a];
        const [bid, be] = cards[b];
        const pa = project(ae.x, ae.y);
        const pb = project(be.x, be.y);
        const overlapX = Math.abs(pa.x - pb.x) < 250;
        const overlapY = Math.abs(pa.y - pb.y) < 110;
        if (overlapX && overlapY) {
          warn(sw, `cards "${aid}" and "${bid}" overlap on screen; move them at least ~6 grid units apart`);
        }
      }
    }

    const audit = auditScene(step.scene);
    if (audit.overlaps.length) {
      warn(sw, `entities overlap on screen (${audit.overlaps.slice(0, 3).map((o) => `${o.a}/${o.b}`).join(', ')}); run npm run layout:lesson`);
    }
    if (audit.minGap < 10) {
      warn(sw, `crowded: smallest gap ${audit.minGap}px; run npm run layout:lesson`);
    }
    if (audit.bodies >= 3 && audit.fill < FILL_ERROR_SPARSE) {
      warn(sw, `sparse layout (${Math.round(audit.fill * 100)}% fill); run npm run layout:lesson -- <slug> <lesson>`);
    }
    if (audit.strays.length) {
      warn(sw, `stray entities far from the diagram: ${audit.strays.map((s) => `${s.id} (${s.gap}px)`).join(', ')}; run npm run layout:lesson`);
    }
    for (const [id, e] of Object.entries(step.scene.entities)) {
      if ((Math.abs(e.x * 2) % 1 > 1e-6 || Math.abs(e.y * 2) % 1 > 1e-6)) {
        warn(sw, `entity "${id}" sits off the 0.5 grid (${e.x}, ${e.y}); run npm run layout:lesson --write to normalize`);
        break; // one warning per step is enough
      }
    }

    // Link labels render as ~70x20px pills (audit.labelPills) — flag pills that
    // sit on top of an entity's drawn footprint. Rect intersection via rectGap;
    // docked entities are skipped (they paint in viewport corners, not world
    // space, and are already excluded from the pills themselves) and zones are
    // skipped too — they are background frames, and a label inside its zone is
    // placement, not collision.
    for (const pill of audit.labelPills) {
      const pillRect = { x0: pill.x - pill.hw, y0: pill.y - pill.hh, x1: pill.x + pill.hw, y1: pill.y + pill.hh };
      const link = step.scene.links[pill.id];
      for (const [eid, spec] of Object.entries(step.scene.entities)) {
        if (spec.dock || spec.type === 'zone') continue;
        if (eid === link?.from || eid === link?.to) continue; // a pill between its own endpoints is placement, not collision
        if (rectGap(pillRect, visualRect(spec)) < 0) {
          labelHits.push(`step-${index + 1}: link "${pill.id}" ("${link?.label}") over "${eid}"`);
        }
      }
    }
  });

  if (labelHits.length) {
    warn(
      at,
      `link labels overlap entities (${labelHits.length}): ${labelHits.slice(0, 8).join('; ')}${labelHits.length > 8 ? '; …' : ''}`,
    );
  }
}

function checkPractice(practice: Practice, where: string, lessons: Map<string, Lesson>): void {
  const at = `${where}/${practice.id}`;
  if (practice.kind === 'quiz') {
    practice.questions.forEach((q, i) => {
      if (q.answer < 0 || q.answer >= q.options.length) error(at, `question ${i + 1} answer index out of range`);
      if (q.see) checkSee(at, q.see, lessons);
    });
  } else if (practice.kind === 'incident') {
    if (!lessons.has(practice.lesson)) error(at, `lesson "${practice.lesson}" does not exist`);
    for (const option of practice.options) {
      if (option.see) checkSee(at, option.see, lessons);
    }
  } else if (practice.kind === 'spot') {
    if (!lessons.has(practice.lesson)) error(at, `lesson "${practice.lesson}" does not exist`);
  } else {
    if (!lessons.has(practice.lesson)) error(at, `lesson "${practice.lesson}" does not exist`);
    practice.questions.forEach((q, i) => {
      if (!Number.isFinite(q.answer) || q.answer <= 0) error(at, `question ${i + 1} answer must be > 0`);
    });
  }
}

function checkSee(at: string, see: string, lessons: Map<string, Lesson>, lessonOnly?: string): void {
  if (see.startsWith('#')) return;
  const [lessonId, step] = see.split('/');
  const lesson = lessons.get(lessonId);
  if (!lesson) {
    error(at, `see link "${see}" points at missing lesson "${lessonId}"`);
    return;
  }
  if (lessonOnly && lessonId !== lessonOnly) error(at, `exercise lesson "${lessonOnly}" does not match see link "${see}"`);
  if (step) {
    const n = Number(step);
    if (!Number.isInteger(n) || n < 1 || n > lesson.steps.length) error(at, `see link "${see}" step is outside 1..${lesson.steps.length}`);
  }
}

async function main(): Promise<void> {
  if (!(await exists(CONTENT))) {
    console.error('No content/topics folder. Run `npm run new:topic <slug>` first.');
    process.exit(1);
  }

  // The Atlas vocabulary. Unknown territory/area ids still render (they
  // auto-provision), so a missing definition is a warning, never an error.
  const taxonomy = new Map<string, { areas: { id: string }[] }>();
  if (await exists(TAXONOMY)) {
    try {
      const parsed = TaxonomySchema.safeParse(await readJson(TAXONOMY));
      if (!parsed.success) {
        zodIssues('content/taxonomy.json', parsed);
      } else {
        for (const t of parsed.data.territories) taxonomy.set(t.id, { areas: t.areas ?? [] });
      }
    } catch (e) {
      error('content/taxonomy.json', `invalid JSON: ${String(e)}`);
    }
  } else {
    warn('content/taxonomy.json', 'missing — territories auto-provision from topic.json; create the file to control titles, colors and blurbs');
  }
  const dirs = (await readdir(CONTENT, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && (!only || d.name === only))
    .map((d) => d.name)
    .sort();
  if (!dirs.length) {
    console.error(only ? `No topic folder named "${only}".` : 'No topics found.');
    process.exit(1);
  }

  let lessonCount = 0;
  let practiceCount = 0;
  for (const slug of dirs) {
    const dir = path.join(CONTENT, slug);
    const topicPath = path.join(dir, 'topic.json');
    if (!(await exists(topicPath))) {
      error(slug, 'missing topic.json');
      continue;
    }
    let topic: Topic;
    try {
      const parsed = TopicSchema.safeParse(await readJson(topicPath));
      if (!parsed.success) {
        zodIssues(`${slug}/topic.json`, parsed);
        continue;
      }
      topic = parsed.data;
    } catch (e) {
      error(`${slug}/topic.json`, `invalid JSON: ${String(e)}`);
      continue;
    }
    if (topic.id !== slug) error(`${slug}/topic.json`, `id "${topic.id}" must equal folder name`);
    if (topic.modules.length < 2) warn(`${slug}/topic.json`, 'only one module; aim for 3–8');
    if (topic.atlas && (topic.atlas.x < 0 || topic.atlas.x > 1 || topic.atlas.y < 0 || topic.atlas.y > 1)) {
      error(`${slug}/topic.json`, 'atlas coordinates are normalized 0–1');
    }
    const tDef = taxonomy.get(topic.territory);
    if (!tDef) {
      warn(
        `${slug}/topic.json`,
        `territory "${topic.territory}" is not in content/taxonomy.json — it auto-provisions (title-cased, auto color); add it there to control the title, color and blurb`,
      );
    } else if (topic.area && !tDef.areas.some((a) => a.id === topic.area)) {
      warn(
        `${slug}/topic.json`,
        `area "${topic.area}" is not declared under territory "${topic.territory}" in content/taxonomy.json — it renders title-cased`,
      );
    }

    const lessons = new Map<string, Lesson>();
    const lessonDir = path.join(dir, 'lessons');
    if (!(await exists(lessonDir))) {
      error(slug, 'missing lessons/ folder');
      continue;
    }
    for (const file of (await readdir(lessonDir)).filter((f) => f.endsWith('.json')).sort()) {
      const where = `${slug}/lessons/${file}`;
      try {
        const parsed = LessonSchema.safeParse(await readJson(path.join(lessonDir, file)));
        if (!parsed.success) {
          zodIssues(where, parsed);
          continue;
        }
        const lesson = parsed.data;
        if (`${lesson.id}.json` !== file) error(where, `lesson id "${lesson.id}" must equal filename`);
        if (lessons.has(lesson.id)) error(where, `duplicate lesson id "${lesson.id}"`);
        lessons.set(lesson.id, lesson);
        lessonCount++;
        checkLesson(lesson, `${slug}#${lesson.id}`);
      } catch (e) {
        error(where, `invalid JSON: ${String(e)}`);
      }
    }

    const listed = new Set<string>();
    topic.modules.forEach((mod, mi) => {
      if (!mod.lessons.length) error(`${slug}/topic.json`, `module "${mod.id}" has no lessons`);
      mod.lessons.forEach((id) => {
        if (listed.has(id)) error(`${slug}/topic.json`, `lesson "${id}" is listed twice`);
        listed.add(id);
        if (!lessons.has(id)) error(`${slug}/topic.json`, `module "${mod.id}" references missing lesson "${id}.json"`);
      });
      if (mi === 0 && mod.lessons.length < 2) warn(slug, 'first module has fewer than 2 lessons');
    });
    for (const id of lessons.keys()) {
      if (!listed.has(id)) error(`${slug}/topic.json`, `lesson "${id}.json" is not listed in any module`);
    }

    const practiceDir = path.join(dir, 'practice');
    if (await exists(practiceDir)) {
      for (const file of (await readdir(practiceDir)).filter((f) => f.endsWith('.json')).sort()) {
        const where = `${slug}/practice/${file}`;
        try {
          const parsed = PracticeSchema.safeParse(await readJson(path.join(practiceDir, file)));
          if (!parsed.success) {
            zodIssues(where, parsed);
            continue;
          }
          practiceCount++;
          checkPractice(parsed.data, `${slug}#practice`, lessons);
        } catch (e) {
          error(where, `invalid JSON: ${String(e)}`);
        }
      }
    }
  }

  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warn');
  for (const issue of issues) {
    const tag = issue.level === 'error' ? '✗' : '!';
    console.log(`${tag} ${issue.where}: ${issue.message}`);
  }
  console.log(`\n${dirs.length} topics · ${lessonCount} lessons · ${practiceCount} practice sets · ${errors.length} errors · ${warnings.length} warnings`);
  if (errors.length) process.exit(1);
}

void main();
