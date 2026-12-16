# Animation grammar

The animation is not decoration; it is how a step teaches. Every step should have one clear change, and the motion should make that change easier to see — not busier.

## What moves, and why

| Element | Motion | Timing |
|---|---|---|
| New entity | fades in while it settles from 14px above, scale .982 → 1 with a slight back-overshoot; waits for the camera when it has to make room | 380 ms fade + 420 ms settle, 45 ms stagger (starts ~60% into a camera move, otherwise ~80 ms) |
| Removed entity | fades out, lifts 14px, accelerating (ease-in) | 200 ms |
| Changed entity | content refresh + warm focus glow | 420 ms |
| New link | straight when clear, 90° elbow run when blocked/`via`; draws from source edge to target edge, then its arrow fades in | 380 ms ease-out, 90 ms stagger |
| Removed link | fades out with its label/arrow, accelerating (ease-in) | 170 ms |
| Reflowed entity | glides to its new spot while exits run; bounded local move | 520 ms, starts ~120 ms into the step when it also removes something |
| Focused entity | soft gold halo | stays on until the next step |
| Camera | frames the current step's measured content (art, tags, labels); smoothly pans/zooms to make room when a step adds content outside the frame; stays still for small changes | 280–520 ms ease-in-out, scaled by travel distance (user zoom is a distinct 180 ms ease-out) |
| HUD number | counts to the new value | 650 ms |
| Guide text | small slide + fade | 260–320 ms |

Entities keep their coordinates between steps by default — a step that only changes values or labels is position-frozen. When a step adds or removes an entity, `npm run layout:lesson` reflows the few neighbours that must shift **in that step**, so the new node arrives into a gap the diagram visibly makes for it, not into a slot you pre-reserved. Reflow moves are bounded (existing entities ≤3.5 grid units, new arrivals ≤6) and animate as part of the step's motion. The camera only reserves space for the current step — never for future nodes — and refits as content grows, preferring to keep the previous centre. Docked cards reserve a bottom strip only on steps that contain them, so they never cover the diagram.

## Motion profiles

One vocabulary, per-domain temperament. The table above is the **technology** profile (the baseline). The engine picks a profile from the topic's `domain` field (motion temperament only — Atlas classification is `territory`/`area`, see `docs/AUTHORING.md`) and multiplies chapter pacing on top. For *why* each domain's motion is shaped this way — and the playbook for new domains — see `docs/MOTION-DOMAINS.md`.

| Profile | Domain | Temperament |
|---|---|---|
| technology | `system-design` | baseline — snappy exits (200 ms ease-in), back-overshoot entrances, 45 ms stagger, distance-scaled camera |
| humanities | `philosophy` | contemplative — 560 ms entrances with no overshoot, 95 ms stagger, unhurried camera, gentle ease-in-out exits; **authored** `focus` dims the rest of the scene to 45% (spotlight reading) |
| linguistics | `language` | quick and soft — 320 ms entrances, 60 ms stagger, small precise camera hops, and the focused entity's halo breathes while it holds focus (pure CSS, no rAF cost) |

Chapter pacing multiplies the profile: `problem` runs ~15% quicker and tighter, `insight` breathes (2.2× stagger, 15% slower camera, a ~140 ms beat before new content enters), `tradeoff` weighs slightly. Custom domains fall back to the technology profile.

Arrival is also per **type**: people walk in along the ground axis, stacks build upward, cards/panels unfold in place, terms pop, db lands with a write-pulse (one halo breathe), everything else drops in from above. Exits stay uniform — leaving is leaving.

## Semantic verbs

Two verbs let content state intent the engine cannot infer from geometry:

- **`teleport`** (entity flag): instead of sliding to a new position, the entity fades out where it stood and re-enters at its new coordinates. For moments where "the same thing, elsewhere" is the point — role promotions, copied persons. Staging a true teleport in the *Teleporter* lesson would look like: same `people` id in both steps, its step-5 coordinates beyond the machine, `"teleport": true` on the step-5 spec — the vanish/reappear *is* the philosophical question.
- **`burst`** (flow flag): the spawn gate opens onto a flood — two packets immediately, the third right behind, all 35% faster, then `rate` takes over. Live example: the stampede in *caching* step 8 ("One key expires at noon"), where the heavy `app→cache→db` miss route bursts.

```json
"flows": [{ "route": ["ac", "cd"], "rate": 0.8, "kind": "heavy", "burst": true }]
```

## Chapter default choreography

| Chapter | What should animate |
|---|---|
| `setup` | one anchor entity, no traffic; let the reader orient |
| `problem` | introduce the failing node/tag; traffic may show pressure |
| `solution` | one new entity or link; camera makes room if it falls outside the frame |
| `technique` | packets along the relevant route; keep to 1–3 loops |
| `tradeoff` | a card or a removal; quiet traffic |
| `insight` | a card or a highlight; quiet traffic |
| `recap` | nothing enters; no traffic; the settled diagram is the takeaway |

Traffic defaults: **system-design** topics animate packets on `problem`, `solution`, and `technique`; setup/tradeoff/insight/recap are quiet. Philosophy and language topics are quiet by default. When traffic is quiet the Pause button and legend are hidden, and new packets wait until the stage settles.

## Optional motion metadata

A step can override the defaults without adding prose:

```json
"motion": {
  "focus": ["cache", "db"],
  "quiet": true,
  "traffic": false
}
```

- `focus`: entity ids to spotlight. If omitted, newly added/changed entities glow automatically.
- `quiet`: suppress packets for this step.
- `traffic`: force traffic on for one step (e.g. a dialogue exchange).

Docked cards: put `"dock": "br"` on a standalone `card`/`panel` (no links) to pin it to the stage’s bottom-right corner. It stays fixed while the world animates behind it.

## Placement

Layout is a tool pass, not hand placement:

- Sketch each step's entities roughly where the story wants them (clusters, reading order), then run `npm run layout:lesson -- <slug> <lesson>`. It keeps every step compact and evenly spaced (neighbour gaps settle in the ~64–150px band), nudges linked pairs onto a shared grid axis so connectors run straight, and — in the step that adds or removes a node — reflows the neighbours that must shift. Review the printed per-step diff (moved ids + grid deltas) before `--write`.
- Value-only steps never move: with no structural change the previous layout is kept verbatim.
- Cards/panels/quotes belong to `npm run layout:cards` (run it first); docked entities are never reflowed.
- `npm run validate` warns on overlaps, crowds (<10px), sparse layouts (<25% fill with 3+ bodies) and strays (>300px from the nearest diagram body; cards excluded) — clear those warnings before you finish a lesson.

## Per-topic direction

The motion profiles (above) are the engine side of these rules; this section is the authoring intent they encode.

**System Design** — the diagram is an instrument panel. New servers, caches, queues and replicas enter; changed CPU/tags glow; requests move along links only where the current claim is about traffic. Never animate five new things at once. Failure steps should make one node/tag change, not rearrange the system.

**Philosophy** — the diagram is an argument map. Cards and quotations enter; connectors draw; the focus is the claim under pressure. No particles. A step that only changes wording should refresh the card, not add another one.

**Language** — the diagram is a sentence workbench. Terms, word-order positions and dialogue enter; the focused word or ending glows. No traffic unless the step is explicitly about an exchange.

## Author checklist

- [ ] The step changes one thing; the focus is obvious without reading the callout.
- [ ] Entities keep their coordinates unless `layout:lesson` reflowed them to make room in this step; no blank slots are reserved for later nodes.
- [ ] Links read as straight lines unless blocked or given `via`, in which case they turn 90° on the iso grid; arrowheads sit at the target edge and labels hug the line.
- [ ] The camera fills the stage with the current step; when content grows it makes room smoothly, and it stays still for small value/label changes.
- [ ] Traffic is on only when the step is about traffic.
- [ ] The recap is quiet and settled.
- [ ] Watch the transition at 120/260/500/900 ms; nothing should jump, clip or overlap.
