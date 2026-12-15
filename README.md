# Sage

A private, multi-topic library of interactive courses. Open the **Atlas**, pick a territory, and step through animated diagrams that explain one idea at a time.

Sage is a template, not a public course platform. Topics are plain JSON folders under `content/topics/`; Claude (or a human) authors them, `npm run validate` enforces the shape, and the Atlas publishes every valid topic automatically.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
npm run validate     # schema + semantic checks for every topic
npm run map:build    # regenerate the atlas layout
npm run layout:cards # dock crowded annotation cards in a right rail
npm run motion:report # list each step change and flag busy transitions
npm run stats        # content-density table
npm run test         # unit tests
npm run test:e2e     # Playwright
npm run build        # validate + type-check + production build
```

## What is in here

- **Atlas** (`#/`) — a two-level knowledge map: large discipline territories (Technology, Linguistics, Humanities) with topic blobs nested inside, plus a filterable grouped list and per-topic progress.
- **Topic** (`#/t/<topic>`) — modules, lessons, progress, practice.
- **Lesson** (`#/t/<topic>/<lesson>/<step>`) — the animated SVG stage, guide, HUD, timeline and goals.
- **Practice** (`#/t/<topic>/practice/<id>`) — quizzes, incidents, spot-the-weak-point and numeric drills.
- **Search** (`Ctrl/Cmd+K` or `/`) — topics, lessons and steps across the library.

Everything is static: no backend, accounts, cookies, analytics, or runtime AI. Progress lives in `localStorage` under `sage:*` keys.

## What ships today

- **System Design** — 6 lessons, 58 steps: request lifecycle, latency, load balancing, caching, replication/sharding, queues/retries. 5 practice sets.
- **Philosophy** — 5 lessons, 45 steps: what philosophy is, the examined life, knowledge, ethics, personal identity. 5 practice sets.
- **German** — 5 lessons, 46 steps: greetings, nouns/articles, verb-second, questions, nominative/accusative. 4 practice sets.
- A hidden `example` topic with a 5-step lesson + quiz that serves as the copyable template.

The Atlas, topic pages, lesson player, progress, search and practice are all wired. Content density is enforced by the validator; the seed library is ~9,000 words across 155 steps.

## Adding a topic

Sage is designed to grow by asking Claude to add a topic. Start with the operator handbook: **`docs/ADDING-A-TOPIC.md`**. The repeatable workflow:

1. Read `docs/ADDING-A-TOPIC.md`; skim `docs/AUTHORING.md`, `docs/ANIMATION.md` and `src/content/schema.ts`.
2. `npm run new:topic -- <slug> "Title" [domain] [accent] [icon]`
3. Replace the template lesson/practice with original content.
4. `npm run validate -- <slug>` until 0 errors; `npm run stats` and `npm run motion:report -- <slug>`.
5. `npm run map:build` so the new territory appears on the Atlas.
6. `npm run dev -- --port 4173` and check the lesson with `npm run screenshots`.

**Want another AI to draft the content?** Give it **`docs/AI-CONTENT-PROMPT.md`** — a self-contained prompt containing the full format, rules, examples and a topic-brief template. It returns JSON files; Claude saves them, validates, and runs the visual QA pass.

The authoring contract is `docs/AUTHORING.md`; the motion contract is `docs/ANIMATION.md`; the machine-readable contract is `src/content/schema.ts`. The reference implementation is `content/topics/example/`.

## Stack

- **Vite + TypeScript**, vanilla DOM, no UI framework.
- **Custom SVG scene engine**: 2:1 isometric projection, nine+ entity renderers, straight/90°-routed connectors, diff-based transitions (exit 320 / move 520 / enter 460 / stagger 60 / draw 380 ms), per-step camera fitting that makes room as content grows, packet traffic.
- **Zod** schemas + a semantic validator; **Vitest** unit tests; **Playwright** e2e.
- **Self-hosted JetBrains Mono**; CSS custom properties; light/dark paper themes, including the Atlas.
- Static deploy (Vercel), hash routing, zero third-party requests.

## Repository map

```
content/topics/<slug>/     topic.json · lessons/*.json · practice/*.json
content/atlas.json         generated map layout
src/atlas/                 map layout, blob paths, Atlas page
src/content/               schema, registry, validation-facing types
src/domain/                reserved for domain vocabularies (system-design, philosophy, language)
src/engine/                iso projection, entity renderers, scene/motion engine
src/lesson/                lesson player
src/practice/              quiz / incident / spot / drill
src/ui/                    shell, DOM helpers, icons
src/styles/main.css        the visual system
scripts/                   new-topic, validate, stats, build-map, screenshots
docs/ADDING-A-TOPIC.md     operator handbook: plan, build, QA, done
docs/AI-CONTENT-PROMPT.md  copy-paste prompt for an external AI author
docs/AUTHORING.md          the authoring contract
docs/ANIMATION.md          the motion grammar
tests/                     unit + e2e
```

## Deploy

```bash
npm run build
# dist/ is static; deploy to Vercel, Netlify, or any static host.
# Hash routes need no server rewrites.
```
