// RICOCORE — headless game engine. No DOM, no canvas, no audio: deterministic and testable.
import {
  WORLD_WIDTH, GRID, BRICK_W, BRICK_H, ROW_STEP, UPGRADES, RARITY,
  getCore, getSectorBlueprint, TYPE_SCORE, BRICK_TYPES,
} from './data.js';

const TAU = Math.PI * 2;
const BALL_R = 5.5;
const CORE_HALF_H = 9;
const BOSS_W = 112;
const BOSS_H = 42;
const MAX_BALLS = 7;
const SERVE_AUTO_DELAY = 2.4;
const DRAIN_SERVE_DELAY = 1.35;
const TURRET_HAZARD_CAP = 6;
const MILESTONES = ['RAMPAGE', 'UNSTOPPABLE', 'ANNIHILATION', 'GODLIKE', 'RICO GOD'];

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Small, fast, deterministic PRNG. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSeed() {
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export class Game {
  /**
   * @param {object} opts
   * @param {string} [opts.coreId]
   * @param {object} [opts.perks] map of perk id -> level
   * @param {number} [opts.seed]
   * @param {(type:string, payload:object)=>void} [opts.onEvent]
   * @param {number} [opts.W]
   * @param {number} [opts.H]
   * @param {number} [opts.fieldTop] logical y where bricks begin
   * @param {number} [opts.coreY] logical y of the core centre
   * @param {number} [opts.safeTop] logical top HUD inset (kept for the renderer)
   * @param {number} [opts.safeBottom] logical bottom safe inset
   */
  constructor(opts = {}) {
    this.seed = opts.seed ?? makeSeed();
    this.rng = mulberry32(this.seed);
    this.emit = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};
    this.perks = { ...(opts.perks || {}) };
    this.autoServe = opts.autoServe !== false;

    this.W = opts.W ?? WORLD_WIDTH;
    this.H = opts.H ?? 820;
    this.safeTop = opts.safeTop ?? 28;
    this.safeBottom = opts.safeBottom ?? 12;
    this.fieldTop = opts.fieldTop ?? this.safeTop + 88;
    this.coreY = opts.coreY ?? this.H - 136 - this.safeBottom;
    this.wallTop = this.fieldTop - 8;

    this.coreId = opts.coreId;
    this.state = 'idle';
    this.run = null;
    this.result = null;
    this.draft = null;

    this.core = { x: this.W / 2, targetX: this.W / 2, halfW: 48, speed: 680 };
    this.bricks = [];
    this.balls = [];
    this.pickups = [];
    this.hazards = [];
    this.boss = null;
    this.modifier = null;
    this.blueprint = null;
    this.docked = false;
    this.serveTimer = 0;
    this.aimAngle = -Math.PI / 2;
    this.invuln = 0;
    this.time = 0;
    this.clearTimer = 0;
    this.overdrive = false;
    this.overdriveTime = 0;
    this.overdriveMax = 7.5;
    this.comboTimer = 0;
    this.nextTeslaAt = 8;
    this.hazardTimer = 2;
    this._nextBallId = 1;
    this._nextBrickId = 1;
    this._nextPickupId = 1;
    this._bricksThisLevel = 0;
    this._bricksClearedThisLevel = 0;
  }

  // -------------------------------------------------------------------------
  // Run lifecycle
  // -------------------------------------------------------------------------
  newRun(coreId = this.coreId || 'nova', perks = this.perks) {
    const core = getCore(coreId);
    this.coreId = core.id;
    this.core = { x: this.W / 2, targetX: this.W / 2, halfW: 48, speed: 680 };
    this.perks = { ...(perks || {}) };
    this.result = null;
    this.draft = null;
    this.overdrive = false;
    this.overdriveTime = 0;
    this.invuln = 0.6;
    this.comboTimer = 0;
    this.nextTeslaAt = 8;
    this.time = 0;

    // Every core carries its own starting mutations.
    const stacks = { ...(core.startStacks || {}) };
    // Armory Link hands out free random mutations at the start of a run.
    const armory = Math.max(0, Math.min(3, this.stPerk('armory')));
    for (let i = 0; i < armory; i++) {
      const pool = Object.keys(UPGRADES).filter((id) => id !== 'surge' && (stacks[id] || 0) < UPGRADES[id].max);
      if (!pool.length) break;
      const id = pool[Math.floor(this.rng() * pool.length)];
      stacks[id] = (stacks[id] || 0) + 1;
    }

    const maxHearts = Math.min(8, core.hearts + (this.stPerk('hull') > 0 ? 1 : 0) + (stacks.heart || 0));
    this.run = {
      coreId: core.id,
      hearts: maxHearts,
      maxHearts,
      score: 0,
      shards: 0,
      level: 1,
      combo: 0,
      comboMax: 0,
      bricksBroken: 0,
      shots: 0,
      shields: 0,
      reviveUsed: false,
      reviveAvailable: this.stPerk('revive') > 0,
      stacks,
      meter: 0,
      sectorsCleared: 0,
      bossesKilled: 0,
      damageTaken: 0,
      duration: 0,
      leechAcc: 0,
      bloomAcc: 0,
      odCount: 0,
    };
    this.run.meter = clamp(this.stPerk('charge') * 25 + (core.startOverdrive || 0), 0, 100);
    this.hazardTimer = 2;
    this.beginLevel(1);
    return this.run;
  }

  /** Applies a mutation pick during the draft and advances to the next sector. */
  chooseUpgrade(id) {
    if (this.state !== 'draft' || !this.draft) return false;
    const pick = this.draft.find((c) => c.id === id);
    if (!pick) return false;
    const def = UPGRADES[pick.id];
    const stacks = this.run.stacks;
    stacks[pick.id] = Math.min(def.max, (stacks[pick.id] || 0) + 1);
    if (pick.id === 'heart') {
      this.run.maxHearts = Math.min(8, this.run.maxHearts + 1);
      this.run.hearts = Math.min(this.run.maxHearts, this.run.hearts + 1);
    }
    this.draft = null;
    this.emit('upgrade', { id: pick.id, stacks: stacks[pick.id] });
    this.beginLevel(this.run.level + 1);
    return true;
  }

  beginLevel(level) {
    const run = this.run;
    run.level = level;
    const blue = getSectorBlueprint(level);
    this.blueprint = blue;
    this.modifier = blue.modifier || null;
    this._buildBricks(blue);
    this.balls = [];
    this.pickups = [];
    this.hazards = [];
    this.hazardTimer = blue.isBoss ? 2.2 : 0;
    this.hazardVolley = 0;
    this.core.x = this.W / 2;
    this.core.targetX = this.W / 2;
    this.core.halfW = this.paddleHalf();
    this.core.speed = 680 * (1 + 0.18 * this.st('volt'));
    this.state = 'playing';
    this.docked = true;
    this.serveTimer = level === 1 ? 2.8 : SERVE_AUTO_DELAY;
    this.aimAngle = this.defaultAim();
    this.invuln = 0.7;
    run.combo = 0;
    run.comboMax = Math.max(run.comboMax, 0);
    this.comboTimer = 0;
    this.nextTeslaAt = 8;
    this.overdrive = false;
    this.overdriveTime = 0;
    this.time = 0;
    run.shields = this.st('aegis');
    this.emit('levelstart', {
      level,
      name: blue.name,
      isBoss: blue.isBoss,
      bossHp: blue.bossHp,
      bossTier: blue.bossTier,
      bricks: this.bricks.length,
      modifier: blue.modifier || null,
    });
  }

  _buildBricks(blue) {
    const bricks = [];
    let id = 0;
    let armoredHp = blue.level >= 15 ? 3 : 2;
    if (this.modifier === 'glass') armoredHp = Math.max(1, armoredHp - 1);
    blue.rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === '.' || ch === ' ') continue;
        const type = BRICK_TYPES[ch] || 'normal';
        let hp = 1;
        if (type === 'armored') hp = armoredHp;
        else if (type === 'reactor') hp = 2;
        bricks.push({
          id: ++id,
          type,
          x: GRID.side + c * (BRICK_W + GRID.gap),
          y: this.fieldTop + GRID.topOffset + r * ROW_STEP,
          w: BRICK_W,
          h: BRICK_H,
          hp,
          maxHp: hp,
          row: r,
          col: c,
          alive: true,
          flash: 0,
          boss: false,
          burn: 0,
          burnTick: 0,
          fire: type === 'turret' ? 2.6 + c * 0.45 + r * 0.2 : 0,
        });
      }
    });
    this.boss = null;
    if (blue.isBoss) {
      const minX = GRID.side + 2 * (BRICK_W + GRID.gap);
      const maxX = this.W - GRID.side - 2 * (BRICK_W + GRID.gap) - BOSS_W;
      // Sit below the top rail so the boss health bar and name have clean air above them.
      const baseY = this.fieldTop + GRID.topOffset + 15;
      const boss = {
        id: ++id,
        type: 'boss',
        x: (minX + maxX) / 2,
        y: baseY,
        baseY,
        minX,
        maxX,
        w: BOSS_W,
        h: BOSS_H,
        hp: blue.bossHp,
        maxHp: blue.bossHp,
        row: -1,
        col: -1,
        alive: true,
        flash: 0,
        boss: true,
        tier: blue.bossTier,
        phase: 0,
        burn: 0,
        burnTick: 0,
        fire: 0,
      };
      bricks.push(boss);
      this.boss = boss;
    }
    this.bricks = bricks;
    this._bricksThisLevel = bricks.length;
    this._bricksClearedThisLevel = 0;
  }

  get draftPoolEmpty() {
    return false;
  }

  // -------------------------------------------------------------------------
  // Player actions
  // -------------------------------------------------------------------------
  setCoreTarget(x) {
    const half = this.core.halfW;
    this.core.targetX = clamp(x, half, this.W - half);
  }

  /** Sets the launch angle from a playfield point (upper-field aim). */
  setAimAt(x, y) {
    const ox = this.core.x;
    const oy = this.coreY - 16;
    const dx = x - ox;
    const dy = y - oy;
    if (dy > -12) {
      this.aimAngle = this.defaultAim();
      return this.aimAngle;
    }
    let ang = Math.atan2(dy, dx);
    ang = clamp(ang, -Math.PI + 0.2, -0.2);
    this.aimAngle = ang;
    return ang;
  }

  setAimAngle(angle) {
    this.aimAngle = clamp(angle, -Math.PI + 0.2, -0.2);
    return this.aimAngle;
  }

  defaultAim() {
    const lv = this.run ? this.run.level : 1;
    return -Math.PI / 2 + 0.19 * Math.sin(lv * 2.17 + this.seed * 0.0001);
  }

  /** Aim at a world point and serve immediately. */
  launchAt(x, y) {
    if (this.state !== 'playing' || !this.run) return false;
    if (this.docked) {
      this.setAimAt(x, y);
      return this.serve();
    }
    return false;
  }

  serve() {
    if (this.state !== 'playing' || !this.run || !this.docked) return false;
    this.docked = false;
    const core = getCore(this.coreId);
    const count = clamp(1 + core.startBalls + this.st('twin'), 1, MAX_BALLS);
    const offsets = {
      1: [0],
      2: [-0.14, 0.14],
      3: [-0.23, 0, 0.23],
      4: [-0.3, -0.1, 0.1, 0.3],
      5: [-0.36, -0.18, 0, 0.18, 0.36],
      6: [-0.42, -0.25, -0.08, 0.08, 0.25, 0.42],
      7: [-0.48, -0.32, -0.16, 0, 0.16, 0.32, 0.48],
    }[count] || [0];
    const speed = this.currentBallSpeed();
    const x0 = this.core.x;
    const y0 = this.coreY - 16;
    for (let i = 0; i < count; i++) {
      const ang = clamp(this.aimAngle + offsets[i], -Math.PI + 0.16, -0.16);
      this.balls.push({
        id: this._nextBallId++,
        x: x0 + (i - (count - 1) / 2) * 7,
        y: y0,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        r: BALL_R,
        lastBrick: 0,
        ignoreTimer: 0,
        rally: 0,
        lost: false,
      });
    }
    this.run.shots += 1;
    this.emit('launch', { count, aimAngle: this.aimAngle });
    return true;
  }

  activateOverdrive() {
    if (this.state !== 'playing' || !this.run) return false;
    if (this.overdrive || this.run.meter < 100) return false;
    const oldSpeed = this.currentBallSpeed();
    this.overdrive = true;
    this.overdriveMax = 7.5 + 2.5 * this.st('overclk');
    this.overdriveTime = this.overdriveMax;
    this.run.meter = 100;
    this.run.odCount += 1;
    const newSpeed = this.currentBallSpeed();
    this._rescaleBalls(oldSpeed, newSpeed);
    this.emit('overdrive', { duration: this.overdriveMax });

    // SUPERNOVA: the Overdrive ignition itself becomes a field-wide blast.
    const nova = this.st('supernova');
    if (nova > 0) {
      this.emit('supernova', { x: this.core.x, y: this.coreY, bricks: this.aliveBrickCount });
      const dmg = 2 * nova;
      for (const b of [...this.bricks]) {
        if (b.alive) {
          this.hitBrick(b, b.boss ? dmg : dmg, 'supernova', {
            x: b.x + b.w / 2, y: b.y + b.h / 2,
          });
        }
      }
    }
    return true;
  }

  endOverdrive() {
    if (!this.overdrive) return;
    const oldSpeed = this.currentBallSpeed();
    this.overdrive = false;
    this.overdriveTime = 0;
    if (this.run) this.run.meter = 0;
    this._rescaleBalls(oldSpeed, this.currentBallSpeed());
    this.emit('overdriveend');
  }

  _rescaleBalls(oldSpeed, newSpeed) {
    if (!(oldSpeed > 0) || !(newSpeed > 0)) return;
    const k = newSpeed / oldSpeed;
    for (const ball of this.balls) {
      if (ball.lost) continue;
      ball.vx *= k;
      ball.vy *= k;
    }
  }

  /** Called by the app when the page goes to the background — pauses the run via the UI. */
  // (No engine-side pause state is needed; the app simply stops calling update.)

  // -------------------------------------------------------------------------
  // Update loop
  // -------------------------------------------------------------------------
  update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    if (this.state === 'levelclear') {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        this.state = 'draft';
        this.draft = this.rollDraft();
        this.emit('draft', { cards: this.draft });
      }
      return;
    }
    if (this.state !== 'playing' || !this.run) return;

    this.run.duration += dt;
    this.time += dt;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    this._moveCore(dt);

    if (this.docked) {
      this.serveTimer -= dt;
      if (this.autoServe && this.serveTimer <= 0) this.serve();
      return;
    }

    // Combo decay stops while Overdrive burns.
    if (!this.overdrive && this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        if (this.run.combo > 0) {
          this.run.combo = 0;
          this.emit('comboend');
        }
      }
    }
    if (this.overdrive) {
      this.overdriveTime -= dt;
      if (this.overdriveTime <= 0) this.endOverdrive();
    }

    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (this.state !== 'playing') break;
      this._step(h);
    }
  }

  _moveCore(dt) {
    const maxMove = this.core.speed * dt;
    const dx = this.core.targetX - this.core.x;
    if (Math.abs(dx) <= maxMove) this.core.x = this.core.targetX;
    else this.core.x += Math.sign(dx) * maxMove;
    this.core.x = clamp(this.core.x, this.core.halfW, this.W - this.core.halfW);
  }

  _step(dt) {
    // Boss patrol
    if (this.boss && this.boss.alive) {
      const b = this.boss;
      b.phase = b.maxHp > 0 ? b.hp / b.maxHp : 0;
      const phase2 = b.phase <= 0.45;
      const t = this.time;
      b.x = b.minX + (b.maxX - b.minX) * (0.5 + 0.5 * Math.sin(t * (phase2 ? 1.3 : 0.92)));
      b.y = b.baseY + Math.sin(t * 1.8) * 2;
    }

    // Balls
    if (this.balls.length) {
      for (const ball of this.balls) {
        if (!ball.lost) this._updateBall(ball, dt);
      }
      this.balls = this.balls.filter((b) => !b.lost);
    }
    if (this.state !== 'playing') return;

    // Burning bricks (PYRE): damage over time
    if (this.bricks.length) {
      for (const b of [...this.bricks]) {
        if (!b.alive || !(b.burn > 0)) continue;
        b.burn = Math.max(0, b.burn - dt);
        b.burnTick -= dt;
        if (b.burnTick <= 0 && b.alive) {
          b.burnTick = 0.6;
          this.hitBrick(b, 1, 'burn', { x: b.x + b.w / 2, y: b.y + b.h / 2 });
        }
      }
      if (this.state !== 'playing') return;
    }

    // Turret bricks fire slow shots at the core
    for (const b of this.bricks) {
      if (!b.alive || b.type !== 'turret') continue;
      b.fire -= dt;
      if (b.fire <= 0) {
        b.fire = 6.2 + this.rng() * 1.4;
        if (this.hazards.length < TURRET_HAZARD_CAP) {
          const hx = b.x + b.w / 2;
          const hy = b.y + b.h + 4;
          this.hazards.push({
            x: hx, y: hy, vx: 0, vy: 80 + Math.min(50, (this.run ? this.run.level : 1) * 1.6),
            r: 6.5, alive: true, t: 0, kind: 'turret',
          });
          this.emit('turretfire', { x: hx, y: hy });
        }
      }
    }

    // Hazards (boss fire, turret shots)
    if (this.hazards.length) {
      this._updateHazards(dt);
      if (this.state !== 'playing') return;
    }

    // Boss cannon
    if (this.boss && this.boss.alive) {
      this.hazardTimer -= dt;
      if (this.hazardTimer <= 0) this._bossFire();
    }

    // Shard pickups
    if (this.pickups.length) this._updatePickups(dt);

    // Clean up dead bricks, cool flashes
    if (this.bricks.some((b) => !b.alive)) this.bricks = this.bricks.filter((b) => b.alive);
    for (const b of this.bricks) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 10);

    if (this.bricks.length === 0) {
      this.finishLevel();
      return;
    }

    // All balls gone → drain
    if (this.balls.length === 0 && !this.docked) {
      this._handleDrain();
    }
  }

  _updateBall(ball, dt) {
    const r = ball.r;
    const W = this.W;

    // GRAVITY WELL: rising orbs curve toward the nearest brick (speed is preserved).
    const grav = this.st('gravity');
    if (grav > 0 && ball.vy < 0 && this.bricks.length) {
      let best = null;
      let bestD = Infinity;
      for (const b of this.bricks) {
        if (!b.alive) continue;
        const dx = b.x + b.w / 2 - ball.x;
        const dy = b.y + b.h / 2 - ball.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = b; }
      }
      if (best) {
        const sp = Math.hypot(ball.vx, ball.vy) || 1;
        const cur = Math.atan2(ball.vy, ball.vx);
        const want = Math.atan2(best.y + best.h / 2 - ball.y, best.x + best.w / 2 - ball.x);
        let diff = want - cur;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        const na = cur + clamp(diff, -1.2, 1.2) * Math.min(1, 0.95 * grav) * dt;
        ball.vx = Math.cos(na) * sp;
        ball.vy = Math.sin(na) * sp;
      }
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.ignoreTimer > 0) ball.ignoreTimer = Math.max(0, ball.ignoreTimer - dt);

    // Walls
    if (ball.x < r) {
      ball.x = r;
      ball.vx = Math.abs(ball.vx);
      this.emit('wall', { x: 0, y: ball.y });
    } else if (ball.x > W - r) {
      ball.x = W - r;
      ball.vx = -Math.abs(ball.vx);
      this.emit('wall', { x: W, y: ball.y });
    }
    if (ball.y < this.wallTop + r) {
      ball.y = this.wallTop + r;
      ball.vy = Math.abs(ball.vy);
      this.emit('wall', { x: ball.x, y: this.wallTop });
    }

    // Core (paddle)
    const halfW = this.core.halfW;
    if (ball.vy > 0) {
      const top = this.coreY - CORE_HALF_H;
      if (
        ball.y + r >= top &&
        ball.y < this.coreY + r + 8 &&
        Math.abs(ball.x - this.core.x) <= halfW + r
      ) {
        const rel = clamp((ball.x - this.core.x) / halfW, -1, 1);
        const ang = rel * 1.02;
        const sp = Math.hypot(ball.vx, ball.vy) || this.currentBallSpeed();
        ball.vx = Math.sin(ang) * sp;
        ball.vy = -Math.cos(ang) * sp;
        ball.y = top - r - 0.1;
        ball.lastBrick = 0;
        ball.ignoreTimer = 0;
        ball.rally = 0;
        this.emit('paddle', { rel, x: ball.x, y: top });
      }
    }

    // Bricks
    if (ball.y + r >= this.fieldTop + GRID.topOffset - 2 || ball.vy < 0) {
      const pierceBase = getCore(this.coreId).pierce + 0.25 * this.st('shatter');
      for (const b of this.bricks) {
        if (!b.alive) continue;
        if (ball.ignoreTimer > 0 && ball.lastBrick === b.id) continue;
        if (
          ball.x + r <= b.x || ball.x - r >= b.x + b.w ||
          ball.y + r <= b.y || ball.y - r >= b.y + b.h
        ) continue;

        const left = ball.x + r - b.x;
        const right = b.x + b.w - (ball.x - r);
        const top = ball.y + r - b.y;
        const bottom = b.y + b.h - (ball.y - r);
        const overlapX = Math.min(left, right);
        const overlapY = Math.min(top, bottom);
        let nx = 0;
        let ny = 0;
        if (overlapX < overlapY) nx = ball.x < b.x + b.w / 2 ? -1 : 1;
        else ny = ball.y < b.y + b.h / 2 ? -1 : 1;

        const pierce = this.overdrive || this.rng() < pierceBase;
        if (pierce) {
          ball.lastBrick = b.id;
          ball.ignoreTimer = 0.22;
        } else {
          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            ball.vx -= 2 * vn * nx;
            ball.vy -= 2 * vn * ny;
          }
          const push = (overlapX < overlapY ? overlapX : overlapY) + 0.08;
          ball.x += nx * push;
          ball.y += ny * push;
          // Never let a bounce turn into a dead horizontal crawl.
          const sp = Math.hypot(ball.vx, ball.vy);
          if (sp > 0) {
            const minVy = sp * 0.2;
            if (Math.abs(ball.vy) < minVy) {
              const sign = ball.vy < 0 || (ball.vy === 0 && ny < 0) ? -1 : 1;
              ball.vy = sign * minVy;
              const vxAbs = Math.sqrt(Math.max(1, sp * sp - ball.vy * ball.vy));
              ball.vx = (ball.vx < 0 ? -1 : 1) * vxAbs;
            }
          }
        }

        let dmg = 1 + this.st('heavy');
        if (this.overdrive) dmg *= 2;
        if (this.st('berserk') > 0 && this.run && this.run.hearts <= 1) dmg = Math.ceil(dmg * 1.5);
        if (this.rng() < 0.12 * this.st('crit')) {
          dmg *= 2;
          this.emit('crit', { x: ball.x, y: ball.y });
        }
        ball.rally += 1;
        const impact = { x: ball.x - nx * r, y: ball.y - ny * r, nx, ny, pierce };
        this.hitBrick(b, dmg, 'ball', impact);
        if (!pierce) break;
      }
    }

    // Ball lost below the screen
    if (ball.y - r > this.H + 14) ball.lost = true;
  }

  _updateHazards(dt) {
    const halfW = this.core.halfW;
    const top = this.coreY - 10;
    const bottom = this.coreY + 13;
    for (const hz of this.hazards) {
      if (!hz.alive) continue;
      hz.t += dt;
      hz.x += hz.vx * dt;
      hz.y += hz.vy * dt;

      // Can be sniped by a ball
      for (const ball of this.balls) {
        if (ball.lost) continue;
        const dx = ball.x - hz.x;
        const dy = ball.y - hz.y;
        const rr = ball.r + hz.r;
        if (dx * dx + dy * dy <= rr * rr) {
          this._destroyHazard(hz, 'ball');
          break;
        }
      }
      if (!hz.alive) continue;

      // Core contact
      if (
        hz.y + hz.r >= top && hz.y - hz.r <= bottom &&
        Math.abs(hz.x - this.core.x) <= halfW + hz.r
      ) {
        hz.alive = false;
        if (this.overdrive) {
          // During Overdrive the core burns boss fire on contact: no damage, bonus points.
          this._destroyHazard(hz, 'core');
        } else if (this.invuln <= 0) {
          this._loseHeart('hazard');
        } else {
          this.emit('deflect', { x: hz.x, y: hz.y });
        }
        if (this.state !== 'playing') {
          this.hazards = this.hazards.filter((h) => h.alive);
          return;
        }
        continue;
      }
      if (hz.y - hz.r > this.H + 16) hz.alive = false;
    }
    this.hazards = this.hazards.filter((h) => h.alive);
  }

  _bossFire() {
    const b = this.boss;
    if (!b || !b.alive) return;
    const phase2 = b.phase <= 0.45;
    // Cap live hazards so the arena stays readable. Phase 2 fires faster, and
    // higher-tier bosses mix straight volleys, aimed shots and spreads.
    const cap = 2 + Math.min(2, Math.floor((b.tier - 1) / 2));
    if (this.hazards.length >= cap) {
      this.hazardTimer = 0.9;
      return;
    }
    this.hazardVolley = (this.hazardVolley || 0) + 1;
    this.hazardTimer = phase2 ? 2.0 : 2.65;
    const volley = this.hazardVolley;

    let kind = 'straight';
    if (phase2 && b.tier >= 2) kind = volley % 2 === 0 ? 'aimed' : 'spread';
    else if (b.tier >= 3) kind = volley % 2 === 0 ? 'aimed' : 'spread';
    else if (b.tier >= 2) kind = volley % 3 === 0 ? 'aimed' : 'straight';

    const y = b.y + b.h + 5;
    const shots = [];
    const make = (x, vx, vy, r) => {
      shots.push({
        x: clamp(x, 14, this.W - 14), y, vx, vy, r, alive: true, t: this.rng() * 2, kind,
      });
    };

    if (kind === 'spread') {
      const x = clamp(b.x + b.w / 2, 44, this.W - 44);
      const vy = 92 + b.tier * 5;
      for (const off of [-36, 0, 36]) make(x + off * 0.3, off, vy, 7);
    } else if (kind === 'aimed') {
      const x = clamp(b.x + (volley % 2 === 0 ? 22 : b.w - 22), 20, this.W - 20);
      const vy = 108 + b.tier * 6;
      const tHit = Math.max(0.2, (this.coreY - y) / vy);
      // Lead the core's current position, but never perfectly: the player can always dodge.
      const lead = clamp((this.core.x - x) / tHit, -130, 130);
      make(x, lead, vy, 7.5);
    } else {
      const count = phase2 && volley % 3 === 0 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const fromLeft = count === 1 ? volley % 2 === 0 : i % 2 === 0;
        const x = b.x + (fromLeft ? 20 : b.w - 20) + (this.rng() - 0.5) * 10;
        const vy = 84 + b.tier * 5 + this.rng() * 12;
        make(x, (this.rng() - 0.5) * 14, vy, 7.5);
      }
    }
    for (const s of shots) this.hazards.push(s);
    this.emit('bossfire', { x: b.x + b.w / 2, y: b.y + b.h, phase2, count: shots.length, kind });
  }

  _destroyHazard(hz, source) {
    if (!hz.alive) return;
    hz.alive = false;
    const pts = Math.round(20 * this.comboMult() * this.globalScoreMul());
    this.run.score += pts;
    this.addMeter(4);
    this.emit('hazarddestroyed', { x: hz.x, y: hz.y, points: pts, source });
  }

  _updatePickups(dt) {
    const halfW = this.core.halfW;
    const magnet = this.st('magnet');
    const reachX = halfW + 9 + magnet * 56;
    const reachTop = this.coreY - 28 - magnet * 72;
    const reachBottom = this.coreY + 15;
    for (const p of this.pickups) {
      if (!p.alive) continue;
      p.t += dt;
      p.x += p.vx * dt;
      p.vx *= 0.985;
      p.y += p.vy * dt;
      if (p.x < 12) { p.x = 12; p.vx = Math.abs(p.vx) * 0.4; }
      if (p.x > this.W - 12) { p.x = this.W - 12; p.vx = -Math.abs(p.vx) * 0.4; }
      if (
        p.y >= reachTop && p.y <= reachBottom &&
        Math.abs(p.x - this.core.x) <= reachX
      ) {
        p.alive = false;
        this._collectPickup(p);
        if (this.state !== 'playing') return;
      } else if (p.y > this.H + 16) {
        p.alive = false;
        this.emit('shardlost', { x: p.x, y: this.H - 8 });
      }
    }
    this.pickups = this.pickups.filter((p) => p.alive);
  }

  _collectPickup(p) {
    const value = Math.max(1, Math.round(p.units * this.shardMul()));
    this.run.shards += value;
    const pts = Math.round(15 * this.globalScoreMul());
    this.run.score += pts;
    this.addMeter(2.5);
    this.emit('shard', { x: p.x, y: p.y, value, units: p.units });
  }

  spawnPickup(x, y, units = 3) {
    this.pickups.push({
      id: this._nextPickupId++,
      x: clamp(x, 16, this.W - 16),
      y,
      vx: (this.rng() - 0.5) * 70,
      vy: 104 + this.rng() * 34,
      units,
      t: this.rng() * 2,
      alive: true,
    });
  }

  // -------------------------------------------------------------------------
  // Damage, scoring, upgrades
  // -------------------------------------------------------------------------
  hitBrick(brick, dmg, source = 'ball', info = {}) {
    if (!brick || !brick.alive) return false;
    // Monoliths shrug off ordinary ball hits. Blasts, chains, bolts, supernova and
    // Overdrive all crack them open.
    if (brick.type === 'monolith' && source === 'ball' && !this.overdrive) {
      brick.flash = Math.max(brick.flash, 0.5);
      this.addMeter(0.7);
      this.emit('brickhit', {
        brick, x: info.x ?? brick.x + brick.w / 2, y: info.y ?? brick.y + brick.h / 2,
        source: 'monolith', hp: brick.hp, maxHp: brick.maxHp, boss: false,
      });
      return false;
    }
    brick.hp -= dmg;
    brick.flash = 1;
    if (brick.hp > 0) {
      this.emit('brickhit', {
        brick, x: info.x ?? brick.x + brick.w / 2, y: info.y ?? brick.y + brick.h / 2,
        source, hp: brick.hp, maxHp: brick.maxHp, boss: brick.boss,
      });
      this.addMeter(1.15);
      return false;
    }
    brick.hp = 0;
    brick.alive = false;
    this._bricksClearedThisLevel += 1;
    this._afterBrickDestroyed(brick, source, info);
    return true;
  }

  _afterBrickDestroyed(brick, source, info) {
    const run = this.run;
    const cx = brick.x + brick.w / 2;
    const cy = brick.y + brick.h / 2;
    run.bricksBroken += 1;
    run.combo += 1;
    if (run.combo > run.comboMax) run.comboMax = run.combo;
    this.comboTimer = (3.3 + (this.overdrive ? 0.2 : 0))
      * (this.modifier === 'fury' ? 0.8 : 1)
      * (1 + 0.15 * this.st('frenzy'));

    if (this.overdrive) {
      this.overdriveTime = Math.min(this.overdriveMax * 1.35, this.overdriveTime + 0.035);
    }

    const mult = this.comboMult();
    const base = TYPE_SCORE[brick.type] || 25;
    const pts = Math.round(base * mult * this.globalScoreMul() * (this.overdrive ? 2 : 1));
    run.score += pts;
    this.addMeter(brick.type === 'boss' ? 8 : 3.6);

    // Shard drops: crystals, reactors, scavenger and shard bloom.
    const bloom = this.st('bloom');
    if (brick.type === 'crystal') {
      this.spawnPickup(cx, cy, 3 + 2 * bloom);
    } else if (brick.type === 'reactor') {
      this.spawnPickup(cx - 7, cy, 1);
      this.spawnPickup(cx, cy, 1);
      this.spawnPickup(cx + 7, cy, 1);
    } else if (!brick.boss && this.st('scav') > 0 && this.rng() < 0.2 * this.st('scav')) {
      this.spawnPickup(cx, cy, 1);
    }
    if (bloom > 0 && !brick.boss) {
      run.bloomAcc += 1;
      if (run.bloomAcc >= 12) {
        run.bloomAcc = 0;
        this.spawnPickup(cx, cy, 1);
      }
    }

    // LEECH CORE: steady repairs as the chain grows.
    const leech = this.st('leech');
    if (leech > 0 && !brick.boss) {
      run.leechAcc += 1;
      const need = leech >= 2 ? 18 : 30;
      if (run.leechAcc >= need) {
        run.leechAcc = 0;
        if (run.hearts < run.maxHearts) {
          run.hearts += 1;
          this.emit('heal', { hearts: run.hearts, x: cx, y: cy });
        }
      }
    }

    this.emit('brickdestroyed', {
      brick, points: pts, mult, source,
      x: info.x ?? cx, y: info.y ?? cy,
      overdrive: this.overdrive,
    });

    if (run.combo % 10 === 0) {
      const tier = Math.floor(run.combo / 10);
      this.emit('milestone', {
        combo: run.combo,
        label: MILESTONES[Math.min(MILESTONES.length - 1, tier - 1)],
      });
    }

    if (brick.type === 'bomb') {
      this._explodeBrick(brick, 2, 'bomb', 1.28);
    } else if (brick.type === 'reactor') {
      this._explodeBrick(brick, 1, 'blast', 1.05);
    } else if (
      !brick.boss && source !== 'blast' && source !== 'bossblast' && source !== 'burn' &&
      this.st('fission') > 0 && this.rng() < 0.14 * this.st('fission')
    ) {
      this._explodeBrick(brick, 1, 'blast', 1.02);
    }

    // ARC LASH: lightning jumps from the broken brick to its nearest neighbours.
    const chain = this.st('chain');
    if (chain > 0 && !brick.boss && source !== 'chain') {
      const targets = this.bricks
        .filter((b) => b.alive && b.id !== brick.id)
        .map((b) => ({ b, d: Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy) }))
        .filter((t) => t.d <= 170)
        .sort((a, b) => a.d - b.d)
        .slice(0, 1 + chain);
      for (const { b: t } of targets) {
        if (!t.alive) continue;
        const tx = t.x + t.w / 2;
        const ty = t.y + t.h / 2;
        this.emit('chain', { fromX: cx, fromY: cy, toX: tx, toY: ty });
        this.hitBrick(t, 1, 'chain', { x: tx, y: ty });
      }
    }

    // PYRE: broken bricks can ignite everything around them.
    const pyre = this.st('pyre');
    if (pyre > 0 && !brick.boss && source !== 'burn' && this.rng() < Math.min(1, 0.22 * pyre)) {
      const rx = (BRICK_W + GRID.gap) * 2.05;
      const ry = ROW_STEP * 2.05;
      const lit = [];
      for (const t of this.bricks) {
        if (!t.alive || t.boss || t.id === brick.id || t.burn > 0) continue;
        if (Math.abs(t.x + t.w / 2 - cx) <= rx && Math.abs(t.y + t.h / 2 - cy) <= ry) {
          t.burn = 1.6;
          t.burnTick = 0.3 + this.rng() * 0.2;
          lit.push({ x: t.x + t.w / 2, y: t.y + t.h / 2 });
        }
      }
      if (lit.length) this.emit('ignite', { bricks: lit, x: cx, y: cy });
    }

    if (brick.boss) this._onBossDefeated(brick);

    // Tesla link fires at every 8-combo threshold.
    if (this.st('tesla') > 0) {
      let guard = 0;
      while (run.combo >= this.nextTeslaAt && guard < 32) {
        this.nextTeslaAt += 8;
        guard += 1;
        for (let i = 0; i < this.st('tesla'); i++) this._teslaZap();
      }
    } else {
      this.nextTeslaAt = 8 * (Math.floor(run.combo / 8) + 1);
    }
  }

  _explodeBrick(origin, dmg, source, radiusScale) {
    const cx = origin.x + origin.w / 2;
    const cy = origin.y + origin.h / 2;
    const rx = (BRICK_W + GRID.gap) * radiusScale;
    const ry = ROW_STEP * radiusScale;
    this.emit('explosion', {
      x: cx, y: cy, radius: Math.max(rx, ry), source, brickId: origin.id,
    });
    const targets = this.bricks.filter((b) => b.alive && b.id !== origin.id);
    for (const t of targets) {
      const dx = Math.abs(t.x + t.w / 2 - cx);
      const dy = Math.abs(t.y + t.h / 2 - cy);
      if (dx <= rx && dy <= ry) {
        this.hitBrick(t, t.boss ? Math.min(1, dmg) : dmg, source, {
          x: t.x + t.w / 2, y: t.y + t.h / 2,
        });
      }
    }
  }

  _onBossDefeated(boss) {
    const cx = boss.x + boss.w / 2;
    const cy = boss.y + boss.h / 2;
    this.run.bossesKilled += 1;
    this.emit('bossdefeated', { x: cx, y: cy, tier: boss.tier });
    for (const hz of this.hazards) hz.alive = false;
    // Core breach: the boss takes the rest of the grid with it.
    const rest = this.bricks.filter((b) => b.alive && !b.boss);
    for (const b of rest) {
      this.hitBrick(b, 9999, 'bossblast', { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    }
  }

  _teslaZap() {
    const targets = this.bricks.filter((b) => b.alive);
    if (!targets.length) return;
    const idx = Math.min(targets.length - 1, Math.floor(this.rng() * targets.length));
    const t = targets[idx];
    const tx = t.x + t.w / 2;
    const ty = t.y + t.h / 2;
    this.emit('tesla', {
      fromX: this.core.x, fromY: this.coreY - 18, toX: tx, toY: ty,
    });
    this.hitBrick(t, 1, 'tesla', { x: tx, y: ty });
  }

  _handleDrain() {
    const outcome = this._loseHeart('drain');
    if (this.state !== 'playing') return;
    this.docked = true;
    this.serveTimer = DRAIN_SERVE_DELAY;
    this.aimAngle = this.defaultAim();
    this.emit('drain', { outcome });
  }

  _loseHeart(reason) {
    const run = this.run;
    if (!run) return 'none';
    if (reason === 'hazard' && this.invuln > 0) return 'blocked';
    if (reason === 'drain' && run.shields > 0) {
      run.shields -= 1;
      this.invuln = Math.max(this.invuln, 0.9);
      this.emit('shield', { shields: run.shields, x: this.core.x, y: this.coreY });
      return 'shield';
    }
    run.hearts -= 1;
    run.damageTaken += 1;
    this.invuln = 1.6;
    run.combo = 0;
    this.comboTimer = 0;
    this.emit('damage', { reason, hearts: run.hearts, x: this.core.x, y: this.coreY });
    if (run.hearts <= 0) {
      if (run.reviveAvailable && !run.reviveUsed) {
        run.reviveUsed = true;
        run.hearts = 1;
        this.invuln = 2.8;
        this.emit('revive', { hearts: 1, x: this.core.x, y: this.coreY });
        return 'revive';
      }
      run.hearts = 0;
      this._endRun(reason);
      return 'gameover';
    }
    return 'damage';
  }

  finishLevel() {
    if (this.state !== 'playing') return;
    const run = this.run;
    this.state = 'levelclear';
    this.clearTimer = 0.95;
    this.balls = [];
    this.pickups = [];
    this.hazards = [];
    this.docked = false;
    if (this.boss) this.boss.alive = false;
    this.bricks = [];
    const bonus = Math.round(100 * run.level * this.coreScoreMul() * this.perkScoreMul());
    const shardBonus = Math.round((8 + 2 * run.level) * this.shardMul());
    run.score += bonus;
    run.shards += shardBonus;
    run.sectorsCleared += 1;
    run.meter = this.overdrive ? 100 : run.meter;
    this.emit('levelclear', {
      level: run.level,
      bonus,
      shardBonus,
      score: run.score,
      isBoss: !!(this.blueprint && this.blueprint.isBoss),
    });
  }

  _endRun(cause = 'drain') {
    const run = this.run;
    this.state = 'gameover';
    this.docked = false;
    this.balls = [];
    this.pickups = [];
    this.hazards = [];
    const result = {
      score: run.score,
      level: run.level,
      shards: run.shards,
      bricksBroken: run.bricksBroken,
      bestCombo: run.comboMax,
      bossesKilled: run.bossesKilled,
      sectorsCleared: run.sectorsCleared,
      duration: run.duration,
      coreId: run.coreId,
      cause,
      stacks: { ...run.stacks },
      seed: this.seed,
    };
    this.result = result;
    this.emit('gameover', result);
  }

  /** Roll three distinct mutation cards (Surge fills empty slots). */
  rollDraft() {
    const stacks = this.run.stacks;
    const pool = Object.keys(UPGRADES).filter((id) => {
      if (id === 'surge') return false;
      return (stacks[id] || 0) < UPGRADES[id].max;
    });
    const chosen = [];
    while (chosen.length < 3 && pool.length) {
      let total = 0;
      for (const id of pool) total += (RARITY[UPGRADES[id].rarity] || RARITY.common).weight;
      let r = this.rng() * total;
      let pickIdx = 0;
      for (let i = 0; i < pool.length; i++) {
        r -= (RARITY[UPGRADES[pool[i]].rarity] || RARITY.common).weight;
        if (r <= 0) { pickIdx = i; break; }
        pickIdx = i;
      }
      chosen.push(pool.splice(pickIdx, 1)[0]);
    }
    while (chosen.length < 3) chosen.push('surge');
    return chosen.map((id) => {
      const def = UPGRADES[id];
      const have = stacks[id] || 0;
      return {
        id,
        def,
        stacks: have,
        next: have + 1,
      };
    });
  }

  // -------------------------------------------------------------------------
  // Helpers / read-only stats
  // -------------------------------------------------------------------------
  st(id) {
    return (this.run && this.run.stacks[id]) || 0;
  }

  stPerk(id) {
    return (this.perks && this.perks[id]) || 0;
  }

  paddleHalf() {
    const core = getCore(this.coreId);
    const half = 48 * core.paddleMul * (1 + 0.12 * this.stPerk('juggle')) + 16 * this.st('wide');
    return clamp(half, 34, 120);
  }

  comboMult() {
    const combo = (this.run && this.run.combo) || 0;
    const tier = Math.floor(combo / 5);
    if (tier <= 0) return 1;
    let boost = 1;
    if (this.modifier === 'fury') boost += 0.25;
    boost += 0.05 * this.st('frenzy');
    return 1 + tier * boost;
  }

  coreScoreMul() {
    return getCore(this.coreId).scoreMul;
  }

  perkScoreMul() {
    return 1 + 0.1 * this.stPerk('kinetic') + 0.12 * this.st('surge') + 0.08 * this.st('volt');
  }

  globalScoreMul() {
    const mod = this.modifier;
    return this.coreScoreMul() * this.perkScoreMul()
      * (mod === 'rush' ? 1.15 : 1)
      * (mod === 'glass' ? 1.1 : 1);
  }

  shardMul() {
    return (1 + 0.2 * this.stPerk('fortune')) * (1 + 0.4 * this.st('scav')) * (1 + 0.25 * this.st('surge'))
      * (this.modifier === 'hoard' ? 1.5 : 1);
  }

  currentBallSpeed() {
    const core = getCore(this.coreId);
    const lvl = this.run ? this.run.level : 1;
    return Math.min(
      640,
      330 * core.ballSpeedMul * (1 + 0.028 * (lvl - 1)) * (this.overdrive ? 1.06 : 1)
        * (this.modifier === 'rush' ? 1.08 : 1),
    );
  }

  addMeter(amount) {
    if (!this.run || this.overdrive) return;
    const before = this.run.meter;
    const gain = amount
      * (1 + 0.25 * this.st('overclk'))
      * (this.modifier === 'surge' ? 1.35 : 1);
    this.run.meter = Math.min(100, before + gain);
    if (before < 100 && this.run.meter >= 100) this.emit('odready');
  }

  overdriveFraction() {
    if (this.overdrive) return clamp(this.overdriveTime / this.overdriveMax, 0, 1);
    return clamp((this.run && this.run.meter) || 0, 0, 100) / 100;
  }

  get aliveBrickCount() {
    let n = 0;
    for (const b of this.bricks) if (b.alive) n += 1;
    return n;
  }
}

export const ENGINE_CONSTANTS = Object.freeze({
  BALL_R, CORE_HALF_H, BOSS_W, BOSS_H, MAX_BALLS, DRAIN_SERVE_DELAY, TURRET_HAZARD_CAP, TAU,
});
