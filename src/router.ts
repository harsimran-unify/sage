export type Route =
  | { view: 'atlas' }
  | { view: 'topic'; topic: string }
  | { view: 'lesson'; topic: string; lesson: string; step: number }
  | { view: 'practice'; topic: string }
  | { view: 'exercise'; topic: string; id: string }
  | { view: 'not-found'; path: string };

export function parseRoute(hash = location.hash): Route {
  const raw = hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0) return { view: 'atlas' };
  if (parts[0] !== 't' || !parts[1]) return { view: 'not-found', path: raw };
  const topic = parts[1];
  if (parts.length === 2) return { view: 'topic', topic };
  if (parts[2] === 'practice') {
    if (parts.length === 3) return { view: 'practice', topic };
    return { view: 'exercise', topic, id: parts[3] };
  }
  if (parts.length >= 4) {
    const step = Number.parseInt(parts[3], 10);
    return {
      view: 'lesson',
      topic,
      lesson: parts[2],
      step: Number.isFinite(step) && step > 0 ? step : 1,
    };
  }
  return { view: 'topic', topic };
}

export function navigate(hash: string, replace = false): void {
  const next = hash.startsWith('#') ? hash : `#${hash}`;
  if (replace) {
    history.replaceState(null, '', next);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else if (location.hash === next) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = next;
  }
}

export function lessonHash(topic: string, lesson: string, step: number): string {
  return `#/t/${encodeURIComponent(topic)}/${encodeURIComponent(lesson)}/${step}`;
}

export function practiceHash(topic: string, id: string): string {
  return `#/t/${encodeURIComponent(topic)}/practice/${encodeURIComponent(id)}`;
}
