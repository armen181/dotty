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
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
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
  if (particles.length >= 140) particles.shift();
  particles.push(p);
  if (!raf) raf = requestAnimationFrame(tick);
}

let last = 0;
let dirty = { x0: 0, y0: 0, x1: 0, y1: 0 };
function tick(now: number): void {
  const c = ensureCanvas();
  if (!c) {
    particles = [];
    raf = 0;
    return;
  }
  const dt = Math.min(40, last ? now - last : 16);
  last = now;
  // Only the part that was drawn on last time: clearing the whole screen costs a slow phone half a frame.
  if (dirty.x1 > dirty.x0) c.clearRect(dirty.x0, dirty.y0, dirty.x1 - dirty.x0, dirty.y1 - dirty.y0);
  dirty = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * (dt / 16);
    p.y += p.vy * (dt / 16);
    p.vy += p.gravity * (dt / 16);
    p.rotation += p.vr * (dt / 16);
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    const reach = p.size * 2 + 4;
    dirty = {
      x0: Math.min(dirty.x0, p.x - reach), y0: Math.min(dirty.y0, p.y - reach),
      x1: Math.max(dirty.x1, p.x + reach), y1: Math.max(dirty.y1, p.y + reach),
    };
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

/** A9: every 40 px of movement the crayon throws off a star and a crumb of wax. */
export function spawnSparkle(x: number, y: number, color: string): void {
  const side = Math.random() < 0.5 ? -1 : 1;
  add({
    kind: Math.random() < 0.5 ? "star" : "sparkle",
    x: x + (Math.random() - 0.5) * 10,
    y: y + (Math.random() - 0.5) * 10,
    vx: side * (0.8 + Math.random() * 1.4),
    vy: -1.2 - Math.random(),
    gravity: 0.11,
    life: 650,
    maxLife: 650,
    size: 6 + Math.random() * 6,
    color: Math.random() < 0.35 ? "#FFFFFF" : color,
    rotation: Math.random() * 3,
    vr: side * 0.12,
  });
  add({
    kind: "drop",
    x,
    y,
    vx: -side * (0.5 + Math.random()),
    vy: -0.6 - Math.random() * 0.8,
    gravity: 0.12,
    life: 450,
    maxLife: 450,
    size: 2 + Math.random() * 2.5,
    color,
    rotation: 0,
    vr: 0,
  });
}

/** A10: 16 drops in the crayon colour fly 45 to 120 px outwards. */
export function spawnFillDrops(x: number, y: number, color: string): void {
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
    const d = 45 + Math.random() * 75;
    add({
      kind: "drop",
      x,
      y,
      vx: (Math.cos(a) * d) / 450 * 16,
      vy: (Math.sin(a) * d) / 450 * 16,
      gravity: 0,
      life: 450,
      maxLife: 450,
      size: 4 + Math.random() * 7,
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

/** Hearts float up, for example when Dotty is poked. */
export function spawnHearts(x: number, y: number): void {
  for (let i = 0; i < 9; i++) {
    add({
      kind: "heart",
      x: x + (Math.random() - 0.5) * 90,
      y: y + (Math.random() - 0.5) * 30,
      vx: (Math.random() - 0.5) * 1.6,
      vy: -1.6 - Math.random() * 1.8,
      gravity: 0.01,
      life: 1100,
      maxLife: 1100,
      size: 9 + Math.random() * 9,
      color: ["#FF3B4E", "#FF6FB5", "#FFD21F"][i % 3],
      rotation: (Math.random() - 0.5) * 0.6,
      vr: (Math.random() - 0.5) * 0.04,
    });
  }
}

/** A round burst of stars in crayon colours. */
export function spawnStars(x: number, y: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4, speed = 2.2 + Math.random() * (count > 20 ? 6 : 2.5);
    add({
      kind: "star",
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      gravity: 0.05,
      life: 800,
      maxLife: 800,
      size: 6 + Math.random() * 7,
      color: INKS[1 + (i % 8)].hex,
      rotation: Math.random() * Math.PI,
      vr: 0.08,
    });
  }
}

/** A16: 45 paper pieces in crayon colours from one side, a quarter hearts and stars. `side` 1 shoots to the right. */
export function spawnConfetti(x: number, y: number, side: 1 | -1): void {
  const power = Math.min(1.5, Math.max(0.8, window.innerHeight / 800));
  for (let i = 0; i < 45; i++) {
    const r = Math.random();
    const kind = r < 0.125 ? "heart" : r < 0.25 ? "star" : "piece";
    add({
      kind,
      x,
      y,
      vx: side * (1.5 + Math.random() * (window.innerWidth / 75)),
      vy: -(8 + Math.random() * 9) * power,
      gravity: 0.24 * power,
      life: 2300 + Math.random() * 500,
      maxLife: 2800,
      size: kind === "piece" ? 5 + Math.random() * 5 : 8 + Math.random() * 7,
      color: INKS[1 + Math.floor(Math.random() * (INKS.length - 1))].hex,
      rotation: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
    });
  }
}
