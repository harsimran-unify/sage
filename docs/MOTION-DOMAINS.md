# Motion semantics per domain

`docs/ANIMATION.md` says how motion works. This doc says **why it should differ per domain** — the research behind the per-domain motion profiles, and the playbook for extending them to new domains without breaking what makes motion teach.

The short version: animation style should follow the **type of mental model a subject builds** — mechanism, argument, pattern, transformation — not the subject's name. Each domain gets a *motion semantics*: a lawlike dictionary where one kind of change in the world = one kind of motion on screen.

## The research base

Five findings constrain everything below.

1. **Animation doesn't teach by default; it teaches when it is congruent.** Under controlled comparisons, animation's advantage over well-designed statics usually disappears. Two conditions decide when it helps (Tversky, Morrison & Betrancourt 2002):
   - **Congruence principle** — the structure of the animation must map 1:1 onto the structure of the concept. Motion that carries no conceptual meaning is noise.
   - **Apprehension principle** — the change must be perceivable and comprehensible. Animations fail when too much moves at once or too fast, because the viewer cannot re-inspect what already happened.
2. **Transience is the core danger.** Animation is fleeting; the learner must hold earlier states in working memory while new ones stream in (Mayer's transient information effect). Mayer's remedies are Sage's architecture: **segmenting** (learner-paced beats — the step model), **signaling** (halos, dimming), and **coherence** (prefer statics unless motion does pedagogical work; decorative motion = "seductive details" = measurable harm).
3. **Engagement beats production.** The algorithm-visualization meta-study found *how* learners engage matters more than what they watch: passive viewing < responding < changing the visualization. Prediction and manipulation are the strongest tiers.
4. **Motion helps most for process/path content, least for structure/relations content.** Mechanisms, trajectories and transformations — concepts that *are* movement — are where animation wins. Hierarchies and static relations are where statics win. This line divides the domains.
5. **Embodiment works, but is domain-shaped.** Gesture research in language learning shows strong effects when motion *is* the spatial schema of the rule (position, agreement), and weaker or thinner evidence when motion is merely paired with text.

## The derivation rule

```
domain → mental model it builds → what motion may mean → what the "physics" feels like
```

Every domain gets a motion semantics, not just a motion style. Learners learn the dictionary once per domain; after that, motion reads as grammar.

## The cross-domain invariants

These hold in every profile:

1. **The congruence dictionary** — one concept-type = one motion-type, lawlike within a domain: displacement = change of state; path = process; scale = quantity; appear/vanish = existence; hue = category binding.
2. **The transience tax** — nothing that vanished may be needed to understand what follows. Replay and persistent steps are the recovery path.
3. **Learner-paced beats beat continuous choreography.** The step model is the moat; never add autonomous long animations.
4. **Predict before you show** is the highest-leverage upgrade available — a "what happens next?" beat before the outcome animates is the strongest engagement tier in the research.
5. **Silence is a feature.** Quiet profiles are not a lesser mode; for relational subjects they are the recommended mode.

## Domain playbooks

### system-design — mechanism: *motion is the phenomenon*

- **Mental model**: causal flow through discrete stages. The concept is movement (requests, writes, replication).
- **Motion semantics**: packets = requests; packet death = timeout/failure; speed = latency; accumulation = queue depth; burst = stampede. This is the domain where animation is necessary, not decorative.
- **Physics feel**: discrete, countable, deterministic. No bounce, no wander. Mechanical timing.
- **Sage today**: closest to correct. Candidate verbs: packet death mid-route (timeouts), queue depth as visible accumulation.
- **Author rule**: traffic only when the step is about traffic (unchanged).

### philosophy / humanities — argument: *motion marks the logical move*

- **Mental model**: propositional and relational — claims, objections, distinctions, criteria. Not mechanistic; the worst case for unconstrained animation.
- **Motion semantics**: near-static is correct. Motion only marks argument structure: a distinction **diverges** (two entities pull apart as the distinction forms); an objection **presses** (moves toward the claim it attacks); a criterion **collapses** (the prop under an entity fades); identity questions **teleport** (cease here, appear there — the animation poses the question). Dimming = scope restriction ("under this criterion, only these count").
- **Physics feel**: none. No gravity, no inertia — things appear and settle like thoughts, not objects (the humanities profile: slow entrances, no overshoot, unhurried camera, spotlight dimming).
- **Author rule**: if a step's motion could be deleted without losing the argument, delete it.

### language / linguistics — pattern & position: *motion is the rule made visible*

- **Mental model**: positional patterns and transformations — word order, agreement, inflection. Grammar is a spatial schema.
- **Motion semantics**: **trajectory = the rule**. The verb sliding into slot 2 *is* verb-second — the visible path teaches the constraint. Agreement = color-binding (article and noun pulse in the same hue when they agree, clash hues when they do not). Unlike philosophy, travel is meaningful here: position is the content.
- **Physics feel**: theatrical — slots are stages, words are actors. Springy, deliberate, with emphasis beats (the linguistics profile's breathing focus).
- **Sage today**: verb-second's slide is exactly right. Candidate verb: agreement color-binding.

### mathematics — transformation: *motion is the isomorphism* *(future domain)*

- **Motion semantics**: animation excels when it morphs one representation into another — equation ↔ graph ↔ geometric intuition. The motion path *is* the function: a curve traces f(x) as x slides.
- **Physics feel**: exact, zero randomness, reversible.
- **Author rule**: never animate arithmetic; animate structure.

### natural science — invisible mechanism *(future domain)*

- **Motion semantics**: the referent is unobservable (cells, orbits, fields), so animation substitutes for it. Congruence = temporal honesty, or explicitly labeled time dilation. Stage-gated processes for biology: irreversible arrows, stages like steps.
- **Strongest format**: predict-then-run — the learner predicts, then watches.

### history — change over time *(future domain)*

- **Motion semantics**: cascading events, shifting borders, marching timelines. The trap: animated sequence implies causation. Causal links get labeled arrows; mere sequence gets order alone. Needs scrubbing (user control).

### economics — equilibrium *(future domain)*

- **Motion semantics**: shock propagates and damps — a perturbation ripples through the system, oscillates, settles toward equilibrium. Physics feel: homeostatic, springy-but-damped. The make-room camera already mirrors displacement → correction → new resting state.

## What is implemented vs planned

Implemented (see `docs/ANIMATION.md` § Motion profiles and § Semantic verbs):

- Per-domain profiles: technology baseline, humanities (slow, no overshoot, spotlight dimming), linguistics (quick, soft, breathing focus).
- Per-type arrival choreography; chapter pacing multipliers.
- Semantic verbs: `teleport` (entity), `burst` (flow).
- Discipline skin: halo color, grid weight, card shadow per domain.

Planned, in research-priority order:

1. **Prediction moments** — a "what happens next?" beat on problem steps before the outcome animates (engagement tier with the largest effect).
2. **More per-domain verbs** — diverge / press / collapse for philosophy; agreement-binding for language; timeout-death for system design.
3. **Per-domain SVG texture** — stroke weight, texture and background grain per domain (the remaining uniformity is the linework itself).

## Sources

- Tversky, Morrison & Betrancourt — *Animation: can it facilitate?* (IJHCS 2002)
- Mayer — *Multimedia Learning* (segmenting, signaling, coherence, transient information)
- Hundhausen, Douglas & Sturtevant — *A Meta-Study of Algorithm Visualization Effectiveness* (JVLC 2002)
- Grissom, Laplante & Naps — *Algorithm Visualization in CS Education: Comparing Levels of Student Engagement*
- Ulbricht et al. — *Can grammatical morphemes be taught? Evidence of gestures* (2023); Macedonia — *Your Body as a Tool to Learn Second Language Vocabulary* (2025)
- Heer, Robertson — *Animated Transitions in Statistical Data Graphics* (InfoVis 2007)
