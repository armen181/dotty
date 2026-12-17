import { INKS } from "../core/inks.ts";

type Particle = {
  kind: "sparkle" | "drop" | "line" | "piece" | "heart" | "star";
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
};

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let raf = 0;

const reduced = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (reduced()) return null;
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.className = "particle-canvas";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: "70",
    });
    document.body.appendChild(canvas);
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  if (!ctx) ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return ctx;
}

function add(p: Particle): void {
  if (particles.length >= 80) particles.shift();
  particles.push(p);
  if (!raf) raf = requestAnimationFrame(tick);
}

let last = 0;
function tick(now: number): void {
  const c = ensureCanvas();
  if (!c) {
    particles = [];
    raf = 0;
    return;
  }
  const dt = Math.min(40, last ? now - last : 16);
  last = now;
  c.clearRect(0, 0, window.innerWidth, window.innerHeight);
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * (dt / 16);
    p.y += p.vy * (dt / 16);
    p.vy += p.gravity * (dt / 16);
    p.rotation += p.vr * (dt / 16);
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    c.globalAlpha = alpha;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.rotation);
    c.fillStyle = p.color;
    if (p.kind === "sparkle") {
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? p.size * 0.35 : p.size;
        const a = (i * Math.PI) / 4;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      c.fill();
    } else if (p.kind === "drop") {
      c.beginPath();
      c.arc(0, 0, p.size, 0, Math.PI * 2);
      c.fill();
    } else if (p.kind === "line") {
      c.strokeStyle = p.color;
      c.lineWidth = 3;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(p.size, 0);
      c.lineTo(p.size * 1.7, 0);
      c.stroke();
    } else if (p.kind === "heart") {
      c.scale(p.size / 10, p.size / 10);
      c.beginPath();
      c.moveTo(0, 7);
      c.bezierCurveTo(-12, -2, -6, -11, 0, -5);
      c.bezierCurveTo(6, -11, 12, -2, 0, 7);
      c.fill();
    } else if (p.kind === "star") {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? p.size * 0.45 : p.size;
        const a = (i * Math.PI) / 5;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      c.fill();
    } else {
      c.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
    }
    c.restore();
  }
  c.globalAlpha = 1;
  if (particles.length) raf = requestAnimationFrame(tick);
  else {
    raf = 0;
    last = 0;
    c.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

/** A9: one 8 px star per 40 px of movement, falls 20 px and fades. */
export function spawnSparkle(x: number, y: number, color: string): void {
  add({
    kind: "sparkle",
    x: x + (Math.random() - 0.5) * 8,
    y: y + (Math.random() - 0.5) * 8,
    vx: (Math.random() - 0.5) * 0.4,
    vy: 0.5,
    gravity: 0.03,
    life: 500,
    maxLife: 500,
    size: 5,
    color,
    rotation: 0,
    vr: 0.06,
  });
}

/** A10: 10 drops in the crayon colour fly 40 to 90 px outwards. */
export function spawnFillDrops(x: number, y: number, color: string): void {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
    const d = 40 + Math.random() * 50;
    add({
      kind: "drop",
      x,
      y,
      vx: (Math.cos(a) * d) / 450 * 16,
      vy: (Math.sin(a) * d) / 450 * 16,
      gravity: 0,
      life: 450,
      maxLife: 450,
      size: 4 + Math.random() * 3,
      color,
      rotation: 0,
      vr: 0,
    });
  }
}

/** A11: ring of 8 small lines. */
export function spawnStampRing(x: number, y: number, color: string): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    add({
      kind: "line",
      x: x + Math.cos(a) * 26,
      y: y + Math.sin(a) * 26,
      vx: Math.cos(a) * 1.4,
      vy: Math.sin(a) * 1.4,
      gravity: 0,
      life: 300,
      maxLife: 300,
      size: 8,
      color,
      rotation: a,
      vr: 0,
    });
  }
}

/** A16: 60 paper pieces in crayon colours, 25% hearts and stars. */
export function spawnConfetti(cx: number, cy: number): void {
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 6;
    const r = Math.random();
    const kind = r < 0.125 ? "heart" : r < 0.25 ? "star" : "piece";
    add({
      kind,
      x: cx + (Math.random() - 0.5) * 80,
      y: cy + (Math.random() - 0.5) * 60,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 4,
      gravity: 0.16,
      life: 2200 + Math.random() * 300,
      maxLife: 2500,
      size: kind === "piece" ? 4 + Math.random() * 4 : 7 + Math.random() * 5,
      color: INKS[Math.floor(Math.random() * INKS.length)].hex,
      rotation: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.25,
    });
  }
}
