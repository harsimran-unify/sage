import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { LessonSchema, TopicSchema, type Entity } from '../src/content/schema';

const ROOT = path.join(process.cwd(), 'content', 'topics');
const only = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : null;
const dirs = (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory() && (!only || d.name === only)).map((d) => d.name).sort();

/** Deep equality for entity content fields (tags, values, lines, …). */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ak = Object.keys(a).sort();
    const bk = Object.keys(b).sort();
    if (ak.length !== bk.length || ak.some((k, i) => k !== bk[i])) return false;
    const ao = a as Record<string, unknown>;
    const bo = b as Record<string, unknown>;
    return ak.every((k) => sameValue(ao[k], bo[k]));
  }
  return false;
}

/**
 * Explicit change detection for the "~" column: has this entity's drawn
 * content changed since the previous step? Everything the renderer shows is
 * compared field by field (deep for tags/values/lines), including passthrough
 * extras; x/y are excluded because movement has its own "mv" column. Replaces
 * the old JSON.stringify-of-spread check — same semantics, but robust to key
 * order and serialization quirks.
 */
function equalEntity(a: Entity, b: Entity): boolean {
  const ao = a as unknown as Record<string, unknown>;
  const bo = b as unknown as Record<string, unknown>;
  const ka = Object.keys(ao).filter((k) => k !== 'x' && k !== 'y');
  const kb = Object.keys(bo).filter((k) => k !== 'x' && k !== 'y');
  if (ka.length !== kb.length) return false;
  const present = new Set(kb);
  return ka.every((k) => present.has(k) && sameValue(ao[k], bo[k]));
}

let flagged = 0;
for (const slug of dirs) {
  const dir = path.join(ROOT, slug);
  try {
    const topic = TopicSchema.parse(JSON.parse(await readFile(path.join(dir, 'topic.json'), 'utf8')));
    const lessonDir = path.join(dir, 'lessons');
    const files = (await readdir(lessonDir)).filter((f) => f.endsWith('.json')).sort();
    console.log(`\n## ${topic.title} (${slug})`);
    for (const file of files) {
      const lesson = LessonSchema.parse(JSON.parse(await readFile(path.join(lessonDir, file), 'utf8')));
      console.log(`\n${lesson.title} — ${lesson.steps.length} steps, ${lesson.minutes} min`);
      let prev: Record<string, Entity> | null = null;
      for (const [i, step] of lesson.steps.entries()) {
        const entities = step.scene.entities;
        const ids = Object.keys(entities);
        const prevIds = prev ? Object.keys(prev) : [];
        const added = ids.filter((id) => !prevIds.includes(id));
        const removed = prevIds.filter((id) => !ids.includes(id));
        const changed = ids.filter((id) => {
          if (!prev || !ids.includes(id) || !prev[id]) return false;
          // positions are covered by the mv column — compare content only
          return !equalEntity(prev[id], entities[id]);
        });
        const prevStep = prev; // closure alias: prev is reassigned below
        const moved = prevStep
          ? ids.filter((id) => {
              const p = prevStep[id];
              const e = entities[id];
              return p && (p.x !== e.x || p.y !== e.y);
            })
          : [];
        const cards = Object.values(entities).filter((e) => e.type === 'card' || e.type === 'panel' || e.type === 'quote').length;
        const trafficDefault = topic.domain === 'system-design' && ['problem', 'solution', 'technique'].includes(step.chapter);
        const flags: string[] = [];
        if (added.length + changed.length > 3) flags.push('busy');
        if (cards > 2) flags.push('cards');
        if ((step.scene.flows?.length ?? 0) > 2) flags.push('many-flows');
        if (flags.length) flagged++;
        const focus = [...new Set([...added, ...changed])].slice(0, 5).join(', ') || '—';
        const traffic = step.motion?.quiet ? 'quiet' : step.motion?.traffic === true ? 'traffic (forced)' : trafficDefault ? 'traffic' : 'quiet';
        console.log(
          `${String(i + 1).padStart(2)} ${step.chapter.padEnd(9)} ${step.short.padEnd(18)} +${String(added.length).padStart(2)} ~${String(changed.length).padStart(2)} -${String(removed.length).padStart(2)} mv:${String(moved.length).padStart(2)}  cards:${cards}  ${traffic.padEnd(9)}  focus: ${focus}${flags.length ? `  FLAG:${flags.join(',')}` : ''}`,
        );
        prev = entities;
      }
    }
  } catch (error) {
    console.log(`! ${slug}: ${String(error)}`);
  }
}
console.log(`\nFlagged steps: ${flagged}. Flags mean “busy” (>3 changes), “cards” (>2 cards) or “many-flows” (>2 flows); review those transitions.`);
