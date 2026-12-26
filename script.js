const $ = id => document.getElementById(id);
const canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');
const bgCanvas = $('bgCanvas');
const bg = bgCanvas.getContext('2d');
const hub = $('hub');
const gamesGrid = $('gamesGrid');
const gameUI = $('gameUI');
const overlay = $('overlay');
const scoreEl = $('scoreVal');
const highEl = $('highVal');
const timeBox = $('timeBox');
const timeEl = $('timeVal');
const btnPause = $('btnPause');
const btnSound = $('btnSound');

// Игры работают в CSS-пикселях; плотность экрана учитывается только при отрисовке
const view = { width: window.innerWidth, height: window.innerHeight };
const HUD = 72; // высота верхней панели
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ==================== АУДИО ====================
const Sound = {
  ctx: null,
  enabled: true,
  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) this.ctx = new AC();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, type = 'square', duration = 0.1, vol = 0.06) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + duration);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }
};
window.addEventListener('pointerdown', () => Sound.unlock(), true);
window.addEventListener('keydown', () => Sound.unlock(), true);

// ==================== ЭФФЕКТЫ ====================
let particles = [];
let shake = 0;
function burst(x, y, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 240;
    particles.push({ x, y, color, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, size: 1.5 + Math.random() * 3 });
  }
}
function updateEffects(dt) {
  const drag = Math.pow(0.03, dt);
  particles.forEach(p => {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= drag; p.vy *= drag;
    p.life -= dt * 1.6;
  });
  particles = particles.filter(p => p.life > 0);
  shake = Math.max(0, shake - dt * 45);
}
function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

// ==================== РИСОВАНИЕ ====================
function box(x, y, w, h, color, glow = 0, radius = 8) {
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(radius, w / 2, h / 2)));
  else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.shadowBlur = 0;
}
function orb(x, y, r, color, glow = 20) {
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
}
function label(text, x, y, color, size, font = 'Orbitron') {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ${font}, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Квадратное поле по центру свободной области
function board(n) {
  const size = Math.min(view.width - 32, view.height - HUD - 80, 480);
  return { size, cell: size / n, x: (view.width - size) / 2, y: HUD + (view.height - HUD - size) / 2 };
}
function cellAt(b, n, x, y) {
  const col = Math.floor((x - b.x) / b.cell), row = Math.floor((y - b.y) / b.cell);
  return col >= 0 && col < n && row >= 0 && row < n ? { col, row } : null;
}

// ==================== ИГРЫ ====================
// Каждая игра вызывает finish() один раз; score/time читает главный цикл
const games = {};

games.snake = function (finish) {
  const COLS = view.width >= view.height ? 24 : 16;
  const ROWS = view.width >= view.height ? 16 : 22;
  let snake = [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 3, y: 5 }];
  let dir = { x: 1, y: 0 }, queue = [], acc = 0, interval = 0.14, food;

  function placeFood() {
    const free = [];
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (!snake.some(s => s.x === x && s.y === y)) free.push({ x, y });
    food = free[Math.floor(Math.random() * free.length)];
  }
  placeFood();
  function geom() {
    const cell = Math.min((view.width - 16) / COLS, (view.height - HUD - 60) / ROWS);
    return { cell, x: (view.width - cell * COLS) / 2, y: HUD + (view.height - HUD - cell * ROWS) / 2 };
  }
  // Очередь поворотов: два быстрых нажатия не теряются и не разворачивают змею в себя
  function turn(x, y) {
    const last = queue[queue.length - 1] || dir;
    if (queue.length < 2 && (x ? last.x === 0 : last.y === 0)) queue.push({ x, y });
  }
  function step() {
    dir = queue.shift() || dir;
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    const grows = head.x === food.x && head.y === food.y;
    // хвост в этот ход уползает, поэтому в его клетку входить можно
    const body = grows ? snake : snake.slice(0, -1);
    if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS || body.some(s => s.x === head.x && s.y === head.y)) {
      Sound.tone(120, 'sawtooth', 0.5); shake = 14; finish(); return false;
    }
    snake.unshift(head);
    if (!grows) { snake.pop(); return true; }
    const g = geom();
    burst(g.x + (head.x + 0.5) * g.cell, g.y + (head.y + 0.5) * g.cell, '#ff2e75');
    Sound.tone(900, 'square', 0.08);
    interval = Math.max(0.06, interval * 0.96);
    if (snake.length === COLS * ROWS) { finish(true); return false; }
    placeFood();
    return true;
  }
  const keys = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  return {
    onKey(code) { if (keys[code]) turn(...keys[code]); },
    onSwipe(dx, dy) {
      if (Math.abs(dx) > Math.abs(dy)) turn(Math.sign(dx), 0);
      else turn(0, Math.sign(dy));
    },
    update(dt) {
      acc += dt;
      while (acc >= interval) { acc -= interval; if (!step()) return; }
    },
    draw() {
      const g = geom();
      box(g.x, g.y, g.cell * COLS, g.cell * ROWS, 'rgba(18,16,34,0.85)', 0, 10);
      ctx.strokeStyle = 'rgba(0,242,255,0.45)'; ctx.lineWidth = 2;
      ctx.strokeRect(g.x, g.y, g.cell * COLS, g.cell * ROWS);
      orb(g.x + (food.x + 0.5) * g.cell, g.y + (food.y + 0.5) * g.cell, g.cell * 0.35, '#ff2e75');
      snake.forEach((s, i) => box(g.x + s.x * g.cell + 1, g.y + s.y * g.cell + 1, g.cell - 2, g.cell - 2,
        i === 0 ? '#ffffff' : '#00f2ff', i === 0 ? 16 : 6, g.cell * 0.3));
    },
    get score() { return snake.length - 3; }
  };
};

// Общая основа для «Реакции», «Цели» и «Кликера»
function timedGame(duration, finish, hooks) {
  let timeLeft = duration;
  return {
    ...hooks,
    update(dt) {
      timeLeft -= dt;
      if (hooks.tick) hooks.tick(dt);
      if (timeLeft <= 0) { timeLeft = 0; finish(); }
    },
    get time() { return Math.ceil(timeLeft); }
  };
}
const randomSpot = r => ({ x: rand(r + 10, view.width - r - 10), y: rand(HUD + r + 10, view.height - r - 60) });

// Реакция: мишень живёт недолго, промах отнимает очко
games.reaction = function (finish) {
  let hits = 0, target;
  function spawn() {
    const r = rand(26, 36);
    target = { ...randomSpot(r), r, age: 0, ttl: Math.max(0.7, 1.6 - hits * 0.03) };
  }
  spawn();
  const game = timedGame(15, finish, {
    onTap(x, y) {
      if (Math.hypot(x - target.x, y - target.y) <= target.r) {
        hits++; burst(target.x, target.y, '#bc13fe'); Sound.tone(1100, 'square', 0.05); spawn();
      } else {
        hits = Math.max(0, hits - 1); Sound.tone(160, 'sawtooth', 0.1);
      }
    },
    tick(dt) { target.age += dt; if (target.age >= target.ttl) spawn(); },
    draw() {
      orb(target.x, target.y, target.r, '#bc13fe', 25);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - target.age / target.ttl));
      ctx.stroke();
      label('ТАП', target.x, target.y, '#fff', 14);
    }
  });
  Object.defineProperty(game, 'score', { get: () => hits });
  return game;
};

games.aim = function (finish) {
  let hits = 0, target = { ...randomSpot(26), r: 26 };
  const game = timedGame(30, finish, {
    onTap(x, y) {
      if (Math.hypot(x - target.x, y - target.y) > target.r) return;
      hits++; burst(target.x, target.y, '#00f2ff'); Sound.tone(1300, 'square', 0.05);
      const r = Math.max(14, 26 - hits * 0.4);
      target = { ...randomSpot(r), r };
    },
    draw() {
      orb(target.x, target.y, target.r, '#00f2ff');
      orb(target.x, target.y, target.r * 0.66, '#07060f', 0);
      orb(target.x, target.y, target.r * 0.33, '#ffffff', 8);
    }
  });
  Object.defineProperty(game, 'score', { get: () => hits });
  return game;
};

games.clicker = function (finish) {
  const r = () => clamp(Math.min(view.width, view.height) * 0.14, 50, 100);
  let clicks = 0, btn = { x: view.width / 2, y: view.height / 2, r: r() };
  const game = timedGame(10, finish, {
    onTap(x, y) {
      if (Math.hypot(x - btn.x, y - btn.y) > btn.r) return;
      clicks++;
      Sound.tone(550 + clicks * 12, 'square', 0.03);
      burst(x, y, '#ffffff', 6);
      btn.r = rand(45, 70);
      btn.x = clamp(btn.x + rand(-25, 25), btn.r, view.width - btn.r);
      btn.y = clamp(btn.y + rand(-25, 25), HUD + btn.r, view.height - btn.r - 50);
    },
    resize() { btn = { x: view.width / 2, y: view.height / 2, r: r() }; },
    draw() {
      orb(btn.x, btn.y, btn.r, '#bc13fe', 35);
      label('ТАП', btn.x, btn.y, '#07060f', 24);
    }
  });
  Object.defineProperty(game, 'score', { get: () => clicks });
  return game;
};

games.stack = function (finish) {
  const H = 34;
  let width = Math.min(180, view.width * 0.5);
  // level — номер этажа; экранные координаты считаются при отрисовке
  let blocks = [{ x: (view.width - width) / 2, w: width }];
  let current = { x: 0, w: width, dir: 1 };
  let camera = 0, lastW = view.width;
  const score = () => blocks.length - 1;
  const screenY = level => view.height - 70 - level * H + camera;
  function drop() {
    const prev = blocks[blocks.length - 1];
    const left = Math.max(current.x, prev.x);
    let w = Math.min(current.x + current.w, prev.x + prev.w) - left;
    if (w <= 0) { Sound.tone(90, 'sawtooth', 0.5); shake = 14; finish(); return; }
    let x = left;
    if (Math.abs(current.x - prev.x) < 5) { // идеальное попадание
      x = prev.x; w = prev.w;
      burst(x + w / 2, screenY(blocks.length), '#ffffff', 24);
    }
    blocks.push({ x, w });
    Sound.tone(500 + score() * 25, 'square', 0.05);
    const dir = -current.dir;
    current = { x: dir > 0 ? 0 : view.width - w, w, dir };
  }
  return {
    onTap: drop,
    onKey(code) { if (code === 'Space') drop(); },
    resize() {
      const shift = (view.width - lastW) / 2;
      blocks.forEach(b => { b.x += shift; });
      lastW = view.width;
    },
    update(dt) {
      current.x += current.dir * Math.min(560, 170 + score() * 12) * dt;
      if (current.x <= 0) { current.x = 0; current.dir = 1; }
      else if (current.x + current.w >= view.width) { current.x = view.width - current.w; current.dir = -1; }
      const target = Math.max(0, blocks.length * H - view.height * 0.45);
      camera += (target - camera) * Math.min(1, dt * 6);
    },
    draw() {
      blocks.forEach((b, i) => box(b.x, screenY(i), b.w, H - 2, `hsl(${185 + i * 7} 100% 58%)`, 12, 5));
      box(current.x, screenY(blocks.length), current.w, H - 2, '#ffffff', 18, 5);
    },
    get score() { return score(); }
  };
};

games.dodge = function (finish) {
  const player = { x: view.width / 2, y: view.height - 90, r: 16 };
  const aimAt = { x: player.x, y: player.y };
  let enemies = [], time = 0, spawnT = 0;
  const held = {};
  const moveTo = (x, y) => { aimAt.x = x; aimAt.y = y; };
  return {
    onTap: moveTo,
    onMove: moveTo,
    onKey(code) { held[code] = true; },
    onKeyUp(code) { held[code] = false; },
    update(dt) {
      time += dt;
      const dx = (held.ArrowRight ? 1 : 0) - (held.ArrowLeft ? 1 : 0);
      const dy = (held.ArrowDown ? 1 : 0) - (held.ArrowUp ? 1 : 0);
      aimAt.x = clamp(aimAt.x + dx * 420 * dt, player.r, view.width - player.r);
      aimAt.y = clamp(aimAt.y + dy * 420 * dt, HUD + player.r, view.height - player.r);
      const k = 1 - Math.pow(0.82, dt * 60);
      player.x += (aimAt.x - player.x) * k;
      player.y += (aimAt.y - player.y) * k;
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.25, 0.9 - time * 0.015);
        enemies.push({ x: rand(0, view.width), y: -30, r: rand(10, 24), sp: rand(140, 300) + time * 8 });
      }
      for (const e of enemies) {
        e.y += e.sp * dt;
        if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r - 2) {
          burst(player.x, player.y, '#ff2e75', 30);
          Sound.tone(100, 'sawtooth', 0.5); shake = 16; finish(); return;
        }
      }
      enemies = enemies.filter(e => e.y < view.height + 40);
    },
    draw() {
      orb(player.x, player.y, player.r, '#00f2ff', 25);
      enemies.forEach(e => {
        orb(e.x, e.y, e.r, '#ff2e75', 16);
        orb(e.x, e.y, e.r * 0.45, '#ffd0df', 0);
      });
    },
    get score() { return Math.floor(time); }
  };
};

games.memory = function (finish) {
  const faces = [
    ['★', '#00f2ff'], ['●', '#bc13fe'], ['▲', '#ff2e75'], ['■', '#ffe14d'],
    ['◆', '#3dff9a'], ['♥', '#ff8a3d'], ['✚', '#5b8cff'], ['☾', '#ffffff']
  ];
  const cards = shuffle([...faces, ...faces].map(([sign, color], i) => ({ id: i % 8, sign, color, open: false, done: false })));
  let first = null, second = null, wait = 0, pairs = 0, tries = 0;
  return {
    onTap(x, y) {
      if (second) return;
      const b = board(4), c = cellAt(b, 4, x, y);
      const card = c && cards[c.row * 4 + c.col];
      if (!card || card.open || card.done) return;
      card.open = true;
      Sound.tone(600, 'triangle', 0.05);
      if (!first) { first = card; return; }
      second = card; tries++; wait = 0.6;
    },
    // Задержка идёт через update, поэтому пауза и выход из игры её останавливают
    update(dt) {
      if (!second || (wait -= dt) > 0) return;
      if (first.id === second.id) {
        first.done = second.done = true; pairs++;
        Sound.tone(880, 'square', 0.1);
      } else {
        first.open = second.open = false;
      }
      first = second = null;
      if (pairs === 8) finish(true);
    },
    draw() {
      const b = board(4), s = b.cell - 10;
      cards.forEach((card, i) => {
        const x = b.x + (i % 4) * b.cell + 5, y = b.y + Math.floor(i / 4) * b.cell + 5;
        const shown = card.open || card.done;
        ctx.globalAlpha = card.done ? 0.4 : 1;
        box(x, y, s, s, shown ? card.color : '#1b1836', shown ? 18 : 0, 12);
        if (shown) label(card.sign, x + s / 2, y + s / 2, '#07060f', s * 0.5, 'Inter');
        else label('?', x + s / 2, y + s / 2, '#4d4880', s * 0.3);
        ctx.globalAlpha = 1;
      });
    },
    get score() { return pairs; },
    // Для рекорда считаются попытки: чем меньше, тем лучше
    get result() { return tries; }
  };
};

games.puzzle = function (finish) {
  const N = 3;
  const tiles = Array.from({ length: 8 }, (_, i) => ({ id: i, x: i % N, y: Math.floor(i / N) }));
  let empty = { x: 2, y: 2 }, moves = 0;
  const near = t => Math.abs(t.x - empty.x) + Math.abs(t.y - empty.y) === 1;
  const solved = () => tiles.every(t => t.id === t.x + t.y * N);
  function slide(t) {
    const from = { x: t.x, y: t.y };
    t.x = empty.x; t.y = empty.y;
    empty = from;
  }
  // Перемешивание настоящими ходами гарантирует, что расклад решаем
  do {
    for (let i = 0; i < 100; i++) {
      const nb = tiles.filter(near);
      slide(nb[Math.floor(Math.random() * nb.length)]);
    }
  } while (solved());
  function move(t) {
    if (!t || !near(t)) return;
    slide(t); moves++;
    Sound.tone(420, 'triangle', 0.06);
    if (solved()) finish(true);
  }
  const keys = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  return {
    onTap(x, y) {
      const c = cellAt(board(N), N, x, y);
      if (c) move(tiles.find(t => t.x === c.col && t.y === c.row));
    },
    onKey(code) {
      if (keys[code]) move(tiles.find(t => t.x === empty.x + keys[code][0] && t.y === empty.y + keys[code][1]));
    },
    update() {},
    draw() {
      const b = board(N);
      box(b.x - 8, b.y - 8, b.size + 16, b.size + 16, '#121022', 0, 18);
      tiles.forEach(t => {
        const x = b.x + t.x * b.cell + 4, y = b.y + t.y * b.cell + 4, s = b.cell - 8;
        const home = t.id === t.x + t.y * N;
        box(x, y, s, s, home ? '#00f2ff' : '#e8e8ff', home ? 18 : 6, 12);
        label(t.id + 1, x + s / 2, y + s / 2, '#07060f', s * 0.35);
      });
    },
    get score() { return moves; }
  };
};

games.run = function (finish) {
  const P = 40, GRAVITY = 2400, JUMP = -820;
  const ground = () => view.height - 90;
  const px = () => Math.min(120, view.width * 0.15);
  let lift = 0, vy = 0, obstacles = [], dist = 0, speed = 320, spawnT = 1;
  function jump() {
    if (lift === 0) { vy = JUMP; Sound.tone(450, 'square', 0.05); }
  }
  return {
    onTap: jump,
    onKey(code) { if (code === 'Space' || code === 'ArrowUp') jump(); },
    update(dt) {
      dist += speed * dt;
      speed = Math.min(700, speed + 10 * dt);
      vy += GRAVITY * dt;
      lift = Math.min(0, lift + vy * dt); // lift <= 0: высота над землёй
      if (lift === 0) vy = 0;
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = rand(0.95, 1.8);
        obstacles.push({ x: view.width + 40, w: rand(24, 56), h: rand(32, 80) });
      }
      const top = ground() - P + lift;
      for (const o of obstacles) {
        o.x -= speed * dt;
        if (px() + 4 < o.x + o.w && px() + P - 4 > o.x && top + P > ground() - o.h) {
          burst(px() + P / 2, top + P / 2, '#ff2e75', 30);
          Sound.tone(80, 'sawtooth', 0.5); shake = 16; finish(); return;
        }
      }
      obstacles = obstacles.filter(o => o.x + o.w > 0);
    },
    draw() {
      const g = ground();
      box(0, g, view.width, 3, '#bc13fe', 16, 0);
      for (let x = -(dist % 80); x < view.width; x += 80) box(x, g + 24, 36, 2, 'rgba(188,19,254,0.5)', 0, 1);
      box(px(), g - P + lift, P, P, '#00f2ff', 22, 10);
      box(px() + 24, g - P + lift + 10, 8, 8, '#07060f', 0, 2);
      obstacles.forEach(o => box(o.x, g - o.h, o.w, o.h, '#ff2e75', 18, 6));
    },
    get score() { return Math.floor(dist / 10); }
  };
};

games.lights = function (finish) {
  const N = 3;
  const grid = Array(N * N).fill(false);
  let moves = 0;
  const toggle = (x, y) => { if (x >= 0 && x < N && y >= 0 && y < N) grid[y * N + x] = !grid[y * N + x]; };
  const press = (x, y) => [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => toggle(x + dx, y + dy));
  // Расклад получен нажатиями, значит он решаем
  while (!grid.some(Boolean)) {
    for (let i = 0; i < N * N; i++) if (Math.random() < 0.5) press(i % N, Math.floor(i / N));
  }
  return {
    onTap(x, y) {
      const c = cellAt(board(N), N, x, y);
      if (!c) return;
      press(c.col, c.row); moves++;
      Sound.tone(520, 'triangle', 0.07);
      if (!grid.some(Boolean)) finish(true);
    },
    update() {},
    draw() {
      const b = board(N);
      grid.forEach((on, i) => {
        const x = b.x + (i % N) * b.cell + 6, y = b.y + Math.floor(i / N) * b.cell + 6;
        box(x, y, b.cell - 12, b.cell - 12, on ? '#ffe14d' : '#1b1836', on ? 30 : 0, 16);
      });
      label('Погасите все лампы', view.width / 2, b.y + b.size + 24, '#9a98c0', 14, 'Inter');
    },
    get score() { return moves; }
  };
};

// ==================== МЕТАДАННЫЕ ====================
const GAMES = [
  { id: 'snake', title: 'Змейка', color: '#3dff9a', desc: 'Ешьте и растите. Стрелки или свайп',
    icon: '<path d="M8 36h16a6 6 0 0 0 0-12h-8a6 6 0 0 1 0-12h18"/><circle cx="39" cy="12" r="4"/>' },
  { id: 'reaction', title: 'Реакция', color: '#bc13fe', desc: 'Успейте нажать, пока не исчезла',
    icon: '<path d="M27 4 10 27h12l-2 17 18-25H25z"/>' },
  { id: 'stack', title: 'Стэк', color: '#00f2ff', desc: 'Стройте башню как можно выше',
    icon: '<path d="M8 34h32v8H8zM12 24h24v8H12zM17 8h20v8H17z"/>' },
  { id: 'dodge', title: 'Уворот', color: '#ff2e75', desc: 'Уходите от падающих шаров',
    icon: '<circle cx="24" cy="36" r="7"/><circle cx="13" cy="14" r="5"/><circle cx="35" cy="10" r="4"/><path d="M13 3v3M35 2v1M24 20v3"/>' },
  { id: 'memory', title: 'Память', color: '#ff8a3d', desc: 'Найдите 8 пар за меньшее число попыток', lower: true, key: 'memory_tries',
    icon: '<rect x="6" y="10" width="22" height="30" rx="4"/><path d="M20 8h16a5 5 0 0 1 5 5v22M17 19l2 5 5 1-4 4 1 5-4-3-5 3 1-5-4-4 6-1z"/>' },
  { id: 'aim', title: 'Цель', color: '#5b8cff', desc: '30 секунд на точные попадания',
    icon: '<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="6"/><path d="M24 3v10M24 35v10M3 24h10M35 24h10"/>' },
  { id: 'puzzle', title: 'Пятнашки', color: '#e8e8ff', desc: 'Соберите числа по порядку', lower: true,
    icon: '<rect x="6" y="6" width="16" height="16" rx="3"/><rect x="26" y="6" width="16" height="16" rx="3"/><rect x="6" y="26" width="16" height="16" rx="3"/><path d="M31 34h8m-4-4 4 4-4 4"/>' },
  { id: 'run', title: 'Бег', color: '#00f2ff', desc: 'Прыгайте: тап, пробел или ↑', key: 'run_m',
    icon: '<circle cx="31" cy="9" r="4"/><path d="m16 20 9-4 7 9 8 2M25 16l-5 14 9 6-3 9M20 30l-6 7-9 1"/>' },
  { id: 'clicker', title: 'Кликер', color: '#bc13fe', desc: 'Максимум нажатий за 10 секунд',
    icon: '<path d="m18 18 24 9-11 4-4 11zM18 4v6M4 18h6M8 8l4 4M28 8l-4 4M8 28l4-4"/>' },
  { id: 'lights', title: 'Огоньки', color: '#ffe14d', desc: 'Погасите все лампы', lower: true,
    icon: '<path d="M18 33c0-5-7-8-7-16a13 13 0 0 1 26 0c0 8-7 11-7 16zM19 39h10M21 45h6"/>' }
];

// Ключ memory_tries новый: раньше у «Памяти» рекордом были пары, а не попытки
const storeKey = meta => 'ng_' + (meta.key || meta.id);
function loadHigh(meta) {
  try {
    const v = parseInt(localStorage.getItem(storeKey(meta)), 10);
    return Number.isFinite(v) ? v : 0;
  } catch { return 0; }
}
function saveHigh(meta, v) {
  try { localStorage.setItem(storeKey(meta), String(v)); } catch { /* хранилище недоступно */ }
}

// ==================== СОСТОЯНИЕ ====================
let game = null, meta = null, state = 'menu'; // menu | playing | paused | over
let best = 0, lastScore = 0, lastTime = 0;

function setText(el, value) {
  if (el.textContent !== String(value)) el.textContent = value;
}
function updateHUD() {
  setText(scoreEl, game.score);
  setText(highEl, best || '—');
  timeBox.classList.toggle('hidden', game.time === undefined);
  if (game.time !== undefined) setText(timeEl, game.time);
}
function show(screen) {
  hub.classList.toggle('hidden', screen !== 'menu');
  canvas.classList.toggle('hidden', screen === 'menu');
  gameUI.classList.toggle('hidden', screen !== 'game');
  overlay.classList.toggle('hidden', screen !== 'over');
  // в игре кнопка звука не должна перекрывать поле
  btnSound.classList.toggle('hidden', screen === 'game');
}

function startGame(id) {
  meta = GAMES.find(g => g.id === id);
  particles = []; shake = 0;
  best = loadHigh(meta);
  game = games[id](finish);
  state = 'playing';
  btnPause.textContent = 'Пауза';
  show('game');
  updateHUD();
}

function finish(won = false) {
  if (state !== 'playing') return;
  state = 'over';
  lastScore = game.result ?? game.score;
  const isNew = lastScore > 0 && (!best || (meta.lower ? lastScore < best : lastScore > best));
  if (isNew) { best = lastScore; saveHigh(meta, best); }
  $('overlayTitle').textContent = won ? 'Победа!' : game.time === 0 ? 'Время вышло' : 'Игра окончена';
  $('newBadge').classList.toggle('hidden', !isNew);
  $('overlayScore').textContent = lastScore;
  $('overlayHigh').textContent = best || '—';
  show('over');
}

function showMenu() {
  game = null; meta = null; state = 'menu'; particles = [];
  renderHub();
  show('menu');
}

function togglePause() {
  if (state !== 'playing' && state !== 'paused') return;
  state = state === 'playing' ? 'paused' : 'playing';
  btnPause.textContent = state === 'paused' ? 'Дальше' : 'Пауза';
}

function renderHub() {
  gamesGrid.innerHTML = '';
  GAMES.forEach((g, i) => {
    const high = loadHigh(g);
    const card = document.createElement('button');
    card.className = 'game-card';
    card.style.setProperty('--c', g.color);
    card.style.animationDelay = (i * 0.05) + 's';
    card.innerHTML = `<svg class="card-icon" viewBox="0 0 48 48" aria-hidden="true">${g.icon}</svg>
      <span class="card-title">${g.title}</span>
      <span class="card-desc">${g.desc}</span>
      <span class="card-best">${high ? 'Рекорд: ' + high : 'Нет рекорда'}</span>`;
    card.addEventListener('click', () => startGame(g.id));
    gamesGrid.appendChild(card);
  });
}

// ==================== ВВОД ====================
let swipeFrom = null;
canvas.addEventListener('pointerdown', e => {
  if (state !== 'playing') return;
  swipeFrom = { x: e.clientX, y: e.clientY };
  if (game.onTap) game.onTap(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', e => {
  if (state !== 'playing') return;
  if (game.onMove) game.onMove(e.clientX, e.clientY);
  if (!swipeFrom || !game.onSwipe) return;
  const dx = e.clientX - swipeFrom.x, dy = e.clientY - swipeFrom.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
    game.onSwipe(dx, dy);
    swipeFrom = { x: e.clientX, y: e.clientY };
  }
});
window.addEventListener('pointerup', () => { swipeFrom = null; });
window.addEventListener('pointercancel', () => { swipeFrom = null; });

window.addEventListener('keydown', e => {
  if (state === 'menu') return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.repeat) return;
    if (state === 'over') showMenu(); else togglePause();
    return;
  }
  if (state !== 'playing') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (!e.repeat && game.onKey) game.onKey(e.code);
});
window.addEventListener('keyup', e => { if (game && game.onKeyUp) game.onKeyUp(e.code); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') togglePause(); });

// Фокус на кнопке после клика мышью не должен перехватывать пробел
document.addEventListener('click', e => { if (e.detail && e.target.closest('button')) e.target.closest('button').blur(); });

btnPause.addEventListener('click', togglePause);
$('btnBack').addEventListener('click', showMenu);
$('btnHub').addEventListener('click', showMenu);
$('btnRestart').addEventListener('click', () => startGame(meta.id));

let toastTimer;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2500);
}
$('btnShare').addEventListener('click', () => {
  const text = `Мой результат в игре «${meta.title}»: ${lastScore}. Игротека: 10 неоновых игр!`;
  if (navigator.share) {
    navigator.share({ title: 'Игротека', text, url: location.href }).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => toast('Результат скопирован'), () => toast('Не удалось скопировать'));
  } else {
    toast('Копирование недоступно');
  }
});

btnSound.addEventListener('click', () => {
  Sound.enabled = !Sound.enabled;
  btnSound.textContent = 'Звук: ' + (Sound.enabled ? 'вкл' : 'выкл');
  btnSound.setAttribute('aria-pressed', Sound.enabled);
});

// ==================== ФОН, РАЗМЕР, ГЛАВНЫЙ ЦИКЛ ====================
const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.5, 1.8), s: rand(0.005, 0.03) }));

// Неоновая перспективная сетка и звёзды
function drawBackground(t) {
  const w = view.width, h = view.height, horizon = h * 0.62;
  bg.clearRect(0, 0, w, h);
  bg.fillStyle = '#e8e8ff';
  stars.forEach(s => {
    bg.globalAlpha = 0.25 + s.r * 0.25;
    bg.fillRect(s.x * w, ((s.y + t * s.s) % 1) * horizon, s.r, s.r);
  });
  bg.globalAlpha = 1;
  const glow = bg.createLinearGradient(0, horizon - 120, 0, h);
  glow.addColorStop(0, 'rgba(188,19,254,0)');
  glow.addColorStop(0.3, 'rgba(188,19,254,0.16)');
  glow.addColorStop(1, 'rgba(188,19,254,0)');
  bg.fillStyle = glow;
  bg.fillRect(0, horizon - 120, w, h - horizon + 120);
  bg.strokeStyle = 'rgba(188,19,254,0.28)';
  bg.lineWidth = 1;
  bg.beginPath();
  for (let i = -12; i <= 12; i++) {
    bg.moveTo(w / 2 + i * w * 0.04, horizon);
    bg.lineTo(w / 2 + i * w * 0.22, h);
  }
  for (let i = 0; i < 10; i++) {
    const k = ((i + t * 0.6) % 10) / 10;
    const y = horizon + (h - horizon) * k * k;
    bg.moveTo(0, y); bg.lineTo(w, y);
  }
  bg.stroke();
}

function resize() {
  view.width = window.innerWidth;
  view.height = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  [[canvas, ctx], [bgCanvas, bg]].forEach(([el, c]) => {
    el.width = Math.round(view.width * dpr);
    el.height = Math.round(view.height * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  });
  if (game && game.resize) game.resize();
  if (reducedMotion) drawBackground(0);
}
window.addEventListener('resize', resize);

// Единственный цикл на всё приложение: пауза и рестарт не создают новых
function frame(ts) {
  const dt = lastTime ? clamp((ts - lastTime) / 1000, 0, 0.05) : 0;
  lastTime = ts;

  if (!reducedMotion && state === 'menu') drawBackground(ts / 1000);

  if (game) {
    if (state === 'playing') game.update(dt);
    if (state !== 'paused') updateEffects(dt);
    updateHUD();
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.fillStyle = 'rgba(7,6,15,0.82)';
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.save();
    if (shake && !reducedMotion) ctx.translate(rand(-shake, shake) / 2, rand(-shake, shake) / 2);
    game.draw();
    drawParticles();
    ctx.restore();
    if (state === 'paused') {
      ctx.fillStyle = 'rgba(7,6,15,0.7)';
      ctx.fillRect(0, 0, view.width, view.height);
      label('ПАУЗА', view.width / 2, view.height / 2 - 14, '#00f2ff', 36);
      label('Кнопка «Дальше», P или Esc', view.width / 2, view.height / 2 + 26, '#e8e8ff', 15, 'Inter');
    }
  }
  requestAnimationFrame(frame);
}

resize();
showMenu();
requestAnimationFrame(frame);
