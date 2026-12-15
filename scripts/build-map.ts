import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { layoutDisciplines } from '../src/atlas/layout';
import type { TopicEntry } from '../src/content/registry';
import { LessonSchema, TopicSchema } from '../src/content/schema';

const ROOT = path.join(process.cwd(), 'content', 'topics');
const OUT = path.join(process.cwd(), 'content', 'atlas.json');
const W = 1600;
const H = 900;

const dirs = (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const entries: TopicEntry[] = [];

for (const slug of dirs) {
  const dir = path.join(ROOT, slug);
  try {
    const topic = TopicSchema.parse(JSON.parse(await readFile(path.join(dir, 'topic.json'), 'utf8')));
    if (topic.hidden) continue;
    const lessonDir = path.join(dir, 'lessons');
    const files = (await readdir(lessonDir)).filter((f) => f.endsWith('.json'));
    const lessons = [];
    for (const file of files) {
      const parsed = LessonSchema.safeParse(JSON.parse(await readFile(path.join(lessonDir, file), 'utf8')));
      if (parsed.success) lessons.push(parsed.data);
    }
    entries.push({ slug, topic, lessons, lessonById: new Map(), practice: [] });
  } catch (e) {
    console.log(`! skipping ${slug}: ${String(e)}`);
  }
}

const disciplines = layoutDisciplines(entries, W, H);
const output = {
  width: W,
  height: H,
  disciplines: disciplines.map((d) => ({
    key: d.key,
    title: d.discipline.title,
    x: Number((d.cx / W).toFixed(5)),
    y: Number((d.cy / H).toFixed(5)),
    r: Number(d.r.toFixed(2)),
    seed: d.seed,
    color: d.color,
    topics: d.topics.map((t) => ({
      id: t.entry.slug,
      x: Number((t.cx / W).toFixed(5)),
      y: Number((t.cy / H).toFixed(5)),
      r: Number(t.r.toFixed(2)),
      seed: t.seed,
      color: t.color,
    })),
  })),
};
await writeFile(OUT, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`Wrote ${OUT} with ${disciplines.length} disciplines:`);
for (const d of disciplines) {
  console.log(`  ${d.discipline.title.padEnd(14)} ${Math.round(d.cx)},${Math.round(d.cy)} r=${Math.round(d.r)} → ${d.topics.map((t) => t.entry.slug).join(', ')}`);
}
