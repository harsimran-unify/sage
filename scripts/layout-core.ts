import type { Entity, Scene } from '../src/content/schema';
import { project } from '../src/engine/iso';
import { textWidth } from '../src/engine/entities';

/**
 * Strategic placement for lesson scenes.
 *
 * Each step's scene is laid out for its OWN content only — no gaps are ever
 * reserved for future nodes. When a step adds or removes entities, the solver
 * keeps every layout compact and evenly spaced and moves the minimum set of
 * existing entities to make room in that step; the engine animates those moves,
 * so "making space" is part of the step's motion instead of a pre-arranged hole.
 *
 * The solver is deterministic (stable iteration order, no randomness), so
 * re-running it on unchanged content is a no-op.
 *
 * Keep visualHalfExtents in sync with renderEntity() in src/engine/entities.ts —
 * it mirrors the drawn extents (iso box + tags above + label/sub below).
 */

export const GAP_MIN = 20; // px: visual rects must clear by this much (hard constraint)
export const GAP_TARGET = 64; // px: comfortable neighbor distance
export const GAP_MAX = 150; // px: attract-band edge for active neighbors (cosmetic even spacing)
export const STRAY_MAX = GAP_MAX * 2; // px: nearest body beyond this = genuinely stranded (freeze/validate/cap-stretch)
export const FILL_WARN = 0.42; // warn when entity area covers less of the frame than this
export const FILL_ERROR_SPARSE = 0.25; // validate warns (and the solver compacts) below this fill with 3+ bodies
export const MOVE_WARN = 8; // grid units: reflow displacement that gets flagged for review
export const SNAP = 0.5; // grid snap resolution

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Placed {
  id: string;
  x: number;
  y: number;
}

export const isCard = (e: Entity): boolean => e.type === 'panel' || e.type === 'card' || e.type === 'quote';
export const isZone = (e: Entity): boolean => e.type === 'zone';
/** Annotation cards are positioned by `layout:cards`; zones are background frames. */
export const isPinned = (e: Entity): boolean => isCard(e) || isZone(e);

function wrappedLines(spec: Entity): number {
  const max = spec.type === 'quote' ? 36 : 38;
  const raw = spec.lines ?? [];
  let n = 0;
  for (const line of raw) n += Math.max(1, Math.ceil(line.length / max));
  return Math.max(1, n);
}

function labelLines(spec: Entity): string[] {
  if (spec.label == null) return [];
  return Array.isArray(spec.label) ? spec.label : [spec.label];
}

/** Half-width of the widest label pill drawn by labelBlock (rect = textWidth(line,12)+18). */
function labelPillHalf(spec: Entity): number {
  const lines = labelLines(spec);
  if (!lines.length) return 0;
  return (Math.max(...lines.map((l) => textWidth(l, 12))) + 18) / 2;
}

/** Bottom edge (px below anchor) of the label block: last pill edge or sub baseline. */
function labelBottom(spec: Entity, y0: number): number {
  const lines = labelLines(spec);
  if (!lines.length) return spec.sub ? y0 + 14 : -Infinity;
  const cursor = y0 + (lines.length - 1) * 24; // last pill center
  return spec.sub ? cursor + 14 : cursor + 10;
}

function tagsRowHalf(spec: Entity): number {
  if (!spec.tags?.length) return 0;
  const total = spec.tags.reduce((s, t) => s + textWidth(t.text, 9.5) + 15, 0) + 6 * (spec.tags.length - 1);
  return total / 2;
}

/**
 * Drawn half-extents relative to the anchor center, mirroring what
 * renderEntity actually paints: the body plus label pills, tag rows, captions
 * and subs — all measured with the same textWidth math the renderer uses.
 */
function visualHalfExtents(spec: Entity): { hw: number; top: number; bottom: number } {
  switch (spec.type) {
    case 'block': {
      // isoBox(78,44,17): body top -44, shadow to 35 / rx 42; tags at -80; label at 40
      return {
        hw: Math.max(42, labelPillHalf(spec), tagsRowHalf(spec)),
        top: Math.max(44, spec.tags?.length ? 90.5 : 44),
        bottom: Math.max(35, labelBottom(spec, 40)),
      };
    }
    case 'server': {
      // isoBox(72,42,16): body top -42, shadow to 35 / rx 42; tags at -76; label at 38
      return {
        hw: Math.max(42, labelPillHalf(spec), tagsRowHalf(spec)),
        top: Math.max(42, spec.tags?.length ? 86.5 : 42),
        bottom: Math.max(35, labelBottom(spec, 38)),
      };
    }
    case 'db': {
      // ellipses ±28, shadow rx31 / to 38; tags at -56; label at 48
      return {
        hw: Math.max(31, labelPillHalf(spec), tagsRowHalf(spec)),
        top: Math.max(38, spec.tags?.length ? 66.5 : 38),
        bottom: Math.max(38, labelBottom(spec, 48)),
      };
    }
    case 'queue': {
      // rect ±43, y -23..29, shadow rx47 / to 44; tags at -32; label at 47
      return {
        hw: Math.max(47, labelPillHalf(spec), tagsRowHalf(spec)),
        top: Math.max(23, spec.tags?.length ? 42.5 : 23),
        bottom: Math.max(44, labelBottom(spec, 47)),
      };
    }
    case 'people': {
      // persons ±43, shadow rx61 / to 34; tags at -34; pill at 38 (count) and label at 58/44
      const withCount = spec.count != null;
      return {
        hw: Math.max(61, labelPillHalf(spec), tagsRowHalf(spec)),
        top: Math.max(17.2, spec.tags?.length ? 44.5 : 17.2),
        bottom: Math.max(withCount ? 47.5 : 34, labelBottom(spec, withCount ? 58 : 44)),
      };
    }
    case 'device': {
      // screen ±38, keyboard ±47 / to 23, shadow rx49 / to 31; tags at -50; label at 46
      return {
        hw: Math.max(49, labelPillHalf(spec), tagsRowHalf(spec)),
        top: Math.max(38, spec.tags?.length ? 60.5 : 38),
        bottom: Math.max(31, labelBottom(spec, 46)),
      };
    }
    case 'term': {
      const text = Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '');
      return { hw: (textWidth(text, 11) + 14) / 2, top: 10, bottom: 10 };
    }
    case 'timeline': {
      // dots at ±(n-1)*46, item text (8.8) below, caption (9.5) bare at -14
      const n = spec.items?.length ?? 4;
      const caption = Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '');
      const items = spec.items ?? [];
      let hw = Math.max(60, (n - 1) * 46) + 5;
      for (let i = 0; i < items.length; i++) {
        const x = (i - (n - 1) / 2) * 46;
        hw = Math.max(hw, Math.abs(x) + textWidth(items[i], 8.8) / 2);
      }
      if (caption) hw = Math.max(hw, textWidth(caption, 9.5) / 2);
      return { hw, top: caption ? 21 : 5, bottom: 23 };
    }
    case 'tree': {
      // node pills ±(n-1)*23 rows (±10 tall), caption (9) below at (n*46)/2+12
      const n = spec.nodes?.length ?? 3;
      const nodeHalf = Math.max(...(spec.nodes ?? ['']).map((s) => (textWidth(s, 10) + 22) / 2));
      const caption = Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '');
      const rows = (n - 1) * 23;
      return {
        hw: Math.max(nodeHalf, caption ? textWidth(caption, 9) / 2 : 0),
        top: rows + 10,
        bottom: Math.max(rows + 10, caption ? (n * 46) / 2 + 16 : rows + 10),
      };
    }
    case 'ring': {
      const r = (spec.r ?? 6) * 14;
      return { hw: r + 13, top: r + 9, bottom: Math.max(r + 9, labelBottom(spec, r + 26)) };
    }
    case 'stack': {
      // diamonds to -42 top, ±36 wide, shadow to 13; label at 34
      return { hw: Math.max(36, labelPillHalf(spec)), top: -42, bottom: Math.max(13, labelBottom(spec, 34)) };
    }
    case 'panel':
    case 'card': {
      const h = 42 + wrappedLines(spec) * 16 + 12;
      return { hw: Math.max(131, tagsRowHalf(spec)), top: Math.max(h / 2 + 6, 26), bottom: h / 2 + 8 };
    }
    case 'quote': {
      const h = 44 + wrappedLines(spec) * 18;
      return { hw: 131, top: h / 2 + 6, bottom: h / 2 + 8 };
    }
    case 'zone': {
      const w = spec.w ?? 220;
      const label = Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '');
      const right = -w / 2 + 12 + (label ? label.length * (9.5 * 0.62 + 0.8) : 0);
      return { hw: Math.max(w / 2, right), top: (spec.h ?? 140) / 2, bottom: (spec.h ?? 140) / 2 };
    }
    case 'node':
    default: {
      // circle r27, shadow rx31 / to 38; label at 46 (no tags drawn)
      return { hw: Math.max(31, labelPillHalf(spec)), top: 27, bottom: Math.max(38, labelBottom(spec, 46)) };
    }
  }
}

/** Screen-space rect covering everything renderEntity draws for this spec. */
export function visualRect(spec: Entity): Rect {
  const p = project(spec.x, spec.y, spec.lift ?? 0);
  const { hw, top, bottom } = visualHalfExtents(spec);
  return { x0: p.x - hw, y0: p.y - top, x1: p.x + hw, y1: p.y + bottom };
}

/**
 * Screen distance between two rects' facing edges. Negative when they overlap
 * (the value is the penetration depth along the shallower axis).
 */
export function rectGap(a: Rect, b: Rect): number {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (ox <= 0 || oy <= 0) {
    const dx = Math.max(0, Math.max(a.x0 - b.x1, b.x0 - a.x1));
    const dy = Math.max(0, Math.max(a.y0 - b.y1, b.y0 - a.y1));
    return Math.hypot(dx, dy);
  }
  return -Math.min(ox, oy);
}

function centerOf(r: Rect): { x: number; y: number } {
  return { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
}

function contains(r: Rect, p: { x: number; y: number }, shrink = 10): boolean {
  return p.x > r.x0 + shrink && p.x < r.x1 - shrink && p.y > r.y0 + shrink && p.y < r.y1 - shrink;
}

export interface PairIssue {
  a: string;
  b: string;
  gap: number;
}

export interface OffAxisLink {
  id: string;
  from: string;
  to: string;
  /** Cheapest single-entity move that would put the pair on a shared grid axis. */
  fix: { id: string; axis: 'x' | 'y'; units: number } | null;
}

export interface LabelPill {
  /** Link id. */
  id: string;
  /** Pill center in screen px. */
  x: number;
  y: number;
  /** Half-extents of the pill rect (hw = label.length * 6.8 + 16 over 2, hh = 21/2). */
  hw: number;
  hh: number;
}

export interface SceneAudit {
  fill: number;
  /** Hull fill of the diagram bodies alone (no label pills) — the label-free
   *  series the solver compares so its revert decisions never see pills. */
  bodyFill: number;
  minGap: number;
  maxGap: number;
  /** Non-docked, non-zone, non-card entity count (the diagram bodies). */
  bodies: number;
  overlaps: PairIssue[];
  strays: { id: string; gap: number }[];
  offAxis: OffAxisLink[];
  /** Screen rects of rendered link-label pills (detection only — the solver
   *  never moves anything because of them; validate flags overlaps and their
   *  area counts toward fill). */
  labelPills: LabelPill[];
}

/** Static quality metrics for one step's scene (excluding docked entities).
 *  Cards/zones are checked for overlaps but excluded from fill/stray metrics —
 *  they are annotations, placed by layout:cards, not diagram bodies. */
export function auditScene(scene: Scene): SceneAudit {
  const ents = Object.entries(scene.entities ?? {}).filter(([, e]) => !e.dock) as [string, Entity][];
  const rects = new Map<string, Rect>();
  for (const [id, spec] of ents) rects.set(id, visualRect(spec));
  const bodies = ents.filter(([, e]) => !isZone(e));
  const cardsAndZones = ents.filter(([, e]) => isPinned(e));

  const overlaps: PairIssue[] = [];
  const gaps: number[] = [];
  const nearest = new Map<string, number>();
  const bodyNearest = new Map<string, number>(); // strays measure against diagram bodies only —
  const bodyOnly = bodies.filter(([, e]) => !isCard(e)); // cards are annotations and can't be attraction targets
  for (let a = 0; a < bodies.length; a++) {
    for (let b = a + 1; b < bodies.length; b++) {
      const [ida] = bodies[a];
      const [idb] = bodies[b];
      const gap = rectGap(rects.get(ida)!, rects.get(idb)!);
      if (gap < 0) overlaps.push({ a: ida, b: idb, gap });
      gaps.push(gap);
      nearest.set(ida, Math.min(nearest.get(ida) ?? Infinity, gap));
      nearest.set(idb, Math.min(nearest.get(idb) ?? Infinity, gap));
    }
  }
  for (let a = 0; a < bodyOnly.length; a++) {
    for (let b = a + 1; b < bodyOnly.length; b++) {
      const [ida] = bodyOnly[a];
      const [idb] = bodyOnly[b];
      const gap = rectGap(rects.get(ida)!, rects.get(idb)!);
      bodyNearest.set(ida, Math.min(bodyNearest.get(ida) ?? Infinity, gap));
      bodyNearest.set(idb, Math.min(bodyNearest.get(idb) ?? Infinity, gap));
    }
  }

  const strays = bodies
    .filter(([id, e]) => !isPinned(e) && bodyOnly.length > 1 && (bodyNearest.get(id) ?? Infinity) > STRAY_MAX)
    .map(([id]) => ({ id, gap: Math.round(nearest.get(id) ?? 0) }));

  // Link labels paint ~len*6.8+16 × 21px pills along the straight endpoint
  // line (scene.ts link rendering; labelAt scales along it, default midpoint).
  // Mirrors the drawn footprint the audit metrics used to miss. Links whose
  // endpoints are docked or missing are skipped — the renderer skips those too.
  const labelPills: LabelPill[] = [];
  for (const [id, link] of Object.entries(scene.links ?? {})) {
    if (!link.label) continue;
    const from = ents.find(([eid]) => eid === link.from);
    const to = ents.find(([eid]) => eid === link.to);
    if (!from || !to) continue;
    const fp = project(from[1].x, from[1].y, from[1].lift ?? 0);
    const tp = project(to[1].x, to[1].y, to[1].lift ?? 0);
    const t = link.labelAt ?? 0.5;
    labelPills.push({
      id,
      x: fp.x + (tp.x - fp.x) * t,
      y: fp.y + (tp.y - fp.y) * t,
      hw: (link.label.length * 6.8 + 16) / 2,
      hh: 21 / 2,
    });
  }

  // Hull fill: drawn diagram-body area over the bounding box of the bodies.
  // `fill` adds link-label pill area on top (labels are drawn ink and belong
  // in the reported metric); `bodyFill` stays bodies-only for the solver.
  const all = bodies.filter(([, e]) => !isCard(e)).map(([id]) => rects.get(id)!);
  let fill = 1;
  let bodyFill = 1;
  if (all.length > 1) {
    const x0 = Math.min(...all.map((r) => r.x0));
    const x1 = Math.max(...all.map((r) => r.x1));
    const y0 = Math.min(...all.map((r) => r.y0));
    const y1 = Math.max(...all.map((r) => r.y1));
    const box = (x1 - x0) * (y1 - y0);
    const bodyArea = all.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    const pillArea = labelPills.reduce((s, p) => s + 4 * p.hw * p.hh, 0);
    if (box > 0) {
      bodyFill = Math.min(1, bodyArea / box);
      fill = Math.min(1, (bodyArea + pillArea) / box);
    }
  }

  const offAxis: OffAxisLink[] = [];
  for (const [id, link] of Object.entries(scene.links ?? {})) {
    const from = ents.find(([eid]) => eid === link.from);
    const to = ents.find(([eid]) => eid === link.to);
    if (!from || !to) continue;
    if ((link.via?.length ?? 0) > 0) continue;
    const [, fe] = from;
    const [, te] = to;
    if (fe.x === te.x || fe.y === te.y) continue;
    offAxis.push({ id, from: link.from, to: link.to, fix: cheapestAlignment(link.from, link.to, ents, rects) });
  }
  void cardsAndZones;

  return {
    fill,
    bodyFill,
    minGap: gaps.length ? Math.round(Math.min(...gaps)) : 9999, // no pairs = nothing crowded
    maxGap: gaps.length ? Math.round(Math.max(...gaps)) : 0,
    bodies: bodyOnly.length,
    overlaps,
    strays,
    offAxis,
    labelPills,
  };
}

/** Cheapest move that puts from/to on a shared grid axis without creating an overlap. */
function cheapestAlignment(
  fromId: string,
  toId: string,
  ents: [string, Entity][],
  rects: Map<string, Rect>,
): OffAxisLink['fix'] {
  const from = ents.find(([id]) => id === fromId)![1];
  const to = ents.find(([id]) => id === toId)![1];
  const candidates: NonNullable<OffAxisLink['fix']>[] = [];
  const consider = (mover: string, moverSpec: Entity, target: Entity, axis: 'x' | 'y') => {
    if (isPinned(moverSpec)) return;
    const units = Math.abs(moverSpec[axis] - target[axis]);
    const moved: Entity = { ...moverSpec, [axis]: target[axis] } as Entity;
    const r = visualRect(moved);
    for (const [otherId] of ents) {
      if (otherId === mover || otherId === fromId || otherId === toId) continue;
      if (rectGap(r, rects.get(otherId)!) < GAP_MIN * 0.5) return; // would collide
    }
    candidates.push({ id: mover, axis, units: Math.round(units * 10) / 10 });
  };
  consider(fromId, from, to, 'x');
  consider(toId, to, from, 'x');
  consider(fromId, from, to, 'y');
  consider(toId, to, from, 'y');
  candidates.sort((a, b) => a.units - b.units);
  return candidates[0] ?? null;
}

// ---------------------------------------------------------------------------
// Solver
// ---------------------------------------------------------------------------

interface Node {
  id: string;
  spec: Entity;
  x: number; // grid coords (floats during solve)
  y: number;
  homeX: number;
  homeY: number;
  weight: number; // resistance to being pushed (higher = more anchored)
  isNew: boolean;
}

const ITERATIONS = 180;
const MAX_STEP = 2.2; // grid units per iteration
export const CAP_EXIST = 3.5; // grid units an existing entity may shift during a reflow
export const CAP_NEW = 6; // grid units a new entity may travel to reach its place
export const CAP_STRAY = 14; // grid units a stranded entity may travel to rejoin the diagram

function gridFromScreen(fx: number, fy: number): { dx: number; dy: number } {
  return { dx: fx / 28 + fy / 14, dy: fx / 28 - fy / 14 };
}

function clampGrid(d: { dx: number; dy: number }): { dx: number; dy: number } {
  const m = Math.hypot(d.dx, d.dy);
  if (m <= MAX_STEP || m === 0) return d;
  return { dx: (d.dx / m) * MAX_STEP, dy: (d.dy / m) * MAX_STEP };
}

const snap = (v: number) => Math.round(v / SNAP) * SNAP;

export interface StepLayout {
  positions: Placed[];
  moved: { id: string; dx: number; dy: number }[];
  aligned: { link: string; movedId: string; axis: 'x' | 'y' }[];
  before: SceneAudit;
  after: SceneAudit;
  warnings: string[];
}

export interface LessonLayout {
  steps: StepLayout[];
  totalMoved: number;
}

/**
 * Solve positions for every step of a lesson in sequence.
 *
 * - Step k's entities start from step k-1's solution (continuity), or from the
 *   authored coordinates when the entity is new (authored intent).
 * - The relaxation enforces minimum clearance, pulls holes/strays back into an
 *   even-spacing band, and nudges linked pairs onto shared grid axes.
 * - Cards and zones are pinned (cards belong to `layout:cards`); they still
 *   push others away but never move themselves.
 */
export function solveLesson(steps: Scene[]): LessonLayout {
  const out: StepLayout[] = [];
  let prev = new Map<string, Placed>();
  let prevScene: Scene | null = null;
  for (const scene of steps) {
    const step = solveStep(prev, prevScene, scene);
    out.push(step);
    prev = new Map(step.positions.map((p) => [p.id, p]));
    prevScene = scene;
  }
  return { steps: out, totalMoved: out.reduce((sum, s) => sum + s.moved.length, 0) };
}

function solveStep(prev: Map<string, Placed>, prevScene: Scene | null, scene: Scene): StepLayout {
  const before = auditScene(scene);
  const warnings: string[] = [];
  const first = prevScene === null;
  const ents = Object.entries(scene.entities ?? {}).filter(([, e]) => !e.dock) as [string, Entity][];
  const nodes: Node[] = ents.map(([id, spec]) => {
    const prior = prev.get(id);
    const isNew = !prior;
    // Anchor every entity to THIS step's own coordinates: the solver refines
    // the step's written layout in place, so solving written content returns
    // it verbatim (a fixed point). `prev` is used only for new-entity
    // detection, structural diffing and the moved-delta report.
    return {
      id,
      spec,
      x: spec.x,
      y: spec.y,
      homeX: spec.x,
      homeY: spec.y,
      weight: isPinned(spec) ? Infinity : isNew ? 1 : 4,
      isNew,
    };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // Input snapshot: if a solve makes no measurable progress, we restore these.
  const inputPos = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));

  const links = Object.entries(scene.links ?? {})
    .map(([id, l]) => ({ id, from: byId.get(l.from), to: byId.get(l.to), via: l.via }))
    .filter((l): l is { id: string; from: Node; to: Node; via: [number, number][] | undefined } => !!(l.from && l.to));

  // --- Activity model -------------------------------------------------------
  // Steps whose structure is unchanged (same entities, same links, nothing new)
  // keep the previous layout verbatim — no drift between value-only steps.
  // Otherwise only "active" nodes (new arrivals, neighbors they may displace,
  // endpoints of new links) are eligible for spacing/alignment forces; every
  // other existing entity is anchored to its previous position and yields only
  // to hard separation. This keeps reflow minimal and purposeful.
  const addedIds = nodes.filter((n) => n.isNew).map((n) => n.id);
  const removedIds = [...prev.keys()].filter((id) => !byId.has(id));
  const prevLinkIds = new Set(Object.keys(prevScene?.links ?? {}));
  const newLinkIds = Object.keys(scene.links ?? {}).filter((id) => !prevLinkIds.has(id));
  const structural = first || addedIds.length > 0 || removedIds.length > 0 || newLinkIds.length > 0;

  const active = new Set<string>();
  const appliedRects = new Map<string, Rect>();
  for (const n of nodes) appliedRects.set(n.id, visualRect({ ...n.spec, x: n.x, y: n.y }));
  const appliedOverlaps: { a: Node; b: Node }[] = [];
  const appliedList = nodes.filter((n) => !isZone(n.spec));
  const appliedNearest = new Map<string, number>();
  const appliedBodyNearest = new Map<string, number>(); // strays vs diagram bodies only (cards are annotations)
  const appliedBodyOnly = appliedList.filter((n) => !isCard(n.spec));
  let appliedMinGap = Infinity;
  for (let a = 0; a < appliedList.length; a++) {
    for (let b = a + 1; b < appliedList.length; b++) {
      const g = rectGap(appliedRects.get(appliedList[a].id)!, appliedRects.get(appliedList[b].id)!);
      if (g < 0) appliedOverlaps.push({ a: appliedList[a], b: appliedList[b] });
      else {
        appliedMinGap = Math.min(appliedMinGap, g);
        appliedNearest.set(appliedList[a].id, Math.min(appliedNearest.get(appliedList[a].id) ?? Infinity, g));
        appliedNearest.set(appliedList[b].id, Math.min(appliedNearest.get(appliedList[b].id) ?? Infinity, g));
      }
    }
  }
  for (let a = 0; a < appliedBodyOnly.length; a++) {
    for (let b = a + 1; b < appliedBodyOnly.length; b++) {
      const g = rectGap(appliedRects.get(appliedBodyOnly[a].id)!, appliedRects.get(appliedBodyOnly[b].id)!);
      appliedBodyNearest.set(appliedBodyOnly[a].id, Math.min(appliedBodyNearest.get(appliedBodyOnly[a].id) ?? Infinity, g));
      appliedBodyNearest.set(appliedBodyOnly[b].id, Math.min(appliedBodyNearest.get(appliedBodyOnly[b].id) ?? Infinity, g));
    }
  }
  // applied hull fill over diagram bodies (what the sparse freeze gate reads)
  let appliedFill = 1;
  if (appliedBodyOnly.length > 1) {
    const rs = appliedBodyOnly.map((n) => appliedRects.get(n.id)!);
    const x0 = Math.min(...rs.map((r) => r.x0));
    const x1 = Math.max(...rs.map((r) => r.x1));
    const y0 = Math.min(...rs.map((r) => r.y0));
    const y1 = Math.max(...rs.map((r) => r.y1));
    const box = (x1 - x0) * (y1 - y0);
    const area = rs.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    appliedFill = box > 0 ? Math.min(1, area / box) : 1;
  }
  const appliedStrays = appliedList.filter(
    (n) => !isPinned(n.spec) && appliedBodyOnly.length > 1 && (appliedBodyNearest.get(n.id) ?? Infinity) > STRAY_MAX,
  );
  const rectsOf = (): Map<string, Rect> => {
    const m = new Map<string, Rect>();
    for (const n of nodes) m.set(n.id, visualRect({ ...n.spec, x: n.x, y: n.y }));
    return m;
  };

  /** Complete cheap (≤1.6 unit) link-axis alignments. allLinks=true also runs
   *  on frozen steps — it is collision-tested at GAP_MIN so it cannot break
   *  the freeze quality, and it makes the step a fixed point once aligned. */
  const completeAlignments = (allLinks: boolean): StepLayout['aligned'] => {
    const out: StepLayout['aligned'] = [];
    const live = nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }] as [string, Entity]);
    const rects = rectsOf();
    for (const link of links) {
      if (link.via?.length) continue;
      if (link.from.x === link.to.x || link.from.y === link.to.y) continue;
      const linkIsNew = !first && newLinkIds.includes(link.id);
      if (!allLinks && !first && !linkIsNew && !active.has(link.from.id) && !active.has(link.to.id)) continue;
      const fix = cheapestAlignment(link.from.id, link.to.id, live, rects);
      if (!fix || fix.units > 1.6) continue;
      const n = byId.get(fix.id)!;
      if (n.weight === Infinity) continue;
      if (!allLinks && !first && !linkIsNew && !active.has(n.id)) continue;
      const target = fix.id === link.from.id ? link.to : link.from;
      const nx = fix.axis === 'x' ? target.x : n.x;
      const ny = fix.axis === 'y' ? target.y : n.y;
      // Never satisfy one alignment by breaking another satisfied one — two
      // cheap conflicting alignments would otherwise flip-flop forever.
      const breaksExisting = links.some((o) => {
        if (o.id === link.id || !o.from || !o.to) return false;
        const involvesMover = o.from.id === n.id || o.to.id === n.id;
        if (!involvesMover) return false;
        const other = o.from.id === n.id ? o.to : o.from;
        return fix.axis === 'x' ? Math.abs(n.x - other.x) <= 0.02 : Math.abs(n.y - other.y) <= 0.02;
      });
      if (breaksExisting) continue;
      const trial = visualRect({ ...n.spec, x: nx, y: ny });
      let collides = false;
      for (const m of nodes) {
        if (m.id === n.id) continue;
        // must keep the freeze-quality bar (GAP_MIN), or aligned steps re-solve forever
        if (rectGap(trial, rects.get(m.id)!) < GAP_MIN) collides = true;
      }
      if (collides) continue;
      n.x = snap(nx);
      n.y = snap(ny);
      rects.set(n.id, trial);
      const idx = live.findIndex(([id]) => id === n.id);
      if (idx >= 0) live[idx] = [n.id, { ...n.spec, x: n.x, y: n.y }];
      out.push({ link: link.id, movedId: n.id, axis: fix.axis });
    }
    return out;
  };

  const buildResult = (): { positions: Placed[]; moved: StepLayout['moved']; warnings: string[] } => {
    const positions: Placed[] = nodes.map((n) => ({ id: n.id, x: n.x, y: n.y }));
    const moved: StepLayout['moved'] = [];
    for (const n of nodes) {
      const before0 = prev.get(n.id);
      const ref = before0 ?? { x: n.homeX, y: n.homeY };
      const dx = Math.round((n.x - ref.x) * 10) / 10;
      const dy = Math.round((n.y - ref.y) * 10) / 10;
      if (dx !== 0 || dy !== 0) moved.push({ id: n.id, dx, dy });
      if (Math.hypot(n.x - n.homeX, n.y - n.homeY) > MOVE_WARN) {
        warnings.push(`${n.id} moved ${Math.round(Math.hypot(n.x - n.homeX, n.y - n.homeY) * 10) / 10} grid units from its authored spot — review intent`);
      }
    }
    return { positions, moved, warnings };
  };

  // Quality freeze: a step whose inherited layout already clears overlaps,
  // crowding, strays and gross sparseness is returned verbatim — "already
  // good" is a fixed point, so solved content re-solves to itself (idempotent
  // applies). Grid snapping and cheap link alignments still run: they cannot
  // break quality, and they normalize legacy off-grid coordinates in one pass.
  const appliedFillOK = appliedBodyOnly.length < 3 || appliedFill >= FILL_ERROR_SPARSE;
  if (!appliedOverlaps.length && appliedMinGap >= GAP_MIN && !appliedStrays.length && appliedFillOK) {
    for (const n of nodes) {
      n.x = snap(n.x);
      n.y = snap(n.y);
    }
    const aligned = completeAlignments(true);
    const tail = buildResult();
    const afterScene: Scene = { ...scene, entities: Object.fromEntries(nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }])) } as Scene;
    return { positions: tail.positions, moved: tail.moved, aligned, before, after: auditScene(afterScene), warnings: tail.warnings };
  }
  if (!structural) {
    // Only a quality failure brought us here — activate just the offending nodes.
    for (const o of appliedOverlaps) {
      if (!isPinned(o.a.spec)) active.add(o.a.id);
      if (!isPinned(o.b.spec)) active.add(o.b.id);
    }
    for (const n of appliedStrays) active.add(n.id);
    if (!appliedFillOK) {
      // sparse hull: compaction needs the whole diagram pulling together
      for (const n of appliedBodyOnly) if (!isPinned(n.spec)) active.add(n.id);
    }
  }
  if (!first) {
    for (const id of addedIds) active.add(id);
    const prevRects = new Map<string, Rect>();
    for (const [id, spec] of Object.entries(prevScene?.entities ?? {}) as [string, Entity][]) {
      if (!prev.has(id) || (spec as Entity).dock) continue;
      prevRects.set(id, visualRect(spec));
    }
    for (const id of addedIds) {
      const spec = byId.get(id)!.spec;
      const r = visualRect(spec);
      for (const [oid, or] of prevRects) {
        if (rectGap(r, or) < GAP_MAX * 1.6) active.add(oid); // may need to shift over
      }
      for (const l of links) {
        if (l.from.id === id && !l.to.isNew) active.add(l.to.id);
        if (l.to.id === id && !l.from.isNew) active.add(l.from.id);
      }
    }
    for (const id of removedIds) {
      const r = prevRects.get(id);
      if (!r) continue;
      for (const [oid, or] of prevRects) {
        if (oid !== id && rectGap(r, or) < GAP_MAX * 1.6) active.add(oid); // may close the gap
      }
    }
    for (const lid of newLinkIds) {
      const l = links.find((x) => x.id === lid);
      if (!l) continue;
      if (!l.from.isNew) active.add(l.from.id);
      if (!l.to.isNew) active.add(l.to.id);
    }
  }

  // Free-floating bodies (cards excluded from attraction; zones excluded everywhere).
  const bodies = nodes.filter((n) => !isZone(n.spec));
  const attractors = bodies.filter((n) => !isCard(n.spec));

  // Displacement cap for one node given the current layout. Base caps keep
  // reflow local; a node stranded far outside the compact map (nearest neighbor
  // beyond 2×GAP_MAX) may travel further so it can rejoin the diagram.
  const capFor = (n: Node, rects: Map<string, Rect>): number => {
    if (first) return Infinity;
    const base = n.isNew ? CAP_NEW : CAP_EXIST;
    const r = rects.get(n.id);
    if (!r) return base;
    let nearestGap = Infinity;
    for (const m of attractors) {
      if (m.id === n.id) continue;
      nearestGap = Math.min(nearestGap, rectGap(r, rects.get(m.id)!));
    }
    if (nearestGap > STRAY_MAX) {
      // stranded: allow closing the gap decisively (screen px -> grid units ≈ px/17)
      const unitsToClose = (nearestGap - GAP_TARGET) / 17;
      return Math.max(base, Math.min(CAP_STRAY, unitsToClose));
    }
    return base;
  };  for (let iter = 0; iter < ITERATIONS; iter++) {
    const rects = rectsOf();
    const fx = new Map<string, number>();
    const fy = new Map<string, number>();
    for (const n of nodes) {
      fx.set(n.id, 0);
      fy.set(n.id, 0);
    }
    const add = (id: string, sx: number, sy: number) => {
      fx.set(id, fx.get(id)! + sx);
      fy.set(id, fy.get(id)! + sy);
    };

    // 1. Separation: keep every pair at GAP_MIN (weighted push, pinned nodes don't move).
    for (let a = 0; a < nodes.length; a++) {
      for (let b = a + 1; b < nodes.length; b++) {
        const A = nodes[a];
        const B = nodes[b];
        if (isZone(A.spec) || isZone(B.spec)) {
          // zones don't repel contained entities, but do repel foreign bodies
          const rA = rects.get(A.id)!;
          const rB = rects.get(B.id)!;
          if (contains(rA, centerOf(rB)) || contains(rB, centerOf(rA))) continue;
        }
        const rA = rects.get(A.id)!;
        const rB = rects.get(B.id)!;
        const gap = rectGap(rA, rB);
        if (gap >= GAP_MIN) continue;
        const ca = centerOf(rA);
        const cb = centerOf(rB);
        let sx: number;
        let sy: number;
        if (gap < 0) {
          // overlap: push along the shallower axis
          const ox = Math.min(rA.x1, rB.x1) - Math.max(rA.x0, rB.x0);
          const oy = Math.min(rA.y1, rB.y1) - Math.max(rA.y0, rB.y0);
          const dirX = cb.x >= ca.x ? 1 : -1;
          const dirY = cb.y >= ca.y ? 1 : -1;
          if (ox <= oy) {
            sx = dirX * (ox + GAP_MIN);
            sy = 0;
          } else {
            sx = 0;
            sy = dirY * (oy + GAP_MIN);
          }
        } else {
          const dx = cb.x - ca.x;
          const dy = cb.y - ca.y;
          const m = Math.hypot(dx, dy) || 1;
          sx = (dx / m) * (GAP_MIN - gap);
          sy = (dy / m) * (GAP_MIN - gap);
        }
        const wA = A.weight === Infinity ? 0 : A.weight;
        const wB = B.weight === Infinity ? 0 : B.weight;
        const total = wA + wB;
        if (total === 0) continue;
        add(A.id, (-sx * wB) / total, (-sy * wB) / total);
        add(B.id, (sx * wA) / total, (sy * wA) / total);
      }
    }

    // 2. Even spacing: settle ACTIVE neighbors into the [GAP_TARGET, GAP_MAX] band.
    //    Force scales with how far outside the band the pair sits (px per iter).
    //    Nodes already at their displacement cap stop chasing the band. An
    //    entity stranded far outside the compact map may travel further: its
    //    cap stretches toward the distance it must close (bounded CAP_STRAY).
    if (attractors.length > 1) {
      for (const n of attractors) {
        if (!first && !active.has(n.id)) continue;
        const cap = capFor(n, rects);
        if (Math.hypot(n.x - n.homeX, n.y - n.homeY) >= cap) continue;
        const rN = rects.get(n.id)!;
        let best: { id: string; gap: number } | null = null;
        for (const m of attractors) {
          if (m.id === n.id) continue;
          const gap = rectGap(rN, rects.get(m.id)!);
          if (!best || gap < best.gap) best = { id: m.id, gap };
        }
        if (!best) continue;
        const rM = rects.get(best.id)!;
        const cx = (rN.x0 + rN.x1) / 2 - (rM.x0 + rM.x1) / 2;
        const cy = (rN.y0 + rN.y1) / 2 - (rM.y0 + rM.y1) / 2;
        const mLen = Math.hypot(cx, cy) || 1;
        if (best.gap > GAP_TARGET) {
          const t = Math.max(0, Math.min(1, (best.gap - GAP_TARGET) / (GAP_MAX - GAP_TARGET)));
          const k = (0.02 + 0.1 * t) * (first ? 2.2 : 1); // step 0 lays out freely: stray entities must reach the cluster
          add(n.id, (-cx / mLen) * k * (best.gap - GAP_TARGET) * 0.12, (-cy / mLen) * k * (best.gap - GAP_TARGET) * 0.12);
        } else if (best.gap >= 0 && best.gap < GAP_TARGET * 0.72) {
          const k = (GAP_TARGET * 0.72 - best.gap) * 0.15;
          add(n.id, (cx / mLen) * k, (cy / mLen) * k);
        }
      }
    }

    // 3. Homes: continuity for existing entities, authored intent for new ones.
    //    Step 0 renders instantly (no animation), so it lays out almost freely;
    //    later steps anchor unchanged entities hard — only active ones (and new
    //    arrivals) can be pulled by spacing forces, so reflow stays minimal.
    for (const n of nodes) {
      if (n.weight === Infinity) continue;
      // flagged strays get a near-free home spring so the band attract can
      // actually rejoin them within their (stretched) cap
      const k =
        first
          ? 0.02
          : !n.isNew && !active.has(n.id)
            ? 0.6
            : n.isNew
              ? 0.05
              : appliedStrays.some((s) => s.id === n.id)
                ? 0.02
                : 0.35;
      const p = project(n.x, n.y);
      const h = project(n.homeX, n.homeY);
      add(n.id, (h.x - p.x) * k, (h.y - p.y) * k);
    }

    // 4. Gentle compaction toward the body centroid (active nodes only).
    if (attractors.length > 1) {
      let cx = 0;
      let cy = 0;
      for (const n of attractors) {
        const p = project(n.x, n.y);
        cx += p.x;
        cy += p.y;
      }
      cx /= attractors.length;
      cy /= attractors.length;
      const k = first ? 0.02 : 0.012;
      for (const n of attractors) {
        if (!first && !active.has(n.id)) continue;
        const p = project(n.x, n.y);
        add(n.id, (cx - p.x) * k, (cy - p.y) * k);
      }
    }

    // 5. Link axis alignment: nudge the cheaper endpoint toward a shared grid
    //    axis — only for active endpoints or brand-new links.
    const currentEnts = nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }] as [string, Entity]);
    for (const link of links) {
      if (link.via?.length) continue;
      if (link.from.x === link.to.x || link.from.y === link.to.y) continue;
      const linkIsNew = !first && newLinkIds.includes(link.id);
      if (!first && !linkIsNew && !active.has(link.from.id) && !active.has(link.to.id)) continue;
      const fix = cheapestAlignment(link.from.id, link.to.id, currentEnts, rects);
      if (!fix || fix.units > 3.2) continue;
      const n = byId.get(fix.id)!;
      if (n.weight === Infinity) continue;
      if (!first && !linkIsNew && !active.has(n.id)) continue;
      const target = fix.id === link.from.id ? link.to : link.from;
      // grid-space pull on the chosen axis only (scaled into screen force units)
      const pullX = fix.axis === 'x' ? (target.x - n.x) * 0.35 : 0;
      const pullY = fix.axis === 'y' ? (target.y - n.y) * 0.18 : 0;
      fx.set(n.id, fx.get(n.id)! + pullX * 14);
      fy.set(n.id, fy.get(n.id)! + pullY * 7);
    }

    // Integrate.
    for (const n of nodes) {
      if (n.weight === Infinity) continue;
      const d = clampGrid(gridFromScreen(fx.get(n.id)!, fy.get(n.id)!));
      n.x += d.dx * 0.62;
      n.y += d.dy * 0.62;
    }
  }

  // Snap, then enforce clearances. The repair is re-runnable: it runs once
  // after snapping, and again (bounded) after displacement caps clamp nodes
  // back — capping can re-create small overlaps that must be resolved.
  for (const n of nodes) {
    n.x = snap(n.x);
    n.y = snap(n.y);
  }
  const repair = (limit: number): void => {
    for (let pass = 0; pass < limit; pass++) {
      const rects = rectsOf();
      let worst: { a: Node; b: Node; gap: number } | null = null;
      for (let a = 0; a < nodes.length; a++) {
        for (let b = a + 1; b < nodes.length; b++) {
          // same containment rule as relaxation: zones do not repel what they hold
          if (isZone(nodes[a].spec) || isZone(nodes[b].spec)) {
            const rA = rects.get(nodes[a].id)!;
            const rB = rects.get(nodes[b].id)!;
            if (contains(rA, centerOf(rB)) || contains(rB, centerOf(rA))) continue;
          }
          const gap = rectGap(rects.get(nodes[a].id)!, rects.get(nodes[b].id)!);
          if (gap < GAP_MIN && (!worst || gap < worst.gap)) worst = { a: nodes[a], b: nodes[b], gap };
        }
      }
      if (!worst) break;
      const { a, b, gap } = worst;
      const rA = rects.get(a.id)!;
      const rB = rects.get(b.id)!;
      const ca = centerOf(rA);
      const cb = centerOf(rB);
      // Repair is the last resort: even pinned cards may be nudged here (they
      // are tool-placed), or two overlapping annotations could never separate.
      // Lower weight moves first: new (1) < existing (4) < pinned (Infinity).
      // On a weight tie the SMALLER rect yields — big structures stay put and
      // small annotations step aside, which reads as the natural adjustment.
      const areaA = (rA.x1 - rA.x0) * (rA.y1 - rA.y0);
      const areaB = (rB.x1 - rB.x0) * (rB.y1 - rB.y0);
      const mover =
        a.weight !== b.weight
          ? a.weight < b.weight
            ? a
            : b
          : areaA <= areaB
            ? a
            : b;
      const dx = cb.x - ca.x;
      const dy = cb.y - ca.y;
      const m = Math.hypot(dx, dy) || 1;
      const push = GAP_MIN - gap + 4;
      const sign = mover === a ? -1 : 1;
      const d = clampGrid(gridFromScreen((dx / m) * push * sign, (dy / m) * push * sign));
      mover.x = snap(mover.x + d.dx);
      mover.y = snap(mover.y + d.dy);
    }
  };
  repair(24);

  // Displacement caps: existing entities shift at most CAP_EXIST grid units
  // from their previous position, new arrivals at most CAP_NEW (stretched for
  // strays by capFor). This keeps reflow local — a wide timeline cannot chase
  // the spacing band across the map. Capping can re-create small overlaps, so
  // repair runs once more.
  const capRects = rectsOf();
  for (const n of nodes) {
    if (n.weight === Infinity) continue;
    const cap = capFor(n, capRects);
    const d = Math.hypot(n.x - n.homeX, n.y - n.homeY);
    if (d > cap) {
      const f = cap / d;
      n.x = snap(n.homeX + (n.x - n.homeX) * f);
      n.y = snap(n.homeY + (n.y - n.homeY) * f);
    }
  }
  repair(8);

  // One more bounded clamp after repair: repair pushes can exceed caps, and
  // an entity left beyond its cap re-anchored would re-solve differently.
  const capRects2 = rectsOf();
  for (const n of nodes) {
    if (n.weight === Infinity) continue;
    const cap = capFor(n, capRects2);
    const d = Math.hypot(n.x - n.homeX, n.y - n.homeY);
    if (d > cap) {
      const f = cap / d;
      n.x = snap(n.homeX + (n.x - n.homeX) * f);
      n.y = snap(n.homeY + (n.y - n.homeY) * f);
    }
  }
  repair(4);

  // Complete cheap alignments that survived relaxation.
  const aligned = completeAlignments(false);

  const tail = buildResult();
  const afterScene: Scene = { ...scene, entities: Object.fromEntries(nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }])) } as Scene;
  const after = auditScene(afterScene);

  // No-progress revert: the relax settles where forces balance, not at the
  // input, so a step whose quality the solve cannot improve would otherwise
  // drift a little on every run forever. If no failing metric moved toward
  // passing, restore the input — the step becomes a fixed point and validate
  // keeps warning honestly about what the solver could not fix.
  const fewerOverlaps = after.overlaps.length < appliedOverlaps.length;
  const fewerStrays = after.strays.length < appliedStrays.length;
  const sameAndClearer =
    after.overlaps.length === appliedOverlaps.length &&
    after.strays.length === appliedStrays.length &&
    appliedMinGap < GAP_MIN &&
    after.minGap > appliedMinGap;
  const denser =
    !appliedFillOK &&
    after.overlaps.length === appliedOverlaps.length &&
    after.strays.length === appliedStrays.length &&
    after.bodyFill > appliedFill + 0.01;
  // `denser` reads the label-free bodyFill series (audit.fill now includes
  // link-label pill area, which must never influence the revert decision):
  // appliedFill is computed from the same bodies-only math below, so this
  // comparison is bit-for-bit the pre-pill behavior.
  if (!(fewerOverlaps || fewerStrays || sameAndClearer || denser)) {
    for (const n of nodes) {
      const p = inputPos.get(n.id)!;
      n.x = p.x;
      n.y = p.y;
    }
    const restored: Scene = { ...scene, entities: Object.fromEntries(nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }])) } as Scene;
    const restoredAfter = auditScene(restored);
    const restoredTail = buildResult();
    return { positions: restoredTail.positions, moved: restoredTail.moved, aligned: [], before, after: restoredAfter, warnings: restoredTail.warnings };
  }
  return { positions: tail.positions, moved: tail.moved, aligned, before, after, warnings: tail.warnings };
}
