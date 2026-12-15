import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { entityBounds, unionBounds } from '../src/engine/iso';
import { LessonSchema, type Entity, type Lesson, type Scene } from '../src/content/schema';

const ROOT = path.join(process.cwd(), 'content', 'topics');
const only = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : null;

function isCard(spec: Entity): boolean {
  return spec.type === 'card' || spec.type === 'panel' || spec.type === 'quote';
}

function wrappedLines(spec: Entity): number {
  const max = spec.type === 'quote' ? 36 : 38;
  const raw = spec.lines ?? [];
  let n = 0;
  for (const line of raw) n += Math.max(1, Math.ceil(line.length / max));
  return Math.max(1, n);
}

function cardHeight(spec: Entity): number {
  const n = wrappedLines(spec);
  return spec.type === 'quote' ? 44 + n * 18 : 42 + n * 16 + 12;
}

/** Inverse of project(): screen point -> grid coordinates. */
function unproject(sx: number, sy: number): { x: number; y: number } {
  return { x: sx / 28 + sy / 14, y: sx / 28 - sy / 14 };
}

async function processLesson(file: string): Promise<{ cards: number; moved: number }> {
  const lesson: Lesson = LessonSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  const cardIds: string[] = [];
  const cardSpecs = new Map<string, Entity>();
  for (const step of lesson.steps) {
    for (const [id, spec] of Object.entries(step.scene.entities)) {
      if (!isCard(spec)) continue;
      if (!cardIds.includes(id)) cardIds.push(id);
      if (!cardSpecs.has(id)) cardSpecs.set(id, spec);
    }
  }
  if (!cardIds.length) return { cards: 0, moved: 0 };

  // Core = everything that is not an annotation card, across all steps.
  const boxes = [];
  const coreScene: Scene = { entities: {}, links: {}, flows: [] };
  for (const step of lesson.steps) {
    for (const [id, spec] of Object.entries(step.scene.entities)) {
      if (isCard(spec)) continue;
      coreScene.entities[id] = spec;
    }
  }
  for (const spec of Object.values(coreScene.entities)) boxes.push(entityBounds(spec));
  const core = boxes.length ? unionBounds(boxes) : { x0: -120, y0: -100, x1: 220, y1: 180 };

  // A right-hand annotation rail, starting just below the HUD.
  const railCenterX = core.x1 + 60 + 125;
  let cursorY = Math.max(core.y0 + 70, -160);
  const placed: { id: string; x: number; y: number }[] = [];
  for (const id of cardIds) {
    const spec = cardSpecs.get(id);
    if (!spec) continue;
    const h = cardHeight(spec);
    const cy = cursorY + h / 2;
    const g = unproject(railCenterX, cy);
    // snap to the 0.5 grid so routed links and the layout audit see clean axes
    placed.push({ id, x: Math.round(g.x * 2) / 2, y: Math.round(g.y * 2) / 2 });
    cursorY += h + 64; // generous rail spacing: the layout:lesson audit uses slightly larger visual rects
  }

  let moved = 0;
  for (const step of lesson.steps) {
    for (const p of placed) {
      const spec = step.scene.entities[p.id];
      if (!spec) continue;
      if (spec.x !== p.x || spec.y !== p.y) moved++;
      spec.x = p.x;
      spec.y = p.y;
      spec.lift = 0;
    }
  }
  await writeFile(file, `${JSON.stringify(lesson, null, 2)}\n`, 'utf8');
  return { cards: cardIds.length, moved };
}

async function main(): Promise<void> {
  const dirs = (await readdir(ROOT, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && (!only || d.name === only))
    .map((d) => d.name)
    .sort();
  let totalLessons = 0;
  let totalCards = 0;
  for (const slug of dirs) {
    const lessonDir = path.join(ROOT, slug, 'lessons');
    let files: string[] = [];
    try {
      files = (await readdir(lessonDir)).filter((f) => f.endsWith('.json')).sort();
    } catch {
      continue;
    }
    for (const file of files) {
      const result = await processLesson(path.join(lessonDir, file));
      if (result.cards) {
        totalLessons++;
        totalCards += result.cards;
        console.log(`${slug}/${file}: ${result.cards} cards → right rail`);
      }
    }
  }
  console.log(`\nDocked ${totalCards} cards across ${totalLessons} lessons.`);
}

void main();
