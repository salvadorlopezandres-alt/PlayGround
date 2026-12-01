(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = {
    intro: $('introOverlay'), pause: $('pauseOverlay'), over: $('gameoverOverlay'),
    start: $('startBtn'), pauseBtn: $('pauseBtn'), resume: $('resumeBtn'), restart: $('restartBtn'), again: $('againBtn'),
    wave: $('waveValue'), waveCaption: $('waveCaption'), score: $('scoreValue'), ammo: $('ammoValue'), health: $('healthValue'),
    healthBar: $('healthBar'), progress: $('waveProgress'), zone: $('zoneName'), toast: $('toast'), final: $('finalStats'),
    hint: $('hintText'), stickZone: $('stickZone'), knob: $('stickKnob'), fire: $('fireBtn'), reload: $('reloadBtn')
  };
  const W = 2500, H = 1600;
  const player = { x: 440, y: 825, r: 16, speed: 205, hp: 100, ammo: 12, reserve: 60, score: 0, facing: 0, cooldown: 0, reload: 0, hurt: 0, kills: 0 };
  let vw = 0, vh = 0, dpr = 1, active = false, paused = false, ended = false;
  let wave = 1, waveQuota = 6, spawned = 0, waveKills = 0, spawnTimer = 1.4, restTimer = 0, time = 0, shake = 0;
  let zombies = [], shots = [], drops = [], keys = {}, moveInput = { x: 0, y: 0 }, firing = false, pointerId = null, stickId = null;
  let toastTimer = 0, damageFlash = 0;
  const buildings = [
    { x: 190, y: 300, w: 240, h: 170, type: 'store' }, { x: 570, y: 270, w: 220, h: 170, type: 'shed' },
    { x: 1160, y: 270, w: 265, h: 210, type: 'house' }, { x: 1570, y: 300, w: 245, h: 180, type: 'store' },
    { x: 1900, y: 280, w: 300, h: 215, type: 'house' }, { x: 245, y: 1110, w: 300, h: 210, type: 'house' },
    { x: 720, y: 1150, w: 230, h: 175, type: 'shed' }, { x: 1215, y: 1110, w: 300, h: 220, type: 'store' },
    { x: 1740, y: 1130, w: 250, h: 195, type: 'house' }, { x: 2160, y: 1050, w: 245, h: 260, type: 'shed' }
  ];
  const trees = [];
  let seed = 19842;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 145; i++) {
    const x = 70 + rand() * (W - 140), y = 90 + rand() * (H - 180);
    if (buildings.some(b => x > b.x - 45 && x < b.x + b.w + 45 && y > b.y - 45 && y < b.y + b.h + 45)) continue;
    if (Math.abs(y - 800) < 70 || Math.abs(x - 1260) < 70) continue;
    trees.push({ x, y, r: 10 + rand() * 12, tone: rand() });
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function resize() {
    const rect = canvas.getBoundingClientRect();
    vw = rect.width; vh = rect.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize); resize();
  function toast(text, duration = 1800) { ui.toast.textContent = text; ui.toast.classList.add('show'); toastTimer = duration; }
  function updateHud() {
    ui.wave.textContent = String(wave).padStart(2, '0');
    ui.score.textContent = String(player.score).padStart(6, '0');
    ui.ammo.innerHTML = `${player.ammo} <small>/ ${player.reserve}</small>`;
    ui.health.textContent = Math.ceil(player.hp);
    ui.healthBar.style.width = `${player.hp}%`;
    ui.healthBar.style.background = player.hp < 35 ? '#dd5548' : '';
    ui.progress.style.width = `${waveQuota ? waveKills / waveQuota * 100 : 0}%`;
    ui.waveCaption.textContent = restTimer > 0 ? 'ZONA SEGURA' : spawned >= waveQuota ? 'LIMPIA LA ZONA' : 'SOBREVIVE';
    ui.zone.textContent = player.x < 820 ? 'LA PARADA' : player.x < 1640 ? 'EL ASERRADERO' : 'EL PUEBLO';
  }
  function reset() {
    Object.assign(player, { x: 440, y: 825, hp: 100, ammo: 12, reserve: 60, score: 0, facing: 0, cooldown: 0, reload: 0, hurt: 0, kills: 0 });
    zombies = []; shots = []; drops = []; wave = 1; waveQuota = 6; spawned = 0; waveKills = 0; spawnTimer = 1.3; restTimer = 0; time = 0; shake = 0; damageFlash = 0;
    active = true; paused = false; ended = false; ui.intro.classList.add('hidden'); ui.pause.classList.add('hidden'); ui.over.classList.add('hidden');
    toast('OLEADA 1 — NO DEJES QUE TE ALCANCEN'); updateHud();
  }
  ui.start.addEventListener('click', reset); ui.again.addEventListener('click', reset); ui.restart.addEventListener('click', reset);
  function pauseGame() { if (!active || ended) return; paused = !paused; ui.pause.classList.toggle('hidden', !paused); }
  ui.pauseBtn.addEventListener('click', pauseGame); ui.resume.addEventListener('click', pauseGame);
  function gameOver() { active = false; ended = true; ui.final.textContent = `Oleada ${wave} · ${player.kills} infectados neutralizados · ${String(player.score).padStart(6, '0')} puntos`; ui.over.classList.remove('hidden'); }
  function startReload() {
    if (!active || paused || ended || player.reload > 0 || player.ammo >= 12 || player.reserve <= 0) return;
    player.reload = 1.15; ui.hint.textContent = 'RECARGANDO…';
  }
  ui.reload.addEventListener('pointerdown', e => { e.preventDefault(); startReload(); });
  function setFire(on) { firing = on; }
  ui.fire.addEventListener('pointerdown', e => { e.preventDefault(); ui.fire.setPointerCapture(e.pointerId); setFire(true); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => ui.fire.addEventListener(ev, e => { e.preventDefault(); setFire(false); }));
  ui.stickZone.addEventListener('pointerdown', e => { e.preventDefault(); stickId = e.pointerId; ui.stickZone.setPointerCapture(stickId); updateStick(e); });
  ui.stickZone.addEventListener('pointermove', e => { if (e.pointerId === stickId) updateStick(e); });
  function updateStick(e) {
    const rect = ui.stickZone.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + 52;
    const dx = e.clientX - cx, dy = e.clientY - cy, max = 31, len = Math.hypot(dx, dy), scale = len > max ? max / len : 1;
    const x = dx * scale, y = dy * scale;
    ui.knob.style.transform = `translate(${x}px,${y}px)`;
    moveInput.x = x / max; moveInput.y = y / max;
  }
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => ui.stickZone.addEventListener(ev, e => {
    if (e.pointerId === stickId) { stickId = null; moveInput.x = 0; moveInput.y = 0; ui.knob.style.transform = ''; }
  }));
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { pointerId = e.pointerId; setFire(true); } });
  window.addEventListener('pointerup', e => { if (e.pointerId === pointerId) { pointerId = null; setFire(false); } });
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(); keys[k] = true;
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (k === 'r') startReload(); if (k === 'escape' || k === 'p') pauseGame();
    if (k === ' ' && active && !paused) setFire(true);
  });
  window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === ' ') setFire(false); });
  window.addEventListener('blur', () => { keys = {}; setFire(false); });
  function blocked(x, y, radius) {
    for (const b of buildings) {
      const px = clamp(x, b.x, b.x + b.w), py = clamp(y, b.y, b.y + b.h);
      if ((x - px) ** 2 + (y - py) ** 2 < radius ** 2) return true;
    }
    return false;
  }
  function moveEntity(entity, dx, dy, radius) {
    let nx = clamp(entity.x + dx, radius, W - radius), ny = clamp(entity.y + dy, radius, H - radius);
    if (!blocked(nx, entity.y, radius)) entity.x = nx;
    if (!blocked(entity.x, ny, radius)) entity.y = ny;
  }
  function spawnZombie() {
    const angle = rand() * Math.PI * 2, radius = Math.max(vw, vh) * .68 + 80;
    let x = clamp(player.x + Math.cos(angle) * radius, 35, W - 35), y = clamp(player.y + Math.sin(angle) * radius, 35, H - 35);
    for (let i = 0; i < 8 && blocked(x, y, 21); i++) { x = clamp(x + (rand() - .5) * 180, 35, W - 35); y = clamp(y + (rand() - .5) * 180, 35, H - 35); }
    const tough = wave >= 4 && rand() < .28;
    zombies.push({ x, y, r: tough ? 20 : 16, hp: tough ? 2 : 1, maxHp: tough ? 2 : 1, speed: (40 + Math.min(wave * 2.4, 33)) * (tough ? .78 : 1), hit: 0, phase: rand() * 8, tough });
    spawned++;
  }
  function nearestZombie(maxRange = 650) {
    let found = null, best = maxRange;
    for (const z of zombies) { const d = dist(player, z); if (d < best) { found = z; best = d; } }
    return found;
  }
  function shoot() {
    if (player.ammo <= 0) { startReload(); return; }
    const target = nearestZombie();
    let angle = player.facing;
    if (target) angle = Math.atan2(target.y - player.y, target.x - player.x);
    player.facing = angle; player.ammo--; player.cooldown = .24;
    const hit = target && dist(player, target) < 650;
    shots.push({ x: player.x + Math.cos(angle) * 23, y: player.y + Math.sin(angle) * 23, angle, life: .11, hit: !!hit });
    if (hit) {
      target.hp--; target.hit = .12;
      if (target.hp <= 0) {
        zombies.splice(zombies.indexOf(target), 1); waveKills++; player.kills++; player.score += target.tough ? 150 : 100;
        if (rand() < .14) drops.push({ x: target.x, y: target.y, type: rand() < .65 ? 'ammo' : 'med', life: 15, bob: rand() * 5 });
        if (waveKills === waveQuota && spawned >= waveQuota) finishWave();
      }
    }
    if (player.ammo === 0 && player.reserve > 0) ui.hint.textContent = 'SIN MUNICIÓN · PULSA R';
  }
  function finishWave() {
    restTimer = 3.8; toast(`OLEADA ${wave} SUPERADA — RESPIRA`, 2500); player.score += 250;
  }
  function beginWave() {
    wave++; waveQuota = 6 + wave * 3; spawned = 0; waveKills = 0; spawnTimer = .8; restTimer = 0;
    toast(`OLEADA ${wave} — AHÍ VIENEN`, 1800);
  }
  function update(dt) {
    if (toastTimer > 0) { toastTimer -= dt * 1000; if (toastTimer <= 0) ui.toast.classList.remove('show'); }
    if (!active || paused || ended) return;
    time += dt; player.cooldown = Math.max(0, player.cooldown - dt); player.hurt = Math.max(0, player.hurt - dt); damageFlash = Math.max(0, damageFlash - dt * 2.5); shake = Math.max(0, shake - dt * 19);
    let mx = moveInput.x, my = moveInput.y;
    if (keys.w || keys.arrowup) my -= 1; if (keys.s || keys.arrowdown) my += 1; if (keys.a || keys.arrowleft) mx -= 1; if (keys.d || keys.arrowright) mx += 1;
    const mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
    if (mag > .08) { player.facing = Math.atan2(my, mx); moveEntity(player, mx * player.speed * dt, my * player.speed * dt, player.r); }
    if (firing && player.cooldown <= 0 && player.reload <= 0) shoot();
    if (player.reload > 0) { player.reload -= dt; if (player.reload <= 0) { const n = Math.min(12 - player.ammo, player.reserve); player.ammo += n; player.reserve -= n; ui.hint.textContent = 'MANTÉN PULSADO PARA DISPARAR'; } }
    if (restTimer > 0) { restTimer -= dt; if (restTimer <= 0) beginWave(); }
    else if (spawned < waveQuota) { spawnTimer -= dt; if (spawnTimer <= 0 && zombies.length < 13) { spawnZombie(); spawnTimer = Math.max(.38, 1.25 - wave * .035) + rand() * .45; } }
    for (const z of zombies) {
      z.phase += dt * 6; z.hit = Math.max(0, z.hit - dt);
      const dx = player.x - z.x, dy = player.y - z.y, d = Math.max(1, Math.hypot(dx, dy));
      if (d > z.r + player.r + 2) moveEntity(z, dx / d * z.speed * dt, dy / d * z.speed * dt, z.r);
      else if (player.hurt <= 0) { player.hp -= 12; player.hurt = .85; damageFlash = .7; shake = 5; toast('TE HAN ALCANZADO', 700); if (player.hp <= 0) { player.hp = 0; updateHud(); gameOver(); } }
    }
    for (const s of shots) s.life -= dt; shots = shots.filter(s => s.life > 0);
    for (const d of drops) d.life -= dt;
    for (let i = drops.length - 1; i >= 0; i--) if (dist(player, drops[i]) < 30) {
      const d = drops[i];
      if (d.type === 'ammo') { player.reserve = Math.min(120, player.reserve + 18); toast('MUNICIÓN +18'); }
      else { player.hp = Math.min(100, player.hp + 30); toast('BOTIQUÍN +30'); }
      player.score += 50; drops.splice(i, 1);
    }
    drops = drops.filter(d => d.life > 0); updateHud();
  }
  function drawGround(camX, camY) {
    ctx.fillStyle = '#363b2c'; ctx.fillRect(0, 0, W, H);
    // Dry grass patches and scattered stones add texture without image assets.
    for (let i = 0; i < 330; i++) {
      const x = ((i * 197 + 51) % W), y = ((i * 313 + 89) % H);
      ctx.fillStyle = i % 3 ? 'rgba(177,153,95,.055)' : 'rgba(14,24,17,.11)';
      ctx.beginPath(); ctx.ellipse(x, y, 11 + i % 12, 3 + i % 4, (i % 7) * .3, 0, Math.PI * 2); ctx.fill();
    }
    // Route and the crossing road.
    ctx.fillStyle = '#292d25'; ctx.fillRect(0, 745, W, 115); ctx.fillRect(1200, 0, 120, H);
    ctx.fillStyle = '#494638'; ctx.fillRect(0, 748, W, 4); ctx.fillRect(0, 854, W, 4); ctx.fillRect(1203, 0, 4, H); ctx.fillRect(1314, 0, 4, H);
    ctx.setLineDash([25, 30]); ctx.strokeStyle = 'rgba(204,186,133,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 802); ctx.lineTo(W, 802); ctx.moveTo(1260, 0); ctx.lineTo(1260, H); ctx.stroke(); ctx.setLineDash([]);
    // District markers and faded roadside paint.
    ctx.fillStyle = 'rgba(219,201,158,.17)'; ctx.font = '800 12px "DM Sans"'; ctx.fillText('RUTA 09', 60, 724); ctx.fillText('RUTA 09', 890, 724); ctx.fillText('VÍA AL PUEBLO  →', 1338, 831);
    for (const t of trees) {
      ctx.fillStyle = 'rgba(9,14,10,.3)'; ctx.beginPath(); ctx.ellipse(t.x + 5, t.y + 10, t.r * 1.15, t.r * .65, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.tone > .5 ? '#303d2d' : '#28372b'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(128,144,99,.13)'; ctx.beginPath(); ctx.arc(t.x - t.r * .25, t.y - t.r * .3, t.r * .55, 0, Math.PI * 2); ctx.fill();
    }
    for (const b of buildings) drawBuilding(b);
    drawBus();
  }
  function drawBuilding(b) {
    ctx.fillStyle = 'rgba(7,11,8,.35)'; ctx.fillRect(b.x + 10, b.y + 12, b.w, b.h);
    ctx.fillStyle = b.type === 'house' ? '#55513e' : b.type === 'store' ? '#49493c' : '#444536'; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = 'rgba(186,163,111,.15)'; ctx.fillRect(b.x + 8, b.y + 8, b.w - 16, 5);
    ctx.strokeStyle = 'rgba(17,21,15,.8)'; ctx.lineWidth = 4; ctx.strokeRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6);
    // Roof patches, windows, and a single readable doorway.
    ctx.fillStyle = '#393b30'; ctx.fillRect(b.x + 16, b.y + 17, b.w - 32, b.h - 34);
    ctx.fillStyle = 'rgba(142,129,91,.18)'; ctx.fillRect(b.x + 22, b.y + 24, b.w * .38, 18);
    ctx.fillStyle = '#252b25'; ctx.fillRect(b.x + b.w * .2, b.y + b.h * .57, 34, 26); ctx.fillRect(b.x + b.w * .68, b.y + b.h * .57, 34, 26);
    ctx.fillStyle = '#171d18'; ctx.fillRect(b.x + b.w * .45, b.y + b.h - 48, 30, 48);
    ctx.fillStyle = 'rgba(206,176,107,.35)'; ctx.fillRect(b.x + b.w * .45 + 4, b.y + b.h - 43, 2, 36);
    if (b.type === 'store') { ctx.fillStyle = '#88764c'; ctx.fillRect(b.x + b.w * .18, b.y + b.h * .3, b.w * .64, 13); ctx.fillStyle = '#d1bc7d'; ctx.font = '800 9px "DM Sans"'; ctx.fillText('ABARROTES', b.x + b.w * .23, b.y + b.h * .3 + 10); }
  }
  function drawBus() {
    const x = 405, y = 900;
    ctx.fillStyle = 'rgba(8,12,8,.36)'; ctx.beginPath(); ctx.ellipse(x + 78, y + 15, 103, 27, -.08, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(-.07);
    ctx.fillStyle = '#81784f'; ctx.fillRect(0, 0, 165, 57); ctx.fillStyle = '#aaa070'; ctx.fillRect(5, 3, 152, 8);
    ctx.fillStyle = '#252e29'; for (let i = 0; i < 5; i++) ctx.fillRect(12 + i * 27, 14, 22, 16);
    ctx.fillStyle = '#252822'; ctx.fillRect(138, 12, 15, 20); ctx.fillStyle = '#4c4a38'; ctx.fillRect(0, 35, 165, 5);
    ctx.fillStyle = '#151815'; ctx.beginPath(); ctx.arc(29, 57, 11, 0, Math.PI * 2); ctx.arc(132, 57, 11, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawZombie(z) {
    const angle = Math.atan2(player.y - z.y, player.x - z.x), bob = Math.sin(z.phase) * 2;
    ctx.save(); ctx.translate(z.x, z.y + bob); ctx.rotate(angle);
    ctx.fillStyle = 'rgba(6,10,7,.35)'; ctx.beginPath(); ctx.ellipse(0, 10, z.r * 1.1, z.r * .7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = z.hit ? '#e5c789' : '#514d3a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(2, -3); ctx.lineTo(13, -11 + Math.sin(z.phase * 1.2) * 3); ctx.moveTo(2, 1); ctx.lineTo(13, 10 + Math.sin(z.phase * 1.2) * 3); ctx.stroke();
    ctx.fillStyle = z.hit ? '#d9c79c' : z.tough ? '#706d50' : '#687255'; ctx.beginPath(); ctx.ellipse(0, 0, z.r * .88, z.r * .7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a08d67'; ctx.beginPath(); ctx.arc(9, 0, z.r * .48, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d66b50'; ctx.beginPath(); ctx.arc(12, -4, 2.1, 0, Math.PI * 2); ctx.arc(12, 4, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (z.maxHp > 1) { ctx.fillStyle = '#191d17'; ctx.fillRect(z.x - 17, z.y - 29, 34, 3); ctx.fillStyle = '#c76c51'; ctx.fillRect(z.x - 17, z.y - 29, 34 * z.hp / z.maxHp, 3); }
  }
  function drawPlayer() {
    ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(player.facing);
    if (player.hurt > 0 && Math.floor(time * 16) % 2) ctx.globalAlpha = .45;
    ctx.fillStyle = 'rgba(5,8,6,.45)'; ctx.beginPath(); ctx.ellipse(0, 8, 21, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c4b58e'; ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#454b3a'; ctx.beginPath(); ctx.ellipse(-3, 1, 11, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b78c5d'; ctx.beginPath(); ctx.arc(6, -1, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#292c26'; ctx.fillRect(8, -4, 19, 7); ctx.fillStyle = '#99937a'; ctx.fillRect(20, -3, 9, 5);
    ctx.fillStyle = '#d6bc78'; ctx.beginPath(); ctx.arc(-3, -9, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, vw, vh);
    const camX = clamp(player.x - vw / 2, 0, W - vw), camY = clamp(player.y - vh / 2, 0, H - vh);
    ctx.save();
    if (shake > 0) ctx.translate((rand() - .5) * shake, (rand() - .5) * shake);
    ctx.translate(-camX, -camY); drawGround(camX, camY);
    for (const d of drops) {
      const pulse = Math.sin(time * 5 + d.bob) * 3; ctx.fillStyle = 'rgba(218,190,115,.17)'; ctx.beginPath(); ctx.arc(d.x, d.y, 22 + pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.type === 'ammo' ? '#d5b869' : '#ca7157'; ctx.beginPath(); ctx.arc(d.x, d.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f3e7c4'; ctx.font = '800 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(d.type === 'ammo' ? '▰' : '+', d.x, d.y + 4); ctx.textAlign = 'left';
    }
    for (const z of zombies) drawZombie(z);
    for (const s of shots) { ctx.strokeStyle = `rgba(246,215,132,${s.life * 7})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(s.angle) * (s.hit ? 63 : 37), s.y + Math.sin(s.angle) * (s.hit ? 63 : 37)); ctx.stroke(); }
    drawPlayer(); ctx.restore();
    if (damageFlash > 0) { ctx.fillStyle = `rgba(150,35,25,${damageFlash * .18})`; ctx.fillRect(0, 0, vw, vh); }
    if (!active && !ended) { ctx.fillStyle = 'rgba(4,8,6,.26)'; ctx.fillRect(0, 0, vw, vh); }
  }
  let last = performance.now();
  function frame(now) { const dt = Math.min((now - last) / 1000, .04); last = now; update(dt); draw(); requestAnimationFrame(frame); }
  requestAnimationFrame(frame);
})();
