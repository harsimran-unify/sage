import { describe, expect, it } from 'vitest';
import { entityBounds, project, unionBounds } from '../../src/engine/iso';
import { blobPath, layoutDisciplines, layoutTopics, mulberry32, wrapTitle } from '../../src/atlas/layout';

describe('isometric projection', () => {
  it('places the origin at 0,0', () => {
    expect(project(0, 0)).toEqual({ x: 0, y: 0 });
  });
  it('moves down-right for +x and down-left for +y', () => {
    expect(project(1, 0)).toEqual({ x: 14, y: 7 });
    expect(project(0, 1)).toEqual({ x: 14, y: -7 });
  });
  it('applies lift upwards', () => {
    expect(project(0, 0, 20)).toEqual({ x: 0, y: -20 });
  });
  it('produces sensible entity bounds', () => {
    const b = entityBounds({ type: 'block', x: 0, y: 0 });
    expect(b.x1).toBeGreaterThan(b.x0);
    expect(b.y1).toBeGreaterThan(b.y0);
  });
  it('unions bounds', () => {
    const b = unionBounds([
      { x0: 0, y0: 0, x1: 10, y1: 10 },
      { x0: -5, y0: 4, x1: 2, y1: 30 },
    ]);
    expect(b).toEqual({ x0: -5, y0: 0, x1: 10, y1: 30 });
  });
});

describe('atlas layout', () => {
  it('is deterministic for a seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it('closes blob paths', () => {
    const d = blobPath(100, 100, 80, 7);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
  });
  it('separates topics', () => {
    const entries = ['a', 'b', 'c'].map((id) => ({
      slug: id,
      topic: { id, title: id, subtitle: '', domain: 'general', accent: 'violet', icon: 'spark', modules: [] },
      lessons: [{}, {}],
      lessonById: new Map(),
      practice: [],
    }));
    const items = layoutTopics(entries as never, 1600, 900);
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const d = Math.hypot(items[i].cx - items[j].cx, items[i].cy - items[j].cy);
        expect(d).toBeGreaterThan(Math.max(items[i].r, items[j].r));
      }
    }
  });
  it('wraps long titles to two lines', () => {
    expect(wrapTitle('A very long topic title that should wrap', 16).length).toBe(2);
  });
});

describe('two-level atlas', () => {
  const entry = (slug: string, domain: string, extra: object = {}) => ({
    slug,
    topic: { id: slug, title: slug, subtitle: '', domain, accent: 'green', icon: 'book', modules: [], ...extra },
    lessons: [{}, {}],
    lessonById: new Map(),
    practice: [],
  });

  it('groups topics under their discipline', () => {
    const groups = layoutDisciplines(
      [entry('german', 'language'), entry('spanish', 'language'), entry('system-design', 'system-design')] as never,
      1600,
      900,
    );
    const linguistics = groups.find((g) => g.key === 'linguistics');
    expect(linguistics?.topics.map((t) => t.entry.slug)).toEqual(['german', 'spanish']);
    expect(groups.find((g) => g.key === 'technology')?.topics[0].entry.slug).toBe('system-design');
  });

  it('honours a custom discipline', () => {
    const groups = layoutDisciplines(
      [entry('painting', 'general', { discipline: { id: 'art-media', title: 'Art & Media', color: 'rose' } })] as never,
      1600,
      900,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].discipline.title).toBe('Art & Media');
  });
});
