// RICOCORE — app controller: screens, input, run flow, persistence and audio wiring.
import { CORES, UPGRADES, PERKS, ICONS, RARITY, getCore, getPerk, getModifier } from './data.js';
import { Game, makeSeed } from './engine.js';
import { AudioEngine } from './audio.js';
import { Renderer } from './renderer.js';
import * as Store from './storage.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const pad2 = (n) => String(n).padStart(2, '0');
const fmt = (n) => String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** The Daily Run seed is derived from the date, so every player gets the same field. */
function dailySeedFromKey(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getStorage() {
  try {
    const s = window.localStorage;
    const probe = '__ricocore_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch (_) {
    return null;
  }
}

const storage = getStorage();
const bridge = window.AndroidGame || null;
let profile = Store.loadProfile(storage);
const audio = new AudioEngine(profile);
const renderer = new Renderer($('game'));

const els = {
  app: $('app'), canvas: $('game'), ui: $('ui'), toast: $('toast'),
  screens: {
    title: $('screen-title'), hangar: $('screen-hangar'), lab: $('screen-lab'), help: $('screen-help'),
    draft: $('screen-draft'), pause: $('screen-pause'), gameover: $('screen-gameover'),
  },
  titleBest: $('title-best'), titleSector: $('title-sector'), titleShards: $('title-shards'),
  playBtn: $('btn-play'), playCoreLabel: $('play-core-label'), masterAudio: $('btn-master-audio'),
  dailyBtn: $('btn-daily'), dailyBest: $('daily-best'), dailyIcon: $('daily-icon'),
  masterAudioIcon: $('master-audio-icon'), playIcon: $('play-icon'),
  hangarShards: $('hangar-shards'), coreList: $('core-list'),
  labShards: $('lab-shards'), perkList: $('perk-list'),
  draftKicker: $('draft-kicker'), draftSub: $('draft-sub'), draftCards: $('draft-cards'),
  pauseScore: $('pause-score'), pauseSector: $('pause-sector'), toggleSfx: $('toggle-sfx'), toggleMusic: $('toggle-music'),
  overKicker: $('over-kicker'), overTitle: $('over-title'), overScore: $('over-score'), overBest: $('over-best'),
  overSector: $('over-sector'), overCombo: $('over-combo'), overBricks: $('over-bricks'), overShards: $('over-shards'),
  overBuild: $('over-build'), btnReset: $('btn-reset'),
};

const state = {
  screen: 'title',
  returnScreen: 'title',
  mode: 'menu',
  game: null,
  paused: false,
  draftCards: [],
  pointer: { id: null, mode: null, offset: 0, aiming: false },
  hint: '',
  resetArmed: false,
  resetTimer: null,
  toastTimer: null,
  overTimer: null,
  gameToken: 0,
  dailyKey: null,
  lastWallSound: 0,
  lastPaddleSound: 0,
  lastHitVibe: 0,
};

const stage = {
  cssW: 400, cssH: 800, left: 0, worldW: 400, worldH: 800, scale: 1,
  safeTopCss: 0, safeBottomCss: 0, layout: null,
};

// ---------------------------------------------------------------------------
// Stage sizing
// ---------------------------------------------------------------------------
function readInsets() {
  let top = 0;
  let bottom = 0;
  if (bridge && typeof bridge.getSafeTop === 'function') {
    try {
      top = Number(bridge.getSafeTop()) || 0;
      bottom = Number(bridge.getSafeBottom()) || 0;
    } catch (_) { top = 0; bottom = 0; }
  }
  return { top: Math.max(0, top), bottom: Math.max(0, bottom) };
}

function computeStage() {
  const vw = Math.max(280, window.innerWidth || 360);
  const vh = Math.max(480, window.innerHeight || 720);
  // Fill a phone screen. On very wide screens (tablets), keep a tall 1.68:1 stage centred.
  const cssW = Math.min(vw, vh / 1.68);
  const cssH = vh;
  const left = Math.max(0, (vw - cssW) / 2);
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
  const insets = readInsets();
  renderer.resize(cssW, cssH, dpr);
  const W = 400;
  const H = (cssH / cssW) * W;
  const scale = W / cssW;
  stage.cssW = cssW;
  stage.cssH = cssH;
  stage.left = left;
  stage.scale = scale;
  stage.worldW = W;
  stage.worldH = H;
  stage.safeTopCss = insets.top;
  stage.safeBottomCss = insets.bottom;
  const root = document.documentElement.style;
  root.setProperty('--stage-w', `${cssW}px`);
  root.setProperty('--stage-left', `${left}px`);
  root.setProperty('--safe-top', `${insets.top}px`);
  root.setProperty('--safe-bottom', `${insets.bottom}px`);

  const safeTopWorld = clamp(insets.top * scale + 15, 27, 78);
  const safeBottomWorld = clamp(insets.bottom * scale + 10, 12, 56);
  const fieldTop = safeTopWorld + 88;
  const coreY = H - 136 - safeBottomWorld;
  const layout = {
    W, H, safeTop: safeTopWorld, safeBottom: safeBottomWorld,
    fieldTop, wallTop: fieldTop - 8, coreY,
  };
  stage.layout = layout;
  renderer.setLayout(layout);
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const active = state.game && ['playing', 'levelclear', 'draft'].includes(state.game.state) && state.mode === 'game';
    if (active) return;
    computeStage();
    renderer._buildAttractBricks();
    populateAll();
  }, 120);
});

// ---------------------------------------------------------------------------
// Sound / haptics helpers
// ---------------------------------------------------------------------------
function haptic(ms = 10) {
  try {
    if (bridge && typeof bridge.vibrate === 'function') bridge.vibrate(ms);
    else if (navigator.vibrate) navigator.vibrate(ms);
  } catch (_) { /* haptics are optional */ }
}

function save() {
  Store.saveProfile(profile, storage);
}

function saveSoon() {
  clearTimeout(saveSoon._t);
  saveSoon._t = setTimeout(save, 120);
}

function showToast(text) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = text;
  els.toast.classList.add('show');
  state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1900);
}

function hideToast() {
  clearTimeout(state.toastTimer);
  els.toast.classList.remove('show');
}

function icon(name, cls = '') {
  return `<span class="icon ${cls}">${ICONS[name] || ''}</span>`;
}

// ---------------------------------------------------------------------------
// Screens and navigation
// ---------------------------------------------------------------------------
function showScreen(name) {
  state.screen = name;
  for (const [key, el] of Object.entries(els.screens)) {
    const on = key === name;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-hidden', on ? 'false' : 'true');
  }
  els.ui.dataset.screen = name || 'game';
  if (!name) hideToast();
}

function goTitle() {
  clearTimeout(state.overTimer);
  state.game = null;
  state.mode = 'menu';
  state.paused = false;
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
  state.returnScreen = 'title';
  state.hint = '';
  state.dailyKey = null;
  audio.setIntensity(0);
  showScreen('title');
  refreshTitle();
}

function openSheet(name) {
  if (name === 'hangar') renderHangar();
  if (name === 'lab') renderLab();
  if (name === 'help') resetResetButton();
  state.returnScreen = state.screen;
  if (state.returnScreen === 'title' || state.returnScreen === null) state.mode = 'menu';
  else if (state.returnScreen === 'gameover') state.mode = 'menu';
  hideToast();
  showScreen(name);
  audio.sfx('ui');
}

function goBack() {
  audio.sfx('back');
  hideToast();
  resetResetButton();
  const target = state.returnScreen || 'title';
  if (target === 'gameover' && state.game && state.game.state === 'gameover') {
    state.mode = 'game';
    state.returnScreen = 'title';
    showScreen('gameover');
  } else {
    state.mode = 'menu';
    state.returnScreen = 'title';
    state.screen = 'title';
    showScreen('title');
    refreshTitle();
  }
}

function refreshTitle() {
  const core = getCore(profile.selectedCore);
  els.titleBest.textContent = fmt(profile.bestScore);
  els.titleSector.textContent = profile.bestSector > 0 ? pad2(profile.bestSector) : '—';
  els.titleShards.textContent = fmt(profile.shards);
  els.playCoreLabel.textContent = `${core.name} CORE`;
  els.playBtn.style.setProperty('--core-color', core.color);
  els.playBtn.style.setProperty('--core-accent', core.accent);
  const dBtnBest = Store.dailyBest(profile, todayKey());
  els.dailyBest.textContent = dBtnBest > 0 ? `TODAY'S BEST ${fmt(dBtnBest)}` : 'NEW FIELD EVERY DAY';
  const anyOn = profile.sfx || profile.music;
  els.masterAudioIcon.innerHTML = anyOn ? ICONS.soundOn : ICONS.soundOff;
  els.masterAudio.classList.toggle('is-off', !anyOn);
  els.masterAudio.setAttribute('aria-label', anyOn ? 'Mute sound' : 'Turn sound on');
}

function refreshAudioButtons() {
  els.toggleSfx.classList.toggle('is-on', profile.sfx);
  els.toggleSfx.querySelector('b').textContent = profile.sfx ? 'ON' : 'OFF';
  els.toggleMusic.classList.toggle('is-on', profile.music);
  els.toggleMusic.querySelector('b').textContent = profile.music ? 'ON' : 'OFF';
  const anyOn = profile.sfx || profile.music;
  els.masterAudioIcon.innerHTML = anyOn ? ICONS.soundOn : ICONS.soundOff;
  els.masterAudio.classList.toggle('is-off', !anyOn);
}

// ---------------------------------------------------------------------------
// Hangar
// ---------------------------------------------------------------------------
function renderHangar() {
  els.hangarShards.textContent = fmt(profile.shards);
  els.coreList.innerHTML = CORES.map((core) => {
    const owned = profile.unlockedCores.includes(core.id);
    const selected = profile.selectedCore === core.id;
    const canAfford = profile.shards >= core.cost;
    const statRow = (label, value) => `<div class="stat"><span>${label}</span><div class="pips">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= value ? 'on' : ''}"></i>`).join('')}</div></div>`;
    let action = '';
    if (owned) {
      action = `<button class="btn btn-small core-action ${selected ? 'btn-selected' : 'btn-ghost'}" type="button" data-core-select="${core.id}" ${selected ? 'disabled' : ''}>${selected ? 'SELECTED' : 'SELECT'}</button>`;
    } else {
      action = `<button class="btn btn-small core-action ${canAfford ? 'btn-primary' : 'btn-ghost is-locked-btn'}" type="button" data-core-unlock="${core.id}" ${canAfford ? '' : 'disabled'}>${icon('lock')}<span>UNLOCK · ${fmt(core.cost)}</span></button>`;
    }
    return `<article class="core-card ${selected ? 'is-selected' : ''} ${owned ? '' : 'is-locked'}" style="--core:${core.color}; --accent:${core.accent}">
      <div class="core-emblem" aria-hidden="true">
        <span class="ce-halo"></span>
        <span class="ce-ring r1"></span>
        <span class="ce-ring r2"></span>
        <span class="ce-orb"></span>
        <span class="ce-bar"><i></i></span>
      </div>
      <div class="core-info">
        <div class="core-title"><h3>${core.name}</h3><span class="core-role">${core.role}</span></div>
        <p class="core-desc">${core.desc}</p>
        <div class="core-stats">${statRow('POWER', core.stat.power)}${statRow('SPEED', core.stat.speed)}${statRow('CONTROL', core.stat.control)}</div>
        <div class="core-foot">
          <span class="core-hearts">${'♥'.repeat(core.hearts)} <em>${core.hearts} HEARTS</em></span>
          ${action}
        </div>
      </div>
    </article>`;
  }).join('');
}

els.coreList.addEventListener('click', (e) => {
  const selectBtn = e.target.closest('[data-core-select]');
  if (selectBtn) {
    const id = selectBtn.getAttribute('data-core-select');
    const res = Store.selectCore(profile, id);
    if (res.ok) {
      save();
      audio.sfx('ui');
      renderHangar();
      refreshTitle();
      showToast(`${getCore(id).name} SELECTED`);
    }
    return;
  }
  const unlockBtn = e.target.closest('[data-core-unlock]');
  if (unlockBtn) {
    const id = unlockBtn.getAttribute('data-core-unlock');
    const res = Store.unlockCore(profile, id);
    if (res.ok) {
      Store.selectCore(profile, id);
      save();
      audio.sfx('buy');
      haptic(25);
      renderHangar();
      refreshTitle();
      showToast(`${getCore(id).name} UNLOCKED · SELECTED`);
    } else {
      audio.sfx('error');
      showToast(res.reason === 'shards' ? `NEED ${fmt(res.need)} MORE SHARDS` : 'CANNOT UNLOCK');
    }
  }
});

// ---------------------------------------------------------------------------
// Lab
// ---------------------------------------------------------------------------
function renderLab() {
  els.labShards.textContent = fmt(profile.shards);
  els.perkList.innerHTML = PERKS.map((perk) => {
    const level = profile.perks[perk.id] || 0;
    const cost = Store.perkCost(profile, perk.id);
    const maxed = cost === null;
    const can = !maxed && profile.shards >= cost;
    const pips = Array.from({ length: perk.max }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
    return `<article class="perk-row ${maxed ? 'is-maxed' : ''}" data-perk-row="${perk.id}">
      <div class="perk-icon">${ICONS[perk.icon] || ''}</div>
      <div class="perk-info">
        <div class="perk-title"><h3>${perk.name}</h3><div class="pips">${pips}</div></div>
        <p>${perk.desc}</p>
      </div>
      ${maxed
    ? '<span class="perk-max">MAX</span>'
    : `<button class="btn btn-small perk-buy ${can ? 'btn-primary' : 'btn-ghost is-locked-btn'}" type="button" data-perk-buy="${perk.id}" ${can ? '' : 'disabled'}><span class="gem"></span>${fmt(cost)}</button>`}
    </article>`;
  }).join('');
}

els.perkList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-perk-buy]');
  if (!btn) return;
  const id = btn.getAttribute('data-perk-buy');
  const res = Store.buyPerk(profile, id);
  if (res.ok) {
    save();
    audio.sfx('buy');
    haptic(25);
    renderLab();
    refreshTitle();
    showToast(`${getPerk(id).name} · LEVEL ${res.level}`);
  } else {
    audio.sfx('error');
    showToast(res.reason === 'shards' ? `NEED ${fmt(res.need)} MORE SHARDS` : 'NOT AVAILABLE');
  }
});

// ---------------------------------------------------------------------------
// Reset progress (two-tap)
// ---------------------------------------------------------------------------
function resetResetButton() {
  clearTimeout(state.resetTimer);
  state.resetArmed = false;
  els.btnReset.classList.remove('is-danger');
  els.btnReset.textContent = 'RESET PROGRESS';
}

els.btnReset.addEventListener('click', () => {
  if (!state.resetArmed) {
    state.resetArmed = true;
    els.btnReset.classList.add('is-danger');
    els.btnReset.textContent = 'TAP AGAIN TO ERASE EVERYTHING';
    audio.sfx('error');
    state.resetTimer = setTimeout(resetResetButton, 3200);
    return;
  }
  resetResetButton();
  profile = Store.defaultProfile();
  save();
  audio.setSfx(true);
  audio.setMusic(true);
  audio.sfx('back');
  refreshTitle();
  refreshAudioButtons();
  renderHangar();
  renderLab();
  showToast('PROGRESS RESET');
});

// ---------------------------------------------------------------------------
// Run flow
// ---------------------------------------------------------------------------
function getHint() {
  const game = state.game;
  if (!game || game.state !== 'playing' || !game.docked) return '';
  return state.hint || '';
}

function startRun(coreId = profile.selectedCore, opts = {}) {
  clearTimeout(state.overTimer);
  const core = getCore(coreId);
  const chosen = profile.unlockedCores.includes(core.id) ? core.id : 'nova';
  if (profile.selectedCore !== chosen) {
    profile.selectedCore = chosen;
    save();
  }
  hideToast();
  computeStage();
  state.gameToken += 1;
  const token = state.gameToken;
  const layout = stage.layout;
  renderer.resetForRun();
  state.paused = false;
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
  state.returnScreen = 'title';
  state.mode = 'game';
  state.screen = null;
  const firstTime = !profile.tutorialSeen && !opts.skipTutorial;
  state.dailyKey = opts.daily ? todayKey() : null;
  state.game = new Game({
    coreId: chosen,
    perks: profile.perks,
    seed: opts.seed ?? (opts.daily ? dailySeedFromKey(todayKey()) : makeSeed()),
    onEvent: (type, payload) => handleEngineEvent(type, payload, token),
    W: layout.W, H: layout.H, fieldTop: layout.fieldTop, coreY: layout.coreY,
    safeTop: layout.safeTop, safeBottom: layout.safeBottom,
    autoServe: !firstTime,
  });
  state.hint = firstTime ? 'DRAG TO MOVE  ·  SWIPE UP TO AIM & LAUNCH' : 'SWIPE UP TO AIM & LAUNCH';
  showScreen(null);
  audio.unlock();
  audio.setIntensity(1);
  audio.sfx('start');
  haptic(18);
  renderer.addFlash(0.24, '#9ff8ff');
  renderer.addZoom(0.022, layout.W / 2, layout.coreY);
  state.game.newRun();
  state.hint = firstTime ? 'DRAG TO MOVE  ·  SWIPE UP TO AIM & LAUNCH' : 'SWIPE UP TO AIM & LAUNCH';
}

function handleEngineEvent(type, p, token) {
  if (token !== state.gameToken) return;
  const game = state.game;
  if (!game) return;
  renderer.handleEvent(type, p, game);
  const run = game.run;
  const now = performance.now();
  switch (type) {
    case 'levelstart': {
      state.mode = 'game';
      state.paused = false;
      state.pointer = { id: null, mode: null, offset: 0, aiming: false };
      state.hint = p.level === 1 ? 'SWIPE UP TO AIM & LAUNCH' : '';
      renderer.clearTransient();
      showScreen(null);
      const mod = p.modifier ? getModifier(p.modifier) : null;
      if (p.isBoss) {
        renderer.setBanner('WARNING', p.name, { color: '#ff708f', subColor: '#ffd3dc', style: 'danger', duration: 1.9 });
        audio.setIntensity(1);
        haptic(35);
      } else if (mod) {
        renderer.setBanner(`SECTOR ${pad2(p.level)}`, `${p.name}  ·  ${mod.name}`, { color: '#f4f6ff', subColor: mod.color, duration: 1.5 });
        audio.setIntensity(1);
      } else {
        renderer.setBanner(`SECTOR ${pad2(p.level)}`, p.name, { color: '#f4f6ff', subColor: '#9fb4ff', duration: 1.35 });
        audio.setIntensity(1);
      }
      break;
    }
    case 'launch':
      state.hint = '';
      audio.sfx('launch');
      haptic(8);
      if (!profile.tutorialSeen) {
        profile.tutorialSeen = true;
        saveSoon();
      }
      if (game && !game.autoServe) game.autoServe = true;
      break;
    case 'wall':
      if (now - state.lastWallSound > 42) {
        state.lastWallSound = now;
        audio.sfx('wall');
      }
      break;
    case 'paddle':
      audio.sfx('paddle');
      haptic(5);
      break;
    case 'brickhit':
      audio.sfx(p.brick && p.brick.type === 'armored' ? 'armor' : 'hit', { combo: run.combo, overdrive: game.overdrive });
      if (now - state.lastHitVibe > 28) { state.lastHitVibe = now; haptic(7); }
      break;
    case 'brickdestroyed':
      audio.sfx('destroy', { combo: run.combo, overdrive: game.overdrive });
      if (p.brick && p.brick.boss) haptic(55);
      else if (now - state.lastHitVibe > 32) { state.lastHitVibe = now; haptic(12); }
      break;
    case 'crit': audio.sfx('crit'); break;
    case 'explosion': audio.sfx('explosion'); haptic(34); break;
    case 'shard': audio.sfx('shard'); haptic(10); break;
    case 'shardlost': audio.sfx('shardlost'); break;
    case 'tesla': audio.sfx('tesla'); break;
    case 'chain': audio.sfx('tesla'); break;
    case 'ignite': audio.sfx('hit', { combo: run.combo }); break;
    case 'heal': audio.sfx('upgrade'); haptic(22); break;
    case 'supernova': audio.sfx('explosion'); haptic(60); break;
    case 'turretfire': audio.sfx('bossfire'); break;
    case 'milestone': audio.sfx('odready'); haptic(22); break;
    case 'odready':
      audio.sfx('odready');
      haptic(28);
      renderer.floatText(renderer.overdriveButton.x + 50, renderer.overdriveButton.y - 28, 'OVERDRIVE READY', '#8ff5ff', 11, { life: 1.1, vy: -24 });
      break;
    case 'overdrive':
      audio.sfx('overdrive');
      audio.setIntensity(2);
      haptic(55);
      break;
    case 'overdriveend':
      audio.sfx('overdriveend');
      audio.setIntensity(1);
      break;
    case 'bossfire': audio.sfx('bossfire'); break;
    case 'hazarddestroyed': audio.sfx('hazarddestroyed'); break;
    case 'deflect': audio.sfx('deflect'); break;
    case 'bossdefeated': audio.sfx('bossdefeated'); haptic(95); break;
    case 'damage':
      audio.sfx('damage');
      haptic(75);
      state.hint = '';
      renderer.setBanner('CORE HIT', `${run.hearts} ${run.hearts === 1 ? 'HEART' : 'HEARTS'} LEFT`, {
        color: '#ff6b86', subColor: '#ffd3dc', style: 'danger', duration: 0.95,
      });
      break;
    case 'shield':
      audio.sfx('shield');
      haptic(28);
      break;
    case 'revive':
      audio.sfx('revive');
      haptic(70);
      renderer.setBanner('SECOND WIND', 'CORE RESTORED · ONE MORE CHANCE', { color: '#9ffcff', subColor: '#fff0c4', duration: 1.7 });
      break;
    case 'drain':
      if (p.outcome === 'shield') state.hint = '';
      else if (p.outcome === 'damage' || p.outcome === 'revive') {
        renderer.setBanner('DRAINED', 'SWIPE UP TO AIM & LAUNCH', { color: '#ff9fb4', subColor: '#dbe8ff', duration: 0.95 });
      }
      break;
    case 'levelclear':
      audio.sfx('levelclear');
      audio.setIntensity(1);
      haptic(26);
      renderer.setBanner('SECTOR CLEAR', `+${fmt(p.bonus)} BONUS  ·  +${fmt(p.shardBonus)} SHARDS`, {
        color: '#9ffcff', subColor: '#ffe08a', duration: 1.05,
      });
      state.hint = '';
      break;
    case 'draft':
      openDraft(p.cards);
      break;
    case 'upgrade':
      audio.sfx('upgrade');
      break;
    case 'gameover':
      handleGameOver(p, token);
      break;
    default:
      break;
  }
}

function openDraft(cards) {
  const game = state.game;
  if (!game) return;
  state.draftCards = cards;
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
  const next = game.run.level + 1;
  const nextBoss = next % 5 === 0;
  els.draftKicker.textContent = `SECTOR ${pad2(game.run.level)} CLEARED  ·  SCORE ${fmt(game.run.score)}`;
  els.draftSub.textContent = nextBoss
    ? `Next is a BOSS sector. Pick one mutation to carry into the fight.`
    : `Pick one mutation. It stays with you for the rest of this run.`;
  els.draftCards.innerHTML = cards.map((card, i) => {
    const def = card.def;
    const rarity = RARITY[def.rarity] || RARITY.common;
    const stackLabel = def.id === 'surge' ? `STACK ${card.next}` : `STACK ${card.next} / ${def.max}`;
    return `<button class="draft-card rarity-${def.rarity}" type="button" data-pick="${card.id}" style="--i:${i}; --rarity:${rarity.color}; --glow:${rarity.glow}">
      <span class="draft-glow" aria-hidden="true"></span>
      <span class="draft-num">0${i + 1}</span>
      <span class="draft-icon" aria-hidden="true">${ICONS[def.icon] || ''}</span>
      <span class="draft-body">
        <span class="draft-meta"><em>${rarity.label}</em><i>${def.tag}</i></span>
        <strong class="draft-name">${def.name}</strong>
        <span class="draft-desc">${def.desc}</span>
        <span class="draft-stack">${stackLabel}</span>
      </span>
      <span class="draft-go" aria-hidden="true">›</span>
    </button>`;
  }).join('');
  state.screen = 'draft';
  showScreen('draft');
  audio.sfx('ui');
}

els.draftCards.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pick]');
  if (!btn) return;
  chooseDraft(btn.getAttribute('data-pick'));
});

function chooseDraft(id) {
  if (state.screen !== 'draft' || !state.game || state.game.state !== 'draft') return;
  if (!state.draftCards.some((c) => c.id === id)) return;
  audio.unlock();
  audio.sfx('card');
  haptic(16);
  renderer.addFlash(0.1, '#9ff8ff');
  renderer.addZoom(0.018);
  state.draftCards = [];
  state.game.chooseUpgrade(id);
}

function handleGameOver(p, token) {
  if (token !== state.gameToken) return;
  state.paused = true;
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
  state.hint = '';
  audio.sfx('gameover');
  audio.setIntensity(0);
  haptic(110);
  const summary = Store.applyRunResult(profile, p);
  const daily = state.dailyKey ? Store.applyDailyResult(profile, state.dailyKey, p.score) : null;
  const dailyMode = !!state.dailyKey;
  state.dailyKey = null;
  save();
  els.overKicker.textContent = `${dailyMode ? 'DAILY RUN' : 'RUN TERMINATED'}  ·  ${p.bossesKilled > 0 ? 'BOSSES ' + p.bossesKilled + '  ·  ' : ''}SEED ${String(p.seed).slice(-5)}`;
  els.overTitle.textContent = dailyMode ? 'DAILY RUN COMPLETE' : p.level >= 5 ? 'CORE LOST' : 'CORE SHATTERED';
  els.overScore.textContent = fmt(p.score);
  els.overBest.classList.toggle('show', summary.newBest || !!(daily && daily.newBest));
  els.overBest.textContent = summary.newBest ? 'NEW BEST' : (daily && daily.newBest ? 'DAILY BEST' : '');
  els.overSector.textContent = pad2(p.level);
  els.overCombo.textContent = fmt(p.bestCombo);
  els.overBricks.textContent = fmt(p.bricksBroken);
  els.overShards.textContent = `+${fmt(p.shards)}`;
  const stacks = Object.entries(p.stacks || {}).filter(([, n]) => n > 0);
  els.overBuild.innerHTML = stacks.length
    ? stacks.map(([id, n]) => {
      const def = UPGRADES[id];
      if (!def) return '';
      const rarity = RARITY[def.rarity] || RARITY.common;
      return `<span class="build-chip" style="--rarity:${rarity.color}" title="${def.name}">${ICONS[def.icon] || ''}<b>${n > 1 ? `×${n}` : ''}</b></span>`;
    }).join('')
    : '<span class="build-empty">NO MUTATIONS COLLECTED</span>';
  state.mode = 'game';
  state.returnScreen = 'title';
  state.screen = 'gameover';
  showScreen('gameover');
}

// ---------------------------------------------------------------------------
// Pause
// ---------------------------------------------------------------------------
function openPause() {
  const game = state.game;
  if (!game || (game.state !== 'playing' && game.state !== 'levelclear')) return;
  if (state.screen !== null) return;
  state.paused = true;
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
  els.pauseScore.textContent = fmt(game.run.score);
  els.pauseSector.textContent = pad2(game.run.level);
  refreshAudioButtons();
  state.screen = 'pause';
  showScreen('pause');
  audio.sfx('ui');
}

function resumeRun() {
  if (state.screen !== 'pause') return;
  state.paused = false;
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
  state.screen = null;
  showScreen(null);
  audio.sfx('ui');
}

function restartRun() {
  if (state.screen !== 'pause') return;
  state.paused = false;
  startRun(profile.selectedCore, { skipTutorial: true });
}

function quitRun() {
  goTitle();
  audio.sfx('back');
}

// ---------------------------------------------------------------------------
// Pointer input on the canvas
// ---------------------------------------------------------------------------
function eventToWorld(e) {
  const rect = els.canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (renderer.W / rect.width),
    y: (e.clientY - rect.top) * (renderer.H / rect.height),
  };
}

function clearPointer() {
  state.pointer = { id: null, mode: null, offset: 0, aiming: false };
}

function onPointerDown(e) {
  audio.unlock();
  if (state.screen !== null || state.paused || !state.game || state.game.state !== 'playing') return;
  if (state.pointer.id !== null) return;
  const game = state.game;
  const pos = eventToWorld(e);
  const pb = renderer.pauseButton;
  const ob = renderer.overdriveButton;

  // Pause button
  if (Math.hypot(pos.x - pb.x, pos.y - pb.y) <= 30) {
    e.preventDefault();
    openPause();
    return;
  }
  // Overdrive button
  if (Math.hypot(pos.x - ob.x, pos.y - ob.y) <= 38) {
    e.preventDefault();
    if (game.overdrive) return;
    if (game.run.meter >= 100) {
      game.activateOverdrive();
    } else {
      audio.sfx('error');
      renderer.floatText(ob.x + 8, ob.y - 34, `${Math.floor(game.run.meter)}%`, '#9fb4ff', 12, { life: 0.5, vy: -24 });
    }
    return;
  }
  e.preventDefault();
  try { els.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }

  if (game.docked && pos.y < game.coreY - 64) {
    // Upper field: aim
    state.pointer = { id: e.pointerId, mode: 'aim', offset: 0, aiming: true };
    game.setAimAt(pos.x, pos.y);
  } else {
    // Lower field (or ball in play): relative drag for the core
    state.pointer = { id: e.pointerId, mode: 'move', offset: game.core.x - pos.x, aiming: false };
    game.setCoreTarget(pos.x + state.pointer.offset);
  }
}

function onPointerMove(e) {
  if (e.pointerId !== state.pointer.id) return;
  const game = state.game;
  if (!game || game.state !== 'playing' || state.screen !== null) return;
  e.preventDefault();
  const pos = eventToWorld(e);
  if (state.pointer.mode === 'aim') {
    if (game.docked) {
      if (pos.y < game.coreY - 40) game.setAimAt(pos.x, pos.y);
    }
  } else if (state.pointer.mode === 'move') {
    game.setCoreTarget(pos.x + state.pointer.offset);
  }
}

function onPointerUp(e) {
  if (e.pointerId !== state.pointer.id) return;
  const game = state.game;
  const mode = state.pointer.mode;
  const pos = eventToWorld(e);
  clearPointer();
  if (!game || game.state !== 'playing' || state.screen !== null) return;
  if (mode === 'aim' && game.docked) {
    if (e.type !== 'pointercancel') game.launchAt(pos.x, pos.y);
  }
}

els.canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
els.canvas.addEventListener('pointermove', onPointerMove, { passive: false });
els.canvas.addEventListener('pointerup', onPointerUp, { passive: false });
els.canvas.addEventListener('pointercancel', onPointerUp, { passive: false });
els.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Keyboard (handy on desktop, Chromium-based testing, and hardware keyboards)
window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (state.screen === 'draft') {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= 3) {
      const card = state.draftCards[n - 1];
      if (card) chooseDraft(card.id);
      e.preventDefault();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (state.screen === 'pause') resumeRun();
    else if (state.screen === 'hangar' || state.screen === 'lab' || state.screen === 'help') goBack();
    else if (state.screen === null) openPause();
    else if (state.screen === 'gameover') goTitle();
    e.preventDefault();
    return;
  }
  if ((e.key === 'p' || e.key === 'P') && state.screen === 'title') {
    startRun();
    e.preventDefault();
    return;
  }
  if (state.screen === 'pause' && (e.key === 'Enter' || e.key === ' ')) {
    resumeRun();
    e.preventDefault();
    return;
  }
  const game = state.game;
  if (!game || game.state !== 'playing' || state.screen !== null || state.paused) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const dir = e.key === 'ArrowLeft' ? -1 : 1;
    if (state.pointer.id === null) {
      game.setCoreTarget(game.core.x + dir * 46);
    }
    e.preventDefault();
  } else if (e.key === ' ' || e.key === 'ArrowUp') {
    if (game.docked) {
      const ox = game.core.x;
      const oy = game.coreY - 16;
      game.launchAt(ox + Math.cos(game.aimAngle) * 140, oy + Math.sin(game.aimAngle) * 140);
    }
    e.preventDefault();
  } else if (e.key === 'o' || e.key === 'O') {
    if (game.run.meter >= 100 && !game.overdrive) game.activateOverdrive();
    e.preventDefault();
  }
});

// ---------------------------------------------------------------------------
// UI button wiring
// ---------------------------------------------------------------------------
els.playBtn.addEventListener('click', () => {
  audio.unlock();
  startRun();
});
els.playIcon.innerHTML = ICONS.play;
els.dailyBtn.addEventListener('click', () => {
  audio.unlock();
  startRun(profile.selectedCore, { skipTutorial: true, daily: true });
});
els.dailyIcon.innerHTML = ICONS.daily;
els.masterAudio.addEventListener('click', () => {
  const anyOn = profile.sfx || profile.music;
  profile.sfx = !anyOn;
  profile.music = !anyOn;
  audio.setSfx(profile.sfx);
  audio.setMusic(profile.music);
  if (profile.sfx) audio.unlock();
  save();
  refreshAudioButtons();
  audio.sfx('ui');
});

document.querySelectorAll('[data-open]').forEach((btn) => {
  btn.addEventListener('click', () => openSheet(btn.getAttribute('data-open')));
});
document.querySelectorAll('[data-back]').forEach((btn) => {
  btn.addEventListener('click', goBack);
});
$('btn-resume').addEventListener('click', resumeRun);
$('btn-restart-run').addEventListener('click', restartRun);
$('btn-quit-run').addEventListener('click', quitRun);
els.toggleSfx.addEventListener('click', () => {
  profile.sfx = !profile.sfx;
  audio.setSfx(profile.sfx);
  save();
  refreshAudioButtons();
  audio.sfx('ui');
});
els.toggleMusic.addEventListener('click', () => {
  profile.music = !profile.music;
  audio.setMusic(profile.music);
  if (profile.music) audio.unlock();
  save();
  refreshAudioButtons();
  audio.sfx('ui');
});
$('btn-redeploy').addEventListener('click', () => {
  audio.unlock();
  startRun(profile.selectedCore, { skipTutorial: true });
});
$('btn-over-hangar').addEventListener('click', () => openSheet('hangar'));
$('btn-over-menu').addEventListener('click', () => { audio.sfx('back'); goTitle(); });

// Static icons: back arrows and help cards
for (const btn of document.querySelectorAll('.btn-back')) {
  btn.innerHTML = `<span class="icon">${ICONS.arrowLeft}</span>`;
}
for (const [id, name] of [['help-icon-move', 'wide'], ['help-icon-aim', 'spark'], ['help-icon-chain', 'tesla'], ['help-icon-od', 'volt']]) {
  const host = $(id);
  if (host) host.innerHTML = ICONS[name] || '';
}

// Global first-gesture audio unlock (capture so it runs before buttons)
window.addEventListener('pointerdown', () => {
  if (state.pointer.id === null) audio.unlock();
}, { capture: true, passive: true });

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state.screen === null && state.game && state.game.state === 'playing') openPause();
    if (audio.ctx) audio.suspend();
  } else if (audio.ctx) {
    audio.resume();
  }
});
window.addEventListener('pagehide', () => { save(); });

/** Called by the Android shell when the app goes to the background. */
window.RicocoreOnPause = function RicocoreOnPause() {
  const g = state.game;
  if (state.screen === null && g && (g.state === 'playing' || g.state === 'levelclear')) openPause();
  if (audio.ctx) audio.suspend();
  save();
};
window.RicocoreOnResume = function RicocoreOnResume() {
  if (audio.ctx) audio.resume();
};

/** Called by the Android shell when the hardware back button is pressed. */
window.handleAndroidBack = function handleAndroidBack() {
  if (state.screen === 'hangar' || state.screen === 'lab' || state.screen === 'help') {
    goBack();
    return 'handled';
  }
  if (state.screen === 'pause') { resumeRun(); return 'handled'; }
  if (state.screen === 'draft') return 'handled';
  if (state.screen === 'gameover') { goTitle(); return 'handled'; }
  if (state.screen === null && state.game) {
    if (state.game.state === 'playing' || state.game.state === 'levelclear') openPause();
    else goTitle();
    return 'handled';
  }
  return 'exit';
};

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastTs = 0;
function frame(ts) {
  const dt = lastTs ? Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000)) : 0.016;
  lastTs = ts;
  const game = state.game;
  if (state.mode === 'game' && game) {
    const live = state.screen === null && !state.paused;
    if (live && (game.state === 'playing' || game.state === 'levelclear')) {
      try {
        game.update(dt);
      } catch (err) {
        // Never let a single frame crash the app; pause and report to console.
        console.error('RICOCORE update error', err);
        if (state.screen === null) openPause();
      }
    }
    renderer.draw(game, {
      mode: 'game',
      dt,
      aiming: state.pointer.mode === 'aim',
      hint: getHint(),
    });
  } else {
    renderer.draw(null, { mode: 'menu', dt });
  }
  requestAnimationFrame(frame);
}

function populateAll() {
  refreshTitle();
  refreshAudioButtons();
  if (state.screen === 'hangar') renderHangar();
  if (state.screen === 'lab') renderLab();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  computeStage();
  renderer._buildAttractBricks();
  populateAll();
  audio.setSfx(profile.sfx);
  audio.setMusic(profile.music);
  // Wait briefly for the bundled fonts so the first canvas frame is crisp.
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.race([
        Promise.all([
          document.fonts.load('700 30px "Chakra Petch"'),
          document.fonts.load('600 12px "Chakra Petch"'),
          document.fonts.load('600 14px "Outfit"'),
          document.fonts.load('400 14px "Outfit"'),
        ]),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    }
  } catch (_) { /* fonts fall back cleanly */ }
  showScreen('title');
  refreshTitle();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// QA / debug hooks (harmless in production, used by the automated UI check)
// ---------------------------------------------------------------------------
window.RicocoreDebug = {
  get state() { return state; },
  get game() { return state.game; },
  get profile() { return profile; },
  renderer, audio, storage,
  startRun(opts = {}) {
    if (opts.coins !== undefined) { profile.shards = opts.coins; save(); }
    if (opts.unlock) {
      for (const id of opts.unlock) {
        if (!profile.unlockedCores.includes(id)) profile.unlockedCores.push(id);
      }
    }
    if (opts.perks) Object.assign(profile.perks, opts.perks);
    startRun(opts.coreId || profile.selectedCore, { skipTutorial: true, seed: opts.seed, daily: !!opts.daily });
    return state.game;
  },
  /** Fast-forward the current run. Drafts auto-pick via chooseId (or the first card). */
  advance(seconds, opts = {}) {
    const game = state.game;
    if (!game) return null;
    const dt = 1 / 60;
    const steps = Math.ceil(seconds * 60);
    for (let i = 0; i < steps; i++) {
      if (game.state === 'gameover') break;
      if (game.state === 'draft') {
        if (opts.stopAtDraft) break;
        const card = opts.chooseId ? game.draft.find((c) => c.id === opts.chooseId) : null;
        chooseDraft((card || game.draft[0]).id);
        if (opts.stopAtDraft) break;
      }
      game.update(dt);
    }
    return game.state;
  },
  /** Instantly clear the current sector (to preview the draft screen). */
  clearSector() {
    const game = state.game;
    if (!game || game.state !== 'playing') return false;
    for (const b of game.bricks) b.alive = false;
    game.bricks = [];
    game.overdrive = false;
    game.finishLevel();
    return true;
  },
  /** Jump straight to any sector (for visual QA of bosses and layouts). */
  jump(level, stacks = {}) {
    const game = state.game;
    if (!game) return false;
    Object.assign(game.run.stacks, stacks);
    if (stacks.wide || stacks.aegis) {
      // beginLevel derives paddle width/shields from stacks.
    }
    game.overdrive = false;
    game.beginLevel(level);
    return true;
  },
  openPause, resumeRun, startRunFromMenu() { startRun(profile.selectedCore, { skipTutorial: true }); },
  goTitle, openSheet, goBack,
  chooseDraft,
};

boot();
