// === НАСТРОЙКИ ===
// Когда зарегистрируешься в Adsgram, вставь свой blockId сюда (например, "1234"):
const ADSGRAM_BLOCK_ID = "";
// Имя твоего бота без @ для кнопки «Поделиться» (например, "my_dodge_bot"):
const BOT_USERNAME = "Playcartys_bot";

// === ИНИЦИАЛИЗАЦИЯ TELEGRAM ===
const tg = window.Telegram ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
  if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
}

function haptic(type) {
  if (!tg || !tg.HapticFeedback) return;
  if (type === "hit") tg.HapticFeedback.notificationOccurred("error");
  if (type === "coin") tg.HapticFeedback.impactOccurred("light");
  if (type === "revive") tg.HapticFeedback.notificationOccurred("success");
}

// === РЕКЛАМА (ADSGRAM + ДЕМО-РЕЖИМ) ===
let adController = null;
if (ADSGRAM_BLOCK_ID && window.Adsgram) {
  adController = window.Adsgram.init({ blockId: ADSGRAM_BLOCK_ID });
}

async function showRewardedAd() {
  // Боевой режим с Adsgram
  if (adController) {
    try {
      await adController.show();
      return true;
    } catch (err) {
      return false;
    }
  }
  // Демо-режим, пока не указан ADSGRAM_BLOCK_ID
  return new Promise((resolve) => {
    adStatusEl.textContent = "Демо-реклама (1.5 сек)...";
    setTimeout(() => {
      adStatusEl.textContent = "";
      resolve(true);
    }, 1500);
  });
}

// === DOM И CANVAS ===
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const finalScoreEl = document.getElementById("final-score");
const finalBestEl = document.getElementById("final-best");
const adStatusEl = document.getElementById("ad-status");

const startOverlay = document.getElementById("start-overlay");
const gameoverOverlay = document.getElementById("gameover-overlay");
const btnStart = document.getElementById("btn-start");
const btnRevive = document.getElementById("btn-revive");
const btnRestart = document.getElementById("btn-restart");
const btnShare = document.getElementById("btn-share");

let width = 0;
let height = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

// === СОСТОЯНИЕ ИГРЫ ===
const BEST_KEY = "neon_dodge_best";
let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);
bestEl.textContent = bestScore;

let running = false;
let score = 0;
let revivedThisRun = false;
let invulnerableUntil = 0;
let lastTime = 0;
let spawnTimer = 0;
let coinTimer = 0;

const player = {
  x: width / 2,
  y: height - 110,
  radius: 18,
  targetX: width / 2
};

let obstacles = [];
let coins = [];

// === УПРАВЛЕНИЕ (ПАЛЕЦ / МЫШЬ / КЛАВИАТУРА) ===
let isDragging = false;

function setTargetX(clientX) {
  player.targetX = Math.max(player.radius, Math.min(width - player.radius, clientX));
}

canvas.addEventListener("pointerdown", (e) => {
  isDragging = true;
  setTargetX(e.clientX);
});

window.addEventListener("pointermove", (e) => {
  if (isDragging) setTargetX(e.clientX);
});

window.addEventListener("pointerup", () => {
  isDragging = false;
});

window.addEventListener("keydown", (e) => {
  if (!running) return;
  if (e.key === "ArrowLeft") setTargetX(player.targetX - 36);
  if (e.key === "ArrowRight") setTargetX(player.targetX + 36);
});

// === ЛОГИКА ИГРЫ ===
function resetGame() {
  score = 0;
  revivedThisRun = false;
  invulnerableUntil = 0;
  obstacles = [];
  coins = [];
  spawnTimer = 0;
  coinTimer = 0;
  player.x = width / 2;
  player.targetX = width / 2;
  player.y = height - 110;
  scoreEl.textContent = "0";
}

function startGame() {
  resetGame();
  startOverlay.classList.add("hidden");
  gameoverOverlay.classList.add("hidden");
  running = true;
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function reviveGame() {
  revivedThisRun = true;
  // Убираем препятствия в нижней половине, чтобы не умереть мгновенно
  obstacles = obstacles.filter((o) => o.y < height * 0.5);
  invulnerableUntil = performance.now() + 2200;
  gameoverOverlay.classList.add("hidden");
  haptic("revive");
  running = true;
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function endGame() {
  running = false;
  haptic("hit");

  const finalVal = Math.floor(score);
  if (finalVal > bestScore) {
    bestScore = finalVal;
    localStorage.setItem(BEST_KEY, String(bestScore));
    bestEl.textContent = bestScore;
  }

  finalScoreEl.textContent = finalVal;
  finalBestEl.textContent = bestScore;
  adStatusEl.textContent = "";

  btnRevive.style.display = revivedThisRun ? "none" : "block";
  btnRevive.disabled = false;
  gameoverOverlay.classList.remove("hidden");
}

function spawnObstacle(difficulty) {
  const size = 28 + Math.random() * 28;
  obstacles.push({
    x: Math.random() * (width - size),
    y: -size,
    w: size,
    h: size,
    speed: 220 + difficulty * 18 + Math.random() * 80
  });
}

function spawnCoin(difficulty) {
  coins.push({
    x: 24 + Math.random() * (width - 48),
    y: -20,
    r: 12,
    speed: 190 + difficulty * 12
  });
}

function circleRectHit(cx, cy, cr, rx, ry, rw, rh) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < cr * cr;
}

function update(dt, now) {
  const difficulty = Math.min(20, score / 15);
  score += dt * 4;
  scoreEl.textContent = Math.floor(score);

  // Плавное следование за пальцем
  player.x += (player.targetX - player.x) * Math.min(1, dt * 16);
  player.y = height - 110;

  // Спавн препятствий
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnObstacle(difficulty);
    spawnTimer = Math.max(0.24, 0.72 - difficulty * 0.024);
  }

  // Спавн монет
  coinTimer -= dt;
  if (coinTimer <= 0) {
    spawnCoin(difficulty);
    coinTimer = 2.2 + Math.random() * 1.5;
  }

  const isInvulnerable = now < invulnerableUntil;

  // Обновляем препятствия
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const o = obstacles[i];
    o.y += o.speed * dt;
    if (o.y > height + 60) {
      obstacles.splice(i, 1);
      continue;
    }
    if (!isInvulnerable && circleRectHit(player.x, player.y, player.radius - 2, o.x, o.y, o.w, o.h)) {
      endGame();
      return;
    }
  }

  // Обновляем монеты
  for (let i = coins.length - 1; i >= 0; i--) {
    const c = coins[i];
    c.y += c.speed * dt;
    if (c.y > height + 40) {
      coins.splice(i, 1);
      continue;
    }
    const dx = player.x - c.x;
    const dy = player.y - c.y;
    if (dx * dx + dy * dy < (player.radius + c.r) ** 2) {
      score += 5;
      haptic("coin");
      coins.splice(i, 1);
    }
  }
}

function draw(now) {
  ctx.clearRect(0, 0, width, height);

  // Рисуем монеты
  ctx.fillStyle = "#facc15";
  for (const c of coins) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Рисуем препятствия
  ctx.fillStyle = "#ef4444";
  for (const o of obstacles) {
    ctx.beginPath();
    ctx.roundRect(o.x, o.y, o.w, o.h, 8);
    ctx.fill();
  }

  // Рисуем игрока (мигает, если активен щит после возрождения)
  const isInvulnerable = now < invulnerableUntil;
  if (!isInvulnerable || Math.floor(now / 100) % 2 === 0) {
    ctx.fillStyle = getComputedStyle(document.documentElement)
      .getPropertyValue("--accent").trim() || "#38bdf8";
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fill();

    if (isInvulnerable) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function loop(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt, now);
  if (running) {
    draw(now);
    requestAnimationFrame(loop);
  }
}

// === КНОПКИ ===
btnStart.addEventListener("click", startGame);
btnRestart.addEventListener("click", startGame);

btnRevive.addEventListener("click", async () => {
  btnRevive.disabled = true;
  const rewarded = await showRewardedAd();
  if (rewarded) {
    reviveGame();
  } else {
    adStatusEl.textContent = "Реклама не досмотрена или сейчас недоступна.";
    btnRevive.disabled = false;
  }
});

btnShare.addEventListener("click", () => {
  const val = Math.floor(score);
  const text = encodeURIComponent(`Я набрал ${val} очков в Neon Dodge! Сможешь побить?`);
  const url = encodeURIComponent(`https://t.me/${BOT_USERNAME}`);
  const shareUrl = `https://t.me/share/url?url=${url}&text=${text}`;
  if (tg && tg.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, "_blank");
  }
});
