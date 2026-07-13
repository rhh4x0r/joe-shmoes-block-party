'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// JOE SHMOES: BLOCK PARTY
// Gameplay is drawn to an offscreen scene and displayed through ASCILINE's
// colored ASCII-cell rendering model (see asciline.js and ASCILINE-LICENSE.txt).
// ─────────────────────────────────────────────────────────────────────────────

const canvas = document.querySelector('#game');
const surface = new AsciLine.AscilineSurface(canvas, {
  width: 1100,
  height: 620,
  cols: 138,
  rows: 78,
  fps: 30,
  mode: 3,
  pixelMode: false,
  background: '#080216',
});

const overlay = document.querySelector('#overlay');
const overlayKicker = document.querySelector('#overlay-kicker');
const overlayTitle = document.querySelector('#overlay-title');
const overlayCopy = document.querySelector('#overlay-copy');
const characterSelect = document.querySelector('#character-select');
const characterCards = [...document.querySelectorAll('.character-card')];
const startButton = document.querySelector('#start-button');
const rosterButton = document.querySelector('#roster-button');
const soundButton = document.querySelector('#sound-button');
const bestScoreLabel = document.querySelector('#best-score');

const VIEW_W = 1100;
const VIEW_H = 620;
const WORLD_W = 2400;
const GROUND_Y = 535;
const ROUND_TIME = 90;

const CONFIG = Object.freeze({
  gravity: 1150,
  jumpSpeed: 510,
  comboWindow: 2.3,
  buildings: [
    { x: 230, y: 175, w: 390, h: 360, color: '#8247d6', trim: '#c687ff', name: 'SHMOE TOWER' },
    { x: 905, y: 105, w: 430, h: 430, color: '#d43f78', trim: '#ff8fbd', name: 'BANK OF AVERAGE' },
    { x: 1650, y: 145, w: 430, h: 390, color: '#237c91', trim: '#56e3dd', name: 'THE DAILY GRIND' },
  ],
  score: { segment: 125, enemy: 180, building: 1800, pickup: 75, timeBonus: 25 },
});

const ROSTER = Object.freeze({
  bruiser: {
    id: 'bruiser', name: 'BRUISER', number: 531, image: 'assets/joes/531.png',
    hp: 7, speed: 205, climb: 150, damage: 48, kickDamage: 58,
    body: '#19b8dd', accent: '#dff9ff', skin: '#d99816', special: 'GROUND POUND',
  },
  runner: {
    id: 'runner', name: 'RUNNER', number: 111, image: 'assets/joes/111.png',
    hp: 5, speed: 285, climb: 220, damage: 31, kickDamage: 39,
    body: '#f3f2ee', accent: '#1846e8', skin: '#865640', special: 'SHOULDER RUSH',
  },
  king: {
    id: 'king', name: 'THE KING', number: 2189, image: 'assets/joes/2189.png',
    hp: 9, speed: 225, climb: 170, damage: 39, kickDamage: 48,
    body: '#ad7dca', accent: '#ffd12e', skin: '#ddb08f', special: 'ROYAL ROAR',
  },
});

const joeSprites = window.JOE_ASCII_SPRITES;

const keys = new Set();
let selectedJoe = 'bruiser';
let state = 'menu';
let lastTime = 0;
let elapsed = 0;
let timeLeft = ROUND_TIME;
let score = 0;
let combo = 0;
let comboTimer = 0;
let cameraX = 0;
let shake = 0;
let flash = 0;
let particles = [];
let projectiles = [];
let pickups = [];
let enemies = [];
let buildings = [];
let player = null;
let audioContext = null;
let soundOn = true;
let lastTutorial = '';
let tutorialTimer = 0;

function loadBest() {
  const value = Number(localStorage.getItem('joeBlockPartyBest') || 0);
  bestScoreLabel.textContent = `BEST ${String(value).padStart(6, '0')}`;
  return value;
}

loadBest();

function createBuildings() {
  return CONFIG.buildings.map((base, buildingIndex) => {
    const cols = 3;
    const rows = 3;
    const segments = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        segments.push({
          id: `${buildingIndex}-${row}-${col}`,
          col, row, hp: 100, maxHp: 100,
          x: base.x + col * base.w / cols,
          y: base.y + row * base.h / rows,
          w: base.w / cols,
          h: base.h / rows,
        });
      }
    }
    return { ...base, segments, destroyed: false, collapse: 0, announced: false };
  });
}

function makeEnemy(type, x, y, buildingIndex = -1) {
  const stats = type === 'helicopter'
    ? { hp: 5, speed: 88, fireRate: 2.2, r: 34 }
    : type === 'rooftop'
      ? { hp: 2, speed: 0, fireRate: 2.8, r: 17 }
      : { hp: 3, speed: 55, fireRate: 2.45, r: 25 };
  return { type, x, y, buildingIndex, ...stats, maxHp: stats.hp, fireTimer: .8 + Math.random() * 1.4, hurt: 0, dead: false, phase: Math.random() * Math.PI * 2 };
}

function resetGame() {
  const joe = ROSTER[selectedJoe];
  buildings = createBuildings();
  player = {
    joe, x: 90, y: GROUND_Y, w: 72, h: 128, vx: 0, vy: 0,
    hp: joe.hp, maxHp: joe.hp, energy: 100, facing: 1,
    onGround: true, climbing: false, invuln: 0, attackTimer: 0,
    attackType: '', chargeTimer: 0, roarTimer: 0,
  };
  enemies = [
    makeEnemy('van', 760, GROUND_Y - 18),
    makeEnemy('van', 1480, GROUND_Y - 18),
    makeEnemy('van', 2220, GROUND_Y - 18),
    ...buildings.map((b, index) => makeEnemy('rooftop', b.x + b.w * .67, b.y - 18, index)),
    makeEnemy('helicopter', 1180, 115),
  ];
  particles = [];
  projectiles = [];
  pickups = [];
  score = 0;
  combo = 0;
  comboTimer = 0;
  elapsed = 0;
  timeLeft = ROUND_TIME;
  cameraX = 0;
  shake = 0;
  flash = 0;
  lastTutorial = 'MOVE TO A BUILDING · CLIMB WITH W / ▲';
  tutorialTimer = 5;
  surface.forceRender();
}

function startGame() {
  unlockAudio();
  resetGame();
  state = 'playing';
  overlay.classList.add('hidden');
  canvas.focus();
  sfx('start');
}

function showMenu() {
  state = 'menu';
  overlay.classList.remove('hidden');
  characterSelect.classList.remove('hidden');
  rosterButton.classList.add('hidden');
  overlayKicker.textContent = 'PICK YOUR GIANT JOE';
  overlayTitle.innerHTML = `IT'S TIME TO<br><span>WRECK THE BLOCK.</span>`;
  overlayCopy.textContent = 'Smash all three buildings before time runs out. Watch the rooftops—the city is fighting back.';
  startButton.textContent = 'START RAMPAGE';
}

function endGame(won) {
  if (state !== 'playing') return;
  state = won ? 'won' : 'lost';
  if (won) score += Math.floor(timeLeft) * CONFIG.score.timeBonus;
  const previousBest = loadBest();
  const best = Math.max(previousBest, score);
  localStorage.setItem('joeBlockPartyBest', String(best));
  loadBest();

  overlay.classList.remove('hidden');
  characterSelect.classList.add('hidden');
  rosterButton.classList.remove('hidden');
  overlayKicker.textContent = won ? 'CITY: ABSOLUTELY SHMOE-SMASHED' : 'THE BLOCK SURVIVED THIS ROUND';
  overlayTitle.innerHTML = won ? `BLOCK PARTY<br><span>COMPLETE!</span>` : `NOT QUITE<br><span>AVERAGE.</span>`;
  const destroyed = buildings.filter(b => b.destroyed).length;
  overlayCopy.textContent = won
    ? `${player.joe.name} cleared the city with ${Math.ceil(timeLeft)} seconds left. Score ${score.toLocaleString()} · Best ${best.toLocaleString()}.`
    : `${destroyed} of 3 buildings demolished. Score ${score.toLocaleString()}. Recharge, rethink, and wreck it again.`;
  startButton.textContent = 'RUN IT BACK';
  sfx(won ? 'win' : 'lose');
}

function unlockAudio() {
  if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
  if (audioContext.state === 'suspended') audioContext.resume();
}

function tone(frequency, duration, type = 'square', volume = .045, offset = 0) {
  if (!soundOn || !audioContext) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime + offset);
  gain.gain.setValueAtTime(volume, audioContext.currentTime + offset);
  gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + offset + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(audioContext.currentTime + offset);
  oscillator.stop(audioContext.currentTime + offset + duration);
}

function sfx(name) {
  if (!soundOn) return;
  if (name === 'hit') { tone(105, .08, 'square', .05); tone(62, .12, 'sawtooth', .04, .03); }
  if (name === 'break') { tone(75, .18, 'sawtooth', .055); tone(48, .24, 'square', .03, .06); }
  if (name === 'hurt') tone(145, .2, 'sawtooth', .05);
  if (name === 'pickup') { tone(440, .08, 'square', .035); tone(660, .11, 'square', .03, .07); }
  if (name === 'special') { tone(70, .35, 'sawtooth', .06); tone(180, .3, 'square', .035, .04); }
  if (name === 'start') { tone(220, .09, 'square', .03); tone(330, .09, 'square', .03, .08); tone(550, .15, 'square', .03, .16); }
  if (name === 'win') [330, 440, 550, 770].forEach((f, i) => tone(f, .16, 'square', .035, i * .12));
  if (name === 'lose') [220, 165, 110].forEach((f, i) => tone(f, .24, 'sawtooth', .035, i * .16));
}

function addScore(amount, x = player.x, y = player.y - 80) {
  combo = comboTimer > 0 ? Math.min(combo + 1, 9) : 1;
  comboTimer = CONFIG.comboWindow;
  const total = Math.round(amount * (1 + (combo - 1) * .1));
  score += total;
  particles.push({ kind: 'text', x, y, vx: 0, vy: -35, life: 1, maxLife: 1, color: '#ffd44a', text: `+${total}` });
}

function burst(x, y, color, count = 14, speed = 150) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (.35 + Math.random() * .75);
    particles.push({ kind: 'debris', x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity - 45, life: .5 + Math.random() * .6, maxLife: 1.1, color, size: 3 + Math.random() * 8 });
  }
}

function nearestLiveSegment(originX, originY, rangeX, rangeY) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const building of buildings) {
    if (building.destroyed) continue;
    for (const segment of building.segments) {
      if (segment.hp <= 0) continue;
      const cx = segment.x + segment.w / 2;
      const cy = segment.y + segment.h / 2;
      const dx = Math.abs(cx - originX);
      const dy = Math.abs(cy - originY);
      if (dx <= rangeX + segment.w / 2 && dy <= rangeY + segment.h / 2) {
        const distance = dx + dy * .7;
        if (distance < nearestDistance) { nearest = { building, segment, cx, cy }; nearestDistance = distance; }
      }
    }
  }
  return nearest;
}

function damageSegment(building, segment, damage) {
  if (segment.hp <= 0 || building.destroyed) return false;
  segment.hp = Math.max(0, segment.hp - damage);
  burst(segment.x + segment.w / 2, segment.y + segment.h / 2, building.trim, 8, 115);
  shake = Math.max(shake, 5);
  if (segment.hp === 0) {
    addScore(CONFIG.score.segment, segment.x + segment.w / 2, segment.y + 30);
    burst(segment.x + segment.w / 2, segment.y + segment.h / 2, '#ffd44a', 18, 220);
    if (Math.random() < .27) spawnPickup(segment.x + segment.w / 2, segment.y + segment.h / 2);
    sfx('break');
  } else {
    sfx('hit');
  }

  if (building.segments.every(item => item.hp <= 0)) collapseBuilding(building);
  return true;
}

function collapseBuilding(building) {
  if (building.destroyed) return;
  building.destroyed = true;
  building.collapse = 0.001;
  addScore(CONFIG.score.building, building.x + building.w / 2, building.y);
  shake = 24;
  flash = .35;
  lastTutorial = `${building.name} DEMOLISHED!`;
  tutorialTimer = 2.2;
  for (let i = 0; i < 55; i++) burst(building.x + Math.random() * building.w, building.y + Math.random() * building.h, i % 3 ? building.color : building.trim, 1, 260);
  enemies.forEach(enemy => {
    if (enemy.type === 'rooftop' && enemy.buildingIndex === buildings.indexOf(building)) defeatEnemy(enemy, true);
  });
  sfx('special');
}

function spawnPickup(x, y) {
  pickups.push({ x, y, vy: -110, type: Math.random() < .46 ? 'health' : 'energy', life: 13, bob: Math.random() * 6 });
}

function attackEnemies(x, y, rangeX, rangeY, damage, force = 1) {
  for (const enemy of enemies) {
    if (enemy.dead) continue;
    if (Math.abs(enemy.x - x) < rangeX + enemy.r && Math.abs(enemy.y - y) < rangeY + enemy.r) {
      enemy.hp -= damage;
      enemy.hurt = .22;
      enemy.x += player.facing * 18 * force;
      burst(enemy.x, enemy.y, '#ff5d88', 10, 150);
      if (enemy.hp <= 0) defeatEnemy(enemy);
    }
  }
}

function defeatEnemy(enemy, quiet = false) {
  if (enemy.dead) return;
  enemy.dead = true;
  burst(enemy.x, enemy.y, enemy.type === 'helicopter' ? '#67e9f0' : '#ffb14a', 22, 210);
  if (!quiet) addScore(CONFIG.score.enemy, enemy.x, enemy.y);
}

function performAttack(type) {
  if (state !== 'playing' || player.attackTimer > 0 || player.chargeTimer > 0) return;
  const isKick = type === 'kick';
  player.attackType = type;
  player.attackTimer = isKick ? .38 : .28;
  const attackX = player.x + player.facing * (isKick ? 68 : 58);
  const attackY = player.y - 64;
  const target = nearestLiveSegment(attackX, attackY, isKick ? 82 : 68, isKick ? 78 : 68);
  if (target) damageSegment(target.building, target.segment, isKick ? player.joe.kickDamage : player.joe.damage);
  attackEnemies(attackX, attackY, isKick ? 88 : 72, 70, isKick ? 2 : 1, isKick ? 1.5 : 1);
  player.energy = Math.min(100, player.energy + (target ? 5 : 1));
  if (!target) sfx('hit');
}

function useSpecial() {
  if (state !== 'playing' || player.energy < 60 || player.attackTimer > 0) return;
  player.energy -= 60;
  shake = 15;
  flash = .22;
  sfx('special');

  if (player.joe.id === 'bruiser') {
    player.attackType = 'ground-pound';
    player.attackTimer = .65;
    for (const building of buildings) {
      for (const segment of building.segments) {
        const cx = segment.x + segment.w / 2;
        const cy = segment.y + segment.h / 2;
        if (Math.abs(cx - player.x) < 185 && Math.abs(cy - (player.y - 40)) < 210) damageSegment(building, segment, 68);
      }
    }
    attackEnemies(player.x, player.y - 50, 210, 180, 4, 3);
    burst(player.x, player.y - 10, '#ffd44a', 34, 300);
  } else if (player.joe.id === 'runner') {
    player.chargeTimer = .72;
    player.attackType = 'charge';
    player.attackTimer = .72;
    burst(player.x, player.y - 60, '#4cf4dc', 18, 220);
  } else {
    player.roarTimer = .65;
    player.attackType = 'roar';
    player.attackTimer = .65;
    projectiles.forEach(projectile => burst(projectile.x, projectile.y, '#ffd44a', 5, 100));
    projectiles = projectiles.filter(projectile => Math.abs(projectile.x - player.x) > 250 || Math.abs(projectile.y - player.y) > 230);
    attackEnemies(player.x, player.y - 60, 245, 220, 3, 4);
    const target = nearestLiveSegment(player.x, player.y - 70, 185, 190);
    if (target) damageSegment(target.building, target.segment, 58);
  }
}

function buildingForPlayer() {
  return buildings.find(building => !building.destroyed && player.x > building.x - 24 && player.x < building.x + building.w + 24 && player.y > building.y - 4);
}

function damagePlayer(amount = 1, sourceX = player.x) {
  if (player.invuln > 0 || state !== 'playing') return;
  player.hp -= amount;
  player.invuln = 1.15;
  player.climbing = false;
  player.vy = -180;
  player.vx = sourceX < player.x ? 220 : -220;
  shake = 12;
  flash = .22;
  combo = 0;
  comboTimer = 0;
  burst(player.x, player.y - 60, '#ff546f', 18, 190);
  sfx('hurt');
  if (player.hp <= 0) endGame(false);
}

function shoot(enemy) {
  const originY = enemy.type === 'van' ? enemy.y - 15 : enemy.y;
  const dx = player.x - enemy.x;
  const dy = (player.y - 62) - originY;
  const length = Math.max(1, Math.hypot(dx, dy));
  const speed = enemy.type === 'helicopter' ? 250 : 215;
  projectiles.push({ x: enemy.x, y: originY, vx: dx / length * speed, vy: dy / length * speed, r: enemy.type === 'helicopter' ? 7 : 5, life: 5, color: enemy.type === 'helicopter' ? '#67e9f0' : '#ffdf5d' });
}

function updatePlayer(dt) {
  player.invuln = Math.max(0, player.invuln - dt);
  player.attackTimer = Math.max(0, player.attackTimer - dt);
  player.roarTimer = Math.max(0, player.roarTimer - dt);

  const left = keys.has('a') || keys.has('arrowleft');
  const right = keys.has('d') || keys.has('arrowright');
  const up = keys.has('w') || keys.has('arrowup');
  const down = keys.has('s') || keys.has('arrowdown');
  const horizontal = (right ? 1 : 0) - (left ? 1 : 0);
  const building = buildingForPlayer();

  if (player.chargeTimer > 0) {
    player.chargeTimer -= dt;
    player.vx = player.facing * 620;
    const chargeX = player.x + player.facing * 65;
    const target = nearestLiveSegment(chargeX, player.y - 58, 65, 75);
    if (target && !target.segment.chargeHit) {
      target.segment.chargeHit = true;
      damageSegment(target.building, target.segment, 78);
      setTimeout(() => { target.segment.chargeHit = false; }, 350);
    }
    attackEnemies(chargeX, player.y - 60, 70, 72, 2, 3);
    if (Math.random() < .75) particles.push({ kind: 'debris', x: player.x - player.facing * 30, y: player.y - 45, vx: -player.facing * 100, vy: 0, life: .3, maxLife: .3, color: '#4cf4dc', size: 5 });
  } else if (building && (up || down || player.climbing)) {
    player.climbing = true;
    player.onGround = false;
    player.vy = ((down ? 1 : 0) - (up ? 1 : 0)) * player.joe.climb;
    player.vx = horizontal * player.joe.speed * .48;
    player.y += player.vy * dt;
    const top = building.y + 10;
    if (player.y < top) { player.y = top; player.climbing = false; player.onGround = true; }
    if (player.y >= GROUND_Y) { player.y = GROUND_Y; player.climbing = false; player.onGround = true; }
  } else {
    player.climbing = false;
    player.vx += (horizontal * player.joe.speed - player.vx) * Math.min(1, dt * (player.onGround ? 12 : 5));
    player.vy += CONFIG.gravity * dt;
    player.y += player.vy * dt;
    if (player.y >= GROUND_Y) { player.y = GROUND_Y; player.vy = 0; player.onGround = true; }
  }

  player.x += player.vx * dt;
  player.x = Math.max(40, Math.min(WORLD_W - 40, player.x));
  if (horizontal) player.facing = horizontal;

  for (const pickup of pickups) {
    if (Math.abs(pickup.x - player.x) < 50 && Math.abs(pickup.y - (player.y - 60)) < 70) {
      pickup.life = 0;
      if (pickup.type === 'health') player.hp = Math.min(player.maxHp, player.hp + 2);
      else player.energy = Math.min(100, player.energy + 42);
      addScore(CONFIG.score.pickup, pickup.x, pickup.y);
      sfx('pickup');
    }
  }
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    if (enemy.dead) continue;
    enemy.hurt = Math.max(0, enemy.hurt - dt);
    enemy.fireTimer -= dt;
    if (enemy.type === 'van') {
      const distance = player.x - enemy.x;
      if (Math.abs(distance) > 270) enemy.x += Math.sign(distance) * enemy.speed * dt;
    } else if (enemy.type === 'helicopter') {
      enemy.x += Math.sign(player.x - enemy.x) * enemy.speed * dt;
      enemy.y = 105 + Math.sin(elapsed * 1.6 + enemy.phase) * 34;
    } else if (enemy.buildingIndex >= 0 && buildings[enemy.buildingIndex].destroyed) {
      defeatEnemy(enemy, true);
      continue;
    }

    const distance = Math.hypot(player.x - enemy.x, (player.y - 60) - enemy.y);
    if (enemy.fireTimer <= 0 && distance < (enemy.type === 'helicopter' ? 650 : 520)) {
      shoot(enemy);
      enemy.fireTimer = enemy.fireRate * (.82 + Math.random() * .36);
    }
    if (enemy.type === 'van' && Math.abs(enemy.x - player.x) < 55 && player.y > GROUND_Y - 95) damagePlayer(1, enemy.x);
  }
  enemies = enemies.filter(enemy => !enemy.dead || enemy.hurt > 0);
}

function updateProjectiles(dt) {
  for (const projectile of projectiles) {
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;
    projectile.life -= dt;
    if (Math.hypot(projectile.x - player.x, projectile.y - (player.y - 62)) < projectile.r + 34) {
      projectile.life = 0;
      damagePlayer(1, projectile.x);
    }
  }
  projectiles = projectiles.filter(projectile => projectile.life > 0 && projectile.x > -40 && projectile.x < WORLD_W + 40 && projectile.y > -40 && projectile.y < VIEW_H + 80);
}

function updatePickups(dt) {
  for (const pickup of pickups) {
    pickup.vy += 390 * dt;
    pickup.y += pickup.vy * dt;
    if (pickup.y > GROUND_Y - 20) { pickup.y = GROUND_Y - 20; pickup.vy *= -.25; }
    pickup.life -= dt;
    pickup.bob += dt * 4;
  }
  pickups = pickups.filter(pickup => pickup.life > 0);
}

function updateParticles(dt) {
  for (const particle of particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    if (particle.kind === 'debris') particle.vy += 340 * dt;
    particle.life -= dt;
  }
  particles = particles.filter(particle => particle.life > 0);
}

function update(dt) {
  if (state !== 'playing') return;
  elapsed += dt;
  timeLeft = Math.max(0, ROUND_TIME - elapsed);
  comboTimer = Math.max(0, comboTimer - dt);
  if (comboTimer === 0) combo = 0;
  tutorialTimer = Math.max(0, tutorialTimer - dt);
  shake = Math.max(0, shake - 32 * dt);
  flash = Math.max(0, flash - dt);

  updatePlayer(dt);
  updateEnemies(dt);
  updateProjectiles(dt);
  updatePickups(dt);
  updateParticles(dt);

  for (const building of buildings) if (building.collapse > 0 && building.collapse < 1) building.collapse = Math.min(1, building.collapse + dt * .62);
  cameraX += (Math.max(0, Math.min(WORLD_W - VIEW_W, player.x - VIEW_W * .42)) - cameraX) * Math.min(1, dt * 4.5);

  if (buildings.every(building => building.destroyed)) endGame(true);
  else if (timeLeft <= 0) endGame(false);
}

let renderJitterX = 0;
let renderJitterY = 0;

function worldToScreenX(x, parallax = 1) { return x - cameraX * parallax + renderJitterX; }
function worldToScreenY(y) { return y + renderJitterY; }

function drawBackground() {
  surface.beginFrame('#170735');
  surface.rect(0, 180, VIEW_W, 355, '.', '#52206f');
  surface.rect(0, 385, VIEW_W, 150, ':', '#9b3f72');
  surface.circle(865 - cameraX * .03, 105, 62, '@', '#ffd65a', true);

  for (let layer = 0; layer < 2; layer++) {
    const speed = layer ? .18 : .08;
    const color = layer ? '#331452' : '#24103f';
    const windowColor = layer ? '#713a76' : '#4b285f';
    const spacing = layer ? 125 : 170;
    for (let x = -200; x < WORLD_W + 300; x += spacing) {
      const px = x - cameraX * speed;
      const height = (layer ? 130 : 190) + Math.abs((x * 17) % 90);
      surface.rect(px, GROUND_Y - height, spacing - 8, height, layer ? 'H' : 'M', color);
      for (let wy = GROUND_Y - height + 24; wy < GROUND_Y - 18; wy += 31) {
        for (let wx = px + 16; wx < px + spacing - 18; wx += 30) surface.rect(wx, wy, 10, 15, 'o', windowColor);
      }
    }
  }

  surface.rect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y, '=', '#221239');
  surface.line(0, GROUND_Y, VIEW_W, GROUND_Y, '#', '#7a558f');
  for (let x = 0; x < VIEW_W; x += 70) surface.text(x, 585, '----', '#75506f');
}

function drawBuilding(building) {
  const baseX = worldToScreenX(building.x);
  if (baseX + building.w < -80 || baseX > VIEW_W + 80) return;
  const collapseOffset = building.collapse ? Math.pow(building.collapse, 1.7) * building.h : 0;
  if (building.collapse >= .96) return;

  for (const segment of building.segments) {
    const x = worldToScreenX(segment.x);
    const y = worldToScreenY(segment.y + collapseOffset);
    const damage = 1 - segment.hp / segment.maxHp;
    const glyph = segment.hp <= 0 ? '.' : damage > .55 ? 'X' : damage > .15 ? 'A' : '#';
    const color = segment.hp <= 0 ? '#160e23' : building.color;
    surface.rect(x + 2, y + 2, segment.w - 4, segment.h - 4, glyph, color);
    surface.frame(x + 2, y + 2, segment.w - 4, segment.h - 4, '+', building.trim);

    if (segment.hp > 0) {
      for (let wx = x + 20; wx < x + segment.w - 15; wx += 38) {
        for (let wy = y + 22; wy < y + segment.h - 14; wy += 38) surface.rect(wx, wy, 17, 22, 'o', (Math.floor(wx + wy) % 3) ? '#ffd45d' : '#5cf0e1');
      }
    }
    if (damage > .15) {
      surface.line(x + segment.w * .2, y + segment.h * .12, x + segment.w * .48, y + segment.h * .42, '/', '#21102f');
      surface.line(x + segment.w * .48, y + segment.h * .42, x + segment.w * .35, y + segment.h * .72, '\\', '#21102f');
      surface.line(x + segment.w * .35, y + segment.h * .72, x + segment.w * .7, y + segment.h * .9, '/', '#21102f');
    }
  }
  const roofY = worldToScreenY(building.y - 14 + collapseOffset);
  surface.rect(baseX - 10, roofY, building.w + 20, 16, '=', '#12091f');
  surface.text(baseX + building.w / 2, roofY + 22, building.name, building.trim, 'center');
}

function drawEnemy(enemy) {
  if (enemy.dead) return;
  const x = worldToScreenX(enemy.x);
  const y = worldToScreenY(enemy.y);
  if (x < -100 || x > VIEW_W + 100) return;
  const hurtColor = enemy.hurt > 0 ? '#fff9e8' : null;
  if (enemy.type === 'van') {
    surface.rect(x - 30, y - 22, 60, 26, '#', hurtColor || '#f25d4b');
    surface.rect(x - 16, y - 17, 23, 10, 'o', '#9be8ef');
    surface.circle(x - 18, y + 6, 8, '@', '#160a22', true);
    surface.circle(x + 19, y + 6, 8, '@', '#160a22', true);
    surface.point(x + 30, y - 10, '*', '#ffdf5d');
  } else if (enemy.type === 'rooftop') {
    surface.rect(x - 8, y - 22, 16, 22, 'H', hurtColor || '#ffdf5d');
    surface.circle(x, y - 28, 10, '@', '#eb4d80', true);
    surface.line(x, y - 16, x + (player.x < enemy.x ? -22 : 22), y - 16, '-', '#1c0d2e');
  } else {
    surface.rect(x - 35, y - 14, 70, 25, '#', hurtColor || '#57dce7');
    surface.rect(x - 12, y - 25, 28, 15, 'M', '#d8fbff');
    surface.line(x - 53, y - 5, x + 53, y - 5, '=', '#ff5f83');
    surface.line(x, y - 25, x, y - 43, '|', '#ffdf5d');
  }
}

function drawPlayer() {
  const x = worldToScreenX(player.x);
  const y = worldToScreenY(player.y);
  if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2) return;
  const bob = player.onGround && Math.abs(player.vx) > 15 ? Math.sin(elapsed * 12) * 4 : 0;
  const attackPush = player.attackTimer > 0 ? Math.sin((player.attackTimer / .65) * Math.PI) * 25 : 0;

  if (player.roarTimer > 0) {
    const progress = 1 - player.roarTimer / .65;
    surface.circle(x, y - 70, 40 + progress * 230, 'O', '#ffd44a');
  }

  const punching = player.attackType === 'punch' && player.attackTimer > 0;
  const kicking = player.attackType === 'kick' && player.attackTimer > 0;
  const forward = player.facing;

  // Legs, shoes, and tapered torso are drawn behind the portrait sprite.
  surface.rect(x - 27, y - 61 + bob, 20, 53, '#', '#241433');
  surface.rect(x + 7, y - 61 + bob, 20, 53, '#', '#241433');
  surface.rect(x - 31, y - 14 + bob, 29, 14, '#', '#0f0918');
  surface.rect(x + 3, y - 14 + bob, 29, 14, '#', '#0f0918');
  surface.circle(x - 40, y - 92 + bob, 19, '#', player.joe.body, true);
  surface.circle(x + 40, y - 92 + bob, 19, '#', player.joe.body, true);
  surface.rect(x - 43, y - 105 + bob, 86, 48, '#', player.joe.body);
  surface.rect(x - 34, y - 58 + bob, 68, 23, '#', player.joe.body);
  surface.rect(x - 28, y - 94 + bob, 56, 10, '=', player.joe.accent);
  surface.rect(x - 13, y - 122 + bob, 26, 22, '#', player.joe.skin);

  const backArmX = forward > 0 ? x - 58 : x + 40;
  surface.rect(backArmX, y - 98 + bob, 18, 55, '#', player.joe.body);
  surface.circle(backArmX + 9, y - 43 + bob, 10, '#', player.joe.skin, true);
  const armLength = punching ? 66 + attackPush : 25;
  const frontArmX = forward > 0 ? x + 36 : x - 36 - armLength;
  surface.rect(frontArmX, y - 99 + bob, armLength, 19, '#', player.joe.body);
  surface.circle(frontArmX + (forward > 0 ? armLength : 0), y - 90 + bob, 11, '#', player.joe.skin, true);
  if (kicking) {
    const kickStart = forward > 0 ? x + 12 : x - 12 - 78 - attackPush;
    surface.rect(kickStart, y - 43 + bob, 78 + attackPush, 23, 'X', '#170a28');
  }

  if (joeSprites[player.joe.id]) surface.drawSprite(joeSprites[player.joe.id], x, y - 220 + bob, 1, player.facing < 0);
  else surface.circle(x, y - 158 + bob, 72, '@', player.joe.accent, true);
}

function drawPickups() {
  for (const pickup of pickups) {
    const x = worldToScreenX(pickup.x);
    const y = worldToScreenY(pickup.y + Math.sin(pickup.bob) * 5);
    if (pickup.type === 'health') {
      surface.text(x, y, '+', '#ff526e', 'center');
      surface.circle(x, y, 13, '+', '#ff526e');
    } else {
      surface.text(x, y, '⚡', '#54f1d8', 'center');
      surface.circle(x, y, 13, '*', '#54f1d8');
    }
  }
}

function drawEffects() {
  for (const projectile of projectiles) surface.circle(worldToScreenX(projectile.x), worldToScreenY(projectile.y), Math.max(6, projectile.r), '*', projectile.color, true);
  for (const particle of particles) {
    const x = worldToScreenX(particle.x);
    const y = worldToScreenY(particle.y);
    if (particle.kind === 'text') surface.text(x, y, particle.text, particle.color, 'center');
    else surface.point(x, y, particle.size > 7 ? '#' : '*', particle.color);
  }
}

function drawHud() {
  surface.rect(18, 17, 315, 78, '.', '#0b041b');
  surface.rect(VIEW_W - 260, 17, 242, 78, '.', '#0b041b');
  surface.frame(18, 17, 315, 78, '+', '#8c74a8');
  surface.frame(VIEW_W - 260, 17, 242, 78, '+', '#8c74a8');
  surface.text(34, 35, `${player.joe.name} #${player.joe.number}`, '#fff9e8');
  surface.text(34, 60, 'HP', '#b7a9d4');
  surface.text(62, 60, `${'♥'.repeat(player.hp)}${'·'.repeat(player.maxHp - player.hp)}`, '#ff5573');
  surface.text(34, 79, 'SP', '#b7a9d4');
  const energyCells = Math.round(player.energy / 10);
  surface.text(62, 79, `[${'='.repeat(energyCells)}${' '.repeat(10 - energyCells)}]`, player.energy >= 60 ? '#55f1d8' : '#8c5cc0');

  const destroyed = buildings.filter(building => building.destroyed).length;
  surface.text(VIEW_W - 238, 38, String(Math.ceil(timeLeft)).padStart(2, '0'), '#ffd44a');
  surface.text(VIEW_W - 190, 38, `SCORE ${String(score).padStart(6, '0')}`, '#fff9e8');
  surface.text(VIEW_W - 238, 72, `BUILDINGS ${destroyed}/3`, '#b7a9d4');
  if (combo > 1 && comboTimer > 0) surface.text(VIEW_W / 2, 33, `x${combo} SHMOE COMBO`, '#ffd44a', 'center');
  if (tutorialTimer > 0) {
    surface.rect(VIEW_W / 2 - 250, VIEW_H - 55, 500, 33, '.', '#0a031b');
    surface.text(VIEW_W / 2, VIEW_H - 46, lastTutorial, '#55f1d8', 'center');
  }
}

function drawPause() {
  surface.rect(0, 0, VIEW_W, VIEW_H, '.', '#090217');
  surface.text(VIEW_W / 2, VIEW_H / 2 - 40, '<<<< PAUSED >>>>', '#ffd44a', 'center');
  surface.text(VIEW_W / 2, VIEW_H / 2 + 30, 'PRESS P TO KEEP WRECKING', '#ffffff', 'center');
}

function draw(now) {
  renderJitterX = shake ? (Math.random() - .5) * shake : 0;
  renderJitterY = shake ? (Math.random() - .5) * shake * .5 : 0;
  drawBackground();
  buildings.forEach(drawBuilding);
  enemies.forEach(drawEnemy);
  drawPickups();
  drawPlayer();
  drawEffects();
  renderJitterX = 0;
  renderJitterY = 0;
  drawHud();
  if (state === 'paused') drawPause();
  if (flash > 0) {
    const count = Math.ceil(flash * 10);
    for (let row = 0; row < surface.rows; row += 2) {
      for (let col = row % 4; col < surface.cols; col += Math.max(2, 8 - count)) surface.cell(col, row, '*', '#fff2a0');
    }
  }
  surface.render(now);
}

function loop(now) {
  const dt = Math.min(.04, (now - lastTime) / 1000 || 0);
  lastTime = now;
  update(dt);
  draw(now);
  requestAnimationFrame(loop);
}

function jump() {
  if (state !== 'playing') return;
  if (player.climbing || player.onGround) {
    player.climbing = false;
    player.onGround = false;
    player.vy = -CONFIG.jumpSpeed;
    sfx('hit');
  }
}

function handleActionKey(key, repeat = false) {
  if (key === ' ' && !repeat) jump();
  if (key === 'j' && !repeat) performAttack('punch');
  if (key === 'k' && !repeat) performAttack('kick');
  if (key === 'l' && !repeat) useSpecial();
  if (key === 'p' && !repeat && (state === 'playing' || state === 'paused')) {
    state = state === 'playing' ? 'paused' : 'playing';
    surface.forceRender();
  }
  if (key === 'r' && !repeat && state !== 'menu') startGame();
}

window.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'j', 'k', 'l'].includes(key)) event.preventDefault();
  keys.add(key);
  handleActionKey(key, event.repeat);
});

window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); if (state === 'playing') state = 'paused'; });

characterCards.forEach(card => {
  card.addEventListener('click', () => {
    selectedJoe = card.dataset.character;
    characterCards.forEach(other => {
      const active = other === card;
      other.classList.toggle('selected', active);
      other.setAttribute('aria-checked', String(active));
    });
    unlockAudio();
    sfx('pickup');
  });
});

startButton.addEventListener('click', startGame);
rosterButton.addEventListener('click', showMenu);
soundButton.addEventListener('click', () => {
  soundOn = !soundOn;
  soundButton.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
  if (soundOn) { unlockAudio(); sfx('pickup'); }
});

document.querySelectorAll('.touch-controls button').forEach(button => {
  const key = button.dataset.key;
  const press = event => {
    event.preventDefault();
    button.setPointerCapture?.(event.pointerId);
    keys.add(key);
    button.classList.add('pressed');
    handleActionKey(key, false);
  };
  const release = event => {
    event.preventDefault();
    keys.delete(key);
    button.classList.remove('pressed');
  };
  button.addEventListener('pointerdown', press);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('pointerleave', event => { if (event.buttons === 0) release(event); });
});

resetGame();
requestAnimationFrame(loop);
