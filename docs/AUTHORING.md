# Authoring a Sage topic

Sage is a private library of interactive courses. A **topic** is a folder of JSON. The app discovers it automatically; there is no database, CMS, or public generator. Claude (or a human) authors the files, the validator enforces the shape, and the atlas picks the topic up.

The quality bar is the *designed-to-scale* unit: **one idea per step, ~78 words, one diagram delta, 8–14 steps per lesson, always a recap.**

Start with the operator handbook `docs/ADDING-A-TOPIC.md` (planning, layout, motion, visual QA, definition of done). If another AI will draft the content, give it `docs/AI-CONTENT-PROMPT.md`; its `{ "files": { path: json } }` output is saved under `content/topics/<slug>/` and then validated like any other draft.

---

## 1. Create the folder

```bash
npm run new:topic -- <slug> "Title" [territory] [accent] [icon] [--area id] [--motion domain]
# example:
npm run new:topic -- philosophy "Philosophy" humanities violet brain
# example with an area (shows as a labeled ring on the Atlas):
npm run new:topic -- machine-learning "Machine Learning" technology teal spark --area ai --motion system-design
```

Territories come from `content/taxonomy.json` (`technology`, `linguistics`, `humanities`, `general` today; unknown ids auto-provision — `npm run validate` will remind you to define them).
`--motion` (default `general`) picks the animation temperament: `system-design | philosophy | language | general`.
Accent: `sand | green | violet | orange | blue | teal | rose | olive | slate | red | amber | gray | #hex`.
Icon: `server, database, globe, bolt, lock, book, quote, idea, people, arrow, check, clock, search, chat, scale, leaf, gear, spark, waves, inbox, route, heart, brain`.

The scaffolder writes a valid 5-step lesson and a 2-question quiz. Replace them; keep the structure.

```
content/topics/<slug>/
  topic.json
  lessons/<lesson-id>.json
  practice/<practice-id>.json       # optional but expected
```

---

## 2. topic.json

```json
{
  "id": "philosophy",
  "title": "Philosophy",
  "subtitle": "One sentence that tells the learner what this territory is.",
  "domain": "general",
  "territory": "humanities",
  "accent": "violet",
  "icon": "brain",
  "modules": [
    { "id": "start", "title": "Starting points", "lessons": ["what-is-philosophy"] }
  ],
  "atlas": { "x": 0.5, "y": 0.5 }
}
```

- 3–8 modules; 2–6 lessons each; first module 2+ lessons.
- `lessons` order is the course order. Every lesson file must be listed exactly once.
- `atlas` is optional; `x`/`y` are normalized 0–1 and override the generated map position.
- `hidden: true` keeps a topic out of the Atlas while still validating it (used by the `example` template).
- There are no motion or card settings at topic level: `motion` lives on individual **steps** (see §3 and `docs/ANIMATION.md`), and `dock: "br"` lives on a standalone **card** entity (see §4).
- Cards (`card`, `panel`, `quote`) are annotation surfaces. If several share a scene, run `npm run layout:cards` to move them into a right-hand rail; for a fixed bottom-right reference card use `"dock": "br"` on a standalone card (no links to it).

### Territory & area (the Atlas classification)

Classification is open vocabulary, defined in **`content/taxonomy.json`** — adding a territory or area never touches `src/`:

- `territory` (required, kebab-case): which big map blob the topic joins. Current ids: `technology`, `linguistics`, `humanities`, `general`.
- `area` (optional, kebab-case): a labeled sub-region inside the territory. When a territory's topics declare two or more distinct areas, each area draws a dashed ring with a title pill on the Atlas map, and the topic list groups cards under the area name. Example: `"territory": "technology", "area": "ai"` puts Machine Learning inside a dashed **AI** ring in Technology.
- Topics **without** an `area` sit unlabeled near the territory's label — a territory needs no areas at all.
- An unknown `territory`/`area` id still renders (title-cased, auto-colored) and `npm run validate` warns, so a typo can never block content. Add the id to `content/taxonomy.json` to control its title, color and blurb; territory array order is the map's display order.
- `domain` is **not** classification: it picks the motion temperament and stage skin (`system-design`, `philosophy`, `language`, `general` — see `docs/ANIMATION.md`). Use `general` unless the lesson scenes are genuinely system-shaped, philosophy-quiet, or language-quiet.

To create a new territory (e.g. Art & Media), add a block to `content/taxonomy.json`:

```json
{ "id": "art-media", "title": "Art & Media", "color": "rose", "blurb": "Images, sound and the things we make.", "areas": [] }
```

`color` is a palette name or a hex string. Declare areas you plan to use even before any topic references them — unused areas render nothing.

## 3. Lesson

```json
{
  "id": "what-is-philosophy",
  "title": "What is philosophy?",
  "summary": "One line for the course list.",
  "minutes": 9,
  "level": "beginner",
  "metrics": [
    { "key": "questions", "label": "Questions", "fmt": "count" },
    { "key": "certainty", "label": "Certainty", "fmt": "pct" },
    { "key": "tools", "label": "Tools", "fmt": "count" }
  ],
  "goals": [
    { "text": "Name the kind of question philosophy asks", "step": 0 },
    { "text": "See why the obvious answer fails", "step": 2 },
    { "text": "Use one tool on a new question", "step": 5 },
    { "text": "Say what philosophy is not", "step": 8 }
  ],
  "steps": [ … ]
}
```

- `metrics`: 3–5 stable keys, reused on **every** step. The HUD is a comparison table; values may start as `"—"` or `null`.
- `goals`: 4–6; `step` is a **0-based step index**; a goal checks when the learner reaches that step and never unchecks.
- `minutes`: 8–15.
- `level`: `beginner | intermediate | advanced`.

### Step

```json
{
  "short": "The snag",
  "chapter": "problem",
  "title": "The obvious answer fails",
  "body": [
    "Two short paragraphs. The first names the situation; the second makes the claim.",
    "Use <b>bold</b>, <em>emphasis</em>, <code>tokens</code>, and <span class=\"term\">terms</span> sparingly."
  ],
  "callout": { "kind": "insight", "text": "One sentence worth remembering." },
  "changes": ["+ The hidden assumption", "~ Certainty 80% → 40%"],
  "metrics": { "questions": 2, "certainty": 40, "tools": 1 },
  "scene": { "entities": { }, "links": { }, "flows": [ ] }
}
```

- `chapter`: `setup | problem | solution | technique | tradeoff | insight | recap`.
- Body: **40–90 words total**, 1–2 paragraphs (never more than 3).
- `callout.kind`: `tip | insight | warn | next`. One per step, most steps.
- `changes`: 0–4 items. Prefix `+` (added), `~` (modified), `−`/`-` (removed). This is the learner's diff of the diagram.
- Last step **must** be `recap`, with `changes: []` and a settled (usually slightly trimmed) scene. Body stays 1–2 short paragraphs; a `next` callout can preview the next lesson.

### Narrative arc

The strongest lessons repeat a loop **problem → solution → technique** 2–3 times, then close with a recap. Mix in a `setup` opener, a `tradeoff` or `insight` wherever the synthesis is the point. A 10-step shape that works:

1. setup/problem — the question
2. technique — the first move
3. problem — the snag
4. solution — the move that fixes it
5. technique — the mechanism
6. tradeoff — what it costs
7. problem — a case that breaks it
8. solution — the repair
9. insight — the pattern
10. recap — the takeaway

---

## 4. Scene DSL

Coordinates are **grid units**. The renderer projects `screenX = 14*(x+y)`, `screenY = 7*(x-y) - lift`. Positive `x` goes down-right on screen; positive `y` goes down-left. The camera frames the **current step's** measured content and smoothly refits when a step adds content outside the frame, so keep each lesson compact: roughly `-12..12` on each axis. Rough spacing to aim for: blocks/servers ~6 units apart, db/queue ~6–8, people ~8–10, cards ≥6 from anything — `npm run layout:lesson` refines positions to even spacing automatically. Entities keep the same x/y across steps unless the layout pass reflowed them in the step that adds or removes a node (those moves animate as part of the step). Never leave empty slots for nodes that only appear in later steps — each step is laid out for its own content.

Connected nodes that share x or y sit on the same isometric axis and get a straight connector; others get a straight diagonal when the path is clear or a 90° elbow route when blocked or given `via`.

```json
"scene": {
  "entities": {
    "users": { "type": "people", "x": -4, "y": -6, "count": "20,000", "label": "learners" },
    "app":   { "type": "block", "x": 0, "y": 0, "label": "App", "glyph": "server", "color": "blue" },
    "db":    { "type": "db", "x": 4, "y": 4, "label": "database", "color": "violet" }
  },
  "links": {
    "ua": { "from": "users", "to": "app", "heads": "end" },
    "ad": { "from": "app", "to": "db", "heads": "both", "label": "query" }
  },
  "flows": [
    { "route": ["ua", "ad"], "rate": 1.4, "kind": "req" }
  ]
}
```

### Entity types

| type | use | useful props |
|---|---|---|
| `block` | a server, service, actor, concept box | `label`, `sub`, `glyph`, `color`, `tags`, `dead` |
| `server` | server with slots | same as block |
| `db` | database cylinder | `label`, `color`, `tags` |
| `queue` | queue with item slots | `items: ["job","job"]`, `label` |
| `people` | a crowd | `count` (number: 1–7 figures; larger shows a crowd of 7 + pill), `label`, `color` |
| `device` | laptop/phone | `label`, `glyph` |
| `zone` | dashed group boundary; `w`/`h` are **screen px** | `label`, `color`, `w`, `h` |
| `ring` | ring topology | `nodes: ["A","B","C"]`, `r` (grid units), `label` |
| `panel` / `card` | paper card, 250 px wide | `title`, `lines: []`, `glyph`, `color`, `dock: "br"` for a standalone fixed card |
| `quote` | quotation card | `lines: []`, `sub` (attribution), `color` |
| any entity | — | `teleport: true` — fade out where it stood, reappear at the new coordinates (role promotions, copied persons; see `docs/ANIMATION.md` § Semantic verbs) |
| `term` | small pill | `label` |
| `timeline` | horizontal timeline | `items: ["1900","1950","2000"]`, `label` |
| `tree` | vertical connected nodes | `nodes: ["root","branch","leaf"]` |
| `stack` | layered plates | `label` |
| `node` | circular node | `label`, `glyph` |

Common props: `x`, `y`, `lift`, `label` (string or `[line1, line2]`), `sub`, `tags: [{text, tone}]` (`tone`: red/amber/green/blue/violet/gray/ink/sand/teal/rose/olive/slate), `color`, `glyph` (one of `server, database, globe, bolt, lock, book, quote, idea, people, arrow, check, clock, search, chat, scale, leaf, gear, spark, waves, inbox, route, heart, brain`), `dead`, `dock` (`tr | br | tl | bl`, standalone cards only).

### Links

```json
{ "from": "app", "to": "db", "via": [[2,2]], "heads": "end", "label": "SELECT", "labelAt": 0.6, "style": "dashed" }
```

- `from`/`to` must be entity ids in the same scene.
- Routing: direct links render as a single straight line unless another entity blocks them; blocked links and links with `via` get 90° corners along the iso grid axes. There is no auto-bow.
- `via`: array of `[x,y]` grid waypoints for deliberate elbow routes.
- `heads`: `end | both | none`.
- `style`: `solid | dashed | off`.
- `labelAt`: 0–1; labels are kept close to the line (small offsets preferred).

### Flows (packets)

```json
{ "route": ["ua", "ad"], "rate": 1.4, "kind": "req", "pattern": ["req","heavy","req"], "bounce": true }
```

- `route`: link ids in order; each must exist.
- `kind`: `req | res | heavy | write | ping | slow | msg | kill`.
- `pick: "weights"` + `weights: [0.6,0.3,0.1]` for weighted routing (rare).
- `bounce`: packet does one round trip, then leaves (max 3 packets per flow at once).
- `burst`: a request flood — packets arrive back-to-back as the gate opens, 35% faster, then settle to `rate` (stampedes, cache expiry).
- `rate`: packets per second (0.5–1.5 is readable).
- Traffic is on by default only in `system-design` topics, and only on `problem`/`solution`/`technique` chapters. Do not author flows for philosophy/language/general topics unless one step explicitly needs `"motion": { "traffic": true }`.
- No flow needed if the step is about structure, not traffic.

### Scene economy

- 2–9 entities, 0–9 links, 0–5 flows.
- **Add or change at most 2–3 entities per step** (`motion:report` flags more than 3 as busy). 77.8% of the reference course's transitions add 0–2 entities.
- Reuse ids across steps so the engine can animate changes instead of replacing the scene; keep each id's `x`/`y` fixed across steps — `layout:lesson` may reflow them when a step adds or removes a node, and those moves animate at 520 ms.
- Delete entities when the narrative narrows (`− Server C down`), not just add.
- Recap: zero changes; often a trimmed summary, not the full peak diagram.
- Keep the lesson compact (roughly `-12..12`): the camera frames each step and smoothly refits when content grows; a wide map shrinks text.
- Author only the current step's entities/links; never leave blank slots for later steps. The camera makes room when they arrive.
- Prefer straight connectors: put linked nodes on a shared x or y; blocked/`via` links turn 90° on the iso grid.

---

## 5. Practice

Each topic should have at least one exercise per module: a **quiz** (5 questions) and, where it fits, an **incident**, **spot**, or **drill**.

### Quiz

```json
{
  "id": "check-intro",
  "kind": "quiz",
  "title": "Quick check: starting points",
  "blurb": "Five questions on the first module.",
  "module": "start",
  "minutes": 3,
  "questions": [
    { "q": "…", "options": ["A","B","C","D"], "answer": 2, "why": "One explanation.", "see": "what-is-philosophy/3" }
  ]
}
```

`answer` is a 0-based index. `see` is `lesson-id/step` (1-based step) or a hash.

### Incident

Choose-one-of-four; each option carries a counterfactual scene and metric values.

```json
{
  "id": "db-melting", "kind": "incident", "title": "The database is melting",
  "blurb": "…", "lesson": "caching", "minutes": 3,
  "gauges": [{ "key": "p95", "label": "Page load", "fmt": "ms" }],
  "brief": ["Two paragraphs of situation."],
  "ask": "What do you do first?",
  "start": { "scene": { … }, "values": { "p95": 450 } },
  "options": [
    { "text": "Add a cache", "verdict": "best", "title": "That’s the fix",
      "why": ["Why it works.", "Why it is the first move."],
      "scene": { … }, "values": { "p95": 40 }, "see": "caching/3" }
  ]
}
```

`verdict`: `best | ok | bad`. Every option needs a scene and values; the engine animates the choice.

### Spot

```json
{
  "id": "spof", "kind": "spot", "title": "Find the single points of failure",
  "blurb": "…", "lesson": "redundancy", "minutes": 2,
  "brief": ["Tonight one machine will fail."],
  "ask": "Click the parts whose failure takes the whole site down.",
  "start": { … scene … },
  "targets": {
    "lb": { "name": "Load balancer", "right": true, "title": "Single point of failure",
            "why": ["Every request passes through it."], "see": "redundancy/6" }
  }
}
```

Target keys are entity ids in `start`. Clicking an entity with no target does nothing; give every important entity a target.

### Drill

```json
{
  "id": "napkin", "kind": "drill", "title": "Napkin math: five estimates",
  "blurb": "…", "lesson": "napkin-math", "minutes": 4,
  "rule": "Within a factor of two counts.",
  "handy": ["1 day ≈ 100,000 s"],
  "questions": [{ "q": "Requests per second for 10M users × 20/day?", "unit": "req/s", "answer": 2315 }]
}
```

Tolerance defaults to a factor of two; set `tolerance` for an absolute range.

---

## 6. Quality checklist

- [ ] Last step is `recap`; recap has zero changes.
- [ ] Every step changes at most 2 entities; scene ids reused across steps.
- [ ] Body 40–90 words, 1–2 paragraphs; callout present.
- [ ] 3–5 metrics, same keys on every step; numbers are plausible and formatted.
- [ ] Each lesson has 8–14 steps; 4–6 goals pointing at real step indices.
- [ ] Every link/flow target exists; every `see` link resolves.
- [ ] At least one quiz per module; one applied exercise where the topic has incidents.
- [ ] Start with a `problem` or `setup`; end with `recap` + "Coming up".
- [ ] Read the lesson out loud: one idea per screen.

## 7. Commands

```bash
npm run new:topic -- <slug> "Title" [territory] [accent] [icon] [--area id] [--motion domain]
npm run validate              # hard errors block; warnings are authoring hints
npm run stats                 # density table for every topic
npm run map:build             # regenerate the atlas layout
npm run layout:cards [slug]   # dock crowded cards into a right rail
npm run layout:lesson [slug] [lesson] [--write]  # even spacing, straight links, reflow on add/remove steps
npm run motion:report [slug]  # list every step change + animation flags
npm run dev                   # local preview
npm run screenshots           # atlas + lesson + practice captures
npm run test                  # unit tests
npm run test:e2e              # browser tests
```
