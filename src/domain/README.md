# Domain packs (conventions, not code)

Sage's engine is topic-agnostic. A "domain pack" is a shared vocabulary of entities, colors, metrics and habits that keeps a set of topics visually coherent. Packs currently live in the content and in this guide; the engine needs no per-domain code.

## system-design

- Entities: `people` (users), `server`/`block` (services, gateways), `db`, `queue`, `zone` (failure domain), `card` (checklists).
- Links: `req`, `res`, `heavy`, `write`, `ping`; flow rates 0.5–3/s.
- Metrics: counts, ms, %, req/s, money; keep 3–5 keys per lesson (users, rps, p95, errors, healthy).
- Color: blue servers, violet data, orange queues, green users, red failure.

## philosophy

- Entities: `people` (the thinker / the examined life), `card` (argument steps and distinctions), `quote` (a philosopher, always attributed), `term` (key concepts), `timeline` (history of ideas), `tree` (argument structure).
- Links: influence, objection, inference — label them with a verb; no packet traffic unless it illustrates a move.
- Metrics: questions, clarity, tools, certainty; percentages are rhetorical, not measurements.
- Color: violet for distinctions, sand for quotations, green for the examined life.

## language

- Entities: `term` (words/phrases), `card` (rules/translations), `quote` (dialogue, with speaker), `tree` (sentence structure), `timeline` (word order positions), `people` (speakers).
- Links: direction of speech or word order; keep labels short.
- Metrics: phrases, register, confidence; confidence should rise across the lesson.
- Color: green for correct forms, amber for exceptions, red for the trap.

## Adding a new domain

1. Pick 4–6 entity types that can carry the topic's nouns.
2. Decide what a "unit" is (a request, an argument, a sentence, a process step) and keep it consistent.
3. Choose an accent and a small metric vocabulary; reuse them across lessons.
4. Document the pack here, then author topics with `docs/AUTHORING.md`.
