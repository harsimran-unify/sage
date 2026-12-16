# Adding a topic to Sage — operator's handbook

This is the playbook for **another Claude chat** (or a human) adding a new topic to Sage. Read it end to end before writing content. The short version: a topic is a folder of JSON; the validator and browser checks protect quality; the Atlas picks it up automatically; there is no public generator or UI for authoring.

---

## 0. Before you start

### Read these, in this order

1. `docs/ADDING-A-TOPIC.md` — this handbook (process, layout, gotchas, definition of done).
2. `docs/AUTHORING.md` — the full schema and DSL reference with examples.
3. `docs/ANIMATION.md` — the motion grammar and per-topic animation rules.
4. `src/content/schema.ts` — the machine-readable contract. When in doubt, this wins.
5. `content/topics/example/` — the minimal valid, hidden template topic.
6. One real seed topic in the same territory: `content/topics/system-design/`, `philosophy/` or `german/`.
7. Only if the user wants an external AI to draft the content: `docs/AI-CONTENT-PROMPT.md` — the self-contained prompt + topic-brief template + follow-up prompts for another AI. Claude still validates, fixes and runs visual QA on whatever comes back.

### What Sage is

- Private multi-topic course platform. Top page is the two-level **Atlas** (discipline → topic). A topic opens into modules → lessons → animated steps → Practice.
- Static Vite + TypeScript app, vanilla DOM, custom SVG scene engine. No backend, accounts, analytics, or runtime AI.
- Content lives in `content/topics/<slug>/`: `topic.json`, `lessons/*.json`, `practice/*.json`.
- Commands live in `package.json`. Dev server: `npm run dev` (default port 5173). The screenshots script expects **4173** by default: run `npm run dev -- --port 4173` or set `SAGE_BASE`.

### Hard rules

- **Original content only.** Never copy prose, diagrams, or code from designed-to-scale or any other course. You may reuse the *structure* (step budgets, chapter arcs, scene grammar).
- **Edit only `content/topics/<new-slug>/`.** Do not modify `src/`, `scripts/`, `docs/`, or other topics to make one topic work. If the engine is missing something, use `motion`/`dock` first; otherwise report it back to the user instead of hacking the engine.
- **No public generator, no admin UI, no backend.** The authoring workflow is Claude + the scripts.
- **Do not delete the `example` topic** or the research folder.
- **Do not add bots, analytics, or external calls.**
- If a user asks for a topic, add it as content; do not turn the site into a topic-to-course builder.

### Questions for the user (ask once, briefly, then use sensible defaults)

- Exact title and slug (default: lowercase-kebab-case of the title).
- Audience / level (default: beginner–intermediate).
- Scope: default **4–6 lessons**, **3 modules** (2 + 2 + 2 or 2 + 2 + 1), unless the topic is tiny/huge.
- Syllabus emphasis or any must-cover ideas.
- Language: page shell is English; the subject can be a language (see German) or content can include non-English examples.
- Which Atlas **territory** (and optional **area**) the topic belongs to (see §2); whether a new one must be added to `content/taxonomy.json` first.
- Accent color (optional) and icon (optional; use the icon list in `AUTHORING.md`).
- If anything is fact-sensitive (grammar, history, science, quotes), say which sources/consensus you will follow.

If the user gives only a topic name, proceed with the scaffold and defaults; don't block on minor style choices.

### Using another AI to draft the content

If the user wants a different AI (ChatGPT, Gemini, another Claude chat, etc.) to write the content:

1. Point them to **`docs/AI-CONTENT-PROMPT.md`**. It is self-contained: Part 1 is the system prompt (output contract, full schema, scene DSL, budgets, examples, self-check), Part 2 is the topic-brief template to fill in, Part 3 has continue/revise prompts, Part 4 explains how Claude processes the result.
2. Have the external AI return JSON in the `{ "files": { "<repo-relative path>": { ...json... } } }` shape. Recommended batching: `topic.json` + lesson 1 first, then 1–2 lessons per response, then practice.
3. Paste the JSON to Claude. Claude writes only the files under `content/topics/<slug>/`, then runs the runbook below (`validate`, `stats`, `motion:report`, `layout:cards`, `layout:lesson`, `map:build`, screenshots).
4. Send validator errors or visual-QA issues back with the revise prompt, or fix them directly. **Never treat the external draft as final** — accuracy, originality, density, layout and rendered motion are still Claude's responsibility.

---

## 1. Plan before writing any JSON

Do this in a scratch note first; it saves most of the later rework.

### 1.1 Topic outline

- Pick module ids/titles (kebab-case ids) and lesson ids (kebab-case, unique across the topic).
- Each lesson = **one central idea** that can be told in **8–14 steps** (default 9–10).
- Write one-line summaries. If a lesson needs two central ideas, split it.
- Choose **3–5 metrics** per lesson. They must stay the same on every step of that lesson: the HUD is a comparison table, not decoration. Good metrics measure the lesson's claim (e.g. `p95`, `dbLoad`, `hitRate`, `fresh`; `questions`, `clarity`, `tools`; `phrases`, `register`, `confidence`).
- Write **4–6 goals** as short "You'll learn" phrases. Each points at the **0-based index** of the step where it becomes true.
- Plan **one quiz per module** (5 questions), plus one applied exercise where it fits: `incident` (systems), `spot` (find the weak point), or `drill` (numeric estimates).

### 1.2 Lesson anatomy (target)

```
Header: crumb / title / one-line subtitle / tags (minutes, level, steps)
HUD: 3–5 metric chips (stable keys)
Stage: isometric scene + legend, Replay, Pause (only when traffic is on), Fit
Guide: Step n / total + chapter badge, title, 1–2 paragraphs, callout,
       optional "What changed" list, Back / Next
Timeline: one dot per step with a short label
Goals: 4–6 checkboxes
```

Typical 10-step arc:

| # | Chapter | What happens |
|---|---|---|
| 1 | `setup` / `problem` | One anchor scene: the question or the situation. No traffic. |
| 2 | `technique` | Name the mechanism; introduce the first move. |
| 3 | `problem` | The snag; one failure/tag/number changes. |
| 4 | `solution` | The repair; one new entity or link. |
| 5 | `technique` | How the mechanism works; traffic can show the route. |
| 6 | `tradeoff` | What it costs; quiet. |
| 7 | `problem` | A case that breaks it; change one node/tag. |
| 8 | `solution` | The repair; one new entity or link. |
| 9 | `insight` | The pattern; card or highlight. |
| 10 | `recap` | Settled summary: zero changes, traffic quiet. Optionally trim entities so exits animate. |

The recurring loop is **problem → solution → technique**, repeated 2–3 times. Don't write a chapter; write a screen.

### 1.3 Plan the scene geography (most important visual rule)

The camera **frames the current step's actual content** (measured entity art, tags and labels; docked cards excluded) and fills the stage with it. It never reserves blank space for entities that only appear in later steps. When a step adds content outside the current frame, the camera smoothly zooms/pans to make room, keeping the old view's centre where it can, and only then do the new node and links enter. If a step changes only a value or label inside the frame, the view stays put (small differences under ~3–4% are ignored so the diagram does not drift). Consequences:

- Entity ids keep **the same x/y across steps unless the layout pass reflowed them**: when a step adds or removes a node, run `npm run layout:lesson` — it moves the few neighbours that must shift in that step, and those moves animate as part of the step (the diagram visibly makes room). Do **not** hand-move entities, do **not** create placeholder nodes, and do **not** leave empty slots for future steps: author only what is on screen now, roughly placed where the story wants it — the layout pass makes each step compact and evenly spaced.
- Keep the whole lesson inside a **compact map** (roughly `x` and `y` within `-12..12`). Spreading things far apart forces the camera out and makes text small. New content should sit near existing content.
- **Connectors:** a link with no `via` draws as a **straight line** edge-to-edge unless that line would cut through another entity; a blocked link (or one with `via` grid points) is routed with **90° corners along the isometric grid axes**. There is no automatic bow/curve. Put linked nodes on a shared `x` or shared `y` when you want a clean straight iso-axis link, and let the router add a 90° detour only when a straight line is blocked. Keep endpoints' boxes clear.
- **Cards are 250 world-px wide**. Space cards at least ~6 grid units apart, or use the docking rule below. Do not put cards on top of entities.
- **`dock: "br"`** on a standalone `card`/`panel` (no links to it) pins it to the stage's **bottom-right corner**. Docked cards stay fixed while the world animates; on steps that contain the card the camera reserves a bottom strip so it never covers the diagram. Other steps keep the full stage. Use docking for reference cards (e.g. "Percentiles", "How it chooses"), not for cards that are part of an argument with links.
- **No traffic by default** outside `system-design`. Sources of motion:
  - New entity → enters (460 ms, 60 ms stagger) — after the camera finishes making room when the frame had to grow.
  - Removed entity → exits (320 ms); links fade out (220 ms).
  - Changed entity → refresh + gold focus glow.
  - New link → draws with arrowheads (380 ms, after the camera has opened space).
  - Camera → refits the current step (520 ms ease-in-out) only when the composition genuinely changed.
- Additions inside the existing frame animate without moving the camera. If adding one node makes you want to spread the whole map out, recompose the lesson tighter instead.

If you need a slower step-by-step review, capture transition frames at ~120, 260, 500 and 900 ms (see §7).

---

## 2. Topic, territory & area

Classification is **open vocabulary** defined in `content/taxonomy.json` — never in code. A topic.json sets:

- `"territory"` (required, kebab-case): the big Atlas blob it joins. Current ids: `technology`, `linguistics`, `humanities`, `general`. The territory array's order in the file is the map's display order.
- `"area"` (optional, kebab-case): a labeled sub-region inside the territory. When a territory holds two or more areas, each draws a **dashed ring with a title pill** on the map and an **area sub-header** in the list below (e.g. Machine Learning → `technology` + `area: ai`). Topics without an `area` sit unlabeled near the territory's label.
- `"domain"` (required) is **not** classification — it picks the motion temperament (`system-design | philosophy | language | general`, see `docs/ANIMATION.md`). Default to `general` for a new topic unless its scenes are genuinely system-shaped or philosophy/language-quiet.

Unknown `territory`/`area` ids still render (title-cased, auto color) and `npm run validate` warns — a typo or a brand-new territory never blocks content. To define one properly, add a block to `content/taxonomy.json`:

```json
{
  "id": "art-media",
  "title": "Art & Media",
  "color": "rose",
  "blurb": "Images, sound and the things we make.",
  "areas": [{ "id": "drawing", "title": "Drawing" }]
}
```

`color` accepts the palette names (`sand, green, violet, orange, blue, teal, rose, olive, slate, red, amber, gray`) or a hex string. Declare areas before topics reference them; unused areas render nothing.

---

## 3. Step-by-step runbook

Run from the project root (`c:\Users\Harsimran.singh\Desktop\projects\sage`).

```bash
# 1. Scaffold a valid topic (5-step lesson + 2-question quiz)
npm run new:topic -- <slug> "Title" <territory> <accent> <icon> [--area id] [--motion domain]

# 2. Write/replace content
#    content/topics/<slug>/topic.json
#    content/topics/<slug>/lessons/*.json
#    content/topics/<slug>/practice/*.json

# 3. Validate the topic (hard errors must be zero)
npm run validate -- <slug>

# 4. Check density and chapter mix
npm run stats

# 5. Review every step's change and animation flags
npm run motion:report -- <slug>

# 6. If cards collide or crowd each other, dock them in a rail
npm run layout:cards -- <slug>

# 6b. Even out spacing and make room in steps that add or remove nodes
npm run layout:lesson -- <slug>

# 7. Publish the territory on the Atlas
npm run map:build

# 8. Run the site and capture visual QA screenshots
npm run dev -- --port 4173        # leave running
npm run screenshots               # writes screenshots/*.png; must say "no console errors"

# 9. Before handoff
npm test
npm run test:e2e
npm run build
```

Notes:

- `npm run validate` loads all topics. A missing file referenced by `topic.json` is an error.
- `npm run map:build` rewrites `content/atlas.json`; run it after adding/removing topics so the Atlas positions stay consistent.
- `npm run layout:cards -- <slug>` rewrites card x/y across every lesson in the topic so cards sit in a right-hand rail. It is an authoring helper, not a runtime requirement. Run it **before** `layout:lesson` — cards are pinned during the lesson solve.
- `npm run layout:lesson -- [<slug>] [<lesson>] [--write]` solves body-entity positions for every step: even spacing, no overlaps or strays, linked pairs nudged onto shared grid axes, and a bounded reflow (existing entities shift ≤3.5 grid units, new arrivals ≤6) in the step that adds or removes a node. Value-only steps are position-frozen. Dry-run prints a per-step diff; `--write` applies (backup in `.animation-audit/layout-backup/`).
- `npm run motion:report` prints every step's added/changed/removed entities, moved count (`mv:` — entities whose x/y changed vs the previous step), card count, traffic, focus and flags. Review `FLAG: busy`, `cards`, `many-flows`.
- `npm run screenshots` expects the dev server at `http://localhost:4173/`. If you run `npm run dev` (5173), use `SAGE_BASE=http://localhost:5173/ npm run screenshots`.

### What the validator will catch

Hard errors (build fails):

- Schema violations (types, enums, missing required fields, ids/filenames not matching, topic id ≠ folder).
- Last step is not `recap`; a goal points outside the lesson's steps.
- A metric key on a step is not declared in `lesson.metrics`.
- A link's `from`/`to` references a missing entity; a flow's `route` references a missing link.
- Practice: `answer` index out of range, `lesson` missing, a `see` link points at a missing lesson/step, drill answer ≤ 0.
- `changes` with more than 4 items.
- Duplicate lesson ids, lessons not listed in any module, module references missing lesson file.

Warnings (should be driven to zero unless deliberate):

- Fewer than 6 or more than 14 steps; fewer than 3 metrics; body < 30 or > 120 words; more than 3 paragraphs; missing callout; body over 2 paragraphs.
- Entities overlapping on screen; crowding (smallest gap < 10px); a sparse layout (< 25% hull fill with 3+ diagram bodies); a stray entity > 300px from its nearest diagram body (cards/zones excluded); an entity sitting off the 0.5 grid. Fix: `npm run layout:lesson -- <slug> <lesson>` (dry-run, review the moved ids, then `--write`).
- First module fewer than 2 lessons / only one module.
- Two cards overlap on screen (move them apart or run `layout:cards`).

The hidden `example` topic intentionally has warnings; real topics should be clean.

---

## 4. Content contract cheat sheet

Full schemas: `src/content/schema.ts`. The important constraints:

### `topic.json`

```json
{
  "id": "macroeconomics",
  "title": "Macroeconomics",
  "subtitle": "One sentence on what the territory covers.",
  "domain": "general",
  "territory": "economics",
  "accent": "sand",
  "icon": "scale",
  "modules": [
    { "id": "fundamentals", "title": "Fundamentals", "lessons": ["gdp-and-growth", "inflation"] },
    { "id": "policy", "title": "Policy", "lessons": ["interest-rates", "fiscal-policy"] }
  ]
}
```

…and add the territory to `content/taxonomy.json` so it renders with the right title, color and blurb:

```json
{ "id": "economics", "title": "Economics", "color": "amber", "blurb": "How markets, money and choices move.", "areas": [] }
```

- `id` equals folder name. `modules`: 3–8; 2–6 lessons each; first module 2+ lessons; every lesson file listed exactly once.
- `atlas` and `hidden` are optional; `hidden: true` keeps a topic off the Atlas while still validating it.
- Do not put `motion` or card settings in `topic.json`.

### Lesson fields

- `id` matches filename; `title`; `summary`; `minutes` 8–15; `level` beginner/intermediate/advanced.
- `metrics`: 3–5 objects `{key, label, fmt}` with `fmt` in `count | ms | pct | rate | money | text`. Keys must be present on every step.
- `goals`: 4–6 `{text, step}`; `step` is a 0-based index, later steps check automatically and never uncheck.

### Step fields

- `short`: label for the timeline (2–4 words).
- `chapter`: `setup | problem | solution | technique | tradeoff | insight | recap`.
- `title`: sentence, not a heading.
- `body`: 1–2 paragraphs, 40–90 words total. Inline HTML allowed: `<b>`, `<em>`, `<code>`, `<span class="term">`. Nothing else.
- `callout`: `{kind: tip|insight|warn|next, text}` — most steps, one sentence or two.
- `changes`: optional 0–4 strings starting `+`, `~`, or `−`/`-`. This is the on-screen diff of the diagram.
- `motion`: optional `{focus, quiet, traffic}` — see §6. Motion temperament comes from the topic's domain profile (`docs/ANIMATION.md` § Motion profiles; the research rationale lives in `docs/MOTION-DOMAINS.md`); entities can also declare `teleport: true` and flows `burst: true` (semantic verbs).
- `metrics`: values for every key; numbers or authored strings (`"—"`, `"yes"`, `"3 / 3"`).
- `scene`: `{entities, links, flows}` — see §5.

### Last step

- `chapter: "recap"`; `changes` empty; recap is a **settled** summary.
- Recommended: make the recap slightly **trimmed** compared to the peak diagram (a few exits animate cleanly). Keep the recap's body a short settled summary (1–2 paragraphs, still inside the word budget); a `next` callout previews the next lesson.

### Writing house style

- One idea per step; ~78 total words; short declarative sentences; direct address ("you") but not every sentence.
- Concrete numbers and a running example (a shop, a feed, a sentence, a thought experiment).
- No code blocks unless the topic is programming; use inline `<code>` tokens.
- No filler intros/outros; the step's first paragraph names the situation, the second makes the claim.
- Original prose only.

---

## 5. Scene DSL and layout

The full entity table lives in `docs/AUTHORING.md §4`. Key rules:

### Coordinates

- Grid units; projection `screenX = 14*(x+y)`, `screenY = 7*(x-y) - lift`. Positive `x` moves down-right; positive `y` moves down-left.
- Reuse ids across steps. Positions stay fixed between steps except where `npm run layout:lesson` reflowed them in a step that adds or removes a node — those moves animate at 520 ms as part of the step. The camera frames the current step and refits when the composition changes; don't reserve empty slots for later nodes.
- Recommended spacing after the larger art: blocks/servers `~6` units apart; db/queue `~6–8`; people `~8–10` from the next object; cards `≥ 6` units from anything. Keep the whole lesson roughly within `-12..12`.
- `zone` `w`/`h` are **screen pixels**, not grid units (default 220×140).
- `people.count` is a **number**; `1–7` draws that many figures, anything larger draws a crowd of 7 plus a count pill. Set `count: 1` for a single person.

### Entity types (summary)

`block`, `server`, `db`, `queue`, `people`, `device`, `zone`, `ring`, `panel`/`card`, `quote`, `term`, `timeline`, `tree`, `stack`, `node`.

Common props: `x`, `y`, `label` (string or `[line1,line2]`), `sub`, `tags: [{text, tone}]` (`tone`: red/amber/green/blue/violet/gray/ink), `color`, `glyph`, `dead`, `lift`, `dock` (`tr | br | tl | bl` on standalone cards).

Useful specifics:

- `block`/`server`: `glyph` (server, globe, bolt, lock, etc.), `tags`, `dead`.
- `db`: cylinder, `label`.
- `queue`: `items: ["req","req"]` draws slot pills; label below.
- `people`: `count`, `label`; style crowd.
- `device`: laptop; `glyph`.
- `card`/`panel`: `title`, `lines: []`, `glyph`, `color`; rendered 250 world-px wide. `quote`: same with attribution `sub`.
- `term`: small pill; useful for language words and labels.
- `tree`: vertical connected nodes (`nodes: [...]`); not a word-order animation by itself.
- `timeline`: horizontal items; `ring`: nodes around a circle.
- `dock: "br"`: fixed bottom-right reference card; use only for standalone cards (no links to it) and usually only one per lesson.

### Links

```json
{ "from": "app", "to": "db", "via": [[2, 2]], "heads": "end", "label": "query", "labelAt": 0.55, "style": "dashed" }
```

- Endpoints are trimmed to the entity edge; arrowheads draw automatically.
- A direct link is a **straight line** unless another entity blocks it; then it is routed with **90° elbows on the iso grid axes** (same for any link with `via`). There is no automatic bow. If you want a guaranteed straight iso-axis link, place the two nodes on a shared `x` or shared `y`. `via` points are grid waypoints for deliberate elbow routes; keep them few.
- Labels sit on or beside their own link (closest clean spot, small offsets preferred); duplicates close together are hidden. Keep labels short (1–2 words) and few.
- `heads`: `end` (default), `both`, `none`. `style`: `solid`, `dashed`, `off`.

### Flows (packets)

```json
{ "route": ["ua", "ad"], "rate": 1.2, "kind": "req", "pattern": ["req", "heavy"], "bounce": true }
```

- **Traffic is on by default only for `system-design` topics**, and only on `problem`, `solution`, and `technique` chapters. Philosophy/language/general topics are quiet; do not author flows for them unless one step genuinely needs `motion.traffic: true`.
- Max **3 packets per flow**; a packet does one round trip if `bounce: true`, then leaves.
- `rate` 0.5–1.5 is readable. `kind`: `req | res | heavy | write | ping | slow | msg | kill`.
- No flow needed when the step is about structure, a tradeoff, an insight, or a recap.

---

## 6. Motion authoring rules

Read `docs/ANIMATION.md` for the complete grammar. The essentials:

- **Default chapter choreography**: setup quiet; problem introduces the failure/tag; solution adds one thing; technique may show traffic; tradeoff/insight show a card or highlight, quiet; recap quiet.
- **Focus** is automatic: newly added or changed entities glow gold for 900 ms. Override with `"motion": { "focus": ["id"] }` when several things change — name the one the step is about.
- **Traffic** override: `"quiet": true` suppresses; `"traffic": true` forces it on for a dialogue/exchange step.
- **Camera** frames the current step and smoothly refits when content grows; it opens space before new nodes/links enter, and stays still for small changes. `camera: "fit"` is accepted for compatibility but every step already fits its own content.
- **Links** are straight unless blocked or given `via`, in which case they turn 90° on the iso grid. Node placement drives connector quality: align nodes on shared grid axes for straight lines.
- **Dock** standalone reference cards with `"dock": "br"`; only steps that contain the card reserve the bottom strip.
- **Motion phrase for recaps**: zero changes. If you want exit animation, make the recap scene slightly smaller than the peak.
- **Never hand-move entities between steps.** Run `npm run layout:lesson` instead — reflow moves are bounded, purposeful, and animate at 520 ms.

How to review motion:

1. `npm run motion:report -- <slug>` and inspect `FLAG` lines. `busy` = >3 changed entities; split or use an explicit focus and accept a group badge; `cards` = >2 cards; `many-flows` = >2 flows.
2. Capture transitions at ~120, 260, 500 and 900 ms after pressing Next. Check: the camera makes room before new content is clearly visible; no label sits on card text; the diagram is never clipped; the camera doesn't twitch on small value changes; the recap is settled and tight.
3. In the browser: Pause button/legend appear only on traffic steps; Fit appears after dblclick zoom; Replay replays the previous→current transition; packets plateau, not grow.

Seeded examples to imitate:

- `system-design`: instrument-panel scenes, docked reference cards, traffic only on relevant chapters, one new node per step.
- `philosophy`: argument maps with cards/quotes/terms, connectors, zero traffic, trimmed recaps.
- `german`: word/term pills, sentence trees, cards, quiet, no packets.

---

## 7. Practice authoring

Per module, write one **quiz** (5 questions). Add one applied exercise for the topic if it fits.

- **quiz**: `{id, kind:"quiz", title, blurb, module, minutes, questions:[{q, options, answer: index, why, see}]}`. `see` = `lesson-id/step` (1-based) or a hash. Shuffle happens at runtime; keep `why` to 1–2 explanatory sentences.
- **incident**: `{id, kind:"incident", title, blurb, lesson, minutes, gauges, brief, ask, start:{scene,values}, options:[{text, verdict: best|ok|bad, title, why[], scene, values, see}]}`. 2–6 options; each carries a counterfactual scene and values. Use for "what do you do first?" system questions.
- **spot**: `{id, kind:"spot", ..., start: scene, targets: {entityId: {name, right, title, why[], see}}}`. Target keys must be entity ids in `start`; mark clearly right/wrong; give every important entity a target.
- **drill**: `{id, kind:"drill", ..., rule, handy[], questions:[{q, unit, answer, tolerance?}]}`. Tolerance defaults to a factor of two.

Quality: every option/question has a `why`; link to the exact step with `see`; gauge values pair with the scene choices; exercises reuse the same visual grammar and entity ids so the diagram feels continuous. Run `npm run validate -- <slug>` to confirm `see` links resolve.

---

## 8. Visual QA checklist

Run the dev server at 4173 and `npm run screenshots`, then inspect `screenshots/` and the live app at desktop (1440×900) and mobile (390×844).

Per topic:

- [ ] Atlas shows a new topic blob inside the right territory (inside its area ring if it has one); label and progress render; mobile tile groups under the right area head.
- [ ] Topic page lists modules in order, correct lesson counts/minutes; Continue/Start works.
- [ ] First lesson: stage fits, entities are large enough to read, no labels outside the stage, HUD chips fit in the header, dock card (if any) sits bottom-right and does not cover content.
- [ ] Walk several transitions: the stage fills with the current step's content (no blank future slots); when content grows, the camera makes room smoothly before the new node/link is prominent; small value changes do not move the camera; links are straight or clearly 90° routed, with arrowheads; focus glow lands on the changed thing; no labels over card text.
- [ ] Recap is quiet and settled; no traffic; text readable.
- [ ] Traffic pages: packets plateau (max 3/flow); Pause toggles; quiet pages hide Pause + legend.
- [ ] Controls: Replay replays; Fit appears after zoom and resets; Space/R/0/←/→ work.
- [ ] Practice: every quiz answer gives feedback `why` and a working `see` link; incident options change gauges/scene; spot clicks work; drill tolerance is right.
- [ ] Mobile: stage sits in the stacked layout; guide content readable; no horizontal overflow.
- [ ] Console is clean (`no console errors` from screenshots).

Debugging checklist:

- **Too small / camera too wide** → lesson map is spread out. Pull entities/cards in; keep the lesson compact; don't use huge negative/positive coordinates.
- **Card covers entities** → move it, set `dock: "br"` (standalone only), or run `layout:cards`.
- **Labels overlap or vanish** → shorten labels, remove redundant link labels, add `labelAt`/`via` to route the link through open space.
- **Traffic on a philosophy/language page** → remove `flows` (traffic is gated by domain; leftover flows still pollute the legend).
- **Recap too dense** → drop non-essential entities/links; let exits animate; zero changes.
- **Validator says flow route link missing** → you removed a link but left a flow referencing it.

---

## 9. Definition of done

- [ ] Only `content/topics/<slug>/` (and generated `content/atlas.json`, `screenshots/`) changed.
- [ ] `npm run validate -- <slug>`: 0 errors, 0 warnings on the new topic.
- [ ] `npm run stats`: steps/lesson 8–14, body words average near 45–65, chapter mix includes problem/solution/technique/recap.
- [ ] `npm run motion:report -- <slug>`: flags reviewed; no unexplained `busy`/`cards`/`many-flows`.
- [ ] `npm run map:build` ran (Atlas positions current).
- [ ] `npm run screenshots`: no console errors; screenshots inspected.
- [ ] `npm test`, `npm run test:e2e`, `npm run build` pass.
- [ ] Report to the user: topic name, territory/area, module/lesson count, practice count, and any deliberate limitations (e.g. "German verb-second still swaps one tree rather than sliding word pills").

---

## 10. Quick reference

| Need | Do this |
|---|---|
| New topic skeleton | `npm run new:topic -- <slug> "Title" <territory> <accent> <icon> [--area id] [--motion domain]` |
| Add to Atlas | `npm run map:build` |
| Put topic under a new territory or area | add it to `content/taxonomy.json`, then reference the id in `topic.json` (§2) |
| Pin a reference card bottom-right | `"dock": "br"` on a standalone `card`/`panel`; the engine reserves space |
| Fix card collisions | move cards apart, `dock`, or `npm run layout:cards -- <slug>` |
| Fix crowded/sparse scenes, uneven gaps, or a node arriving into a pre-made hole | `npm run layout:lesson -- <slug> <lesson>` (dry-run first, review the moved ids) |
| Turn traffic on for one non-system step | `"motion": { "traffic": true }` on that step |
| Spotlight the key change | `"motion": { "focus": ["entity-id"] }` |
| Remove traffic from a step | `"motion": { "quiet": true }` on that step (or remove `flows`) |
| Check every step's motion | `npm run motion:report -- <slug>` |
| Validate | `npm run validate` (or `-- <slug>`) |
| Density check | `npm run stats` |
| Browse locally | `npm run dev -- --port 4173` → http://localhost:4173 |
| Capture QA shots | `npm run screenshots` |
| Full tests | `npm test && npm run test:e2e && npm run build` |

Files that define the contract: `src/content/schema.ts`, `docs/AUTHORING.md`, `docs/ANIMATION.md`. If the engine truly cannot express a lesson, report the limitation to the user instead of editing engine code for one topic.
