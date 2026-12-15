import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { LessonSchema, TopicSchema } from '../src/content/schema';

const ROOT = path.join(process.cwd(), 'content', 'topics');

async function exists(p: string): Promise<boolean> {
  try { await stat(p); return true; } catch { return false; }
}

function words(text: string): number {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
}

interface Row {
  topic: string;
  lesson: string;
  steps: number;
  body: number;
  callout: number;
  entities: number;
  maxEntities: number;
}

const rows: Row[] = [];
const chapters: Record<string, number> = {};

for (const slug of (await exists(ROOT) ? (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [])) {
  const dir = path.join(ROOT, slug);
  const topicRaw = JSON.parse(await readFile(path.join(dir, 'topic.json'), 'utf8'));
  const topic = TopicSchema.safeParse(topicRaw);
  if (!topic.success) {
    console.log(`! ${slug}: topic.json invalid`);
    continue;
  }
  const lessonDir = path.join(dir, 'lessons');
  if (!(await exists(lessonDir))) continue;
  for (const file of (await readdir(lessonDir)).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = LessonSchema.safeParse(JSON.parse(await readFile(path.join(lessonDir, file), 'utf8')));
    if (!parsed.success) {
      console.log(`! ${slug}/${file}: invalid`);
      continue;
    }
    const lesson = parsed.data;
    let body = 0;
    let callout = 0;
    let entities = 0;
    let maxEntities = 0;
    for (const step of lesson.steps) {
      chapters[step.chapter] = (chapters[step.chapter] ?? 0) + 1;
      body += step.body.reduce((n, p) => n + words(p), 0);
      callout += step.callout ? words(step.callout.text) : 0;
      const count = Object.keys(step.scene.entities).length;
      entities += count;
      maxEntities = Math.max(maxEntities, count);
    }
    rows.push({ topic: slug, lesson: lesson.id, steps: lesson.steps.length, body, callout, entities, maxEntities });
  }
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
console.log('topic'.padEnd(18), 'lesson'.padEnd(28), 'steps', 'body', 'aside', 'ent/step');
for (const r of rows) {
  console.log(r.topic.padEnd(18), r.lesson.padEnd(28), String(r.steps).padStart(5), String(r.body).padStart(5), String(r.callout).padStart(5), (r.entities / r.steps).toFixed(1).padStart(8));
}
const totalSteps = rows.reduce((n, r) => n + r.steps, 0);
const totalBody = rows.reduce((n, r) => n + r.body, 0);
const totalCallout = rows.reduce((n, r) => n + r.callout, 0);
console.log('\n— totals —');
console.log('lessons:', rows.length, 'steps:', totalSteps);
console.log('words:', totalBody + totalCallout, `(body ${totalBody} + aside ${totalCallout})`);
console.log('avg steps/lesson:', avg(rows.map((r) => r.steps)).toFixed(2));
console.log('avg body words/step:', (totalBody / Math.max(1, totalSteps)).toFixed(1));
console.log('avg aside words/step:', (totalCallout / Math.max(1, totalSteps)).toFixed(1));
console.log('avg entities/step:', avg(rows.map((r) => r.entities / r.steps)).toFixed(2));
console.log('chapter mix:', chapters);
