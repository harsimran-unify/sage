import type { Entity } from '../content/schema';

export const TILE_X = 14;
export const TILE_Y = 7;

export interface Point {
  x: number;
  y: number;
}

export function project(x: number, y: number, lift = 0): Point {
  return { x: TILE_X * (x + y), y: TILE_Y * (x - y) - lift };
}

export interface ColorSet {
  top: string;
  side: string;
  dark: string;
  ink: string;
  soft: string;
}

export const COLORS: Record<string, ColorSet> = {
  paper: { top: '#fbf7f1', side: '#f3eadf', dark: '#e6ddd0', ink: '#1d1b18', soft: '#f7efe4' },
  blue: { top: '#b7d0ec', side: '#9dbde2', dark: '#7fa7d8', ink: '#1d1b18', soft: '#dbe8f7' },
  green: { top: '#cfe3b2', side: '#b7d491', dark: '#93c06f', ink: '#1d1b18', soft: '#e3efd5' },
  violet: { top: '#e2d6f2', side: '#cbbae6', dark: '#ac93d2', ink: '#1d1b18', soft: '#efe8f8' },
  orange: { top: '#fcdcbd', side: '#f4c79d', dark: '#e8a570', ink: '#1d1b18', soft: '#fbe9d7' },
  sand: { top: '#ebe0c8', side: '#ddccae', dark: '#c9b48f', ink: '#1d1b18', soft: '#f4ecd9' },
  red: { top: '#f6cfc7', side: '#eeb3a8', dark: '#d98b7c', ink: '#1d1b18', soft: '#fbe3de' },
  teal: { top: '#bde3dc', side: '#9dd1c7', dark: '#77b8ac', ink: '#1d1b18', soft: '#dcf1ec' },
  rose: { top: '#f3c9d6', side: '#e8aabd', dark: '#d47f99', ink: '#1d1b18', soft: '#fae1e9' },
  olive: { top: '#dde2b7', side: '#c9d298', dark: '#aeb877', ink: '#1d1b18', soft: '#eef2d8' },
  slate: { top: '#d3d8e0', side: '#bcc4d0', dark: '#9aa5b6', ink: '#1d1b18', soft: '#e7ebf1' },
  gray: { top: '#e8e4dd', side: '#dcd6cc', dark: '#c9c1b5', ink: '#1d1b18', soft: '#f2eee8' },
  amber: { top: '#fbe5bd', side: '#f3d398', dark: '#e2b264', ink: '#1d1b18', soft: '#fdf0d9' },
};

export const TONES: Record<string, { fill: string; stroke: string; text: string }> = {
  red: { fill: '#f6cfc7', stroke: '#d98b7c', text: '#7d241d' },
  amber: { fill: '#fbe5bd', stroke: '#e2b264', text: '#6d4a0c' },
  green: { fill: '#dcefd2', stroke: '#93c06f', text: '#24521c' },
  blue: { fill: '#d6e5f6', stroke: '#7fa7d8', text: '#1f4a7a' },
  violet: { fill: '#e7ddf5', stroke: '#ac93d2', text: '#4b357a' },
  gray: { fill: '#ece7df', stroke: '#c9c1b5', text: '#5f584f' },
  ink: { fill: '#e8e4dd', stroke: '#8f877c', text: '#34302b' },
};

export function colorOf(name?: string): ColorSet {
  if (!name) return COLORS.blue;
  if (COLORS[name]) return COLORS[name];
  // allow raw hex accents
  if (name.startsWith('#')) {
    return { top: name, side: shade(name, -8), dark: shade(name, -18), ink: '#1d1b18', soft: shade(name, 24) };
  }
  return COLORS.blue;
}

export function shade(hex: string, amount: number): string {
  const n = hex.replace('#', '');
  if (n.length !== 6) return hex;
  const num = parseInt(n, 16);
  const r = Math.max(0, Math.min(255, (num >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amount));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function entityBounds(spec: Entity): Bounds {
  const p = project(spec.x, spec.y, spec.lift ?? 0);
  let w = 108;
  let h = 132;
  let dy = 0;
  switch (spec.type) {
    case 'zone':
      w = spec.w ?? 220;
      h = spec.h ?? 140;
      break;
    case 'panel':
    case 'card':
    case 'quote':
      w = 280;
      h = 110 + (spec.lines?.length ?? 2) * 18;
      break;
    case 'people':
      w = 168;
      h = 160;
      dy = 8;
      break;
    case 'timeline':
      w = Math.max(220, (spec.items?.length ?? 4) * 92);
      h = 80;
      break;
    case 'ring':
      w = (spec.r ?? 6) * TILE_X * 2 + 110;
      h = w;
      break;
    case 'queue':
      w = 122;
      h = 140;
      break;
    case 'db':
      w = 106;
      h = 140;
      break;
    case 'term':
      w = 140;
      h = 34;
      break;
    case 'tree':
      w = 200;
      h = Math.max(120, (spec.nodes?.length ?? 3) * 46);
      break;
    case 'device':
      w = 120;
      h = 136;
      break;
    case 'node':
      w = 96;
      h = 126;
      break;
    default:
      break;
  }
  return { x0: p.x - w / 2, y0: p.y - h / 2 + dy, x1: p.x + w / 2, y1: p.y + h / 2 + dy };
}

/** Tighter bounds for the camera: the visual body plus the label below, not the
 * generous hit/obstacle box used for collision avoidance. */
export function cameraBounds(spec: Entity): Bounds {
  const p = project(spec.x, spec.y, spec.lift ?? 0);
  let w = 70;
  let h = 74;
  let dy = 4;
  switch (spec.type) {
    case 'zone':
      return entityBounds(spec);
    case 'panel':
    case 'card':
    case 'quote':
      return entityBounds(spec);
    case 'block':
    case 'server':
      w = 90;
      h = 88;
      break;
    case 'db':
      w = 76;
      h = 106;
      break;
    case 'queue':
      w = 104;
      h = 108;
      break;
    case 'people':
      w = 142;
      h = 116;
      break;
    case 'device':
      w = 104;
      h = 104;
      break;
    case 'ring':
      w = (spec.r ?? 6) * TILE_X * 2 + 44;
      h = w + 24;
      break;
    case 'term':
      w = 136;
      h = 34;
      dy = 0;
      break;
    case 'timeline':
      w = Math.max(200, (spec.items?.length ?? 4) * 86);
      h = 64;
      break;
    case 'tree':
      w = 150;
      h = Math.max(100, (spec.nodes?.length ?? 3) * 42);
      break;
    case 'stack':
      w = 92;
      h = 76;
      break;
    case 'node':
      w = 78;
      h = 90;
      break;
    default:
      break;
  }
  return { x0: p.x - w / 2, y0: p.y - h / 2 + dy, x1: p.x + w / 2, y1: p.y + h / 2 + dy };
}

export function unionBounds(boxes: Bounds[]): Bounds {
  const first = boxes[0] ?? { x0: 0, y0: 0, x1: 100, y1: 100 };
  const b = { ...first };
  for (const box of boxes) {
    b.x0 = Math.min(b.x0, box.x0);
    b.y0 = Math.min(b.y0, box.y0);
    b.x1 = Math.max(b.x1, box.x1);
    b.y1 = Math.max(b.y1, box.y1);
  }
  return b;
}

export interface AnchorBox {
  x: number;
  y: number;
  hw: number;
  hh: number;
}/** Screen-space anchor and visual half-size used for link trimming. */
export function anchorOf(spec: Entity): AnchorBox {
  const p = project(spec.x, spec.y, spec.lift ?? 0);
  let hw = 34;
  let hh = 22;
  switch (spec.type) {
    case 'block':
    case 'server':
      hw = 45;
      hh = 30;
      break;
    case 'db':
      hw = 36;
      hh = 38;
      break;
    case 'queue':
      hw = 52;
      hh = 34;
      break;
    case 'people':
      hw = 30;
      hh = 26;
      break;
    case 'device':
      hw = 50;
      hh = 32;
      break;
    case 'zone':
      hw = (spec.w ?? 220) / 2;
      hh = (spec.h ?? 140) / 2;
      break;
    case 'ring':
      hw = (spec.r ?? 6) * TILE_X;
      hh = hw;
      break;
    case 'panel':
    case 'card':
    case 'quote':
      hw = 125;
      hh = 55;
      break;
    case 'term':
      // Match the drawn pill width (textWidth(label, 11) + 14) so arrowheads
      // land on the pill, not on floating whitespace.
      hw = Math.min(58, (((Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '')).length * 11 * 0.62 + 14) / 2 + 2));
      hh = 12;
      break;
    case 'timeline':
      hw = Math.max(60, ((spec.items?.length ?? 4) - 1) * 46);
      hh = 20;
      break;
    case 'tree':
      hw = 56;
      hh = Math.max(40, ((spec.nodes?.length ?? 3) * 46) / 2);
      break;
    case 'stack':
      hw = 36;
      hh = 20;
      break;
    default:
      hw = 24;
      hh = 24;
  }
  return { x: p.x, y: p.y, hw, hh };
}

/** Intersection of a center-to-target ray with the entity's screen box. */
export function edgePoint(box: AnchorBox, tx: number, ty: number): { x: number; y: number } {
  const dx = tx - box.x;
  const dy = ty - box.y;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: box.x, y: box.y };
  const sx = Math.abs(dx) < 0.01 ? Infinity : box.hw / Math.abs(dx);
  const sy = Math.abs(dy) < 0.01 ? Infinity : box.hh / Math.abs(dy);
  const scale = Math.min(sx, sy);
  return { x: box.x + dx * scale, y: box.y + dy * scale };
}
