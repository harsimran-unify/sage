import { readJson, writeJson } from '../lib/storage';

export interface Progress {
  done: string[];
  last: { lessonId: string; step: number } | null;
  recent: { lessonId: string; step: number }[];
}

export interface AtlasLast {
  topic: string;
  lessonId: string;
  step: number;
}

const key = (topic: string): string => `sage:progress:${topic}`;

export function getProgress(topic: string): Progress {
  const raw = readJson<Partial<Progress>>(key(topic), {});
  return {
    done: Array.isArray(raw.done) ? raw.done.filter((x): x is string => typeof x === 'string') : [],
    last:
      raw.last && typeof raw.last.lessonId === 'string' && typeof raw.last.step === 'number'
        ? raw.last
        : null,
    recent: Array.isArray(raw.recent) ? raw.recent.slice(0, 6) : [],
  };
}

export function markVisited(topic: string, lessonId: string, step: number): void {
  const p = getProgress(topic);
  p.last = { lessonId, step };
  p.recent = [{ lessonId, step }, ...p.recent.filter((r) => r.lessonId !== lessonId)].slice(0, 6);
  writeJson(key(topic), p);
  writeJson('sage:last', { topic, lessonId, step });
}

export function markDone(topic: string, lessonId: string): void {
  const p = getProgress(topic);
  if (!p.done.includes(lessonId)) {
    p.done.push(lessonId);
    writeJson(key(topic), p);
  }
}

export function isDone(topic: string, lessonId: string): boolean {
  return getProgress(topic).done.includes(lessonId);
}

export function getAtlasLast(): AtlasLast | null {
  const v = readJson<AtlasLast | null>('sage:last', null);
  return v && typeof v.topic === 'string' && typeof v.lessonId === 'string' ? v : null;
}

export interface PracticeResult {
  done: boolean;
  best?: number;
  of?: number;
  firstTry?: boolean;
  misses?: number;
}

export function getPracticeResults(topic: string): Record<string, PracticeResult> {
  return readJson<Record<string, PracticeResult>>(`sage:practice:${topic}`, {});
}

export function savePracticeResult(topic: string, id: string, result: PracticeResult): void {
  const all = getPracticeResults(topic);
  all[id] = { ...all[id], ...result };
  writeJson(`sage:practice:${topic}`, all);
}
