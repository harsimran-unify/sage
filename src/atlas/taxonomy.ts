import type { Topic } from '../content/schema';

export interface Discipline {
  id: string;
  title: string;
  color: string;
  blurb: string;
}

export const DISCIPLINES: Record<string, Discipline> = {
  'system-design': {
    id: 'technology',
    title: 'Technology',
    color: 'blue',
    blurb: 'How systems are built, scaled and kept alive.',
  },
  language: {
    id: 'linguistics',
    title: 'Linguistics',
    color: 'green',
    blurb: 'Languages, grammar and the shape of speech.',
  },
  philosophy: {
    id: 'humanities',
    title: 'Humanities',
    color: 'violet',
    blurb: 'Questions about knowledge, value and the self.',
  },
  general: {
    id: 'general',
    title: 'General',
    color: 'slate',
    blurb: 'Everything else worth learning.',
  },
};

export function disciplineFor(topic: Topic): Discipline {
  if (topic.discipline) {
    return {
      id: topic.discipline.id,
      title: topic.discipline.title,
      color: topic.discipline.color,
      blurb: topic.discipline.blurb ?? '',
    };
  }
  return DISCIPLINES[topic.domain] ?? DISCIPLINES.general;
}
