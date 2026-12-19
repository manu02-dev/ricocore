// RICOCORE — canvas renderer, particles and HUD. Draws in a 400-wide logical space.
import { getCore, BRICK_COLORS, getModifier } from './data.js';

const DISPLAY = '"Chakra Petch", "Arial Narrow", sans-serif';
const BODY = '"Outfit", "Trebuchet MS", sans-serif';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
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
    this.ballTrails.clear();
    this.flash = 0;
    this.shake = 0;
    this.banner = null;
    this._lastCoreX = null;
  }

  resetForMenu() {
    this.ballTrails.clear();
    this.bolts.length = 0;
    this._lastCoreX = null;
  }

  /** Drops short-lived FX so the previous sector's bursts never leak into the next one. */
  clearTransient() {
    this.particles.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.bolts.length = 0;
    this.flash = 0;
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

  ring(x, y, color, maxR, life = 0.35, width = 3) {
    if (this.rings.length > 40) this.rings.shift();
    this.rings.push({ x, y, color, maxR, life, maxLife: life, width });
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
    const pts = [{ x: fromX, y: fromY }];
    const segs = 7;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = (Math.random() - 0.5) * 26;
      pts.push({ x: fromX + dx * t + nx * off, y: fromY + dy * t + ny * off });
    }
    pts.push({ x: toX, y: toY });
    this.bolts.push({ pts, life: 0.16, maxLife: 0.16, color });
    if (this.bolts.length > 10) this.bolts.shift();
  }

  /** Called by the app for every event emitted by the engine. */
  handleEvent(type, p = {}, game = null) {
    const core = game ? getCore(game.coreId) : null;
    switch (type) {
      case 'wall':
        this.burst(p.x, p.y, '#7fe9ff', 3, 30, 110, { life: 0.22, size: 1.5, gravity: 40, shape: 'spark' });
        break;
      case 'paddle': {
        const col = core ? core.color : '#42f5ff';
        this.ring(p.x, p.y, col, 26, 0.22, 2);
        this.burst(p.x, p.y, col, 5, 40, 130, { angle: -Math.PI / 2, spread: 2.2, life: 0.24, size: 1.6, gravity: 60, shape: 'spark' });
        break;
      }
      case 'launch':
        this.ring(game.core.x, this.coreY - 16, core.color, 30, 0.3, 2.5);
        this.burst(game.core.x, this.coreY - 16, core.color, 10, 60, 160, { angle: p.aimAngle ?? -Math.PI / 2, spread: 1.2, life: 0.3, size: 1.8, gravity: 20, shape: 'spark' });
        break;
      case 'brickhit': {
        const b = p.brick;
        const col = b.boss ? '#ff6b86' : b.type === 'armored' ? '#ffb35c' : b.type === 'monolith' ? '#cfe0ff' : b.type === 'turret' ? '#ff8aa8' : b.type === 'reactor' ? '#d7a8ff' : '#ffffff';
        this.burst(p.x, p.y, col, b.boss ? 9 : 5, 60, 190, { life: 0.25, size: 1.8, gravity: 40, shape: 'spark' });
        this.ring(p.x, p.y, col, b.boss ? 34 : 18, 0.2, 2);
        if (b.boss) this.addShake(0.09);
        break;
      }
      case 'chain':
        this.addBolt(p.fromX, p.fromY, p.toX, p.toY, '#c3a0ff');
        this.burst(p.toX, p.toY, '#c3a0ff', 5, 40, 140, { life: 0.24, size: 1.7, gravity: 0, shape: 'spark' });
        break;
      case 'ignite':
        for (const b of p.bricks || []) {
          this.burst(b.x, b.y, '#ff9a3d', 6, 30, 110, { life: 0.4, size: 1.8, gravity: -30, shape: 'spark', altColor: '#ffe08a' });
        }
        break;
      case 'heal':
        this.ring(p.x, p.y, '#7cf5b0', 40, 0.4, 3);
        this.burst(p.x, p.y, '#7cf5b0', 14, 50, 190, { life: 0.5, size: 2.2, altColor: '#ffffff', gravity: -40, shape: 'spark' });
        this.floatText(p.x, p.y - 8, '+1 LIFE', '#9dffc7', 16, { life: 0.9, vy: -46 });
        break;
      case 'supernova':
        this.addFlash(0.5, '#ffd9f2');
        this.addShake(0.7);
        this.ring(p.x, p.y, '#ff7ad9', 380, 0.7, 8);
        this.ring(p.x, p.y, '#ffffff', 240, 0.5, 4);
        this.burst(p.x, p.y, '#ff7ad9', 56, 140, 560, { life: 0.75, size: 3.2, altColor: '#8ff8ff', gravity: 10, shape: 'spark' });
        this.floatText(this.W / 2, this.fieldTop + 150, 'SUPERNOVA', '#ffd0f2', 24, { life: 1.1, vy: -22 });
        break;
      case 'turretfire':
        this.burst(p.x, p.y, '#ff5b8a', 6, 20, 90, { angle: Math.PI / 2, spread: 1.2, life: 0.3, size: 2, gravity: 80 });
        break;
      case 'milestone':
        this.addFlash(0.08, '#ffd166');
        this.floatText(this.W / 2, this.fieldTop + 190, p.label, '#ffd166', 23, { life: 1.0, vy: -20 });
        this.ring(this.W / 2, this.fieldTop + 190, '#ffd166', 90, 0.4, 2.5);
        break;
      case 'brickdestroyed': {
        const b = p.brick;
        const col = this.brickColor(b);
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        this.burst(cx, cy, col, b.boss ? 44 : 16, 70, b.boss ? 360 : 260, {
          life: 0.42, lifeVar: 0.45, size: 2.4, sizeVar: 2.6, altColor: '#ffffff', altChance: 0.28,
        });
        this.ring(cx, cy, col, b.boss ? 120 : 30, 0.3, b.boss ? 5 : 2.5);
        this.floatText(cx, cy - 4, `+${p.points}`, p.mult >= 3 ? '#ffd166' : '#ffffff', 14 + Math.min(10, p.mult * 1.3), { life: 0.72, vy: -46 });
        if (!b.boss) this.addShake(0.045 + Math.min(0.1, p.mult * 0.008));
        break;
      }
      case 'explosion': {
        const col = p.source === 'fission' ? '#ff8fd8' : '#ff9a3d';
        this.ring(p.x, p.y, col, p.radius * 1.25, 0.42, 5);
        this.ring(p.x, p.y, '#fff2c4', p.radius * 0.65, 0.28, 2.5);
        this.burst(p.x, p.y, col, 22, 80, 340, { life: 0.5, size: 3, altColor: '#ffe08a', gravity: 80 });
        this.addShake(0.22);
        this.addFlash(0.1, col);
        break;
      }
      case 'shard':
        this.floatText(p.x, p.y - 6, `+${p.value}`, '#7ff5ff', 15, { life: 0.8, vy: -52 });
        this.ring(p.x, p.y, '#7ff5ff', 26, 0.28, 2.2);
        this.burst(p.x, p.y, '#7ff5ff', 7, 30, 130, { life: 0.35, size: 1.8, gravity: -20, shape: 'spark', altColor: '#ffffff' });
        break;
      case 'shardlost':
        this.ring(p.x, p.y, '#6b789f', 14, 0.25, 1.5);
        break;
      case 'crit':
        this.floatText(p.x, p.y - 10, 'CRIT!', '#ffd166', 17, { life: 0.65, vy: -58 });
        this.ring(p.x, p.y, '#ffd166', 30, 0.24, 2.5);
        break;
      case 'tesla':
        this.addBolt(p.fromX, p.fromY, p.toX, p.toY, '#8ff8ff');
        this.burst(p.toX, p.toY, '#8ff8ff', 6, 50, 150, { life: 0.26, size: 1.8, gravity: 0, shape: 'spark' });
        break;
      case 'odready':
        this.ring(50, this.H - 52 - this.safeBottom, '#5cf2ff', 58, 0.5, 3);
        this.addFlash(0.1, '#5cf2ff');
        break;
      case 'overdrive':
        this.addFlash(0.35, '#ff4fd8');
        this.ring(game.core.x, this.coreY, '#ff7a4d', 300, 0.6, 7);
        this.ring(game.core.x, this.coreY, '#fff0c4', 190, 0.45, 4);
        this.burst(game.core.x, this.coreY - 14, '#ff7a4d', 38, 120, 460, { life: 0.6, size: 2.8, altColor: '#5cf2ff', gravity: -30, shape: 'spark' });
        this.addShake(0.35);
        break;
      case 'overdriveend':
        this.ring(game.core.x, this.coreY, '#7fe9ff', 110, 0.35, 3);
        this.addFlash(0.08, '#5cf2ff');
        break;
      case 'bossfire':
        this.burst(p.x, p.y, '#ff5b8a', 8, 30, 130, { angle: Math.PI / 2, spread: 1.6, life: 0.32, size: 2.4, gravity: 120 });
        break;
      case 'hazarddestroyed':
        this.ring(p.x, p.y, '#ff7b9d', 30, 0.3, 2.5);
        this.burst(p.x, p.y, '#ff7b9d', 12, 50, 200, { life: 0.35, size: 2.2, altColor: '#ffd166', gravity: 80 });
        this.floatText(p.x, p.y - 6, `+${p.points}`, '#ffd166', 13, { life: 0.6, vy: -40 });
        break;
      case 'deflect':
        this.ring(p.x, p.y, '#9fb0d8', 18, 0.2, 1.8);
        break;
      case 'damage':
        this.addFlash(0.34, '#ff3b5c');
        this.addShake(0.6);
        this.ring(game.core.x, this.coreY, '#ff476f', 150, 0.45, 5);
        this.burst(game.core.x, this.coreY, '#ff476f', 26, 90, 330, { life: 0.55, size: 3, altColor: '#ffd166', gravity: 140 });
        this.floatText(game.core.x, this.coreY - 36, '-1', '#ff5b7d', 26, { life: 0.85, vy: -52 });
        break;
      case 'shield':
        this.addFlash(0.12, '#ffd166');
        this.addShake(0.25);
        this.ring(game.core.x, this.coreY, '#ffd166', 135, 0.45, 5);
        this.burst(game.core.x, this.coreY, '#ffd166', 16, 70, 240, { life: 0.45, size: 2.2, altColor: '#7ff5ff', gravity: 40 });
        this.floatText(game.core.x, this.coreY - 34, 'SHIELD', '#ffd166', 18, { life: 0.8, vy: -46 });
        break;
      case 'revive':
        this.addFlash(0.5, '#9ffcff');
        this.addShake(0.5);
        this.ring(game.core.x, this.coreY, '#9ffcff', 310, 0.75, 7);
        this.ring(game.core.x, this.coreY, '#ffd166', 180, 0.55, 4);
        this.burst(game.core.x, game.coreY - 10, '#9ffcff', 52, 100, 440, { life: 0.8, size: 3, altColor: '#ffffff', gravity: -50, shape: 'spark' });
        this.floatText(game.core.x, game.coreY - 48, 'SECOND WIND', '#ffffff', 22, { life: 1.3, vy: -36 });
        break;
      case 'levelclear':
        this.addFlash(0.16, '#9ffcff');
        this.addShake(0.2);
        this.ring(this.W / 2, this.H * 0.42, '#5cf2ff', 330, 0.7, 5);
        this.burst(this.W / 2, this.H * 0.42, '#5cf2ff', 36, 100, 420, { life: 0.75, size: 3, altColor: '#ffd166', gravity: 20, shape: 'spark' });
        break;
      case 'bossdefeated':
        this.addFlash(0.7, '#ffd9df');
        this.addShake(0.95);
        this.ring(p.x, p.y, '#ff6b86', 330, 0.8, 8);
        this.ring(p.x, p.y, '#ffd166', 220, 0.65, 5);
        this.burst(p.x, p.y, '#ff6b86', 64, 120, 520, { life: 0.9, size: 3.4, altColor: '#ffe4a1', gravity: 70 });
        break;
      case 'gameover':
        this.addFlash(0.3, '#ff3b5c');
        this.addShake(0.4);
        break;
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

    const shake = this.shake;
    const sx = shake > 0.01 ? (Math.random() * 2 - 1) * shake * 7 : 0;
    const sy = shake > 0.01 ? (Math.random() * 2 - 1) * shake * 6 : 0;

    ctx.save();
    ctx.translate(sx, sy);
    this._drawArena(ctx, game, t);
    this._drawBricks(ctx, game, t);
    this._drawPickups(ctx, game, t);
    this._drawCore(ctx, game, t);
    this._drawHazards(ctx, game, t);
    if (game.state === 'playing' && game.docked) this._drawAim(ctx, game, t);
    this._drawBalls(ctx, game, t, dt);
    this._drawRings(ctx);
    this._drawParticles(ctx);
    this._drawBolts(ctx);
    this._drawTexts(ctx);
    ctx.restore();

    this._drawVignette(ctx, overdriveOn);
    this._drawHud(ctx, game, t, opts);
    this._drawOverdriveEdges(ctx, game, t);
    this._drawFlash(ctx);
    this._drawBanner(ctx, dt);
  }

  _updateFx(dt) {
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.shake = Math.max(0, this.shake - dt * 2.1);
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
    for (const tx of this.texts) {
      tx.life -= dt;
      tx.y += tx.vy * dt;
      tx.vy *= Math.pow(0.96, dt * 60);
    }
    if (this.texts.length) this.texts = this.texts.filter((x) => x.life > 0);
    for (const r of this.rings) r.life -= dt;
    if (this.rings.length) this.rings = this.rings.filter((r) => r.life > 0);
    for (const b of this.bolts) b.life -= dt;
    if (this.bolts.length) this.bolts = this.bolts.filter((b) => b.life > 0);
  }

  // -------------------------------------------------------------------------
  // Background + attract mode
  // -------------------------------------------------------------------------
  _drawBackground(ctx, t, overdriveOn) {
    const W = this.W;
    const H = this.H;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, overdriveOn ? '#180a2e' : '#060919');
    g.addColorStop(0.45, overdriveOn ? '#250d3a' : '#0b0d27');
    g.addColorStop(1, overdriveOn ? '#10071c' : '#04050f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Soft colour clouds
    const cloud = (x, y, r, color, a) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, rgba(color, a));
      rg.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    cloud(W * 0.16, H * 0.16, 260, '#3b7fff', 0.13);
    cloud(W * 0.94, H * 0.42, 290, '#ff3fd0', overdriveOn ? 0.19 : 0.1);
    cloud(W * 0.45, H * 0.95, 340, '#6a4bff', 0.14);
    if (overdriveOn) {
      cloud(W * 0.5, H * 0.56, 280, '#ff7a3d', 0.12);
      cloud(W * 0.1, H * 0.75, 220, '#ff2f7d', 0.12);
    }

    // Stars (deterministic seeds, drifting slowly)
    ctx.save();
    for (let i = 0; i < 64; i++) {
      const fx = (i * 0.61803398875) % 1;
      const speed = 0.006 + ((i * 7) % 10) * 0.0014;
      const baseY = (i * 0.38196601125) % 1;
      const y = ((baseY + t * speed) % 1) * H;
      const x = fx * W;
      const size = 0.55 + ((i * 13) % 7) * 0.17;
      const tw = 0.35 + 0.5 * Math.abs(Math.sin(t * (0.6 + (i % 5) * 0.17) + i));
      ctx.fillStyle = i % 4 === 0 ? `rgba(140,230,255,${tw})` : i % 7 === 0 ? `rgba(255,150,230,${tw * 0.9})` : `rgba(255,255,255,${tw * 0.75})`;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Synthwave floor grid
    const horizon = H * 0.64;
    ctx.save();
    ctx.lineWidth = 1;
    const vx = W / 2;
    const vy = horizon - 36;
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
    hg.addColorStop(0.5, 'rgba(140,220,255,0.18)');
    hg.addColorStop(1, 'rgba(110,200,255,0)');
    ctx.strokeStyle = hg;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(W, horizon);
    ctx.stroke();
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
    // Dashed top rail
    const tg = ctx.createLinearGradient(0, 0, W, 0);
    tg.addColorStop(0, 'rgba(120,220,255,0)');
    tg.addColorStop(0.2, 'rgba(120,220,255,0.34)');
    tg.addColorStop(0.8, 'rgba(120,220,255,0.34)');
    tg.addColorStop(1, 'rgba(120,220,255,0)');
    ctx.strokeStyle = tg;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(8, top);
    ctx.lineTo(W - 8, top);
    ctx.stroke();
    ctx.setLineDash([]);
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
    // Dock hint line above core
    ctx.strokeStyle = 'rgba(120,200,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(30, coreY - 38);
    ctx.lineTo(W - 30, coreY - 38);
    ctx.stroke();
  }

  _drawBricks(ctx, game, t) {
    for (const b of game.bricks) {
      if (!b.alive) continue;
      if (b.boss) this._drawBoss(ctx, b, game, t);
      else this._drawBrick(ctx, b, t, game.overdrive);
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
      const bob = Math.sin(p.t * 6 + p.id) * 2;
      const y = p.y + bob;
      // halo
      const halo = ctx.createRadialGradient(p.x, y, 0, p.x, y, 22);
      halo.addColorStop(0, 'rgba(110,240,255,0.42)');
      halo.addColorStop(1, 'rgba(110,240,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(p.x - 22, y - 22, 44, 44);
      // trail
      ctx.fillStyle = 'rgba(110,240,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(p.x - 2.5, y + 14);
      ctx.lineTo(p.x + 2.5, y + 14);
      ctx.lineTo(p.x, y - 2);
      ctx.closePath();
      ctx.fill();
      // gem
      const big = p.units >= 3;
      const r = big ? 8.2 : 6.3;
      ctx.save();
      ctx.translate(p.x, y);
      ctx.rotate(t * 1.8 + p.id * 0.7);
      const gg = ctx.createLinearGradient(0, -r, 0, r);
      gg.addColorStop(0, '#ffffff');
      gg.addColorStop(0.35, '#9ff8ff');
      gg.addColorStop(1, '#2a8cff');
      traceDiamond(ctx, 0, 0, r);
      ctx.fillStyle = gg;
      ctx.fill();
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
      ctx.strokeStyle = 'rgba(255,170,190,0.75)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const a = t * 2 + i * Math.PI / 2 + hz.t;
        ctx.beginPath();
        ctx.moveTo(hz.x + Math.cos(a) * (r + 1.5), hz.y + Math.sin(a) * (r + 1.5));
        ctx.lineTo(hz.x + Math.cos(a) * (r + 4.5), hz.y + Math.sin(a) * (r + 4.5));
        ctx.stroke();
      }
    }
  }

  _drawCore(ctx, game, t) {
    const core = getCore(game.coreId);
    const x = game.core.x;
    const y = game.coreY;
    const half = game.core.halfW;
    const top = y - 9;
    const h = 18;

    // Moving trail under the core
    if (this._lastCoreX === null) this._lastCoreX = x;
    const dx = x - this._lastCoreX;
    this._lastCoreX = x;
    if (Math.abs(dx) > 0.4) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const tx = x - dx * (1.6 + i * 1.4);
        const alpha = 0.22 - i * 0.045;
        const tg = ctx.createLinearGradient(tx, y - 6, tx, y + 17);
        tg.addColorStop(0, rgba(core.color, alpha));
        tg.addColorStop(1, rgba(core.color, 0));
        ctx.fillStyle = tg;
        roundRect(ctx, tx - half * 0.5, y + 4, half, 10 + i * 3, 5);
        ctx.fill();
      }
      ctx.restore();
    }

    // Ground halo
    const halo = ctx.createRadialGradient(x, y + 6, 0, x, y + 6, half * 1.5 + 28);
    halo.addColorStop(0, rgba(core.color, game.overdrive ? 0.36 : 0.2));
    halo.addColorStop(1, rgba(core.color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - half * 2 - 30, y - 46, half * 4 + 60, 90);

    // Invulnerability blink
    let alpha = 1;
    if (game.invuln > 0 && !game.overdrive && game.balls.length === 0) alpha = 0.55 + 0.45 * Math.abs(Math.sin(t * 26));
    else if (game.invuln > 0 && game.invuln < 1.2) alpha = 0.7 + 0.3 * Math.abs(Math.sin(t * 30));

    // Aegis shield arcs
    if (game.run && game.run.shields > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < game.run.shields; i++) {
        const rr = 22 + i * 9;
        ctx.strokeStyle = `rgba(255,210,110,${0.5 + 0.22 * Math.sin(t * 4 + i)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x, y, rr, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;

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
      ctx.beginPath();
      ctx.moveTo(x + side * (half - 1), top + 4);
      ctx.lineTo(x + side * (half + 7), y);
      ctx.lineTo(x + side * (half - 1), top + h - 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Docked orb
    if (game.state === 'playing' && game.docked) {
      const oy = y - 16 - Math.sin(t * 5) * 1.2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const dh = ctx.createRadialGradient(x, oy, 0, x, oy, 24);
      dh.addColorStop(0, rgba(core.color, 0.55));
      dh.addColorStop(1, rgba(core.color, 0));
      ctx.fillStyle = dh;
      ctx.fillRect(x - 24, oy - 24, 48, 48);
      ctx.restore();
      const og = ctx.createRadialGradient(x - 2, oy - 2, 0, x, oy, 6.6);
      og.addColorStop(0, '#ffffff');
      og.addColorStop(0.55, core.color);
      og.addColorStop(1, mix(core.color, '#1a1a50', 0.4));
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(x, oy, 6.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Overdrive aura ring around the core
    if (game.overdrive) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,180,110,${0.35 + 0.25 * Math.sin(t * 9)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 3, half + 16 + Math.sin(t * 7) * 3, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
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
        const steps = Math.max(1, Math.min(6, Math.ceil(dist / 3.2)));
        for (let s = 1; s <= steps; s++) trail.push({ x: prev.x + (dx * s) / steps, y: prev.y + (dy * s) / steps });
      } else {
        trail.push({ x: ball.x, y: ball.y });
      }
      const maxLen = game.overdrive ? 36 : 19;
      while (trail.length > maxLen) trail.shift();

      const c1 = game.overdrive ? '#ffcf8a' : core.color;
      const c2 = game.overdrive ? '#ff4fd8' : core.accent;

      // Trail
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < trail.length - 1; i++) {
        const p = trail[i];
        const k = i / (trail.length - 1);
        ctx.fillStyle = rgba(c1, Math.pow(k, 1.5) * (game.overdrive ? 0.34 : 0.28));
        ctx.beginPath();
        ctx.arc(p.x, p.y, ball.r * (0.3 + k * 0.85), 0, Math.PI * 2);
        ctx.fill();
      }
      // Halo
      const hr = game.overdrive ? 36 : 26;
      const halo = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, hr);
      halo.addColorStop(0, rgba(c1, game.overdrive ? 0.58 : 0.42));
      halo.addColorStop(0.45, rgba(c2, 0.16));
      halo.addColorStop(1, rgba(c2, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(ball.x - hr, ball.y - hr, hr * 2, hr * 2);
      ctx.restore();

      // Orb body
      const bg = ctx.createRadialGradient(ball.x - 2.2, ball.y - 2.4, 0, ball.x, ball.y, ball.r + 0.5);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.45, game.overdrive ? '#ffe2a8' : mix(c1, '#ffffff', 0.35));
      bg.addColorStop(0.86, c1);
      bg.addColorStop(1, c2);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      // Specular dot
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(ball.x - 1.8, ball.y - 2, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const id of [...this.ballTrails.keys()]) {
      if (!aliveIds.has(id)) this.ballTrails.delete(id);
    }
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
      const size = p.size * (0.4 + a * 0.8);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-size * 1.6, -size * 0.32, size * 3.2, size * 0.64);
        ctx.restore();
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

  _drawRings(ctx) {
    if (!this.rings.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of this.rings) {
      const k = 1 - clamp(r.life / r.maxLife, 0, 1);
      const rad = Math.max(1, r.maxR * easeOutCubic(k));
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k * 0.65);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBolts(ctx) {
    if (!this.bolts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const b of this.bolts) {
      const a = clamp(b.life / b.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      b.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.7;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawTexts(ctx) {
    if (!this.texts.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const tx of this.texts) {
      const a = clamp(tx.life / tx.maxLife, 0, 1);
      const pop = 1 + Math.max(0, (tx.life / tx.maxLife - 0.82)) * 1.2;
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.font = `${tx.weight} ${Math.round(tx.size * pop)}px ${tx.font}`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(4,6,18,0.72)';
      ctx.strokeText(tx.text, tx.x, tx.y);
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.restore();
  }

  _drawVignette(ctx, overdriveOn) {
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
    if (overdriveOn) {
      const od = ctx.createLinearGradient(0, 0, 0, H);
      od.addColorStop(0, 'rgba(255,80,110,0.08)');
      od.addColorStop(0.5, 'rgba(255,120,60,0.03)');
      od.addColorStop(1, 'rgba(255,60,150,0.1)');
      ctx.fillStyle = od;
      ctx.fillRect(0, 0, W, H);
    }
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
    const p = clamp(b.time / b.duration, 0, 1);
    const inK = easeOutCubic(clamp(b.time / 0.28, 0, 1));
    const outK = clamp((b.duration - b.time) / 0.3, 0, 1);
    const alpha = Math.min(inK, outK);
    const cy = this.H * 0.4 + (1 - inK) * 14;
    ctx.save();
    ctx.globalAlpha = alpha;
    // backing slash
    const w = W * (0.55 + 0.3 * inK);
    const grad = ctx.createLinearGradient(W / 2 - w / 2, 0, W / 2 + w / 2, 0);
    grad.addColorStop(0, 'rgba(5,7,20,0)');
    grad.addColorStop(0.2, 'rgba(5,7,20,0.7)');
    grad.addColorStop(0.8, 'rgba(5,7,20,0.7)');
    grad.addColorStop(1, 'rgba(5,7,20,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(W / 2 - w / 2, cy - 34, w, 72);
    ctx.fillStyle = b.color;
    ctx.fillRect(W / 2 - w * 0.28, cy - 35, w * 0.56, 1.6);
    ctx.fillRect(W / 2 - w * 0.28, cy + 35, w * 0.56, 1.6);
    // main title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = HUD_FONT(700, b.style === 'danger' ? 37 : 32);
    ctx.shadowColor = rgba(b.color, 0.7);
    ctx.shadowBlur = 20;
    ctx.fillStyle = b.color;
    const jitter = b.style === 'danger' ? (Math.random() - 0.5) * 1.8 : 0;
    spacedText(ctx, b.text, W / 2 + jitter, cy - 7, 3.2, 'center');
    ctx.shadowBlur = 0;
    if (b.sub) {
      ctx.font = `${b.style === 'danger' ? 700 : 600} ${b.style === 'danger' ? 15 : 11}px ${b.style === 'danger' ? DISPLAY : BODY}`;
      ctx.fillStyle = b.subColor;
      spacedText(ctx, b.sub, W / 2, cy + 20, b.style === 'danger' ? 2.4 : 2.2, 'center');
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
    const scoreStr = fmt(run.score);
    ctx.font = HUD_FONT(700, scoreStr.length > 8 ? 23 : scoreStr.length > 6 ? 26 : 30);
    ctx.save();
    ctx.shadowColor = 'rgba(80,220,255,0.45)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(scoreStr, 21, top + 44);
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
    for (let i = 0; i < run.maxHearts; i++) {
      const hx = 28 + i * 19;
      traceHeart(ctx, hx, heartY, 8.2);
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
      ctx.font = HUD_FONT(700, 12);
      const comboLabel = `COMBO ${run.combo}`;
      const multLabel = `  ×${mult}`;
      const w1 = ctx.measureText(comboLabel).width;
      ctx.font = HUD_FONT(700, 14);
      const w2 = ctx.measureText(multLabel).width;
      const startX = W / 2 - (w1 + w2) / 2;
      ctx.font = HUD_FONT(700, 12);
      ctx.fillStyle = mult >= 3 ? '#ffd166' : '#dfe8ff';
      ctx.fillText(comboLabel, startX, heartY);
      ctx.font = HUD_FONT(700, 14);
      ctx.fillStyle = mult >= 3 ? '#ff7ad9' : '#8fe9ff';
      ctx.fillText(multLabel, startX + w1, heartY);
      // combo timer underline
      const frac = clamp(game.comboTimer / 3.3, 0, 1);
      const barW = 62;
      roundRect(ctx, W / 2 - barW / 2, heartY + 5, barW, 2, 1);
      ctx.fillStyle = 'rgba(130,150,210,0.2)';
      ctx.fill();
      roundRect(ctx, W / 2 - barW / 2, heartY + 5, barW * frac, 2, 1);
      ctx.fillStyle = mult >= 3 ? '#ffd166' : '#7fe9ff';
      ctx.fill();
    } else {
      ctx.font = HUD_FONT(600, 9);
      ctx.fillStyle = 'rgba(140,160,210,0.6)';
      spacedText(ctx, 'CHAIN ×1', W / 2, heartY - 1, 1.8, 'center');
    }

    // ---- Run shards (right, row 2) ----
    const shardText = fmt(run.shards);
    ctx.font = HUD_FONT(700, 13);
    const sw = ctx.measureText(shardText).width;
    ctx.fillStyle = '#8ff4ff';
    ctx.fillText(shardText, W - 22, heartY);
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
    const haloR = 46 + (ready || active ? pulse * 7 : 0);
    const halo = ctx.createRadialGradient(ob.x, ob.y, 8, ob.x, ob.y, haloR);
    halo.addColorStop(0, active ? `rgba(255,120,90,${0.28 + pulse * 0.12})` : ready ? `rgba(100,240,255,${0.28 + pulse * 0.16})` : 'rgba(80,120,255,0.08)');
    halo.addColorStop(1, 'rgba(80,120,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(ob.x - haloR, ob.y - haloR, haloR * 2, haloR * 2);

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
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.arc(ob.x, ob.y, 28, -Math.PI / 2, end);
      ctx.stroke();
      ctx.restore();
    }
    // inner disc
    const disc = ctx.createRadialGradient(ob.x - 8, ob.y - 9, 2, ob.x, ob.y, 27);
    disc.addColorStop(0, active ? '#40203a' : ready ? '#1b3556' : '#1a2048');
    disc.addColorStop(1, '#080b1e');
    ctx.beginPath();
    ctx.arc(ob.x, ob.y, 23.5, 0, Math.PI * 2);
    ctx.fillStyle = disc;
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(255,150,120,0.65)' : ready ? 'rgba(130,245,255,0.7)' : 'rgba(130,150,230,0.25)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (active) {
      ctx.font = HUD_FONT(700, 19);
      ctx.fillStyle = '#ffe1c9';
      traceBolt(ctx, ob.x, ob.y - 4, 9.5);
      ctx.fill();
      ctx.font = HUD_FONT(700, 8.5);
      ctx.fillStyle = '#ffb596';
      ctx.fillText(`${Math.max(0, game.overdriveTime).toFixed(1)}s`, ob.x, ob.y + 14);
    } else if (ready) {
      ctx.font = HUD_FONT(700, 17);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('OD', ob.x, ob.y - 4);
      ctx.font = HUD_FONT(700, 8.5);
      ctx.fillStyle = `rgba(255,225,150,${0.65 + pulse * 0.35})`;
      spacedText(ctx, 'GO', ob.x, ob.y + 12, 1.2, 'center');
    } else {
      ctx.font = HUD_FONT(700, 14);
      ctx.fillStyle = 'rgba(205,220,255,0.8)';
      ctx.fillText(`${Math.floor(run.meter)}%`, ob.x, ob.y - 3);
      ctx.font = HUD_FONT(600, 7.5);
      ctx.fillStyle = 'rgba(140,165,225,0.72)';
      spacedText(ctx, 'CHARGE', ob.x, ob.y + 11, 0.8, 'center');
    }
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
