import type { Entity } from '../content/schema';
import { colorOf, TONES } from './iso';
import { escapeHtml } from '../ui/dom';

const GLYPHS: Record<string, string> = {
  server: '<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',
  database: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.6 2.4 4 5.2 4 8s-1.4 5.6-4 8c-2.6-2.4-4-5.2-4-8s1.4-5.6 4-8Z"/>',
  bolt: '<path d="M13 2 4.5 13H11l-1 9 8.5-11H12l1-9Z"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22V4.5Z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
  quote: '<path d="M9 7H6a2 2 0 0 0-2 2v4h5V9M20 7h-3a2 2 0 0 0-2 2v4h5V9"/>',
  idea: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2"/><circle cx="17" cy="8" r="2.5"/><path d="M15 21v-2a5 5 0 0 1 6-4.9"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  check: '<path d="m5 13 4 4L19 7"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z"/>',
  scale: '<path d="M12 3v18M5 7h14M7 7l-3 7h6L7 7ZM17 7l-3 7h6l-3-7Z"/>',
  leaf: '<path d="M20 4C11 4 4 8 4 16c0 2 1 4 1 4s7-1 11-5c3-3 4-7 4-11Z"/><path d="M5 20C9 12 14 8 20 4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
  waves: '<path d="M2 8c3 0 3 3 6 3s3-3 6-3 3 3 6 3M2 14c3 0 3 3 6 3s3-3 6-3 3 3 6 3"/>',
  inbox: '<path d="M4 4h16v12h-5l-2 3h-2l-2-3H4V4Z"/><path d="M4 12h4l2 3h4l2-3h4"/>',
  route: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h6a4 4 0 0 1 0 8H9a4 4 0 0 0 0 8h2"/>',
  heart: '<path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.3a5 5 0 0 0 0-7.1Z"/>',
  brain: '<path d="M9 3a3 3 0 0 0-3 3 3 3 0 0 0-1 5.8V15a4 4 0 0 0 4 4V3ZM15 3a3 3 0 0 1 3 3 3 3 0 0 1 1 5.8V15a4 4 0 0 1-4 4V3Z"/>',
};

function glyph(name: string | undefined, x: number, y: number, scale = 1, color = '#34302b'): string {
  const path = GLYPHS[name ?? ''] ?? GLYPHS.server;
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</g>`;
}

function shadow(cx: number, cy: number, rx: number, ry: number): string {
  return `<ellipse class="ent-shadow" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#1d1b18" opacity=".07"/>`;
}

/** Anchor glow behind the drawn art (scene.ts supplies #ent-halo-grad; CSS fades
 * it in for focus states, so it starts fully transparent). */
function halo(r = 58): string {
  return `<circle class="ent-halo" r="${r}" fill="url(#ent-halo-grad)" opacity="0"/>`;
}

/** Approximate rendered text width. Shared with the layout tooling
 * (scripts/layout-core.ts) so modeled extents match drawn extents. */
export function textWidth(text: string, size: number): number {
  return Math.max(18, text.length * size * 0.62);
}

export function wrapLine(text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) {
      out.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

function pill(
  text: string,
  x: number,
  y: number,
  opts: { size?: number; tone?: string; strong?: boolean } = {},
): string {
  const size = opts.size ?? 10.5;
  const w = textWidth(text, size) + 14;
  const h = size + 9;
  // Paint comes from CSS (.pill-rect/.pill-text); strong pills opt into their
  // inverted look via the .pill--strong modifier instead of inline fills.
  return `<g class="pill${opts.strong ? ' pill--strong' : ''}"><rect class="pill-rect" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" stroke-width="1.2"/><text class="pill-text" x="${x}" y="${y + size * 0.34}" text-anchor="middle" font-family="inherit" font-size="${size}" font-weight="700" letter-spacing=".2">${escapeHtml(text)}</text></g>`;
}

function labelBlock(spec: Entity, y: number): string {
  const lines = spec.label == null ? [] : Array.isArray(spec.label) ? spec.label : [spec.label];
  let out = '';
  let cursor = y;
  for (const line of lines) {
    const w = textWidth(line, 12) + 18;
    out += `<g class="ent-label"><rect class="lbl-rect" x="${-w / 2}" y="${cursor - 9}" width="${w}" height="20" rx="6" stroke-width="1.4"/><text class="lbl-text" x="0" y="${cursor + 5}" text-anchor="middle" font-family="inherit" font-size="12" font-weight="700">${escapeHtml(line)}</text></g>`;
    cursor += 24;
  }
  if (spec.sub) {
    out += `<text class="ent-sub" x="0" y="${cursor + 3}" text-anchor="middle" font-family="inherit" font-size="10.5" font-weight="500">${escapeHtml(spec.sub)}</text>`;
  }
  return out;
}

function tagsBlock(spec: Entity, y: number): string {
  if (!spec.tags?.length) return '';
  let out = '';
  let x = 0;
  const gap = 6;
  const widths = spec.tags.map((t) => textWidth(t.text, 9.5) + 15);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (spec.tags.length - 1);
  x = -total / 2;
  spec.tags.forEach((tag, i) => {
    const w = widths[i];
    const tone = TONES[tag.tone ?? 'amber'] ?? TONES.amber;
    out += `<rect x="${x}" y="${y - 10.5}" width="${w}" height="19" rx="5" fill="${tone.fill}" stroke="${tone.stroke}" stroke-width="1.1"/><text x="${x + w / 2}" y="${y + 3}" text-anchor="middle" font-family="inherit" font-size="9.5" font-weight="700" fill="${tone.text}">${escapeHtml(tag.text)}</text>`;
    x += w + gap;
  });
  return out;
}

function isoBox(width: number, height: number, depth: number, spec: Entity): string {
  const c = colorOf(spec.color);
  const W = width;
  const H = height;
  const D = depth;
  const top = `0 ${-H} ${W / 2} ${-H + D} 0 ${-H + D * 2} ${-W / 2} ${-H + D}`;
  const left = `M${-W / 2} ${-H + D} L0 ${-H + D * 2} L0 ${-H + D * 2 + H * 0.72} L${-W / 2} ${-H + D + H * 0.72} Z`;
  const right = `M${W / 2} ${-H + D} L0 ${-H + D * 2} L0 ${-H + D * 2 + H * 0.72} L${W / 2} ${-H + D + H * 0.72} Z`;
  const base = -H + D * 2 + H * 0.72;
  const dead = spec.dead ? ' opacity=".55"' : '';
  // Vents live on the left face so the icon can own the right face.
  const vents =
    spec.type === 'server'
      ? `<g opacity=".5" stroke="${c.ink}" stroke-width="1.2" stroke-linecap="round">
          <path d="M${-W / 2 + 8} ${base - 9}H-8"/>
          <path d="M${-W / 2 + 8} ${base - 17}H-8"/>
          <path d="M${-W / 2 + 8} ${base - 25}H-8"/>
        </g>`
      : '';
  // Icon centered on the right face: glyph() draws a 24-unit icon box, so its
  // center sits at (x + 12*s, y + 12*s) — pin that to (W/4, previous center).
  const gs = 1.5;
  return `<g${dead}>
    ${shadow(0, 24, 42, 11)}
    <polygon points="${top}" fill="${c.top}" stroke="${c.ink}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="${left}" fill="${c.side}" stroke="${c.ink}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="${right}" fill="${c.dark}" stroke="${c.ink}" stroke-width="1.5" stroke-linejoin="round"/>
    ${vents}
    ${glyph(spec.glyph ?? 'server', W / 4 - 12 * gs, -H + D + H * 0.34 - 12 * (gs - 1.3), gs, c.ink)}
    ${spec.dead ? `<path d="M-10 ${base - 18} l20 20 M10 ${base - 18} l-20 20" stroke="#8f2a22" stroke-width="3" stroke-linecap="round"/>` : ''}
  </g>`;
}

export function renderEntity(spec: Entity): string {
  switch (spec.type) {
    case 'block':
      // Tag row hangs 13 below the box apex (-H = -44), matching the db gap.
      return `${halo()}<g class="ent-art">${isoBox(78, 44, 17, spec)}</g>${tagsBlock(spec, -57)}${labelBlock(spec, 40)}`;
    case 'server':
      return `${halo()}<g class="ent-art">${isoBox(72, 42, 16, spec)}</g>${tagsBlock(spec, -55)}${labelBlock(spec, 38)}`;
    case 'db': {
      const c = colorOf(spec.color ?? 'violet');
      return `<g>
        ${halo()}
        <g class="ent-art">
          ${shadow(0, 29, 31, 9)}
          <ellipse cx="0" cy="-28" rx="28" ry="10" fill="${c.top}" stroke="${c.ink}" stroke-width="1.5"/>
          <path d="M-28-28v46c0 6 12.5 10 28 10s28-4 28-10v-46" fill="${c.side}" stroke="${c.ink}" stroke-width="1.5"/>
          <ellipse cx="0" cy="18" rx="28" ry="10" fill="${c.dark}" stroke="${c.ink}" stroke-width="1.5"/>
          <path d="M-28-9c0 6 12.5 10 28 10s28-4 28-10" fill="none" stroke="${c.ink}" stroke-width="1.1" opacity=".45"/>
          ${glyph('database', 0, -6, 1.02, c.ink)}
        </g>
        ${tagsBlock(spec, -56)}${labelBlock(spec, 48)}
      </g>`;
    }
    case 'queue': {
      const c = colorOf(spec.color ?? 'orange');
      const items = spec.items ?? ['·', '·', '·'];
      return `<g>
        ${halo()}
        <g class="ent-art">
          ${shadow(0, 33, 47, 11)}
          <rect x="-43" y="-23" width="86" height="52" rx="7" fill="${c.side}" stroke="${c.ink}" stroke-width="1.5"/>
          <rect x="-43" y="-23" width="86" height="16" rx="7" fill="${c.top}" stroke="${c.ink}" stroke-width="1.5"/>
          ${items.map((it, i) => `<rect x="${-34 + i * 24}" y="1" width="19" height="19" rx="3" fill="#fbf7f1" stroke="${c.ink}" stroke-width="1.1"/><text x="${-24.5 + i * 24}" y="14.5" text-anchor="middle" font-family="inherit" font-size="9" fill="${c.ink}">${escapeHtml(it)}</text>`).join('')}
          ${glyph('inbox', 0, -15, 0.6, c.ink)}
        </g>
        ${tagsBlock(spec, -32)}${labelBlock(spec, 47)}
      </g>`;
    }
    case 'people': {
      const c = colorOf(spec.color ?? 'green');
      const parsed = spec.count == null ? 7 : typeof spec.count === 'number' ? spec.count : Number.parseInt(String(spec.count).replace(/[^\d]/g, ''), 10);
      const shown = Number.isFinite(parsed) && parsed >= 1 && parsed <= 7 ? Math.round(parsed) : 7;
      const spots: [number, number][] = [
        [0, -2],
        [-18, -2],
        [18, -2],
        [-34, -2],
        [34, -2],
        [-11, 16],
        [11, 16],
      ];
      const persons = spots.slice(0, shown).map(([x, y]) => `<g transform="translate(${x} ${y})"><circle cx="0" cy="-11" r="6.2" fill="${c.top}" stroke="${c.ink}" stroke-width="1.2"/><path d="M-9 11c0-7 4-11.2 9-11.2s9 4.2 9 11.2Z" fill="${c.side}" stroke="${c.ink}" stroke-width="1.2"/></g>`).join('');
      return `<g>${halo()}<g class="ent-art">${shadow(0, 22, 61, 12)}${persons}${spec.count ? pill(`${typeof spec.count === 'number' ? spec.count.toLocaleString() : spec.count}`, 0, 38, { size: 10, tone: 'green' }) : ''}</g>${tagsBlock(spec, -34)}${labelBlock(spec, spec.count ? 58 : 44)}</g>`;
    }
    case 'device': {
      const c = colorOf(spec.color ?? 'sand');
      return `<g>${halo()}<g class="ent-art">${shadow(0, 22, 49, 9)}<rect x="-38" y="-38" width="76" height="50" rx="5" fill="${c.top}" stroke="${c.ink}" stroke-width="1.5"/><rect x="-32" y="-32" width="64" height="38" rx="2" fill="#fbf7f1" stroke="${c.ink}" stroke-width="1"/><path d="M-47 12h94l-9 11h-76Z" fill="${c.side}" stroke="${c.ink}" stroke-width="1.5" stroke-linejoin="round"/>${glyph(spec.glyph ?? 'globe', 0, -12, 0.95, c.ink)}</g>${tagsBlock(spec, -50)}${labelBlock(spec, 46)}</g>`;
    }
    case 'zone': {
      const c = colorOf(spec.color ?? 'gray');
      const w = spec.w ?? 220;
      const h = spec.h ?? 140;
      return `<g class="ent-art"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="18" fill="${c.soft}" fill-opacity=".42" stroke="${c.dark}" stroke-width="1.5" stroke-dasharray="7 5"/>${spec.label ? `<text x="${-w / 2 + 12}" y="${-h / 2 + 17}" font-family="inherit" font-size="9.5" font-weight="700" letter-spacing=".8" fill="#6f6961">${escapeHtml(Array.isArray(spec.label) ? spec.label.join(' ') : spec.label).toUpperCase()}</text>` : ''}</g>`;
    }
    case 'ring': {
      const c = colorOf(spec.color ?? 'amber');
      const r = (spec.r ?? 6) * 14;
      const nodes = spec.nodes ?? ['A', 'B', 'C', 'D'];
      const nodeEls = nodes.map((n, i) => {
        const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        return `<circle cx="${x}" cy="${y}" r="9" fill="${c.top}" stroke="${c.ink}" stroke-width="1.4"/><text x="${x}" y="${y + 3}" text-anchor="middle" font-family="inherit" font-size="8.5" font-weight="700" fill="${c.ink}">${escapeHtml(n)}</text>`;
      }).join('');
      return `<g>${halo()}<g class="ent-art"><circle r="${r}" fill="none" stroke="${c.dark}" stroke-width="2" stroke-dasharray="4 4"/>${nodeEls}</g>${labelBlock(spec, r + 26)}</g>`;
    }
    case 'panel':
    case 'card': {
      const c = colorOf(spec.color ?? 'paper');
      const w = 250;
      const lines = (spec.lines ?? []).flatMap((line) => wrapLine(line, 38));
      const h = 42 + lines.length * 16 + 12;
      return `${halo()}<g transform="translate(${-w / 2} ${-h / 2})">
        <g class="ent-art">
          <rect x="6" y="6" width="${w}" height="${h}" rx="10" fill="#1d1b18" opacity=".12"/>
          <rect x="0" y="0" width="${w}" height="${h}" rx="10" fill="${c.top}" stroke="#1d1b18" stroke-width="1.5"/>
          <rect x="0" y="0" width="${w}" height="32" rx="10" fill="${c.soft}" stroke="#1d1b18" stroke-width="1.5"/>
          <rect x="0" y="24" width="${w}" height="8" fill="${c.soft}" stroke="none"/>
          ${glyph(spec.glyph ?? 'book', 18, 16, 0.62, '#34302b')}
          <text x="34" y="20" font-family="inherit" font-size="10" font-weight="800" letter-spacing=".7" fill="#34302b">${escapeHtml((spec.title ?? (Array.isArray(spec.label) ? spec.label[0] : spec.label) ?? '').toUpperCase().slice(0, 34))}</text>
          ${lines.map((line, i) => `<text x="14" y="${50 + i * 16}" font-family="inherit" font-size="10" font-weight="500" fill="#34302b">${escapeHtml(line)}</text>`).join('')}
        </g>
        ${tagsBlock(spec, -12)}
      </g>`;
    }
    case 'quote': {
      const c = colorOf(spec.color ?? 'sand');
      const lines = (spec.lines ?? []).flatMap((line) => wrapLine(line, 36));
      const h = 44 + lines.length * 18;
      return `${halo()}<g class="ent-art" transform="translate(-125 ${-h / 2})"><rect x="6" y="6" width="250" height="${h}" rx="8" fill="#1d1b18" opacity=".14"/><rect width="250" height="${h}" rx="8" fill="${c.soft}" stroke="#1d1b18" stroke-width="1.5"/><text x="14" y="34" font-family="Georgia,serif" font-size="34" fill="${c.dark}">“</text>${lines.map((line, i) => `<text x="36" y="${30 + i * 18}" font-family="inherit" font-size="10.5" font-style="italic" fill="#34302b">${escapeHtml(line)}</text>`).join('')}${spec.sub ? `<text x="14" y="${34 + lines.length * 18}" font-family="inherit" font-size="9" fill="#6f6961">— ${escapeHtml(spec.sub)}</text>` : ''}</g>`;
    }
    case 'term': {
      const text = Array.isArray(spec.label) ? spec.label.join(' ') : (spec.label ?? '');
      return `${halo(20)}<g class="ent-art">${pill(text, 0, 0, { size: 11, tone: 'green', strong: false })}</g>`;
    }
    case 'timeline': {
      const items = spec.items ?? [];
      const gap = 92;
      const w = Math.max(1, items.length - 1) * gap;
      return `<g>${halo()}<g class="ent-art"><path d="M${-w / 2} 0H${w / 2}" stroke="#8f877c" stroke-width="1.5"/>${items.map((it, i) => {
        const x = -w / 2 + i * gap;
        return `<circle cx="${x}" cy="0" r="4.5" fill="#fbf7f1" stroke="#1d1b18" stroke-width="1.4"/><text x="${x}" y="18" text-anchor="middle" font-family="inherit" font-size="8.8" font-weight="600" fill="#34302b">${escapeHtml(it)}</text>`;
      }).join('')}${spec.label ? `<text x="0" y="-14" text-anchor="middle" font-family="inherit" font-size="9.5" font-weight="700" fill="#6f6961">${escapeHtml(Array.isArray(spec.label) ? spec.label.join(' ') : spec.label)}</text>` : ''}</g></g>`;
    }
    case 'tree': {
      const nodes = spec.nodes ?? [];
      return `<g>${halo()}<g class="ent-art">${nodes.map((n, i) => {
        const y = -((nodes.length - 1) * 23) + i * 46;
        const w = textWidth(n, 10) + 22;
        return `${i > 0 ? `<path d="M0 ${y - 46 + 10}V${y - 10}" stroke="#8f877c" stroke-width="1.4"/>` : ''}<rect x="${-w / 2}" y="${y - 10}" width="${w}" height="20" rx="10" fill="#fbf7f1" stroke="#1d1b18" stroke-width="1.3"/><text x="0" y="${y + 3.4}" text-anchor="middle" font-family="inherit" font-size="9.5" font-weight="600" fill="#34302b">${escapeHtml(n)}</text>`;
      }).join('')}${spec.label ? `<text x="0" y="${(nodes.length * 46) / 2 + 12}" text-anchor="middle" font-family="inherit" font-size="9" fill="#6f6961">${escapeHtml(Array.isArray(spec.label) ? spec.label.join(' ') : spec.label)}</text>` : ''}</g></g>`;
    }
    case 'stack': {
      const c = colorOf(spec.color ?? 'teal');
      return `<g>${halo()}<g class="ent-art">${shadow(0, 6, 40, 7)}${[2, 1, 0].map((i) => `<path d="M${-36 + i * 4} ${-8 - i * 12} L0 ${-18 - i * 12} L${36 - i * 4} ${-8 - i * 12} L0 ${2 - i * 12} Z" fill="${i === 0 ? c.top : i === 1 ? c.side : c.dark}" stroke="${c.ink}" stroke-width="1.3"/>`).join('')}</g>${labelBlock(spec, 34)}</g>`;
    }
    case 'node':
    default: {
      const c = colorOf(spec.color ?? 'blue');
      return `<g>${halo()}<g class="ent-art">${shadow(0, 30, 31, 8)}<circle r="27" fill="${c.top}" stroke="${c.ink}" stroke-width="1.5"/>${glyph(spec.glyph ?? 'spark', 0, 0, 0.95, c.ink)}</g>${labelBlock(spec, 46)}</g>`;
    }
  }
}
