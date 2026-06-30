(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const livesEl = document.getElementById('lives');
  const overlayEl = document.getElementById('overlay');
  const overlayTitleEl = document.getElementById('overlay-title');
  const restartBtn = document.getElementById('restart-btn');

  const CANVAS_WIDTH = canvas.width;
  const CANVAS_HEIGHT = canvas.height;
  const LEVEL_WIDTH = 3200;
  const GRAVITY = 0.6;
  const JUMP_FORCE = -12;
  const MOVE_SPEED = 4;
  const FRICTION = 0.8;
  const GROUND_Y = 360;

  const platforms = [
    { x: 0, y: GROUND_Y, width: LEVEL_WIDTH, height: 40 },
    { x: 300, y: 280, width: 120, height: 20 },
    { x: 550, y: 220, width: 100, height: 20 },
    { x: 800, y: 280, width: 150, height: 20 },
    { x: 1100, y: 240, width: 100, height: 20 },
    { x: 1400, y: 300, width: 200, height: 20 },
    { x: 1700, y: 220, width: 120, height: 20 },
    { x: 2000, y: 280, width: 150, height: 20 },
    { x: 2300, y: 240, width: 100, height: 20 },
    { x: 2600, y: 300, width: 200, height: 20 },
  ];

  // y座標は「地上を歩くだけ」「軽くジャンプ」「足場の上に乗る」のどれでも
  // 確実に当たり判定が重なる高さに合わせている（地上プレイヤーの頭はy=328、
  // 足場上に立った場合の頭は各足場のy-32になる）。
  const coinDefs = [
    // 地上を歩くだけで取れるコイン（ジャンプ不要）
    [150, 345], [950, 345], [1950, 345], [2950, 345],
    // 軽いジャンプで取れるコイン
    [450, 290], [1250, 290], [1550, 290], [2150, 290], [2500, 290],
    // 足場の上に乗ると取れるボーナスコイン
    [360, 264], [600, 204], [875, 264], [1500, 284],
    [1760, 204], [2075, 264], [2700, 284],
  ];

  function makeCoins() {
    return coinDefs.map(([x, y]) => ({ x, y, radius: 8, collected: false }));
  }

  function makeEnemies() {
    return [
      { x: 600, y: GROUND_Y - 32, width: 32, height: 32, vx: -1.2, min: 500, max: 750, alive: true },
      { x: 1200, y: GROUND_Y - 32, width: 32, height: 32, vx: -1.2, min: 1100, max: 1350, alive: true },
      { x: 1850, y: GROUND_Y - 32, width: 32, height: 32, vx: 1.2, min: 1750, max: 2000, alive: true },
      { x: 2450, y: GROUND_Y - 32, width: 32, height: 32, vx: -1.2, min: 2350, max: 2600, alive: true },
    ];
  }

  const goal = { x: LEVEL_WIDTH - 150, y: GROUND_Y - 100, width: 30, height: 100 };
  const PLAYER_START = { x: 50, y: GROUND_Y - 32 };

  function makePlayer() {
    return {
      x: PLAYER_START.x,
      y: PLAYER_START.y,
      width: 32,
      height: 32,
      vx: 0,
      vy: 0,
      onGround: false,
      facing: 1,
    };
  }

  let player = makePlayer();
  let enemies = makeEnemies();
  let coins = makeCoins();
  let camera = { x: 0 };
  let score = 0;
  let lives = 3;
  let gameState = 'playing'; // 'playing' | 'gameover' | 'win'

  const keys = {};
  const justPressed = {};

  window.addEventListener('keydown', (e) => {
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'ArrowUp') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  function bindTouchButton(id, code) {
    const btn = document.getElementById(id);
    const press = (e) => {
      e.preventDefault();
      if (!keys[code]) justPressed[code] = true;
      keys[code] = true;
    };
    const release = (e) => {
      e.preventDefault();
      keys[code] = false;
    };
    btn.addEventListener('touchstart', press, { passive: false });
    btn.addEventListener('touchend', release, { passive: false });
    btn.addEventListener('touchcancel', release, { passive: false });
    btn.addEventListener('mousedown', press);
    btn.addEventListener('mouseup', release);
    btn.addEventListener('mouseleave', release);
  }
  bindTouchButton('btn-left', 'ArrowLeft');
  bindTouchButton('btn-right', 'ArrowRight');
  bindTouchButton('btn-jump', 'ArrowUp');

  // 指/マウスがボタン外に流れてmouseup・touchendが個別ボタンに届かなかった場合の保険。
  // ウィンドウのフォーカスが外れた場合（タブ切り替え・通知など）も含めて、押しっぱなし状態を必ず解除する。
  function releaseAllControlKeys() {
    keys['ArrowLeft'] = false;
    keys['ArrowRight'] = false;
    keys['ArrowUp'] = false;
  }
  document.addEventListener('mouseup', releaseAllControlKeys);
  document.addEventListener('touchend', releaseAllControlKeys);
  document.addEventListener('touchcancel', releaseAllControlKeys);
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
  });

  restartBtn.addEventListener('click', resetGame);

  function aabbIntersect(a, b) {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  function moveAndCollide(entity, list) {
    entity.x += entity.vx;
    for (const p of list) {
      if (aabbIntersect(entity, p)) {
        if (entity.vx > 0) entity.x = p.x - entity.width;
        else if (entity.vx < 0) entity.x = p.x + p.width;
      }
    }
    entity.y += entity.vy;
    entity.onGround = false;
    for (const p of list) {
      if (aabbIntersect(entity, p)) {
        if (entity.vy > 0) {
          entity.y = p.y - entity.height;
          entity.vy = 0;
          entity.onGround = true;
        } else if (entity.vy < 0) {
          entity.y = p.y + p.height;
          entity.vy = 0;
        }
      }
    }
  }

  function respawnPlayer() {
    player.x = PLAYER_START.x;
    player.y = PLAYER_START.y;
    player.vx = 0;
    player.vy = 0;
  }

  function showOverlay(title) {
    overlayTitleEl.textContent = title;
    overlayEl.classList.remove('hidden');
  }

  function loseLife() {
    lives -= 1;
    if (lives <= 0) {
      gameState = 'gameover';
      showOverlay('ゲームオーバー');
    } else {
      respawnPlayer();
    }
  }

  function resetGame() {
    player = makePlayer();
    enemies = makeEnemies();
    coins = makeCoins();
    camera = { x: 0 };
    score = 0;
    lives = 3;
    gameState = 'playing';
    overlayEl.classList.add('hidden');
  }

  function update() {
    if (gameState !== 'playing') return;

    if (keys['ArrowLeft'] || keys['KeyA']) {
      player.vx = -MOVE_SPEED;
      player.facing = -1;
    } else if (keys['ArrowRight'] || keys['KeyD']) {
      player.vx = MOVE_SPEED;
      player.facing = 1;
    } else {
      player.vx *= FRICTION;
      if (Math.abs(player.vx) < 0.1) player.vx = 0;
    }

    const jumpKey = justPressed['ArrowUp'] || justPressed['Space'] || justPressed['KeyW'];
    if (jumpKey && player.onGround) {
      player.vy = JUMP_FORCE;
      player.onGround = false;
    }

    player.vy += GRAVITY;
    const prevBottom = player.y + player.height;
    moveAndCollide(player, platforms);

    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      enemy.x += enemy.vx;
      if (enemy.x < enemy.min || enemy.x + enemy.width > enemy.max) enemy.vx *= -1;

      if (aabbIntersect(player, enemy)) {
        const stomped = player.vy > 0 && prevBottom <= enemy.y + 10;
        if (stomped) {
          enemy.alive = false;
          player.vy = JUMP_FORCE * 0.6;
          score += 50;
        } else {
          loseLife();
        }
      }
    }

    for (const coin of coins) {
      if (coin.collected) continue;
      const coinBox = { x: coin.x - coin.radius, y: coin.y - coin.radius, width: coin.radius * 2, height: coin.radius * 2 };
      if (aabbIntersect(player, coinBox)) {
        coin.collected = true;
        score += 10;
      }
    }

    if (player.y > CANVAS_HEIGHT + 100) {
      loseLife();
    }

    if (gameState === 'playing' && aabbIntersect(player, goal)) {
      gameState = 'win';
      showOverlay('ステージクリア！');
    }

    camera.x = Math.max(0, Math.min(player.x - CANVAS_WIDTH / 2, LEVEL_WIDTH - CANVAS_WIDTH));

    scoreEl.textContent = `スコア: ${score}`;
    livesEl.textContent = `ライフ: ${Math.max(lives, 0)}`;

    for (const k in justPressed) delete justPressed[k];
  }

  function drawDog(x, y, facing) {
    ctx.save();
    ctx.translate(x + 16, y + 16);
    ctx.scale(facing, 1);
    ctx.fillStyle = '#b5651d';
    ctx.beginPath();
    ctx.ellipse(0, 4, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(10, -6, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a4513';
    ctx.beginPath();
    ctx.ellipse(6, -13, 4, 7, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#deb887';
    ctx.beginPath();
    ctx.ellipse(17, -3, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(21, -4, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, -8, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a4513';
    ctx.fillRect(-10, 10, 4, 8);
    ctx.fillRect(2, 10, 4, 8);
    ctx.strokeStyle = '#7a4513';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-13, 2);
    ctx.quadraticCurveTo(-20, -4, -16, -10);
    ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(enemy) {
    ctx.save();
    ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
    ctx.fillStyle = '#8b3a3a';
    ctx.beginPath();
    ctx.ellipse(0, 4, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(-5, -2, 2, 0, Math.PI * 2);
    ctx.arc(5, -2, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const skyGradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    skyGradient.addColorStop(0, '#7ec0ee');
    skyGradient.addColorStop(1, '#cdeffd');
    ctx.fillStyle = skyGradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 6; i++) {
      const cx = (i * 500 - camera.x * 0.3) % (LEVEL_WIDTH + 500);
      ctx.beginPath();
      ctx.ellipse(cx, 60 + (i % 3) * 20, 30, 16, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 25, 55 + (i % 3) * 20, 22, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(-camera.x, 0);

    for (const p of platforms) {
      ctx.fillStyle = p.height >= 40 ? '#5a8f3c' : '#8c5a2b';
      ctx.fillRect(p.x, p.y, p.width, p.height);
      ctx.fillStyle = '#6fae4a';
      ctx.fillRect(p.x, p.y, p.width, 6);
    }

    ctx.fillStyle = '#f4d03f';
    for (const coin of coins) {
      if (coin.collected) continue;
      ctx.beginPath();
      ctx.arc(coin.x, coin.y, coin.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const enemy of enemies) {
      if (enemy.alive) drawEnemy(enemy);
    }

    ctx.fillStyle = '#cccccc';
    ctx.fillRect(goal.x + goal.width / 2 - 2, goal.y, 4, goal.height);
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.moveTo(goal.x + goal.width / 2, goal.y);
    ctx.lineTo(goal.x + goal.width / 2 + 30, goal.y + 12);
    ctx.lineTo(goal.x + goal.width / 2, goal.y + 24);
    ctx.fill();

    drawDog(player.x, player.y, player.facing);

    ctx.restore();
  }

  function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
