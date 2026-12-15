import type { Entity, Scene } from '../src/content/schema';
import { project } from '../src/engine/iso';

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
export const GAP_MAX = 150; // px: nearest neighbors further apart than this attract (holes/strays)
export const FILL_WARN = 0.42; // warn when entity area covers less of the frame than this
export const FILL_ERROR_SPARSE = 0.3; // validate warns below this fill with 3+ entities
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

/** Drawn half-extents relative to the anchor center: sideways, up (tags), down (label/sub). */
function visualHalfExtents(spec: Entity): { hw: number; top: number; bottom: number } {
  switch (spec.type) {
    case 'block':
      return { hw: 50, top: 94, bottom: 58 };
    case 'server':
      return { hw: 48, top: 90, bottom: 58 };
    case 'db':
      return { hw: 39, top: 74, bottom: 66 };
    case 'queue':
      return { hw: 51, top: 50, bottom: 65 };
    case 'people':
      return { hw: 68, top: 52, bottom: 76 };
    case 'device':
      return { hw: 56, top: 68, bottom: 64 };
    case 'term': {
      const text = Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '');
      return { hw: (text.length * 11 * 0.62) / 2 + 15, top: 16, bottom: 16 };
    }
    case 'timeline': {
      const n = spec.items?.length ?? 4;
      return { hw: Math.max(60, (n - 1) * 46) + 14, top: 30, bottom: 34 };
    }
    case 'tree': {
      const n = spec.nodes?.length ?? 3;
      return { hw: 52, top: (n - 1) * 23 + 14, bottom: (n - 1) * 23 + 24 };
    }
    case 'ring': {
      const r = (spec.r ?? 6) * 14;
      return { hw: r + 13, top: r + 13, bottom: r + 44 };
    }
    case 'stack':
      return { hw: 46, top: 36, bottom: 50 };
    case 'panel':
    case 'card': {
      const h = 42 + wrappedLines(spec) * 16 + 12;
      return { hw: 131, top: Math.max(h / 2 + 6, 26), bottom: h / 2 + 8 };
    }
    case 'quote': {
      const h = 44 + wrappedLines(spec) * 18;
      return { hw: 131, top: h / 2 + 6, bottom: h / 2 + 8 };
    }
    case 'zone':
      return { hw: (spec.w ?? 220) / 2, top: (spec.h ?? 140) / 2, bottom: (spec.h ?? 140) / 2 };
    case 'node':
    default:
      return { hw: 39, top: 37, bottom: 64 };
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

export interface SceneAudit {
  fill: number;
  minGap: number;
  maxGap: number;
  overlaps: PairIssue[];
  strays: { id: string; gap: number }[];
  offAxis: OffAxisLink[];
}

/** Static quality metrics for one step's scene (excluding docked entities). */
export function auditScene(scene: Scene): SceneAudit {
  const ents = Object.entries(scene.entities ?? {}).filter(([, e]) => !e.dock) as [string, Entity][];
  const rects = new Map<string, Rect>();
  for (const [id, spec] of ents) rects.set(id, visualRect(spec));
  const bodies = ents.filter(([, e]) => !isZone(e));
  const cardsAndZones = ents.filter(([, e]) => isPinned(e));

  const overlaps: PairIssue[] = [];
  const gaps: number[] = [];
  const nearest = new Map<string, number>();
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

  const strays = bodies
    .filter(([id, e]) => !isPinned(e) && bodies.length > 1 && (nearest.get(id) ?? Infinity) > GAP_MAX)
    .map(([id]) => ({ id, gap: Math.round(nearest.get(id) ?? 0) }));

  // Hull fill: drawn entity area over the bounding box of everything (incl. cards/zones).
  const all = [...rects.values()];
  let fill = 1;
  if (all.length > 1) {
    const x0 = Math.min(...all.map((r) => r.x0));
    const x1 = Math.max(...all.map((r) => r.x1));
    const y0 = Math.min(...all.map((r) => r.y0));
    const y1 = Math.max(...all.map((r) => r.y1));
    const box = (x1 - x0) * (y1 - y0);
    const area = all.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    fill = box > 0 ? Math.min(1, area / box) : 1;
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
    minGap: gaps.length ? Math.round(Math.min(...gaps)) : 0,
    maxGap: gaps.length ? Math.round(Math.max(...gaps)) : 0,
    overlaps,
    strays,
    offAxis,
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
    const hx = prior ? prior.x : spec.x;
    const hy = prior ? prior.y : spec.y;
    return {
      id,
      spec,
      x: prior ? prior.x : spec.x,
      y: prior ? prior.y : spec.y,
      homeX: hx,
      homeY: hy,
      weight: isPinned(spec) ? Infinity : isNew ? 1 : 4,
      isNew,
    };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));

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
  for (let a = 0; a < appliedList.length; a++) {
    for (let b = a + 1; b < appliedList.length; b++) {
      if (rectGap(appliedRects.get(appliedList[a].id)!, appliedRects.get(appliedList[b].id)!) < 0) {
        appliedOverlaps.push({ a: appliedList[a], b: appliedList[b] });
      }
    }
  }
  if (!structural && !appliedOverlaps.length) {
    // Stability fast path: nothing structurally changed and the inherited
    // layout is clean — keep the previous layout verbatim (no drift).
    const positions: Placed[] = nodes.map((n) => ({ id: n.id, x: n.x, y: n.y }));
    return { positions, moved: [], aligned: [], before, after: auditScene({ ...scene, entities: Object.fromEntries(nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }])) } as Scene), warnings: [] };
  }
  if (!structural) {
    // Only an inherited/authored overlap brought us here — activate just those pairs.
    for (const o of appliedOverlaps) {
      if (!isPinned(o.a.spec)) active.add(o.a.id);
      if (!isPinned(o.b.spec)) active.add(o.b.id);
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

  const rectsOf = (): Map<string, Rect> => {
    const m = new Map<string, Rect>();
    for (const n of nodes) m.set(n.id, visualRect({ ...n.spec, x: n.x, y: n.y }));
    return m;
  };

  // Free-floating bodies (cards excluded from attraction; zones excluded everywhere).
  const bodies = nodes.filter((n) => !isZone(n.spec));
  const attractors = bodies.filter((n) => !isCard(n.spec));  for (let iter = 0; iter < ITERATIONS; iter++) {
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
    //    Nodes already at their displacement cap stop chasing the band.
    if (attractors.length > 1) {
      for (const n of attractors) {
        if (!first && !active.has(n.id)) continue;
        const cap = first ? Infinity : n.isNew ? CAP_NEW : CAP_EXIST;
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
          const k = 0.02 + 0.1 * t; // gentle near the target, firm for holes/strays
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
      const k = first ? 0.02 : !n.isNew && !active.has(n.id) ? 0.6 : n.isNew ? 0.05 : 0.35;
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
      const aFree = a.weight !== Infinity;
      const bFree = b.weight !== Infinity;
      const mover = !aFree ? b : !bFree ? a : a.weight <= b.weight ? a : b;
      if (!aFree && !bFree) break; // both pinned — give up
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
  // from their previous position, new arrivals at most CAP_NEW. This keeps
  // reflow local — a wide timeline cannot chase the spacing band across the
  // map. Capping can re-create small overlaps, so repair runs once more.
  for (const n of nodes) {
    if (n.weight === Infinity) continue;
    const cap = n.isNew ? CAP_NEW : CAP_EXIST;
    const d = Math.hypot(n.x - n.homeX, n.y - n.homeY);
    if (d > cap) {
      const f = cap / d;
      n.x = snap(n.homeX + (n.x - n.homeX) * f);
      n.y = snap(n.homeY + (n.y - n.homeY) * f);
    }
  }
  repair(8);

  // Complete cheap alignments that survived relaxation.
  const aligned: StepLayout['aligned'] = [];
  const solvedEnts = nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }] as [string, Entity]);
  for (const link of links) {
    if (link.via?.length) continue;
    if (link.from.x === link.to.x || link.from.y === link.to.y) continue;
    const linkIsNew = !first && newLinkIds.includes(link.id);
    if (!first && !linkIsNew && !active.has(link.from.id) && !active.has(link.to.id)) continue;
    const rects = rectsOf();
    const fix = cheapestAlignment(link.from.id, link.to.id, solvedEnts, rects);
    if (!fix || fix.units > 1.6) continue;
    const n = byId.get(fix.id)!;
    if (n.weight === Infinity) continue;
    if (!first && !linkIsNew && !active.has(n.id)) continue;
    const target = fix.id === link.from.id ? link.to : link.from;
    const nx = fix.axis === 'x' ? target.x : n.x;
    const ny = fix.axis === 'y' ? target.y : n.y;
    const trial = visualRect({ ...n.spec, x: nx, y: ny });
    let collides = false;
    for (const m of nodes) {
      if (m.id === n.id) continue;
      if (rectGap(trial, rects.get(m.id)!) < GAP_MIN * 0.5) collides = true;
    }
    if (collides) continue;
    n.x = snap(nx);
    n.y = snap(ny);
    aligned.push({ link: link.id, movedId: n.id, axis: fix.axis });
  }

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

  const afterScene: Scene = { ...scene, entities: Object.fromEntries(nodes.map((n) => [n.id, { ...n.spec, x: n.x, y: n.y }])) } as Scene;
  const after = auditScene(afterScene);
  return { positions, moved, aligned, before, after, warnings };
}
