import { describe, expect, it } from 'vitest';
import { escapeHtml, formatMetric, plural } from '../../src/ui/dom';

describe('metric formatting', () => {
  it('formats milliseconds and seconds', () => {
    expect(formatMetric(450, 'ms')).toBe('450 ms');
    expect(formatMetric(1500, 'ms')).toBe('1.5 s');
  });
  it('formats percentages and rates', () => {
    expect(formatMetric(42.4, 'pct')).toBe('42%');
    expect(formatMetric(6000, 'rate')).toContain('/ s');
  });
  it('keeps authored strings and dashes', () => {
    expect(formatMetric('3 / 3', 'text')).toBe('3 / 3');
    expect(formatMetric(null, 'count')).toBe('—');
  });
});

describe('copy helpers', () => {
  it('escapes html', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
  });
  it('pluralizes', () => {
    expect(plural(1, 'lesson')).toBe('1 lesson');
    expect(plural(2, 'lesson')).toBe('2 lessons');
  });
});
