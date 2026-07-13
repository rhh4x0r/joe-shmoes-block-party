'use strict';

(async function () {
  const { Application, Assets, Container, Graphics, Sprite, Text } = PIXI;

  const WIDTH = 1280;
  const HEIGHT = 720;
  const WORLD_WIDTH = 2600;
  const GROUND = 625;
  const ROUND_SECONDS = 90;

  const overlay = document.querySelector('#overlay');
  const overlayKicker = document.querySelector('#overlay-kicker');
  const overlayTitle = document.querySelector('#overlay-title');
  const overlayCopy = document.querySelector('#overlay-copy');
  const rosterEl = document.querySelector('#roster');
  const playButton = document.querySelector('#play-button');
  const changeButton = document.querySelector('#change-button');
  const joeCards = [...document.querySelectorAll('.joe-card')];
  const keys = new Set();

  const JOES = {
    bruiser: { id:'bruiser', name:'BRUISER', number:531, image:'../assets/joes/531.png', hp:7, speed:225, climb:170, damage:48, kick:60, body:0x19b8dd, accent:0xdff9ff, skin:0xd99816, special:'GROUND POUND' },
    runner: { id:'runner', name:'RUNNER', number:111, image:'../assets/joes/111.png', hp:5, speed:315, climb:240, damage:31, kick:40, body:0xf3f2ee, accent:0x1846e8, skin:0x865640, special:'SHOULDER RUSH' },
    king: { id:'king', name:'THE KING', number:2189, image:'../assets/joes/2189.png', hp:9, speed:240, climb:185, damage:39, kick:50, body:0xad7dca, accent:0xffd12e, skin:0xddb08f, special:'ROYAL ROAR' },
  };

  const BUILDING_CONFIG = [
    { x:280, y:210, w:410, h:415, color:0x7141c8, trim:0xb980ff, name:'SHMOE TOWER' },
    { x:975, y:130, w:445, h:495, color:0xc63e73, trim:0xff8cb9, name:'BANK OF AVERAGE' },
    { x:1740, y:175, w:450, h:450, color:0x237c91, trim:0x55e0d8, name:'DAILY GRIND HQ' },
  ];

  const app = new Application();
  await app.init({ width:WIDTH, height:HEIGHT, backgroundColor:0x0e0822, antialias:true, autoDensity:true, resolution:Math.min(devicePixelRatio || 1, 2) });
  document.querySelector('#pixi-stage').appendChild(app.canvas);
  app.canvas.tabIndex = 0;

  const textures = {};
  playButton.disabled = true;
  playButton.textContent = 'LOADING JOES…';
  for (const joe of Object.values(JOES)) textures[joe.id] = await Assets.load(joe.image);
  playButton.disabled = false;
  playButton.textContent = 'WRECK THE BLOCK';

  const bgLayer = new Container();
  const world = new Container();
  const effectLayer = new Container();
  const uiLayer = new Container();
  app.stage.addChild(bgLayer, world, effectLayer, uiLayer);

  let selectedJoe = 'bruiser';
  let gameState = 'menu';
  let player = null;
  let buildings = [];
  let enemies = [];
  let projectiles = [];
  let particles = [];
  let pickups = [];
  let cameraX = 0;
  let elapsed = 0;
  let timeLeft = ROUND_SECONDS;
  let score = 0;
  let combo = 0;
  let comboTimer = 0;
  let shake = 0;
  let tutorialTimer = 0;
  let tutorialText = '';

  const hud = createHud();
  buildBackground();
  buildIdleScene();

  function buildBackground() {
    bgLayer.removeChildren();
    const sky = new Graphics();
    sky.rect(0, 0, WIDTH, HEIGHT).fill(0x150a36);
    sky.rect(0, 250, WIDTH, 375).fill(0x4c236c);
    sky.rect(0, 430, WIDTH, 195).fill(0x8f3d68);
    sky.circle(1030, 130, 78).fill(0xffd75a);
    for (let layer = 0; layer < 2; layer++) {
      const baseY = layer ? 505 : 445;
      const color = layer ? 0x2b163e : 0x211032;
      const windowColor = layer ? 0x5c315e : 0x43234f;
      const spacing = layer ? 135 : 180;
      for (let x = -40; x < WIDTH + 150; x += spacing) {
        const height = (layer ? 145 : 205) + (x * 13 % 80);
        sky.rect(x, baseY - height, spacing - 12, height).fill(color);
        for (let wy = baseY - height + 24; wy < baseY - 20; wy += 34) {
          for (let wx = x + 18; wx < x + spacing - 25; wx += 32) sky.rect(wx, wy, 10, 17).fill(windowColor);
        }
      }
    }
    bgLayer.addChild(sky);
  }

  function buildIdleScene() {
    resetWorld();
    player = createPlayer(JOES[selectedJoe]);
    world.addChild(player.view);
    player.x = 110;
    player.y = GROUND;
    syncPlayerView();
    updateHud();
  }

  function resetWorld() {
    world.removeChildren().forEach(child => child.destroy({ children:true }));
    effectLayer.removeChildren().forEach(child => child.destroy({ children:true }));
    buildings = [];
    enemies = [];
    projectiles = [];
    particles = [];
    pickups = [];

    const ground = new Graphics();
    ground.rect(0, GROUND, WORLD_WIDTH, HEIGHT - GROUND).fill(0x20122e);
    ground.rect(0, GROUND, WORLD_WIDTH, 8).fill(0x6d4a74);
    for (let x = 30; x < WORLD_WIDTH; x += 95) ground.rect(x, GROUND + 54, 48, 3).fill(0x5f435e);
    world.addChild(ground);

    buildings = BUILDING_CONFIG.map((config, index) => createBuilding(config, index));
    buildings.forEach(building => world.addChild(building.view));

    enemies = [
      createEnemy('van', 790, GROUND - 22), createEnemy('van', 1560, GROUND - 22), createEnemy('van', 2320, GROUND - 22),
      ...buildings.map((building, index) => createEnemy('rooftop', building.x + building.w * .7, building.y - 18, index)),
      createEnemy('helicopter', 1220, 120),
    ];
    enemies.forEach(enemy => world.addChild(enemy.view));
  }

  function createBuilding(config, index) {
    const view = new Container();
    view.position.set(config.x, config.y);
    const segments = [];
    const segmentW = config.w / 3;
    const segmentH = config.h / 3;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const graphic = new Graphics();
        graphic.position.set(col * segmentW, row * segmentH);
        view.addChild(graphic);
        const segment = { row, col, x:config.x + col * segmentW, y:config.y + row * segmentH, w:segmentW, h:segmentH, hp:100, maxHp:100, graphic };
        segments.push(segment);
        renderSegment(segment, config);
      }
    }
    const roof = new Graphics().rect(-10, -14, config.w + 20, 17).fill(0x130a20);
    const label = new Text({ text:config.name, style:{ fontFamily:'Courier New', fontSize:15, fontWeight:'900', fill:config.trim, letterSpacing:2 } });
    label.anchor.set(.5, 0);
    label.position.set(config.w / 2, 7);
    view.addChild(roof, label);
    return { ...config, index, view, segments, destroyed:false, collapse:0 };
  }

  function renderSegment(segment, building) {
    const g = segment.graphic;
    g.clear();
    if (segment.hp <= 0) {
      g.rect(2, 2, segment.w - 4, segment.h - 4).fill(0x160d22);
      g.rect(2, 2, segment.w - 4, segment.h - 4).stroke({ width:2, color:0x49325b });
      return;
    }
    g.rect(2, 2, segment.w - 4, segment.h - 4).fill(building.color);
    g.rect(2, 2, segment.w - 4, segment.h - 4).stroke({ width:3, color:building.trim });
    for (let wy = 25; wy < segment.h - 18; wy += 40) {
      for (let wx = 22; wx < segment.w - 17; wx += 42) {
        g.roundRect(wx, wy, 18, 25, 2).fill((wx + wy) % 3 ? 0xffd65d : 0x5cebdc);
      }
    }
    const damage = 1 - segment.hp / segment.maxHp;
    if (damage > .18) {
      g.moveTo(segment.w * .2, segment.h * .12).lineTo(segment.w * .5, segment.h * .42).lineTo(segment.w * .36, segment.h * .72).lineTo(segment.w * .72, segment.h * .91).stroke({ width:3 + damage * 5, color:0x24122d });
    }
  }

  function createPlayer(joe) {
    const view = new Container();
    const body = new Graphics();
    const head = new Sprite(textures[joe.id]);
    head.anchor.set(.5);
    head.width = 126;
    head.height = 126;
    head.position.set(0, -135);
    const mask = new Graphics().circle(0, -135, 60).fill(0xffffff);
    head.mask = mask;
    view.addChild(body, head, mask);
    return { joe, view, body, head, mask, x:100, y:GROUND, vx:0, vy:0, hp:joe.hp, maxHp:joe.hp, energy:100, facing:1, onGround:true, climbing:false, invuln:0, attack:0, attackType:'', charge:0, roar:0 };
  }

  function drawPlayerBody() {
    const p = player;
    const g = p.body;
    const push = p.attack > 0 ? Math.sin(Math.min(1, p.attack / .55) * Math.PI) * 38 : 0;
    const punching = p.attackType === 'punch' && p.attack > 0;
    const kicking = p.attackType === 'kick' && p.attack > 0;
    g.clear();
    g.roundRect(-30, -65, 22, 63, 8).fill(0x21142d);
    g.roundRect(8, -65, 22, 63, 8).fill(0x21142d);
    g.roundRect(-35, -13, 31, 14, 5).fill(0x080510);
    g.roundRect(4, -13, 31, 14, 5).fill(0x080510);
    g.circle(-43, -97, 20).fill(p.joe.body);
    g.circle(43, -97, 20).fill(p.joe.body);
    g.roundRect(-45, -112, 90, 65, 16).fill(p.joe.body);
    g.roundRect(-33, -101, 66, 12, 4).fill(p.joe.accent);
    g.roundRect(-13, -129, 26, 22, 7).fill(p.joe.skin);

    const backX = p.facing > 0 ? -60 : 42;
    g.roundRect(backX, -104, 19, 62, 9).fill(p.joe.body);
    g.circle(backX + 9, -39, 11).fill(p.joe.skin);
    const armLength = punching ? 70 + push : 27;
    const frontX = p.facing > 0 ? 38 : -38 - armLength;
    g.roundRect(frontX, -105, armLength, 21, 9).fill(p.joe.body);
    g.circle(frontX + (p.facing > 0 ? armLength : 0), -95, 12).fill(p.joe.skin);
    if (kicking) {
      const kickX = p.facing > 0 ? 12 : -92 - push;
      g.roundRect(kickX, -42, 80 + push, 24, 9).fill(0x21142d);
    }
  }

  function createEnemy(type, x, y, buildingIndex = -1) {
    const view = new Graphics();
    const enemy = { type, x, y, buildingIndex, view, hp:type === 'helicopter' ? 5 : type === 'van' ? 3 : 2, fire:.8 + Math.random() * 1.5, dead:false, phase:Math.random() * 6 };
    drawEnemy(enemy);
    view.position.set(x, y);
    return enemy;
  }

  function drawEnemy(enemy) {
    const g = enemy.view;
    g.clear();
    if (enemy.type === 'van') {
      g.roundRect(-32, -24, 64, 30, 6).fill(0xf25d4b);
      g.roundRect(-16, -19, 25, 12, 3).fill(0xa9edf1);
      g.circle(-19, 7, 9).fill(0x11091a); g.circle(20, 7, 9).fill(0x11091a);
    } else if (enemy.type === 'rooftop') {
      g.roundRect(-9, -24, 18, 26, 5).fill(0xffd95b);
      g.circle(0, -31, 11).fill(0xeb4d80);
      g.rect(-20, -17, 40, 5).fill(0x1b0d29);
    } else {
      g.roundRect(-42, -16, 84, 30, 9).fill(0x57dce7);
      g.roundRect(-14, -29, 31, 18, 7).fill(0xd8fbff);
      g.rect(-60, -7, 120, 5).fill(0xff5f83);
      g.rect(-2, -48, 4, 22).fill(0xffd95b);
    }
  }

  function createHud() {
    const leftPanel = new Graphics().roundRect(20, 18, 350, 86, 8).fill({ color:0x090418, alpha:.9 }).stroke({ width:2, color:0x705d8e });
    const rightPanel = new Graphics().roundRect(WIDTH - 330, 18, 310, 86, 8).fill({ color:0x090418, alpha:.9 }).stroke({ width:2, color:0x705d8e });
    const style = { fontFamily:'Courier New', fontSize:15, fontWeight:'900', fill:0xfff8e8, letterSpacing:1 };
    const playerText = new Text({ text:'', style }); playerText.position.set(38, 34);
    const hpText = new Text({ text:'', style:{ ...style, fontSize:13, fill:0xff5b77 } }); hpText.position.set(38, 60);
    const energyText = new Text({ text:'', style:{ ...style, fontSize:12, fill:0x55edd7 } }); energyText.position.set(38, 82);
    const scoreText = new Text({ text:'', style }); scoreText.position.set(WIDTH - 310, 34);
    const timerText = new Text({ text:'', style:{ ...style, fontSize:30, fill:0xffd44d } }); timerText.position.set(WIDTH - 105, 29);
    const buildingText = new Text({ text:'', style:{ ...style, fontSize:12, fill:0xb8a9d2 } }); buildingText.position.set(WIDTH - 310, 76);
    const comboText = new Text({ text:'', style:{ ...style, fontSize:24, fill:0xffd44d } }); comboText.anchor.set(.5,0); comboText.position.set(WIDTH / 2, 27);
    const tutorial = new Text({ text:'', style:{ ...style, fontSize:14, fill:0x55edd7 } }); tutorial.anchor.set(.5); tutorial.position.set(WIDTH / 2, HEIGHT - 35);
    uiLayer.addChild(leftPanel, rightPanel, playerText, hpText, energyText, scoreText, timerText, buildingText, comboText, tutorial);
    return { playerText, hpText, energyText, scoreText, timerText, buildingText, comboText, tutorial };
  }

  function resetGame() {
    resetWorld();
    player = createPlayer(JOES[selectedJoe]);
    world.addChild(player.view);
    elapsed = 0; timeLeft = ROUND_SECONDS; score = 0; combo = 0; comboTimer = 0; cameraX = 0; shake = 0;
    tutorialText = 'MOVE TO A BUILDING · CLIMB WITH W / ▲'; tutorialTimer = 5;
    syncPlayerView(); updateHud();
  }

  function startGame() {
    resetGame();
    gameState = 'playing';
    overlay.classList.add('hidden');
    app.canvas.focus();
  }

  function showMenu() {
    gameState = 'menu';
    overlay.classList.remove('hidden');
    rosterEl.classList.remove('hidden');
    changeButton.classList.add('hidden');
    overlayKicker.textContent = 'CHOOSE YOUR GIANT JOE';
    overlayTitle.innerHTML = 'THE CITY LOOKS<br><span>TOO COMFORTABLE.</span>';
    overlayCopy.textContent = "Demolish all three buildings before the clock hits zero. Punch, climb, dodge, and unleash your Joe's special.";
    playButton.textContent = 'WRECK THE BLOCK';
  }

  function finish(won) {
    if (gameState !== 'playing') return;
    gameState = won ? 'won' : 'lost';
    if (won) score += Math.floor(timeLeft) * 25;
    overlay.classList.remove('hidden');
    rosterEl.classList.add('hidden');
    changeButton.classList.remove('hidden');
    overlayKicker.textContent = won ? 'CITY OFFICIALLY SHMOE-SMASHED' : 'THE BLOCK SURVIVED';
    overlayTitle.innerHTML = won ? 'PIXEL PERFECT<br><span>DESTRUCTION.</span>' : 'NOT QUITE<br><span>AVERAGE.</span>';
    overlayCopy.textContent = `${buildings.filter(b => b.destroyed).length} of 3 buildings demolished · Score ${score.toLocaleString()}.`;
    playButton.textContent = 'RUN IT BACK';
  }

  function nearestSegment(x, y, rangeX, rangeY) {
    let result = null, best = Infinity;
    for (const building of buildings) {
      if (building.destroyed) continue;
      for (const segment of building.segments) {
        if (segment.hp <= 0) continue;
        const cx = segment.x + segment.w / 2, cy = segment.y + segment.h / 2;
        const dx = Math.abs(cx - x), dy = Math.abs(cy - y);
        if (dx < rangeX + segment.w / 2 && dy < rangeY + segment.h / 2 && dx + dy < best) {
          result = { building, segment, cx, cy }; best = dx + dy;
        }
      }
    }
    return result;
  }

  function damageSegment(target, damage) {
    const { building, segment, cx, cy } = target;
    if (segment.hp <= 0) return;
    segment.hp = Math.max(0, segment.hp - damage);
    renderSegment(segment, building);
    burst(cx, cy, building.trim, segment.hp === 0 ? 22 : 9);
    shake = Math.max(shake, segment.hp === 0 ? 12 : 5);
    if (segment.hp === 0) {
      addScore(125, cx, cy);
      if (Math.random() < .28) spawnPickup(cx, cy);
    }
    if (building.segments.every(item => item.hp <= 0)) {
      building.destroyed = true;
      addScore(1800, building.x + building.w / 2, building.y);
      shake = 24;
      tutorialText = `${building.name} DEMOLISHED!`; tutorialTimer = 2.2;
      burst(building.x + building.w / 2, building.y + building.h / 2, building.trim, 65);
    }
  }

  function performAttack(type) {
    if (gameState !== 'playing' || player.attack > 0 || player.charge > 0) return;
    const kick = type === 'kick';
    player.attackType = type;
    player.attack = kick ? .4 : .28;
    const attackX = player.x + player.facing * (kick ? 78 : 64);
    const target = nearestSegment(attackX, player.y - 70, kick ? 90 : 72, 78);
    if (target) { damageSegment(target, kick ? player.joe.kick : player.joe.damage); player.energy = Math.min(100, player.energy + 5); }
    hitEnemies(attackX, player.y - 70, kick ? 105 : 78, 75, kick ? 2 : 1);
  }

  function useSpecial() {
    if (gameState !== 'playing' || player.energy < 60 || player.attack > 0) return;
    player.energy -= 60; shake = 16;
    if (player.joe.id === 'bruiser') {
      player.attack = .65; player.attackType = 'ground';
      for (const building of buildings) for (const segment of building.segments) {
        const cx = segment.x + segment.w / 2, cy = segment.y + segment.h / 2;
        if (segment.hp > 0 && Math.abs(cx - player.x) < 190 && Math.abs(cy - (player.y - 50)) < 220) damageSegment({ building, segment, cx, cy }, 68);
      }
      hitEnemies(player.x, player.y - 60, 220, 190, 4);
    } else if (player.joe.id === 'runner') {
      player.charge = .72; player.attack = .72; player.attackType = 'charge';
    } else {
      player.roar = .7; player.attack = .7; player.attackType = 'roar';
      projectiles.forEach(projectile => destroyProjectile(projectile));
      hitEnemies(player.x, player.y - 70, 260, 220, 4);
    }
  }

  function hitEnemies(x, y, rangeX, rangeY, damage) {
    for (const enemy of enemies) {
      if (enemy.dead || Math.abs(enemy.x - x) > rangeX || Math.abs(enemy.y - y) > rangeY) continue;
      enemy.hp -= damage;
      enemy.view.tint = 0xffffff;
      burst(enemy.x, enemy.y, 0xff698d, 12);
      if (enemy.hp <= 0) defeatEnemy(enemy);
    }
  }

  function defeatEnemy(enemy) {
    if (enemy.dead) return;
    enemy.dead = true; enemy.view.visible = false;
    addScore(180, enemy.x, enemy.y); burst(enemy.x, enemy.y, 0xffa94d, 20);
  }

  function addScore(value, x, y) {
    combo = comboTimer > 0 ? Math.min(9, combo + 1) : 1; comboTimer = 2.3;
    const amount = Math.round(value * (1 + (combo - 1) * .1)); score += amount;
    const label = new Text({ text:`+${amount}`, style:{ fontFamily:'Courier New', fontSize:18, fontWeight:'900', fill:0xffd44d } });
    label.anchor.set(.5); label.position.set(x, y); world.addChild(label);
    particles.push({ type:'label', view:label, vx:0, vy:-45, life:1, max:1 });
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const view = new Graphics().circle(0, 0, 2 + Math.random() * 5).fill(color);
      view.position.set(x, y); world.addChild(view);
      const angle = Math.random() * Math.PI * 2, speed = 60 + Math.random() * 210;
      particles.push({ type:'debris', view, vx:Math.cos(angle) * speed, vy:Math.sin(angle) * speed - 60, life:.45 + Math.random() * .75, max:1.2 });
    }
  }

  function spawnPickup(x, y) {
    const type = Math.random() < .48 ? 'health' : 'energy';
    const view = new Text({ text:type === 'health' ? '+' : '⚡', style:{ fontFamily:'Arial', fontSize:31, fontWeight:'900', fill:type === 'health' ? 0xff5574 : 0x53efd8 } });
    view.anchor.set(.5); view.position.set(x, y); world.addChild(view);
    pickups.push({ type, view, x, y, vy:-100, life:12, phase:Math.random() * 5 });
  }

  function shoot(enemy) {
    const dx = player.x - enemy.x, dy = (player.y - 70) - enemy.y, length = Math.max(1, Math.hypot(dx, dy));
    const speed = enemy.type === 'helicopter' ? 280 : 230;
    const view = new Graphics().circle(0, 0, enemy.type === 'helicopter' ? 7 : 5).fill(enemy.type === 'helicopter' ? 0x67e9f0 : 0xffdf5d);
    view.position.set(enemy.x, enemy.y); world.addChild(view);
    projectiles.push({ view, x:enemy.x, y:enemy.y, vx:dx / length * speed, vy:dy / length * speed, life:5 });
  }

  function destroyProjectile(projectile) { projectile.life = 0; projectile.view.visible = false; }

  function damagePlayer(sourceX) {
    if (player.invuln > 0) return;
    player.hp--; player.invuln = 1.15; player.vy = -170; player.vx = sourceX < player.x ? 230 : -230; player.climbing = false; combo = 0; shake = 12;
    burst(player.x, player.y - 70, 0xff5574, 16);
    if (player.hp <= 0) finish(false);
  }

  function buildingForPlayer() { return buildings.find(building => !building.destroyed && player.x > building.x - 25 && player.x < building.x + building.w + 25 && player.y > building.y); }

  function updatePlayer(dt) {
    player.invuln = Math.max(0, player.invuln - dt); player.attack = Math.max(0, player.attack - dt); player.roar = Math.max(0, player.roar - dt);
    const left = keys.has('a') || keys.has('arrowleft'), right = keys.has('d') || keys.has('arrowright');
    const up = keys.has('w') || keys.has('arrowup'), down = keys.has('s') || keys.has('arrowdown');
    const direction = (right ? 1 : 0) - (left ? 1 : 0);
    const building = buildingForPlayer();

    if (player.charge > 0) {
      player.charge -= dt; player.vx = player.facing * 660;
      const target = nearestSegment(player.x + player.facing * 70, player.y - 70, 72, 80);
      if (target && !target.segment.charged) { target.segment.charged = true; damageSegment(target, 78); setTimeout(() => { target.segment.charged = false; }, 350); }
      hitEnemies(player.x + player.facing * 70, player.y - 70, 80, 80, 2);
    } else if (building && (up || down || player.climbing)) {
      player.climbing = true; player.onGround = false;
      player.vy = ((down ? 1 : 0) - (up ? 1 : 0)) * player.joe.climb;
      player.vx = direction * player.joe.speed * .48;
      player.y += player.vy * dt;
      if (player.y < building.y + 10) { player.y = building.y + 10; player.climbing = false; player.onGround = true; }
      if (player.y >= GROUND) { player.y = GROUND; player.climbing = false; player.onGround = true; }
    } else {
      player.climbing = false;
      player.vx += (direction * player.joe.speed - player.vx) * Math.min(1, dt * (player.onGround ? 12 : 5));
      player.vy += 1200 * dt; player.y += player.vy * dt;
      if (player.y >= GROUND) { player.y = GROUND; player.vy = 0; player.onGround = true; }
    }
    player.x = Math.max(45, Math.min(WORLD_WIDTH - 45, player.x + player.vx * dt));
    if (direction) player.facing = direction;
    syncPlayerView(); drawPlayerBody();
  }

  function syncPlayerView() {
    if (!player) return;
    player.view.position.set(player.x, player.y);
    player.view.scale.x = player.facing;
    player.view.alpha = player.invuln > 0 && Math.floor(player.invuln * 14) % 2 ? .25 : 1;
  }

  function updateEnemies(dt) {
    for (const enemy of enemies) {
      if (enemy.dead) continue;
      enemy.view.tint = 0xffffff;
      enemy.fire -= dt;
      if (enemy.type === 'van') {
        const distance = player.x - enemy.x;
        if (Math.abs(distance) > 290) enemy.x += Math.sign(distance) * 58 * dt;
      } else if (enemy.type === 'helicopter') {
        enemy.x += Math.sign(player.x - enemy.x) * 90 * dt; enemy.y = 110 + Math.sin(elapsed * 1.7 + enemy.phase) * 38;
      } else if (buildings[enemy.buildingIndex]?.destroyed) { defeatEnemy(enemy); continue; }
      enemy.view.position.set(enemy.x, enemy.y);
      const distance = Math.hypot(player.x - enemy.x, player.y - 70 - enemy.y);
      if (enemy.fire <= 0 && distance < 560) { shoot(enemy); enemy.fire = 2.2 + Math.random() * 1.2; }
      if (enemy.type === 'van' && Math.abs(enemy.x - player.x) < 58 && player.y > GROUND - 100) damagePlayer(enemy.x);
    }
  }

  function updateProjectiles(dt) {
    for (const projectile of projectiles) {
      projectile.x += projectile.vx * dt; projectile.y += projectile.vy * dt; projectile.life -= dt;
      projectile.view.position.set(projectile.x, projectile.y);
      if (Math.hypot(projectile.x - player.x, projectile.y - (player.y - 70)) < 38) { destroyProjectile(projectile); damagePlayer(projectile.x); }
      if (projectile.life <= 0) projectile.view.destroy();
    }
    projectiles = projectiles.filter(projectile => projectile.life > 0);
  }

  function updateParticles(dt) {
    for (const particle of particles) {
      particle.life -= dt; particle.view.x += particle.vx * dt; particle.view.y += particle.vy * dt;
      if (particle.type === 'debris') particle.vy += 420 * dt;
      particle.view.alpha = Math.max(0, particle.life / particle.max);
      if (particle.life <= 0) particle.view.destroy();
    }
    particles = particles.filter(particle => particle.life > 0);
  }

  function updatePickups(dt) {
    for (const pickup of pickups) {
      pickup.vy += 380 * dt; pickup.y += pickup.vy * dt; pickup.life -= dt; pickup.phase += dt * 4;
      if (pickup.y > GROUND - 25) { pickup.y = GROUND - 25; pickup.vy *= -.25; }
      pickup.view.position.set(pickup.x, pickup.y + Math.sin(pickup.phase) * 5);
      if (Math.abs(pickup.x - player.x) < 52 && Math.abs(pickup.y - (player.y - 65)) < 75) {
        pickup.life = 0;
        if (pickup.type === 'health') player.hp = Math.min(player.maxHp, player.hp + 2); else player.energy = Math.min(100, player.energy + 45);
        addScore(75, pickup.x, pickup.y); pickup.view.destroy();
      }
      if (pickup.life <= 0 && !pickup.view.destroyed) pickup.view.destroy();
    }
    pickups = pickups.filter(pickup => pickup.life > 0);
  }

  function updateBuildings(dt) {
    for (const building of buildings) {
      if (!building.destroyed) continue;
      building.collapse = Math.min(1, building.collapse + dt * .6);
      building.view.y = building.y + Math.pow(building.collapse, 1.8) * building.h;
      building.view.alpha = 1 - building.collapse * .7;
    }
  }

  function updateHud() {
    if (!player) return;
    hud.playerText.text = `${player.joe.name}  #${player.joe.number}`;
    hud.hpText.text = `HP  ${'♥'.repeat(Math.max(0, player.hp))}${'·'.repeat(Math.max(0, player.maxHp - player.hp))}`;
    hud.energyText.text = `SPECIAL  [${'='.repeat(Math.round(player.energy / 10))}${' '.repeat(10 - Math.round(player.energy / 10))}]`;
    hud.scoreText.text = `SCORE ${String(score).padStart(6, '0')}`;
    hud.timerText.text = String(Math.ceil(timeLeft)).padStart(2, '0');
    hud.buildingText.text = `BUILDINGS ${buildings.filter(building => building.destroyed).length}/3`;
    hud.comboText.text = combo > 1 && comboTimer > 0 ? `x${combo} SHMOE COMBO` : '';
    hud.tutorial.text = tutorialTimer > 0 ? tutorialText : '';
  }

  function jump() {
    if (gameState !== 'playing' || (!player.onGround && !player.climbing)) return;
    player.climbing = false; player.onGround = false; player.vy = -520;
  }

  function handleAction(key, repeat = false) {
    if (key === ' ' && !repeat) jump();
    if (key === 'j' && !repeat) performAttack('punch');
    if (key === 'k' && !repeat) performAttack('kick');
    if (key === 'l' && !repeat) useSpecial();
    if (key === 'p' && !repeat && (gameState === 'playing' || gameState === 'paused')) gameState = gameState === 'playing' ? 'paused' : 'playing';
    if (key === 'r' && !repeat && gameState !== 'menu') startGame();
  }

  app.ticker.add(ticker => {
    const dt = Math.min(.04, ticker.deltaMS / 1000);
    if (gameState === 'playing') {
      elapsed += dt; timeLeft = Math.max(0, ROUND_SECONDS - elapsed); comboTimer = Math.max(0, comboTimer - dt); tutorialTimer = Math.max(0, tutorialTimer - dt); shake = Math.max(0, shake - 34 * dt);
      if (comboTimer <= 0) combo = 0;
      updatePlayer(dt); updateEnemies(dt); updateProjectiles(dt); updateParticles(dt); updatePickups(dt); updateBuildings(dt);
      cameraX += (Math.max(0, Math.min(WORLD_WIDTH - WIDTH, player.x - WIDTH * .4)) - cameraX) * Math.min(1, dt * 4.6);
      world.x = -cameraX + (shake ? (Math.random() - .5) * shake : 0);
      world.y = shake ? (Math.random() - .5) * shake * .4 : 0;
      updateHud();
      if (buildings.every(building => building.destroyed)) finish(true); else if (timeLeft <= 0) finish(false);
    }
  });

  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (['arrowup','arrowdown','arrowleft','arrowright',' ','w','a','s','d','j','k','l'].includes(key)) event.preventDefault();
    keys.add(key); handleAction(key, event.repeat);
  });
  window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => { keys.clear(); if (gameState === 'playing') gameState = 'paused'; });

  joeCards.forEach(card => card.addEventListener('click', () => {
    selectedJoe = card.dataset.joe;
    joeCards.forEach(other => other.classList.toggle('selected', other === card));
    if (gameState === 'menu') {
      if (player?.view) player.view.destroy({ children:true });
      player = createPlayer(JOES[selectedJoe]); world.addChild(player.view); syncPlayerView(); drawPlayerBody(); updateHud();
    }
  }));
  playButton.addEventListener('click', startGame);
  changeButton.addEventListener('click', showMenu);

  document.querySelectorAll('.touch-controls button').forEach(button => {
    const key = button.dataset.key;
    const down = event => { event.preventDefault(); button.setPointerCapture?.(event.pointerId); keys.add(key); button.classList.add('pressed'); handleAction(key, false); };
    const up = event => { event.preventDefault(); keys.delete(key); button.classList.remove('pressed'); };
    button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up); button.addEventListener('pointercancel', up);
  });

  drawPlayerBody();
})();
