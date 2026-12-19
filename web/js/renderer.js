// RICOCORE — canvas renderer, particles and HUD. Draws in a 400-wide logical space.
import { getCore, BRICK_COLORS, getModifier } from './data.js';

const DISPLAY = '"Chakra Petch", "Arial Narrow", sans-serif';
const BODY = '"Outfit", "Trebuchet MS", sans-serif';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }
function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
function scatter(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function fmt(n) {
  return String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const c = a.map((v, i) => Math.round(lerp(v, b[i], t)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}
function traceHeart(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.34);
  ctx.bezierCurveTo(x - s * 0.98, y - s * 0.3, x - s * 0.48, y - s * 0.86, x, y - s * 0.26);
  ctx.bezierCurveTo(x + s * 0.48, y - s * 0.86, x + s * 0.98, y - s * 0.3, x, y + s * 0.34);
  ctx.closePath();
}
function traceDiamond(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.72, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.72, y);
  ctx.closePath();
}
function traceBolt(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x + s * 0.12, y - s);
  ctx.lineTo(x - s * 0.48, y + s * 0.08);
  ctx.lineTo(x - s * 0.04, y + s * 0.08);
  ctx.lineTo(x - s * 0.16, y + s);
  ctx.lineTo(x + s * 0.5, y - s * 0.16);
  ctx.lineTo(x + s * 0.04, y - s * 0.16);
  ctx.closePath();
}
function spacedText(ctx, text, x, y, spacing = 1.4, align = 'left') {
  ctx.save();
  ctx.textAlign = 'left';
  let total = 0;
  const widths = [];
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    widths.push(w);
    total += w;
  }
  total += spacing * Math.max(0, text.length - 1);
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  let i = 0;
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += widths[i] + spacing;
    i += 1;
  }
  ctx.restore();
  return total;
}
const BRICK_PALETTE = BRICK_COLORS;
const HUD_FONT = (weight, size) => `${weight} ${size}px ${DISPLAY}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 400;
    this.H = 820;
    this.safeTop = 28;
    this.safeBottom = 12;
    this.fieldTop = 116;
    this.wallTop = 108;
    this.coreY = 672;
    this.cssW = 400;
    this.cssH = 820;
    this.dpr = 1;
    this.particles = [];
    this.texts = [];
    this.rings = [];
    this.bolts = [];
    this.ballTrails = new Map();
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.shake = 0;
    this.time = 0;
    this.banner = null;
    this.aiming = false;
    this.attractBalls = [
      { x: 130, y: 420, vx: 148, vy: -171, r: 6, color: '#42f5ff', trail: [] },
      { x: 280, y: 520, vx: -124, vy: 158, r: 5, color: '#ff4fd8', trail: [] },
    ];
    this.attractBricks = [];
    this.mode = 'menu';
    this._lastCoreX = null;
    this._sparkId = 0;
    // ---- V2.1 juice state ----
    this.debris = [];
    this.zoom = 0;
    this.zoomX = 0.5;
    this.zoomY = 0.5;
    this.hurt = 0;
    this.heat = 0;
    this.comboPulse = 0;
    this.scorePulse = 0;
    this.shardPulse = 0;
    this.heartPulse = 0;
    this.odPulse = 0;
    this._shownScore = 0;
    this._lastShards = 0;
    this._lastHearts = -1;
    this._coreSquash = 0;
    this._coreTrail = [];
    this._brickHit = new Map();
    this._brickSpawn = new Map();
    this._sectorRef = null;
    this._sectorTime = 0;
    this._ambient = 0;
  }

  resize(cssW, cssH, dpr) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = clamp(dpr || 1, 1, 2.5);
    const bw = Math.max(1, Math.round(this.cssW * this.dpr));
    const bh = Math.max(1, Math.round(this.cssH * this.dpr));
    if (this.canvas.width !== bw) this.canvas.width = bw;
    if (this.canvas.height !== bh) this.canvas.height = bh;
    this.canvas.style.width = `${this.cssW}px`;
    this.canvas.style.height = `${this.cssH}px`;
  }

  setLayout(layout) {
    this.W = layout.W;
    this.H = layout.H;
    this.safeTop = layout.safeTop;
    this.safeBottom = layout.safeBottom;
    this.fieldTop = layout.fieldTop;
    this.wallTop = layout.wallTop;
    this.coreY = layout.coreY;
    if (!this.attractBricks.length) this._buildAttractBricks();
  }

  _buildAttractBricks() {
    const rows = ['##.##.##', '.#.###.#', '#C#.#.C#', '.#.###.#'];
    const bricks = [];
    const bw = 38;
    const bh = 17;
    const gap = 8;
    const startX = (this.W - (7 * bw + 6 * gap)) / 2;
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '.') continue;
        bricks.push({
          x: startX + c * (bw + gap),
          y: this.fieldTop + 24 + r * (bh + 8),
          w: bw, h: bh, row: r, col: c, type: row[c] === 'C' ? 'crystal' : 'normal',
        });
      }
    });
    this.attractBricks = bricks;
  }

  resetForRun() {
    this.particles.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.bolts.length = 0;
    this.debris.length = 0;
    this.ballTrails.clear();
    this._brickHit.clear();
    this._brickSpawn.clear();
    this._coreTrail.length = 0;
    this._sectorRef = null;
    this._sectorTime = 0;
    this.flash = 0;
    this.shake = 0;
    this.zoom = 0;
    this.hurt = 0;
    this.heat = 0;
    this.comboPulse = 0;
    this.scorePulse = 0;
    this.shardPulse = 0;
    this.heartPulse = 0;
    this.odPulse = 0;
    this._coreSquash = 0;
    this._shownScore = 0;
    this._lastShards = 0;
    this._lastHearts = -1;
    this.banner = null;
    this._lastCoreX = null;
  }

  resetForMenu() {
    this.ballTrails.clear();
    this.bolts.length = 0;
    this.debris.length = 0;
    this._coreTrail.length = 0;
    this._coreSquash = 0;
    this.zoom = 0;
    this.hurt = 0;
    this.heat = 0;
    this._lastCoreX = null;
  }

  /** Drops short-lived FX so the previous sector's bursts never leak into the next one. */
  clearTransient() {
    this.particles.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.bolts.length = 0;
    this.debris.length = 0;
    this._brickHit.clear();
    this._brickSpawn.clear();
    this._coreTrail.length = 0;
    this._brickHit.clear();
    this._brickSpawn.clear();
    this._sectorRef = null;
    this._sectorTime = 0;
    this.flash = 0;
    this.hurt = 0;
    this.zoom = 0;
    this.heat = 0;
    this.comboPulse = 0;
  }

  setBanner(text, sub = '', opts = {}) {
    this.banner = {
      text,
      sub,
      color: opts.color || '#f4f6ff',
      subColor: opts.subColor || '#8f9ac2',
      duration: opts.duration || 1.4,
      time: 0,
      style: opts.style || 'normal',
    };
  }

  addShake(amount) { this.shake = Math.min(1.2, this.shake + amount); }
  addFlash(amount, color = '#ffffff') {
    if (amount >= this.flash * 0.8) this.flashColor = color;
    this.flash = Math.max(this.flash, Math.min(0.85, amount));
  }

  // -------------------------------------------------------------------------
  // FX spawners
  // -------------------------------------------------------------------------
  addParticle(p) {
    if (this.particles.length > 520) this.particles.splice(0, 12);
    this.particles.push(p);
  }

  burst(x, y, color, count, speedMin = 70, speedMax = 220, opts = {}) {
    const gravity = opts.gravity ?? 140;
    const baseAngle = opts.angle ?? null;
    const spread = opts.spread ?? Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = baseAngle !== null ? baseAngle + (Math.random() - 0.5) * spread : Math.random() * Math.PI * 2;
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      const life = (opts.life ?? 0.45) + Math.random() * (opts.lifeVar ?? 0.35);
      this.addParticle({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life, maxLife: life,
        size: (opts.size ?? 2.6) + Math.random() * (opts.sizeVar ?? 2.2),
        color: Math.random() < (opts.altChance ?? 0.25) && opts.altColor ? opts.altColor : color,
        gravity,
        drag: opts.drag ?? 0.985,
        shape: opts.shape || (Math.random() < 0.32 ? 'spark' : 'square'),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
      });
    }
  }

  ring(x, y, color, maxR, life = 0.35, width = 3, opts = {}) {
    if (this.rings.length > 48) this.rings.shift();
    this.rings.push({
      x, y, color, maxR, life, maxLife: life, width,
      fill: !!opts.fill,
      delay: opts.delay || 0,
      ease: opts.ease || 'cubic',
    });
  }

  /** Short camera punch toward a point. Decays fast in _updateFx. */
  addZoom(amount, x = this.W / 2, y = this.H / 2) {
    this.zoom = Math.min(0.06, Math.max(this.zoom, amount));
    this.zoomX = clamp(x / this.W, 0, 1);
    this.zoomY = clamp(y / this.H, 0, 1);
  }

  /** Chunky tumbling shards for brick breaks, blasts and boss kills. */
  debrisBurst(x, y, color, count, opts = {}) {
    const speedMin = opts.speedMin ?? 70;
    const speedMax = opts.speedMax ?? 270;
    const gravity = opts.gravity ?? 330;
    const baseAngle = opts.angle ?? null;
    const spread = opts.spread ?? Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = baseAngle !== null ? baseAngle + (Math.random() - 0.5) * spread : Math.random() * Math.PI * 2;
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      const life = (opts.life ?? 0.55) + Math.random() * (opts.lifeVar ?? 0.5);
      this.debris.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opts.lift ?? 34),
        life, maxLife: life,
        size: (opts.size ?? 5) + Math.random() * (opts.sizeVar ?? 5.5),
        color: Math.random() < (opts.altChance ?? 0.3) && opts.altColor ? opts.altColor : color,
        gravity,
        drag: opts.drag ?? 0.985,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 15,
        sides: 3 + Math.floor(Math.random() * 3),
      });
      if (this.debris.length > 240) this.debris.shift();
    }
  }

  /** Bright radial speed rays. Great for big moments. */
  rayBurst(x, y, color, count, opts = {}) {
    const baseAngle = opts.angle ?? null;
    const spread = opts.spread ?? Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = baseAngle !== null
        ? baseAngle + (Math.random() - 0.5) * spread
        : (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const sMin = opts.speedMin ?? 240;
      const sMax = opts.speedMax ?? 640;
      const sp = sMin + Math.random() * (sMax - sMin);
      const life = (opts.life ?? 0.3) + Math.random() * (opts.lifeVar ?? 0.26);
      this.addParticle({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life, maxLife: life,
        size: (opts.width ?? 1.5) + Math.random() * (opts.widthVar ?? 1.5),
        len: (opts.len ?? 16) + Math.random() * (opts.lenVar ?? 18),
        color: Math.random() < (opts.altChance ?? 0.25) && opts.altColor ? opts.altColor : color,
        gravity: 0, drag: 0.92, shape: 'ray', rot: a, vrot: 0,
      });
    }
  }

  floatText(x, y, text, color = '#ffffff', size = 15, opts = {}) {
    if (this.texts.length > 32) this.texts.shift();
    this.texts.push({
      x: clamp(x, 36, this.W - 36), y,
      text, color, size,
      life: opts.life || 0.8,
      maxLife: opts.life || 0.8,
      vy: opts.vy ?? -42,
      weight: opts.weight || 700,
      font: opts.font || DISPLAY,
    });
  }

  addBolt(fromX, fromY, toX, toY, color = '#8ff8ff') {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const len = Math.hypot(dx, dy) || 1;
    const jag = Math.min(30, 10 + len * 0.08);
    const make = (x0, y0, x1, y1, s, amp) => {
      const pts = [{ x: x0, y: y0 }];
      const lx = x1 - x0;
      const ly = y1 - y0;
      const llen = Math.hypot(lx, ly) || 1;
      const px = -ly / llen;
      const py = lx / llen;
      for (let i = 1; i < s; i++) {
        const t = i / s;
        const off = (Math.random() - 0.5) * amp * (1 - Math.abs(t - 0.5) * 0.7);
        pts.push({ x: x0 + lx * t + px * off, y: y0 + ly * t + py * off });
      }
      pts.push({ x: x1, y: y1 });
      return pts;
    };
    const pts = make(fromX, fromY, toX, toY, 8, jag);
    const branches = [];
    for (let b = 0; b < 2; b++) {
      const src = pts[1 + Math.floor(Math.random() * Math.max(1, pts.length - 2))];
      const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.6;
      const bl = (0.24 + Math.random() * 0.26) * len;
      branches.push(make(src.x, src.y, src.x + Math.cos(ang) * bl, src.y + Math.sin(ang) * bl, 3, jag * 0.7));
    }
    this.bolts.push({ pts, branches, life: 0.19, maxLife: 0.19, color });
    if (this.bolts.length > 12) this.bolts.shift();
  }

  /** Called by the app for every event emitted by the engine. */
  handleEvent(type, p = {}, game = null) {
    const core = game ? getCore(game.coreId) : null;
    switch (type) {
      case 'wall':
        this.burst(p.x, p.y, '#7fe9ff', 4, 30, 130, { life: 0.24, size: 1.6, gravity: 40, shape: 'spark' });
        this.ring(p.x, p.y, '#7fe9ff', 15, 0.2, 1.6);
        break;
      case 'paddle': {
        const col = core ? core.color : '#42f5ff';
        this._coreSquash = 1;
        this.ring(p.x, p.y, col, 30, 0.24, 2.2);
        this.ring(p.x, p.y, '#ffffff', 14, 0.16, 1.4);
        this.burst(p.x, p.y, col, 8, 50, 170, { angle: -Math.PI / 2, spread: 2.3, life: 0.28, size: 1.8, gravity: 70, shape: 'spark' });
        this.rayBurst(p.x, p.y + 6, col, 5, { angle: -Math.PI / 2, spread: 1.9, speedMin: 170, speedMax: 330, life: 0.2, width: 1.2, len: 8, lenVar: 8 });
        break;
      }
      case 'launch': {
        const col = core ? core.color : '#42f5ff';
        const cx = game ? game.core.x : this.W / 2;
        const ang = p.aimAngle ?? -Math.PI / 2;
        this._coreSquash = 1;
        this.addZoom(0.012, cx, this.coreY);
        this.ring(cx, this.coreY - 16, col, 40, 0.34, 3);
        this.rayBurst(cx, this.coreY - 16, col, 12, { angle: ang, spread: 0.9, speedMin: 180, speedMax: 420, life: 0.26, width: 1.3, len: 10, lenVar: 10 });
        this.burst(cx, this.coreY - 16, col, 14, 70, 220, { angle: ang, spread: 1.1, life: 0.34, size: 2, gravity: 20, shape: 'spark', altColor: '#ffffff' });
        break;
      }
      case 'brickhit': {
        const b = p.brick || {};
        const col = b.boss ? '#ff6b86' : b.type === 'armored' ? '#ffb35c' : b.type === 'monolith' ? '#cfe0ff' : b.type === 'turret' ? '#ff8aa8' : b.type === 'reactor' ? '#d7a8ff' : '#ffffff';
        if (b.id !== undefined) this._brickHit.set(b.id, 0.22);
        this.burst(p.x, p.y, col, b.boss ? 12 : 7, 60, 210, { life: 0.26, size: 1.9, gravity: 40, shape: 'spark', altColor: '#ffffff' });
        this.ring(p.x, p.y, col, b.boss ? 38 : 21, 0.22, 2.2);
        if (b.type === 'monolith') {
          this.rayBurst(p.x, p.y, '#dfe9ff', 6, { speedMin: 120, speedMax: 280, life: 0.2, width: 1.2, len: 7, lenVar: 6 });
          this.floatText(p.x, p.y - 14, 'DEFLECT', '#b9c8ee', 11, { life: 0.5, vy: -30 });
        }
        if (b.boss) { this.addShake(0.1); this.addZoom(0.01, p.x, p.y); }
        break;
      }
      case 'chain':
        this.addBolt(p.fromX, p.fromY, p.toX, p.toY, '#c3a0ff');
        this.ring(p.toX, p.toY, '#c3a0ff', 30, 0.26, 2.4);
        this.ring(p.fromX, p.fromY, '#e7d9ff', 20, 0.2, 1.8);
        this.burst(p.toX, p.toY, '#c3a0ff', 8, 50, 170, { life: 0.26, size: 1.8, gravity: 0, shape: 'spark', altColor: '#ffffff' });
        break;
      case 'ignite':
        for (const b of p.bricks || []) {
          this.ring(b.x, b.y, '#ff9a3d', 20, 0.3, 2);
          this.burst(b.x, b.y, '#ff9a3d', 9, 30, 130, { life: 0.45, size: 2, gravity: -40, shape: 'spark', altColor: '#ffe08a' });
          this.addParticle({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 30, vy: -30 - Math.random() * 30, life: 0.5, maxLife: 0.5, size: 5, color: '#ff8a3d', gravity: -50, drag: 0.96, shape: 'orb', rot: 0, vrot: 0 });
        }
        break;
      case 'heal':
        this.addFlash(0.12, '#9dffc7');
        this.addZoom(0.018, p.x, p.y);
        this.ring(p.x, p.y, '#7cf5b0', 48, 0.45, 3.2);
        this.ring(p.x, p.y, '#ffffff', 26, 0.3, 2, { delay: 0.06 });
        this.rayBurst(p.x, p.y, '#7cf5b0', 14, { speedMin: 130, speedMax: 330, life: 0.32, width: 1.3, len: 9, lenVar: 9 });
        this.burst(p.x, p.y, '#7cf5b0', 18, 50, 210, { life: 0.55, size: 2.3, altColor: '#ffffff', gravity: -50, shape: 'spark' });
        this.floatText(p.x, p.y - 10, '+1 LIFE', '#9dffc7', 18, { life: 1.0, vy: -48 });
        break;
      case 'supernova': {
        const sx = p.x;
        const sy = p.y;
        this.addFlash(0.62, '#ffd9f2');
        this.addShake(0.9);
        this.addZoom(0.055, sx, sy);
        this.ring(sx, sy, '#ff7ad9', 400, 0.8, 10, { fill: true });
        this.ring(sx, sy, '#ffffff', 270, 0.55, 5, { delay: 0.07 });
        this.ring(sx, sy, '#8ff8ff', 190, 0.5, 3.5, { delay: 0.15 });
        this.rayBurst(sx, sy, '#ffd0f2', 46, { speedMin: 300, speedMax: 760, life: 0.42, width: 2, widthVar: 2.2, len: 22, lenVar: 26, altColor: '#8ff8ff' });
        this.burst(sx, sy, '#ff7ad9', 70, 140, 620, { life: 0.8, size: 3.4, altColor: '#8ff8ff', gravity: 10, shape: 'spark' });
        this.debrisBurst(sx, sy, '#ff7ad9', 26, { speedMin: 140, speedMax: 520, size: 4, sizeVar: 6, gravity: 260, altColor: '#ffe08a' });
        this.floatText(this.W / 2, this.fieldTop + 150, 'SUPERNOVA', '#ffd0f2', 28, { life: 1.2, vy: -20, weight: 700 });
        break;
      }
      case 'turretfire':
        this.ring(p.x, p.y, '#ff5b8a', 22, 0.24, 2);
        this.burst(p.x, p.y, '#ff5b8a', 8, 20, 110, { angle: Math.PI / 2, spread: 1.2, life: 0.32, size: 2.2, gravity: 80, altColor: '#ffd166' });
        break;
      case 'milestone': {
        const mx = this.W / 2;
        const my = this.fieldTop + 190;
        this.addFlash(0.1, '#ffd166');
        this.addZoom(0.02, mx, my);
        this.ring(mx, my, '#ffd166', 120, 0.5, 3.2);
        this.ring(mx, my, '#ffffff', 70, 0.34, 2, { delay: 0.08 });
        this.rayBurst(mx, my, '#ffd166', 18, { speedMin: 200, speedMax: 460, life: 0.34, width: 1.6, len: 12, lenVar: 14, altColor: '#ff7ad9' });
        this.burst(mx, my, '#ffd166', 20, 80, 280, { life: 0.5, size: 2.2, gravity: 20, shape: 'spark', altColor: '#ff7ad9' });
        this.floatText(mx, my, p.label, '#ffd166', 26, { life: 1.05, vy: -18 });
        break;
      }
      case 'brickdestroyed': {
        const b = p.brick;
        const col = this.brickColor(b);
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        const mult = p.mult || 1;
        this.burst(cx, cy, col, b.boss ? 56 : 20, 80, b.boss ? 420 : 300, {
          life: 0.45, lifeVar: 0.45, size: 2.5, sizeVar: 2.8, altColor: '#ffffff', altChance: 0.3,
        });
        this.debrisBurst(cx, cy, col, b.boss ? 34 : 8, {
          speedMin: 60, speedMax: b.boss ? 430 : 250, size: b.boss ? 5 : 3.6, sizeVar: b.boss ? 7 : 4.4,
          gravity: 360, altColor: '#ffffff', altChance: 0.22, life: 0.5, lifeVar: 0.5,
        });
        this.rayBurst(cx, cy, col, b.boss ? 26 : 7, {
          speedMin: 160, speedMax: b.boss ? 620 : 380, life: 0.26, width: 1.4, widthVar: 1.4, len: 10, lenVar: 12, altColor: '#ffffff',
        });
        this.ring(cx, cy, col, b.boss ? 150 : 36, 0.34, b.boss ? 6 : 2.8, { fill: b.boss });
        this.ring(cx, cy, '#ffffff', b.boss ? 86 : 20, 0.24, b.boss ? 3 : 1.8, { delay: 0.05 });
        this.floatText(cx, cy - 4, `+${p.points}`, mult >= 3 ? '#ffd166' : '#ffffff', 14 + Math.min(11, mult * 1.5), { life: 0.76, vy: -50 });
        this.scorePulse = 1;
        this.comboPulse = Math.min(1.6, this.comboPulse + 0.55);
        if (b.boss) {
          this.addShake(0.32);
          this.addZoom(0.04, cx, cy);
          this.addFlash(0.2, '#ffd9df');
        } else {
          this.addShake(0.05 + Math.min(0.11, mult * 0.009));
          this.addZoom(0.006 + Math.min(0.014, mult * 0.0018), cx, cy);
        }
        break;
      }
      case 'explosion': {
        const col = p.source === 'fission' ? '#ff8fd8' : '#ff9a3d';
        this.ring(p.x, p.y, col, p.radius * 1.35, 0.48, 6, { fill: true });
        this.ring(p.x, p.y, '#fff2c4', p.radius * 0.7, 0.3, 3, { delay: 0.05 });
        this.rayBurst(p.x, p.y, col, 22, { speedMin: 220, speedMax: 560, life: 0.32, width: 1.7, widthVar: 1.8, len: 14, lenVar: 16, altColor: '#ffe08a' });
        this.burst(p.x, p.y, col, 30, 90, 400, { life: 0.55, size: 3.2, altColor: '#ffe08a', gravity: 90 });
        this.burst(p.x, p.y, '#ffd166', 10, 30, 150, { life: 0.55, size: 7, sizeVar: 6, altColor: '#ff7a3d', gravity: -60, shape: 'orb', drag: 0.94 });
        this.debrisBurst(p.x, p.y, col, 12, { speedMin: 90, speedMax: 360, size: 4, sizeVar: 5, gravity: 380, altColor: '#fff2c4' });
        this.addShake(0.3);
        this.addZoom(0.03, p.x, p.y);
        this.addFlash(0.16, col);
        break;
      }
      case 'shard':
        this.floatText(p.x, p.y - 6, `+${p.value}`, '#7ff5ff', 16, { life: 0.8, vy: -54 });
        this.ring(p.x, p.y, '#7ff5ff', 30, 0.3, 2.4);
        this.ring(p.x, p.y, '#ffffff', 14, 0.2, 1.4, { delay: 0.04 });
        this.rayBurst(p.x, p.y, '#7ff5ff', 6, { speedMin: 110, speedMax: 260, life: 0.22, width: 1.2, len: 7, lenVar: 6, altColor: '#ffffff' });
        this.burst(p.x, p.y, '#7ff5ff', 10, 30, 150, { life: 0.4, size: 1.9, gravity: -20, shape: 'spark', altColor: '#ffffff' });
        break;
      case 'shardlost':
        this.ring(p.x, p.y, '#6b789f', 16, 0.26, 1.6);
        this.burst(p.x, p.y, '#6b789f', 4, 20, 70, { life: 0.3, size: 1.4, gravity: 60, shape: 'spark' });
        break;
      case 'crit':
        this.addFlash(0.08, '#ffd166');
        this.addZoom(0.016, p.x, p.y);
        this.floatText(p.x, p.y - 10, 'CRIT!', '#ffd166', 20, { life: 0.72, vy: -62 });
        this.ring(p.x, p.y, '#ffd166', 40, 0.28, 3);
        this.ring(p.x, p.y, '#ffffff', 22, 0.2, 2, { delay: 0.05 });
        this.rayBurst(p.x, p.y, '#ffd166', 10, { speedMin: 150, speedMax: 360, life: 0.24, width: 1.4, len: 9, lenVar: 9, altColor: '#ffffff' });
        this.burst(p.x, p.y, '#ffd166', 10, 60, 240, { life: 0.34, size: 2, gravity: 30, shape: 'spark', altColor: '#ffffff' });
        break;
      case 'tesla':
        this.addBolt(p.fromX, p.fromY, p.toX, p.toY, '#8ff8ff');
        this.ring(p.toX, p.toY, '#8ff8ff', 30, 0.26, 2.4);
        this.burst(p.toX, p.toY, '#8ff8ff', 9, 50, 180, { life: 0.28, size: 1.9, gravity: 0, shape: 'spark', altColor: '#ffffff' });
        break;
      case 'odready': {
        const ob = this.overdriveButton;
        this.ring(ob.x, ob.y, '#5cf2ff', 66, 0.55, 3.4, { fill: true });
        this.ring(ob.x, ob.y, '#ffffff', 40, 0.36, 2, { delay: 0.07 });
        this.rayBurst(ob.x, ob.y, '#5cf2ff', 16, { speedMin: 150, speedMax: 330, life: 0.34, width: 1.4, len: 10, lenVar: 10, altColor: '#ffffff' });
        this.addFlash(0.12, '#5cf2ff');
        this.addZoom(0.012, ob.x, ob.y);
        break;
      }
      case 'overdrive': {
        const cx = game ? game.core.x : this.W / 2;
        this.addFlash(0.46, '#ff7ad9');
        this.addShake(0.5);
        this.addZoom(0.04, cx, this.coreY);
        this.ring(cx, this.coreY, '#ff7a4d', 330, 0.68, 8, { fill: true });
        this.ring(cx, this.coreY, '#fff0c4', 210, 0.5, 4.5, { delay: 0.07 });
        this.ring(cx, this.coreY, '#5cf2ff', 130, 0.42, 3, { delay: 0.14 });
        this.rayBurst(cx, this.coreY, '#ffcf8a', 34, { angle: -Math.PI / 2, spread: Math.PI * 1.15, speedMin: 240, speedMax: 640, life: 0.42, width: 1.8, widthVar: 1.8, len: 16, lenVar: 20, altColor: '#5cf2ff' });
        this.burst(cx, this.coreY - 14, '#ff7a4d', 46, 120, 500, { life: 0.65, size: 3, altColor: '#5cf2ff', gravity: -30, shape: 'spark' });
        this.debrisBurst(cx, this.coreY, '#ff7a4d', 14, { angle: -Math.PI / 2, spread: 2.4, speedMin: 160, speedMax: 420, size: 4, sizeVar: 5, gravity: 420, altColor: '#ffe08a' });
        this.odPulse = 1;
        break;
      }
      case 'overdriveend': {
        const cx = game ? game.core.x : this.W / 2;
        this.ring(cx, this.coreY, '#7fe9ff', 120, 0.38, 3.2);
        this.burst(cx, this.coreY, '#7fe9ff', 10, 50, 190, { life: 0.34, size: 1.9, gravity: 40, shape: 'spark', altColor: '#ffffff' });
        this.addFlash(0.08, '#5cf2ff');
        break;
      }
      case 'bossfire':
        this.ring(p.x, p.y, '#ff5b8a', 24, 0.24, 2);
        this.burst(p.x, p.y, '#ff5b8a', 9, 30, 150, { angle: Math.PI / 2, spread: 1.6, life: 0.34, size: 2.6, gravity: 120, altColor: '#ffd166' });
        break;
      case 'hazarddestroyed':
        this.addZoom(0.01, p.x, p.y);
        this.ring(p.x, p.y, '#ff7b9d', 36, 0.32, 2.8);
        this.ring(p.x, p.y, '#ffd166', 20, 0.24, 1.8, { delay: 0.04 });
        this.debrisBurst(p.x, p.y, '#ff7b9d', 6, { speedMin: 70, speedMax: 240, size: 3.2, sizeVar: 3, gravity: 320, altColor: '#ffd166' });
        this.burst(p.x, p.y, '#ff7b9d', 14, 50, 230, { life: 0.38, size: 2.3, altColor: '#ffd166', gravity: 80 });
        this.floatText(p.x, p.y - 6, `+${p.points}`, '#ffd166', 14, { life: 0.62, vy: -42 });
        break;
      case 'deflect':
        this.ring(p.x, p.y, '#9fb0d8', 20, 0.22, 1.9);
        this.rayBurst(p.x, p.y, '#9fb0d8', 5, { speedMin: 100, speedMax: 230, life: 0.2, width: 1.2, len: 6, lenVar: 6 });
        break;
      case 'damage': {
        const cx = game.core.x;
        this.addFlash(0.4, '#ff3b5c');
        this.addShake(0.78);
        this.addZoom(0.04, cx, this.coreY);
        this.hurt = 1;
        this.heartPulse = 1;
        this.ring(cx, this.coreY, '#ff476f', 170, 0.5, 6, { fill: true });
        this.ring(cx, this.coreY, '#ffd166', 100, 0.36, 3, { delay: 0.07 });
        this.ring(cx, this.coreY, '#ffffff', 60, 0.26, 2, { delay: 0.13 });
        this.rayBurst(cx, this.coreY, '#ff5b7d', 30, { speedMin: 200, speedMax: 560, life: 0.38, width: 1.8, widthVar: 1.8, len: 14, lenVar: 16, altColor: '#ffd166' });
        this.burst(cx, this.coreY, '#ff476f', 36, 90, 380, { life: 0.6, size: 3.2, altColor: '#ffd166', gravity: 150 });
        this.debrisBurst(cx, this.coreY, '#ff476f', 16, { speedMin: 100, speedMax: 380, size: 4, sizeVar: 5, gravity: 420, altColor: '#ffd166' });
        this.floatText(cx, this.coreY - 40, '-1', '#ff6b86', 30, { life: 0.95, vy: -54 });
        break;
      }
      case 'shield': {
        const cx = game.core.x;
        this.addFlash(0.16, '#ffd166');
        this.addShake(0.3);
        this.addZoom(0.024, cx, this.coreY);
        this.ring(cx, this.coreY, '#ffd166', 150, 0.5, 5.5, { fill: true });
        this.ring(cx, this.coreY, '#ffffff', 90, 0.34, 2.5, { delay: 0.06 });
        this.rayBurst(cx, this.coreY, '#ffd166', 20, { speedMin: 180, speedMax: 440, life: 0.36, width: 1.5, len: 12, lenVar: 12, altColor: '#7ff5ff' });
        this.debrisBurst(cx, this.coreY, '#ffd166', 10, { speedMin: 90, speedMax: 300, size: 3.6, sizeVar: 4, gravity: 360, altColor: '#7ff5ff' });
        this.burst(cx, this.coreY, '#ffd166', 20, 70, 260, { life: 0.48, size: 2.4, altColor: '#7ff5ff', gravity: 40 });
        this.floatText(cx, this.coreY - 36, 'SHIELD', '#ffd166', 20, { life: 0.85, vy: -48 });
        break;
      }
      case 'revive': {
        const cx = game.core.x;
        this.addFlash(0.58, '#9ffcff');
        this.addShake(0.6);
        this.addZoom(0.05, cx, this.coreY);
        this.heartPulse = 1;
        this.ring(cx, this.coreY, '#9ffcff', 340, 0.85, 8, { fill: true });
        this.ring(cx, this.coreY, '#ffd166', 210, 0.6, 4.5, { delay: 0.08 });
        this.ring(cx, this.coreY, '#ffffff', 130, 0.45, 3, { delay: 0.16 });
        this.rayBurst(cx, this.coreY, '#9ffcff', 40, { angle: -Math.PI / 2, spread: Math.PI * 1.2, speedMin: 240, speedMax: 680, life: 0.5, width: 1.8, widthVar: 2, len: 18, lenVar: 22, altColor: '#ffd166' });
        this.burst(cx, this.coreY - 10, '#9ffcff', 60, 100, 480, { life: 0.85, size: 3.1, altColor: '#ffffff', gravity: -50, shape: 'spark' });
        this.debrisBurst(cx, this.coreY, '#9ffcff', 18, { angle: -Math.PI / 2, spread: 2.6, speedMin: 160, speedMax: 460, size: 4, sizeVar: 5, gravity: 380, altColor: '#ffd166' });
        this.floatText(cx, this.coreY - 50, 'SECOND WIND', '#ffffff', 24, { life: 1.35, vy: -36 });
        break;
      }
      case 'levelclear': {
        const cx = this.W / 2;
        const cy = this.H * 0.42;
        this.addFlash(0.2, '#9ffcff');
        this.addShake(0.24);
        this.addZoom(0.022, cx, cy);
        this.ring(cx, cy, '#5cf2ff', 360, 0.8, 6, { fill: true });
        this.ring(cx, cy, '#ffd166', 250, 0.62, 4, { delay: 0.08 });
        this.ring(cx, cy, '#ffffff', 170, 0.46, 2.5, { delay: 0.16 });
        this.rayBurst(cx, cy, '#5cf2ff', 34, { speedMin: 240, speedMax: 620, life: 0.42, width: 1.8, widthVar: 1.8, len: 16, lenVar: 20, altColor: '#ffd166' });
        this.burst(cx, cy, '#5cf2ff', 44, 100, 440, { life: 0.8, size: 3, altColor: '#ffd166', gravity: 20, shape: 'spark' });
        this.debrisBurst(cx, cy - 40, '#5cf2ff', 26, { angle: -Math.PI / 2, spread: 2.8, speedMin: 150, speedMax: 460, size: 3.6, sizeVar: 4.6, gravity: 420, life: 0.85, lifeVar: 0.6, lift: 0, altColor: '#ffd166', altChance: 0.4 });
        break;
      }
      case 'bossdefeated': {
        this.addFlash(0.72, '#ffd9df');
        this.addShake(1.05);
        this.addZoom(0.055, p.x, p.y);
        this.hurt = 0;
        this.ring(p.x, p.y, '#ff6b86', 380, 0.95, 9, { fill: true });
        this.ring(p.x, p.y, '#ffd166', 260, 0.75, 6, { delay: 0.08 });
        this.ring(p.x, p.y, '#ffffff', 180, 0.55, 3.5, { delay: 0.17 });
        this.ring(p.x, p.y, '#8ff8ff', 120, 0.45, 2.5, { delay: 0.26 });
        this.rayBurst(p.x, p.y, '#ffd166', 54, { speedMin: 300, speedMax: 780, life: 0.5, width: 2, widthVar: 2.2, len: 22, lenVar: 26, altColor: '#ff8fb3' });
        this.burst(p.x, p.y, '#ff6b86', 80, 120, 580, { life: 0.95, size: 3.6, altColor: '#ffe4a1', gravity: 90 });
        this.burst(p.x, p.y, '#ffd166', 18, 40, 200, { life: 0.8, size: 8, sizeVar: 7, altColor: '#ff7a3d', gravity: -50, shape: 'orb', drag: 0.94 });
        this.debrisBurst(p.x, p.y, '#ff6b86', 40, { speedMin: 120, speedMax: 520, size: 5, sizeVar: 7, gravity: 380, life: 0.8, lifeVar: 0.6, altColor: '#ffe4a1', altChance: 0.38 });
        break;
      }
      case 'gameover': {
        this.addFlash(0.36, '#ff3b5c');
        this.addShake(0.5);
        this.hurt = 1;
        if (game) {
          this.addZoom(0.035, game.core.x, this.coreY);
          this.ring(game.core.x, this.coreY, '#ff476f', 320, 0.8, 6, { fill: true });
          this.rayBurst(game.core.x, this.coreY, '#ff5b7d', 34, { speedMin: 220, speedMax: 600, life: 0.45, width: 1.8, widthVar: 2, len: 16, lenVar: 18, altColor: '#ffd166' });
          this.debrisBurst(game.core.x, this.coreY, '#ff476f', 26, { speedMin: 100, speedMax: 430, size: 4.5, sizeVar: 6, gravity: 420, altColor: '#ffd166' });
        }
        break;
      }
      default:
        break;
    }
  }

  brickColor(b) {
    if (b.boss) return '#ff5b7d';
    if (b.type === 'armored') return b.hp >= b.maxHp ? '#ff8a4c' : '#ffc35c';
    if (b.type === 'crystal') return '#52ecff';
    if (b.type === 'bomb') return '#ff9a3d';
    if (b.type === 'monolith') return '#93a7d4';
    if (b.type === 'turret') return '#ff4d7d';
    if (b.type === 'reactor') return '#b06bff';
    return BRICK_PALETTE[b.row % BRICK_PALETTE.length];
  }

  // -------------------------------------------------------------------------
  // Main draw
  // -------------------------------------------------------------------------
  /**
   * @param {object|null} game
   * @param {object} opts { mode:'menu'|'game', dt, aimAngle, aiming, hint, time }
   */
  draw(game, opts = {}) {
    const ctx = this.ctx;
    const dt = clamp(opts.dt ?? 0.016, 0, 0.05);
    this.time += dt;
    const t = this.time;
    this.aiming = !!opts.aiming;
    const mode = opts.mode || (game && game.state !== 'idle' && game.state !== 'gameover' ? 'game' : 'menu');
    const prevMode = this.mode;
    this.mode = mode;

    this._updateFx(dt);

    const scale = this.canvas.width / this.W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);

    const overdriveOn = !!(game && mode === 'game' && game.overdrive);
    this._drawBackground(ctx, t, overdriveOn);

    if (mode === 'menu' || !game) {
      if (prevMode !== 'menu') this.resetForMenu();
      this._drawAttract(ctx, t, dt);
      return;
    }

    this._trackSector(game, dt);

    // Combo heat: weights up the arena with warmer light as the chain grows.
    const mult = game.run ? game.comboMult() : 1;
    const targetHeat = clamp((mult - 1) / 2 + (game.overdrive ? 0.45 : 0), 0, 1);
    this.heat += (targetHeat - this.heat) * Math.min(1, dt * 5);

    const shake = this.shake;
    const sx = shake > 0.01 ? (Math.random() * 2 - 1) * shake * 8 : 0;
    const sy = shake > 0.01 ? (Math.random() * 2 - 1) * shake * 7 : 0;

    ctx.save();
    if (this.zoom > 0.0005) {
      const zx = this.W * this.zoomX;
      const zy = this.H * this.zoomY;
      ctx.translate(zx, zy);
      ctx.scale(1 + this.zoom, 1 + this.zoom);
      ctx.translate(-zx, -zy);
    }
    ctx.save();
    ctx.translate(sx, sy);
    this._drawArena(ctx, game, t);
    this._drawBricks(ctx, game, t);
    this._drawPickups(ctx, game, t);
    this._drawHazards(ctx, game, t);
    this._drawCore(ctx, game, t);
    if (game.state === 'playing' && game.docked) this._drawAim(ctx, game, t);
    this._drawBalls(ctx, game, t, dt);
    this._drawDebris(ctx);
    this._drawRings(ctx, t);
    this._drawParticles(ctx);
    this._drawBolts(ctx, t);
    this._drawTexts(ctx);
    ctx.restore();
    ctx.restore();

    this._drawVignette(ctx, overdriveOn, game, t);
    this._drawHud(ctx, game, t, opts);
    this._drawOverdriveEdges(ctx, game, t);
    this._drawFlash(ctx);
    this._drawHurt(ctx, t);
    this._drawBanner(ctx, dt);
  }

  /** Resets per-sector timers when the brick field is rebuilt, so bricks can pop in. */
  _trackSector(game, dt) {
    if (game.bricks !== this._sectorRef) {
      this._sectorRef = game.bricks;
      this._sectorTime = 0;
      this._brickHit.clear();
      this._brickSpawn.clear();
      for (const b of game.bricks) {
        const d = 0.04 + Math.min(0.46, (b.row || 0) * 0.048 + (b.col || 0) * 0.02);
        this._brickSpawn.set(b.id, d);
      }
    }
    this._sectorTime += dt;
  }

  _updateFx(dt) {
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.shake = Math.max(0, this.shake - dt * 2.35);
    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    this.zoom *= Math.pow(0.0009, dt);
    if (this.zoom < 0.0004) this.zoom = 0;
    this.comboPulse *= Math.pow(0.86, dt * 60);
    this.scorePulse *= Math.pow(0.9, dt * 60);
    this.shardPulse *= Math.pow(0.88, dt * 60);
    this.heartPulse *= Math.pow(0.93, dt * 60);
    this.odPulse *= Math.pow(0.9, dt * 60);
    this._coreSquash *= Math.pow(0.83, dt * 60);
    if (this._coreSquash < 0.002) this._coreSquash = 0;
    if (this.banner) {
      this.banner.time += dt;
      if (this.banner.time >= this.banner.duration) this.banner = null;
    }
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.rot += p.vrot * dt;
    }
    if (this.particles.length) this.particles = this.particles.filter((p) => p.life > 0);
    for (const d of this.debris) {
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += d.gravity * dt;
      d.vx *= Math.pow(d.drag, dt * 60);
      d.vy *= Math.pow(d.drag, dt * 60);
      d.rot += d.vrot * dt;
    }
    if (this.debris.length) this.debris = this.debris.filter((d) => d.life > 0);
    for (const tx of this.texts) {
      tx.life -= dt;
      tx.y += tx.vy * dt;
      tx.vy *= Math.pow(0.96, dt * 60);
    }
    if (this.texts.length) this.texts = this.texts.filter((x) => x.life > 0);
    for (const r of this.rings) {
      if (r.delay > 0) { r.delay -= dt; continue; }
      r.life -= dt;
    }
    if (this.rings.length) this.rings = this.rings.filter((r) => r.life > 0 || r.delay > 0);
    for (const b of this.bolts) b.life -= dt;
    if (this.bolts.length) this.bolts = this.bolts.filter((b) => b.life > 0);
    for (const p of this._coreTrail) p.life -= dt;
    if (this._coreTrail.length) this._coreTrail = this._coreTrail.filter((p) => p.life > 0);
    for (const [id, v] of this._brickHit) {
      const nv = v - dt;
      if (nv <= 0) this._brickHit.delete(id);
      else this._brickHit.set(id, nv);
    }
  }

  // -------------------------------------------------------------------------
  // Background + attract mode
  // -------------------------------------------------------------------------
  _drawBackground(ctx, t, overdriveOn) {
    const W = this.W;
    const H = this.H;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, overdriveOn ? '#1a0a30' : '#060919');
    g.addColorStop(0.45, overdriveOn ? '#280e3e' : '#0b0d27');
    g.addColorStop(1, overdriveOn ? '#12071f' : '#04050f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Soft colour clouds that drift slowly
    const cloud = (x, y, r, color, a) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, rgba(color, a));
      rg.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    cloud(W * (0.16 + 0.05 * Math.sin(t * 0.13)), H * (0.16 + 0.03 * Math.cos(t * 0.17)), 260, '#3b7fff', 0.13);
    cloud(W * (0.94 + 0.04 * Math.cos(t * 0.11)), H * (0.42 + 0.04 * Math.sin(t * 0.19)), 290, '#ff3fd0', overdriveOn ? 0.21 : 0.1);
    cloud(W * (0.45 + 0.06 * Math.sin(t * 0.09 + 1.3)), H * (0.95 + 0.02 * Math.cos(t * 0.14)), 340, '#6a4bff', 0.14);
    if (overdriveOn) {
      cloud(W * (0.5 + 0.08 * Math.sin(t * 0.3)), H * 0.56, 300, '#ff7a3d', 0.14);
      cloud(W * 0.1, H * 0.75, 230, '#ff2f7d', 0.13);
    }

    // Aurora ribbons
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(W * (0.2 + i * 0.3), H * 0.34);
      ctx.rotate(-0.52 + i * 0.14 + Math.sin(t * 0.2 + i) * 0.05);
      const ag = ctx.createLinearGradient(-260, 0, 260, 0);
      const c = i === 0 ? '80,200,255' : i === 1 ? '255,90,210' : '120,110,255';
      ag.addColorStop(0, `rgba(${c},0)`);
      ag.addColorStop(0.5, `rgba(${c},${(overdriveOn ? 0.085 : 0.05) + 0.02 * Math.sin(t * 0.7 + i * 2)})`);
      ag.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = ag;
      ctx.fillRect(-260, -46 - i * 8, 520, 92 + i * 16);
      ctx.restore();
    }
    ctx.restore();

    // Stars (deterministic seeds, drifting slowly)
    ctx.save();
    for (let i = 0; i < 76; i++) {
      const fx = (i * 0.61803398875) % 1;
      const speed = 0.006 + ((i * 7) % 10) * 0.0014;
      const baseY = (i * 0.38196601125) % 1;
      const y = ((baseY + t * speed) % 1) * H;
      const x = fx * W;
      const size = 0.55 + ((i * 13) % 7) * 0.17;
      const tw = 0.35 + 0.5 * Math.abs(Math.sin(t * (0.6 + (i % 5) * 0.17) + i));
      const col = i % 4 === 0 ? '140,230,255' : i % 7 === 0 ? '255,150,230' : '255,255,255';
      if (i % 13 === 0) {
        ctx.strokeStyle = `rgba(${col},${tw * 0.55})`;
        ctx.lineWidth = 0.8;
        const fl = 3 + tw * 3;
        ctx.beginPath();
        ctx.moveTo(x - fl, y);
        ctx.lineTo(x + fl, y);
        ctx.moveTo(x, y - fl);
        ctx.lineTo(x, y + fl);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${col},${i % 4 !== 0 && i % 7 !== 0 ? tw * 0.75 : tw})`;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this._drawComets(ctx, t);
    if (overdriveOn) this._drawRisingEmbers(ctx, t, 1);

    // Synthwave floor grid
    const horizon = H * 0.64;
    ctx.save();
    ctx.lineWidth = 1;
    const vx = W / 2;
    for (let i = -5; i <= 13; i++) {
      const bx = i * (W / 8);
      const grad = ctx.createLinearGradient(0, horizon, 0, H);
      grad.addColorStop(0, 'rgba(110,160,255,0)');
      grad.addColorStop(0.3, 'rgba(110,160,255,0.07)');
      grad.addColorStop(1, 'rgba(110,160,255,0.015)');
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(vx + (bx - vx) * 0.24, horizon);
      ctx.lineTo(bx, H);
      ctx.stroke();
    }
    const phase = (t * 0.07) % 1;
    for (let k = 0; k < 9; k++) {
      const p = (k + phase) / 9;
      const y = horizon + Math.pow(p, 2.05) * (H - horizon);
      ctx.strokeStyle = `rgba(120,170,255,${0.02 + p * 0.085})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    const hg = ctx.createLinearGradient(0, 0, W, 0);
    hg.addColorStop(0, 'rgba(110,200,255,0)');
    hg.addColorStop(0.5, overdriveOn ? 'rgba(255,170,150,0.28)' : 'rgba(140,220,255,0.18)');
    hg.addColorStop(1, 'rgba(110,200,255,0)');
    ctx.strokeStyle = hg;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(W, horizon);
    ctx.stroke();
    ctx.restore();
    const hglow = ctx.createRadialGradient(W / 2, horizon, 0, W / 2, horizon, 200);
    hglow.addColorStop(0, overdriveOn ? 'rgba(255,130,110,0.16)' : 'rgba(110,190,255,0.11)');
    hglow.addColorStop(1, 'rgba(110,190,255,0)');
    ctx.fillStyle = hglow;
    ctx.fillRect(0, horizon - 200, W, 200);
  }

  /** Occasional shooting stars streaking across the upper sky. */
  _drawComets(ctx, t) {
    const W = this.W;
    const H = this.H;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const period = 5.5 + i * 2.3;
      const off = i * 1.9;
      const cyc = (t + off) % period;
      if (cyc > 1.05) continue;
      const k = cyc / 1.05;
      const seed = Math.floor((t + off) / period) + i * 17;
      const x0 = W * (0.1 + 0.8 * scatter(seed * 3.1 + 1));
      const y0 = H * (0.03 + 0.34 * scatter(seed * 5.7 + 2));
      const ang = 0.55 + scatter(seed * 2.3) * 0.5;
      const dist = 150 + 110 * scatter(seed * 7.9);
      const x = x0 + Math.cos(ang) * dist * k;
      const y = y0 + Math.sin(ang) * dist * k;
      const tx = x - Math.cos(ang) * (34 + 64 * k);
      const ty = y - Math.sin(ang) * (34 + 64 * k);
      const a = Math.sin(Math.PI * k) * 0.85;
      const g = ctx.createLinearGradient(tx, ty, x, y);
      g.addColorStop(0, 'rgba(140,220,255,0)');
      g.addColorStop(1, `rgba(235,250,255,${a})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      const hgd = ctx.createRadialGradient(x, y, 0, x, y, 9);
      hgd.addColorStop(0, `rgba(255,255,255,${a})`);
      hgd.addColorStop(1, 'rgba(120,210,255,0)');
      ctx.fillStyle = hgd;
      ctx.fillRect(x - 9, y - 9, 18, 18);
    }
    ctx.restore();
  }

  /** Lazy glowing embers drifting up the field while Overdrive burns. */
  _drawRisingEmbers(ctx, t, amount) {
    const W = this.W;
    const H = this.H;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 28; i++) {
      const speed = 60 + scatter(i * 3.3) * 90;
      const x = (scatter(i * 1.7) * W + Math.sin(t * (0.6 + scatter(i) * 0.8) + i) * 22 + W) % W;
      const y = H - (((t * speed + scatter(i * 9.1) * H) % (H + 40)) - 20);
      const size = 1.2 + scatter(i * 5.3) * 1.8;
      const a = (0.3 + 0.5 * scatter(i * 2.9)) * amount;
      ctx.fillStyle = i % 3 === 0 ? `rgba(255,120,200,${a})` : `rgba(255,170,90,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawAttract(ctx, t, dt) {
    const W = this.W;
    const H = this.H;
    // Decorative dormant bricks
    for (const b of this.attractBricks) {
      const col = b.type === 'crystal' ? '#52ecff' : BRICK_PALETTE[(b.row + 1) % BRICK_PALETTE.length];
      ctx.save();
      ctx.globalAlpha = 0.3 + 0.08 * Math.sin(t * 1.6 + b.col * 0.6 + b.row);
      roundRect(ctx, b.x, b.y, b.w, b.h, 5);
      const bg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      bg.addColorStop(0, rgba(col, 0.95));
      bg.addColorStop(1, rgba(col, 0.22));
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = rgba(col, 0.8);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Floating demo orbs with simple wall reflection
    const top = this.fieldTop + 56;
    const bottom = H - 190;
    for (const b of this.attractBalls) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const target = 190;
      b.vx *= target / sp;
      b.vy *= target / sp;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < 34) { b.x = 34; b.vx = Math.abs(b.vx); }
      if (b.x > W - 34) { b.x = W - 34; b.vx = -Math.abs(b.vx); }
      if (b.y < top) { b.y = top; b.vy = Math.abs(b.vy); }
      if (b.y > bottom) { b.y = bottom; b.vy = -Math.abs(b.vy); }
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 22) b.trail.shift();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.attractBalls) {
      for (let i = 6; i < b.trail.length; i++) {
        const p = b.trail[i];
        const k = (i - 6) / (b.trail.length - 6);
        ctx.fillStyle = rgba(b.color, k * 0.22);
        ctx.beginPath();
        ctx.arc(p.x, p.y, b.r * (0.35 + k * 0.8), 0, Math.PI * 2);
        ctx.fill();
      }
      const halo = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 32);
      halo.addColorStop(0, rgba(b.color, 0.4));
      halo.addColorStop(1, rgba(b.color, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(b.x - 32, b.y - 32, 64, 64);
      const core = ctx.createRadialGradient(b.x - 2, b.y - 2, 0, b.x, b.y, b.r);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.55, b.color);
      core.addColorStop(1, rgba(b.color, 0.2));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Arena, bricks, boss
  // -------------------------------------------------------------------------
  _drawArena(ctx, game, t) {
    const W = this.W;
    const top = game.wallTop;
    const coreY = game.coreY;
    // Rails
    for (const side of [0, 1]) {
      const x = side === 0 ? 0.5 : W - 0.5;
      const g = ctx.createLinearGradient(0, top, 0, coreY + 40);
      g.addColorStop(0, 'rgba(100,210,255,0)');
      g.addColorStop(0.25, 'rgba(100,210,255,0.24)');
      g.addColorStop(0.75, 'rgba(140,120,255,0.14)');
      g.addColorStop(1, 'rgba(100,210,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, coreY + 40);
      ctx.stroke();
    }
    // Energy pulses running along the side rails
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [0, 1]) {
      const x = side === 0 ? 1.2 : W - 1.2;
      const span = coreY + 20 - top;
      const py = top + ((t * (0.22 + side * 0.06) + side * 0.5) % 1) * span;
      const pg = ctx.createLinearGradient(0, py - 44, 0, py + 6);
      pg.addColorStop(0, 'rgba(120,230,255,0)');
      pg.addColorStop(1, side === 0 ? 'rgba(120,230,255,0.55)' : 'rgba(255,130,220,0.55)');
      ctx.fillStyle = pg;
      ctx.fillRect(x - 1.3, py - 44, 2.6, 50);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(x, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Top rail with a scanning charge pulse
    const tg = ctx.createLinearGradient(0, 0, W, 0);
    tg.addColorStop(0, 'rgba(120,220,255,0)');
    tg.addColorStop(0.2, 'rgba(120,220,255,0.34)');
    tg.addColorStop(0.8, 'rgba(120,220,255,0.34)');
    tg.addColorStop(1, 'rgba(120,220,255,0)');
    ctx.strokeStyle = tg;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -t * 26;
    ctx.beginPath();
    ctx.moveTo(8, top);
    ctx.lineTo(W - 8, top);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const scan = ((t * 0.16) % 1) * (W + 90) - 45;
    const sg = ctx.createLinearGradient(scan - 55, 0, scan + 55, 0);
    sg.addColorStop(0, 'rgba(140,235,255,0)');
    sg.addColorStop(0.5, 'rgba(200,248,255,0.85)');
    sg.addColorStop(1, 'rgba(140,235,255,0)');
    ctx.strokeStyle = sg;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(Math.max(8, scan - 55), top);
    ctx.lineTo(Math.min(W - 8, scan + 55), top);
    ctx.stroke();
    ctx.restore();
    // Corner ticks
    ctx.strokeStyle = 'rgba(150,230,255,0.5)';
    ctx.lineWidth = 2;
    for (const sx of [8, W - 8]) {
      const dir = sx === 8 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(sx, top);
      ctx.lineTo(sx + dir * 12, top);
      ctx.moveTo(sx, top);
      ctx.lineTo(sx, top + 9);
      ctx.stroke();
    }
    // Field dots
    ctx.fillStyle = 'rgba(140,180,255,0.055)';
    for (let y = top + 40; y < coreY - 40; y += 36) {
      for (let x = 24; x < W; x += 36) {
        ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }
    // Dock hint line above core (slow marching dashes)
    ctx.save();
    ctx.strokeStyle = 'rgba(120,200,255,0.17)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 10]);
    ctx.lineDashOffset = -t * 15;
    ctx.beginPath();
    ctx.moveTo(30, coreY - 38);
    ctx.lineTo(W - 30, coreY - 38);
    ctx.stroke();
    ctx.restore();
  }

  _drawBricks(ctx, game, t) {
    for (const b of game.bricks) {
      if (!b.alive) continue;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      // Staggered pop-in when a sector is built
      const delay = this._brickSpawn.get(b.id) ?? 0;
      const st = clamp((this._sectorTime - delay) / 0.36, 0, 1);
      // Hit recoil
      const hitK = clamp((this._brickHit.get(b.id) || 0) / 0.22, 0, 1);
      if (st >= 1 && hitK <= 0) {
        if (b.boss) this._drawBoss(ctx, b, game, t);
        else this._drawBrick(ctx, b, t, game.overdrive);
        continue;
      }
      ctx.save();
      if (st < 1) {
        const k = easeOutBack(st);
        ctx.globalAlpha = Math.min(1, st * 1.8);
        ctx.translate(cx, cy);
        ctx.scale(0.35 + 0.65 * k, 0.35 + 0.65 * k);
        ctx.translate(-cx, -cy);
      }
      if (hitK > 0) {
        const k = 1 + hitK * 0.09;
        ctx.translate(cx, cy);
        ctx.scale(k, k - hitK * 0.07);
        ctx.translate(-cx, -cy);
      }
      if (b.boss) this._drawBoss(ctx, b, game, t);
      else this._drawBrick(ctx, b, t, game.overdrive);
      ctx.restore();
    }
  }

  _drawBrick(ctx, b, t, overdrive) {
    const color = this.brickColor(b);
    const x = b.x;
    const y = b.y;
    const w = b.w;
    const h = b.h;
    const r = 5;
    // Cheap outer glow
    roundRect(ctx, x - 1.5, y - 1.5, w + 3, h + 3, r + 1.5);
    ctx.fillStyle = rgba(color, overdrive ? 0.22 : 0.12);
    ctx.fill();

    // Body
    const bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, mix(color, '#ffffff', 0.28));
    bg.addColorStop(0.45, color);
    bg.addColorStop(1, mix(color, '#050716', 0.5));
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = bg;
    ctx.fill();

    // Top bevel
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(x + 4, y + 2, w - 8, 1.6);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, y + h - 4, w, 4);
    // Inner corner highlights
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 16, y);
    ctx.lineTo(x, y + 16);
    ctx.closePath();
    ctx.fill();
    // Traveling diagonal shine
    const sweep = ((t * 42 + b.id * 57) % (w + 80)) - 40;
    const shx = x + sweep;
    const shg = ctx.createLinearGradient(shx - 16, 0, shx + 16, 0);
    shg.addColorStop(0, 'rgba(255,255,255,0)');
    shg.addColorStop(0.5, 'rgba(255,255,255,0.2)');
    shg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shg;
    ctx.beginPath();
    ctx.moveTo(shx - 20, y);
    ctx.lineTo(shx + 5, y);
    ctx.lineTo(shx - 11, y + h);
    ctx.lineTo(shx - 36, y + h);
    ctx.closePath();
    ctx.fill();

    if (b.type === 'armored') {
      ctx.strokeStyle = rgba('#12091c', 0.55);
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i < b.maxHp; i++) {
        ctx.beginPath();
        ctx.arc(x + w - 8 - i * 7, y + h - 6, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.type === 'crystal') {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(Math.sin(t * 1.8 + b.col) * 0.12);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      traceDiamond(ctx, 0, 0, 7.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,50,90,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -7.5);
      ctx.lineTo(0, 7.5);
      ctx.moveTo(-5.4, 0);
      ctx.lineTo(5.4, 0);
      ctx.stroke();
      ctx.restore();
      const shine = 0.5 + 0.5 * Math.sin(t * 4 + b.id);
      ctx.fillStyle = `rgba(255,255,255,${0.35 * shine})`;
      ctx.beginPath();
      ctx.arc(x + w - 10, y + 6, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.type === 'bomb') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5 + b.id);
      ctx.fillStyle = 'rgba(30,10,8,0.72)';
      ctx.beginPath();
      ctx.arc(x + w / 2 - 1, y + h / 2 + 1.5, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 + 3, y + h / 2 - 3.5);
      ctx.quadraticCurveTo(x + w / 2 + 8, y + h / 2 - 9, x + w / 2 + 11, y + h / 2 - 6);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,245,190,${0.5 + pulse * 0.5})`;
      ctx.beginPath();
      ctx.arc(x + w / 2 + 11.5, y + h / 2 - 6, 1.9 + pulse * 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.type === 'monolith') {
      // Reinforced steel plate with rivets and a hard diamond core.
      ctx.strokeStyle = 'rgba(8,12,30,0.62)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
      ctx.fillStyle = 'rgba(8,12,30,0.55)';
      for (const [rx, ry] of [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      traceDiamond(ctx, x + w / 2, y + h / 2, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,16,40,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y + h / 2 - 5);
      ctx.lineTo(x + w / 2, y + h / 2 + 5);
      ctx.stroke();
    } else if (b.type === 'turret') {
      // Little cannon with a hot targeting eye.
      const tp = 0.5 + 0.5 * Math.sin(t * 6 + b.id);
      ctx.fillStyle = 'rgba(22,6,22,0.78)';
      roundRect(ctx, x + w / 2 - 3.4, y + h / 2 + 1.2, 6.8, 8, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(22,6,22,0.62)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2 - 1.6, 4.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,240,200,${0.55 + 0.45 * tp})`;
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2 - 1.6, 2.4 + tp, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.type === 'reactor') {
      // Spinning containment cell.
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(t * 1.6 + b.id);
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 1.7;
      ctx.strokeRect(-5.2, -5.2, 10.4, 10.4);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Edge stroke
    roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r - 0.5);
    ctx.strokeStyle = rgba(color, 0.9);
    ctx.lineWidth = 1;
    ctx.stroke();

    if (b.flash > 0.01) {
      roundRect(ctx, x, y, w, h, r);
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.88, b.flash * 0.85)})`;
      ctx.fill();
    }

    // PYRE: burning bricks flicker and crackle until the fire dies out.
    if (b.burn > 0) {
      const fl = 0.5 + 0.5 * Math.sin(t * 22 + b.id * 1.7);
      roundRect(ctx, x, y, w, h, r);
      ctx.fillStyle = `rgba(255,${120 + Math.floor(fl * 70)},40,${0.22 + fl * 0.22})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,190,90,${0.55 + fl * 0.4})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = `rgba(255,230,150,${0.6 + fl * 0.35})`;
      traceBolt(ctx, x + w / 2, y - 1, 5);
      ctx.fill();
    }
  }

  _drawBoss(ctx, b, game, t) {
    const x = b.x;
    const y = b.y;
    const w = b.w;
    const h = b.h;
    const hpFrac = clamp(b.hp / b.maxHp, 0, 1);
    const phase2 = hpFrac <= 0.45;
    const pulse = 0.5 + 0.5 * Math.sin(t * (phase2 ? 8 : 4));
    const cx = x + w / 2;
    const cy = y + h / 2;

    // Rotating orbit ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * (phase2 ? 1.3 : 0.55));
    ctx.strokeStyle = rgba(phase2 ? '#ff5b7d' : '#ff8fb3', 0.55);
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 9]);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.64, h * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Body
    const bg = ctx.createLinearGradient(0, y, 0, y + h);
    bg.addColorStop(0, phase2 ? '#ff8a6b' : '#ff6f91');
    bg.addColorStop(0.42, phase2 ? '#d92a52' : '#b3245c');
    bg.addColorStop(1, '#3a0c33');
    roundRect(ctx, x, y, w, h, 11);
    ctx.save();
    ctx.shadowColor = 'rgba(255,70,120,0.65)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();

    // Panels
    ctx.save();
    roundRect(ctx, x, y, w, h, 11);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(x + 8, y + 4, w - 16, 2);
    ctx.strokeStyle = 'rgba(20,4,20,0.36)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 14, y + h);
    ctx.lineTo(x + 28, y + 8);
    ctx.moveTo(x + w - 14, y + h);
    ctx.lineTo(x + w - 28, y + 8);
    ctx.stroke();
    // Armour plates
    ctx.fillStyle = 'rgba(20,4,20,0.28)';
    roundRect(ctx, x + 8, y + 9, 16, h - 18, 4);
    ctx.fill();
    roundRect(ctx, x + w - 24, y + 9, 16, h - 18, 4);
    ctx.fill();

    // Core eye
    const eyeR = 10 + pulse * 2;
    const eg = ctx.createRadialGradient(cx, cy, 0, cx, cy, eyeR * 2.4);
    eg.addColorStop(0, `rgba(255,248,220,${0.95})`);
    eg.addColorStop(0.32, rgba(phase2 ? '#ffd166' : '#9ff8ff', 0.9 - pulse * 0.18));
    eg.addColorStop(1, rgba(phase2 ? '#ff4d6d' : '#ff4fd8', 0));
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(cx, cy, eyeR * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = phase2 ? '#ffe4c4' : '#f4fbff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.2 + pulse * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(30,5,30,0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 1.7 + pulse * 0.6, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Damage crack
    if (phase2) {
      ctx.strokeStyle = 'rgba(255,230,200,0.6)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 26, y + 6);
      ctx.lineTo(x + 36, y + 16);
      ctx.lineTo(x + 30, y + 23);
      ctx.lineTo(x + 38, y + 34);
      ctx.stroke();
    }
    ctx.restore();

    // Steel border
    roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 10.5);
    ctx.strokeStyle = phase2 ? 'rgba(255,220,180,0.9)' : 'rgba(255,190,215,0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (b.flash > 0.01) {
      roundRect(ctx, x, y, w, h, 11);
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, b.flash * 0.8)})`;
      ctx.fill();
    }

    // Health bar floating above
    const barW = w + 10;
    const barX = cx - barW / 2;
    const barY = y - 13;
    roundRect(ctx, barX, barY, barW, 6.5, 3.25);
    ctx.fillStyle = 'rgba(3,5,16,0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,160,190,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (hpFrac > 0.005) {
      roundRect(ctx, barX + 1.2, barY + 1.2, (barW - 2.4) * hpFrac, 4.1, 2.05);
      const hg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      hg.addColorStop(0, phase2 ? '#ff4d6d' : '#ff7aa2');
      hg.addColorStop(0.6, '#ffb35c');
      hg.addColorStop(1, '#ffe08a');
      ctx.fillStyle = hg;
      ctx.fill();
    }
    ctx.font = HUD_FONT(700, 9.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = phase2 ? '#ffbac8' : 'rgba(255,220,235,0.85)';
    const bossName = game.blueprint && game.blueprint.isBoss ? game.blueprint.name : 'BOSS';
    spacedText(ctx, `${bossName}  //  ${Math.ceil(hpFrac * 100)}%`, cx, barY - 5, 1.0, 'center');
  }

  // -------------------------------------------------------------------------
  // Pickups, hazards, core, aim, balls
  // -------------------------------------------------------------------------
  _drawPickups(ctx, game, t) {
    for (const p of game.pickups) {
      if (!p.alive) continue;
      const bob = Math.sin(p.t * 6 + p.id) * 2.4;
      const y = p.y + bob;
      const big = p.units >= 3;
      const r = big ? 8.4 : 6.3;
      const beat = 0.5 + 0.5 * Math.sin(p.t * 7 + p.id * 1.3);
      // halo
      const hr = (big ? 30 : 24) + beat * 3;
      const halo = ctx.createRadialGradient(p.x, y, 0, p.x, y, hr);
      halo.addColorStop(0, `rgba(110,240,255,${0.42 + beat * 0.14})`);
      halo.addColorStop(1, 'rgba(110,240,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(p.x - hr, y - hr, hr * 2, hr * 2);
      // expanding signal ring
      const rk = (p.t * 0.9 + p.id * 0.37) % 1;
      ctx.strokeStyle = `rgba(140,245,255,${(1 - rk) * 0.4})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(p.x, y, 12 + rk * 15, 0, Math.PI * 2);
      ctx.stroke();
      // trail
      ctx.fillStyle = 'rgba(110,240,255,0.2)';
      ctx.beginPath();
      ctx.moveTo(p.x - 3, y + 15);
      ctx.lineTo(p.x + 3, y + 15);
      ctx.lineTo(p.x, y - 2);
      ctx.closePath();
      ctx.fill();
      // gem
      ctx.save();
      ctx.translate(p.x, y);
      ctx.rotate(t * 1.8 + p.id * 0.7);
      ctx.save();
      ctx.shadowColor = 'rgba(110,240,255,0.9)';
      ctx.shadowBlur = 12;
      const gg = ctx.createLinearGradient(0, -r, 0, r);
      gg.addColorStop(0, '#ffffff');
      gg.addColorStop(0.35, '#9ff8ff');
      gg.addColorStop(1, '#2a8cff');
      traceDiamond(ctx, 0, 0, r);
      ctx.fillStyle = gg;
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(10,50,100,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.moveTo(-r * 0.7, 0);
      ctx.lineTo(r * 0.7, 0);
      ctx.stroke();
      ctx.restore();
      // orbiting sparkle
      const oa = t * 2.6 + p.id;
      const ox = p.x + Math.cos(oa) * (r + 7);
      const oy = y + Math.sin(oa) * (r + 5);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(ox, oy, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawHazards(ctx, game, t) {
    for (const hz of game.hazards) {
      if (!hz.alive) continue;
      const r = hz.r;
      const pulse = 0.5 + 0.5 * Math.sin(t * 10 + hz.t * 3);
      // tail
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const tail = ctx.createLinearGradient(0, hz.y - 30, 0, hz.y);
      tail.addColorStop(0, 'rgba(255,60,110,0)');
      tail.addColorStop(1, 'rgba(255,90,140,0.5)');
      ctx.fillStyle = tail;
      ctx.beginPath();
      ctx.moveTo(hz.x - r * 0.55, hz.y - 4);
      ctx.lineTo(hz.x + r * 0.55, hz.y - 4);
      ctx.lineTo(hz.x, hz.y - 34 - pulse * 8);
      ctx.closePath();
      ctx.fill();
      // halo
      const halo = ctx.createRadialGradient(hz.x, hz.y, 0, hz.x, hz.y, r * 3.1);
      halo.addColorStop(0, 'rgba(255,90,130,0.65)');
      halo.addColorStop(0.45, 'rgba(255,40,100,0.22)');
      halo.addColorStop(1, 'rgba(255,40,100,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(hz.x - r * 3.1, hz.y - r * 3.1, r * 6.2, r * 6.2);
      ctx.restore();
      // warning ring
      ctx.strokeStyle = `rgba(255,150,175,${0.35 + pulse * 0.35})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, r + 4.5 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
      // body
      const bg = ctx.createRadialGradient(hz.x - 2.5, hz.y - 2.5, 0, hz.x, hz.y, r);
      bg.addColorStop(0, '#fff4f6');
      bg.addColorStop(0.4, '#ff8aa8');
      bg.addColorStop(1, '#a3103f');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(hz.x - 2, hz.y - 2.4, 2, 0, Math.PI * 2);
      ctx.fill();
      // little spikes / corona
      ctx.strokeStyle = 'rgba(255,170,190,0.8)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) {
        const a = t * 2.4 + i * Math.PI / 3 + hz.t;
        ctx.beginPath();
        ctx.moveTo(hz.x + Math.cos(a) * (r + 1.5), hz.y + Math.sin(a) * (r + 1.5));
        ctx.lineTo(hz.x + Math.cos(a) * (r + 5 + pulse * 2), hz.y + Math.sin(a) * (r + 5 + pulse * 2));
        ctx.stroke();
      }
      // outward shock ripple
      const rk = (hz.t * 1.6 + hz.x * 0.013) % 1;
      ctx.strokeStyle = `rgba(255,110,150,${(1 - rk) * 0.5})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, r + 4 + rk * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _drawCore(ctx, game, t) {
    const core = getCore(game.coreId);
    const x = game.core.x;
    const y = game.coreY;
    const half = game.core.halfW;
    const top = y - 9;
    const h = 18;

    // Velocity, afterimage ribbon and thruster sparks
    if (this._lastCoreX === null) this._lastCoreX = x;
    const dx = x - this._lastCoreX;
    this._lastCoreX = x;
    const od = game.overdrive;
    if (Math.abs(dx) > 0.5) {
      this._coreTrail.push({ x, y, half, life: 0.24, maxLife: 0.24, dx, od });
      if (this._coreTrail.length > 16) this._coreTrail.shift();
      if (this.particles.length < 420 && Math.random() < Math.min(0.85, Math.abs(dx) * 0.24)) {
        const dir = dx > 0 ? -1 : 1;
        this.addParticle({
          x: x + dir * (half - 2), y: y - 5 + Math.random() * 12,
          vx: dir * (30 + Math.random() * 80), vy: -8 - Math.random() * 46,
          life: 0.28 + Math.random() * 0.2, maxLife: 0.48,
          size: 1.7 + Math.random() * 1.6,
          color: od ? (Math.random() < 0.5 ? '#ffb15c' : '#ff5fc8') : core.color,
          gravity: -30, drag: 0.94, shape: 'spark', rot: 0, vrot: 0,
        });
      }
    }
    if (this._coreTrail.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of this._coreTrail) {
        const k = clamp(p.life / p.maxLife, 0, 1);
        const tx = p.x - p.dx * (1 - k) * 3;
        const col = p.od ? '#ff9a5c' : core.color;
        const tg = ctx.createLinearGradient(tx - p.half, 0, tx + p.half, 0);
        tg.addColorStop(0, rgba(col, 0));
        tg.addColorStop(0.5, rgba(col, 0.34 * k * k));
        tg.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = tg;
        roundRect(ctx, tx - p.half, y - 2, p.half * 2, 13, 6.5);
        ctx.fill();
      }
      ctx.restore();
    }

    // Ground halo
    const pulseH = 1 + (od ? 0.08 * Math.sin(t * 9) : 0) + (game.docked ? 0.05 * Math.sin(t * 5) : 0);
    const haloR = (half * 1.5 + 28) * pulseH;
    const halo = ctx.createRadialGradient(x, y + 6, 0, x, y + 6, haloR);
    halo.addColorStop(0, rgba(core.color, od ? 0.4 : 0.22));
    halo.addColorStop(1, rgba(core.color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - haloR, y + 6 - haloR, haloR * 2, haloR * 2);

    // Invulnerability blink
    let alpha = 1;
    if (game.invuln > 0 && !game.overdrive && game.balls.length === 0) alpha = 0.55 + 0.45 * Math.abs(Math.sin(t * 26));
    else if (game.invuln > 0 && game.invuln < 1.2) alpha = 0.7 + 0.3 * Math.abs(Math.sin(t * 30));

    // Aegis shield arcs
    if (game.run && game.run.shields > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < game.run.shields; i++) {
        const wob = Math.sin(t * 5 + i * 1.7) * 1.8;
        const rr = 22 + i * 9 + wob;
        const sh = 0.55 + 0.25 * Math.sin(t * 4 + i);
        ctx.strokeStyle = `rgba(255,210,110,${sh * 0.45})`;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(x, y, rr, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,236,180,${sh + 0.15})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, rr, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        for (const ea of [Math.PI * 1.12, Math.PI * 1.88]) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          traceDiamond(ctx, x + Math.cos(ea) * rr, y + Math.sin(ea) * rr, 2.6);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    // Squash and stretch on contact
    const sq = this._coreSquash;
    if (sq > 0.01) {
      ctx.translate(x, y + 9);
      ctx.scale(1 + sq * 0.05, 1 - sq * 0.16);
      ctx.translate(-x, -(y + 9));
    }

    // Body
    const bodyGrad = ctx.createLinearGradient(0, top, 0, top + h);
    bodyGrad.addColorStop(0, mix(core.color, '#ffffff', 0.42));
    bodyGrad.addColorStop(0.35, core.color);
    bodyGrad.addColorStop(0.72, mix(core.color, core.accent, 0.65));
    bodyGrad.addColorStop(1, mix(core.accent, '#040510', 0.58));
    roundRect(ctx, x - half, top, half * 2, h, 8.5);
    ctx.save();
    ctx.shadowColor = rgba(core.color, 0.7);
    ctx.shadowBlur = game.overdrive ? 24 : 14;
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.restore();

    // Details clipped to body
    ctx.save();
    roundRect(ctx, x - half, top, half * 2, h, 8.5);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(x - half + 9, top + 2.5, half * 2 - 18, 1.7);
    ctx.fillStyle = 'rgba(4,6,20,0.32)';
    ctx.fillRect(x - half, top + h - 4, half * 2, 4);
    // diagonal speed sheen
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = -2; i < 6; i++) {
      const bx = x - half + i * 20 + ((t * 18) % 20);
      ctx.beginPath();
      ctx.moveTo(bx, top);
      ctx.lineTo(bx + 7, top);
      ctx.lineTo(bx - 5, top + h);
      ctx.lineTo(bx - 12, top + h);
      ctx.closePath();
      ctx.fill();
    }
    // centre emblem
    ctx.strokeStyle = 'rgba(6,10,30,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 10, top + 5.5);
    ctx.lineTo(x, top + 12);
    ctx.lineTo(x + 10, top + 5.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    traceDiamond(ctx, x, top + 8.5, 2.8);
    ctx.fill();
    ctx.restore();

    // Outline
    roundRect(ctx, x - half + 0.6, top + 0.6, half * 2 - 1.2, h - 1.2, 8);
    ctx.strokeStyle = 'rgba(255,255,255,0.86)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Wing tips
    ctx.fillStyle = rgba(core.accent, 0.9);
    for (const side of [-1, 1]) {
      const flare = (od ? 2.5 : 0) * (0.6 + 0.4 * Math.sin(t * 16 + side));
      ctx.beginPath();
      ctx.moveTo(x + side * (half - 1), top + 4);
      ctx.lineTo(x + side * (half + 7 + flare), y);
      ctx.lineTo(x + side * (half - 1), top + h - 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();

    // Docked orb
    if (game.state === 'playing' && game.docked) {
      const oy = y - 17 - Math.sin(t * 5) * 1.6;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const dh = ctx.createRadialGradient(x, oy, 0, x, oy, 28);
      dh.addColorStop(0, rgba(core.color, 0.6));
      dh.addColorStop(1, rgba(core.color, 0));
      ctx.fillStyle = dh;
      ctx.fillRect(x - 28, oy - 28, 56, 56);
      // orbiting launch ring + satellites
      const spin = t * 2.4;
      ctx.strokeStyle = rgba(core.color, 0.5);
      ctx.lineWidth = 1.3;
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = -t * 22;
      ctx.beginPath();
      ctx.ellipse(x, oy, 16, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 2; i++) {
        const a = spin + i * Math.PI;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 16, oy + Math.sin(a) * 6.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      const og = ctx.createRadialGradient(x - 2, oy - 2, 0, x, oy, 6.8);
      og.addColorStop(0, '#ffffff');
      og.addColorStop(0.55, core.color);
      og.addColorStop(1, mix(core.color, '#1a1a50', 0.4));
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(x, oy, 6.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Overdrive aura + flame licks around the core
    if (od) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2; i++) {
        const k = 1 + i * 0.35;
        ctx.strokeStyle = i === 0
          ? `rgba(255,180,110,${0.4 + 0.25 * Math.sin(t * 9)})`
          : `rgba(255,95,200,${0.28 + 0.2 * Math.cos(t * 11)})`;
        ctx.lineWidth = 2 - i * 0.5;
        ctx.beginPath();
        ctx.ellipse(x, y + 3, (half + 16) * k + Math.sin(t * 7 + i) * 3, 13 + i * 5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // flame tongues
      for (let i = 0; i < 5; i++) {
        const fx = x - half * 0.7 + (i / 4) * half * 1.4;
        const fh = 10 + 9 * Math.abs(Math.sin(t * 13 + i * 1.9)) + ((this._ambient * 60 + i * 7) % 9);
        const fg = ctx.createLinearGradient(0, y - 8, 0, y - 8 - fh);
        fg.addColorStop(0, 'rgba(255,190,90,0.65)');
        fg.addColorStop(1, 'rgba(255,80,200,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fx - 5, y - 7);
        ctx.quadraticCurveTo(fx - 1, y - 8 - fh * 0.6, fx + Math.sin(t * 18 + i) * 2, y - 8 - fh);
        ctx.quadraticCurveTo(fx + 2, y - 8 - fh * 0.5, fx + 5, y - 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawAim(ctx, game, t) {
    const core = getCore(game.coreId);
    let px = game.core.x;
    let py = game.coreY - 16;
    let dx = Math.cos(game.aimAngle);
    let dy = Math.sin(game.aimAngle);
    const r = 5.5;
    const W = this.W;
    const top = game.wallTop + r;
    const pts = [{ x: px, y: py }];
    let hitPoint = null;
    let total = 0;
    for (let bounce = 0; bounce < 4; bounce++) {
      let tWall = Infinity;
      let wallAxis = null;
      if (dx < -1e-5) { const tw = (r - px) / dx; if (tw > 0 && tw < tWall) { tWall = tw; wallAxis = 'x'; } }
      if (dx > 1e-5) { const tw = (W - r - px) / dx; if (tw > 0 && tw < tWall) { tWall = tw; wallAxis = 'x'; } }
      if (dy < -1e-5) { const tw = (top - py) / dy; if (tw > 0 && tw < tWall) { tWall = tw; wallAxis = 'y'; } }
      if (!Number.isFinite(tWall)) break;

      // Find the nearest brick along this segment (ray vs expanded AABB)
      let tHit = tWall;
      let hitBrick = null;
      for (const b of game.bricks) {
        if (!b.alive) continue;
        const minX = b.x - r;
        const maxX = b.x + b.w + r;
        const minY = b.y - r;
        const maxY = b.y + b.h + r;
        let tmin = 0;
        let tmax = tHit;
        if (Math.abs(dx) > 1e-7) {
          let t1 = (minX - px) / dx;
          let t2 = (maxX - px) / dx;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
        } else if (px < minX || px > maxX) continue;
        if (Math.abs(dy) > 1e-7) {
          let t1 = (minY - py) / dy;
          let t2 = (maxY - py) / dy;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
        } else if (py < minY || py > maxY) continue;
        if (tmax >= tmin && tmin > 0.02 && tmin < tHit) {
          tHit = tmin;
          hitBrick = b;
        }
      }

      const end = { x: px + dx * tHit, y: py + dy * tHit };
      pts.push(end);
      total += tHit;
      if (hitBrick) {
        hitPoint = end;
        break;
      }
      if (total > 1400) break;
      // Reflect at the wall
      px = end.x;
      py = end.y;
      if (wallAxis === 'x') dx = -dx; else dy = -dy;
    }

    const active = this.aiming;
    const baseAlpha = active ? 0.95 : 0.52;
    ctx.save();
    // Soft underlay
    ctx.strokeStyle = rgba(core.color, active ? 0.2 : 0.08);
    ctx.lineWidth = active ? 5 : 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    // Dotted bright thread
    ctx.strokeStyle = rgba(core.color, baseAlpha);
    ctx.lineWidth = active ? 2.6 : 1.8;
    ctx.lineCap = 'round';
    ctx.setLineDash([0.5, 8.2]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Bounce markers
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.strokeStyle = rgba(core.color, 0.7);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (hitPoint) {
      const pulse = 0.7 + 0.3 * Math.sin(t * 10);
      ctx.strokeStyle = active ? '#ffffff' : rgba(core.color, 0.9);
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(hitPoint.x, hitPoint.y, active ? 8 : 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(hitPoint.x - 11, hitPoint.y);
      ctx.lineTo(hitPoint.x - 5, hitPoint.y);
      ctx.moveTo(hitPoint.x + 5, hitPoint.y);
      ctx.lineTo(hitPoint.x + 11, hitPoint.y);
      ctx.moveTo(hitPoint.x, hitPoint.y - 11);
      ctx.lineTo(hitPoint.x, hitPoint.y - 5);
      ctx.moveTo(hitPoint.x, hitPoint.y + 5);
      ctx.lineTo(hitPoint.x, hitPoint.y + 11);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBalls(ctx, game, t, dt) {
    const core = getCore(game.coreId);
    const aliveIds = new Set();
    for (const ball of game.balls) {
      if (ball.lost) continue;
      aliveIds.add(ball.id);
      let trail = this.ballTrails.get(ball.id);
      if (!trail) { trail = []; this.ballTrails.set(ball.id, trail); }
      // Interpolate so the trail stays smooth at any frame rate.
      const prev = trail[trail.length - 1];
      if (prev) {
        const dx = ball.x - prev.x;
        const dy = ball.y - prev.y;
        const dist = Math.hypot(dx, dy);
        const steps = Math.max(1, Math.min(8, Math.ceil(dist / 2.6)));
        for (let s = 1; s <= steps; s++) trail.push({ x: prev.x + (dx * s) / steps, y: prev.y + (dy * s) / steps });
      } else {
        trail.push({ x: ball.x, y: ball.y });
      }
      const maxLen = game.overdrive ? 46 : 24;
      while (trail.length > maxLen) trail.shift();

      const c1 = game.overdrive ? '#ffd28a' : core.color;
      const c2 = game.overdrive ? '#ff4fd8' : core.accent;
      const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
      const spK = clamp((speed - 240) / 320, 0, 1);
      const lenK = trail.length / maxLen;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Comet ribbon: wide soft pass, then a bright core pass
      if (trail.length > 2) {
        ctx.globalAlpha = game.overdrive ? 0.38 : 0.26;
        this._traceRibbon(ctx, trail, ball.r * (2.4 + spK * 0.8), lenK, c2, c1);
        ctx.globalAlpha = 0.95;
        this._traceRibbon(ctx, trail, ball.r * 0.95, lenK, c2, c1);
      }
      // Loose sparks shed by the orb
      if (this.particles.length < 430 && Math.random() < (game.overdrive ? 0.8 : 0.34)) {
        const a = Math.random() * Math.PI * 2;
        this.addParticle({
          x: ball.x + Math.cos(a) * 3, y: ball.y + Math.sin(a) * 3,
          vx: -(ball.vx || 0) * 0.12 + (Math.random() - 0.5) * 44,
          vy: -(ball.vy || 0) * 0.12 + (Math.random() - 0.5) * 44,
          life: 0.28 + Math.random() * 0.22, maxLife: 0.5,
          size: 1.4 + Math.random() * 1.5,
          color: Math.random() < 0.45 ? '#ffffff' : game.overdrive ? '#ffb15c' : c1,
          gravity: 0, drag: 0.92, shape: Math.random() < 0.5 ? 'spark' : 'orb', rot: a, vrot: 0,
        });
      }
      // Pulsing halo
      const hr = (game.overdrive ? 42 : 30) + Math.sin(t * 11 + ball.id) * 3;
      const halo = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, hr);
      halo.addColorStop(0, rgba(c1, game.overdrive ? 0.62 : 0.46));
      halo.addColorStop(0.42, rgba(c2, 0.2));
      halo.addColorStop(1, rgba(c2, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(ball.x - hr, ball.y - hr, hr * 2, hr * 2);
      // Speed rays on fast orbs
      if (spK > 0.2 && speed > 1) {
        const ang = Math.atan2(ball.vy, ball.vx);
        ctx.strokeStyle = rgba(c1, 0.38 * spK);
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        for (const off of [-0.5, 0, 0.5]) {
          const oa = ang + Math.PI + off * 0.45;
          ctx.beginPath();
          ctx.moveTo(ball.x + Math.cos(oa) * (ball.r + 4), ball.y + Math.sin(oa) * (ball.r + 4));
          ctx.lineTo(ball.x + Math.cos(oa) * (ball.r + 12 + spK * 16), ball.y + Math.sin(oa) * (ball.r + 12 + spK * 16));
          ctx.stroke();
        }
      }
      ctx.restore();

      // Orb body, stretched slightly along its travel direction
      const ang = speed > 1 ? Math.atan2(ball.vy, ball.vx) : 0;
      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(ang);
      ctx.scale(1 + spK * 0.13, 1 - spK * 0.07);
      const bg = ctx.createRadialGradient(-2.2, -2.4, 0, 0, 0, ball.r + 1);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.45, game.overdrive ? '#ffe2a8' : mix(c1, '#ffffff', 0.35));
      bg.addColorStop(0.86, c1);
      bg.addColorStop(1, c2);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, ball.r - 1.3, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
      // Specular dot + twinkling star glint
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(ball.x - 1.8, ball.y - 2, 1.4 + spK * 0.5, 0, Math.PI * 2);
      ctx.fill();
      const gl = 0.5 + 0.5 * Math.sin(t * 9 + ball.id * 2.1);
      if (gl > 0.55) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(ball.x, ball.y);
        ctx.rotate(t * 2 + ball.id);
        const gr = ball.r + 4 + gl * 5;
        ctx.strokeStyle = `rgba(255,255,255,${(gl - 0.55) * 1.2})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-gr, 0);
        ctx.lineTo(gr, 0);
        ctx.moveTo(0, -gr);
        ctx.lineTo(0, gr);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (const id of [...this.ballTrails.keys()]) {
      if (!aliveIds.has(id)) this.ballTrails.delete(id);
    }
  }

  /** Filled tapered ribbon behind a ball, brightest at the head. */
  _traceRibbon(ctx, pts, r, lenK, c2, c1) {
    const n = pts.length;
    if (n < 2) return;
    const left = [];
    const right = [];
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const w = r * (0.1 + 0.9 * Math.pow(k, 0.72)) * (0.55 + 0.45 * lenK);
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x;
      let ty = b.y - a.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const nx = -ty;
      const ny = tx;
      left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
      right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
    }
    const grad = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[n - 1].x, pts[n - 1].y);
    grad.addColorStop(0, rgba(c2, 0));
    grad.addColorStop(0.55, rgba(c2, 0.42));
    grad.addColorStop(1, rgba(c1, 0.9));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fill();
  }

  // -------------------------------------------------------------------------
  // FX drawing
  // -------------------------------------------------------------------------
  _drawParticles(ctx) {
    if (!this.particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = Math.min(1, Math.pow(a, 0.8) * 1.15);
      if (p.shape === 'orb') {
        // Soft fireball / ember bloom
        const r = p.size * (0.9 + (1 - a) * 2.4);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, rgba(p.color, 0.85));
        g.addColorStop(0.4, rgba(p.color, 0.35));
        g.addColorStop(1, rgba(p.color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        continue;
      }
      const size = p.size * (0.4 + a * 0.8);
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') {
        const sp = Math.hypot(p.vx, p.vy);
        const stretch = 1 + Math.min(3.2, sp / 280);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-size * 1.6 * stretch, -size * 0.32, size * 3.2 * stretch, size * 0.64);
        ctx.restore();
      } else if (p.shape === 'ray') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const len = (p.len || 18) * (0.35 + a * 0.95);
        ctx.fillRect(0, -size * 0.5, len, size);
        ctx.restore();
      } else if (p.shape === 'ember') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  _drawDebris(ctx) {
    if (!this.debris.length) return;
    ctx.save();
    for (const d of this.debris) {
      const a = clamp(d.life / d.maxLife, 0, 1);
      const s = d.size * (0.45 + a * 0.65);
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.globalAlpha = Math.min(1, a * 1.5);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      for (let i = 0; i < d.sides; i++) {
        const ang = (i / d.sides) * Math.PI * 2;
        const rr = s * (i % 2 === 0 ? 0.64 : 0.5);
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, -s * 0.22);
      ctx.lineTo(s * 0.26, -s * 0.32);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawRings(ctx, t) {
    if (!this.rings.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of this.rings) {
      if (r.delay > 0) continue;
      const k = 1 - clamp(r.life / r.maxLife, 0, 1);
      const eased = r.ease === 'quint' ? easeOutQuint(k) : easeOutCubic(k);
      const rad = Math.max(1, r.maxR * eased);
      const fade = (1 - k) * (1 - k * 0.35);
      if (r.fill) {
        const fg = ctx.createRadialGradient(r.x, r.y, rad * 0.2, r.x, r.y, Math.max(1, rad));
        fg.addColorStop(0, rgba(r.color, 0.34 * fade));
        fg.addColorStop(0.75, rgba(r.color, 0.14 * fade));
        fg.addColorStop(1, rgba(r.color, 0));
        ctx.globalAlpha = 1;
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(r.x, r.y, Math.max(1, rad), 0, Math.PI * 2);
        ctx.fill();
      }
      const lw = Math.max(0.6, r.width * (1 - k * 0.7));
      // soft outer glow
      ctx.globalAlpha = fade * 0.38;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = lw * 2.6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      // crisp bright edge
      ctx.globalAlpha = fade;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      // white-hot leading edge for the first half of the wave
      if (k < 0.45) {
        ctx.globalAlpha = (0.45 - k) * 1.6;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = lw * 0.45;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawBolts(ctx, t) {
    if (!this.bolts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let idx = 0;
    for (const b of this.bolts) {
      idx += 1;
      const a = clamp(b.life / b.maxLife, 0, 1);
      const flick = 0.72 + 0.28 * Math.abs(Math.sin(t * 70 + idx * 1.7));
      const trace = (pts) => {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      };
      for (const br of b.branches || []) {
        ctx.globalAlpha = a * 0.55 * flick;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2;
        trace(br);
      }
      ctx.globalAlpha = a * 0.3 * flick;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 9;
      trace(b.pts);
      ctx.globalAlpha = a * flick;
      ctx.lineWidth = 4;
      trace(b.pts);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.7;
      trace(b.pts);
    }
    ctx.restore();
  }

  _drawTexts(ctx) {
    if (!this.texts.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const tx of this.texts) {
      const frac = clamp(tx.life / tx.maxLife, 0, 1);
      const age = tx.maxLife - tx.life;
      const pop = age < 0.18 ? 1 + (1 - easeOutCubic(age / 0.18)) * 0.95 : 1;
      const alpha = Math.min(1, frac / 0.35);
      const size = Math.round(tx.size * pop);
      ctx.globalAlpha = alpha;
      ctx.font = `${tx.weight} ${size}px ${tx.font}`;
      ctx.lineWidth = Math.max(3, size * 0.2);
      ctx.strokeStyle = 'rgba(4,6,18,0.78)';
      ctx.strokeText(tx.text, tx.x, tx.y);
      if (size >= 20) {
        ctx.save();
        ctx.shadowColor = tx.color;
        ctx.shadowBlur = 14;
        ctx.fillStyle = tx.color;
        ctx.fillText(tx.text, tx.x, tx.y);
        ctx.restore();
      }
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.restore();
  }

  _drawVignette(ctx, overdriveOn, game, t) {
    const W = this.W;
    const H = this.H;
    const topG = ctx.createLinearGradient(0, 0, 0, this.safeTop + 92);
    topG.addColorStop(0, 'rgba(3,5,16,0.82)');
    topG.addColorStop(0.72, 'rgba(3,5,16,0.5)');
    topG.addColorStop(1, 'rgba(3,5,16,0)');
    ctx.fillStyle = topG;
    ctx.fillRect(0, 0, W, this.safeTop + 92);
    const botG = ctx.createLinearGradient(0, H - 180, 0, H);
    botG.addColorStop(0, 'rgba(3,5,16,0)');
    botG.addColorStop(1, 'rgba(3,5,16,0.78)');
    ctx.fillStyle = botG;
    ctx.fillRect(0, H - 180, W, 180);
    // Combo heat: warm light creeps in from the sides as the chain climbs
    if (this.heat > 0.03) {
      const hp = this.heat * (0.75 + 0.25 * Math.sin(t * 6));
      const lg = ctx.createLinearGradient(0, 0, 30, 0);
      lg.addColorStop(0, `rgba(255,120,80,${0.18 * hp})`);
      lg.addColorStop(1, 'rgba(255,120,80,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, 30, H);
      const rg = ctx.createLinearGradient(W, 0, W - 30, 0);
      rg.addColorStop(0, `rgba(255,90,200,${0.18 * hp})`);
      rg.addColorStop(1, 'rgba(255,90,200,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(W - 30, 0, 30, H);
    }
    // Last-heart warning pulse
    if (game && game.run && game.run.hearts === 1 && game.state === 'playing' && !overdriveOn) {
      const dk = 0.09 + 0.09 * (0.5 + 0.5 * Math.sin(t * 5.5));
      const edge = ctx.createLinearGradient(0, H - 190, 0, H);
      edge.addColorStop(0, 'rgba(255,40,80,0)');
      edge.addColorStop(1, `rgba(255,40,80,${dk})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, H - 190, W, 190);
      const topE = ctx.createLinearGradient(0, 0, 0, 110);
      topE.addColorStop(0, `rgba(255,40,80,${dk * 0.8})`);
      topE.addColorStop(1, 'rgba(255,40,80,0)');
      ctx.fillStyle = topE;
      ctx.fillRect(0, 0, W, 110);
    }
    if (overdriveOn) {
      const od = ctx.createLinearGradient(0, 0, 0, H);
      od.addColorStop(0, 'rgba(255,80,110,0.08)');
      od.addColorStop(0.5, 'rgba(255,120,60,0.03)');
      od.addColorStop(1, 'rgba(255,60,150,0.1)');
      ctx.fillStyle = od;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /** Red edge flash when the core takes damage. */
  _drawHurt(ctx, t) {
    if (this.hurt <= 0.01) return;
    const W = this.W;
    const H = this.H;
    const a = clamp(this.hurt, 0, 1);
    const g = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.2, W / 2, H * 0.52, H * 0.72);
    g.addColorStop(0, 'rgba(255,30,70,0)');
    g.addColorStop(0.62, `rgba(255,30,70,${0.2 * a})`);
    g.addColorStop(1, `rgba(255,30,70,${0.62 * a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  _drawOverdriveEdges(ctx, game, t) {
    if (!game.overdrive) return;
    const W = this.W;
    const H = this.H;
    const pulse = 0.55 + 0.45 * Math.sin(t * 8);
    for (const side of [0, 1]) {
      const g = ctx.createLinearGradient(side === 0 ? 0 : W, 0, side === 0 ? 26 : W - 26, 0);
      g.addColorStop(0, `rgba(255,100,80,${0.22 * pulse})`);
      g.addColorStop(1, 'rgba(255,100,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(side === 0 ? 0 : W - 26, this.safeTop + 70, 26, H - this.safeTop - 70 - this.safeBottom);
    }
    // Energy dashes racing up both edges
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [0, 1]) {
      for (let i = 0; i < 5; i++) {
        const p = (t * 0.55 + i * 0.21 + side * 0.4) % 1;
        const y = H - p * (H - this.safeTop - 80);
        const a = Math.sin(Math.PI * p) * 0.5 * pulse;
        const grd = ctx.createLinearGradient(side === 0 ? 0 : W, y, side === 0 ? 22 : W - 22, y);
        grd.addColorStop(0, `rgba(255,160,100,${a})`);
        grd.addColorStop(1, 'rgba(255,100,120,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(side === 0 ? 0 : W - 22, y - 14, 22, 28);
      }
    }
    ctx.restore();
  }

  _drawFlash(ctx) {
    if (this.flash > 0.004) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.8, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.W, this.H);
      ctx.restore();
    }
  }

  _drawBanner(ctx, dt) {
    const b = this.banner;
    if (!b) return;
    const W = this.W;
    const inK = easeOutCubic(clamp(b.time / 0.3, 0, 1));
    const outK = clamp((b.duration - b.time) / 0.3, 0, 1);
    const alpha = Math.min(inK, outK);
    const cy = this.H * 0.4 + (1 - inK) * 18;
    const danger = b.style === 'danger';
    ctx.save();
    ctx.globalAlpha = alpha;

    // Energy lines and soft rays bursting from the centre
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const burstK = clamp(b.time / 0.5, 0, 1);
    const lineW = W * (0.3 + 0.58 * easeOutCubic(burstK));
    const lg = ctx.createLinearGradient(W / 2 - lineW, 0, W / 2 + lineW, 0);
    lg.addColorStop(0, rgba(b.color, 0));
    lg.addColorStop(0.5, rgba(b.color, 0.55 * (1 - burstK)));
    lg.addColorStop(1, rgba(b.color, 0));
    ctx.strokeStyle = lg;
    ctx.lineWidth = 1.8;
    for (const yy of [cy - 36, cy + 36]) {
      ctx.beginPath();
      ctx.moveTo(W / 2 - lineW, yy);
      ctx.lineTo(W / 2 + lineW, yy);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const rx = W / 2 + Math.sin(i * 2.1 + b.time * 1.6) * W * 0.34;
      const rw = 34 + i * 9;
      const rg = ctx.createLinearGradient(rx - rw, 0, rx + rw, 0);
      rg.addColorStop(0, rgba(b.color, 0));
      rg.addColorStop(0.5, rgba(b.color, 0.085 * (1 - burstK * 0.6)));
      rg.addColorStop(1, rgba(b.color, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(rx - rw, cy - 46, rw * 2, 92);
    }
    ctx.restore();

    // Backing slash
    const w = W * (0.5 + 0.36 * inK);
    const grad = ctx.createLinearGradient(W / 2 - w / 2, 0, W / 2 + w / 2, 0);
    grad.addColorStop(0, 'rgba(5,7,20,0)');
    grad.addColorStop(0.18, 'rgba(5,7,20,0.78)');
    grad.addColorStop(0.82, 'rgba(5,7,20,0.78)');
    grad.addColorStop(1, 'rgba(5,7,20,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(W / 2 - w / 2, cy - 34, w, 72);
    // Accent rules grow outward from the centre
    const ruleW = w * 0.31 * inK;
    ctx.fillStyle = b.color;
    ctx.fillRect(W / 2 - ruleW, cy - 35, ruleW * 2, 1.8);
    ctx.fillRect(W / 2 - ruleW, cy + 35, ruleW * 2, 1.8);

    // Main title, tracking expands as it lands
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = HUD_FONT(700, danger ? 38 : 33);
    const spacing = 3.2 + (1 - inK) * 5.5;
    const jitter = danger ? (Math.random() - 0.5) * 2.4 * (1 - outK * 0.6) : 0;
    ctx.shadowColor = rgba(b.color, 0.75);
    ctx.shadowBlur = 22;
    ctx.fillStyle = b.color;
    spacedText(ctx, b.text, W / 2 + jitter, cy - 7, spacing, 'center');
    ctx.shadowBlur = 0;
    // Chromatic split while the banner lands
    if (inK < 1) {
      const split = (1 - inK) * 7;
      ctx.globalAlpha = alpha * (1 - inK) * 0.75;
      ctx.fillStyle = '#5cf2ff';
      spacedText(ctx, b.text, W / 2 + jitter - split, cy - 7, spacing, 'center');
      ctx.fillStyle = '#ff4f8a';
      spacedText(ctx, b.text, W / 2 + jitter + split, cy - 7, spacing, 'center');
      ctx.globalAlpha = alpha;
    }
    if (b.sub) {
      ctx.font = `${danger ? 700 : 600} ${danger ? 15 : 11.5}px ${danger ? DISPLAY : BODY}`;
      ctx.fillStyle = b.subColor;
      spacedText(ctx, b.sub, W / 2, cy + 20, danger ? 2.4 : 1.6 + (1 - inK) * 1.6, 'center');
    }
    ctx.restore();
  }

  get pauseButton() { return { x: this.W - 36, y: this.safeTop + 26, r: 25 }; }
  get overdriveButton() { return { x: 50, y: this.H - 52 - this.safeBottom, r: 34 }; }

  _drawHud(ctx, game, t, opts) {
    const W = this.W;
    const top = this.safeTop;
    const run = game.run;
    if (!run) return;

    ctx.save();
    ctx.textBaseline = 'alphabetic';

    // ---- SCORE (left) ----
    ctx.font = HUD_FONT(600, 9.5);
    ctx.fillStyle = 'rgba(155,175,225,0.9)';
    spacedText(ctx, 'SCORE', 22, top + 18, 2.2, 'left');
    // Rolling score counter with a punch on every break
    const targetScore = run.score;
    if (this._shownScore > targetScore) this._shownScore = targetScore;
    else {
      this._shownScore += (targetScore - this._shownScore) * 0.24;
      if (targetScore - this._shownScore < 0.8) this._shownScore = targetScore;
    }
    const sp = clamp(this.scorePulse, 0, 1.4);
    const scoreStr = fmt(this._shownScore);
    ctx.font = HUD_FONT(700, scoreStr.length > 8 ? 23 : scoreStr.length > 6 ? 26 : 30);
    ctx.save();
    ctx.translate(21, top + 44);
    ctx.scale(1 + sp * 0.12, 1 + sp * 0.12);
    ctx.shadowColor = sp > 0.08 ? `rgba(255,215,120,${0.35 + sp * 0.5})` : 'rgba(80,220,255,0.45)';
    ctx.shadowBlur = 12 + sp * 12;
    ctx.fillStyle = sp > 0.12 ? mix('#ffffff', '#ffe08a', Math.min(1, sp)) : '#ffffff';
    ctx.fillText(scoreStr, 0, 0);
    ctx.restore();

    // ---- SECTOR pill (centre) ----
    const pillW = 140;
    const pillH = 23;
    const pillX = W / 2 - pillW / 2;
    const pillY = top + 7;
    roundRect(ctx, pillX, pillY, pillW, pillH, 11.5);
    ctx.fillStyle = game.overdrive ? 'rgba(54,14,36,0.85)' : 'rgba(15,21,50,0.82)';
    ctx.fill();
    ctx.strokeStyle = game.overdrive ? 'rgba(255,150,120,0.75)' : game.blueprint && game.blueprint.isBoss ? 'rgba(255,100,135,0.65)' : 'rgba(120,160,255,0.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = HUD_FONT(700, 11.5);
    ctx.fillStyle = game.overdrive ? '#ffd9b0' : game.blueprint && game.blueprint.isBoss ? '#ff9fb4' : '#e9f1ff';
    const pillText = game.overdrive ? `OVERDRIVE  ${Math.max(0, game.overdriveTime).toFixed(1)}s` : `SECTOR ${String(run.level).padStart(2, '0')}`;
    spacedText(ctx, pillText, W / 2, pillY + 15.5, 1.5, 'center');
    ctx.font = HUD_FONT(600, 9);
    ctx.fillStyle = game.blueprint && game.blueprint.isBoss ? 'rgba(255,160,180,0.88)' : 'rgba(150,170,220,0.85)';
    spacedText(ctx, (game.blueprint ? game.blueprint.name : '').toUpperCase(), W / 2, top + 45, 1.7, 'center');
    const mod = game.blueprint ? getModifier(game.blueprint.modifier) : null;
    if (mod) {
      ctx.font = HUD_FONT(700, 8.5);
      ctx.fillStyle = rgba(mod.color, 0.95);
      spacedText(ctx, mod.name, W / 2, top + 56, 1.5, 'center');
    }

    // ---- Pause button (top-right) ----
    const pb = this.pauseButton;
    ctx.beginPath();
    ctx.arc(pb.x, pb.y, 17.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15,21,50,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(130,160,255,0.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    roundRect(ctx, pb.x - 5.5, pb.y - 6.5, 3.6, 13, 1.6);
    ctx.fillStyle = '#eaf1ff';
    ctx.fill();
    roundRect(ctx, pb.x + 1.9, pb.y - 6.5, 3.6, 13, 1.6);
    ctx.fill();

    // ---- Hearts + shields (left, row 2) ----
    const heartY = top + 67 + (mod ? 9 : 0);
    this._lastHearts = run.hearts;
    const hp = clamp(this.heartPulse, 0, 1.3);
    for (let i = 0; i < run.maxHearts; i++) {
      const hx = 28 + i * 19;
      const isNewest = i === run.hearts - 1;
      const hs = 8.2 * (isNewest ? 1 + hp * 0.42 : 1 + hp * 0.1) * (i < run.hearts ? 1 + 0.045 * Math.sin(t * 3 + i * 0.9) : 1);
      traceHeart(ctx, hx, heartY, hs);
      if (i < run.hearts) {
        ctx.save();
        ctx.shadowColor = 'rgba(255,70,120,0.65)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#ff527b';
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,200,215,0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(hx - 2.4, heartY - 2.6, 1.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,120,150,0.36)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    }
    if (run.shields > 0) {
      const sx = 28 + run.maxHearts * 19 + 3;
      for (let i = 0; i < run.shields; i++) {
        const px = sx + i * 15;
        ctx.save();
        ctx.translate(px, heartY - 1);
        ctx.strokeStyle = '#ffd166';
        ctx.fillStyle = 'rgba(255,209,102,0.25)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -6.5);
        ctx.lineTo(5.2, -4.3);
        ctx.lineTo(5.2, 0.2);
        ctx.quadraticCurveTo(5, 4, 0, 6.8);
        ctx.quadraticCurveTo(-5, 4, -5.2, 0.2);
        ctx.lineTo(-5.2, -4.3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // ---- Combo (centre, row 2) ----
    if (run.combo >= 2) {
      const mult = game.comboMult();
      const cp = clamp(this.comboPulse, 0, 1.5);
      ctx.save();
      ctx.translate(W / 2, heartY - 4);
      ctx.scale(1 + cp * 0.16, 1 + cp * 0.16);
      ctx.translate(-W / 2, -(heartY - 4));
      ctx.font = HUD_FONT(700, 12);
      const comboLabel = `COMBO ${run.combo}`;
      const multLabel = `  ×${mult}`;
      const w1 = ctx.measureText(comboLabel).width;
      ctx.font = HUD_FONT(700, 14);
      const w2 = ctx.measureText(multLabel).width;
      const startX = W / 2 - (w1 + w2) / 2;
      ctx.save();
      ctx.shadowColor = mult >= 3 ? 'rgba(255,150,90,0.85)' : 'rgba(100,220,255,0.6)';
      ctx.shadowBlur = 6 + cp * 10;
      ctx.font = HUD_FONT(700, 12);
      ctx.fillStyle = mult >= 3 ? '#ffd166' : '#dfe8ff';
      ctx.fillText(comboLabel, startX, heartY);
      ctx.font = HUD_FONT(700, 14);
      ctx.fillStyle = mult >= 4 ? '#ff8b6b' : mult >= 3 ? '#ff7ad9' : '#8fe9ff';
      ctx.fillText(multLabel, startX + w1, heartY);
      ctx.restore();
      // combo timer underline with a hot tip
      const frac = clamp(game.comboTimer / 3.3, 0, 1);
      const barW = 66;
      roundRect(ctx, W / 2 - barW / 2, heartY + 5, barW, 2.6, 1.3);
      ctx.fillStyle = 'rgba(130,150,210,0.2)';
      ctx.fill();
      if (frac > 0.01) {
        roundRect(ctx, W / 2 - barW / 2, heartY + 5, barW * frac, 2.6, 1.3);
        ctx.fillStyle = mult >= 3 ? '#ffb15c' : '#7fe9ff';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(W / 2 - barW / 2 + barW * frac, heartY + 6.3, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.font = HUD_FONT(600, 9);
      ctx.fillStyle = 'rgba(140,160,210,0.6)';
      spacedText(ctx, 'CHAIN ×1', W / 2, heartY - 1, 1.8, 'center');
    }

    // ---- Run shards (right, row 2) ----
    if (run.shards > this._lastShards) this.shardPulse = 1;
    this._lastShards = run.shards;
    const shp = clamp(this.shardPulse, 0, 1);
    const shardText = fmt(run.shards);
    ctx.font = HUD_FONT(700, 13);
    const sw = ctx.measureText(shardText).width;
    ctx.save();
    ctx.translate(W - 22, heartY);
    ctx.scale(1 + shp * 0.24, 1 + shp * 0.24);
    ctx.shadowColor = 'rgba(110,230,255,0.85)';
    ctx.shadowBlur = 4 + shp * 10;
    ctx.fillStyle = shp > 0.1 ? '#ffffff' : '#8ff4ff';
    ctx.fillText(shardText, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(W - 22 - sw - 9, heartY - 4.5);
    traceDiamond(ctx, 0, 0, 5.6);
    const sg = ctx.createLinearGradient(0, -6, 0, 6);
    sg.addColorStop(0, '#ffffff');
    sg.addColorStop(1, '#38bdf8');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.restore();

    // ---- Overdrive button (bottom-left) ----
    const ob = this.overdriveButton;
    const frac = game.overdriveFraction();
    const ready = !game.overdrive && run.meter >= 100;
    const active = game.overdrive;
    const pulse = 0.5 + 0.5 * Math.sin(t * (ready ? 7 : 3));
    const op = clamp(this.odPulse, 0, 1.2);
    const haloR = 48 + (ready || active ? pulse * 8 : 0) + op * 16;
    const halo = ctx.createRadialGradient(ob.x, ob.y, 8, ob.x, ob.y, haloR);
    halo.addColorStop(0, active ? `rgba(255,120,90,${0.3 + pulse * 0.14})` : ready ? `rgba(100,240,255,${0.3 + pulse * 0.18})` : `rgba(80,120,255,${0.08 + op * 0.2})`);
    halo.addColorStop(1, 'rgba(80,120,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(ob.x - haloR, ob.y - haloR, haloR * 2, haloR * 2);

    // Spinning tick ring and orbiting spark when ready or burning
    if (ready || active) {
      ctx.save();
      ctx.translate(ob.x, ob.y);
      ctx.rotate(t * (active ? 2.6 : 1.4));
      ctx.strokeStyle = active ? `rgba(255,190,120,${0.5 + pulse * 0.4})` : `rgba(140,245,255,${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, 35 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      const oa = t * (active ? 5 : 3);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ob.x + Math.cos(oa) * 35, ob.y + Math.sin(oa) * 35, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // track
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(145,165,230,0.2)';
    ctx.beginPath();
    ctx.arc(ob.x, ob.y, 28, 0, Math.PI * 2);
    ctx.stroke();
    if (frac > 0.002) {
      const end = -Math.PI / 2 + frac * Math.PI * 2;
      let ringStroke;
      if (active) ringStroke = '#ff7a5c';
      else if (ready) ringStroke = '#6ff3ff';
      else {
        const lg = ctx.createLinearGradient(ob.x - 28, ob.y - 28, ob.x + 28, ob.y + 28);
        lg.addColorStop(0, '#42f5ff');
        lg.addColorStop(1, '#b06bff');
        ringStroke = lg;
      }
      ctx.save();
      ctx.strokeStyle = ringStroke;
      ctx.lineCap = 'round';
      if (ready || active) {
        ctx.shadowColor = active ? '#ff7a5c' : '#5cf2ff';
        ctx.shadowBlur = 12 + pulse * 6;
      }
      ctx.beginPath();
      ctx.arc(ob.x, ob.y, 28, -Math.PI / 2, end);
      ctx.stroke();
      // bright charge head
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ob.x + Math.cos(end) * 28, ob.y + Math.sin(end) * 28, ready || active ? 3 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // inner disc with a breathing scale
    const discScale = 1 + (ready || active ? 0.035 * pulse : 0) + op * 0.08;
    ctx.save();
    ctx.translate(ob.x, ob.y);
    ctx.scale(discScale, discScale);
    ctx.translate(-ob.x, -ob.y);
    const disc = ctx.createRadialGradient(ob.x - 8, ob.y - 9, 2, ob.x, ob.y, 27);
    disc.addColorStop(0, active ? '#4a2340' : ready ? '#1d3a5e' : '#1a2048');
    disc.addColorStop(1, '#080b1e');
    ctx.beginPath();
    ctx.arc(ob.x, ob.y, 23.5, 0, Math.PI * 2);
    ctx.fillStyle = disc;
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(255,150,120,0.7)' : ready ? 'rgba(130,245,255,0.78)' : 'rgba(130,150,230,0.25)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (active) {
      const flick = 0.84 + 0.16 * Math.sin(t * 24);
      ctx.save();
      ctx.translate(ob.x, ob.y - 4);
      ctx.scale(flick, flick);
      ctx.font = HUD_FONT(700, 19);
      ctx.fillStyle = '#ffe1c9';
      ctx.shadowColor = 'rgba(255,140,90,0.9)';
      ctx.shadowBlur = 10;
      traceBolt(ctx, 0, 0, 9.5);
      ctx.fill();
      ctx.restore();
      ctx.font = HUD_FONT(700, 8.5);
      ctx.fillStyle = '#ffc4a6';
      ctx.fillText(`${Math.max(0, game.overdriveTime).toFixed(1)}s`, ob.x, ob.y + 14);
    } else if (ready) {
      ctx.font = HUD_FONT(700, 17);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(110,240,255,0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText('OD', ob.x, ob.y - 4);
      ctx.shadowBlur = 0;
      ctx.font = HUD_FONT(700, 8.5);
      ctx.fillStyle = `rgba(255,225,150,${0.65 + pulse * 0.35})`;
      spacedText(ctx, 'GO', ob.x, ob.y + 12, 1.2, 'center');
    } else {
      ctx.font = HUD_FONT(700, 14);
      ctx.fillStyle = 'rgba(205,220,255,0.82)';
      ctx.fillText(`${Math.floor(run.meter)}%`, ob.x, ob.y - 3);
      ctx.font = HUD_FONT(600, 7.5);
      ctx.fillStyle = 'rgba(140,165,225,0.72)';
      spacedText(ctx, 'CHARGE', ob.x, ob.y + 11, 0.8, 'center');
    }
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // ---- Docked control hint ----
    if (opts.hint && game.state === 'playing' && game.docked) {
      const a = 0.62 + 0.3 * Math.sin(t * 4.2);
      ctx.globalAlpha = a;
      ctx.font = `600 11.5px ${BODY}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#dbe8ff';
      ctx.fillText(opts.hint, W / 2, game.coreY - 58);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // ---- Ready pulse on the screen edge ----
    if (ready) {
      const edgeA = 0.12 + 0.08 * pulse;
      const eg = ctx.createLinearGradient(0, this.H - 110, 0, this.H);
      eg.addColorStop(0, 'rgba(90,240,255,0)');
      eg.addColorStop(1, `rgba(90,240,255,${edgeA})`);
      ctx.fillStyle = eg;
      ctx.fillRect(0, this.H - 110, W, 110);
    }

    ctx.restore();
  }
}
