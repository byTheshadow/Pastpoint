import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  CHROME_APPS,
  DOCK_APPS,
  FLAKE_APPS,
  type SubAppManifest,
} from "@kernel/apps";
import { PRODUCT_NAME_ZH } from "@kernel/brand";
import { Glyph } from "./Glyph";

const MAXR = 14;
const FS = `precision highp float;
uniform vec2 uRes;uniform float uT,uV,uS,uHW,uF;uniform vec4 uR[${MAXR}];
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.03+7.)*.3+noise(p*4.1+3.)*.15;}
float ct(float a){float k=uV>.5?2.6:2.;return uS*.5+uS*.1*sin(a*k+.5)+uS*.03*sin(a*k*2.3+2.);}
float H(vec2 p){
 float a=uV>.5?p.y:p.x,b=uV>.5?p.x:p.y;vec2 fd=uV>.5?vec2(0,1):vec2(1,0);
 vec2 q=vec2(a*3.-uT*.06*uF,b*9.);
 float h=(fbm(q)*.012+fbm(q*1.7+vec2(uT*.03*uF,5.))*.008);
 for(int i=0;i<${MAXR};i++){vec4 r=uR[i];if(r.w<=0.)continue;float g=uT-r.z;if(g<0.||g>6.)continue;
  vec2 c=r.xy+fd*g*.05;float d=length(p-c),u=d-g*.32,w=.06+g*.03;
  h+=r.w*sin(u*55.)*exp(-u*u/(w*w))*exp(-g*.55)/(1.+d*2.5)*.012;}
 return h;}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uRes.y;
 float a=uV>.5?p.y:p.x,b=uV>.5?p.x:p.y;
 float cu=(b-ct(a))/uHW;cu/=1.+.14*(noise(vec2(a*5.,3.))-.5);
 float e=.004;float h0=H(p),hx=H(p+vec2(e,0)),hy=H(p+vec2(0,e));
 vec3 n=normalize(vec3(-(hx-h0)/e,-(hy-h0)/e,1.));
 vec3 L=normalize(vec3(-.4,-.5,.75)),Hv=normalize(L+vec3(0,0,1));
 float spec=pow(max(dot(n,Hv),0.),70.),diff=dot(n,L)*.5+.5;
 float depth=clamp(1.-cu*cu,0.,1.);
 vec3 deep=vec3(.008,.03,.07),mid=vec3(.05,.2,.38),ice=vec3(.62,.85,1.);
 vec2 q=vec2(a*3.-uT*.06*uF,b*9.);
 vec3 water=mix(deep,mid,depth*.65+fbm(q*.5)*.2)*(.65+.7*diff);
 float v=fbm(q*1.3+n.xy*.6);
 water+=ice*smoothstep(.04,0.,abs(v-.5))*.2*depth;
 water+=ice*spec*1.3;
 vec3 bank=vec3(.012,.022,.045)+vec3(.03,.06,.1)*fbm(p*7.)*.5;
 float m=smoothstep(1.,.88,abs(cu));
 float rim=exp(-pow((abs(cu)-.93)*13.,2.))*.4;
 vec3 col=mix(bank,water,m)+ice*rim*(.6+.4*fbm(vec2(a*20.,uT*.1*uF)));
 vec2 uv=gl_FragCoord.xy/uRes;col*=1.-.7*dot(uv-.5,uv-.5);
 gl_FragColor=vec4(col,1.);}`;

type Rip = { x: number; y: number; t: number; a: number };

export function RiverSurface() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !navRef.current) return;
    const canvas: HTMLCanvasElement = canvasRef.current;
    const nav: HTMLElement = navRef.current;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rips: Rip[] = [];
    let T = 0;
    let W = 1;
    let H = 1;
    let A = 1;
    let V = 0;
    let S = 1;
    let HW = 0.24;
    let nextDrop = 4;
    let hinted = false;
    let last = [0, 0];
    let raf = 0;
    let gl: WebGLRenderingContext | null = null;
    let prog: WebGLProgram | null = null;
    const U: Record<string, WebGLUniformLocation | null> = {};

    const dockNodes = Array.from(nav.querySelectorAll<HTMLElement>("[data-launch]"));
    const flakeNodes = Array.from(nav.querySelectorAll<HTMLElement>("[data-flake]"));
    const items = [
      ...DOCK_APPS.map((it, i) => ({
        ...it,
        el: dockNodes[i],
        ph: i * 1.7,
        p: [0.5, 0.5] as [number, number],
        kind: "dock" as const,
      })),
      ...FLAKE_APPS.map((it, i) => ({
        ...it,
        el: flakeNodes[i],
        ph: i * 2.1 + 3,
        p: [0.5, 0.5] as [number, number],
        kind: "flake" as const,
      })),
    ];

    const ct = (a: number) => {
      const k = V ? 2.6 : 2;
      return S * 0.5 + S * 0.1 * Math.sin(a * k + 0.5) + S * 0.03 * Math.sin(a * k * 2.3 + 2);
    };

    function layout() {
      W = innerWidth;
      H = innerHeight;
      A = W / H;
      V = A < 0.95 ? 1 : 0;
      S = V ? A : 1;
      HW = V ? 0.36 * S : 0.24;
      const place = (list: typeof items, lo: number, hi: number) => {
        const N = Math.max(list.length, 1);
        list.forEach((it, i) => {
          const a = lo + ((hi - lo) * i) / Math.max(N - 1, 1);
          const b = ct(a) + it.offset * HW * 0.55;
          it.p = V ? [b, a] : [a, b];
        });
      };
      place(
        items.filter((it) => it.kind === "dock"),
        V ? 0.22 : 0.22 * A,
        V ? 0.78 : 0.78 * A,
      );
      place(
        items.filter((it) => it.kind === "flake"),
        V ? 0.1 : 0.1 * A,
        V ? 0.9 : 0.9 * A,
      );
      document.documentElement.style.setProperty(
        "--s",
        `${Math.max(56, Math.min(84, Math.min(W, H) * 0.11))}px`,
      );
    }

    function addRip(x: number, y: number, a: number) {
      rips.push({ x, y, t: T, a });
      if (rips.length > MAXR) rips.shift();
    }

    function ripH(x: number, y: number) {
      let h = 0;
      for (const r of rips) {
        const g = T - r.t;
        if (g > 6) continue;
        const cx = r.x + (V ? 0 : g * 0.05);
        const cy = r.y + (V ? g * 0.05 : 0);
        const d = Math.hypot(x - cx, y - cy);
        const f = g * 0.32;
        const w = 0.06 + g * 0.03;
        const u = d - f;
        h +=
          (r.a * Math.sin(u * 55) * Math.exp((-u * u) / (w * w)) * Math.exp(-g * 0.55)) /
          (1 + d * 2.5);
      }
      return h * 0.012;
    }

    gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (gl) {
      const mk = (type: number, src: string) => {
        const o = gl!.createShader(type)!;
        gl!.shaderSource(o, src);
        gl!.compileShader(o);
        return o;
      };
      prog = gl.createProgram();
      if (prog) {
        gl.attachShader(
          prog,
          mk(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"),
        );
        gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) prog = null;
      }
    }
    if (gl && prog) {
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const al = gl.getAttribLocation(prog, "a");
      gl.enableVertexAttribArray(al);
      gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
      ["uRes", "uT", "uV", "uS", "uHW", "uF", "uR"].forEach((k) => {
        U[k] = gl!.getUniformLocation(prog!, k === "uR" ? "uR[0]" : k);
      });
    } else {
      document.body.classList.add("nogl");
    }

    function resize() {
      layout();
      const r = Math.min(devicePixelRatio || 1, 1.5) * 0.75;
      canvas.width = Math.round(W * r);
      canvas.height = Math.round(H * r);
      if (gl && prog) gl.viewport(0, 0, canvas.width, canvas.height);
    }

    const toPt = (e: PointerEvent) => [e.clientX / H, e.clientY / H] as const;
    const onDown = (e: PointerEvent) => {
      const [p, q] = toPt(e);
      addRip(p, q, 1);
      last = [p, q];
      if (!hinted && hintRef.current) {
        hinted = true;
        hintRef.current.style.opacity = "0";
      }
    };
    const onMove = (e: PointerEvent) => {
      const [p, q] = toPt(e);
      if (Math.hypot(p - last[0], q - last[1]) > 0.05) {
        addRip(p, q, 0.16);
        last = [p, q];
      }
    };

    addEventListener("resize", resize);
    addEventListener("pointerdown", onDown);
    addEventListener("pointermove", onMove);
    resize();

    items.forEach((it, i) =>
      setTimeout(() => {
        it.el?.classList.add("on");
        addRip(it.p[0], it.p[1], 0.7);
      }, 500 + i * 150),
    );

    function frame(ms: number) {
      T = ms / 1000;
      if (T > nextDrop) {
        nextDrop = T + 3 + Math.random() * 3;
        const a = (V ? 0.1 : 0.1 * A) + Math.random() * (V ? 0.8 : 0.8 * A);
        const b = ct(a) + (Math.random() - 0.5) * HW * 1.3;
        addRip(V ? b : a, V ? a : b, 0.35);
      }
      if (gl && prog) {
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform1f(U.uT, T);
        gl.uniform1f(U.uV, V);
        gl.uniform1f(U.uS, S);
        gl.uniform1f(U.uHW, HW);
        gl.uniform1f(U.uF, reduce ? 0 : 1);
        const arr = new Float32Array(MAXR * 4);
        rips.forEach((r, i) => arr.set([r.x, r.y, r.t, r.a], i * 4));
        gl.uniform4fv(U.uR, arr);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      for (const it of items) {
        if (!it.el) continue;
        const [x, y] = it.p;
        const e = 0.006;
        const h = ripH(x, y);
        const gx = (ripH(x + e, y) - ripH(x - e, y)) / (2 * e);
        const gy = (ripH(x, y + e) - ripH(x, y - e)) / (2 * e);
        const bob = reduce ? 0 : Math.sin(T * 1.2 + it.ph) * (it.kind === "flake" ? 8 : 3);
        const sway = reduce ? 0 : Math.sin(T * 0.7 + it.ph * 1.3) * (it.kind === "flake" ? 10 : 4);
        const px = x * H + sway - gx * H * 0.05;
        const py = y * H + bob - gy * H * 0.05 - h * H * 1.2;
        const rot =
          Math.max(-18, Math.min(18, (gx - gy) * 12)) +
          (reduce ? 0 : Math.sin(T * 0.5 + it.ph) * (it.kind === "flake" ? 8 : 2));
        it.el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`;
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      removeEventListener("pointerdown", onDown);
      removeEventListener("pointermove", onMove);
      document.body.classList.remove("nogl");
    };
  }, []);

  return (
    <div className="river">
      <canvas ref={canvasRef} id="w" aria-hidden="true" />
      <h1>{PRODUCT_NAME_ZH}</h1>
      {CHROME_APPS.map((app) => (
        <Link key={app.id} className="river-chrome" to={app.path} aria-label={app.label}>
          {app.icon ? <img src={app.icon.src} alt="" /> : app.label}
        </Link>
      ))}
      <nav ref={navRef} aria-label="子应用">
        {DOCK_APPS.map((it, i) => (
          <LauncherDisc key={it.id} item={it} index={i} />
        ))}
        {FLAKE_APPS.map((it, i) => (
          <Snowflake key={it.id} item={it} index={i} />
        ))}
      </nav>
      <div className="hint glass" ref={hintRef}>
        点一下水面
      </div>
    </div>
  );
}

function LauncherDisc({ item, index }: { item: SubAppManifest; index: number }) {
  if (!item.icon) return null;
  return (
    <div className="it art" data-launch={item.id} style={{ ["--i" as string]: index }}>
      <span className="rg" />
      <Link className="disc glass art" to={item.path} aria-label={item.label}>
        <Glyph icon={item.icon} label={item.label} />
      </Link>
      <span className="cap glass river-cap">{item.label}</span>
    </div>
  );
}

function Snowflake({ item, index }: { item: SubAppManifest; index: number }) {
  return (
    <Link
      className="flake flake-pill"
      data-flake={item.id}
      to={item.path}
      aria-label={item.label}
      style={{ ["--i" as string]: index }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2v20M4.9 6.5l14.2 11M4.9 17.5l14.2-11" />
        <circle cx="12" cy="12" r="1.4" />
      </svg>
      <span className="flake-lab">{item.label}</span>
    </Link>
  );
}
