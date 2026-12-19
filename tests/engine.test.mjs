import test from 'node:test';
import assert from 'node:assert/strict';

import { Game, mulberry32 } from '../web/js/engine.js';
import { UPGRADES, CORES, PERKS, getSectorBlueprint, getCore, NORMAL_LAYOUTS, BRICK_W, BRICK_H } from '../web/js/data.js';
import {
  defaultProfile, normalizeProfile, loadProfile, saveProfile, unlockCore, selectCore,
  buyPerk, perkCost, applyRunResult, PROFILE_KEY,
} from '../web/js/storage.js';

const makeGame = (opts = {}) => new Game({ coreId: 'nova', seed: 12345, onEvent: () => {}, ...opts });

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => map,
  };
}

test('sector blueprints are well formed through 60 levels', () => {
  for (let level = 1; level <= 60; level++) {
    const bp = getSectorBlueprint(level);
    assert.ok(bp.rows.length >= 4);
    for (const row of bp.rows) assert.equal(row.length, 7, `level ${level} row width`);
    assert.equal(bp.isBoss, level % 5 === 0);
    if (bp.isBoss) {
      assert.ok(bp.bossHp > 0);
      assert.equal(bp.rows[0][2], '.');
      assert.equal(bp.rows[0][3], '.');
      assert.equal(bp.rows[0][4], '.');
      assert.equal(bp.rows[1][3], '.');
    } else {
      assert.ok(bp.rows.some((r) => /[#ACB]/.test(r)));
    }
  }
  assert.equal(getSectorBlueprint(1).id, 'first_light');
  assert.equal(getSectorBlueprint(5).isBoss, true);
  assert.equal(getSectorBlueprint(NORMAL_LAYOUTS.length + 3).id, 'first_light');
  assert.equal(getSectorBlueprint(12).id, 'first_light');
});

test('new run starts docked with three hearts and auto-serves', () => {
  const events = [];
  const game = new Game({ coreId: 'nova', seed: 42, onEvent: (t, p) => events.push([t, p]) });
  game.newRun();
  assert.equal(game.state, 'playing');
  assert.equal(game.docked, true);
  assert.equal(game.run.hearts, 3);
  assert.equal(game.run.score, 0);
  assert.equal(game.bricks.length, 28);
  // level 1 blueprint: 28 cells, 2 crystals, 1 bomb
  assert.equal(game.bricks.filter((b) => b.type === 'crystal').length, 2);
  assert.equal(game.bricks.filter((b) => b.type === 'bomb').length, 1);
  assert.ok(events.some(([t]) => t === 'levelstart'));

  game.update(1 / 60);
  assert.equal(game.balls.length, 0, 'auto serve waits ~2.8s at sector start');
  for (let i = 0; i < 190; i++) game.update(1 / 60);
  assert.equal(game.docked, false);
  assert.equal(game.balls.length, 1);
  const ball = game.balls[0];
  assert.ok(ball.vy < 0, 'served ball goes upward');
  assert.ok(Math.hypot(ball.vx, ball.vy) > 300);
  assert.ok(events.some(([t]) => t === 'launch'));
});

test('aiming and launch produce multiple orbs for Vesper', () => {
  const game = makeGame({ coreId: 'vesper' });
  game.newRun();
  assert.equal(game.run.hearts, 2);
  game.setCoreTarget(120);
  game.update(0.5);
  assert.ok(game.launchAt(200, 200));
  assert.equal(game.balls.length, 2);
  assert.ok(game.balls.every((b) => b.vy < 0));
  assert.ok(game.run.shots === 1);
  assert.equal(game.launchAt(200, 200), false, 'cannot serve twice');
});

test('ball destroys a brick, bounces, scores and raises combo', () => {
  const game = makeGame();
  game.newRun();
  game.docked = false;
  const brick = game.bricks.find((b) => b.type === 'normal');
  brick.hp = 1;
  game.bricks = [brick];
  game.boss = null;
  const ball = {
    id: 999, x: brick.x + brick.w / 2, y: brick.y + brick.h + 10,
    vx: 0, vy: -320, r: 5.5, lastBrick: 0, ignoreTimer: 0, rally: 0, lost: false,
  };
  game.balls = [ball];
  for (let i = 0; i < 20 && brick.alive; i++) game._updateBall(ball, 1 / 120);
  assert.equal(brick.alive, false);
  assert.ok(ball.vy > 0, 'bounces back down after a normal hit');
  assert.equal(game.run.combo, 1);
  assert.ok(game.run.score > 0);
  assert.ok(game.run.meter > 0);
});

test('armored bricks take two hits; Heavy Core breaks them in one', () => {
  for (const heavy of [0, 1]) {
    const game = makeGame();
    game.newRun();
    game.docked = false;
    const brick = game.bricks.find((b) => b.type === 'normal');
    brick.type = 'armored';
    brick.hp = 2;
    brick.maxHp = 2;
    game.bricks = [brick];
    game.boss = null;
    if (heavy) game.run.stacks.heavy = 1;
    const ball = {
      id: 1, x: brick.x + brick.w / 2, y: brick.y + brick.h + 10,
      vx: 0, vy: -320, r: 5.5, lastBrick: 0, ignoreTimer: 0, rally: 0, lost: false,
    };
    game.balls = [ball];
    let hits = 0;
    for (let i = 0; i < 400 && brick.alive; i++) {
      ball.y = brick.y + brick.h + ball.r + 0.1;
      ball.vy = -320;
      game._updateBall(ball, 1 / 120);
      hits += 1;
    }
    assert.equal(brick.alive, false);
    assert.equal(game.run.bricksBroken, 1);
    if (heavy) assert.equal(hits, 1, 'Heavy Core one-shots a two-hit brick');
    else assert.equal(hits, 2, 'an unboosted orb needs two hits');
  }
});

test('piercing (Overdrive) passes through a brick without bouncing', () => {
  const game = makeGame();
  game.newRun();
  game.docked = false;
  game.overdrive = true;
  game.overdriveMax = 7.5;
  game.overdriveTime = 7.5;
  const brick = game.bricks.find((b) => b.type === 'normal');
  brick.hp = 2;
  game.bricks = [brick];
  game.boss = null;
  const ball = {
    id: 1, x: brick.x + brick.w / 2, y: brick.y + brick.h + 8,
    vx: 0, vy: -330, r: 5.5, lastBrick: 0, ignoreTimer: 0, rally: 0, lost: false,
  };
  game.balls = [ball];
  game._updateBall(ball, 1 / 120);
  assert.ok(ball.vy < 0, 'keeps going up');
  assert.equal(brick.hp, 0, 'overdrive doubles damage');
  assert.equal(brick.alive, false);
});

test('level clear pays a bonus, offers three cards, and advances', () => {
  const game = makeGame({ seed: 777 });
  game.newRun();
  game.bricks = [];
  game.finishLevel();
  assert.equal(game.state, 'levelclear');
  const scoreAfterClear = game.run.score;
  assert.ok(scoreAfterClear >= 100);
  assert.ok(game.run.shards > 0);
  for (let i = 0; i < 25; i++) game.update(0.05);
  assert.equal(game.state, 'draft');
  assert.equal(game.draft.length, 3);
  assert.equal(new Set(game.draft.map((c) => c.id)).size, 3);
  assert.ok(game.draft.every((c) => UPGRADES[c.id]));
  const pick = game.draft[0].id;
  assert.equal(game.chooseUpgrade('not-a-card'), false);
  assert.equal(game.chooseUpgrade(pick), true);
  assert.equal(game.state, 'playing');
  assert.equal(game.run.level, 2);
  assert.equal(game.run.stacks[pick], 1);
  assert.ok(game.bricks.length > 0);
  assert.equal(game.docked, true);
  assert.equal(game.run.combo, 0);
});

test('draft never offers maxed cards; Surge fills late-game slots', () => {
  const game = makeGame({ seed: 9 });
  game.newRun();
  const stacks = game.run.stacks;
  for (const id of Object.keys(UPGRADES)) {
    if (id !== 'surge') stacks[id] = UPGRADES[id].max;
  }
  const draft = game.rollDraft();
  assert.deepEqual(draft.map((c) => c.id), ['surge', 'surge', 'surge']);
  // real drafts never contain duplicates unless the pool is empty
  game.run.stacks = { twin: 1 };
  const draft2 = game.rollDraft();
  assert.equal(new Set(draft2.map((c) => c.id)).size, 3);
});

test('shields block a drain and preserve combo; a later drain costs a heart', () => {
  const game = makeGame();
  game.newRun();
  game.run.stacks.aegis = 1;
  game.beginLevel(1);
  assert.equal(game.run.shields, 1);
  game.run.combo = 9;
  game._handleDrain();
  assert.equal(game.run.hearts, 3);
  assert.equal(game.run.shields, 0);
  assert.equal(game.run.combo, 9, 'shield keeps the combo');
  assert.equal(game.state, 'playing');
  assert.equal(game.docked, true);
  game.docked = false;
  game._handleDrain();
  assert.equal(game.run.hearts, 2);
  assert.equal(game.run.combo, 0);
  assert.equal(game.state, 'playing');
});

test('Second Wind revives once, then the next knockout ends the run', () => {
  const game = makeGame({ perks: { revive: 1 } });
  game.newRun();
  assert.equal(game.run.hearts, 3);
  game._handleDrain(); // 2
  assert.equal(game.run.hearts, 2);
  game._handleDrain(); // 1
  assert.equal(game.run.hearts, 1);
  game._handleDrain(); // would be 0 → revive
  assert.equal(game.state, 'playing');
  assert.equal(game.run.hearts, 1);
  assert.equal(game.run.reviveUsed, true);
  game._handleDrain(); // now dead
  assert.equal(game.state, 'gameover');
  assert.ok(game.result);
  assert.equal(game.result.hearts, undefined);
  assert.equal(game.result.level, 1);
  const first = game.result;
  assert.ok(first.shards >= 0);
  // no further updates should mutate the finished run
  const snapshot = JSON.stringify(game.result);
  game.update(1);
  assert.equal(JSON.stringify(game.result), snapshot);
});

test('boss sector: boss exists, core breach clears the grid and counts the kill', () => {
  const events = [];
  const game = new Game({ coreId: 'nova', seed: 3, onEvent: (t, p) => events.push([t, p]) });
  game.newRun();
  game.beginLevel(5);
  assert.ok(game.boss);
  assert.equal(game.boss.alive, true);
  assert.ok(game.bricks.filter((b) => b.type === 'boss').length === 1);
  const boss = game.boss;
  const before = game.run.score;
  game.hitBrick(boss, 9999, 'ball', {});
  assert.equal(boss.alive, false);
  assert.equal(game.bricks.filter((b) => b.alive).length, 0, 'no bricks survive the breach');
  assert.equal(game.run.bossesKilled, 1);
  assert.ok(game.run.score > before);
  assert.ok(events.some(([t]) => t === 'bossdefeated'));
  assert.ok(events.some(([t]) => t === 'explosion'));
});

test('boss hazards can be dodged, blocked by invulnerability, or hit the core', () => {
  const game = makeGame();
  game.newRun();
  game.beginLevel(5);
  game.invuln = 0;
  game.hazards.push({ x: game.core.x, y: game.coreY, vx: 0, vy: 0, r: 7.5, alive: true, t: 0 });
  game._updateHazards(1 / 60);
  assert.equal(game.run.hearts, 2);
  assert.equal(game.hazards.length, 0);
  // invulnerable: a second hazard fizzles without costing a heart
  game.hazards.push({ x: game.core.x, y: game.coreY, vx: 0, vy: 0, r: 7.5, alive: true, t: 0 });
  game._updateHazards(1 / 60);
  assert.equal(game.run.hearts, 2);
  assert.equal(game.hazards.length, 0);
  // a hazard to the side misses the core
  game.invuln = 0;
  game.hazards.push({ x: 10, y: game.coreY, vx: 0, vy: 0, r: 7.5, alive: true, t: 0 });
  game._updateHazards(1 / 60);
  assert.equal(game.run.hearts, 2);
});

test('a ball can snipe a hazard for points', () => {
  const game = makeGame();
  game.newRun();
  game.docked = false;
  game.hazards.push({ x: 200, y: 300, vx: 0, vy: 0, r: 7.5, alive: true, t: 0 });
  game.balls.push({ id: 5, x: 200, y: 300, vx: 0, vy: 10, r: 5.5, lastBrick: 0, ignoreTimer: 0, rally: 0, lost: false });
  const before = game.run.score;
  game._updateHazards(1 / 120);
  assert.equal(game.hazards.length, 0);
  assert.ok(game.run.score > before);
});

test('shard pickups are caught near the core and missed far away', () => {
  const game = makeGame();
  game.newRun();
  const shards0 = game.run.shards;
  game.spawnPickup(game.core.x, game.coreY - 8, 3);
  game._updatePickups(1 / 60);
  const value = game.run.shards - shards0;
  assert.ok(value >= 3, `expected at least 3 shards, got ${value}`);
  // now one on the far left misses
  const game2 = makeGame();
  game2.newRun();
  game2.setCoreTarget(game2.W - game2.core.halfW);
  for (let i = 0; i < 30; i++) game2._step(1 / 120);
  const before = game2.run.shards;
  game2.spawnPickup(30, game2.coreY - 8, 3);
  game2.spawnPickup(30, game2.coreY - 8, 3);
  game2.spawnPickup(30, game2.coreY - 8, 3);
  // hold the core still while they pass, and make sure none are in reach of the core
  for (let i = 0; i < 3; i++) game2.pickups[i].x = 20;
  for (let i = 0; i < 90; i++) game2._updatePickups(1 / 60);
  assert.equal(game2.run.shards, before);
});

test('Overdrive activates at full meter, boosts speed, and resets after it ends', () => {
  const game = makeGame();
  game.newRun();
  game.run.meter = 40;
  assert.equal(game.activateOverdrive(), false);
  game.run.meter = 100;
  game.launchAt(200, 200);
  assert.equal(game.balls.length, 1);
  const before = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  assert.equal(game.activateOverdrive(), true);
  assert.equal(game.overdrive, true);
  const during = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  assert.ok(during > before);
  assert.ok(game.overdriveMax >= 7.5);
  game.overdriveTime = 0.01;
  game.update(0.02);
  assert.equal(game.overdrive, false);
  assert.equal(game.run.meter, 0);
  const after = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  assert.ok(Math.abs(after - before) < 1e-6);
});

test('Overclock extends Overdrive and makes meter gain faster', () => {
  const plain = makeGame();
  plain.newRun();
  plain.run.stacks.overclk = 2;
  plain.run.meter = 99;
  plain.addMeter(1);
  assert.equal(plain.run.meter, 100, 'faster charge reaches full from a tiny gain');
  const beforeGain = plain.run.meter;
  plain.run.meter = 0;
  plain.addMeter(2);
  assert.equal(plain.run.meter, 3, 'x1.5 charge from two Overclock stacks');
  assert.ok(beforeGain === 100);
  plain.beginLevel(1);
  plain.run.stacks.overclk = 2;
  plain.run.meter = 100;
  plain.activateOverdrive();
  assert.equal(plain.overdriveMax, 12.5);
});

test('bomb bricks chain and never award a brick twice', () => {
  const game = makeGame({ seed: 5 });
  game.newRun();
  const bomb = game.bricks.find((b) => b.type === 'bomb');
  const before = game.run.bricksBroken;
  game.hitBrick(bomb, 1, 'ball', {});
  assert.equal(bomb.alive, false);
  const alive = game.bricks.filter((b) => b.alive).length;
  assert.ok(game.run.bricksBroken >= before + 3, 'bomb should clear neighbours');
  assert.equal(alive + (game.run.bricksBroken - before), 28);
  assert.ok(game.run.meter > 0);
});

test('profile storage normalises junk, unlocks cores, and buys perks', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadProfile(storage), defaultProfile());
  storage.setItem(PROFILE_KEY, '{not json');
  assert.equal(loadProfile(storage).shards, 0);
  const weird = normalizeProfile({
    shards: -50, bestScore: '420', selectedCore: 'wraith', unlockedCores: ['wraith', 'nope', 'nova', 'wraith'],
    perks: { hull: 99, kinetic: -2, bogus: 4 }, sfx: 'yes', music: false, runs: 2.9,
  });
  assert.equal(weird.shards, 0);
  assert.equal(weird.bestScore, 420);
  assert.deepEqual(weird.unlockedCores, ['nova', 'wraith']);
  assert.equal(weird.selectedCore, 'wraith');
  assert.equal(weird.perks.hull, PERKS.find((p) => p.id === 'hull').max);
  assert.equal(weird.perks.kinetic, 0);
  assert.equal(weird.perks.bogus, undefined);
  assert.equal(weird.sfx, true);
  assert.equal(weird.music, false);
  assert.equal(weird.runs, 2);

  const p = defaultProfile();
  p.shards = 200;
  assert.equal(unlockCore(p, 'vesper').ok, false);
  assert.equal(unlockCore(p, 'vesper').need, 50);
  p.shards = 300;
  assert.equal(unlockCore(p, 'vesper').ok, true);
  assert.equal(p.shards, 50);
  assert.equal(p.unlockedCores.includes('vesper'), true);
  assert.equal(unlockCore(p, 'vesper').reason, 'owned');
  assert.equal(selectCore(p, 'vesper').ok, true);
  assert.equal(p.selectedCore, 'vesper');
  assert.equal(selectCore(p, 'titan').reason, 'locked');
  assert.equal(unlockCore(p, 'does-not-exist').reason, 'unknown');

  p.shards = 1000;
  assert.equal(perkCost(p, 'revive'), 900);
  assert.equal(buyPerk(p, 'revive').ok, true);
  assert.equal(p.perks.revive, 1);
  assert.equal(p.shards, 100);
  assert.equal(perkCost(p, 'revive'), null);
  assert.equal(buyPerk(p, 'revive').reason, 'maxed');
  assert.equal(buyPerk(p, 'hull').reason, 'shards');
  assert.equal(buyPerk(p, 'nope').reason, 'unknown');

  const saved = applyRunResult(p, {
    score: 5000, level: 7, shards: 40, bricksBroken: 120, bestCombo: 36, bossesKilled: 1,
  });
  assert.equal(saved.newBest, true);
  assert.equal(saved.shardsEarned, 40);
  assert.equal(p.shards, 140);
  assert.equal(p.bestScore, 5000);
  assert.equal(p.bestSector, 7);
  assert.equal(p.runs, 1);
  assert.equal(p.bossesKilled, 1);
  const second = applyRunResult(p, { score: 100, level: 2, shards: 5, bricksBroken: 3, bestCombo: 2 });
  assert.equal(second.newBest, false);
  assert.equal(p.bestScore, 5000);
  assert.equal(p.bestSector, 7);
  assert.equal(saveProfile(p, storage), true);
  const loaded = loadProfile(storage);
  assert.equal(loaded.shards, 145);
  assert.equal(loaded.bestScore, 5000);
  assert.equal(loaded.unlockedCores.includes('vesper'), true);
});

test('all cores can start a run and have sane stats', () => {
  for (const core of CORES) {
    const game = makeGame({ coreId: core.id });
    game.newRun();
    assert.equal(game.run.hearts, core.hearts);
    assert.ok(game.paddleHalf() >= 34 && game.paddleHalf() <= 104);
    game.setCoreTarget(0);
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    assert.ok(Math.abs(game.core.x - game.core.halfW) < 1, 'core stays inside the left rail');
    game.setCoreTarget(9999);
    for (let i = 0; i < 40; i++) game.update(1 / 60);
    assert.ok(Math.abs(game.core.x - (game.W - game.core.halfW)) < 1, 'core stays inside the right rail');
    game.setCoreTarget(160);
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    assert.ok(Math.abs(game.core.x - 160) < 1, 'core reaches an in-range target');
    game.launchAt(200, 150);
    assert.equal(game.balls.length, 1 + core.startBalls);
    assert.ok(game.currentBallSpeed() > 250 && game.currentBallSpeed() <= 640);
  }
  // Wider with Wide Core, heavier with Heavy Core
  const g = makeGame();
  g.newRun();
  const baseHalf = g.paddleHalf();
  g.run.stacks.wide = 2;
  assert.equal(g.paddleHalf(), baseHalf + 32);
});

test('surge and kinetic tuning raise score; shard lens raises shard value', () => {
  const a = makeGame();
  a.newRun();
  const b = makeGame();
  b.newRun();
  b.run.stacks.surge = 2;
  assert.ok(Math.abs(b.globalScoreMul() / a.globalScoreMul() - 1.24) < 1e-9);
  const c = makeGame({ perks: { kinetic: 3 } });
  c.newRun();
  assert.ok(Math.abs(c.coreScoreMul() * c.perkScoreMul() - 1.3) < 1e-9);
  const d = makeGame({ perks: { fortune: 2 } });
  d.newRun();
  assert.ok(Math.abs(d.shardMul() - 1.4) < 1e-9);
});

// ---------------------------------------------------------------------------
// Autopilot fuzz: plays full runs across many seeds and checks invariants.
// ---------------------------------------------------------------------------
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function autoplay(seed, seconds, coreId = 'nova', perks = {}) {
  const events = [];
  const game = new Game({ coreId, seed, perks, onEvent: (t, p) => events.push([t, p]) });
  game.newRun();
  const dt = 1 / 60;
  let elapsed = 0;
  const priority = ['heart', 'aegis', 'twin', 'heavy', 'wide', 'overclk', 'tesla', 'crit', 'fission', 'magnet', 'scav', 'volt', 'shatter', 'surge'];
  const pick = () => {
    const cards = game.draft || [];
    for (const id of priority) {
      const card = cards.find((c) => c.id === id);
      if (card) return card.id;
    }
    return cards[0] ? cards[0].id : 'surge';
  };
  let maxLevel = 1;
  let drafts = 0;
  let steps = 0;
  while (elapsed < seconds && game.state !== 'gameover') {
    steps += 1;
    if (game.state === 'draft') {
      drafts += 1;
      assert.equal(game.draft.length, 3);
      assert.ok(game.chooseUpgrade(pick()));
      continue;
    }
    if (game.state === 'playing') {
      maxLevel = Math.max(maxLevel, game.run.level);
      // Boss sector: swat incoming hazards, otherwise focus the boss. Normal sectors:
      // rotate through the remaining bricks so the ball cannot get stuck in a loop.
      let target = null;
      if (game.hazards.length) {
        const hz = game.hazards.find((h) => h.alive);
        if (hz) target = { x: hz.x - 8, y: hz.y - 8, w: 16, h: 16, boss: false };
      }
      if (!target) target = game.bricks.find((b) => b.alive && b.boss);
      if (!target) {
        const alive = game.bricks.filter((b) => b.alive && !b.boss);
        if (alive.length) {
          const cycle = Math.floor(game.time / 4);
          target = alive[(cycle + game.run.level) % alive.length];
        }
      }
      if (game.docked) {
        if (target) game.launchAt(target.x + target.w / 2, target.y + target.h / 2 + 1);
      } else {
        let lowest = null;
        for (const b of game.balls) {
          if (!b.lost && (!lowest || b.y > lowest.y)) lowest = b;
        }
        if (lowest && target) {
          // Lead the ball, then choose the paddle contact offset that angles it toward the target.
          const timeToCore = clampNum((game.coreY - lowest.y) / Math.max(80, Math.abs(lowest.vy)), 0, 0.4);
          const meetX = lowest.x + lowest.vx * timeToCore;
          const tx = target.x + target.w / 2;
          const ty = target.y + target.h / 2;
          const rel = clampNum(Math.atan2(tx - meetX, Math.max(40, game.coreY - ty)) / 1.02, -0.92, 0.92);
          game.setCoreTarget(meetX - rel * game.core.halfW);
        }
        if (game.run.meter >= 100 && !game.overdrive) game.activateOverdrive();
      }
    }
    game.update(dt);
    elapsed += dt;

    // ---- invariants ----
    assert.ok(Number.isFinite(game.run.score) && game.run.score >= 0, 'score finite');
    assert.ok(Number.isFinite(game.run.shards) && game.run.shards >= 0, 'shards finite');
    assert.ok(Number.isFinite(game.core.x) && game.core.x >= 0 && game.core.x <= game.W, 'core finite');
    assert.ok(game.run.hearts >= 0 && game.run.hearts <= game.run.maxHearts, 'hearts in range');
    assert.ok(game.run.meter >= 0 && game.run.meter <= 100, 'meter in range');
    for (const b of game.balls) {
      assert.ok([b.x, b.y, b.vx, b.vy].every(Number.isFinite), 'ball finite');
      assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - game.currentBallSpeed()) < 1.5, 'ball speed constant');
    }
    for (const b of game.bricks) {
      assert.ok([b.x, b.y, b.w, b.h, b.hp].every(Number.isFinite), 'brick finite');
      assert.ok(b.hp > 0, 'no dead brick with hp <= 0 remains');
    }
    if (steps % 600 === 0) {
      assert.ok(game.balls.length <= 7, 'ball count bounded');
      assert.ok(game.hazards.length <= 12, 'hazard count bounded');
      assert.ok(game.pickups.length <= 60, 'pickup count bounded');
    }
  }
  return { game, events, elapsed, maxLevel, drafts };
}

test('autopilot fuzz: 12 seeds x 12 minutes produce no crashes, NaN, or stuck states', () => {
  let deepest = 0;
  let totalDrafts = 0;
  let bossKills = 0;
  let totalScore = 0;
  for (let i = 0; i < 12; i++) {
    const res = autoplay(1000 + i * 7919, 720);
    deepest = Math.max(deepest, res.maxLevel);
    totalDrafts += res.drafts;
    totalScore += res.game.run ? res.game.run.score : 0;
    bossKills += res.events.filter(([t]) => t === 'bossdefeated').length;
    if (res.game.state === 'gameover') {
      assert.ok(res.game.result);
      assert.ok(res.game.result.score >= 0);
      assert.equal(res.game.result.coreId, 'nova');
    }
    // no event payload should contain NaN in coordinates
    for (const [type, payload] of res.events) {
      for (const k of ['x', 'y', 'points', 'value', 'duration']) {
        if (payload && k in payload) assert.ok(Number.isFinite(payload[k]), `${type}.${k} finite`);
      }
    }
  }
  // These are sanity floors for the autopilot, not game requirements.
  assert.ok(deepest >= 5, `autopilot should reach the first boss (got sector ${deepest})`);
  assert.ok(totalDrafts >= 12, `autopilot should clear several sectors (got ${totalDrafts} drafts)`);
  assert.ok(totalScore > 0);
  assert.ok(bossKills >= 0);
});

test('autopilot fuzz: every core and heavy upgrade loadout survives long runs', () => {
  for (const core of CORES) {
    const res = autoplay(4242 + core.cost, 180, core.id, { hull: 1, kinetic: 2, fortune: 1, charge: 1, revive: 1 });
    assert.ok(res.game.run.score > 0);
    assert.ok(res.drafts >= 0);
    assert.ok(res.elapsed > 0);
  }
  // A heavily stacked mid-run state still behaves.
  const game = new Game({ coreId: 'vesper', seed: 99 });
  game.newRun();
  game.run.stacks = { twin: 2, heavy: 2, wide: 3, shatter: 2, tesla: 2, fission: 2, crit: 3, aegis: 2, overclk: 2, heart: 2, magnet: 2 };
  game.run.maxHearts = 5;
  game.run.hearts = 5;
  game.beginLevel(9);
  game.meter = 100;
  game.launchAt(200, 150);
  assert.equal(game.balls.length, 4);
  for (let i = 0; i < 600; i++) game.update(1 / 60);
  assert.ok(['playing', 'levelclear', 'draft', 'gameover'].includes(game.state));
  assert.ok(Number.isFinite(game.run.score));
});

test('seeded RNG is stable', () => {
  const a = mulberry32(123);
  const b = mulberry32(123);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});
