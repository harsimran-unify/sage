import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith('--'));
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  const v = i >= 0 ? args[i + 1] : undefined;
  return v && !v.startsWith('--') ? v : undefined;
};
const slug = (positional[0] ?? '').trim().toLowerCase();
if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error('Usage: npm run new:topic -- <slug> ["Title"] [territory] [accent] [icon] [--area id] [--motion domain]');
  console.error('  slug: lowercase-kebab-case');
  console.error('  territory: id from content/taxonomy.json (default general; unknown ids auto-provision — npm run validate will warn)');
  console.error('  --area: optional area id inside the territory (e.g. ai under technology)');
  console.error('  --motion: animation temperament: system-design | philosophy | language | general (default general)');
  process.exit(1);
}
const title = positional[1] ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const territory = positional[2] ?? 'general';
const accent = positional[3] ?? 'violet';
const icon = positional[4] ?? 'spark';
const area = flag('area');
const domain = flag('motion') ?? 'general';

const root = path.join(process.cwd(), 'content', 'topics', slug);
await mkdir(path.join(root, 'lessons'), { recursive: true });
await mkdir(path.join(root, 'practice'), { recursive: true });

const topic = {
  id: slug,
  title,
  subtitle: `A short, step-through course about ${title.toLowerCase()}.`,
  domain,
  territory,
  ...(area ? { area } : {}),
  accent,
  icon,
  modules: [{ id: 'start', title: 'Getting started', lessons: ['first-lesson'] }],
};

const lesson = {
  id: 'first-lesson',
  title: 'The first idea',
  summary: 'A five-step template: setup, problem, technique, insight, recap.',
  minutes: 8,
  level: 'beginner',
  metrics: [
    { key: 'pieces', label: 'Pieces', fmt: 'count' },
    { key: 'clarity', label: 'Clarity', fmt: 'pct' },
    { key: 'steps', label: 'Steps seen', fmt: 'count' },
  ],
  goals: [
    { text: 'Meet the one idea this lesson is about', step: 0 },
    { text: 'See what goes wrong without it', step: 1 },
    { text: 'Watch the technique fix it', step: 2 },
    { text: 'Say the takeaway in one sentence', step: 4 },
  ],
  steps: [
    {
      short: 'One idea',
      chapter: 'setup',
      title: 'Start with one idea',
      body: [
        'This is a template step. Replace this copy with the smallest true statement about your topic — the thing a reader should be able to repeat after one screen.',
        'The card on the right is a <span class="term">panel entity</span>. It is part of the scene, not a separate diagram.',
      ],
      callout: { kind: 'insight', text: 'One step should change one thing. The diagram is the sentence; the text annotates it.' },
      metrics: { pieces: 1, clarity: 40, steps: 1 },
      scene: {
        entities: {
          idea: {
            type: 'card',
            x: 0,
            y: 0,
            title: 'The idea',
            lines: ['Say it in one line.', 'Then show it happening.'],
            glyph: 'idea',
            color: 'sand',
          },
          label: { type: 'term', x: 0, y: 5, label: 'start here' },
        },
        links: {},
        flows: [],
      },
    },
    {
      short: 'The snag',
      chapter: 'problem',
      title: 'Introduce the snag',
      body: [
        'Every good explanation has a problem. Here it is one obstacle, placed next to the idea so the reader can see the friction.',
        'Keep the scene small: the obstacle, one link, and the card that names it.',
      ],
      callout: { kind: 'warn', text: 'A problem step should add tension, not a second lecture.' },
      changes: ['+ One obstacle', '~ Clarity 40% → 30%'],
      metrics: { pieces: 2, clarity: 30, steps: 2 },
      scene: {
        entities: {
          idea: { type: 'card', x: 0, y: 0, title: 'The idea', lines: ['Say it in one line.', 'Then show it happening.'], glyph: 'idea', color: 'sand' },
          snag: { type: 'block', x: 6, y: 2, label: 'Obstacle', glyph: 'bolt', color: 'red', tags: [{ text: 'in the way', tone: 'red' }] },
        },
        links: { s: { from: 'idea', to: 'snag', heads: 'end', label: 'friction' } },
        flows: [{ route: ['s'], rate: 0.8, bounce: true }],
      },
    },
    {
      short: 'The move',
      chapter: 'technique',
      title: 'Make the move',
      body: [
        'Now apply the technique. The obstacle stays; a zone and a labelled link show how the idea contains it.',
        'This is the step where the learner should be able to predict the next frame before it animates.',
      ],
      callout: { kind: 'tip', text: 'Use a <span class="term">zone</span> to group things that belong together without adding another box.' },
      changes: ['+ A zone around the idea', '~ Clarity 30% → 75%'],
      metrics: { pieces: 3, clarity: 75, steps: 3 },
      scene: {
        entities: {
          scope: { type: 'zone', x: 2, y: 0, w: 300, h: 180, label: 'the technique', color: 'green' },
          idea: { type: 'card', x: 0, y: 0, title: 'The idea', lines: ['Say it in one line.', 'Then show it happening.'], glyph: 'idea', color: 'sand' },
          snag: { type: 'block', x: 6, y: 2, label: 'Obstacle', glyph: 'bolt', color: 'red' },
        },
        links: { s: { from: 'idea', to: 'snag', heads: 'end', label: 'handled', style: 'dashed' } },
        flows: [{ route: ['s'], rate: 0.6 }],
      },
    },
    {
      short: 'The takeaway',
      chapter: 'insight',
      title: 'Name the takeaway',
      body: [
        'Pull back. Name the pattern in one sentence and attach it to something the reader already knows.',
        'This step should feel like a small click: the same scene, but now it means something.',
      ],
      callout: { kind: 'insight', text: 'If you cannot say the takeaway in one line, the lesson is not finished yet.' },
      changes: ['+ One takeaway card', '~ Clarity 75% → 95%'],
      metrics: { pieces: 4, clarity: 95, steps: 4 },
      scene: {
        entities: {
          scope: { type: 'zone', x: 2, y: 0, w: 300, h: 180, label: 'the technique', color: 'green' },
          idea: { type: 'card', x: 0, y: 0, title: 'The pattern', lines: ['One idea.', 'One move.', 'One takeaway.'], glyph: 'spark', color: 'green' },
          takeaway: { type: 'quote', x: 0, y: 7, lines: ['Every step changes one thing.'], sub: 'the template rule' },
        },
        links: { s: { from: 'idea', to: 'takeaway', heads: 'end', style: 'dashed' } },
        flows: [],
      },
    },
    {
      short: 'Recap',
      chapter: 'recap',
      title: 'Recap',
      body: [
        'End every lesson with a settled summary: what the reader saw, and what to carry into the next lesson.',
        'The recap is a designed step, not an afterthought. Keep the scene quiet and let the words do the work.',
      ],
      callout: { kind: 'next', text: 'Coming up: the next lesson takes this template and adds a second kind of move.' },
      metrics: { pieces: 4, clarity: 100, steps: 5 },
      scene: {
        entities: {
          idea: { type: 'card', x: 0, y: 0, title: 'The lesson', lines: ['Idea → snag → move → takeaway.', 'One screen each.'], glyph: 'check', color: 'green' },
        },
        links: {},
        flows: [],
      },
    },
  ],
};

const practice = {
  id: 'check',
  kind: 'quiz',
  title: 'Quick check',
  blurb: 'Two questions on the template.',
  module: 'start',
  minutes: 2,
  questions: [
    {
      q: 'What should each step change?',
      options: ['One thing', 'Everything at once', 'Only the text'],
      answer: 0,
      why: 'The scene delta should be small enough to see in one glance.',
      see: 'first-lesson/3',
    },
    {
      q: 'Which chapter closes every lesson?',
      options: ['problem', 'recap', 'setup'],
      answer: 1,
      why: 'Every lesson ends on a settled recap step.',
      see: 'first-lesson/5',
    },
  ],
};

await writeFile(path.join(root, 'topic.json'), `${JSON.stringify(topic, null, 2)}\n`, 'utf8');
await writeFile(path.join(root, 'lessons', 'first-lesson.json'), `${JSON.stringify(lesson, null, 2)}\n`, 'utf8');
await writeFile(path.join(root, 'practice', 'check.json'), `${JSON.stringify(practice, null, 2)}\n`, 'utf8');

console.log(`Created content/topics/${slug}/`);
console.log('  topic.json');
console.log('  lessons/first-lesson.json  (5-step template)');
console.log('  practice/check.json       (2-question template)');
console.log('\nNext:');
console.log(`  1. Replace the copy and scenes in content/topics/${slug}/lessons/.`);
console.log('  2. npm run validate');
console.log('  3. npm run map:build');
console.log('  4. npm run dev');
