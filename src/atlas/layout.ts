import type { TopicEntry } from '../content/registry';
import { COLORS } from '../engine/iso';
import { disciplineFor, type Discipline } from './taxonomy';

export interface AtlasTopic {
  entry: TopicEntry;
  cx: number;
  cy: number;
  r: number;
  seed: number;
  color: string;
  dark: string;
}

export interface AtlasDiscipline {
  key: string;
  discipline: Discipline;
  cx: number;
  cy: number;
  r: number;
  seed: number;
  color: string;
  dark: string;
  topics: AtlasTopic[];
  cells: { x: number; y: number; r: number; seed: number }[];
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
  const rand = mulberry32(seed);
  const count = 18;
  const points = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const wobble = 1 + (rand() - 0.5) * grain * 2;
    return { x: cx + Math.cos(a) * r * wobble, y: cy + Math.sin(a) * r * wobble };
  });
  return catmullRomClosed(points);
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

/**
 * Two-level atlas layout: disciplines are the large territories; topics are
 * smaller blobs nested inside. New topics join the territory of their domain.
 */
export function layoutDisciplines(entries: TopicEntry[], width = 1600, height = 900): AtlasDiscipline[] {
  const groups = new Map<string, { discipline: Discipline; entries: TopicEntry[] }>();
  for (const entry of entries) {
    const d = disciplineFor(entry.topic);
    const group = groups.get(d.id) ?? { discipline: d, entries: [] };
    group.entries.push(entry);
    groups.set(d.id, group);
  }
  const list = [...groups.values()];
  const order: Record<string, number> = { technology: 0, linguistics: 1, humanities: 2, general: 3 };
  list.sort((a, b) => (order[a.discipline.id] ?? 9) - (order[b.discipline.id] ?? 9));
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

  const out: AtlasDiscipline[] = list.map((group, gi) => {
    const color = atlasColor(group.discipline.color);
    const dark = COLORS[group.discipline.color]?.dark ?? color;
    const r = 200 + Math.min(75, (group.entries.length - 1) * 32);
    const slot = slots[gi] ?? { x: width / 2, y: height / 2 };
    const seed = 5000 + gi * 7919;
    const rand = mulberry32(seed);
    const cells = Array.from({ length: 16 + group.entries.length * 2 }, (_, ci) => {
      const angle = rand() * Math.PI * 2;
      const distance = (0.2 + rand() * 0.62) * r;
      return {
        x: slot.x + Math.cos(angle) * distance,
        y: slot.y + Math.sin(angle) * distance * 0.78,
        r: 18 + rand() * 26,
        seed: seed + ci * 31,
      };
    });

    const topics: AtlasTopic[] = group.entries.map((entry, ti) => {
      const count = group.entries.length;
      let ox = 0;
      let oy = 34;
      let tr = 105;
      if (count === 2) {
        ox = ti === 0 ? -86 : 86;
        tr = 92;
      } else if (count === 3) {
        const positions = [
          [0, 10],
          [-92, 82],
          [92, 82],
        ];
        [ox, oy] = positions[ti];
        tr = 80;
      } else if (count === 4) {
        ox = ti % 2 === 0 ? -82 : 82;
        oy = ti < 2 ? 0 : 100;
        tr = 76;
      } else if (count > 4) {
        const angle = (ti / count) * Math.PI * 2 - Math.PI / 2;
        ox = Math.cos(angle) * 112;
        oy = 34 + Math.sin(angle) * 82;
        tr = 62;
      }
      return {
        entry,
        cx: slot.x + ox,
        cy: slot.y + oy,
        r: tr,
        seed: seed + 101 + ti * 53,
        color: atlasColor(entry.topic.accent),
        dark: COLORS[entry.topic.accent]?.dark ?? atlasColor(entry.topic.accent),
      };
    });

    return {
      key: group.discipline.id,
      discipline: group.discipline,
      cx: slot.x,
      cy: slot.y,
      r,
      seed,
      color,
      dark,
      topics,
      cells,
    };
  });
  return out;
}
