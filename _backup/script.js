const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const hub = document.getElementById('hub');
const gamesGrid = document.getElementById('gamesGrid');
const gameUI = document.getElementById('gameUI');
const overlay = document.getElementById('overlay');
const scoreEl = document.getElementById('scoreVal');
const highEl = document.getElementById('highVal');
const overlayTitle = document.getElementById('overlayTitle');
const overlayScore = document.getElementById('overlayScore');
const overlayHigh = document.getElementById('overlayHigh');
const btnPause = document.getElementById('btnPause');
const btnBack = document.getElementById('btnBack');
const btnRestart = document.getElementById('btnRestart');
const btnHub = document.getElementById('btnHub');
const btnShare = document.getElementById('btnShare');
const btnSound = document.getElementById('btnSound');

// ==================== АУДИО (Web Audio API) ====================
const Audio = {
  ctx: null,
  enabled: true,
  inited: false,
  init() {
    if (this.inited) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.inited = true;
  },
  playTone(freq, type = 'square', duration = 0.1, vol = 0.08) {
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

function ensureAudio() {
  Audio.init();
}
document.addEventListener('mousedown', ensureAudio, { once: true });
document.addEventListener('touchstart', ensureAudio, { once: true, passive: true });

// ==================== КУРСОР-СЛЕДИТЕЛЬ ====================
const cursorEl = document.createElement('div');
cursorEl.className = 'cursor';
document.body.appendChild(cursorEl);

let pointerX = 0, pointerY = 0;
window.addEventListener('mousemove', e => {
  pointerX = e.clientX;
  pointerY = e.clientY;
  cursorEl.style.left = e.clientX + 'px';
  cursorEl.style.top = e.clientY + 'px';
});
window.addEventListener('touchmove', e => {
  if (e.touches[0]) {
    pointerX = e.touches[0].clientX;
    pointerY = e.touches[0].clientY;
    cursorEl.style.left = e.touches[0].clientX + 'px';
    cursorEl.style.top = e.touches[0].clientY + 'px';
  }
}, { passive: false });

// ==================== ВВОД ====================
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (game && game.onKey) game.onKey(e.code);
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

let touchStartX = 0, touchStartY = 0;
window.addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  pointerX = touchStartX;
  pointerY = touchStartY;
});
window.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  pointerX = e.changedTouches[0].clientX;
  pointerY = e.changedTouches[0].clientY;
  if (game && e.target === canvas && game.onTap) game.onTap(pointerX, pointerY);
  if (game && game.onSwipe && (Math.abs(dx) > 30 || Math.abs(dy) > 30)) game.onSwipe(dx, dy);
});
window.addEventListener('mousedown', e => {
  pointerX = e.clientX;
  pointerY = e.clientY;
  if (game && e.target === canvas && game.onTap) game.onTap(pointerX, pointerY);
});

// ==================== ЧАСТИЦЫ ====================
class Particle {
  constructor(x, y, color) {
    this.x = x; this.y = y; this.color = color;
    this.vx = (Math.random() - 0.5) * 8;
    this.vy = (Math.random() - 0.5) * 8;
    this.life = 1;
    this.size = 2 + Math.random() * 4;
  }
  update(dt) {
    this.x += this.vx;
    this.y += this.vy;
    this.life -= dt * 1.6;
    this.vx *= 0.94;
    this.vy *= 0.94;
  }
  draw(c) {
    c.globalAlpha = Math.max(0, this.life);
    c.fillStyle = this.color;
    c.beginPath();
    c.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }
}
let particles = [];
function spawnParticles(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) particles.push(new Particle(x, y, color));
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].update(dt);
    if (particles[i].life <= 0) particles.splice(i, 1);
  }
}
function drawParticles(c) {
  particles.forEach(p => p.draw(c));
}

// ==================== ТРЯСКА ЭКРАНА ====================
let shake = 0;
function applyShake(c) {
  if (shake > 0) {
    const dx = (Math.random() - 0.5) * shake;
    const dy = (Math.random() - 0.5) * shake;
    c.translate(dx, dy);
    shake *= 0.92;
    if (shake < 0.5) shake = 0;
  }
}

// ==================== ВСПОМОГАТЕЛЬНОЕ ====================
function loadHigh(id) { return parseInt(localStorage.getItem('ng_' + id) || '0', 10); }
function saveHigh(id, v) { localStorage.setItem('ng_' + id, String(v)); }

function drawText(c, text, x, y, color, size, align) {
  c.fillStyle = color || '#fff';
  c.font = (size || '20px') + ' Inter';
  c.textAlign = align || 'center';
  c.fillText(text, x, y);
}

function drawPause() {
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawText(ctx, 'ПАУЗА', canvas.width / 2, canvas.height / 2, '#00f2ff', '34px', 'center');
  drawText(ctx, 'P или Esc — продолжить', canvas.width / 2, canvas.height / 2 + 34, '#e0e0ff', '16px', 'center');
}

// ==================== СОСТОЯНИЕ ИГРЫ ====================
let currentId = null;
let currentMeta = null;
let game = null;
let paused = false;
let score = 0;
let highScore = 0;
let animId = null;
let lastTime = 0;

function updateUI() {
  scoreEl.textContent = score;
  highEl.textContent = highScore;
}

function endGame() {
  cancelAnimationFrame(animId);
  const finalScore = game ? game.score : 0;
  const hs = loadHigh(currentId);
  let isNew = false;
  if (game.lowerBetter) {
    if (finalScore > 0 && (hs === 0 || finalScore < hs)) {
      saveHigh(currentId, finalScore);
      isNew = true;
      highScore = finalScore;
    }
  } else {
    if (finalScore > hs) {
      saveHigh(currentId, finalScore);
      isNew = true;
      highScore = finalScore;
    }
  }
  overlayTitle.textContent = game.over ? 'Игра окончена' : 'Победа!';
  overlayScore.textContent = finalScore;
  overlayHigh.textContent = highScore;
  overlay.classList.remove('hidden');
  canvas.classList.add('hidden');
  gameUI.classList.add('hidden');
}

function showHub() {
  cancelAnimationFrame(animId);
  game = null;
  currentId = null;
  currentMeta = null;
  paused = false;
  score = 0;
  highScore = 0;
  updateUI();
  hub.classList.remove('hidden');
  canvas.classList.add('hidden');
  gameUI.classList.add('hidden');
  overlay.classList.add('hidden');
}

function startGame(id) {
  cancelAnimationFrame(animId);
  currentMeta = GAMES.find(g => g.id === id);
  currentId = id;
  game = gameFactories[id](canvas, ctx, Audio);
  score = 0;
  highScore = loadHigh(id);
  paused = false;
  updateUI();
  hub.classList.add('hidden');
  canvas.classList.remove('hidden');
  gameUI.classList.remove('hidden');
  overlay.classList.add('hidden');
  lastTime = performance.now();
  animate();
}

function togglePause() {
  if (!game) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    animate();
  }
}

// ==================== ИГРОВОЙ ЦИКЛ ====================
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  if (game && game.resize) game.resize(canvas.width, canvas.height);
}
window.addEventListener('resize', resize);

function animate(ts) {
  if (!game || !currentId) { cancelAnimationFrame(animId); return; }
  if (!paused) {
    const dt = Math.min((ts - lastTime) / 1000, 0.1);
    lastTime = ts;
    game.update(dt);
    updateParticles(dt);
  }
  score = game.score;
  updateUI();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  applyShake(ctx);
  game.draw(ctx);
  drawParticles(ctx);
  ctx.restore();
  if (paused) drawPause();
  animId = requestAnimationFrame(animate);
}

// ==================== ИГРЫ ====================
const gameFactories = {};

// 1. Змейка
gameFactories.snake = function (c, cx, audio) {
  let cell, cols, rows, snake, dir, nextDir, food, acc, interval, over = false;
  function resize() {
    cell = Math.max(16, Math.floor(Math.min(c.width, c.height) / 18));
    cols = Math.floor(c.width / cell);
    rows = Math.floor(c.height / cell);
  }
  resize();
  function randCell() {
    let cellPos;
    do { cellPos = { x: Math.floor(Math.random() * cols), y: Math.floor(Math.random() * rows) }; }
    while (snake.some(s => s.x === cellPos.x && s.y === cellPos.y));
    return cellPos;
  }
  function reset() {
    snake = [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 3, y: 5 }];
    dir = { x: 1, y: 0 }; nextDir = { x: 1, y: 0 };
    food = randCell(); acc = 0; interval = 0.13; over = false;
  }
  reset();
  function step() {
    if (over) return;
    dir = nextDir;
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (head.x < 0 || head.x >= cols || head.y < 0 || head.y >= rows || snake.some(s => s.x === head.x && s.y === head.y)) {
      over = true; audio.playTone(120, 'sawtooth', 0.5); endGame(); return;
    }
    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      audio.playTone(900, 'square', 0.08);
      food = randCell(); interval = Math.max(0.05, interval * 0.95);
    } else {
      snake.pop();
    }
  }
  return {
    color: '#00f2ff', lowerBetter: false,
    resize,
    onKey(code) {
      if (over) return;
      if (code === 'ArrowLeft' && dir.x === 0) nextDir = { x: -1, y: 0 };
      else if (code === 'ArrowRight' && dir.x === 0) nextDir = { x: 1, y: 0 };
      else if (code === 'ArrowUp' && dir.y === 0) nextDir = { x: 0, y: -1 };
      else if (code === 'ArrowDown' && dir.y === 0) nextDir = { x: 0, y: 1 };
    },
    onSwipe(dx, dy) {
      if (over) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0 && dir.x === 0) nextDir = { x: 1, y: 0 };
        else if (dx < 0 && dir.x === 0) nextDir = { x: -1, y: 0 };
      } else {
        if (dy > 0 && dir.y === 0) nextDir = { x: 0, y: 1 };
        else if (dy < 0 && dir.y === 0) nextDir = { x: 0, y: -1 };
      }
    },
    update(dt) {
      if (over || paused) return;
      acc += dt;
      while (acc >= interval) { acc -= interval; step(); }
    },
    draw() {
      cx.fillStyle = this.color;
      cx.shadowBlur = 15; cx.shadowColor = this.color;
      cx.fillRect(food.x * cell + 1, food.y * cell + 1, cell - 2, cell - 2);
      cx.shadowBlur = 0;
      snake.forEach((s, i) => {
        cx.fillStyle = i === 0 ? '#ffffff' : this.color;
        cx.shadowBlur = i === 0 ? 12 : 0;
        cx.shadowColor = i === 0 ? '#fff' : this.color;
        cx.fillRect(s.x * cell + 1, s.y * cell + 1, cell - 2, cell - 2);
        cx.shadowBlur = 0;
      });
    },
    get score() { return snake.length - 3; },
    get over() { return over; }
  };
};

// 2. Реакция
gameFactories.reaction = function (c, cx, audio) {
  let timeLeft = 15, hits = 0, target = null, state = 'playing';
  function spawn() {
    target = { x: 50 + Math.random() * (c.width - 100), y: 100 + Math.random() * (c.height - 200), r: 22 + Math.random() * 10 };
  }
  spawn();
  return {
    color: '#bc13fe', lowerBetter: false,
    onTap(x, y) {
      if (state !== 'playing') return;
      if (target && Math.hypot(x - target.x, y - target.y) < target.r) {
        hits++; audio.playTone(1100, 'square', 0.05); spawn();
      }
    },
    update(dt) {
      timeLeft -= dt;
      if (timeLeft <= 0) { state = 'ended'; endGame(); }
    },
    draw() {
      drawText(cx, 'ВРЕМЯ: ' + Math.ceil(timeLeft), 20, 40, '#fff', 20, 'left');
      if (target) {
        cx.fillStyle = this.color; cx.shadowBlur = 20; cx.shadowColor = this.color;
        cx.beginPath(); cx.arc(target.x, target.y, target.r, 0, Math.PI * 2); cx.fill();
        cx.shadowBlur = 0;
        cx.fillStyle = '#fff'; cx.font = '16px Inter'; cx.textAlign = 'center';
        cx.fillText('ТАП', target.x, target.y + 5);
      }
    },
    get score() { return hits; },
    get over() { return state === 'ended'; }
  };
};

// 3. Стэк
gameFactories.stack = function (c, cx, audio) {
  const blockH = 40;
  let blocks = [], current = null, dir = 1, speed = 2.6, score = 0, over = false;
  function resize() {
    const baseY = c.height - 40;
    blocks = [{ x: c.width / 2 - 75, w: 150, y: baseY }];
    current = { x: c.width / 2 - 75, w: 150, y: baseY - blockH, vx: speed * dir };
    score = 0; over = false;
  }
  resize();
  function drop() {
    if (over || !current) return;
    const prev = blocks[blocks.length - 1];
    const overlap = Math.min(current.x + current.w, prev.x + prev.w) - Math.max(current.x, prev.x);
    if (overlap <= 0) { over = true; audio.playTone(90, 'sawtooth', 0.5); endGame(); return; }
    score++;
    audio.playTone(500 + score * 25, 'square', 0.05);
    const nx = current.x < prev.x ? prev.x : current.x;
    const nw = overlap;
    blocks.push({ x: nx, w: nw, y: prev.y - blockH });
    current = { x: nx, w: nw, y: prev.y - blockH * 2, vx: speed * (1 + score * 0.06) * (current.vx > 0 ? 1 : -1) };
  }
  return {
    color: '#00f2ff', lowerBetter: false,
    resize,
    onTap() { drop(); },
    onKey(code) { if (code === 'Space') drop(); },
    update(dt) {
      if (over || paused) return;
      if (current) {
        current.x += current.vx * dt;
        if (current.x < 0 || current.x + current.w > c.width) {
          current.vx *= -1;
          current.x = Math.max(0, Math.min(current.x, c.width - current.w));
        }
      }
    },
    draw() {
      blocks.forEach((b, i) => {
        cx.fillStyle = i === blocks.length - 1 ? '#fff' : this.color;
        cx.shadowBlur = 10; cx.shadowColor = this.color;
        cx.fillRect(b.x, b.y, b.w, blockH);
        cx.shadowBlur = 0;
      });
      if (current) {
        cx.fillStyle = '#ffffff'; cx.shadowBlur = 15; cx.shadowColor = this.color;
        cx.fillRect(current.x, current.y, current.w, blockH);
        cx.shadowBlur = 0;
      }
    },
    get score() { return score; },
    get over() { return over; }
  };
};

// 4. Уворот
gameFactories.dodge = function (c, cx, audio) {
  let player = { x: c.width / 2, y: c.height - 80, r: 18 }, enemies = [], time = 0, spawnT = 0, over = false;
  function resize() {
    player.x = Math.min(player.x, c.width); player.y = Math.min(player.y, c.height - 60);
  }
  return {
    color: '#ff0055', lowerBetter: false,
    resize,
    update(dt) {
      if (over || paused) return;
      time += dt;
      player.x += (pointerX - player.x) * 0.18;
      player.y += (pointerY - player.y) * 0.18;
      player.x = Math.max(player.r, Math.min(c.width - player.r, player.x));
      player.y = Math.max(player.r, Math.min(c.height - player.r, player.y));
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.35, 1.1 - time * 0.03);
        enemies.push({ x: Math.random() * c.width, y: -30, r: 10 + Math.random() * 14, sp: 140 + Math.random() * 160 + time * 25 });
      }
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i]; e.y += e.sp * dt;
        if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r) {
          over = true; audio.playTone(100, 'sawtooth', 0.5); spawnParticles(player.x, player.y, this.color, 20); endGame(); return;
        }
        if (e.y > c.height + 60) enemies.splice(i, 1);
      }
    },
    draw() {
      cx.fillStyle = this.color; cx.shadowBlur = 20; cx.shadowColor = this.color;
      cx.beginPath(); cx.arc(player.x, player.y, player.r, 0, Math.PI * 2); cx.fill();
      cx.shadowBlur = 0;
      enemies.forEach(e => {
        cx.fillStyle = 'rgba(255,255,255,0.55)';
        cx.beginPath(); cx.arc(e.x, e.y, e.r, 0, Math.PI * 2); cx.fill();
      });
    },
    get score() { return Math.floor(time); },
    get over() { return over; }
  };
};

// 5. Память (пары карт)
gameFactories.memory = function (c, cx, audio) {
  const baseColors = ['#00f2ff', '#bc13fe', '#ff0055', '#ffffff'];
  let cards = [];
  baseColors.forEach((col, i) => {
    cards.push({ color: col, id: i, flipped: false, matched: false });
    cards.push({ color: col, id: i, flipped: false, matched: false });
  });
  cards.sort(() => Math.random() - 0.5);
  let first = null, second = null, lock = false, pairs = 0, over = false;
  const COLS = 4, ROWS = 4;
  return {
    color: '#bc13fe', lowerBetter: false,
    onTap(x, y) {
      if (lock || paused || over) return;
      const cw = c.width / COLS, ch = c.height / ROWS;
      const col = Math.floor(x / cw), row = Math.floor(y / ch);
      const card = cards[row * COLS + col];
      if (!card || card.flipped || card.matched) return;
      card.flipped = true;
      if (!first) first = card;
      else {
        second = card; lock = true;
        setTimeout(() => {
          if (first.color === second.color) {
            first.matched = second.matched = true; pairs++;
            audio.playTone(800, 'square', 0.05);
            if (pairs === 8) { over = true; endGame(); }
          } else {
            first.flipped = false; second.flipped = false;
          }
          first = second = null; lock = false;
        }, 700);
      }
    },
    update() {},
    draw() {
      const cw = c.width / COLS, ch = c.height / ROWS;
      cards.forEach((card, i) => {
        const x = (i % COLS) * cw + 12, y = Math.floor(i / COLS) * ch + 12, w = cw - 24, h = ch - 24;
        cx.fillStyle = card.matched ? '#161625' : (card.flipped ? card.color : '#1a1a2e');
        cx.fillRect(x, y, w, h);
        cx.strokeStyle = 'rgba(0,242,255,0.25)'; cx.lineWidth = 2; cx.strokeRect(x, y, w, h);
        if (card.flipped || card.matched) {
          cx.fillStyle = '#050505'; cx.font = 'bold 24px Orbitron'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
          cx.fillText('★', x + w / 2, y + h / 2 + 6);
        }
      });
    },
    get score() { return pairs; },
    get over() { return over; }
  };
};

// 6. Цель
gameFactories.aim = function (c, cx, audio) {
  let timeLeft = 30, hits = 0, target = null;
  function spawn() {
    target = { x: 50 + Math.random() * (c.width - 100), y: 80 + Math.random() * (c.height - 160), r: 24 };
  }
  spawn();
  return {
    color: '#00f2ff', lowerBetter: false,
    onTap(x, y) {
      if (target && Math.hypot(x - target.x, y - target.y) < target.r) {
        hits++; audio.playTone(1300, 'square', 0.05); spawn();
      }
    },
    update(dt) {
      timeLeft -= dt;
      if (timeLeft <= 0) endGame();
    },
    draw() {
      drawText(cx, 'ВРЕМЯ: ' + Math.ceil(timeLeft), 20, 40, '#fff', 20, 'left');
      if (target) {
        cx.fillStyle = this.color; cx.shadowBlur = 20; cx.shadowColor = this.color;
        cx.beginPath(); cx.arc(target.x, target.y, target.r, 0, Math.PI * 2); cx.fill();
        cx.shadowBlur = 0;
        cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(target.x, target.y, target.r * 0.35, 0, Math.PI * 2); cx.fill();
      }
    },
    get score() { return hits; },
    get over() { return timeLeft <= 0; }
  };
};

// 7. Головоломка (15-пятнашки 3x3)
gameFactories.puzzle = function (c, cx, audio) {
  const N = 3;
  let tiles = [], empty = { x: 2, y: 2 }, moves = 0, solved = false, ts = Math.min(c.width, c.height) / 3.2;
  function init() {
    tiles = [];
    for (let i = 0; i < N * N - 1; i++) tiles.push({ id: i, x: i % N, y: Math.floor(i / N) });
    empty = { x: 2, y: 2 };
    for (let i = 0; i < 80; i++) {
      const nb = [];
      if (empty.x > 0) nb.push({ x: empty.x - 1, y: empty.y });
      if (empty.x < N - 1) nb.push({ x: empty.x + 1, y: empty.y });
      if (empty.y > 0) nb.push({ x: empty.x, y: empty.y - 1 });
      if (empty.y < N - 1) nb.push({ x: empty.x, y: empty.y + 1 });
      const p = nb[Math.floor(Math.random() * nb.length)];
      slide(p);
    }
    moves = 0; solved = false;
  }
  function slide(t) {
    if (Math.abs(t.x - empty.x) + Math.abs(t.y - empty.y) === 1) {
      const tx = t.x, ty = t.y;
      t.x = empty.x; t.y = empty.y;
      empty = { x: tx, y: ty };
      moves++;
      check();
    }
  }
  function check() {
    solved = tiles.every(t => t.id === t.x + t.y * N);
    if (solved) endGame();
  }
  init();
  return {
    color: '#e0e0ff', lowerBetter: true,
    resize() { ts = Math.min(c.width, c.height) / 3.2; },
    onTap(x, y) {
      if (solved || paused) return;
      const ox = c.width / 2 - ts * N / 2, oy = c.height / 2 - ts * N / 2;
      const col = Math.floor((x - ox) / ts), row = Math.floor((y - oy) / ts);
      const t = tiles.find(t => t.x === col && t.y === row);
      if (t) slide(t);
    },
    update() {},
    draw() {
      const ox = c.width / 2 - ts * N / 2, oy = c.height / 2 - ts * N / 2;
      cx.fillStyle = '#0d0d15'; cx.fillRect(ox, oy, ts * N, ts * N);
      tiles.forEach(t => {
        const gx = ox + t.x * ts + 4, gy = oy + t.y * ts + 4;
        cx.fillStyle = this.color; cx.shadowBlur = 12; cx.shadowColor = this.color;
        cx.fillRect(gx, gy, ts - 8, ts - 8);
        cx.shadowBlur = 0;
        cx.fillStyle = '#050505'; cx.font = 'bold 24px Orbitron'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText(t.id + 1, gx + (ts - 8) / 2, gy + (ts - 8) / 2 + 4);
      });
    },
    get score() { return moves; },
    get over() { return solved; }
  };
};

// 8. Бег
gameFactories.run = function (c, cx, audio) {
  const playerW = 40, playerH = 40;
  let player = { x: 120, y: 0, vy: 0, onGround: true }, obstacles = [], dist = 0, speed = 320, spawnT = 0, over = false, groundY;
  function resize() { groundY = c.height - 80; player.y = groundY - playerH; }
  resize();
  function jump() {
    if (player.onGround) { player.vy = -850; player.onGround = false; audio.playTone(450, 'square', 0.05); }
  }
  return {
    color: '#ff0055', lowerBetter: false,
    resize,
    onTap() { jump(); },
    onKey(code) { if (code === 'Space' || code === 'ArrowUp') jump(); },
    update(dt) {
      if (over || paused) return;
      dist += speed * dt;
      player.vy += 1150 * dt;
      player.y += player.vy * dt;
      if (player.y > groundY - playerH) { player.y = groundY - playerH; player.vy = 0; player.onGround = true; }
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = 1.0 + Math.random() * 0.9;
        obstacles.push({ x: c.width + 40, w: 28 + Math.random() * 44, y: groundY - (40 + Math.random() * 56), h: 40 + Math.random() * 56 });
      }
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const o = obstacles[i]; o.x -= speed * dt;
        if (player.x < o.x + o.w && player.x + playerW > o.x && player.y < o.y + o.h && player.y + playerH > o.y) {
          over = true; audio.playTone(80, 'sawtooth', 0.5); endGame(); return;
        }
        if (o.x + o.w < 0) obstacles.splice(i, 1);
      }
      if (speed < 700) speed += 12 * dt;
    },
    draw() {
      cx.fillStyle = '#111'; cx.fillRect(0, groundY, c.width, 90);
      cx.fillStyle = this.color; cx.shadowBlur = 15; cx.shadowColor = this.color;
      cx.fillRect(player.x, player.y, playerW, playerH);
      cx.shadowBlur = 0;
      obstacles.forEach(o => { cx.fillStyle = '#fff'; cx.fillRect(o.x, o.y, o.w, o.h); });
    },
    get score() { return Math.floor(dist); },
    get over() { return over; }
  };
};

// 9. Кликер
gameFactories.clicker = function (c, cx, audio) {
  let timeLeft = 10, clicks = 0, btn = { x: c.width / 2, y: c.height / 2, r: 0 };
  function resize() { btn = { x: c.width / 2, y: c.height / 2, r: Math.min(c.width, c.height) * 0.14 }; }
  resize();
  return {
    color: '#bc13fe', lowerBetter: false,
    resize,
    onTap(x, y) {
      if (timeLeft <= 0) return;
      if (Math.hypot(x - btn.x, y - btn.y) < btn.r) {
        clicks++;
        audio.playTone(550 + clicks * 12, 'square', 0.03);
        btn.r = 45 + Math.random() * 25;
        btn.x += (Math.random() - 0.5) * 50;
        btn.y += (Math.random() - 0.5) * 50;
        btn.x = Math.max(btn.r, Math.min(c.width - btn.r, btn.x));
        btn.y = Math.max(btn.r, Math.min(c.height - btn.r, btn.y));
      }
    },
    update(dt) {
      timeLeft -= dt;
      if (timeLeft <= 0) endGame();
    },
    draw() {
      drawText(cx, 'ВРЕМЯ: ' + Math.ceil(timeLeft), 20, 40, '#fff', 20, 'left');
      cx.fillStyle = this.color; cx.shadowBlur = 25; cx.shadowColor = this.color;
      cx.beginPath(); cx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2); cx.fill();
      cx.shadowBlur = 0;
      cx.fillStyle = '#050505'; cx.font = 'bold 22px Orbitron'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillText('ТАП', btn.x, btn.y + 6);
    },
    get score() { return clicks; },
    get over() { return timeLeft <= 0; }
  };
};

// 10. Пазл (Lights Out 3x3)
gameFactories.lights = function (c, cx, audio) {
  const N = 3;
  let grid = [], moves = 0, solved = false;
  function init() {
    grid = [];
    for (let i = 0; i < N * N; i++) grid.push(Math.random() > 0.65);
    moves = 0; solved = false;
    if (grid.every(v => !v)) grid[0] = true;
  }
  function toggle(x, y) { if (x >= 0 && x < N && y >= 0 && y < N) grid[y * N + x] = !grid[y * N + x]; }
  function tapCell(x, y) {
    toggle(x, y); toggle(x - 1, y); toggle(x + 1, y); toggle(x, y - 1); toggle(x, y + 1);
    moves++;
    if (grid.every(v => !v)) { solved = true; endGame(); }
  }
  init();
  return {
    color: '#e0e0ff', lowerBetter: true,
    onTap(x, y) {
      if (solved || paused) return;
      const ts = Math.min(c.width, c.height) / 3.6;
      const ox = c.width / 2 - ts * N / 2, oy = c.height / 2 - ts * N / 2;
      const col = Math.floor((x - ox) / ts), row = Math.floor((y - oy) / ts);
      tapCell(col, row);
    },
    draw() {
      const ts = Math.min(c.width, c.height) / 3.6;
      const ox = c.width / 2 - ts * N / 2, oy = c.height / 2 - ts * N / 2;
      grid.forEach((v, i) => {
        const x = ox + (i % N) * ts + 5, y = oy + Math.floor(i / N) * ts + 5;
        cx.fillStyle = v ? this.color : '#0f0f1a';
        cx.shadowBlur = v ? 18 : 0; cx.shadowColor = this.color;
        cx.fillRect(x, y, ts - 10, ts - 10);
        cx.shadowBlur = 0;
      });
    },
    get score() { return moves; },
    get over() { return solved; }
  };
};

// ==================== МЕТАДАННЫЕ ДЛЯ ХАБА ====================
const GAMES = [
  { id: 'snake', title: 'Змейка', icon: '🐍', color: '#00f2ff' },
  { id: 'reaction', title: 'Реакция', icon: '⚡', color: '#bc13fe' },
  { id: 'stack', title: 'Стэк', icon: '🧱', color: '#00f2ff' },
  { id: 'dodge', title: 'Уворот', icon: '💥', color: '#ff0055' },
  { id: 'memory', title: 'Память', icon: '🃏', color: '#bc13fe' },
  { id: 'aim', title: 'Цель', icon: '🎯', color: '#00f2ff' },
  { id: 'puzzle', title: 'Головоломка', icon: '🧩', color: '#e0e0ff' },
  { id: 'run', title: 'Бег', icon: '🏃', color: '#ff0055' },
  { id: 'clicker', title: 'Кликер', icon: '🖱️', color: '#bc13fe' },
  { id: 'lights', title: 'Пазл', icon: '💡', color: '#e0e0ff' }
];

function renderHub() {
  GAMES.forEach((g, i) => {
    const card = document.createElement('div');
    card.className = 'game-card';
    card.style.animationDelay = (i * 0.07) + 's';
    card.innerHTML = `<div class="card-icon" style="color:${g.color}">${g.icon}</div><div class="card-title">${g.title}</div>`;
    card.addEventListener('click', () => startGame(g.id));
    card.addEventListener('touchstart', () => { card.style.transform = 'scale(0.96)'; });
    card.addEventListener('touchend', () => { card.style.transform = ''; startGame(g.id); });
    gamesGrid.appendChild(card);
  });
}

// ==================== КНОПКИ UI ====================
btnPause.addEventListener('click', togglePause);
btnBack.addEventListener('click', showHub);
btnHub.addEventListener('click', showHub);
btnRestart.addEventListener('click', () => { overlay.classList.add('hidden'); if (currentId) startGame(currentId); });

btnShare.addEventListener('click', () => {
  if (!currentId) return;
  const text = `Я набрал ${score} очков в игре "${currentMeta.title}" в Игротеке: 10 неоновых игр!`;
  if (navigator.share) {
    navigator.share({ title: 'Игротека', text, url: window.location.href }).catch(() => {});
  } else {
    alert(text + '\n\nСкопируйте текст и отправьте друзьям.');
  }
});

btnSound.addEventListener('click', () => {
  Audio.enabled = !Audio.enabled;
  btnSound.textContent = 'Звук: ' + (Audio.enabled ? 'ВКЛ' : 'ВЫКЛ');
  btnSound.classList.toggle('neon-primary', Audio.enabled);
});

// ==================== СТАРТ ====================
resize();
renderHub();

// ==================== CSS-переменные подсветки курсора по цвету игры ====================
// Обновляется в анимации, если текущая игра имеет цвет
const origAnimate = animate;
animate = function (ts) {
  const result = origAnimate.call(this, ts);
  if (game && game.color) {
    document.documentElement.style.setProperty('--cursor-color', game.color);
    cursorEl.style.background = game.color;
    cursorEl.style.boxShadow = `0 0 20px ${game.color}`;
  }
  return result;
};
