"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SiteContent } from "@/core/contract/schema";
import { clampFraction, clipPolygon, gravityPull, type Orientation, type SeamState } from "@/core/rift/seam";
import { createSceneRenderer, type SceneRenderer } from "./scene";
import { createRiftRenderer, type RiftRenderer } from "./shader";
import { Spread } from "./Spread";

const CLOSED = 0.955; // closed: the rift waits at the right (or bottom) edge
const OPEN = 0.06; // torn open: night covers almost everything
const REST = 0.66; // where the opening settles: both worlds on screen, paper first
const OFFSCREEN = 1.03; // before the opening: the rift has not appeared yet

// The opening, in seconds from the first frame: the rift tears in from the edge, sweeps
// across to show the night side, holds it, then draws back to REST.
const INTRO = { start: 0.45, swept: 1.75, held: 2.95, done: 4.15, deep: 0.14 };
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const KEY_STEP = 0.04;
// Scramble glyphs keep each letter's case so the line width barely changes while decoding
// (wider glyphs would re-wrap the title and shift the layers out of line for a moment).
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const scrambleChar = (ch: string) => {
  if (ch >= "a" && ch <= "z") return LOWER[(Math.random() * 26) | 0];
  if (ch >= "A" && ch <= "Z") return UPPER[(Math.random() * 26) | 0];
  return ch;
};

export function RiftExperience({ site }: { site: SiteContent }) {
  const [thoughtIndex, setThoughtIndex] = useState(0);
  const [nightMajority, setNightMajority] = useState(false);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [orientation, setOrientation] = useState<Orientation>("vertical");
  const [hinted, setHinted] = useState(false);
  const [percent, setPercent] = useState(0);
  const [introDone, setIntroDone] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const nightRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);

  // Mutable animation state, kept out of React so dragging never re-renders the page.
  const sim = useRef({
    fraction: OFFSCREEN,
    target: OFFSCREEN,
    intro: true,
    dragging: false,
    pointer: [-9999, -9999] as [number, number],
    pull: 0,
    energy: 0,
    reveal: 0,
    time: 0,
    reduced: false,
    orientation: "vertical" as Orientation,
    lastFrame: 0,
    hinted: false,
    clock: 0,
    introStart: 0,
    pinQuality: false,
    parallax: [0, 0] as [number, number],
    // Adaptive quality: render scale and effect level drop on slow devices (no GPU,
    // software WebGL), so the page stays responsive.
    renderScale: 1,
    quality: 1,
    slowTime: 0,
    lastRaw: 0,
  });

  const nextThought = useCallback(() => {
    setThoughtIndex((i) => (i + 1) % site.thoughts.length);
  }, [site.thoughts.length]);

  const endIntro = useCallback(() => {
    const s = sim.current;
    if (!s.intro) return;
    s.intro = false;
    s.target = s.fraction = Math.min(s.fraction, CLOSED);
    setIntroDone(true);
  }, []);

  const setTarget = useCallback((f: number, immediate = false) => {
    const s = sim.current;
    endIntro(); // any input takes over from the opening
    s.target = clampFraction(f);
    if (immediate || s.reduced) s.fraction = s.target;
    if (!s.hinted) {
      s.hinted = true;
      setHinted(true);
    }
  }, [endIntro]);

  const toggleTear = useCallback(() => {
    const s = sim.current;
    setTarget(s.fraction > 0.5 ? OPEN : CLOSED);
  }, [setTarget]);

  // Orientation and reduced motion follow media queries.
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 767px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      const o: Orientation = narrow.matches ? "horizontal" : "vertical";
      sim.current.orientation = o;
      sim.current.reduced = reduced.matches;
      // Reduced motion: no opening; the rift starts where the opening would settle.
      if (reduced.matches && sim.current.intro) {
        sim.current.intro = false;
        sim.current.fraction = sim.current.target = REST;
        setIntroDone(true);
      }
      setOrientation(o);
    };
    apply();
    narrow.addEventListener("change", apply);
    reduced.addEventListener("change", apply);
    return () => {
      narrow.removeEventListener("change", apply);
      reduced.removeEventListener("change", apply);
    };
  }, []);

  // WebGL renderer, with a CSS fallback when it is unavailable.
  // The night scene is optional on its own: without it the night layer keeps its gradient.
  const rendererRef = useRef<RiftRenderer | null>(null);
  const sceneRendererRef = useRef<SceneRenderer | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const sceneCanvas = sceneRef.current;
    if (!canvas || !sceneCanvas) return;
    const params = new URLSearchParams(window.location.search);
    const forced = params.has("nowebgl");
    // ?hq pins full quality (for screenshots on software WebGL); no effect on real visitors.
    sim.current.pinQuality = params.has("hq");
    const r = forced ? null : createRiftRenderer(canvas);
    const sc = r ? createSceneRenderer(sceneCanvas) : null;
    rendererRef.current = r;
    sceneRendererRef.current = sc;
    setWebgl(Boolean(r));
    const onLost = (e: Event) => {
      e.preventDefault();
      rendererRef.current = null;
      sceneRendererRef.current = null;
      setWebgl(false);
    };
    const onSceneLost = (e: Event) => {
      e.preventDefault();
      sceneRendererRef.current = null;
      sceneCanvas.hidden = true;
    };
    canvas.addEventListener("webglcontextlost", onLost);
    sceneCanvas.addEventListener("webglcontextlost", onSceneLost);
    sceneCanvas.hidden = !sc;
    return () => {
      canvas.removeEventListener("webglcontextlost", onLost);
      sceneCanvas.removeEventListener("webglcontextlost", onSceneLost);
      r?.dispose();
      sc?.dispose();
      rendererRef.current = null;
      sceneRendererRef.current = null;
    };
  }, []);

  // Pointer: drag the rift from the handle or the grab strip; track the cursor for gravity.
  useEffect(() => {
    const s = sim.current;
    const fractionFrom = (e: PointerEvent) =>
      s.orientation === "vertical" ? e.clientX / window.innerWidth : e.clientY / window.innerHeight;

    const onMove = (e: PointerEvent) => {
      s.pointer = [e.clientX, e.clientY];
      if (s.dragging) {
        setTarget(fractionFrom(e), true);
        s.energy = Math.min(1, s.energy + 0.08);
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest("[data-rift-grab]")) return;
      s.dragging = true;
      document.documentElement.classList.add("is-dragging");
      (t as Element).setPointerCapture?.(e.pointerId);
      setTarget(fractionFrom(e), true);
      e.preventDefault();
    };
    const onUp = () => {
      if (!s.dragging) return;
      s.dragging = false;
      document.documentElement.classList.remove("is-dragging");
    };
    const onLeave = () => {
      s.pointer = [-9999, -9999];
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [setTarget]);

  // The frame loop: seam geometry → clip-path, handle, shader, scramble, aria state.
  useEffect(() => {
    const s = sim.current;
    const night = nightRef.current;
    const root = rootRef.current;
    const handle = handleRef.current;
    const canvas = canvasRef.current;
    if (!night || !root || !handle || !canvas) return;

    let raf = 0;
    let lastMajority: boolean | null = null;
    let lastPercent = -1;
    let lastClipKey = "";
    let size = { w: 0, h: 0, dpr: 1, sceneDpr: 1 };
    const scrambleState = new WeakMap<Element, { shown: boolean; timer?: number }>();
    const scrambleTargets = Array.from(night.querySelectorAll<HTMLElement>("[data-scramble]"));
    const nightSpread = night.querySelector<HTMLElement>(".spread");
    let lastInk = "";
    let padLeft = 0; // the spread's left padding, read on resize only

    if (typeof navigator !== "undefined" && (navigator.hardwareConcurrency || 8) <= 2) s.renderScale = 0.5;
    const resize = () => {
      const device = window.devicePixelRatio || 1;
      const dpr = Math.min(device, 1.75) * s.renderScale;
      // The scene is soft (fog, rain, bokeh): it renders below device resolution.
      const sceneDpr = Math.min(1, Math.max(0.6, device * 0.6)) * s.renderScale;
      size = { w: window.innerWidth, h: window.innerHeight, dpr, sceneDpr };
      rendererRef.current?.resize(size.w, size.h, dpr);
      sceneRendererRef.current?.resize(size.w, size.h, sceneDpr);
      if (nightSpread) padLeft = parseFloat(getComputedStyle(nightSpread).paddingLeft) || 0;
    };
    resize();
    window.addEventListener("resize", resize);

    const scramble = (el: HTMLElement) => {
      const final = el.dataset.text ?? el.textContent ?? "";
      el.dataset.text = final;
      const st = scrambleState.get(el) ?? { shown: false };
      if (st.timer) window.clearInterval(st.timer);
      let frame = 0;
      const total = 16;
      st.timer = window.setInterval(() => {
        frame++;
        const revealUpTo = Math.floor((frame / total) * final.length);
        let out = "";
        for (let i = 0; i < final.length; i++) {
          const ch = final[i];
          out += i < revealUpTo ? ch : scrambleChar(ch);
        }
        el.textContent = out;
        if (frame >= total) {
          el.textContent = final;
          window.clearInterval(st.timer);
          st.timer = undefined;
        }
      }, 28);
      scrambleState.set(el, st);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, s.lastFrame ? (now - s.lastFrame) / 1000 : 0.016);
      s.lastFrame = now;
      if (!s.reduced) s.time += dt;
      s.clock += dt;

      // Step quality down once slow frames (below ~30 fps) add up to 0.6 s; never back up.
      // Time-based, so a device that needs seconds per frame (software WebGL) adapts at once.
      const rawDt = s.lastRaw ? (now - s.lastRaw) / 1000 : 0;
      s.lastRaw = now;
      if (rendererRef.current && rawDt > 1 / 30) s.slowTime += rawDt;
      if (rendererRef.current && !s.pinQuality) {
        if (s.slowTime > 0.6) {
          s.slowTime = 0;
          if (s.renderScale > 0.36) {
            s.renderScale = Math.max(0.35, s.renderScale * 0.7);
            resize();
          } else if (s.quality > 0.2) {
            s.quality = s.quality > 0.5 ? 0.4 : 0.2;
          }
          root.dataset.quality = `${s.renderScale.toFixed(2)}/${s.quality}`;
        }
      }

      // The opening: scripted positions, then hand over to the visitor at REST.
      // Wall-clock time, so the opening keeps its pace on slow devices.
      if (s.intro) {
        if (!s.introStart) s.introStart = now;
        const t = (now - s.introStart) / 1000;
        if (t < INTRO.start) s.fraction = OFFSCREEN;
        else if (t < INTRO.swept) {
          s.fraction = OFFSCREEN + (INTRO.deep - OFFSCREEN) * easeInOut(span(t, INTRO.start, INTRO.swept));
          s.energy = Math.max(s.energy, 0.85);
        } else if (t < INTRO.held) s.fraction = INTRO.deep - 0.02 * span(t, INTRO.swept, INTRO.held);
        else if (t < INTRO.done) {
          s.fraction = INTRO.deep - 0.02 + (REST - INTRO.deep + 0.02) * easeInOut(span(t, INTRO.held, INTRO.done));
          s.energy = Math.max(s.energy, 0.4);
        } else {
          s.fraction = REST;
          endIntro();
        }
        s.target = s.fraction;
      }

      const vertical = s.orientation === "vertical";
      const crossSize = vertical ? size.w : size.h;

      // Ease toward the target unless dragging (dragging is immediate).
      const ease = s.reduced ? 1 : 1 - Math.pow(0.0009, dt);
      if (!s.dragging && !s.intro) s.fraction += (s.target - s.fraction) * ease;
      s.energy = Math.max(0, s.energy - dt * 0.9);
      s.reveal = s.reduced ? 1 : Math.min(1, s.reveal + dt * 0.9);

      const base = s.fraction * crossSize;
      const pointerCross = vertical ? s.pointer[0] : s.pointer[1];
      const pointerAlong = vertical ? s.pointer[1] : s.pointer[0];
      const targetPull = s.dragging ? 0 : gravityPull(pointerCross, base, 220, 46);
      s.pull += (targetPull - s.pull) * (s.reduced ? 1 : 1 - Math.pow(0.002, dt));

      // Without WebGL, or at the lowest quality, the seam stops wobbling and the clip is only
      // rewritten when something moved: a moving clip repaints the whole night layer, which
      // is expensive without a GPU.
      const lite = !rendererRef.current || s.quality <= 0.2;
      const seam: SeamState = {
        base,
        time: s.time,
        amp: s.reduced || lite ? 0 : (5 + 7 * s.energy) * s.reveal,
        pointerAlong,
        pull: s.reduced || lite ? 0 : s.pull,
        wellWidth: 120,
      };

      const rect = night.getBoundingClientRect();
      const clipKey = lite
        ? `${s.orientation}|${base.toFixed(1)}|${rect.left.toFixed(0)}|${rect.top.toFixed(0)}|${rect.width.toFixed(0)}|${rect.height.toFixed(0)}`
        : "";
      if (!lite || clipKey !== lastClipKey) {
        lastClipKey = clipKey;
        night.style.clipPath = clipPolygon(
          s.orientation,
          seam,
          { width: size.w, height: size.h },
          { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        );
        root.style.setProperty("--seam", `${base.toFixed(1)}px`);
      }
      if (!lite) root.style.setProperty("--energy", s.energy.toFixed(3));

      // Ink feathering: both faces' text fades out near the seam (CSS masks), so half a paper
      // word never meets half a night word. Vertical: masks sit on the spread's blocks, which
      // share the content box's left edge. Horizontal: one mask on the spread, from its top.
      // Both spreads share one geometry, so one variable serves both layers.
      if (nightSpread) {
        const sr = nightSpread.getBoundingClientRect();
        const origin = vertical ? sr.left + padLeft : sr.top;
        const ink = (base - origin).toFixed(1);
        if (ink !== lastInk) {
          lastInk = ink;
          root.style.setProperty("--ink", `${ink}px`);
        }
      }

      rendererRef.current?.render({
        width: size.w,
        height: size.h,
        dpr: size.dpr,
        time: s.time,
        base,
        vertical,
        amp: seam.amp,
        pointerAlong,
        pointer: s.pointer,
        pull: seam.pull,
        well: seam.wellWidth,
        energy: s.energy,
        reveal: s.reveal,
        quality: s.quality,
      });

      // Pointer parallax for the city, eased; it rests at the centre when the pointer leaves.
      const inside = s.pointer[0] > -9000;
      const px = inside ? s.pointer[0] / size.w - 0.5 : 0;
      const py = inside ? s.pointer[1] / size.h - 0.5 : 0;
      const k = s.reduced ? 0 : 1 - Math.pow(0.05, dt);
      s.parallax = [s.parallax[0] + (px - s.parallax[0]) * k, s.parallax[1] + (py - s.parallax[1]) * k];
      // The scene is only worth drawing when some of the night side is on screen.
      if (s.fraction < 0.995) {
        sceneRendererRef.current?.render({
          width: size.w,
          height: size.h,
          dpr: size.sceneDpr,
          time: s.time,
          scroll: window.scrollY,
          parallax: s.parallax,
          quality: s.quality,
        });
      }

      // Night titles decode when the rift first uncovers them.
      for (const el of scrambleTargets) {
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > size.h) continue;
        const center = vertical ? r.left + r.width * 0.3 : r.top + r.height / 2;
        const visible = center > base;
        const st = scrambleState.get(el) ?? { shown: false };
        if (visible && !st.shown && !s.reduced) scramble(el);
        st.shown = visible;
        scrambleState.set(el, st);
      }

      const nightShare = 1 - s.fraction;
      const majority = nightShare > 0.5;
      if (majority !== lastMajority) {
        lastMajority = majority;
        setNightMajority(majority);
      }
      const pct = Math.round(nightShare * 100);
      if (pct !== lastPercent) {
        lastPercent = pct;
        setPercent(pct);
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [webgl, orientation, endIntro]);

  const onKey = (e: React.KeyboardEvent) => {
    const s = sim.current;
    // The slider's value is how much of the night side is open.
    const keys: Record<string, number> = {
      ArrowLeft: s.target - KEY_STEP,
      ArrowUp: s.target - KEY_STEP,
      ArrowRight: s.target + KEY_STEP,
      ArrowDown: s.target + KEY_STEP,
      PageUp: s.target - 0.2,
      PageDown: s.target + 0.2,
      Home: OPEN,
      End: CLOSED,
    };
    if (e.key in keys) {
      e.preventDefault();
      setTarget(keys[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleTear();
    }
  };

  const thought = site.thoughts[thoughtIndex];
  const torn = percent > 50;

  return (
    <div
      ref={rootRef}
      className={`rift rift--${orientation} ${webgl === false ? "rift--css" : ""} ${hinted ? "rift--hinted" : ""} ${introDone ? "" : "rift--intro"}`}
      data-intro={introDone ? "done" : "running"}
    >
      <div className="rift__stack">
        <div className="rift__layer rift__layer--paper" aria-hidden={nightMajority || undefined}>
          <Spread
            site={site}
            face="paper"
            thought={thought}
            thoughtIndex={thoughtIndex}
            onNextThought={nextThought}
            interactive={!nightMajority}
          />
        </div>
        <div ref={nightRef} className="rift__layer rift__layer--night" aria-hidden={!nightMajority || undefined}>
          <canvas ref={sceneRef} className="rift__scene" aria-hidden="true" />
          <Spread
            site={site}
            face="night"
            thought={thought}
            thoughtIndex={thoughtIndex}
            onNextThought={nextThought}
            interactive={nightMajority}
          />
        </div>
      </div>

      <canvas ref={canvasRef} className="rift__canvas" aria-hidden="true" />

      <div className="rift__grab" data-rift-grab aria-hidden="true" />
      <div
        ref={handleRef}
        className="rift__handle"
        data-rift-grab
        role="slider"
        tabIndex={0}
        aria-label="The rift: how much of the night side is open"
        // The handle of a vertical seam moves left and right, and the other way round.
        aria-orientation={orientation === "vertical" ? "horizontal" : "vertical"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`Rift ${percent}% open`}
        onKeyDown={onKey}
      >
        <span className="rift__grip" aria-hidden="true" />
        <span className="rift__hint" aria-hidden="true">
          {orientation === "vertical" ? "← drag the rift" : "↑ drag the rift"}
        </span>
      </div>

      <button type="button" className="rift__toggle" onClick={toggleTear} aria-pressed={torn}>
        <span className="rift__toggle-dot" aria-hidden="true" />
        Night side
      </button>
    </div>
  );
}
