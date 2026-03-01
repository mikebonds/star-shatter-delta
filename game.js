(function () {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const scale = 2;
  const W = canvas.width;
  const H = canvas.height;

  // Gunstar-style palette (Genesis-ish)
  const C = {
    bg: '#0f1520',
    bg2: '#1a2540',
    player: '#e8c84a',
    playerDark: '#c49a20',
    bullet: '#ff6b35',
    bulletGlow: '#ffaa66',
    enemy: '#e83a5c',
    enemyDark: '#a02040',
    explosion: '#ffaa00',
    explosion2: '#ff4400',
    star: '#88aacc',
    hud: '#e8c84a',
    playerOverheat: '#e83a5c',
    playerOverheatDark: '#a02040',
  };

  const HIGH_SCORES_KEY = 'gunstarHighScores';
  const MAX_HIGH_SCORES = 10;

  let score = 0,
    lives = 3,
    wave = 1;
  let gameOver = false;
  let gameStarted = false;
  let lastScoreSaved = false;
  let newHighScoreRank = 0;
  let pendingHighScore = false;
  let pendingScore = 0;

  function getHighScores() {
    try {
      const raw = localStorage.getItem(HIGH_SCORES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveHighScore(name, pts) {
    const nameTrim = (name || 'PLAYER').trim().toUpperCase().slice(0, 12) || 'PLAYER';
    const list = getHighScores();
    list.push({ name: nameTrim, score: pts });
    list.sort((a, b) => b.score - a.score);
    const top = list.slice(0, MAX_HIGH_SCORES);
    localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify(top));
    const idx = top.findIndex((entry) => entry.name === nameTrim && entry.score === pts);
    return idx >= 0 ? idx + 1 : 0;
  }

  function getWouldBeHighScoreRank(pts) {
    const list = getHighScores();
    list.push({ name: '__pending__', score: pts });
    list.sort((a, b) => b.score - a.score);
    const top = list.slice(0, MAX_HIGH_SCORES);
    const idx = top.findIndex((e) => e.name === '__pending__');
    return idx >= 0 ? idx + 1 : 0;
  }

  function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function renderHighScores() {
    const list = getHighScores();
    const ol = document.getElementById('highScoreList');
    ol.innerHTML = list.length
      ? list
          .map(
            (entry) =>
              `<li><span class="hs-name">${escapeHtml(entry.name)}</span><span class="hs-score">${entry.score}</span></li>`
          )
          .join('')
      : '<li style="color:#6b7a99">NO SCORES YET</li>';
  }

  renderHighScores();

  let audioContext = null;
  function getAudioContext() {
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    return audioContext;
  }

  function playShootSound() {
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.06);
    } catch (_) {}
  }

  const MUSIC_KEY = 'gunstarMusic';
  const BPM = 128;
  const STEP_MS = (60 * 1000) / BPM / 4;
  const BASS_FREQS = [110, 110, 82.5, 82.5, 87.3, 87.3, 98, 98, 110, 110, 82.5, 82.5, 87.3, 87.3, 82.5, 82.5];
  const LEAD_FREQS = [220, 261.6, 329.6, 440, 261.6, 329.6, 392, 329.6, 220, 261.6, 329.6, 392, 440, 392, 329.6, 261.6];

  let musicOn = false;
  let musicInterval = null;

  function playMusicNote(ctx, freq, gainVal, duration, type) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.connect(g);
    g.connect(ctx.destination);
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(gainVal, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  }

  function musicStep() {
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') return;
      const step = Math.floor(Date.now() / STEP_MS) % 16;
      playMusicNote(ctx, BASS_FREQS[step], 0.14, 0.1, 'square');
      playMusicNote(ctx, LEAD_FREQS[step], 0.055, 0.07, 'square');
      if (step % 8 === 0) playMusicNote(ctx, 55, 0.2, 0.05, 'sine');
    } catch (_) {}
  }

  function startMusic() {
    if (musicInterval) return;
    getAudioContext().resume();
    musicInterval = setInterval(musicStep, STEP_MS);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  function toggleMusic() {
    musicOn = !musicOn;
    try {
      localStorage.setItem(MUSIC_KEY, musicOn ? '1' : '0');
    } catch (_) {}
    const stateEl = document.getElementById('musicState');
    const toggleEl = document.getElementById('musicToggle');
    if (stateEl) stateEl.textContent = musicOn ? 'ON' : 'OFF';
    if (toggleEl) toggleEl.classList.toggle('on', musicOn);
    if (musicOn) startMusic();
    else stopMusic();
  }

  (function initMusicPref() {
    try {
      musicOn = localStorage.getItem(MUSIC_KEY) === '1';
    } catch (_) {}
    const stateEl = document.getElementById('musicState');
    const toggleEl = document.getElementById('musicToggle');
    if (stateEl) stateEl.textContent = musicOn ? 'ON' : 'OFF';
    if (toggleEl) {
      toggleEl.classList.toggle('on', musicOn);
      toggleEl.addEventListener('click', toggleMusic);
    }
    if (musicOn) startMusic();
  })();

  const keys = {};
  document.addEventListener('keydown', (e) => {
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'Space'
    )
      e.preventDefault();
    keys[e.code] = true;
    if (!gameStarted && e.code === 'Space') {
      gameStarted = true;
      getAudioContext().resume();
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && overheated) {
      spaceReleasedAfterOverheat = true;
      overheatCooldownRemaining = OVERHEAT_COOLDOWN;
    }
    keys[e.code] = false;
  });

  const player = {
    x: 48,
    y: H / 2 - 8,
    w: 16,
    h: 16,
    speed: 2.5,
    fireCooldown: 0,
    fireRate: 8,
  };

  const FIRE_HOLD_MAX = 3;
  const OVERHEAT_COOLDOWN = 2;
  let fireHoldTime = 0;
  let overheated = false;
  let spaceReleasedAfterOverheat = false;
  let overheatCooldownRemaining = 0;
  let lastFrameTime = 0;

  let bullets = [];
  let enemies = [];
  let particles = [];
  let stars = [];
  let bgOffset = 0;

  for (let i = 0; i < 60; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.5 + 0.5 });

  function spawnEnemies() {
    const count = 3 + wave;
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        if (gameOver) return;
        enemies.push({
          x: W + 20 + Math.random() * 40,
          y: 24 + Math.random() * (H - 48),
          w: 14,
          h: 14,
          vx: -1.2 - wave * 0.15,
          vy: (Math.random() - 0.5) * 1.5,
          hp: 1,
          flash: 0,
        });
      }, i * 400);
    }
  }

  function hitEnemy(e, b) {
    e.hp--;
    e.flash = 6;
    for (let i = 0; i < 8; i++) {
      particles.push({
        x: b.x,
        y: b.y,
        vx: (Math.random() - 0.5) * 4,
        vy: (Math.random() - 0.5) * 4,
        life: 20,
        c: C.explosion,
        size: 3,
      });
    }
    score += 100;
    if (e.hp <= 0) {
      for (let i = 0; i < 16; i++) {
        particles.push({
          x: e.x + e.w / 2,
          y: e.y + e.h / 2,
          vx: (Math.random() - 0.5) * 6,
          vy: (Math.random() - 0.5) * 6,
          life: 25,
          c: i % 2 ? C.explosion : C.explosion2,
          size: 4,
        });
      }
      score += 150;
    }
  }

  function hitPlayer() {
    lives--;
    for (let i = 0; i < 30; i++) {
      particles.push({
        x: player.x + player.w / 2,
        y: player.y + player.h / 2,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8,
        life: 30,
        c: C.bullet,
        size: 4,
      });
    }
    document.getElementById('lives').textContent = lives;
    if (lives <= 0) {
      gameOver = true;
      stopMusic();
      if (!lastScoreSaved) {
        const rank = getWouldBeHighScoreRank(score);
        if (rank > 0) {
          pendingHighScore = true;
          pendingScore = score;
          newHighScoreRank = rank;
        } else {
          saveHighScore('PLAYER', score);
          lastScoreSaved = true;
          renderHighScores();
        }
      }
    } else {
      player.x = 48;
      player.y = H / 2 - 8;
      player.fireCooldown = 0;
      overheated = false;
      fireHoldTime = 0;
      spaceReleasedAfterOverheat = false;
      overheatCooldownRemaining = 0;
      enemies = [];
      bullets = [];
    }
  }

  function update() {
    if (gameOver) return;
    if (!gameStarted) {
      document.getElementById('score').textContent = score;
      return;
    }

    const now = performance.now();
    const dt = lastFrameTime ? (now - lastFrameTime) / 1000 : 0;
    lastFrameTime = now;

    if (overheated && spaceReleasedAfterOverheat) {
      overheatCooldownRemaining -= dt;
      if (overheatCooldownRemaining <= 0) {
        overheated = false;
        spaceReleasedAfterOverheat = false;
        fireHoldTime = 0;
      }
    } else if (!overheated) {
      if (keys['Space']) {
        fireHoldTime += dt;
        if (fireHoldTime >= FIRE_HOLD_MAX) overheated = true;
      } else {
        fireHoldTime = 0;
      }
    }

    bgOffset = (bgOffset + 0.5) % 32;

    if (keys['ArrowLeft'] || keys['KeyA']) player.x = Math.max(8, player.x - player.speed);
    if (keys['ArrowRight'] || keys['KeyD']) player.x = Math.min(W - player.w - 8, player.x + player.speed);
    if (keys['ArrowUp'] || keys['KeyW']) player.y = Math.max(8, player.y - player.speed);
    if (keys['ArrowDown'] || keys['KeyS']) player.y = Math.min(H - player.h - 8, player.y + player.speed);

    if (player.fireCooldown > 0) player.fireCooldown--;
    if (!overheated && keys['Space'] && player.fireCooldown <= 0 && fireHoldTime < FIRE_HOLD_MAX) {
      player.fireCooldown = player.fireRate;
      playShootSound();
      bullets.push({
        x: player.x + player.w,
        y: player.y + player.h / 2 - 2,
        w: 10,
        h: 4,
        vx: 7,
        vy: 0,
      });
    }

    bullets.forEach((b, i) => {
      b.x += b.vx;
      if (b.x > W) {
        bullets.splice(i, 1);
        return;
      }
      enemies.forEach((e) => {
        if (e.x < b.x + b.w && e.x + e.w > b.x && e.y < b.y + b.h && e.y + e.h > b.y) {
          hitEnemy(e, b);
          bullets.splice(i, 1);
        }
      });
    });
    bullets = bullets.filter((b) => b.x <= W + 20);

    enemies.forEach((e, i) => {
      e.x += e.vx;
      e.y += e.vy;
      e.vy *= 0.98;
      if (e.y < 16 || e.y > H - 30) e.vy *= -1;
      if (e.flash > 0) e.flash--;
      if (e.x + e.w < 0 || e.hp <= 0) enemies.splice(i, 1);
      if (e.x < player.x + player.w && e.x + e.w > player.x && e.y < player.y + player.h && e.y + e.h > player.y) {
        hitPlayer();
        enemies.splice(i, 1);
      }
    });

    if (enemies.length === 0 && gameStarted) {
      wave++;
      document.getElementById('wave').textContent = wave;
      spawnEnemies();
    }

    particles.forEach((p, i) => {
      p.x += p.vx;
      p.y += p.vy;
      p.life--;
      if (p.life <= 0) particles.splice(i, 1);
    });
    particles = particles.filter((p) => p.life > 0);

    document.getElementById('score').textContent = score;
  }

  function drawPixelSprite(x, y, w, h, color, darkColor) {
    const px = 2;
    ctx.fillStyle = darkColor;
    ctx.fillRect(x + px, y + px, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w - px, h - px);
  }

  function draw() {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = C.bg2;
      ctx.fillRect(((i * 32 - bgOffset) % (W + 32)) - 16, 0, 24, H);
    }

    ctx.fillStyle = C.star;
    stars.forEach((s) => {
      const sx = (s.x - bgOffset * 0.3 + W) % W;
      ctx.globalAlpha = 0.4 + Math.sin(Date.now() * 0.002 + s.x) * 0.2;
      ctx.fillRect(sx, s.y, s.s, s.s);
    });
    ctx.globalAlpha = 1;

    enemies.forEach((e) => {
      const col = e.flash > 0 ? '#fff' : C.enemy;
      const dark = e.flash > 0 ? '#ccc' : C.enemyDark;
      drawPixelSprite(e.x, e.y, e.w, e.h, col, dark);
      ctx.fillStyle = C.enemyDark;
      ctx.fillRect(e.x + 4, e.y + 2, 4, 4);
    });

    bullets.forEach((b) => {
      ctx.fillStyle = C.bulletGlow;
      ctx.fillRect(b.x + 2, b.y, b.w, b.h);
      ctx.fillStyle = C.bullet;
      ctx.fillRect(b.x, b.y, b.w - 2, b.h - 2);
    });

    const playerCol = overheated ? C.playerOverheat : C.player;
    const playerDarkCol = overheated ? C.playerOverheatDark : C.playerDark;
    const px = 2;
    const x = player.x,
      y = player.y,
      w = player.w,
      h = player.h;
    // Dark outline / shadow (pixel style)
    ctx.fillStyle = playerDarkCol;
    ctx.beginPath();
    ctx.moveTo(x + w + px, y + h / 2 + px);
    ctx.lineTo(x + px, y + px);
    ctx.lineTo(x + px, y + h + px);
    ctx.closePath();
    ctx.fill();
    // Main triangle (nose right)
    ctx.fillStyle = playerCol;
    ctx.beginPath();
    ctx.moveTo(x + w, y + h / 2);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill();
    // Cockpit accent (small triangle near nose)
    ctx.fillStyle = playerDarkCol;
    ctx.beginPath();
    ctx.moveTo(x + w - 2, y + h / 2);
    ctx.lineTo(x + 4, y + h / 2 - 3);
    ctx.lineTo(x + 4, y + h / 2 + 3);
    ctx.closePath();
    ctx.fill();

    particles.forEach((p) => {
      ctx.globalAlpha = p.life / 25;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    });
    ctx.globalAlpha = 1;

    if (!gameStarted) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = C.hud;
      ctx.font = '8px "Press Start 2P"';
      ctx.textAlign = 'center';
      ctx.fillText('PRESS SPACE TO START', W / 2, H / 2 - 2);
      ctx.textAlign = 'left';
    }

    if (gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(0, 0, W, H);
      const overlay = document.getElementById('gameOverOverlay');
      if (pendingHighScore && overlay) {
        overlay.style.display = 'flex';
        const rankEl = document.getElementById('overlayRank');
        const inputEl = document.getElementById('highScoreNameInput');
        if (rankEl) rankEl.textContent = newHighScoreRank;
        const scoreEl = document.getElementById('overlayScore');
        if (scoreEl) scoreEl.textContent = score;
        if (inputEl && !overlay.dataset.focused) {
          overlay.dataset.focused = '1';
          inputEl.value = '';
          inputEl.focus();
        }
      } else {
        if (overlay) overlay.style.display = 'none';
        ctx.fillStyle = C.enemy;
        ctx.font = '10px "Press Start 2P"';
        ctx.textAlign = 'center';
        ctx.fillText('GAME OVER', W / 2, H / 2 - 24);
        if (newHighScoreRank > 0) {
          ctx.fillStyle = C.bullet;
          ctx.font = '8px "Press Start 2P"';
          ctx.fillText('HIGH SCORE #' + newHighScoreRank + '!', W / 2, H / 2 - 8);
        }
        ctx.fillStyle = C.hud;
        ctx.font = '8px "Press Start 2P"';
        ctx.fillText('SCORE: ' + score, W / 2, H / 2 + 8);
        ctx.fillText('RELOAD TO RETRY', W / 2, H / 2 + 26);
        ctx.textAlign = 'left';
      }
    }
  }

  function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
  }

  const overlayInput = document.getElementById('highScoreNameInput');
  if (overlayInput) {
    overlayInput.addEventListener('keydown', function (e) {
      if (e.code === 'Enter' && pendingHighScore) {
        const name = (e.target.value || '').trim();
        saveHighScore(name || 'PLAYER', pendingScore);
        renderHighScores();
        lastScoreSaved = true;
        pendingHighScore = false;
        const ov = document.getElementById('gameOverOverlay');
        if (ov) {
          ov.style.display = 'none';
          delete ov.dataset.focused;
        }
        e.target.value = '';
      }
    });
  }

  loop();
})();
