import type { Topic } from '../content/schema';
import rawTaxonomy from '../../content/taxonomy.json';

export interface Area {
  id: string;
  title: string;
  /** True when the topic referenced an id missing from taxonomy.json; the UI
   *  still renders it, and `npm run validate` suggests adding it to the file. */
  provisional?: boolean;
}

export interface Territory {
  id: string;
  title: string;
  color: string;
  blurb: string;
  provisional?: boolean;
  areas: Area[];
}

/** Fallback when a topic declares no territory at all. */
export const FALLBACK_TERRITORY = 'general';

/** Palette rotation for auto-provisioned territories — skips the muted tones
 *  reserved for the General territory and scene grays. */
const PROVISIONAL_COLORS = ['sand', 'green', 'violet', 'orange', 'blue', 'teal', 'rose', 'olive', 'red', 'amber'];

interface RawTerritory {
  id: string;
  title: string;
  color: string;
  blurb?: string;
  areas?: { id: string; title: string }[];
}

const DEFINED: Territory[] = (
  (rawTaxonomy as { territories?: RawTerritory[] }).territories ?? []
).map((t) => ({
  id: t.id,
  title: t.title,
  color: t.color,
  blurb: t.blurb ?? '',
  areas: (t.areas ?? []).map((a) => ({ id: a.id, title: a.title })),
}));

const BY_ID = new Map(DEFINED.map((t) => [t.id, t]));

export function definedTerritories(): Territory[] {
  return DEFINED;
}

function titleCase(id: string): string {
  return id
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function hashColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PROVISIONAL_COLORS[h % PROVISIONAL_COLORS.length];
}

/** Resolve the territory a topic belongs to. Unknown ids auto-provision with a
 *  title-cased name and a stable color, so content is never blocked on
 *  taxonomy edits; `npm run validate` flags them so the file can catch up. */
export function territoryFor(topic: Pick<Topic, 'territory'>): Territory {
  const declared = BY_ID.get(topic.territory);
  if (declared) return declared;
  if (!topic.territory) return fallbackTerritory();
  return {
    id: topic.territory,
    title: titleCase(topic.territory),
    color: hashColor(topic.territory),
    blurb: '',
    provisional: true,
    areas: [],
  };
}

export function fallbackTerritory(): Territory {
  return (
    BY_ID.get(FALLBACK_TERRITORY) ??
    DEFINED[0] ?? {
      id: FALLBACK_TERRITORY,
      title: 'General',
      color: 'slate',
      blurb: 'Everything else worth learning.',
      areas: [],
    }
  );
}

/** Resolve a topic's area within its territory. Unknown ids stay usable (they
 *  render title-cased and are flagged by the validator). */
export function areaFor(topic: Pick<Topic, 'territory' | 'area'>): Area | undefined {
  if (!topic.area) return undefined;
  return areaInTerritory(territoryFor(topic), topic.area);
}

/** Look up an area by id inside a resolved territory, title-casing unknown ids. */
export function areaInTerritory(territory: Territory, id: string): Area {
  return territory.areas.find((a) => a.id === id) ?? { id, title: titleCase(id), provisional: true };
}

/** Stable sort key: taxonomy.json order first, then unknown territories by id. */
export function territoryOrder(id: string): number {
  const i = DEFINED.findIndex((t) => t.id === id);
  return i === -1 ? DEFINED.length + Math.min(999, [...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 999) : i;
}
