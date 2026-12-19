// RICOCORE — local save data. All functions are pure and accept a Web Storage-like object.
import { CORES, PERKS, getCore, getPerk } from './data.js';

export const PROFILE_KEY = 'ricocore.profile.v1';

export function defaultProfile() {
  const perks = {};
  for (const p of PERKS) perks[p.id] = 0;
  return {
    version: 2,
    shards: 0,
    bestScore: 0,
    bestSector: 0,
    bestCombo: 0,
    runs: 0,
    totalBricks: 0,
    bossesKilled: 0,
    selectedCore: 'nova',
    unlockedCores: ['nova'],
    perks,
    sfx: true,
    music: true,
    tutorialSeen: false,
    daily: { date: '', best: 0 },
  };
}

const int = (v, fallback = 0, lo = 0, hi = 1e12) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.floor(n)));
};

/** Merges unknown saved data with defaults, dropping anything invalid. */
export function normalizeProfile(raw) {
  const base = defaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  base.shards = int(raw.shards, 0, 0, 9_999_999);
  base.bestScore = int(raw.bestScore, 0);
  base.bestSector = int(raw.bestSector, 0, 0, 9999);
  base.bestCombo = int(raw.bestCombo, 0, 0, 99999);
  base.runs = int(raw.runs, 0);
  base.totalBricks = int(raw.totalBricks, 0);
  base.bossesKilled = int(raw.bossesKilled, 0);
  base.sfx = raw.sfx !== false;
  base.music = raw.music !== false;
  base.tutorialSeen = raw.tutorialSeen === true;
  if (raw.daily && typeof raw.daily === 'object') {
    base.daily = {
      date: typeof raw.daily.date === 'string' ? raw.daily.date.slice(0, 12) : '',
      best: int(raw.daily.best, 0),
    };
  }

  if (Array.isArray(raw.unlockedCores)) {
    const valid = new Set(CORES.map((c) => c.id));
    base.unlockedCores = ['nova', ...raw.unlockedCores.filter((id) => valid.has(id) && id !== 'nova')];
    base.unlockedCores = [...new Set(base.unlockedCores)];
  }
  if (raw.perks && typeof raw.perks === 'object') {
    for (const p of PERKS) base.perks[p.id] = int(raw.perks[p.id], 0, 0, p.max);
  }
  const selected = getCore(raw.selectedCore);
  base.selectedCore = base.unlockedCores.includes(selected.id) ? selected.id : 'nova';
  return base;
}

export function loadProfile(storage) {
  try {
    const text = storage && storage.getItem(PROFILE_KEY);
    if (!text) return defaultProfile();
    return normalizeProfile(JSON.parse(text));
  } catch (_) {
    return defaultProfile();
  }
}

export function saveProfile(profile, storage) {
  try {
    if (!storage) return false;
    storage.setItem(PROFILE_KEY, JSON.stringify(profile));
    return true;
  } catch (_) {
    return false;
  }
}

export function selectCore(profile, coreId) {
  const core = getCore(coreId);
  if (!profile.unlockedCores.includes(core.id)) return { ok: false, reason: 'locked' };
  profile.selectedCore = core.id;
  return { ok: true, coreId: core.id };
}

export function unlockCore(profile, coreId) {
  const core = getCore(coreId);
  if (!core || core.id !== coreId) return { ok: false, reason: 'unknown' };
  if (profile.unlockedCores.includes(core.id)) return { ok: false, reason: 'owned' };
  if (core.cost <= 0) {
    if (!profile.unlockedCores.includes(core.id)) profile.unlockedCores.push(core.id);
    return { ok: true, cost: 0, coreId: core.id };
  }
  if (profile.shards < core.cost) {
    return { ok: false, reason: 'shards', need: core.cost - profile.shards };
  }
  profile.shards -= core.cost;
  profile.unlockedCores.push(core.id);
  return { ok: true, cost: core.cost, coreId: core.id };
}

export function perkCost(profile, perkId) {
  const perk = getPerk(perkId);
  if (!perk) return null;
  const level = profile.perks[perkId] || 0;
  if (level >= perk.max) return null;
  return perk.costs[level];
}

export function buyPerk(profile, perkId) {
  const perk = getPerk(perkId);
  if (!perk) return { ok: false, reason: 'unknown' };
  const level = profile.perks[perkId] || 0;
  if (level >= perk.max) return { ok: false, reason: 'maxed' };
  const cost = perk.costs[level];
  if (profile.shards < cost) return { ok: false, reason: 'shards', need: cost - profile.shards };
  profile.shards -= cost;
  profile.perks[perkId] = level + 1;
  return { ok: true, cost, level: level + 1, perkId };
}

/** Adds run rewards and records new records. */
export function applyRunResult(profile, result) {
  const prevBest = profile.bestScore;
  const newBest = result.score > prevBest;
  profile.shards += Math.max(0, Math.floor(result.shards || 0));
  profile.bestScore = Math.max(profile.bestScore, Math.max(0, Math.floor(result.score || 0)));
  profile.bestSector = Math.max(profile.bestSector, Math.max(0, Math.floor(result.level || 0)));
  profile.bestCombo = Math.max(profile.bestCombo, Math.max(0, Math.floor(result.bestCombo || 0)));
  profile.runs += 1;
  profile.totalBricks += Math.max(0, Math.floor(result.bricksBroken || 0));
  profile.bossesKilled += Math.max(0, Math.floor(result.bossesKilled || 0));
  return {
    newBest,
    prevBest,
    shardsEarned: Math.max(0, Math.floor(result.shards || 0)),
    shardTotal: profile.shards,
  };
}

/** Records a Daily Run score for today's date only. Keeps the best score of the day. */
export function dailyBest(profile, dateKey) {
  if (!profile.daily || profile.daily.date !== dateKey) return 0;
  return Math.max(0, Math.floor(profile.daily.best || 0));
}

export function applyDailyResult(profile, dateKey, score) {
  const entry = profile.daily && profile.daily.date === dateKey
    ? profile.daily
    : { date: dateKey, best: 0 };
  const newBest = score > entry.best;
  entry.best = Math.max(entry.best, Math.max(0, Math.floor(score || 0)));
  profile.daily = entry;
  return { newBest, best: entry.best };
}
