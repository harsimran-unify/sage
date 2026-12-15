import { LessonSchema, PracticeSchema, TopicSchema, type Lesson, type Practice, type Topic } from './schema';

const topicFiles = import.meta.glob('/content/topics/*/topic.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const lessonFiles = import.meta.glob('/content/topics/*/lessons/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const practiceFiles = import.meta.glob('/content/topics/*/practice/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

export interface TopicEntry {
  slug: string;
  topic: Topic;
  lessons: Lesson[];
  lessonById: Map<string, Lesson>;
  practice: Practice[];
}

const errors: string[] = [];

function fail(where: string, error: { issues: { path: PropertyKey[]; message: string }[] }) {
  for (const issue of error.issues) {
    const path = issue.path.length ? issue.path.join('.') : '(root)';
    errors.push(`${where} → ${path}: ${issue.message}`);
  }
}

function parseSlug(path: string, kind: 'topic' | 'lesson' | 'practice'): [string, string] {
  if (kind === 'topic') {
    const m = path.match(/\/content\/topics\/([^/]+)\/topic\.json$/);
    return m ? [m[1], 'topic'] : ['', ''];
  }
  const folder = kind === 'lesson' ? 'lessons' : 'practice';
  const m = path.match(new RegExp(`/content/topics/([^/]+)/${folder}/([^/]+)\\.json$`));
  if (!m) return ['', ''];
  return [m[1], m[2]];
}

const bySlug = new Map<string, TopicEntry>();

for (const [path, raw] of Object.entries(topicFiles)) {
  const [slug, file] = parseSlug(path, 'topic');
  const parsed = TopicSchema.safeParse(raw);
  if (!parsed.success) {
    fail(path, parsed.error);
    continue;
  }
  if (parsed.data.id !== slug || file !== 'topic') {
    errors.push(`${path}: topic id "${parsed.data.id}" must match folder "${slug}"`);
  }
  bySlug.set(slug, { slug, topic: parsed.data, lessons: [], lessonById: new Map(), practice: [] });
}

for (const [path, raw] of Object.entries(lessonFiles)) {
  const [slug] = parseSlug(path, 'lesson');
  const entry = bySlug.get(slug);
  if (!entry) {
    errors.push(`${path}: no topic.json for topic "${slug}"`);
    continue;
  }
  const parsed = LessonSchema.safeParse(raw);
  if (!parsed.success) {
    fail(path, parsed.error);
    continue;
  }
  entry.lessons.push(parsed.data);
}

for (const [path, raw] of Object.entries(practiceFiles)) {
  const [slug] = parseSlug(path, 'practice');
  const entry = bySlug.get(slug);
  if (!entry) {
    errors.push(`${path}: no topic.json for topic "${slug}"`);
    continue;
  }
  const parsed = PracticeSchema.safeParse(raw);
  if (!parsed.success) {
    fail(path, parsed.error);
    continue;
  }
  entry.practice.push(parsed.data);
}

for (const entry of bySlug.values()) {
  const ordered: Lesson[] = [];
  for (const mod of entry.topic.modules) {
    for (const lessonId of mod.lessons) {
      const lesson = entry.lessons.find((l) => l.id === lessonId);
      if (!lesson) {
        errors.push(`topic "${entry.slug}" module "${mod.id}": missing lesson file "${lessonId}.json"`);
        continue;
      }
      if (!ordered.includes(lesson)) ordered.push(lesson);
    }
  }
  for (const lesson of entry.lessons) {
    if (!entry.topic.modules.some((m) => m.lessons.includes(lesson.id))) {
      errors.push(`topic "${entry.slug}": lesson "${lesson.id}" is not listed in any module`);
    }
  }
  entry.lessons = ordered;
  entry.lessonById = new Map(ordered.map((l) => [l.id, l]));
  entry.practice.sort((a, b) => a.title.localeCompare(b.title));
}

export const topics = [...bySlug.values()]
  .filter((entry) => !entry.topic.hidden)
  .sort((a, b) => a.topic.title.localeCompare(b.topic.title));
export const contentErrors = errors;

export function getTopic(slug: string): TopicEntry | undefined {
  return bySlug.get(slug);
}

export function getLesson(topicSlug: string, lessonId: string): Lesson | undefined {
  return bySlug.get(topicSlug)?.lessonById.get(lessonId);
}

export function lessonIndex(topicSlug: string, lessonId: string): number {
  const entry = bySlug.get(topicSlug);
  if (!entry) return -1;
  return entry.lessons.findIndex((l) => l.id === lessonId);
}

export function getPractice(topicSlug: string, id: string): Practice | undefined {
  return bySlug.get(topicSlug)?.practice.find((p) => p.id === id);
}

export function topicProgress(topicSlug: string): { done: number; total: number } {
  // Imported lazily in UI; this helper avoids a circular dependency by reading storage directly.
  const entry = bySlug.get(topicSlug);
  const total = entry?.lessons.length ?? 0;
  if (!entry) return { done: 0, total };
  let ids: string[] = [];
  try {
    const raw = JSON.parse(localStorage.getItem(`sage:progress:${topicSlug}`) ?? '{}') as { done?: string[] };
    ids = Array.isArray(raw.done) ? raw.done : [];
  } catch {
    ids = [];
  }
  return { done: entry.lessons.filter((l) => ids.includes(l.id)).length, total };
}

export function assertContentValid(): void {
  if (errors.length) {
    throw new Error(`Content validation failed:\n\n${errors.join('\n')}`);
  }
  if (!topics.length) {
    throw new Error('No topics found under content/topics. Run `npm run new:topic <slug>` to create one.');
  }
}
