import type { TopicEntry } from '../content/registry';
import { COLORS } from '../engine/iso';
import { areaInTerritory, territoryFor, territoryOrder, type Area, type Territory } from './taxonomy';

export interface AtlasTopic {
  entry: TopicEntry;
  cx: number;
  cy: number;
  r: number;
  seed: number;
  color: string;
  dark: string;
}

/** A labeled sub-region inside a territory: the topics sharing one `area` id,
 *  with a dashed ring drawn around them. Only exists when a territory holds
 *  more than one group (a lone group needs no ring). */
export interface AtlasArea {
  area: Area;
  cx: number;
  cy: number;
  r: number;
  seed: number;
  topics: AtlasTopic[];
}

export interface AtlasTerritory {
  key: string;
  territory: Territory;
  cx: number;
  cy: number;
  r: number;
  seed: number;
  color: string;
  dark: string;
  topics: AtlasTopic[];
  /** Topics with no `area` — they sit near the territory label with no ring. */
  bare: AtlasTopic[];
  areas: AtlasArea[];
}

const ATLAS_COLORS: Record<string, string> = {
  sand: '#d9b26a',
  green: '#58b078',
  violet: '#8f79d6',
  orange: '#e8925a',
  blue: '#5f9fe0',
  teal: '#45b3a1',
  rose: '#db6f95',
  olive: '#a7b356',
  slate: '#7c8ba3',
  red: '#e07368',
  amber: '#e2b264',
  gray: '#9a958d',
  ink: '#6f6961',
};

export function atlasColor(accent: string): string {
  if (accent.startsWith('#')) return accent;
  return ATLAS_COLORS[accent] ?? ATLAS_COLORS.violet;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function layoutTopics(entries: TopicEntry[], width = 1600, height = 900): AtlasTopic[] {
  const n = entries.length;
  const boost = n <= 1 ? 2.2 : n <= 4 ? 1.55 : 1.2;
  const items: AtlasTopic[] = entries.map((entry, i) => {
    const color = atlasColor(entry.topic.accent);
    const dark = COLORS[entry.topic.accent]?.dark ?? color;
    const baseR = (74 + Math.min(96, entry.lessons.length * 11)) * boost;
    return {
      entry,
      cx: width / 2,
      cy: height / 2,
      r: baseR * (entry.topic.atlas?.weight ?? 1),
      seed: 1000 + i * 7919,
      color,
      dark,
    };
  });

  const golden = Math.PI * (3 - Math.sqrt(5));
  items.forEach((item, i) => {
    const manual = item.entry.topic.atlas;
    if (manual) {
      item.cx = manual.x * width;
      item.cy = manual.y * height;
      return;
    }
    const angle = i * golden;
    const radius = n === 1 ? 0 : Math.sqrt((i + 0.55) / n) * Math.min(width, height) * 0.36;
    const rand = mulberry32(item.seed)();
    item.cx = width / 2 + Math.cos(angle) * radius * (0.9 + rand * 0.2);
    item.cy = height / 2 + Math.sin(angle) * radius * 0.72 * (0.9 + rand * 0.2);
  });

  // Relax overlaps while keeping everything on the map.
  for (let iter = 0; iter < 160; iter++) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const dist = Math.hypot(dx, dy) || 0.001;
        const min = a.r + b.r + 26;
        if (dist < min) {
          const push = (min - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;
          a.cx -= ux * push;
          a.cy -= uy * push;
          b.cx += ux * push;
          b.cy += uy * push;
        }
      }
    }
    for (const item of items) {
      item.cx = Math.max(item.r + 40, Math.min(width - item.r - 40, item.cx));
      item.cy = Math.max(item.r + 30, Math.min(height - item.r - 30, item.cy));
    }
  }

  // A gentle spread for two or three topics makes the map feel composed rather than random.
  if (n === 2) {
    items[0].cx = width * 0.36;
    items[1].cx = width * 0.64;
    items.forEach((it) => (it.cy = height * 0.5));
  }
  return items;
}

function catmullRomClosed(points: { x: number; y: number }[]): string {
  if (!points.length) return '';
  const n = points.length;
  let d = `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return `${d} Z`;
}

export function blobPath(cx: number, cy: number, r: number, seed: number, grain = 0.16): string {
  return catmullRomClosed(blobPoints(cx, cy, r, seed, grain));
}

/** The actual topmost point of a wobbled blob — labels pinned to an edge use
 *  this so they sit on the drawn line, not on the ideal circle. */
export function blobTop(cx: number, cy: number, r: number, seed: number, grain = 0.16): { x: number; y: number } {
  const points = blobPoints(cx, cy, r, seed, grain);
  return points.reduce((top, p) => (p.y < top.y ? p : top), points[0]);
}

function blobPoints(cx: number, cy: number, r: number, seed: number, grain: number): { x: number; y: number }[] {
  const rand = mulberry32(seed);
  const count = 18;
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const wobble = 1 + (rand() - 0.5) * grain * 2;
    return { x: cx + Math.cos(a) * r * wobble, y: cy + Math.sin(a) * r * wobble };
  });
}

export function wrapTitle(title: string, max = 16): string[] {
  const words = title.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

/** Where topics sit inside one cluster (a territory when ungrouped, an area
 *  plate otherwise). Grouped clusters are tighter so plates stay small. */
function clusterOffsets(count: number, index: number, grouped: boolean): { ox: number; oy: number; tr: number } {
  if (grouped) {
    if (count === 1) return { ox: 0, oy: 6, tr: 96 };
    if (count === 2) return index === 0 ? { ox: -54, oy: 12, tr: 74 } : { ox: 54, oy: 12, tr: 74 };
    if (count === 3) {
      const [ox, oy] = [
        [0, -14],
        [-58, 54],
        [58, 54],
      ][index];
      return { ox, oy, tr: 62 };
    }
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return { ox: Math.cos(angle) * 64, oy: 8 + Math.sin(angle) * 54, tr: 56 };
  }
  let ox = 0;
  let oy = 34;
  let tr = 105;
  if (count === 2) {
    ox = index === 0 ? -86 : 86;
    tr = 92;
  } else if (count === 3) {
    const positions = [
      [0, 10],
      [-92, 82],
      [92, 82],
    ];
    [ox, oy] = positions[index];
    tr = 80;
  } else if (count === 4) {
    ox = index % 2 === 0 ? -82 : 82;
    oy = index < 2 ? 0 : 100;
    tr = 76;
  } else if (count > 4) {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    ox = Math.cos(angle) * 112;
    oy = 34 + Math.sin(angle) * 82;
    tr = 62;
  }
  return { ox, oy, tr };
}

/** Seed positions for the clusters inside a territory (territory-local coords). */
function groupSlots(count: number): { x: number; y: number }[] {
  if (count === 1) return [{ x: 0, y: 34 }];
  if (count === 2)
    return [
      { x: -100, y: 40 },
      { x: 100, y: 40 },
    ];
  if (count === 3)
    return [
      { x: 0, y: 6 },
      { x: -106, y: 92 },
      { x: 106, y: 92 },
    ];
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(angle) * 118, y: 44 + Math.sin(angle) * 88 };
  });
}

interface Group {
  key: string;
  entries: TopicEntry[];
}

/** Taxonomy order inside a territory: bare topics first, then declared areas
 *  in file order, then unknown area ids alphabetically. */
function areaSortKey(territory: Territory, id: string): [number, string] {
  const i = territory.areas.findIndex((a) => a.id === id);
  return [i === -1 ? 999 : i, id];
}

/**
 * Territory atlas layout: territories are the large blobs; topics nest inside.
 * When a territory's topics declare several `area` ids, each area becomes a
 * labeled dashed sub-ring; topics without an area sit unlabeled near the
 * territory label. A lone group renders exactly like the old two-level map.
 */
export function layoutTerritories(entries: TopicEntry[], width = 1600, height = 900): AtlasTerritory[] {
  const groups = new Map<string, { territory: Territory; entries: TopicEntry[] }>();
  for (const entry of entries) {
    const t = territoryFor(entry.topic);
    const group = groups.get(t.id) ?? { territory: t, entries: [] };
    group.entries.push(entry);
    groups.set(t.id, group);
  }
  const list = [...groups.values()].sort(
    (a, b) =>
      territoryOrder(a.territory.id) - territoryOrder(b.territory.id) ||
      a.territory.id.localeCompare(b.territory.id),
  );
  const n = list.length;

  const slots =
    n === 1
      ? [{ x: width / 2, y: height / 2 }]
      : n === 2
        ? [
            { x: width * 0.33, y: height * 0.5 },
            { x: width * 0.67, y: height * 0.5 },
          ]
        : n === 3
          ? [
              { x: width * 0.5, y: height * 0.28 },
              { x: width * 0.3, y: height * 0.7 },
              { x: width * 0.7, y: height * 0.7 },
            ]
          : list.map((_, i) => {
              const angle = i * Math.PI * (3 - Math.sqrt(5));
              const radius = Math.sqrt((i + 0.5) / n) * Math.min(width, height) * 0.33;
              return { x: width / 2 + Math.cos(angle) * radius, y: height / 2 + Math.sin(angle) * radius * 0.78 };
            });

  const out: AtlasTerritory[] = list.map((group, gi) => {
    const color = atlasColor(group.territory.color);
    const dark = COLORS[group.territory.color]?.dark ?? color;
    const seed = 5000 + gi * 7919;
    const slot = slots[gi] ?? { x: width / 2, y: height / 2 };

    // Partition the territory's topics: bare first, then areas in taxonomy order.
    const byArea = new Map<string, TopicEntry[]>();
    for (const entry of group.entries) {
      const key = entry.topic.area ?? '';
      const arr = byArea.get(key) ?? [];
      arr.push(entry);
      byArea.set(key, arr);
    }
    const areaKeys = [...byArea.keys()]
      .filter((k) => k !== '')
      .sort((a, b) => {
        const [ka, ta] = areaSortKey(group.territory, a);
        const [kb, tb] = areaSortKey(group.territory, b);
        return ka - kb || ta.localeCompare(tb);
      });
    const orderedGroups: Group[] = [
      { key: '', entries: byArea.get('') ?? [] },
      ...areaKeys.map((id) => ({ key: id, entries: byArea.get(id) ?? [] })),
    ].filter((g) => g.entries.length > 0);

    const grouped = orderedGroups.length > 1;
    const r = (grouped ? 190 : 200) + Math.min(75, (group.entries.length - 1) * 32) + (grouped ? 42 : 0);

    const slotsIn = groupSlots(orderedGroups.length);
    const bubbles: { cx: number; cy: number; r: number; area?: Area; topics: AtlasTopic[]; ringed: boolean }[] =
      orderedGroups.map((sub, si) => {
        const gc = slotsIn[si] ?? { x: 0, y: 34 };
        const cluster: AtlasTopic[] = sub.entries.map((entry, ti) => {
          const { ox, oy, tr } = clusterOffsets(sub.entries.length, ti, grouped);
          // Size follows content: a 1-lesson topic sits smaller than a 6-lesson one.
          const scale = 0.72 + 0.28 * Math.min(1, entry.lessons.length / 6);
          return {
            entry,
            cx: slot.x + gc.x + ox,
            cy: slot.y + gc.y + oy,
            r: Math.round(tr * scale),
            seed: seed + 101 + (si * 17 + ti) * 53,
            color: atlasColor(entry.topic.accent),
            dark: COLORS[entry.topic.accent]?.dark ?? atlasColor(entry.topic.accent),
          };
        });
        const extent = Math.max(...cluster.map((t) => Math.hypot(t.cx - (slot.x + gc.x), t.cy - (slot.y + gc.y)) + t.r));
        return {
          cx: slot.x + gc.x,
          cy: slot.y + gc.y,
          r: extent + (sub.key ? 30 : 14),
          area: sub.key ? areaInTerritory(group.territory, sub.key) : undefined,
          topics: cluster,
          ringed: Boolean(sub.key) && grouped,
        };
      });

    // Relax bubble overlaps, then pull everything back inside the territory blob.
    for (let iter = 0; iter < 80; iter++) {
      for (let i = 0; i < bubbles.length; i++) {
        for (let j = i + 1; j < bubbles.length; j++) {
          const a = bubbles[i];
          const b = bubbles[j];
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.hypot(dx, dy) || 1;
          const min = a.r + b.r + 16;
          if (dist < min) {
            const push = (min - dist) / 2;
            const ux = dx / dist;
            const uy = dy / dist;
            for (const [bub, sx, sy] of [
              [a, -1, -1],
              [b, 1, 1],
            ] as const) {
              bub.cx += ux * push * sx;
              bub.cy += uy * push * sy;
              for (const t of bub.topics) {
                t.cx += ux * push * sx;
                t.cy += uy * push * sy;
              }
            }
          }
        }
      }
      for (const bub of bubbles) {
        const vx = bub.cx - slot.x;
        const vy = bub.cy - slot.y;
        const dist = Math.hypot(vx, vy) || 1;
        const budget = r - 14;
        if (dist + bub.r > budget) {
          const pull = dist + bub.r - budget;
          for (const t of bub.topics) {
            t.cx -= (vx / dist) * pull;
            t.cy -= (vy / dist) * pull;
          }
          bub.cx -= (vx / dist) * pull;
          bub.cy -= (vy / dist) * pull;
        }
      }
    }

    const topics = bubbles.flatMap((b) => b.topics);
    const bare = bubbles.filter((b) => !b.ringed).flatMap((b) => b.topics);
    const areas: AtlasArea[] = bubbles
      .filter((b) => b.ringed && b.area)
      .map((b, ai) => ({
        area: b.area as Area,
        cx: b.cx,
        cy: b.cy,
        r: b.r,
        seed: seed + 313 + ai * 97,
        topics: b.topics,
      }));

    return {
      key: group.territory.id,
      territory: group.territory,
      cx: slot.x,
      cy: slot.y,
      r,
      seed,
      color,
      dark,
      topics,
      bare,
      areas,
    };
  });
  return out;
}
