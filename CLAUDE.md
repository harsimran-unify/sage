# Sage — project instructions

Sage is a private, multi-topic interactive course platform. The Atlas is the home page; each topic is a folder of JSON under `content/topics/`. There is no public generator, backend, CMS, accounts, or analytics. When the user names a new topic to learn, add it as content — do not build a topic-to-course UI.

## New chat? Read this first

Before adding a topic, read **`docs/ADDING-A-TOPIC.md`** end to end — it is the operator handbook: planning, runbook, schema, layout rules, motion rules, visual QA and the definition of done. Then skim `docs/AUTHORING.md` (DSL reference), `docs/ANIMATION.md` (motion grammar), `src/content/schema.ts`, and `content/topics/example/`. The rest of this file is the short version.

If the user wants **another AI** to draft a topic's content, hand them **`docs/AI-CONTENT-PROMPT.md`** (self-contained prompt, rubric, output contract `{ "files": { path: json } }`, brief template and follow-up prompts). When its output comes back, write only files under `content/topics/<slug>/`, then validate, review motion/density, build the map, screenshot and fix — never accept the external draft unchecked.

## Adding a topic (the repeatable workflow)

1. Read `docs/ADDING-A-TOPIC.md`, `docs/AUTHORING.md`, `docs/ANIMATION.md` and `src/content/schema.ts`.
2. `npm run new:topic -- <slug> "Title" [territory] [accent] [icon] [--area id] [--motion domain]`
3. Write original lessons and practice. Never copy text, diagrams, or code from another course.
4. `npm run validate -- <slug>` until 0 errors; `npm run stats` and `npm run motion:report -- <slug>` to review density and flags.
5. If cards crowd a scene, `npm run layout:cards -- <slug>` or mark a standalone reference card `"dock": "br"`; then `npm run layout:lesson -- <slug>` to even out spacing and make room in steps that add or remove nodes (dry-run first, review the moved ids, then add `--write`).
6. `npm run map:build` so the topic appears on the Atlas.
7. `npm run dev -- --port 4173`; then `npm run screenshots` for a visual check (the script expects 4173).
8. `npm test` and `npm run test:e2e` when the engine changes.

## Content invariants

- 8–14 steps/lesson; last step `recap` with zero changes.
- 40–90 body words per step, 1–2 paragraphs; one callout on most steps.
- 3–5 metrics per lesson, same keys every step.
- 4–6 goals with 0-based step indices.
- Scenes reuse ids; entities keep the same x/y across steps unless `npm run layout:lesson` reflowed them in the step that adds or removes a node (bounded local moves that animate as part of the step — never hand-move). Value-only steps are position-frozen. Do not leave empty slots for future steps — the scene only contains the current step.
- Keep each lesson compact (roughly `-12..12` grid units): the camera frames the current step and smoothly refits when content grows; wide maps shrink text.
- Connectors draw straight when the direct line is clear; only a blocked line or explicit `via` waypoints gets a 90° route on the isometric grid. Put linked nodes on a shared x or y when you want a straight iso-axis link; there is no auto-bow.
- Animation follows `docs/ANIMATION.md`: traffic only on system-design `problem`/`solution`/`technique`; philosophy/language are quiet; recaps are settled and quieter than the peak. When a step adds content outside the current frame, the camera makes room first and new nodes/links arrive after it.
- `"motion": {focus, quiet, traffic}` on a **step** is the only motion override surface; `"dock": "br"` on a standalone card pins it bottom-right (the camera reserves that strip only on steps that have the card). Motion temperament is per-domain (profiles in `docs/ANIMATION.md`); semantic verbs are entity `teleport: true` and flow `burst: true`.
- The Atlas is a bento grid of tinted territory panels; classification is open vocabulary: `topic.territory` (+ optional `topic.area`) points at entries in `content/taxonomy.json` — adding a territory or area is a content edit, never a `src/` edit. Unknown ids auto-provision (validator warns). Areas group topics under labeled sub-headers inside their panel. `topic.domain` is motion temperament only, not classification.
- Every link/flow/see link resolves.
- Original prose only. Edit only your new topic folder; don't modify `src/`, `scripts/`, or other topics to make one topic work.

## Architecture rules

- Vanilla TypeScript + DOM, no UI framework. The SVG scene engine is in `src/engine/`.
- Content is data; `src/content/schema.ts` is the contract. Do not add per-lesson rendering code.
- Keep the initial bundle small; content is eagerly imported today, lazy chunks can be added later.
- No backend, no runtime AI, no third-party requests. Progress stays in `localStorage` (`sage:*`).
- Hash routes; static deploy; `vercel.json` contains security headers.

## Commands

```bash
npm run dev | build | preview
npm run validate [slug]
npm run stats
npm run map:build
npm run layout:cards [slug]
npm run layout:lesson [<slug>] [<lesson>] [--write]
npm run motion:report [slug]
npm run new:topic -- <slug> "Title" [territory] [accent] [icon] [--area id] [--motion domain]
npm test
npm run test:e2e
npm run screenshots
```
