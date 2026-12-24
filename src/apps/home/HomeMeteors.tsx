import { useEffect, useRef } from "react";

type Meteor = {
  cx: number;
  cy: number;
  R: number;
  dir: number;
  start: number;
  span: number;
  tail: number;
  t: number;
  dur: number;
  w: number;
  ph: number;
  q?: Dust[];
};

type Dust = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  k: number;
  r: number;
  h: [number, number][];
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  r: number;
  ph: number;
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function cssRgb(name: string, fallback: string) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const hex = raw.startsWith("#") ? raw.slice(1) : "";
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    return `${r},${g},${b}`;
  }
  if (hex.length >= 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `${r},${g},${b}`;
  }
  const m = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? `${m[1]},${m[2]},${m[3]}` : fallback;
}

export function HomeMeteors() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) return;

    let W = 0;
    let H = 0;
    let raf = 0;
    let last = 0;
    let next = 0.2;
    let meteors: Meteor[] = [];
    let sparks: Spark[] = [];
    let alive = true;

    function resize() {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas!.width = W * d;
      canvas!.height = H * d;
      ctx!.setTransform(d, 0, 0, d, 0, 0);
    }

    function palette() {
      return {
        core: cssRgb("--hc-core", "40,110,255"),
        sky: cssRgb("--hc-sky", "90,190,255"),
        meteor: cssRgb("--hc-meteor", "235,250,255"),
        wash: cssRgb("--hc-wash", "200,230,255"),
      };
    }

    function glow(px: number, py: number, r: number, color: string) {
      const g = ctx!.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, color);
      g.addColorStop(1, `rgba(${palette().core},0)`);
      ctx!.fillStyle = g;
      ctx!.beginPath();
      ctx!.arc(px, py, r, 0, 6.29);
      ctx!.fill();
    }

    function launch(px = rnd(W * 0.04, W * 0.32), py = rnd(H * 0.04, H * 0.28)) {
      if (meteors.length > 0) return;
      const R = Math.max(W, H) * rnd(0.6, 0.95);
      const dir = 1;
      const mid = -Math.PI / 2 + rnd(-0.18, 0.28);
      const span = Math.min(1.5, (W / R) * 1.3 + 0.35);
      meteors.push({
        cx: px - Math.cos(mid) * R,
        cy: py - Math.sin(mid) * R + H * 0.08,
        R,
        dir,
        start: mid - dir * span / 2,
        span,
        tail: span * rnd(0.4, 0.55),
        t: 0,
        dur: rnd(4.5, 6.5),
        w: rnd(2.8, 4.5),
        ph: rnd(0, 6.3),
      });
    }

    function gather(m: Meteor, hx: number, hy: number, fade: number, dt: number) {
      const q = m.q || (m.q = []);
      if (m.t < 0.8) {
        for (let n = dt * 22; n > Math.random(); n--) {
          const g = rnd(0, 6.29);
          const d = m.w * rnd(10, 34);
          const v = m.w * rnd(5, 22) * m.dir;
          q.push({
            x: Math.cos(g) * d,
            y: Math.sin(g) * d,
            vx: -Math.sin(g) * v,
            vy: Math.cos(g) * v,
            age: 0,
            k: rnd(7, 22),
            r: rnd(0.5, 2.2),
            h: [],
          });
        }
      }
      ctx!.lineCap = "round";
      m.q = q.filter((p) => {
        p.age += dt;
        const d = Math.hypot(p.x, p.y) || 1;
        const pull = p.k * (1 + (m.w * 8) / d);
        const drag = Math.exp(-2.6 * dt);
        p.vx = (p.vx - p.x * pull * dt) * drag;
        p.vy = (p.vy - p.y * pull * dt) * drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.h.push([p.x, p.y]);
        if (p.h.length > 9) p.h.shift();
        const al = Math.min(1, p.age * 4) * Math.min(1, d / (m.w * 4)) * fade;
        for (let i = 1; i < p.h.length; i++) {
          const k = i / p.h.length;
          ctx!.strokeStyle = `rgba(${palette().sky},${al * k * 0.7})`;
          ctx!.lineWidth = p.r * k * 1.4;
          ctx!.beginPath();
          ctx!.moveTo(hx + p.h[i - 1][0], hy + p.h[i - 1][1]);
          ctx!.lineTo(hx + p.h[i][0], hy + p.h[i][1]);
          ctx!.stroke();
        }
        glow(hx + p.x, hy + p.y, p.r * 3, `rgba(${palette().meteor},${al})`);
        return d > m.w * 1.5 && p.age < 2;
      });
      ctx!.lineCap = "butt";
    }

    function ribbons(m: Meteor, head: number, fade: number) {
      for (let j = 0; j < 4; j++) {
        let prev: [number, number] | null = null;
        for (let i = 0; i <= 44; i++) {
          const k = i / 44;
          const a = head - m.dir * m.tail * 0.95 * k;
          if ((a - m.start) * m.dir < 0) break;
          const r = m.R + Math.sin(k * 14 - m.t * 22 + j * 1.7 + m.ph) * m.w * (0.4 + 3 * k) * (j < 2 ? 1 : 1.8);
          const q: [number, number] = [m.cx + Math.cos(a) * r, m.cy + Math.sin(a) * r];
          if (prev) {
            ctx!.strokeStyle = `rgba(${j % 2 ? palette().core : palette().sky},${0.6 * (1 - k) * fade})`;
            ctx!.lineWidth = 1.3 * (1 - k) + 0.3;
            ctx!.beginPath();
            ctx!.moveTo(prev[0], prev[1]);
            ctx!.lineTo(q[0], q[1]);
            ctx!.stroke();
          }
          prev = q;
        }
      }
    }

    function drawMeteor(m: Meteor, dt: number) {
      m.t += dt / m.dur;
      const u = Math.min(m.t, 1);
      const e = 0.55 * u + (0.45 * (1 - Math.cos(Math.PI * u))) / 2;
      const head = m.start + m.dir * (m.span + m.tail) * e;
      const fade = Math.min(1, m.t * 6) * Math.min(1, (1 - m.t) * 3);
      if (fade <= 0) return;
      const N = 60;
      const pt = (a: number): [number, number] => [m.cx + Math.cos(a) * m.R, m.cy + Math.sin(a) * m.R];
      const tone = palette();
      const layers: [number, string, number, number][] = [
        [5, tone.core, 0.09, 1],
        [2, tone.sky, 0.45, 0.9],
        [0.7, tone.meteor, 0.95, 0.6],
      ];
      for (const [wide, rgb, alpha, len] of layers) {
        for (let i = 0; i < N; i++) {
          const k = 1 - i / N;
          const a = head - m.dir * m.tail * len * i / N;
          const b = head - m.dir * m.tail * len * (i + 1) / N;
          if ((b - m.start) * m.dir < 0) break;
          ctx!.strokeStyle = `rgba(${rgb},${alpha * k * k * fade})`;
          ctx!.lineWidth = m.w * wide * (0.15 + 0.85 * k);
          ctx!.beginPath();
          ctx!.arc(m.cx, m.cy, m.R, a, b, m.dir > 0);
          ctx!.stroke();
        }
      }
      ribbons(m, head, fade);
      const [hx, hy] = pt(head);
      glow(hx, hy, m.w * 34, `rgba(${tone.core},${0.3 * fade})`);
      glow(hx, hy, m.w * 18, `rgba(${tone.sky},${0.55 * fade})`);
      glow(hx, hy, m.w * 7, `rgba(${tone.wash},${0.9 * fade})`);
      glow(hx, hy, m.w * 4, `rgba(255,255,255,${fade})`);
      ctx!.fillStyle = `rgba(255,255,255,${fade})`;
      ctx!.beginPath();
      ctx!.arc(hx, hy, m.w * 1.6, 0, 6.29);
      ctx!.fill();
      const br = 1 + 0.1 * Math.sin(m.t * 14 + m.ph);
      for (const [sx, sy] of [
        [1, 0.035],
        [0.035, 0.7],
      ] as const) {
        ctx!.save();
        ctx!.translate(hx, hy);
        ctx!.scale(sx * br, sy * br);
        glow(0, 0, m.w * 30, `rgba(${tone.wash},${0.8 * fade})`);
        ctx!.restore();
      }
      gather(m, hx, hy, fade, dt);
      for (let n = dt * 28; n > Math.random(); n--) {
        const [sx, sy] = pt(head - m.dir * rnd(0, m.tail * 0.35));
        sparks.push({
          x: sx + rnd(-m.w, m.w) * 1.2,
          y: sy + rnd(-m.w, m.w) * 1.2,
          vx: rnd(-12, 12),
          vy: rnd(-8, 16),
          life: rnd(0.5, 1.1),
          r: rnd(0.4, 1.4),
          ph: rnd(0, 6.3),
        });
      }
    }

    function frame(now: number) {
      if (!alive) return;
      const dt = Math.min((now - last) / 1000, 0.05) || 0;
      last = now;
      ctx!.clearRect(0, 0, W, H);
      ctx!.globalCompositeOperation = "lighter";
      next -= dt;
      if (next <= 0 && meteors.length === 0) {
        launch();
        next = Number.POSITIVE_INFINITY;
      }
      const flying = meteors.length;
      meteors.forEach((m) => drawMeteor(m, dt));
      meteors = meteors.filter((m) => m.t < 1);
      if (flying > 0 && meteors.length === 0) {
        next = rnd(3.5, 7);
      }
      for (const p of sparks) {
        p.life -= dt * 0.9;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life > 0) {
          const al = Math.min(1, p.life) * (0.65 + 0.35 * Math.sin(now / 60 + p.ph));
          const r = p.r * Math.min(1, p.life);
          ctx!.fillStyle = `rgba(${palette().meteor},${al})`;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, r, 0, 6.29);
          ctx!.fill();
          if (p.r > 2) {
            ctx!.fillRect(p.x - r * 4, p.y - 0.4, r * 8, 0.8);
            ctx!.fillRect(p.x - 0.4, p.y - r * 4, 0.8, r * 8);
          }
        }
      }
      sparks = sparks.filter((p) => p.life > 0);
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas className="home-collage-meteor-canvas" aria-hidden="true" ref={canvasRef} />;
}
