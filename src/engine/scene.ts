import type { Entity, Flow, Link, Scene } from '../content/schema';
import { renderEntity } from './entities';
import { anchorOf, edgePoint, entityBounds, project, unionBounds, type Bounds, type Point } from './iso';
import { escapeHtml } from '../ui/dom';

const NS = 'http://www.w3.org/2000/svg';
const GRID_EPS = 0.02;
const CAMERA_PAD = 46;
const CAMERA_MIN_W = 440;
const CAMERA_MIN_H = 280;

export const MOTION = {
  exit: 320,
  move: 520,
  enter: 460,
  stagger: 60,
  draw: 380,
  exitDelay: 120,
  camera: 520,
  text: 260,
};

const EASE = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  back: (t: number) => 1 + 2.35 * Math.pow(t - 1, 3) + 1.35 * Math.pow(t - 1, 2),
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
}

interface Packet {
  el: SVGGElement;
  path: SVGPathElement;
  length: number;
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
  paths: { path: SVGPathElement; length: number }[];
  rr: number;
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
  private replayTimer: number | null = null;
  frameScenes: Scene[] = [];
  private stepIndex: number | null = null;
  private trafficEnabled = true;
  private spawnAt = 0;
  private dockHeight = 0;
  private focusTimer: number | null = null;
  private dockLayer: HTMLDivElement;
  private dockKey = '';
  private view: ViewBox = { x: -400, y: -260, w: 800, h: 520 };
  private viewTween: { from: ViewBox; to: ViewBox; start: number; dur: number } | null = null;
  private userView: ViewBox | null = null;
  private paused = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private last = performance.now();
  private running = true;
  private resizeObs: ResizeObserver;
  private drag: { x: number; y: number } | null = null;
  private onWheel: (e: WheelEvent) => void;
  private onDown: (e: PointerEvent) => void;
  private onMove: (e: PointerEvent) => void;
  private onUp: () => void;
  private onDbl: (e: MouseEvent) => void;
  private settleTimer: number | null = null;

  constructor(host: HTMLElement) {
    this.host = host;
    host.classList.add('scene');
    this.svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
    this.svg.classList.add('scene-svg');
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', 'Animated diagram for this step');
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    this.svg.innerHTML = `
      <defs>
        <pattern id="iso-grid" width="56" height="28" patternUnits="userSpaceOnUse">
          <path class="grid-line" d="M0 14 L28 0 L56 14 L28 28 Z" fill="none" stroke-width=".7" opacity=".5"/>
        </pattern>
      </defs>
      <rect class="scene-grid" x="-4000" y="-4000" width="8000" height="8000" fill="url(#iso-grid)"/>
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

    this.resizeObs = new ResizeObserver(() => this.refit());
    this.resizeObs.observe(host);

    this.onWheel = (e) => {
      const rect = this.host.getBoundingClientRect();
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
      this.drag = { x: e.clientX, y: e.clientY };
      this.host.setPointerCapture(e.pointerId);
      this.host.classList.add('is-dragging');
    };
    this.onMove = (e) => {
      if (!this.drag) return;
      const rect = this.host.getBoundingClientRect();
      this.panBy((e.clientX - this.drag.x) / rect.width, (e.clientY - this.drag.y) / rect.height);
      this.drag = { x: e.clientX, y: e.clientY };
    };
    this.onUp = () => {
      this.drag = null;
      this.host.classList.remove('is-dragging');
    };
    this.onDbl = (e) => {
      const rect = this.host.getBoundingClientRect();
      this.zoomAt(this.userView ? 0 : 2, e.clientX - rect.left, e.clientY - rect.top);
    };
    host.addEventListener('wheel', this.onWheel, { passive: false });
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerup', this.onUp);
    host.addEventListener('pointercancel', this.onUp);
    host.addEventListener('dblclick', this.onDbl);

    this.loop();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isZoomed(): boolean {
    return !!this.userView;
  }

  setPaused(value: boolean): void {
    this.paused = value;
  }

  togglePaused(): boolean {
    this.paused = !this.paused;
    return this.paused;
  }

  frame(scenes: Scene[]): void {
    // Kept for the player's API; the camera now frames each step independently
    // instead of reserving the whole lesson's final composition.
    this.frameScenes = scenes;
  }

  setTraffic(enabled: boolean): void {
    if (this.trafficEnabled === enabled) return;
    this.trafficEnabled = enabled;
    if (!enabled) {
      this.clearPackets(true);
      this.flows = [];
    } else if (this.current) {
      this.rebuildFlows(this.current);
    }
  }

  private clearPackets(fade = false): void {
    for (const p of this.packets) {
      if (fade) {
        p.el.classList.add('pkt--leave');
        window.setTimeout(() => p.el.remove(), 180);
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
      const route = this.orthoRoute(link, scene);
      const screen = route.map((p) => project(p.x, p.y));
      for (const p of screen) {
        boxes.push({ x0: p.x - 16, y0: p.y - 16, x1: p.x + 16, y1: p.y + 16 });
      }
      if (link.label && screen.length) {
        const at = pointAlong(screen, link.labelAt ?? 0.5);
        const hw = Math.max(28, link.label.length * 6.8 + 16) / 2 + 40;
        const hh = 21 / 2 + 44;
        boxes.push({ x0: at.x - hw, y0: at.y - hh, x1: at.x + hw, y1: at.y + hh });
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
    return dx < 0.02 && dy < 0.02 && dw < 0.035 && dh < 0.035;
  }

  private presentView(v: ViewBox, content?: Bounds): ViewBox {
    if (!this.dockHeight || !this.host.clientWidth || !this.host.clientHeight) return v;
    if (content) {
      const hw = this.host.clientWidth;
      const hh = this.host.clientHeight;
      const sx1 = ((content.x1 - v.x) / v.w) * hw;
      const sy1 = ((content.y1 - v.y) / v.h) * hh;
      const dockW = Math.min(262, hw * 0.68);
      if (sx1 < hw - dockW - 12 || sy1 < hh - this.dockHeight - 12) return v;
    }
    const fh = Math.min(0.42, this.dockHeight / this.host.clientHeight);
    if (fh <= 0) return v;
    const scale = 1 / (1 - fh);
    const w = v.w * scale;
    const h = v.h * scale;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    return { x: cx - w / 2, y: cy - (h * (1 - fh)) / 2, w, h };
  }

  goTo(scene: Scene, opts: { instant?: boolean; focus?: string[]; camera?: 'lesson' | 'fit'; stepIndex?: number; keepView?: boolean } = {}): void {
    const instant = opts.instant || this.reduced;
    this.finishTweens();
    this.previousScene = this.current;
    this.current = scene;
    const docked = Object.entries(scene.entities ?? {}).filter(([, e]) => !!(e as Entity).dock) as [string, Entity][];
    const dockHeight = docked.reduce((sum, [, spec]) => sum + 42 + (spec.lines?.length ?? 1) * 17, 12);
    this.dockHeight = dockHeight;
    if (opts.stepIndex !== undefined) this.stepIndex = opts.stepIndex;

    const desired = Object.fromEntries(Object.entries(scene.entities ?? {}).filter(([, e]) => !(e as Entity).dock));
    this.syncDock(docked, instant);
    let removedCount = 0;
    for (const [id, rt] of [...this.ents]) {
      if (!desired[id]) {
        removedCount++;
        rt.dying = true;
        const fromLift = rt.lift;
        this.addTween(MOTION.exit, 0, 0, 1, EASE.inOut, (t) => {
          rt.opacity = 1 - t;
          rt.lift = fromLift + 14 * t;
          this.applyEnt(rt);
        }, () => {
          rt.el.remove();
          this.ents.delete(id);
        });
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
          existing.el.classList.remove('is-refreshed');
          void existing.el.getBoundingClientRect();
          existing.el.classList.add('is-refreshed');
          window.setTimeout(() => existing.el.classList.remove('is-refreshed'), 420);
        }
        const moved =
          Math.abs(existing.sx - p.x) > 0.05 ||
          Math.abs(existing.sy - p.y) > 0.05 ||
          Math.abs(existing.lift - (spec.lift ?? 0)) > 0.05 ||
          Math.abs(existing.opacity - 1) > 0.01 ||
          Math.abs(existing.scale - 1) > 0.01;
        if (moved) {
          const sx0 = existing.sx;
          const sy0 = existing.sy;
          const lift0 = existing.lift;
          const op0 = existing.opacity;
          const scale0 = existing.scale;
          const delay = removedCount ? MOTION.exitDelay : 0;
          this.addTween(MOTION.move, delay, 0, 1, EASE.inOut, (t) => {
            existing.sx = sx0 + (p.x - sx0) * t;
            existing.sy = sy0 + (p.y - sy0) * t;
            existing.lift = lift0 + ((spec.lift ?? 0) - lift0) * t;
            existing.opacity = op0 + (1 - op0) * t;
            existing.scale = scale0 + (1 - scale0) * t;
            this.applyEnt(existing);
          });
        } else {
          existing.sx = p.x;
          existing.sy = p.y;
          existing.lift = spec.lift ?? 0;
          existing.opacity = 1;
          existing.scale = 1;
          this.applyEnt(existing);
        }
      } else {
        if (autoFocus) focus.add(id);
        const el = document.createElementNS(NS, 'g') as SVGGElement;
        el.classList.add('ent', `ent--${spec.type}`);
        el.dataset.id = id;
        el.innerHTML = renderEntity(spec);
        const rt: EntRuntime = {
          id,
          spec,
          el,
          sx: p.x,
          sy: p.y,
          lift: (spec.lift ?? 0) + 14,
          opacity: 0,
          scale: 0.985,
          dying: false,
        };
        this.applyEnt(rt);
        (spec.type === 'zone' ? this.layers.floor : this.layers.ents).appendChild(el);
        this.ents.set(id, rt);
        entrancePlans.push({ rt, spec, order: entrancePlans.length });
      }
    }

    let cameraMoved = false;
    if (!opts.keepView) {
      const cb = this.contentBox(scene);
      const anchor = this.previousScene ? { ...this.view } : null;
      const target = this.fitTarget(cb, anchor);
      const presented = this.presentView(target, cb);
      if (instant) {
        this.view = presented;
        this.viewTween = null;
      } else if (this.viewsClose(this.view, presented)) {
        // Ignore sub-pixel refits so a small tag or label change cannot make the
        // diagram drift on every step.
        this.view = presented;
        this.viewTween = null;
      } else {
        this.viewTween = { from: { ...this.view }, to: presented, start: performance.now(), dur: MOTION.camera };
        cameraMoved = true;
      }
      this.userView = null;
      this.applyView();
      this.setFitted(true);
    }

    // When the frame itself has to grow, let it make room first, then bring the
    // new node/link in. A node never pops into the old, too-small frame.
    const contentLead = instant ? 0 : cameraMoved ? 300 : 80;
    for (const plan of entrancePlans) {
      const delay = instant ? 0 : contentLead + plan.order * MOTION.stagger;
      this.addTween(
        instant ? 1 : MOTION.enter,
        delay,
        0,
        1,
        EASE.out,
        (t) => {
          plan.rt.opacity = t;
          plan.rt.lift = (plan.spec.lift ?? 0) + 14 * (1 - t);
          plan.rt.scale = 0.985 + 0.015 * t;
          this.applyEnt(plan.rt);
        },
        () => {
          plan.rt.lift = plan.spec.lift ?? 0;
          plan.rt.scale = 1;
          plan.rt.opacity = 1;
          this.applyEnt(plan.rt);
        },
      );
    }

    this.pulseFocus(focus);
    this.rebuildLinks(scene, instant, contentLead);
    if (this.trafficEnabled) {
      this.rebuildFlows(scene);
      this.spawnAt = performance.now() + (instant ? 0 : 360);
    } else {
      this.flows = [];
      this.clearPackets(true);
    }
    this.sortDepth();
    this.scheduleSettle();
  }

  private pulseFocus(ids: Set<string>): void {
    if (this.focusTimer) clearTimeout(this.focusTimer);
    for (const rt of this.ents.values()) rt.el.classList.remove('is-focus');
    if (!ids.size) return;
    for (const rt of this.ents.values()) rt.el.classList.toggle('is-focus', ids.has(rt.id));
    this.focusTimer = window.setTimeout(() => {
      for (const rt of this.ents.values()) rt.el.classList.remove('is-focus');
    }, this.reduced ? 20 : 900);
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
    if (this.replayTimer) clearTimeout(this.replayTimer);
    if (previous) {
      this.goTo(previous, { instant: true, stepIndex: index, keepView: true });
      this.replayTimer = window.setTimeout(() => {
        if (this.current !== current) this.goTo(current, { stepIndex: index, keepView: true });
      }, 40);
    } else {
      for (const rt of this.ents.values()) {
        rt.opacity = 0;
        rt.scale = 0.985;
        rt.lift = (rt.spec.lift ?? 0) + 14;
        this.applyEnt(rt);
      }
      this.goTo(current, { stepIndex: index, keepView: true });
    }
  }

  fit(): void {
    this.userView = null;
    if (!this.current) return;
    const cb = this.contentBox(this.current);
    const target = this.presentView(this.fitTarget(cb, null), cb);
    this.viewTween = { from: { ...this.view }, to: target, start: performance.now(), dur: MOTION.camera };
    this.setFitted(true);
  }

  refit(): void {
    if (!this.current || !this.host.clientWidth || this.userView) return;
    const cb = this.contentBox(this.current);
    this.view = this.presentView(this.fitTarget(cb, null), cb);
    this.viewTween = null;
    this.applyView();
  }

  destroy(): void {
    this.running = false;
    liveStages.delete(this);
    this.resizeObs.disconnect();
    this.dockLayer?.remove();
    this.host.removeEventListener('wheel', this.onWheel);
    this.host.removeEventListener('pointerdown', this.onDown);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerup', this.onUp);
    this.host.removeEventListener('pointercancel', this.onUp);
    this.host.removeEventListener('dblclick', this.onDbl);
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.svg.remove();
  }

  private setFitted(v: boolean): void {
    this.host.classList.toggle('is-zoomed', !v);
    this.host.dispatchEvent(new CustomEvent('sagestage:view', { bubbles: true, detail: { zoomed: !v } }));
  }

  private applyView(): void {
    this.svg.setAttribute('viewBox', `${this.view.x.toFixed(2)} ${this.view.y.toFixed(2)} ${this.view.w.toFixed(2)} ${this.view.h.toFixed(2)}`);
  }

  private zoomAt(factor: number, px: number, py: number): void {
    const rect = this.host.getBoundingClientRect();
    const fx = px / rect.width;
    const fy = py / rect.height;
    if (factor === 0) {
      this.fit();
      return;
    }
    const base = this.userView ?? this.view;
    let w = base.w / factor;
    let h = base.h / factor;
    w = Math.max(140, Math.min(w, this.view.w * 4));
    h = Math.max(90, Math.min(h, this.view.h * 4));
    const x = base.x + base.w * fx - w * fx;
    const y = base.y + base.h * fy - h * fy;
    this.userView = { x, y, w, h };
    this.viewTween = { from: { ...this.view }, to: this.userView, start: performance.now(), dur: MOTION.camera };
    this.setFitted(false);
  }

  private panBy(dx: number, dy: number): void {
    if (!this.userView) return;
    const rect = this.host.getBoundingClientRect();
    const base = this.userView;
    base.x -= dx * base.w * (rect.width / Math.max(1, rect.width));
    base.y -= dy * base.h;
    this.view = { ...base };
    this.applyView();
  }

  private applyEnt(rt: EntRuntime): void {
    rt.el.setAttribute('transform', `translate(${rt.sx.toFixed(2)} ${(rt.sy - rt.lift).toFixed(2)}) scale(${rt.scale.toFixed(3)})`);
    rt.el.setAttribute('opacity', rt.opacity.toFixed(3));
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
    for (const [id, rt] of [...this.links]) {
      if (!desired[id]) {
        const el = rt.el;
        const label = rt.label;
        const arrows = [...rt.arrows];
        this.tweens.push({
          start: performance.now(),
          delay: 0,
          dur: 220,
          from: 1,
          to: 0,
          ease: EASE.inOut,
          apply: (v) => {
            el.setAttribute('opacity', String(v));
            label?.setAttribute('opacity', String(v));
            for (const arrow of arrows) arrow.setAttribute('opacity', String(v));
          },
          done: () => {
            el.remove();
            label?.remove();
            for (const arrow of arrows) arrow.remove();
            this.links.delete(id);
          },
        });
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
          label.innerHTML = `<rect x="${-w / 2}" y="-11" width="${w}" height="21" rx="5" fill="#fbf7f1" stroke="#1d1b18" stroke-width="1.1"/><text x="0" y="3.5" text-anchor="middle" font-family="inherit" font-size="10.5" font-weight="600" fill="#34302b">${escapeHtml(spec.label)}</text>`;
          label.setAttribute('transform', `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)})`);
          this.layers.over.appendChild(label);
        }
        rt = { id, spec, el, label, labelX, labelY, labelRevealing: !instant, labelHidden: false, arrows: [], points };
        this.links.set(id, rt);
        const rtRef = rt;
        this.syncArrows(rt);
        const len = el.getTotalLength();
        if (!instant) {
          el.style.strokeDasharray = `${len}`;
          el.style.strokeDashoffset = `${len}`;
          const delay = 120 + cameraLead + i * 90;
          this.tweens.push({
            start: performance.now(),
            delay,
            dur: MOTION.draw,
            from: len,
            to: 0,
            ease: EASE.inOut,
            apply: (v) => {
              el.style.strokeDashoffset = `${v}`;
            },
            done: () => {
              el.style.strokeDasharray = '';
              el.style.strokeDashoffset = '';
            },
          });
          label?.setAttribute('opacity', '0');
          if (label) {
            const labelRef = label;
            this.tweens.push({
              start: performance.now(),
              delay: delay + MOTION.draw * 0.7,
              dur: 220,
              from: 0,
              to: 1,
              ease: EASE.out,
              apply: (v) => {
                if (!rtRef.labelHidden) labelRef.setAttribute('opacity', String(v));
              },
              done: () => {
                rtRef.labelRevealing = false;
              },
            });
          }
          for (const arrow of rtRef.arrows) {
            arrow.setAttribute('opacity', '0');
            this.tweens.push({
              start: performance.now(),
              delay: delay + MOTION.draw * 0.72,
              dur: 180,
              from: 0,
              to: 1,
              ease: EASE.out,
              apply: (v) => arrow.setAttribute('opacity', String(v)),
            });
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

  private rebuildFlows(scene: Scene): void {
    this.clearPackets(true);
    this.routeHost.replaceChildren();
    this.flows = [];
    for (const [flowIndex, flow] of (scene.flows ?? []).entries()) {
      const links = flow.route.filter((r): r is string => typeof r === 'string');
      const paths: { path: SVGPathElement; length: number }[] = [];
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
          paths.push({ path, length: path.getTotalLength() });
        }
      }
      this.flows.push({ id: flowIndex, flow, acc: 0.6, n: 0, paths, rr: 0 });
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
    el.classList.add('pkt', `pkt--${kind}`);
    el.innerHTML = packetShape(kind);
    this.layers.packets.appendChild(el);
    const speed = 155 * (flowRt.flow.speed ?? 1) * ({ heavy: 0.7, ping: 0.85, slow: 0.32 }[kind] ?? 1);
    this.packets.push({
      el,
      path: route.path,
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
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;

    if (this.viewTween) {
      const t = Math.max(0, Math.min(1, (now - this.viewTween.start) / Math.max(1, this.viewTween.dur)));
      const e = EASE.inOut(t);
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

    if (!this.paused) {
      for (const flowRt of this.flows) {
        const rate = flowRt.flow.rate ?? 1;
        flowRt.acc += dt * rate;
        if (now >= this.spawnAt) {
          while (flowRt.acc >= 1) {
            flowRt.acc -= 1;
            this.spawn(flowRt);
          }
        }
      }
      for (const p of [...this.packets]) {
        p.dist += p.speed * dt * p.dir;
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
        const pt = p.path.getPointAtLength(Math.max(0, Math.min(p.length, p.dist)));
        p.el.setAttribute('transform', `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`);
      }
    }

    if (this.running) requestAnimationFrame((t) => this.tick(t));
  }

  private loop(): void {
    this.last = performance.now();
    requestAnimationFrame((t) => this.tick(t));
  }

  private addTween(
    dur: number,
    delay: number,
    from: number,
    to: number,
    ease: (t: number) => number,
    apply: (v: number) => void,
    done?: () => void,
  ): void {
    this.tweens.push({ start: performance.now(), delay, dur: this.reduced ? 1 : dur, from, to, ease, apply, done });
  }

  private finishTweens(): void {
    for (const tw of this.tweens) {
      tw.apply(tw.to);
      tw.done?.();
    }
    this.tweens = [];
  }

  private scheduleSettle(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      this.host.dispatchEvent(new CustomEvent('sagestage:settle', { bubbles: true }));
    }, this.reduced ? 20 : 720);
  }
}

function packetShape(kind: string): string {
  const color = kind === 'res' ? '#7fc278' : kind === 'write' ? '#ac93d2' : kind === 'heavy' ? '#e8834d' : kind === 'ping' ? '#e2b264' : '#7fa7d8';
  if (kind === 'heavy') return `<rect x="-6" y="-6" width="12" height="12" rx="3" fill="${color}" stroke="#1d1b18" stroke-width="1.2"/>`;
  if (kind === 'write') return `<rect x="-4.4" y="-4.4" width="8.8" height="8.8" rx="2" fill="${color}" stroke="#1d1b18" stroke-width="1.1"/>`;
  return `<circle r="${kind === 'ping' ? 3.4 : 4.2}" fill="${color}" stroke="#1d1b18" stroke-width="1.1"/>`;
}

export { pointAlong };
