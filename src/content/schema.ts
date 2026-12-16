import { z } from 'zod';

export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected lowercase-kebab-case');

export const ChapterSchema = z.enum([
  'setup',
  'problem',
  'solution',
  'technique',
  'tradeoff',
  'insight',
  'recap',
]);

export const ToneSchema = z.enum([
  'sand',
  'blue',
  'red',
  'green',
  'amber',
  'violet',
  'ink',
  'teal',
  'rose',
  'olive',
  'slate',
  'gray',
]);

export const TagSchema = z.object({
  text: z.string(),
  tone: ToneSchema.optional(),
  icon: z.string().optional(),
});

export const EntityTypeSchema = z.enum([
  'block',
  'card',
  'panel',
  'db',
  'server',
  'queue',
  'people',
  'device',
  'zone',
  'ring',
  'quote',
  'term',
  'timeline',
  'tree',
  'stack',
  'node',
]);

export const EntitySchema = z
  .object({
    type: EntityTypeSchema,
    /** Authored per step in grid units. `npm run layout:lesson` may reflow x/y in a
     *  step that adds or removes entities — the engine animates those moves; steps
     *  with no structural change keep the previous layout verbatim. */
    x: z.number().default(0),
    y: z.number().default(0),
    lift: z.number().optional(),
    label: z.union([z.string(), z.array(z.string())]).optional(),
    sub: z.string().optional(),
    title: z.string().optional(),
    lines: z.array(z.string()).optional(),
    color: z.string().optional(),
    glyph: z.string().optional(),
    icon: z.string().optional(),
    tags: z.array(TagSchema).optional(),
    w: z.number().optional(),
    h: z.number().optional(),
    s: z.number().optional(),
    r: z.number().optional(),
    count: z.number().optional(),
    cpu: z.number().optional(),
    heat: z.number().optional(),
    dead: z.boolean().optional(),
    values: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    points: z.array(z.number()).optional(),
    items: z.array(z.string()).optional(),
    nodes: z.array(z.string()).optional(),
    dir: z.enum(['h', 'v']).optional(),
    shape: z.enum(['round', 'paper', 'tape', 'plain']).optional(),
    /** Pin a card/panel to a fixed corner of the stage instead of the world. */
    dock: z.enum(['tr', 'br', 'tl', 'bl']).optional(),
    /** Semantic verb: instead of sliding to a new position, this entity fades
     * out where it stood and re-appears at its new coordinates — for thought
     * experiments where "the same thing, elsewhere" is the point. */
    teleport: z.boolean().optional(),
  })
  .passthrough();

export const LinkSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    via: z.array(z.tuple([z.number(), z.number()])).optional(),
    heads: z.enum(['end', 'both', 'none']).optional(),
    label: z.string().optional(),
    labelAt: z.number().optional(),
    style: z.enum(['solid', 'dashed', 'off']).optional(),
    fail: z.number().optional(),
  })
  .passthrough();

export const FlowSchema = z
  .object({
    route: z.array(z.union([z.string(), z.array(z.string())])),
    rate: z.number().positive().optional(),
    kind: z.string().optional(),
    pattern: z.array(z.string()).optional(),
    bounce: z.boolean().optional(),
    speed: z.number().positive().optional(),
    pick: z.enum(['rr', 'weights']).optional(),
    weights: z.array(z.number()).optional(),
    hold: z.number().optional(),
    /** Semantic verb: a request flood — packets arrive back-to-back as the
     * spawn gate opens (stampede, cache expiry), then settle to `rate`. */
    burst: z.boolean().optional(),
  })
  .passthrough();

export const SceneSchema = z.object({
  entities: z.record(z.string(), EntitySchema),
  links: z.record(z.string(), LinkSchema).default({}),
  flows: z.array(FlowSchema).default([]),
});

export const MetricValueSchema = z.union([z.number(), z.string(), z.null()]);

export const CalloutSchema = z.object({
  kind: z.enum(['tip', 'insight', 'warn', 'next']),
  text: z.string(),
});

export const MotionSchema = z
  .object({
    /** Entities to spotlight on this step; defaults to newly added or changed entities. */
    focus: z.array(z.string()).optional(),
    /** Suppress packet traffic for this step even if the topic normally uses it. */
    quiet: z.boolean().optional(),
    /** Force packet traffic on for this step (e.g. a language dialogue). */
    traffic: z.boolean().optional(),
  })
  .optional();

export const StepSchema = z.object({
  short: z.string(),
  chapter: ChapterSchema,
  title: z.string(),
  body: z.array(z.string()).min(1),
  callout: CalloutSchema.optional(),
  changes: z.array(z.string()).max(6).optional(),
  motion: MotionSchema,
  metrics: z.record(z.string(), MetricValueSchema).default({}),
  scene: SceneSchema,
});

export const MetricDefSchema = z.object({
  key: z.string(),
  label: z.string(),
  fmt: z.enum(['count', 'ms', 'pct', 'rate', 'money', 'text']).default('text'),
});

export const GoalSchema = z.object({
  text: z.string(),
  step: z.number().int().min(0),
});

export const LessonSchema = z.object({
  id: slug,
  title: z.string(),
  summary: z.string(),
  minutes: z.number().int().min(1).max(60),
  level: z.enum(['beginner', 'intermediate', 'advanced']),
  metrics: z.array(MetricDefSchema).min(1).max(6),
  goals: z.array(GoalSchema).min(1).max(8),
  steps: z.array(StepSchema).min(4).max(18),
});

export const ModuleSchema = z.object({
  id: slug,
  title: z.string(),
  lessons: z.array(slug).min(1),
});

export const TopicSchema = z.object({
  id: slug,
  title: z.string(),
  subtitle: z.string(),
  /** Motion temperament, not classification — picks the animation profile
   *  (docs/ANIMATION.md) and the CSS stage skin. Classification lives in
   *  `territory`/`area` below. */
  domain: z.enum(['system-design', 'philosophy', 'language', 'general']),
  accent: z.string(),
  icon: z.string(),
  modules: z.array(ModuleSchema).min(1),
  hidden: z.boolean().optional(),
  /** Atlas classification. Open vocabulary defined in content/taxonomy.json;
   *  an unknown id auto-provisions (validator warns). */
  territory: slug,
  area: slug.optional(),
  atlas: z
    .object({
      x: z.number(),
      y: z.number(),
      weight: z.number().positive().optional(),
    })
    .optional(),
});

/** content/taxonomy.json — the Atlas vocabulary. Territories are the map's big
 *  blobs; areas are optional labeled sub-regions inside a territory. The file is
 *  data, not code: adding a territory or area never touches src/. */
export const AreaSchema = z.object({
  id: slug,
  title: z.string(),
});

export const TaxonomySchema = z.object({
  territories: z
    .array(
      z.object({
        id: slug,
        title: z.string(),
        color: z.string(),
        blurb: z.string().optional(),
        areas: z.array(AreaSchema).optional(),
      }),
    )
    .min(1),
});

const ValuesSchema = z.record(z.string(), z.union([z.string(), z.number()]));

export const QuizSchema = z.object({
  id: slug,
  kind: z.literal('quiz'),
  title: z.string(),
  blurb: z.string(),
  module: slug,
  minutes: z.number().int().min(1).max(20),
  questions: z
    .array(
      z.object({
        q: z.string(),
        options: z.array(z.string()).min(2).max(6),
        answer: z.number().int().min(0),
        why: z.string(),
        see: z.string().optional(),
      }),
    )
    .min(1),
});

export const IncidentSchema = z.object({
  id: slug,
  kind: z.literal('incident'),
  title: z.string(),
  blurb: z.string(),
  lesson: slug,
  minutes: z.number().int().min(1).max(20),
  gauges: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        fmt: z.enum(['count', 'ms', 'pct', 'rate', 'money', 'text']).default('text'),
      }),
    )
    .min(1)
    .max(6),
  brief: z.array(z.string()).min(1),
  ask: z.string(),
  start: z.object({ scene: SceneSchema, values: ValuesSchema }),
  options: z
    .array(
      z.object({
        text: z.string(),
        verdict: z.enum(['bad', 'ok', 'best']),
        title: z.string(),
        why: z.array(z.string()).min(1),
        scene: SceneSchema,
        values: ValuesSchema,
        see: z.string().optional(),
      }),
    )
    .min(2)
    .max(6),
});

export const SpotSchema = z.object({
  id: slug,
  kind: z.literal('spot'),
  title: z.string(),
  blurb: z.string(),
  lesson: slug,
  minutes: z.number().int().min(1).max(20),
  brief: z.array(z.string()).min(1),
  ask: z.string(),
  start: SceneSchema,
  targets: z.record(
    z.string(),
    z.object({
      name: z.string(),
      right: z.boolean(),
      title: z.string(),
      why: z.array(z.string()).min(1),
      see: z.string().optional(),
    }),
  ),
});

export const DrillSchema = z.object({
  id: slug,
  kind: z.literal('drill'),
  title: z.string(),
  blurb: z.string(),
  lesson: slug,
  minutes: z.number().int().min(1).max(20),
  rule: z.string(),
  handy: z.array(z.string()).default([]),
  questions: z
    .array(
      z.object({
        q: z.string(),
        unit: z.string().optional(),
        answer: z.number(),
        tolerance: z.number().positive().optional(),
      }),
    )
    .min(1),
});

export const PracticeSchema = z.discriminatedUnion('kind', [
  QuizSchema,
  IncidentSchema,
  SpotSchema,
  DrillSchema,
]);

export type Chapter = z.infer<typeof ChapterSchema>;
export type Tone = z.infer<typeof ToneSchema>;
export type Tag = z.infer<typeof TagSchema>;
export type Entity = z.infer<typeof EntitySchema>;
export type Link = z.infer<typeof LinkSchema>;
export type Flow = z.infer<typeof FlowSchema>;
export type Scene = z.infer<typeof SceneSchema>;
export type MetricValue = z.infer<typeof MetricValueSchema>;
export type Callout = z.infer<typeof CalloutSchema>;
export type Step = z.infer<typeof StepSchema>;
export type MetricDef = z.infer<typeof MetricDefSchema>;
export type Goal = z.infer<typeof GoalSchema>;
export type Lesson = z.infer<typeof LessonSchema>;
export type Module = z.infer<typeof ModuleSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Values = z.infer<typeof ValuesSchema>;
export type Quiz = z.infer<typeof QuizSchema>;
export type Incident = z.infer<typeof IncidentSchema>;
export type Spot = z.infer<typeof SpotSchema>;
export type Drill = z.infer<typeof DrillSchema>;
export type Practice = z.infer<typeof PracticeSchema>;
