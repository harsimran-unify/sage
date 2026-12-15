# Animation grammar

The animation is not decoration; it is how a step teaches. Every step should have one clear change, and the motion should make that change easier to see — not busier.

## What moves, and why

| Element | Motion | Timing |
|---|---|---|
| New entity | fades in, settles from 14px above, scale .985 → 1; waits for the camera when it has to make room | 460 ms, 60 ms stagger (starts ~300 ms into a camera refit, otherwise ~80 ms) |
| Removed entity | fades out, lifts 14px | 320 ms |
| Changed entity | content refresh + warm focus glow | 420 ms |
| New link | straight when clear, 90° elbow run when blocked/`via`; draws from source edge to target edge, then its arrow fades in | 380 ms, 90 ms stagger |
| Removed link | fades out with its label/arrow | 220 ms |
| Focused entity | soft gold drop shadow | 900 ms |
| Camera | frames the current step's measured content (art, tags, labels); smoothly pans/zooms to make room when a step adds content outside the frame; stays still for small changes | 520 ms ease-in-out |
| HUD number | counts to the new value | 650 ms |
| Guide text | small slide + fade | 260–320 ms |

Entities do **not** move between steps unless the author changes their coordinates. The camera only reserves space for the current step — never for future nodes — and refits as content grows, preferring to keep the previous centre. Docked cards reserve a bottom strip only on steps that contain them, so they never cover the diagram.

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
  "traffic": false,
  "camera": "fit"
}
```

- `focus`: entity ids to spotlight. If omitted, newly added/changed entities glow automatically.
- `quiet`: suppress packets for this step.
- `traffic`: force traffic on for one step (e.g. a dialogue exchange).
- `camera: "fit"`: accepted for compatibility; every step already frames its own content and refits smoothly when that content grows.

Docked cards: put `"dock": "br"` on a standalone `card`/`panel` (no links) to pin it to the stage’s bottom-right corner. It stays fixed while the world animates behind it.

## Per-topic direction

**System Design** — the diagram is an instrument panel. New servers, caches, queues and replicas enter; changed CPU/tags glow; requests move along links only where the current claim is about traffic. Never animate five new things at once. Failure steps should make one node/tag change, not rearrange the system.

**Philosophy** — the diagram is an argument map. Cards and quotations enter; connectors draw; the focus is the claim under pressure. No particles. A step that only changes wording should refresh the card, not add another one.

**Language** — the diagram is a sentence workbench. Terms, word-order positions and dialogue enter; the focused word or ending glows. No traffic unless the step is explicitly about an exchange.

## Author checklist

- [ ] The step changes one thing; the focus is obvious without reading the callout.
- [ ] Entities keep their coordinates unless movement is the lesson; no blank slots are reserved for later nodes.
- [ ] Links read as straight lines unless blocked or given `via`, in which case they turn 90° on the iso grid; arrowheads sit at the target edge and labels hug the line.
- [ ] The camera fills the stage with the current step; when content grows it makes room smoothly, and it stays still for small value/label changes.
- [ ] Traffic is on only when the step is about traffic.
- [ ] The recap is quiet and settled.
- [ ] Watch the transition at 120/260/500/900 ms; nothing should jump, clip or overlap.
