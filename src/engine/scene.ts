import type { Entity, Flow, Link, Scene } from '../content/schema';
import { renderEntity } from './entities';
import { COLORS, anchorOf, edgePoint, entityBounds, project, unionBounds, type Bounds, type Point } from './iso';
import { escapeHtml } from '../ui/dom';

const NS = 'http://www.w3.org/2000/svg';
const GRID_EPS = 0.02;
const CAMERA_PAD = 46;
const CAMERA_MIN_W = 440;
const CAMERA_MIN_H = 280;
/** Legibility floor: a fitted view never renders the art below this on-screen
 * scale. Past it the frame keeps the content centred and crops the edges
 * instead of shrinking further (host.dataset.cropped marks it for the chrome). */
const SCALE_MIN = 0.75;

export const MOTION = {
  exit: 200,
  linkExit: 170,
  move: 520,
  enter: 380,
  enterTransform: 420,
  stagger: 45,
  draw: 380,
  exitDelay: 120,
  camera: 440,
  zoom: 180,
};

const EASE = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  back: (t: number) => 1 + 2.35 * Math.pow(t - 1, 3) + 1.35 * Math.pow(t - 1, 2),
  in: (t: number) => t * t * t,
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
};

/** Per-domain motion profiles: one vocabulary, different temperaments. The
 * numbers are the technology baseline; philosophy slows everything down and
 * settles without overshoot; language is quick and soft. A step's chapter
 * multiplies pacing on top (PACING), and motion.focus can dim the rest of the
 * scene (dimOthers) instead of only glowing the spotlight. */
interface MotionProfile {
  exit: number;
  exitEase: (t: number) => number;
  enter: number;
  enterTransform: number;
  enterEase: (t: number) => number;
  enterSettleEase: (t: number) => number;
  stagger: number;
  draw: number;
  move: number;
  cameraFloor: number;
  cameraSpan: number;
  cameraLeadK: number;
  /** Opacity for non-focused entities when a step authors motion.focus. */
  dimOthers: number;
}

const PROFILES: Record<string, MotionProfile> = {
  'system-design': {
    exit: 200, exitEase: EASE.in, enter: 380, enterTransform: 420,
    enterEase: EASE.out, enterSettleEase: EASE.back, stagger: 45, draw: 380, move: 520,
    cameraFloor: 280, cameraSpan: 240, cameraLeadK: 0.58, dimOthers: 1,
  },
  philosophy: {
    exit: 420, exitEase: EASE.inOut, enter: 560, enterTransform: 560,
    enterEase: EASE.out, enterSettleEase: EASE.out, stagger: 95, draw: 520, move: 760,
    cameraFloor: 380, cameraSpan: 300, cameraLeadK: 0.6, dimOthers: 0.45,
  },
  language: {
    exit: 240, exitEase: EASE.in, enter: 320, enterTransform: 380,
    enterEase: EASE.out, enterSettleEase: EASE.out, stagger: 60, draw: 340, move: 420,
    cameraFloor: 240, cameraSpan: 180, cameraLeadK: 0.55, dimOthers: 1,
  },
};

/** Chapter pacing multiplies the profile: problem steps are tense and quick,
 * insight steps breathe (wide stagger, unhurried camera, a beat before the
 * new content enters), tradeoffs weigh. Unlisted chapters are neutral. */
const PACING: Record<string, { stagger: number; cam: number; enter: number; leadPad: number }> = {
  setup: { stagger: 1, cam: 1, enter: 1, leadPad: 0 },
  problem: { stagger: 0.7, cam: 0.85, enter: 0.9, leadPad: 0 },
  solution: { stagger: 1, cam: 1, enter: 1, leadPad: 0 },
  technique: { stagger: 1, cam: 1, enter: 1, leadPad: 0 },
  insight: { stagger: 2.2, cam: 1.15, enter: 1.2, leadPad: 140 },
  tradeoff: { stagger: 1.5, cam: 1.05, enter: 1, leadPad: 60 },
  recap: { stagger: 1, cam: 1, enter: 1, leadPad: 0 },
};

interface Tween {
  start: number;
  delay: number;
  dur: number;
  from: number;
  to: number;
  ease: (t: number) => number;
  apply: (v: number) => void;
  done?: () => void;
  /** Which scene object this tween drives (`ent:<id>` / `link:<id>`); lets an
   * interrupt drop a leaving object's tween mid-flight instead of snapping it. */
  key?: string;
}

interface EntRuntime {
  id: string;
  spec: Entity;
  el: SVGGElement;
  sx: number;
  sy: number;
  lift: number;
  opacity: number;
  scale: number;
  /** Extra screen-space offset + non-uniform scale driven by per-type
   * entrance choreography (walk-in / rise / unfold / pop); all rest at 0/1. */
  offX: number;
  offY: number;
  scaleY: number;
  /** Spotlight dimming: authored motion.focus + a dimming profile pulls the
   * rest of the scene to profile.dimOthers. Multiplies opacity in applyEnt. */
  dim: number;
  dying: boolean;
}

interface LinkRuntime {
  id: string;
  spec: Link;
  el: SVGPathElement;
  label: SVGGElement | null;
  labelX: number;
  labelY: number;
  labelRevealing: boolean;
  labelHidden: boolean;
  arrows: SVGPolygonElement[];
  points: Point[];
  /** True only on the tick this link was created, so flow spawning can gate
   * on the draw order of the links that are actually new. */
  isNew: boolean;
  drawIndex?: number;
}

/** A pre-sampled polyline (LUT) of one flow route, so packets never call
 * getPointAtLength per frame. */
interface PathRoute {
  path: SVGPathElement;
  length: number;
  xs: Float64Array;
  ys: Float64Array;
  segs: number;
}

interface Packet {
  el: SVGGElement;
  length: number;
  xs: Float64Array;
  ys: Float64Array;
  segs: number;
  dist: number;
  dir: 1 | -1;
  speed: number;
  bounce: boolean;
  kind: string;
  flow: number;
}

interface FlowRuntime {
  id: number;
  flow: Flow;
  acc: number;
  n: number;
  paths: PathRoute[];
  rr: number;
  /** Semantic verb (burst): flood packets back-to-back when the gate opens. */
  burst: boolean;
  /** ms after goTo before this flow may spawn; gated on its own links' draw. */
  spawnDelay: number;
  spawnAt: number;
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function pathThrough(points: Point[]): string {
  if (!points.length) return '';
  if (points.length === 1) return `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  let d = `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    if (i < points.length - 1) {
      const next = points[i + 1];
      const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
      const r = Math.min(8, inLen / 2, outLen / 2);
      if (r > 1) {
        const ax = cur.x - ((cur.x - prev.x) / inLen) * r;
        const ay = cur.y - ((cur.y - prev.y) / inLen) * r;
        const bx = cur.x + ((next.x - cur.x) / outLen) * r;
        const by = cur.y + ((next.y - cur.y) / outLen) * r;
        d += ` L${ax.toFixed(2)} ${ay.toFixed(2)} Q${cur.x.toFixed(2)} ${cur.y.toFixed(2)} ${bx.toFixed(2)} ${by.toFixed(2)}`;
        continue;
      }
    }
    d += ` L${cur.x.toFixed(2)} ${cur.y.toFixed(2)}`;
  }
  return d;
}

function arrowPoints(points: Point[], atEnd: boolean): string {
  if (points.length < 2) return '';
  const tip = atEnd ? points[points.length - 1] : points[0];
  const prev = atEnd ? points[points.length - 2] : points[1];
  const dx = tip.x - prev.x;
  const dy = tip.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = tip.x - ux * 9;
  const by = tip.y - uy * 9;
  const px = -uy * 3.6;
  const py = ux * 3.6;
  return `${tip.x.toFixed(2)},${tip.y.toFixed(2)} ${(bx + px).toFixed(2)},${(by + py).toFixed(2)} ${(bx - px).toFixed(2)},${(by - py).toFixed(2)}`;
}

/** Drop duplicate and collinear points from an orthogonal grid route. */
function simplifyGrid(points: Point[]): Point[] {
  const dedup: Point[] = [];
  for (const p of points) {
    const last = dedup[dedup.length - 1];
    if (!last || Math.abs(last.x - p.x) > GRID_EPS || Math.abs(last.y - p.y) > GRID_EPS) {
      dedup.push({ x: p.x, y: p.y });
    }
  }
  const out: Point[] = [];
  for (const p of dedup) {
    while (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const cross = (b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x);
      if (Math.abs(cross) < 1e-8) out.pop();
      else break;
    }
    out.push(p);
  }
  return out;
}

/** Length of the segment a→b that lies inside a screen box (Liang–Barsky). */
function segmentInBox(a: Point, b: Point, box: Bounds): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const checks: Array<[number, number]> = [
    [-dx, a.x - box.x0],
    [dx, box.x1 - a.x],
    [-dy, a.y - box.y0],
    [dy, box.y1 - a.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return 0;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return 0;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return 0;
      if (r < t1) t1 = r;
    }
  }
  return t1 > t0 ? Math.hypot(dx, dy) * (t1 - t0) : 0;
}

function pointAlong(points: Point[], t: number): Point {
  if (points.length === 1) return points[0];
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lengths.push(d);
    total += d;
  }
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < points.length; i++) {
    if (target <= lengths[i - 1] || i === points.length - 1) {
      const f = lengths[i - 1] === 0 ? 0 : Math.max(0, Math.min(1, target / lengths[i - 1]));
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * f,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * f,
      };
    }
    target -= lengths[i - 1];
  }
  return points[points.length - 1];
}

const liveStages = new Set<SceneStage>();

export function destroyAllStages(): void {
  for (const stage of [...liveStages]) stage.destroy();
}

export class SceneStage {
  readonly host: HTMLElement;
  readonly svg: SVGSVGElement;
  private layers: {
    floor: SVGGElement;
    links: SVGGElement;
    packets: SVGGElement;
    ents: SVGGElement;
    over: SVGGElement;
  };
  private routeHost: SVGGElement;
  private ents = new Map<string, EntRuntime>();
  private links = new Map<string, LinkRuntime>();
  private flows: FlowRuntime[] = [];
  private packets: Packet[] = [];
  private tweens: Tween[] = [];
  private current: Scene | null = null;
  private previousScene: Scene | null = null;
  private stepIndex: number | null = null;
  private trafficEnabled = true;
  private dockHeight = 0;
  private dockCorners = new Set<string>();
  private dockLayer: HTMLDivElement;
  private dockKey = '';
  private view: ViewBox = { x: -400, y: -260, w: 800, h: 520 };
  private viewTween: { from: ViewBox; to: ViewBox; start: number; dur: number; kind: 'camera' | 'zoom' } | null = null;
  private userView: ViewBox | null = null;
  /** Content box of the last fitted step; a step whose box matches it is
   * value-only, so the camera — including a user pan or zoom — stays put. */
  private lastContent: Bounds | null = null;
  /** Last committed fitted view. Zoom clamps measure against this baseline so
   * the zoom-out limit stays stable while any view tween is mid-flight. */
  private fitView: ViewBox | null = null;
  private paused = false;
  private motionMql: MediaQueryList;
  /** Separate from user pause: true whenever prefers-reduced-motion is on, so
   * the Play button can never re-enable traffic against the OS preference. */
  private trafficSuppressed: boolean;
  /** Timestamp of the last pause toggle; null once the 150ms ramp has settled. */
  private pausedAt: number | null = null;
  private pausedRamp = 1;
  private epoch = 0;
  private reduced: boolean;
  private last = performance.now();
  private running = true;
  /** Set by destroy(): permanently disables wake()/goTo so no zombie rAF loop survives. */
  private destroyed = false;
  private rafId = 0;
  /** Per-domain motion temperament; technology is the baseline. */
  private profile: MotionProfile = PROFILES['system-design'];
  private cachedRect: DOMRect | null = null;
  private resizeObs: ResizeObserver;
  private drag: { x: number; y: number } | null = null;
  private onWheel: (e: WheelEvent) => void;
  private onDown: (e: PointerEvent) => void;
  private onMove: (e: PointerEvent) => void;
  private onUp: () => void;
  private onDbl: (e: MouseEvent) => void;
  private onKey: (e: KeyboardEvent) => void;
  private onMql: () => void;
  private onResize: () => void;
  private onScroll: () => void;
  private onVis: () => void;
  private rectRaf = 0;

  constructor(host: HTMLElement) {
    this.host = host;
    host.classList.add('scene');
    host.tabIndex = 0;
    host.setAttribute('role', 'application');
    host.setAttribute('aria-label', 'Interactive diagram. Plus and minus zoom, arrow keys pan after zooming, 0 or Escape fits.');
    this.svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
    this.svg.classList.add('scene-svg');
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', 'Animated diagram for this step');
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    this.svg.innerHTML = `
      <defs>
        <radialGradient id="ent-halo-grad">
          <stop offset="0" style="stop-color: var(--halo-color, #e2b264)" stop-opacity=".55"/>
          <stop offset=".7" style="stop-color: var(--halo-color, #e2b264)" stop-opacity=".22"/>
          <stop offset="1" style="stop-color: var(--halo-color, #e2b264)" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <g class="layer-floor"></g>
      <g class="layer-links"></g>
      <g class="layer-packets"></g>
      <g class="layer-ents"></g>
      <g class="layer-over"></g>
      <g class="route-host" visibility="hidden"></g>
    `;
    host.replaceChildren(this.svg);
    this.dockLayer = document.createElement('div');
    this.dockLayer.className = 'stage-dock';
    host.appendChild(this.dockLayer);
    this.motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced = this.motionMql.matches;
    this.trafficSuppressed = this.reduced;
    liveStages.add(this);
    if (this.reduced) this.paused = true;
    this.layers = {
      floor: this.svg.querySelector('.layer-floor') as SVGGElement,
      links: this.svg.querySelector('.layer-links') as SVGGElement,
      packets: this.svg.querySelector('.layer-packets') as SVGGElement,
      ents: this.svg.querySelector('.layer-ents') as SVGGElement,
      over: this.svg.querySelector('.layer-over') as SVGGElement,
    };
    this.routeHost = this.svg.querySelector('.route-host') as SVGGElement;

    this.resizeObs = new ResizeObserver(() => {
      this.cachedRect = this.host.getBoundingClientRect();
      this.refit();
    });
    this.resizeObs.observe(host);

    this.onWheel = (e) => {
      const rect = this.hostRect();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0015);
        this.zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
      } else if (this.userView) {
        e.preventDefault();
        this.panBy(-e.deltaX / rect.width, -e.deltaY / rect.height);
      }
    };
    this.onDown = (e) => {
      if (!this.userView) return;
      this.viewTween = null;
      this.drag = { x: e.clientX, y: e.clientY };
      this.host.setPointerCapture(e.pointerId);
      this.host.classList.add('is-dragging');
    };
    this.onMove = (e) => {
      if (!this.drag) return;
      const rect = this.hostRect();
      this.panBy((e.clientX - this.drag.x) / rect.width, (e.clientY - this.drag.y) / rect.height);
      this.drag = { x: e.clientX, y: e.clientY };
    };
    this.onUp = () => {
      this.drag = null;
      this.host.classList.remove('is-dragging');
    };
    this.onDbl = (e) => {
      const rect = this.hostRect();
      this.zoomAt(this.userView ? 0 : 2, e.clientX - rect.left, e.clientY - rect.top);
    };
    this.onKey = (e) => {
      const rect = this.hostRect();
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        this.zoomAt(1.3, rect.width / 2, rect.height / 2);
      } else if (e.key === '-') {
        e.preventDefault();
        this.zoomAt(1 / 1.3, rect.width / 2, rect.height / 2);
      } else if (e.key === '0' || e.key === 'Escape') {
        e.preventDefault();
        this.fit();
      } else if (this.userView && e.key.startsWith('Arrow')) {
        // Only when the reader has zoomed in; otherwise the lesson's own
        // step navigation owns the arrow keys.
        e.preventDefault();
        if (e.key === 'ArrowLeft') this.panBy(0.06, 0);
        else if (e.key === 'ArrowRight') this.panBy(-0.06, 0);
        else if (e.key === 'ArrowUp') this.panBy(0, 0.06);
        else if (e.key === 'ArrowDown') this.panBy(0, -0.06);
      }
    };
    this.onMql = () => {
      this.reduced = this.motionMql.matches;
      if (this.reduced) {
        // Land any in-flight camera/zoom tween at its target instead of
        // abandoning it mid-move (which would freeze the frame halfway).
        if (this.viewTween) this.view = { ...this.viewTween.to };
        this.finishTweens();
        this.viewTween = null;
        this.applyView();
        this.paused = true;
        this.trafficSuppressed = true;
      } else {
        this.trafficSuppressed = false;
        // Reduce-ON force-paused traffic; restoring play matches the media
        // query going back to "animations allowed".
        this.paused = false;
      }
      this.wake();
      this.host.dispatchEvent(new CustomEvent('sagestage:reduced', { bubbles: true }));
    };
    this.onResize = () => {
      this.cachedRect = this.host.getBoundingClientRect();
    };
    // Page scroll moves the host without resizing it, so the cached rect's
    // left/top would go stale and misplace wheel/dblclick anchors. Re-read it,
    // coalesced to one read per frame, on any scroll anywhere in the page.
    this.onScroll = () => {
      if (this.rectRaf) return;
      this.rectRaf = requestAnimationFrame(() => {
        this.rectRaf = 0;
        this.cachedRect = this.host.getBoundingClientRect();
      });
    };
    this.onVis = () => {
      if (!document.hidden) this.last = performance.now();
    };
    host.addEventListener('wheel', this.onWheel, { passive: false });
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerup', this.onUp);
    host.addEventListener('pointercancel', this.onUp);
    host.addEventListener('dblclick', this.onDbl);
    host.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.onVis);
    if (typeof this.motionMql.addEventListener === 'function') this.motionMql.addEventListener('change', this.onMql);
    else this.motionMql.addListener(this.onMql);

    this.loop();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** True while prefers-reduced-motion suppresses traffic; the player uses it
   * to hide/disable the Play button for traffic steps. */
  get suppressesTraffic(): boolean {
    return this.trafficSuppressed;
  }

  get isZoomed(): boolean {
    return !!this.userView;
  }

  setPaused(value: boolean): void {
    this.wake();
    if (this.paused !== value) this.pausedAt = performance.now();
    this.paused = value;
  }

  togglePaused(): boolean {
    this.wake();
    this.paused = !this.paused;
    this.pausedAt = performance.now();
    return this.paused;
  }

  /** Kept for the player's API; a deprecated no-op. The camera now frames each
   * step independently instead of reserving the whole lesson's composition. */
  frame(_scenes: Scene[]): void {}

  setTraffic(enabled: boolean): void {
    this.wake();
    if (this.trafficEnabled === enabled) return;
    this.trafficEnabled = enabled;
    if (!enabled) {
      this.clearPackets(true);
      this.flows = [];
    } else if (this.current) {
      // Traffic re-enabled mid-scene: its links are all already drawn, so no
      // flow may gate on a stale "new link" from an earlier step.
      for (const rt of this.links.values()) rt.isNew = false;
      this.rebuildFlows(this.current, true, 0);
    }
  }

  /** Cached host box for pointer/wheel math; refreshed by the ResizeObserver
   * and window resize, falling back to a live read before the first fire. */
  private hostRect(): DOMRect {
    return this.cachedRect ?? this.host.getBoundingClientRect();
  }

  /** Restart the rAF loop after an idle sleep. */
  private wake(): void {
    if (this.destroyed || this.running) return;
    this.running = true;
    this.last = performance.now();
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }

  /** Camera tween duration collapses to a frame under reduced motion. */
  private cameraDur(d: number): number {
    return this.reduced ? 1 : d;
  }

  private clearPackets(fade = false): void {
    const ep = this.epoch;
    for (const p of this.packets) {
      if (fade) {
        p.el.classList.add('pkt--leave');
        window.setTimeout(() => {
          if (ep !== this.epoch) return;
          p.el.remove();
        }, 180);
      } else {
        p.el.remove();
      }
    }
    this.packets = [];
  }

  /**
   * Bounds of what is actually drawn: measured entity groups include tags and
   * label pills, which the old fixed boxes missed (and clipped at the stage edge).
   */
  private contentBox(scene: Scene): Bounds {
    const boxes: Bounds[] = [];
    for (const [id, spec] of Object.entries(scene.entities ?? {}) as [string, Entity][]) {
      if (!spec.dock) boxes.push(this.entityVisualBox(id, spec));
    }
    for (const link of Object.values(scene.links ?? {}) as Link[]) {
      const from = scene.entities?.[link.from];
      const to = scene.entities?.[link.to];
      // Mirror rebuildLinks: links with missing or docked endpoints never draw.
      if (!from || !to || from.dock || to.dock) continue;
      const route = this.orthoRoute(link, scene);
      // A straight 2-point route is trimmed to the entity edges, so it never
      // extends past the anchors — only elbow waypoints need clearance boxes.
      if (route.length > 2) {
        for (const p of route) {
          const sp = project(p.x, p.y);
          boxes.push({ x0: sp.x - 16, y0: sp.y - 16, x1: sp.x + 16, y1: sp.y + 16 });
        }
      }
      if (link.label) {
        const screen = route.map((p) => project(p.x, p.y));
        if (screen.length) {
          const at = pointAlong(screen, link.labelAt ?? 0.5);
          const hw = (link.label.length * 6.8 + 16) / 2 + 12;
          const hh = 14;
          boxes.push({ x0: at.x - hw, y0: at.y - hh, x1: at.x + hw, y1: at.y + hh });
        }
      }
    }
    return boxes.length ? unionBounds(boxes) : { x0: -200, y0: -140, x1: 200, y1: 140 };
  }

  /** Measured visual box for an entity (includes tags and labels); falls back to entityBounds. */
  private entityVisualBox(id: string, spec: Entity): Bounds {
    const rt = this.ents.get(id);
    if (rt) {
      try {
        const bb = rt.el.getBBox();
        if (bb.width > 0.5 || bb.height > 0.5) {
          const p = project(spec.x, spec.y);
          const oy = p.y - (spec.lift ?? 0);
          return { x0: p.x + bb.x, y0: oy + bb.y, x1: p.x + bb.x + bb.width, y1: oy + bb.y + bb.height };
        }
      } catch {
        /* fall through */
      }
    }
    return entityBounds(spec);
  }

  /**
   * Fit the current step, not the whole lesson. When a previous view is given
   * the new view keeps the previous centre where it can, so adding a node grows
   * the frame outward ("making space") instead of jumping the diagram around.
   */
  private fitTarget(box: Bounds, anchor: ViewBox | null): ViewBox {
    let w = Math.max(CAMERA_MIN_W, box.x1 - box.x0 + CAMERA_PAD * 2);
    let h = Math.max(CAMERA_MIN_H, box.y1 - box.y0 + CAMERA_PAD * 2);
    const ratio =
      this.host.clientWidth && this.host.clientHeight ? this.host.clientWidth / this.host.clientHeight : 1.6;
    if (w / h < ratio) w = h * ratio;
    else h = w / ratio;
    let cx = (box.x0 + box.x1) / 2;
    let cy = (box.y0 + box.y1) / 2;
    if (anchor) {
      const minCx = box.x1 + CAMERA_PAD - w / 2;
      const maxCx = box.x0 - CAMERA_PAD + w / 2;
      const minCy = box.y1 + CAMERA_PAD - h / 2;
      const maxCy = box.y0 - CAMERA_PAD + h / 2;
      if (minCx <= maxCx) cx = Math.max(minCx, Math.min(maxCx, anchor.x + anchor.w / 2));
      if (minCy <= maxCy) cy = Math.max(minCy, Math.min(maxCy, anchor.y + anchor.h / 2));
    }
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  private viewsClose(a: ViewBox, b: ViewBox): boolean {
    const dx = Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) / Math.max(1, b.w);
    const dy = Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) / Math.max(1, b.h);
    const dw = Math.abs(a.w - b.w) / Math.max(1, b.w);
    const dh = Math.abs(a.h - b.h) / Math.max(1, b.h);
    return dx < 0.004 && dy < 0.004 && dw < 0.008 && dh < 0.008;
  }

  /** The viewsClose dead-zone thresholds applied to content boxes instead of
   * views: a step whose content box matches the previous step's is value-only
   * and must not move the camera at all, even under a panned user view. */
  private contentClose(a: Bounds, b: Bounds): boolean {
    const w = Math.max(1, a.x1 - a.x0);
    const h = Math.max(1, a.y1 - a.y0);
    const dcx = Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) / w;
    const dcy = Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2) / h;
    const dw = Math.abs(a.x1 - a.x0 - (b.x1 - b.x0)) / w;
    const dh = Math.abs(a.y1 - a.y0 - (b.y1 - b.y0)) / h;
    return dcx < 0.004 && dcy < 0.004 && dw < 0.008 && dh < 0.008;
  }

  /**
   * Legibility floor: a fitted view may not render the art below SCALE_MIN on
   * screen. When content is too large to fit at that scale the frame zooms in
   * to exactly the floor, stays centred on the content box, and lets the edges
   * crop — the reader pans, zooms or Fits from there.
   */
  private applyFloor(v: ViewBox, cb: Bounds): { view: ViewBox; cropped: boolean } {
    const hw = this.host.clientWidth;
    const hh = this.host.clientHeight;
    const scale = hw && hh ? Math.min(hw / v.w, hh / v.h) : Infinity;
    if (scale >= SCALE_MIN) return { view: v, cropped: false };
    const k = scale / SCALE_MIN;
    const cx = (cb.x0 + cb.x1) / 2;
    const cy = (cb.y0 + cb.y1) / 2;
    return {
      view: { x: cx - (v.w * k) / 2, y: cy - (v.h * k) / 2, w: v.w * k, h: v.h * k },
      cropped: true,
    };
  }

  private markCropped(cropped: boolean): void {
    if (cropped) this.host.dataset.cropped = '1';
    else this.host.removeAttribute('data-cropped');
  }

  /**
   * Reserve a strip for each occupied dock corner (bottom corners take a
   * bottom strip, top corners a top strip starting at the HUD line), and grow
   * the view into the remaining rect. When the measured content already clears
   * a corner's strip, that corner reserves nothing.
   */
  private presentView(v: ViewBox, content?: Bounds): ViewBox {
    if (!this.dockHeight || !this.dockCorners.size || !this.host.clientWidth || !this.host.clientHeight) return v;
    const hw = this.host.clientWidth;
    const hh = this.host.clientHeight;
    const dockW = Math.min(262, hw * 0.68);
    let out = v;
    let reserved = false;
    for (const corner of this.dockCorners) {
      const bottom = corner === 'bl' || corner === 'br';
      const stripH = bottom ? this.dockHeight : 44 + this.dockHeight;
      const fh = Math.min(0.42, stripH / hh);
      if (fh <= 0) continue;
      if (content) {
        const sx0 = ((content.x0 - v.x) / v.w) * hw;
        const sx1 = ((content.x1 - v.x) / v.w) * hw;
        const sy0 = ((content.y0 - v.y) / v.h) * hh;
        const sy1 = ((content.y1 - v.y) / v.h) * hh;
        const xClear = corner === 'bl' || corner === 'tl' ? sx0 > dockW + 12 : sx1 < hw - dockW - 12;
        const yClear = bottom ? sy1 < hh - stripH - 12 : sy0 > stripH + 12;
        if (xClear || yClear) continue;
      }
      const scale = 1 / (1 - fh);
      const w = v.w * scale;
      const h = v.h * scale;
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
      // Bottom corners pin the top edge; top corners pin the bottom edge.
      const nv: ViewBox = bottom
        ? { x: cx - w / 2, y: cy - v.h / 2, w, h }
        : { x: cx - w / 2, y: cy + v.h / 2 - h, w, h };
      if (!reserved || nv.w * nv.h > out.w * out.h) {
        out = nv;
        reserved = true;
      }
    }
    return reserved ? out : v;
  }

  /** Select the per-domain motion profile and mark the host so CSS can skin
   * the stage per discipline (halo color, grid weight, ambient focus breath). */
  setMotionProfile(domain: string): void {
    this.profile = PROFILES[domain] ?? PROFILES['system-design'];
    this.host.dataset.domain = domain;
  }

  goTo(scene: Scene, opts: { instant?: boolean; focus?: string[]; chapter?: string; stepIndex?: number; keepView?: boolean } = {}): void {
    if (this.destroyed) return;
    const pacing = PACING[opts.chapter ?? ''] ?? PACING.setup;
    this.wake();
    const instant = opts.instant || this.reduced;
    this.previousScene = this.current;
    this.current = scene;
    const docked = Object.entries(scene.entities ?? {}).filter(([, e]) => !!(e as Entity).dock) as [string, Entity][];
    const dockHeight = docked.reduce((sum, [, spec]) => sum + 42 + (spec.lines?.length ?? 1) * 17, 12);
    this.dockHeight = dockHeight;
    this.dockCorners = new Set(
      docked.map(([, spec]) => spec.dock).filter((c): c is 'tl' | 'tr' | 'bl' | 'br' => !!c),
    );
    if (opts.stepIndex !== undefined) this.stepIndex = opts.stepIndex;

    const desired = Object.fromEntries(Object.entries(scene.entities ?? {}).filter(([, e]) => !(e as Entity).dock));
    const desiredLinks = scene.links ?? {};
    this.syncDock(docked, instant);

    // Interrupt blending: drop (never snap) tweens whose target is leaving or
    // still arriving, so the tweens planned below start from the live values.
    // Tweens on objects that stay put run to their end as before.
    const dyingLink = new Set<string>();
    for (const id of this.links.keys()) if (!desiredLinks[id]) dyingLink.add(id);
    for (const tw of this.tweens) {
      const key = tw.key;
      if (key?.startsWith('ent:')) continue;
      if (key?.startsWith('link:') && dyingLink.has(key.slice(5))) continue;
      tw.apply(tw.to);
      tw.done?.();
    }
    this.tweens = [];

    let removedCount = 0;
    for (const [id, rt] of [...this.ents]) {
      if (!desired[id]) {
        removedCount++;
        rt.dying = true;
        // Exits accelerate (ease-in) and blend from wherever the interrupt
        // froze this entity — opacity from its current value, lift from where
        // the drop stopped.
        const fromOp = rt.opacity;
        const fromLift = rt.lift;
        this.addTween(this.profile.exit, 0, 0, 1, this.profile.exitEase, (t) => {
          rt.opacity = fromOp * (1 - t);
          rt.lift = fromLift + 14 * t;
          this.applyEnt(rt);
        }, () => {
          rt.el.remove();
          this.ents.delete(id);
        }, `ent:${id}`);
      }
    }

    const ids = Object.keys(desired);
    const autoFocus = !opts.focus;
    const focus = new Set<string>(opts.focus ?? []);
    const entrancePlans: Array<{ rt: EntRuntime; spec: Entity; order: number }> = [];
    for (const id of ids) {
      const spec = desired[id] as Entity;
      const p = project(spec.x, spec.y);
      const existing = this.ents.get(id);
      if (existing) {
        const changed = JSON.stringify(existing.spec) !== JSON.stringify(spec);
        existing.spec = spec;
        if (changed) {
          if (autoFocus) focus.add(id);
          existing.el.innerHTML = renderEntity(spec);
          // Restart the refresh animation without a forced reflow: drop the
          // class, let a frame be computed, then re-add it.
          existing.el.classList.remove('is-refreshed');
          const el = existing.el;
          const ep = this.epoch;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (ep !== this.epoch) return;
              el.classList.add('is-refreshed');
            });
          });
          window.setTimeout(() => {
            if (ep !== this.epoch) return;
            existing.el.classList.remove('is-refreshed');
          }, 420);
        }
        const moved =
          Math.abs(existing.sx - p.x) > 0.05 ||
          Math.abs(existing.sy - p.y) > 0.05 ||
          Math.abs(existing.lift - (spec.lift ?? 0)) > 0.05 ||
          Math.abs(existing.opacity - 1) > 0.01 ||
          Math.abs(existing.scale - 1) > 0.01;
        if (moved && spec.teleport) {
          // Semantic verb (teleport): this entity did not travel — it ceased
          // where it stood and appeared at its new coordinates. Fade down in
          // place, then re-enter at the destination.
          const tp = existing;
          const op0 = existing.opacity;
          const delay = removedCount ? MOTION.exitDelay : 0;
          this.addTween(Math.min(240, this.profile.exit), delay, 0, 1, EASE.in, (t) => {
            tp.opacity = op0 * (1 - t);
            tp.scale = 1 - 0.08 * t;
            this.applyEnt(tp);
          }, () => {
            tp.sx = p.x;
            tp.sy = p.y;
            tp.offX = 0;
            tp.offY = 0;
            tp.dim = 1;
            this.addTween(this.profile.enter * 0.8 * pacing.enter, 0, 0, 1, this.profile.enterEase, (u) => {
              tp.opacity = u;
              tp.lift = (spec.lift ?? 0) + 8 * (1 - u);
              tp.scale = 0.92 + 0.08 * u;
              tp.scaleY = 0.96 + 0.04 * u;
              this.applyEnt(tp);
            }, () => {
              tp.opacity = 1;
              tp.lift = spec.lift ?? 0;
              tp.scale = 1;
              tp.scaleY = 1;
              this.applyEnt(tp);
            }, `ent:${id}`);
          }, `ent:${id}`);
        } else if (moved) {
          const sx0 = existing.sx;
          const sy0 = existing.sy;
          const lift0 = existing.lift;
          const op0 = existing.opacity;
          const scale0 = existing.scale;
          const delay = removedCount ? MOTION.exitDelay : 0;
          this.addTween(this.profile.move, delay, 0, 1, EASE.inOut, (t) => {
            existing.sx = sx0 + (p.x - sx0) * t;
            existing.sy = sy0 + (p.y - sy0) * t;
            existing.lift = lift0 + ((spec.lift ?? 0) - lift0) * t;
            existing.opacity = op0 + (1 - op0) * t;
            existing.scale = scale0 + (1 - scale0) * t;
            this.applyEnt(existing);
          }, undefined, `ent:${id}`);
        } else {
          existing.sx = p.x;
          existing.sy = p.y;
          existing.lift = spec.lift ?? 0;
          existing.opacity = 1;
          existing.scale = 1;
          existing.scaleY = 1;
          existing.offX = 0;
          existing.offY = 0;
          this.applyEnt(existing);
        }
      } else {
        if (autoFocus) focus.add(id);
        const el = document.createElementNS(NS, 'g') as SVGGElement;
        el.classList.add('ent', `ent--${spec.type}`);
        el.dataset.id = id;
        el.innerHTML = renderEntity(spec);
        const pose = this.enterPose(spec);
        const rt: EntRuntime = {
          id,
          spec,
          el,
          sx: p.x,
          sy: p.y,
          lift: (spec.lift ?? 0) + pose.lift,
          opacity: 0,
          scale: pose.scale,
          offX: pose.offX,
          offY: pose.offY,
          scaleY: pose.scaleY,
          dim: 1,
          dying: false,
        };
        this.applyEnt(rt);
        (spec.type === 'zone' ? this.layers.floor : this.layers.ents).appendChild(el);
        this.ents.set(id, rt);
        entrancePlans.push({ rt, spec, order: entrancePlans.length });
      }
    }

    let cameraMoved = false;
    let cameraDur = 0;
    if (!opts.keepView) {
      const cb = this.contentBox(scene);
      const unchanged = !!this.lastContent && this.contentClose(this.lastContent, cb);
      this.lastContent = cb;
      if (unchanged) {
        // Value-only step: the content box matches the previous step's, so the
        // frame the reader already has — including a pan or zoom they made —
        // still frames it exactly. The camera does not animate and their view
        // survives untouched; a structural change is what refits. An in-flight
        // camera/zoom tween is left alone to land at its target — killing it
        // here would freeze the frame at an interpolated midpoint.
      } else {
        const anchor = this.previousScene ? { ...this.view } : null;
        const floored = this.applyFloor(this.presentView(this.fitTarget(cb, anchor), cb), cb);
        const presented = floored.view;
        this.markCropped(floored.cropped);
        this.fitView = { ...presented };
        if (instant) {
          this.view = presented;
          this.viewTween = null;
        } else if (this.viewsClose(this.view, presented)) {
          // A sub-pixel refit leaves the previous view untouched — the frame is
          // genuinely still instead of snapping the residual delta in one frame.
          this.viewTween = null;
        } else {
          // Camera duration scales with travel distance: a big make-room move
          // gets more time than a small nudge.
          const from = this.view;
          const dcx = presented.x + presented.w / 2 - (from.x + from.w / 2);
          const dcy = presented.y + presented.h / 2 - (from.y + from.h / 2);
          const dist = Math.max(
            Math.abs(dcx) / from.w,
            Math.abs(dcy) / from.h,
            Math.abs(presented.w - from.w) / from.w,
          );
          cameraDur = this.cameraDur((this.profile.cameraFloor + this.profile.cameraSpan * Math.min(1, dist * 3)) * pacing.cam);
          this.viewTween = { from: { ...from }, to: presented, start: performance.now(), dur: cameraDur, kind: 'camera' };
          cameraMoved = true;
        }
        this.userView = null;
        this.applyView();
        this.setFitted(true);
      }
    }

    // When the frame itself has to grow, let it make room first, then bring the
    // new node/link in. A node never pops into the old, too-small frame.
    const contentLead = instant ? 0 : cameraMoved ? Math.round(cameraDur * this.profile.cameraLeadK) : 80;
    // Dock cards read this to delay their entrance until the camera has made
    // room (CSS contract: animation-delay: var(--sage-lead, 240ms)).
    this.host.style.setProperty('--sage-lead', instant ? '0ms' : `${contentLead}ms`);
    for (const plan of entrancePlans) {
      // Per-type choreography: the type decides how it arrives (people walk
      // in, stacks build up, cards unfold, terms pop, servers drop in).
      const pose = this.enterPose(plan.spec);
      const rest = plan.spec.lift ?? 0;
      const delay = instant ? 0 : contentLead + pacing.leadPad + plan.order * this.profile.stagger * pacing.stagger;
      // Fade channel.
      this.addTween(instant ? 1 : this.profile.enter * pacing.enter, delay, 0, 1, this.profile.enterEase, (t) => {
        plan.rt.opacity = t;
        this.applyEnt(plan.rt);
      }, () => {
        plan.rt.opacity = 1;
        this.applyEnt(plan.rt);
      }, `ent:${plan.rt.id}`);
      // Transform channel, shaped by the type's pose and settling with the
      // profile's ease (back-overshoot for technology, plain settle elsewhere).
      this.addTween(instant ? 1 : this.profile.enterTransform * pacing.enter, delay, 0, 1, pose.ease, (t) => {
        plan.rt.lift = rest + pose.lift * (1 - t);
        plan.rt.scale = pose.scale + (1 - pose.scale) * t;
        plan.rt.scaleY = pose.scaleY + (1 - pose.scaleY) * t;
        plan.rt.offX = pose.offX * (1 - t);
        plan.rt.offY = pose.offY * (1 - t);
        this.applyEnt(plan.rt);
      }, () => {
        plan.rt.lift = rest;
        plan.rt.scale = 1;
        plan.rt.scaleY = 1;
        plan.rt.offX = 0;
        plan.rt.offY = 0;
        plan.rt.opacity = 1;
        this.applyEnt(plan.rt);
        pose.after?.();
      }, `ent:${plan.rt.id}`);
    }

    this.pulseFocus(focus);
    // Spotlight dimming: only AUTHORED focus dims the rest of the scene (auto
    // "something changed" focus never does — every step changes something).
    if (!instant && opts.focus && this.profile.dimOthers < 1) {
      for (const rt of this.ents.values()) {
        if (rt.dying) continue;
        const target = focus.has(rt.id) ? 1 : this.profile.dimOthers;
        if (Math.abs(rt.dim - target) < 0.01) continue;
        const from = rt.dim;
        this.addTween(this.profile.enter * 0.8, contentLead, from, target, this.profile.enterEase, (v) => {
          rt.dim = v;
          this.applyEnt(rt);
        }, undefined, `ent:${rt.id}`);
      }
    } else if (!opts.focus) {
      // Returning to a non-spotlit step: restore anything a previous
      // authored-focus step dimmed.
      for (const rt of this.ents.values()) {
        if (rt.dying || Math.abs(rt.dim - 1) < 0.01) continue;
        const from = rt.dim;
        this.addTween(this.profile.enter * 0.6, 0, from, 1, this.profile.enterEase, (v) => {
          rt.dim = v;
          this.applyEnt(rt);
        }, undefined, `ent:${rt.id}`);
      }
    }
    this.rebuildLinks(scene, instant, contentLead);
    if (this.trafficEnabled) {
      this.rebuildFlows(scene, instant, contentLead);
    } else {
      this.flows = [];
      this.clearPackets(true);
    }
    this.sortDepth();
  }

  private pulseFocus(ids: Set<string>): void {
    // The halo stays on until the next goTo re-plans focus — the reader keeps
    // the spotlight while they read, and the CSS transition eases it out.
    for (const rt of this.ents.values()) rt.el.classList.remove('is-focus');
    if (!ids.size) return;
    for (const rt of this.ents.values()) rt.el.classList.toggle('is-focus', ids.has(rt.id));
  }

  /** Per-entity-type entrance choreography. The pose is where the transform
   * channel starts; the tween carries it to rest, so each type arrives the
   * way it is: people walk along the ground axis, stacks build upward, cards
   * unfold, terms pop, db lands with a write-pulse, everything else drops in. */
  private enterPose(spec: Entity): {
    offX: number;
    offY: number;
    lift: number;
    scale: number;
    scaleY: number;
    ease: (t: number) => number;
    after?: () => void;
  } {
    switch (spec.type) {
      case 'people':
        // Walk in along the +x world axis (screen down-right), no drop.
        return { offX: 3.2 * 14, offY: 3.2 * 7, lift: 0, scale: 1, scaleY: 1, ease: EASE.out };
      case 'stack':
        // Build upward: rises from a squashed silhouette with a slight overshoot.
        return { offX: 0, offY: 0, lift: 0, scale: 1, scaleY: 0.35, ease: EASE.back };
      case 'card':
      case 'panel':
      case 'quote':
        // Unfold in place: opens downward from a folded sliver, no drop.
        return { offX: 0, offY: 0, lift: 0, scale: 1, scaleY: 0.85, ease: EASE.out };
      case 'term':
        // Pop: scales up from slightly small, quick decel.
        return { offX: 0, offY: 0, lift: 0, scale: 0.88, scaleY: 1, ease: EASE.outQuart };
      case 'db':
        // Drop in, then a write-pulse on landing.
        return { offX: 0, offY: 0, lift: 14, scale: 0.982, scaleY: 1, ease: EASE.back, after: () => this.landPulse(spec) };
      default:
        // Drop in from above with the profile's settle ease.
        return { offX: 0, offY: 0, lift: 14, scale: 0.982, scaleY: 1, ease: EASE.back };
    }
  }

  /** One halo breathe on a just-landed entity (db write-pulse). */
  private landPulse(spec: Entity): void {
    const rt = [...this.ents.values()].find((r) => r.spec === spec);
    if (!rt || rt.dying) return;
    rt.el.classList.remove('is-refreshed');
    const el = rt.el;
    const ep = this.epoch;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (ep !== this.epoch) return;
        el.classList.add('is-refreshed');
      });
    });
    window.setTimeout(() => {
      if (ep !== this.epoch) return;
      el.classList.remove('is-refreshed');
    }, 420);
  }

  private syncDock(entries: [string, Entity][], instant: boolean): void {
    const key = JSON.stringify(entries.map(([id, spec]) => [id, spec.dock, spec.title, spec.lines, spec.label, spec.sub]));
    if (key === this.dockKey) return;
    this.dockKey = key;
    if (!entries.length) {
      this.dockLayer.innerHTML = '';
      return;
    }
    const corners: Array<Entity['dock'] & string> = ['tl', 'tr', 'bl', 'br'];
    this.dockLayer.innerHTML = corners
      .map((corner) => {
        const cards = entries.filter(([, spec]) => spec.dock === corner);
        if (!cards.length) return '';
        return `<div class="dock-stack" data-corner="${corner}"${instant ? ' data-instant' : ''}>
          ${cards
            .map(([, spec]) => {
              const title = spec.title ?? (Array.isArray(spec.label) ? spec.label.join(' ') : spec.label) ?? 'Note';
              const lines = spec.lines ?? (spec.sub ? [spec.sub] : []);
              return `<aside class="dock-card">
                <div class="dock-card__head"><span class="dock-card__dot"></span><span>${escapeHtml(title)}</span></div>
                ${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
              </aside>`;
            })
            .join('')}
        </div>`;
      })
      .join('');
  }

  replay(): void {
    if (!this.current) return;
    const current = this.current;
    const previous = this.previousScene;
    const index = this.stepIndex ?? undefined;
    const ep = this.epoch;
    if (previous && previous !== current) {
      this.goTo(previous, { instant: true, stepIndex: index, keepView: true });
      // One rAF lands after the stage's own tick callback in the same frame, so
      // the previous scene's final state never paints — the real transition's
      // start state is what reaches the screen. If the reader navigated in the
      // one-frame window, this.current is no longer `previous` and we stand down.
      requestAnimationFrame(() => {
        if (ep !== this.epoch) return;
        if (this.current === previous) this.goTo(current, { stepIndex: index, keepView: true });
      });
    } else {
      // First render, or a replay of the very first step: wipe the stage and
      // let the real staggered entrance play — no mass-fade, no flash.
      this.previousScene = null;
      this.clearSceneDom();
      this.goTo(current, { stepIndex: index, keepView: true });
    }
  }

  /** Remove every drawn entity, link and packet so the next goTo enters from an
   * empty stage (used by replay when there is no previous step to show). */
  private clearSceneDom(): void {
    this.tweens = [];
    for (const rt of this.ents.values()) rt.el.remove();
    this.ents.clear();
    for (const rt of this.links.values()) {
      rt.el.remove();
      rt.label?.remove();
      for (const arrow of rt.arrows) arrow.remove();
    }
    this.links.clear();
    this.clearPackets(false);
    this.flows = [];
  }

  fit(): void {
    this.wake();
    this.userView = null;
    if (!this.current) return;
    const cb = this.contentBox(this.current);
    const floored = this.applyFloor(this.presentView(this.fitTarget(cb, null), cb), cb);
    this.markCropped(floored.cropped);
    this.fitView = { ...floored.view };
    this.viewTween = { from: { ...this.view }, to: floored.view, start: performance.now(), dur: this.cameraDur(MOTION.camera), kind: 'camera' };
    // A manual fit carries no entrance choreography, so dock cards get no lead.
    this.host.style.setProperty('--sage-lead', '0ms');
    this.setFitted(true);
  }

  refit(): void {
    this.wake();
    if (!this.current || !this.host.clientWidth || this.userView) return;
    const cb = this.contentBox(this.current);
    // Keep the previous centre where containment allows — the same policy
    // goTo follows — so a resize reflows the frame instead of re-centring on
    // the content centroid.
    const floored = this.applyFloor(this.presentView(this.fitTarget(cb, { ...this.view }), cb), cb);
    this.markCropped(floored.cropped);
    this.fitView = { ...floored.view };
    this.view = floored.view;
    this.viewTween = null;
    this.applyView();
  }

  destroy(): void {
    this.destroyed = true;
    this.epoch++;
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.viewTween = null;
    this.tweens = [];
    this.flows = [];
    for (const p of this.packets) p.el.remove();
    this.packets = [];
    liveStages.delete(this);
    this.resizeObs.disconnect();
    this.dockLayer?.remove();
    this.host.removeEventListener('wheel', this.onWheel);
    this.host.removeEventListener('pointerdown', this.onDown);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerup', this.onUp);
    this.host.removeEventListener('pointercancel', this.onUp);
    this.host.removeEventListener('dblclick', this.onDbl);
    this.host.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll, { capture: true });
    if (this.rectRaf) cancelAnimationFrame(this.rectRaf);
    document.removeEventListener('visibilitychange', this.onVis);
    if (typeof this.motionMql.removeEventListener === 'function') this.motionMql.removeEventListener('change', this.onMql);
    else this.motionMql.removeListener(this.onMql);
    this.svg.remove();
  }

  private setFitted(v: boolean): void {
    // The is-zoomed class is the consumed zoom surface (CSS + pan gating);
    // the old sagestage:view event had no listeners and is gone.
    this.host.classList.toggle('is-zoomed', !v);
  }

  private applyView(): void {
    this.svg.setAttribute('viewBox', `${this.view.x.toFixed(2)} ${this.view.y.toFixed(2)} ${this.view.w.toFixed(2)} ${this.view.h.toFixed(2)}`);
  }

  private zoomAt(factor: number, px: number, py: number): void {
    this.wake();
    const rect = this.hostRect();
    const fx = px / rect.width;
    const fy = py / rect.height;
    if (factor === 0) {
      this.fit();
      return;
    }
    const base = this.userView ?? this.view;
    let w = base.w / factor;
    let h = base.h / factor;
    // Clamp against the fitted baseline, not the currently animating view, so
    // the zoom-out limit cannot ratchet when zooming during or right after a
    // camera or zoom tween.
    const fitW = this.fitView?.w ?? this.view.w;
    const fitH = this.fitView?.h ?? this.view.h;
    w = Math.max(140, Math.min(w, fitW * 4));
    h = Math.max(90, Math.min(h, fitH * 4));
    const x = base.x + base.w * fx - w * fx;
    const y = base.y + base.h * fy - h * fy;
    this.userView = { x, y, w, h };
    // A user zoom is a quick, decelerating move — distinct from a camera refit.
    this.viewTween = { from: { ...this.view }, to: this.userView, start: performance.now(), dur: this.cameraDur(MOTION.zoom), kind: 'zoom' };
    this.setFitted(false);
  }

  private panBy(dx: number, dy: number): void {
    this.wake();
    this.viewTween = null;
    if (!this.userView) return;
    const base = this.userView;
    base.x -= dx * base.w;
    base.y -= dy * base.h;
    this.view = { ...base };
    this.applyView();
  }

  private applyEnt(rt: EntRuntime): void {
    rt.el.setAttribute(
      'transform',
      `translate(${(rt.sx + rt.offX).toFixed(2)} ${(rt.sy - rt.lift + rt.offY).toFixed(2)}) scale(${rt.scale.toFixed(3)} ${rt.scaleY.toFixed(3)})`,
    );
    rt.el.setAttribute('opacity', (rt.opacity * rt.dim).toFixed(3));
  }

  private sortDepth(): void {
    const all = [...this.ents.values()];
    const cards = all
      .filter((rt) => rt.spec.type === 'panel' || rt.spec.type === 'card' || rt.spec.type === 'quote')
      .sort((a, b) => a.sy - b.sy);
    const standing = all
      .filter((rt) => rt.spec.type !== 'zone' && !cards.includes(rt))
      .sort((a, b) => a.sy - b.sy);
    for (const rt of standing) this.layers.ents.appendChild(rt.el);
    for (const rt of cards) this.layers.ents.appendChild(rt.el);
  }

  /**
   * Route a link on the isometric grid: straight when the endpoints share a
   * grid axis, otherwise one or more 90° elbows along grid axes. The old
   * arbitrary midpoint bow is gone, so every connector is either straight or
   * an explicit right-angle run.
   */
  private orthoRoute(spec: Link, scene: Scene): Point[] {
    const from = scene.entities?.[spec.from];
    const to = scene.entities?.[spec.to];
    if (!from || !to) return [];
    const waypoints: Point[] = [
      { x: from.x, y: from.y },
      ...(spec.via ?? []).map(([x, y]) => ({ x, y })),
      { x: to.x, y: to.y },
    ];
    const obstacles: Bounds[] = [];
    for (const [id, ent] of Object.entries(scene.entities ?? {}) as [string, Entity][]) {
      if (id === spec.from || id === spec.to || ent.dock || ent.type === 'zone') continue;
      const a = anchorOf(ent);
      obstacles.push({ x0: a.x - a.hw - 8, y0: a.y - a.hh - 8, x1: a.x + a.hw + 8, y1: a.y + a.hh + 8 });
    }
    // A clear run stays a single straight line. Only a blocked direct line (or
    // explicit via points) gets an orthogonal 90° route.
    if (!(spec.via?.length)) {
      const sa = project(from.x, from.y);
      const sb = project(to.x, to.y);
      let blocked = false;
      for (const box of obstacles) {
        if (segmentInBox(sa, sb, box) > 2) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return [waypoints[0], waypoints[waypoints.length - 1]];
    }
    const out: Point[] = [waypoints[0]];
    for (let i = 1; i < waypoints.length; i++) {
      const a = out[out.length - 1];
      const b = waypoints[i];
      if (Math.abs(a.x - b.x) <= GRID_EPS || Math.abs(a.y - b.y) <= GRID_EPS) {
        out.push({ x: b.x, y: b.y });
        continue;
      }
      out.push(this.pickCorner(a, b, obstacles), { x: b.x, y: b.y });
    }
    return simplifyGrid(out);
  }

  private pickCorner(a: Point, b: Point, obstacles: Bounds[]): Point {
    const c1 = { x: b.x, y: a.y };
    const c2 = { x: a.x, y: b.y };
    const sa = project(a.x, a.y);
    const sb = project(b.x, b.y);
    const score = (c: Point) => {
      const sc = project(c.x, c.y);
      let hit = 0;
      for (const box of obstacles) hit += segmentInBox(sa, sc, box) + segmentInBox(sc, sb, box);
      return hit;
    };
    const h1 = score(c1);
    const h2 = score(c2);
    if (Math.abs(h1 - h2) > 1) return h1 < h2 ? c1 : c2;
    const direct = { x: sb.x - sa.x, y: sb.y - sa.y };
    const len = Math.hypot(direct.x, direct.y) || 1;
    const along = (c: Point) => {
      const sc = project(c.x, c.y);
      return ((sc.x - sa.x) * direct.x + (sc.y - sa.y) * direct.y) / len;
    };
    if (Math.abs(along(c1) - along(c2)) > 1) return along(c1) > along(c2) ? c1 : c2;
    return c1;
  }

  private rebuildLinks(scene: Scene, instant: boolean, cameraLead = 0): void {
    const desired = scene.links ?? {};
    for (const rt of this.links.values()) rt.isNew = false;
    for (const [id, rt] of [...this.links]) {
      if (!desired[id]) {
        const el = rt.el;
        const label = rt.label;
        const arrows = [...rt.arrows];
        // A link interrupted mid-draw keeps its frozen dash offset and fades
        // from where it stopped; dash styles only clear once it is gone.
        const frozen = parseFloat(el.style.strokeDashoffset);
        if (Number.isFinite(frozen) && frozen > 0) {
          const len = el.getTotalLength();
          el.style.strokeDasharray = `${len}`;
          el.style.strokeDashoffset = `${frozen}`;
        }
        const liveOp = (n: Element | null) => {
          const v = n?.getAttribute('opacity');
          return v === null || v === undefined ? 1 : parseFloat(v);
        };
        const elOp = liveOp(el);
        const labelOp = liveOp(label);
        const arrowOps = arrows.map(liveOp);
        this.addTween(MOTION.linkExit, 0, 1, 0, EASE.in, (v) => {
          el.setAttribute('opacity', String(elOp * v));
          label?.setAttribute('opacity', String(labelOp * v));
          arrows.forEach((arrow, ai) => arrow.setAttribute('opacity', String(arrowOps[ai] * v)));
        }, () => {
          el.remove();
          label?.remove();
          for (const arrow of arrows) arrow.remove();
          this.links.delete(id);
        }, `link:${id}`);
      }
    }
    let i = 0;
    for (const [id, spec] of Object.entries(desired)) {
      const from = scene.entities?.[spec.from];
      const to = scene.entities?.[spec.to];
      if (!from || !to || from.dock || to.dock) continue;
      const fromAnchor = anchorOf(from);
      const toAnchor = anchorOf(to);
      const route = this.orthoRoute(spec, scene);
      const screen = route.map((p) => project(p.x, p.y));
      let points: Point[];
      if (screen.length >= 2) {
        const start = edgePoint(fromAnchor, screen[1].x, screen[1].y);
        const end = edgePoint(toAnchor, screen[screen.length - 2].x, screen[screen.length - 2].y);
        points = [start, ...screen.slice(1, -1), end];
      } else {
        points = [fromAnchor, toAnchor].map((p) => ({ x: p.x, y: p.y }));
      }
      const d = pathThrough(points);
      let rt = this.links.get(id);
      if (!rt) {
        const el = document.createElementNS(NS, 'path') as SVGPathElement;
        el.setAttribute('d', d);
        el.classList.add('link', `link--${spec.style ?? 'solid'}`);
        this.layers.links.appendChild(el);
        let label: SVGGElement | null = null;
        let labelX = 0;
        let labelY = 0;
        if (spec.label) {
          label = document.createElementNS(NS, 'g') as SVGGElement;
          label.classList.add('link-label');
          const at = pointAlong(points, spec.labelAt ?? 0.5);
          labelX = at.x;
          labelY = at.y;
          const w = Math.max(28, spec.label.length * 6.8 + 16);
          label.innerHTML = `<rect class="link-label-rect" x="${-w / 2}" y="-11" width="${w}" height="21" rx="5" stroke-width="1.1"/><text class="link-label-text" x="0" y="3.5" text-anchor="middle" font-family="inherit" font-size="10.5" font-weight="600">${escapeHtml(spec.label)}</text>`;
          label.setAttribute('transform', `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`);
          this.layers.over.appendChild(label);
        }
        rt = { id, spec, el, label, labelX, labelY, labelRevealing: !instant, labelHidden: false, arrows: [], points, isNew: true, drawIndex: i };
        this.links.set(id, rt);
        const rtRef = rt;
        this.syncArrows(rt);
        const len = el.getTotalLength();
        if (!instant) {
          el.style.strokeDasharray = `${len}`;
          el.style.strokeDashoffset = `${len}`;
          const delay = 120 + cameraLead + i * 90;
          this.addTween(this.profile.draw, delay, len, 0, EASE.out, (v) => {
            el.style.strokeDashoffset = `${v}`;
          }, () => {
            el.style.strokeDasharray = '';
            el.style.strokeDashoffset = '';
          }, `link:${id}`);
          label?.setAttribute('opacity', '0');
          if (label) {
            const labelRef = label;
            this.addTween(220, delay + this.profile.draw * 0.7, 0, 1, EASE.out, (v) => {
              if (!rtRef.labelHidden) labelRef.setAttribute('opacity', String(v));
            }, () => {
              rtRef.labelRevealing = false;
            }, `link:${id}`);
          }
          for (const arrow of rtRef.arrows) {
            arrow.setAttribute('opacity', '0');
            this.addTween(180, delay + this.profile.draw * 0.72, 0, 1, EASE.out, (v) => arrow.setAttribute('opacity', String(v)), undefined, `link:${id}`);
          }
        }
      } else {
        rt.spec = spec;
        rt.el.setAttribute('d', d);
        rt.el.classList.toggle('link--off', spec.style === 'off');
        rt.el.classList.toggle('link--dashed', spec.style === 'dashed');
        rt.points = points;
        this.syncArrows(rt);
        if (!spec.label && rt.label) {
          rt.label.remove();
          rt.label = null;
        }
        if (rt.label && spec.label) {
          const at = pointAlong(points, spec.labelAt ?? 0.5);
          const text = rt.label.querySelector('text');
          const rect = rt.label.querySelector('rect');
          if (text) text.textContent = spec.label;
          if (rect) {
            const w = Math.max(28, spec.label.length * 6.8 + 16);
            rect.setAttribute('width', String(w));
          }
          void at;
        }
      }
      i++;
    }
    this.placeLinkLabels(scene);
  }

  private syncArrows(rt: LinkRuntime): void {
    for (const arrow of rt.arrows) arrow.remove();
    rt.arrows = [];
    const ends = rt.spec.heads === 'both' ? [true, false] : rt.spec.heads === 'none' ? [] : [true];
    for (const atEnd of ends) {
      const poly = document.createElementNS(NS, 'polygon') as SVGPolygonElement;
      poly.setAttribute('points', arrowPoints(rt.points, atEnd));
      poly.setAttribute('class', `arrow${rt.spec.style === 'off' ? ' is-off' : ''}`);
      this.layers.links.appendChild(poly);
      rt.arrows.push(poly);
    }
  }

  private placeLinkLabels(scene: Scene): void {
    const placed: Bounds[] = [];
    const placedText: { text: string; x: number; y: number }[] = [];
    for (const [id, spec] of Object.entries(scene.entities ?? {}) as [string, Entity][]) {
      if (spec.dock) continue;
      const b = this.entityVisualBox(id, spec);
      placed.push({ x0: b.x0 - 3, y0: b.y0 - 3, x1: b.x1 + 3, y1: b.y1 + 3 });
    }
    for (const rt of this.links.values()) {
      const spec = rt.spec;
      if (!rt.label || !spec.label) continue;
      const text = rt.label.querySelector('text');
      const rect = rt.label.querySelector('rect');
      if (!text || !rect) continue;
      const duplicate = placedText.find(
        (p) => p.text === spec.label && Math.hypot(p.x - rt.labelX, p.y - rt.labelY) < 160,
      );
      if (duplicate) {
        rt.labelHidden = true;
        rt.label.setAttribute('opacity', '0');
        continue;
      }
      rt.labelHidden = false;
      const w = Math.max(28, spec.label.length * 6.8 + 16);
      const h = 21;
      let best = { cx: 0, cy: 0, box: { x0: 0, y0: 0, x1: 0, y1: 0 } };
      let bestCost = Infinity;
      const preferred = spec.labelAt ?? 0.5;
      const tValues = [...new Set([preferred, 0.45, 0.55, 0.35, 0.65, 0.28, 0.72, 0.2, 0.8, 0.14, 0.86, 0.5])];
      const offsets = [0, -12, 12, -24, 24, -38, 38, -54, 54];
      for (const t of tValues) {
        for (const off of offsets) {
          const p = pointAlong(rt.points, t);
          const a = pointAlong(rt.points, Math.max(0, t - 0.01));
          const b = pointAlong(rt.points, Math.min(1, t + 0.01));
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const cx = p.x + nx * off;
          const cy = p.y + ny * off;
          const box = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
          let overlap = 0;
          for (const o of placed) {
            const ox = Math.min(box.x1, o.x1) - Math.max(box.x0, o.x0);
            const oy = Math.min(box.y1, o.y1) - Math.max(box.y0, o.y0);
            if (ox > 0 && oy > 0) overlap += ox * oy;
          }
          // Keep labels close to their own line; a far-away zero-overlap spot is
          // worse than a small overlap right on the link.
          const cost = overlap + Math.abs(off) * 10 + Math.abs(t - preferred) * 160;
          if (cost < bestCost) {
            bestCost = cost;
            best = { cx, cy, box };
          }
        }
      }
      text.setAttribute('x', '0');
      text.setAttribute('y', '3.5');
      rect.setAttribute('x', String(-w / 2));
      rect.setAttribute('y', '-11');
      rect.setAttribute('width', String(w));
      const label = rt.label;
      if (!rt.labelRevealing) label.setAttribute('opacity', '1');
      const fromX = rt.labelX;
      const fromY = rt.labelY;
      const toX = best.cx;
      const toY = best.cy;
      rt.labelX = toX;
      rt.labelY = toY;
      if (this.reduced || (Math.abs(fromX - toX) < 1 && Math.abs(fromY - toY) < 1)) {
        label.setAttribute('transform', `translate(${toX.toFixed(2)} ${toY.toFixed(2)})`);
      } else {
        this.addTween(240, 0, 0, 1, EASE.inOut, (t) => {
          const x = fromX + (toX - fromX) * t;
          const y = fromY + (toY - fromY) * t;
          label.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        });
      }
      placed.push(best.box);
      placedText.push({ text: spec.label, x: best.cx, y: best.cy });
    }
  }

  private rebuildFlows(scene: Scene, instant = false, cameraLead = 0): void {
    this.clearPackets(true);
    this.routeHost.replaceChildren();
    this.flows = [];
    const now = performance.now();
    for (const [flowIndex, flow] of (scene.flows ?? []).entries()) {
      const links = flow.route.filter((r): r is string => typeof r === 'string');
      const paths: PathRoute[] = [];
      if (links.length) {
        const points: Point[] = [];
        for (const linkId of links) {
          const rt = this.links.get(linkId);
          if (!rt) continue;
          if (!points.length) points.push(...rt.points);
          else points.push(...rt.points.slice(1));
        }
        if (points.length) {
          const path = document.createElementNS(NS, 'path') as SVGPathElement;
          path.setAttribute('d', pathThrough(points));
          this.routeHost.appendChild(path);
          // Pre-sample the route so packets lerp a polyline per frame instead
          // of querying getPointAtLength for their whole lifetime.
          const length = path.getTotalLength();
          const segs = Math.max(32, Math.ceil(length / 24));
          const xs = new Float64Array(segs + 1);
          const ys = new Float64Array(segs + 1);
          for (let s = 0; s <= segs; s++) {
            const pt = path.getPointAtLength((s / segs) * length);
            xs[s] = pt.x;
            ys[s] = pt.y;
          }
          paths.push({ path, length, xs, ys, segs });
        }
      }
      // Packets never run on undrawn links: gate each flow on its own links'
      // draw. The latest NEW link on the route finishes at
      // 120 + cameraLead + i*90 + draw + 80; flows on pre-existing links keep
      // the flat 360ms minimum.
      let maxIdx = -1;
      for (const linkId of links) {
        const rt = this.links.get(linkId);
        if (rt?.isNew && rt.drawIndex !== undefined && rt.drawIndex > maxIdx) maxIdx = rt.drawIndex;
      }
      const spawnDelay = maxIdx < 0 ? 360 : Math.max(360, 120 + cameraLead + maxIdx * 90 + this.profile.draw + 80);
      const burst = flow.burst === true;
      // Burst verb: the gate opens onto a backlog — two packets immediately,
      // the third right behind, all faster, then `rate` takes over.
      this.flows.push({ id: flowIndex, flow, acc: burst ? 2.6 : 0.6, n: 0, paths, rr: 0, burst, spawnDelay, spawnAt: now + (instant ? 0 : spawnDelay) });
    }
  }

  private spawn(flowRt: FlowRuntime): void {
    if (!flowRt.paths.length || this.packets.length > 48) return;
    if (this.packets.filter((p) => p.flow === flowRt.id).length >= 3) return;
    const pick = flowRt.flow.pick === 'weights' && flowRt.flow.weights?.length
      ? (() => {
          const total = flowRt.flow.weights!.reduce((a, b) => a + b, 0);
          let r = Math.random() * total;
          for (let i = 0; i < flowRt.flow.weights!.length; i++) {
            r -= flowRt.flow.weights![i];
            if (r <= 0) return i;
          }
          return 0;
        })()
      : flowRt.rr++ % flowRt.paths.length;
    const route = flowRt.paths[pick];
    const kind = flowRt.flow.pattern?.length
      ? flowRt.flow.pattern[flowRt.n % flowRt.flow.pattern.length]
      : flowRt.flow.kind ?? 'req';
    flowRt.n++;
    const el = document.createElementNS(NS, 'g') as SVGGElement;
    el.classList.add('pkt', 'pkt--in', `pkt--${kind}`);
    el.addEventListener('animationend', () => el.classList.remove('pkt--in'), { once: true });
    el.innerHTML = packetShape(kind);
    this.layers.packets.appendChild(el);
    const speed = 155 * (flowRt.flow.speed ?? 1) * (flowRt.burst ? 1.35 : 1) * ({ heavy: 0.7, ping: 0.85, slow: 0.32 }[kind] ?? 1);
    this.packets.push({
      el,
      xs: route.xs,
      ys: route.ys,
      segs: route.segs,
      length: route.length,
      dist: 0,
      dir: 1,
      speed,
      bounce: !!flowRt.flow.bounce,
      kind,
      flow: flowRt.id,
    });
  }

  private tick(now: number): void {
    // A destroyed stage can still have one queued frame; it must not resurrect
    // the loop (a traffic step would otherwise spin forever after navigation).
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;

    if (this.viewTween) {
      const t = Math.max(0, Math.min(1, (now - this.viewTween.start) / Math.max(1, this.viewTween.dur)));
      const e = this.viewTween.kind === 'zoom' ? EASE.outQuart(t) : EASE.inOut(t);
      const f = this.viewTween.from;
      const to = this.viewTween.to;
      this.view = {
        x: f.x + (to.x - f.x) * e,
        y: f.y + (to.y - f.y) * e,
        w: f.w + (to.w - f.w) * e,
        h: f.h + (to.h - f.h) * e,
      };
      if (t >= 1) this.viewTween = null;
      this.applyView();
    }

    if (this.tweens.length) {
      const keep: Tween[] = [];
      for (const tw of this.tweens) {
        const elapsed = now - tw.start - tw.delay;
        if (elapsed < 0) {
          keep.push(tw);
          continue;
        }
        const t = Math.min(1, elapsed / Math.max(1, tw.dur));
        const v = tw.from + (tw.to - tw.from) * tw.ease(t);
        tw.apply(v);
        if (t >= 1) tw.done?.();
        else keep.push(tw);
      }
      this.tweens = keep;
    }

    // Pause ramps packet speed 1 -> 0 -> 1 over ~150ms instead of freezing in
    // one frame; spawning stops instantly.
    if (this.pausedAt !== null) {
      const k = Math.min(1, (now - this.pausedAt) / 150);
      this.pausedRamp = this.paused ? 1 - k : k;
      if (k >= 1) {
        this.pausedAt = null;
        this.pausedRamp = this.paused ? 0 : 1;
      }
    }

    if (!this.paused || this.pausedRamp > 0.001) {
      const canSpawn = !this.paused && !this.trafficSuppressed;
      for (const flowRt of this.flows) {
        if (!canSpawn) break;
        if (now >= flowRt.spawnAt) {
          // Accrue only once the spawn gate is open — accruing during the
          // delay would burst a packet backlog on the first open frame.
          flowRt.acc += (flowRt.flow.rate ?? 1) * dt;
          while (flowRt.acc >= 1) {
            flowRt.acc -= 1;
            this.spawn(flowRt);
          }
        }
      }
      const pdt = dt * this.pausedRamp;
      for (const p of [...this.packets]) {
        p.dist += p.speed * pdt * p.dir;
        if (p.dist >= p.length) {
          if (p.bounce) {
            p.dist = p.length;
            p.dir = -1;
          } else {
            p.el.remove();
            this.packets.splice(this.packets.indexOf(p), 1);
            continue;
          }
        } else if (p.dist <= 0 && p.dir === -1) {
          // A bounce packet travels out and back once, then leaves. Without this
          // it would never be removed and traffic would grow forever.
          p.el.remove();
          this.packets.splice(this.packets.indexOf(p), 1);
          continue;
        }
        // LUT lerp: no getPointAtLength per packet per frame.
        const at = Math.max(0, Math.min(p.length, p.dist));
        const fIdx = (at / p.length) * p.segs;
        const si = Math.min(p.segs - 1, Math.floor(fIdx));
        const f = fIdx - si;
        const x = p.xs[si] + (p.xs[si + 1] - p.xs[si]) * f;
        const y = p.ys[si] + (p.ys[si + 1] - p.ys[si]) * f;
        p.el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        // Fade out over the last stretch of travel while still moving.
        const remaining = p.dir === 1 ? p.length - p.dist : p.dist;
        if (remaining < 24) p.el.classList.add('pkt--out');
        else p.el.classList.remove('pkt--out');
      }
    }

    // Idle sleep: when nothing is animating, stop the loop and wait for a wake
    // call from an interaction or step change.
    const busy =
      !!this.viewTween ||
      this.tweens.length > 0 ||
      this.pausedAt !== null ||
      (!this.paused && !this.trafficSuppressed && (this.packets.length > 0 || this.flows.length > 0));
    if (!busy) {
      this.running = false;
      return;
    }
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }

  private loop(): void {
    this.last = performance.now();
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }

  private addTween(
    dur: number,
    delay: number,
    from: number,
    to: number,
    ease: (t: number) => number,
    apply: (v: number) => void,
    done?: () => void,
    key?: string,
  ): void {
    this.tweens.push({ start: performance.now(), delay, dur: this.reduced ? 1 : dur, from, to, ease, apply, done, key });
  }

  private finishTweens(): void {
    for (const tw of this.tweens) {
      tw.apply(tw.to);
      tw.done?.();
    }
    this.tweens = [];
  }
}

/** Packet fills derive from the shared entity palette instead of a third
 * mini-palette; the stroke itself is themed by CSS via `.pkt-stroke`. */
const PKT_COLOR: Record<string, string> = {
  req: COLORS.blue.dark,
  res: COLORS.green.dark,
  write: COLORS.violet.dark,
  heavy: COLORS.orange.dark,
  ping: COLORS.amber.dark,
  slow: COLORS.red.dark,
  msg: COLORS.teal.dark,
};

function packetShape(kind: string): string {
  const color = PKT_COLOR[kind] ?? COLORS.blue.dark;
  if (kind === 'heavy') return `<rect x="-6" y="-6" width="12" height="12" rx="3" fill="${color}" class="pkt-stroke" stroke-width="1.2"/>`;
  if (kind === 'write') return `<rect x="-4.4" y="-4.4" width="8.8" height="8.8" rx="2" fill="${color}" class="pkt-stroke" stroke-width="1.1"/>`;
  return `<circle r="${kind === 'ping' ? 3.4 : 4.2}" fill="${color}" class="pkt-stroke" stroke-width="1.1"/>`;
}

export { pointAlong };
