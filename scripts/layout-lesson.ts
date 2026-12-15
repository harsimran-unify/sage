import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { LessonSchema, type Scene } from '../src/content/schema';
import { solveLesson, type LessonLayout } from './layout-core';

/**
 * Strategic scene layout for lessons.
 *
 *   npm run layout:lesson                    dry-run report for every topic
 *   npm run layout:lesson -- <slug>          dry-run for one topic
 *   npm run layout:lesson -- <slug> <lesson> dry-run for one lesson
 *   npm run layout:lesson -- ... --write     apply (backs up to .animation-audit/layout-backup/)
 *
 * Each step is laid out for its own content only: even spacing, no reserved
 * holes, linked pairs nudged onto shared grid axes. When a step adds or
 * removes entities the solver reflows the minimum set of existing entities in
 * that step, and the engine animates the moves — making space is part of the
 * step's motion. Cards/panels/quotes are left to `layout:cards`; docked
 * entities are never touched.
 */

const ROOT = path.join(process.cwd(), 'content', 'topics');
const BACKUP = path.join(process.cwd(), '.animation-audit', 'layout-backup');
const args = process.argv.slice(2);
const write = args.includes('--write');
const positional = args.filter((a) => !a.startsWith('-'));
const slugFilter = positional[0] ?? null;
const lessonFilter = positional[1] ?? null;

function fmtMoves(moves: { id: string; dx: number; dy: number }[]): string {
  return moves
    .slice(0, 6)
    .map((m) => `${m.id} ${m.dx > 0 ? '+' : ''}${m.dx},${m.dy > 0 ? '+' : ''}${m.dy}`)
    .join('  ') + (moves.length > 6 ? ` …+${moves.length - 6} more` : '');
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

async function processLesson(slug: string, file: string): Promise<{ changed: boolean; moved: number }> {
  const filePath = path.join(ROOT, slug, 'lessons', file);
  const raw = await readFile(filePath, 'utf8');
  const parsed = LessonSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    console.log(`! ${slug}/${file}: schema errors, skipping (run validate)`);
    return { changed: false, moved: 0 };
  }
  const lesson = parsed.data;
  const scenes: Scene[] = lesson.steps.map((s) => s.scene);
  const layout: LessonLayout = solveLesson(scenes);

  // "Would change" means the solved positions differ from what the file holds —
  // this is what makes re-running on already-laid-out content a no-op.
  // Off-grid coordinates (legacy fractions, rail rounding) also count: the
  // solver snaps everything it writes, so one apply normalizes them.
  let fileChanged = false;
  layout.steps.forEach((s, i) => {
    const solution = new Map(s.positions.map((p) => [p.id, p]));
    for (const [id, spec] of Object.entries(lesson.steps[i].scene.entities)) {
      const p = solution.get(id);
      if (p && (p.x !== spec.x || p.y !== spec.y)) fileChanged = true;
      if (!p && (Math.abs(spec.x * 2) % 1 > 1e-6 || Math.abs(spec.y * 2) % 1 > 1e-6)) fileChanged = true; // docked: snap-only
    }
  });

  const changed = fileChanged;
  console.log(`\n## ${slug} / ${lesson.id} — ${lesson.steps.length} steps${changed ? '' : '  (already clean)'}`);
  layout.steps.forEach((s, i) => {
    const chapter = lesson.steps[i].chapter.padEnd(9);
    if (!s.moved.length && !s.aligned.length && !s.warnings.length) {
      console.log(`  ${String(i + 1).padStart(2)} ${chapter} no changes`);
      return;
    }
    const parts = [
      `fill ${pct(s.before.fill)}→${pct(s.after.fill)}`,
      `gap ${s.before.minGap}..${s.before.maxGap}→${s.after.minGap}..${s.after.maxGap}`,
    ];
    if (s.moved.length) parts.push(`moved ${s.moved.length} [${fmtMoves(s.moved)}]`);
    if (s.aligned.length) parts.push(`aligned ${s.aligned.map((a) => `${a.link}(${a.movedId}.${a.axis})`).join(' ')}`);
    const alignable = s.before.offAxis.filter((o) => o.fix && o.fix.units <= 1.6);
    if (alignable.length) parts.push(`alignable: ${alignable.map((o) => `${o.id}→${o.fix!.id}.${o.fix!.axis}(~${o.fix!.units}u)`).join(' ')}`);
    if (s.after.overlaps.length) parts.push(`OVERLAP ${s.after.overlaps.map((o) => `${o.a}/${o.b}`).join(' ')}`);
    if (s.after.strays.length) parts.push(`still stray: ${s.after.strays.map((x) => x.id).join(', ')}`);
    console.log(`  ${String(i + 1).padStart(2)} ${chapter} ${parts.join('  ')}`);
    for (const w of s.warnings) console.log(`     ! ${w}`);
  });

  if (write && changed) {
    // Back up the ORIGINAL bytes before mutating anything — a backup of the
    // new state would defeat its only purpose.
    const backupDir = path.join(BACKUP, slug);
    await mkdir(backupDir, { recursive: true });
    await writeFile(path.join(backupDir, file), raw, 'utf8');
    const half = (v: number) => Math.round(v * 2) / 2;
    for (const [i, step] of lesson.steps.entries()) {
      const solution = new Map(layout.steps[i].positions.map((p) => [p.id, p]));
      for (const [id, spec] of Object.entries(step.scene.entities)) {
        const p = solution.get(id);
        if (!p) {
          // docked entities are never re-laid-out; just normalize their grid
          spec.x = half(spec.x);
          spec.y = half(spec.y);
          continue;
        }
        spec.x = p.x;
        spec.y = p.y;
      }
    }
    await writeFile(filePath, `${JSON.stringify(lesson, null, 2)}\n`, 'utf8');
    console.log(`  → written (original backed up at .animation-audit/layout-backup/${slug}/${file})`);
  }
  return { changed, moved: layout.totalMoved };
}

async function main(): Promise<void> {
  const dirs = (await readdir(ROOT, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && (!slugFilter || d.name === slugFilter))
    .map((d) => d.name)
    .sort();
  if (!dirs.length) {
    console.error(`No topic folder named "${slugFilter}".`);
    process.exit(1);
  }
  let touchedLessons = 0;
  let totalMoved = 0;
  for (const slug of dirs) {
    const lessonDir = path.join(ROOT, slug, 'lessons');
    const files = (await readdir(lessonDir)).filter((f) => f.endsWith('.json')).sort();
    for (const file of files) {
      if (lessonFilter && !file.startsWith(lessonFilter)) continue;
      const result = await processLesson(slug, file);
      if (result.changed) touchedLessons++;
      totalMoved += result.moved;
    }
  }
  console.log(
    `\n${write ? 'Applied' : 'Dry run'} — ${touchedLessons} lesson(s) would change. Re-run with --write to apply.${write ? ' Backups in .animation-audit/layout-backup/.' : ''}`,
  );
}

void main();
