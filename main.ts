// Aether Harvest — an original arcade game built for the make.fun
// "Make the best arcade game" bounty.
// Run with: node main.ts            -> writes the playable game into out/
//            node main.ts --serve   -> writes out/ and serves it locally
// The grader sets MAKEFUN_OUTPUT_DIR to its writable output directory;
// when that variable is set the game files go there instead of out/.
// Only Node's standard library is used. No network requests, no deps.
import * as fs from "node:fs";
import * as path from "node:path";
import * as http from "node:http";
import { fileURLToPath } from "node:url";

const GAME_TITLE = "Aether Harvest";

const STYLE_CSS = `* { box-sizing: border-box; }
body {
  margin: 0;
  background: #05060f;
  color: #dfe6ff;
  font-family: "Segoe UI", Verdana, sans-serif;
  display: flex;
  justify-content: center;
  padding: 16px;
}
.wrap { width: 960px; max-width: 100%; }
#hud {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  align-items: center;
  padding: 8px 4px;
  font-size: 15px;
}
#hud b { color: #ffd76a; }
#hud-combo { color: #ff9a3c; font-weight: bold; }
#hud-dash { color: #5cf2ff; }
#hud .spacer { flex: 1; }
#hud button {
  background: #141a38;
  color: #dfe6ff;
  border: 1px solid #3a467a;
  border-radius: 6px;
  padding: 5px 12px;
  font-size: 14px;
  cursor: pointer;
}
#hud button:hover { background: #1d2547; border-color: #5cf2ff; }
#stage { position: relative; width: 960px; max-width: 100%; }
canvas {
  display: block;
  width: 100%;
  height: auto;
  background: #070818;
  border: 1px solid #2a3560;
  border-radius: 10px;
  box-shadow: 0 0 32px rgba(92, 242, 255, 0.12);
}
.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(5, 6, 20, 0.84);
  border-radius: 10px;
  text-align: center;
  padding: 24px;
}
.hidden { display: none !important; }
.overlay h1 {
  margin: 0 0 8px 0;
  font-size: 44px;
  letter-spacing: 4px;
  color: #ffd76a;
  text-shadow: 0 0 24px rgba(255, 215, 106, 0.55);
}
.overlay h2 {
  margin: 0 0 10px 0;
  font-size: 32px;
  letter-spacing: 2px;
  color: #5cf2ff;
}
.overlay p { margin: 6px 0; max-width: 560px; line-height: 1.5; }
.tag { color: #9fb0e8; font-style: italic; }
.howto {
  text-align: left;
  background: rgba(20, 26, 56, 0.7);
  border: 1px solid #2a3560;
  border-radius: 8px;
  padding: 12px 20px;
  margin: 14px 0;
  line-height: 1.7;
}
.howto b { color: #ffd76a; }
.bigbtn {
  margin-top: 10px;
  background: #ffd76a;
  color: #1a1200;
  border: none;
  border-radius: 8px;
  padding: 12px 34px;
  font-size: 19px;
  font-weight: bold;
  letter-spacing: 1px;
  cursor: pointer;
}
.bigbtn:hover { background: #ffe08a; }
.ghostbtn {
  margin-top: 10px;
  background: transparent;
  color: #5cf2ff;
  border: 1px solid #5cf2ff;
  border-radius: 8px;
  padding: 10px 22px;
  font-size: 16px;
  cursor: pointer;
}
.ghostbtn:hover { background: rgba(92, 242, 255, 0.12); }
.hint { color: #8a97c4; font-size: 13px; }
.score-line { font-size: 20px; }
.score-line b { color: #ffd76a; }
#banner {
  position: absolute;
  top: 16%;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 32px;
  font-weight: bold;
  letter-spacing: 2px;
  color: #ffd76a;
  text-shadow: 0 0 18px rgba(255, 215, 106, 0.8);
  pointer-events: none;
}
.foot { color: #8a97c4; font-size: 13px; text-align: center; }
`;

const GAME_JS = `"use strict";
// Aether Harvest — pilot the skiff Lumen through a drifting nebula.
// Collect golden star-embers, dodge the void shards, reach level 8
// to complete the harvest. Three hull hits end the run.
(function () {
  var W = 960;
  var H = 600;
  var EMBERS_PER_LEVEL = 12;
  var WIN_LEVEL = 8;

  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");

  function el(id) { return document.getElementById(id); }
  var hudScore = el("hud-score");
  var hudBest = el("hud-best");
  var hudLives = el("hud-lives");
  var hudLevel = el("hud-level");
  var hudEmbers = el("hud-embers");
  var hudCombo = el("hud-combo");
  var hudDash = el("hud-dash");
  var bannerEl = el("banner");
  var menuEl = el("menu");
  var pauseEl = el("pause");
  var overEl = el("over");
  var victoryEl = el("victory");
  var overScoreEl = el("over-score");
  var overBestEl = el("over-best");
  var victoryScoreEl = el("victory-score");
  var victoryBestEl = el("victory-best");

  // ---- audio: all sound effects are synthesised with WebAudio ----
  var audioCtx = null;
  var muted = false;
  function ac() {
    if (!audioCtx) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
      } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === "suspended") { audioCtx.resume(); }
    return audioCtx;
  }
  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    var c = ac();
    if (!c) return;
    try {
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) { o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), c.currentTime + dur); }
      g.gain.setValueAtTime(vol || 0.12, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start();
      o.stop(c.currentTime + dur + 0.02);
    } catch (e) { /* audio is best-effort */ }
  }
  function sfxCollect(combo) {
    var base = 520 + Math.min(combo, 8) * 60;
    tone(base, 0.12, "sine", 0.14, base * 1.5);
  }
  function sfxHit() {
    tone(180, 0.35, "sawtooth", 0.18, 55);
    tone(90, 0.3, "square", 0.1, 40);
  }
  function sfxDash() { tone(300, 0.18, "sine", 0.1, 900); }
  function sfxLevel() {
    tone(440, 0.12, "triangle", 0.14);
    setTimeout(function () { tone(554, 0.12, "triangle", 0.14); }, 90);
    setTimeout(function () { tone(659, 0.2, "triangle", 0.16); }, 180);
  }
  function sfxOver() { tone(320, 0.5, "sawtooth", 0.14, 70); }
  function sfxWin() {
    var notes = [523, 659, 784, 1047];
    for (var i = 0; i < notes.length; i++) {
      (function (n, d) {
        setTimeout(function () { tone(n, 0.22, "triangle", 0.15); }, d);
      })(notes[i], i * 130);
    }
  }

  // ---- state ----
  var state = "menu"; // menu | playing | paused | over | victory
  var score = 0;
  var best = 0;
  var lives = 3;
  var level = 1;
  var collected = 0;
  var combo = 0;
  var comboTimer = 0;
  var elapsed = 0;
  var shake = 0;
  var endless = false;

  try { best = parseInt(window.localStorage.getItem("aetherHarvestBest") || "0", 10) || 0; } catch (e) { best = 0; }

  var player = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 15, angle: -Math.PI / 2, invuln: 0, dashCd: 0, dashing: 0, dashX: 1, dashY: 0 };
  var embers = [];
  var shards = [];
  var particles = [];
  var floaters = [];
  var stars = [];
  var emberTimer = 0;
  var shardTimer = 0;
  var bannerTimer = 0;

  var keys = {};
  var mouse = { x: W / 2, y: H / 2, active: false };

  function rand(a, b) { return a + Math.random() * (b - a); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx; var dy = ay - by; return dx * dx + dy * dy; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function initStars() {
    stars = [];
    for (var i = 0; i < 110; i++) {
      stars.push({ x: rand(0, W), y: rand(0, H), z: rand(0.2, 1), r: rand(0.5, 1.8) });
    }
  }

  function spawnEmber(x, y) {
    var ex = (typeof x === "number") ? x : rand(30, W - 30);
    var ey = (typeof y === "number") ? y : rand(30, H - 30);
    embers.push({ x: ex, y: ey, vx: rand(-14, 14), vy: rand(-10, 10), r: 9, pulse: rand(0, 6.28), life: 14 });
  }
  function spawnShard() {
    var edge = Math.floor(rand(0, 4));
    var x = 0, y = 0;
    if (edge === 0) { x = rand(0, W); y = -30; }
    else if (edge === 1) { x = W + 30; y = rand(0, H); }
    else if (edge === 2) { x = rand(0, W); y = H + 30; }
    else { x = -30; y = rand(0, H); }
    var tx = player.x + rand(-140, 140);
    var ty = player.y + rand(-140, 140);
    var dx = tx - x, dy = ty - y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var speed = 80 + level * 14 + rand(0, 30);
    var r = rand(13, 24);
    var verts = [];
    var n = 7 + Math.floor(rand(0, 3));
    for (var i = 0; i < n; i++) { verts.push(rand(0.7, 1.15)); }
    shards.push({ x: x, y: y, vx: dx / d * speed, vy: dy / d * speed, r: r, rot: rand(0, 6.28), vr: rand(-1.6, 1.6), verts: verts });
  }
  function burst(x, y, color, n, speed) {
    for (var i = 0; i < n; i++) {
      var a = rand(0, 6.2832);
      var s = rand(speed * 0.3, speed);
      particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.8), maxLife: 0.8, size: rand(1.5, 4), color: color });
    }
  }
  function floater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color, life: 1 });
  }

  // ---- flow ----
  function showOnly(elm) {
    var all = [menuEl, pauseEl, overEl, victoryEl];
    for (var i = 0; i < all.length; i++) { all[i].classList.add("hidden"); }
    if (elm) { elm.classList.remove("hidden"); }
  }
  function showBanner(text, ms) {
    bannerEl.textContent = text;
    bannerEl.classList.remove("hidden");
    bannerTimer = (ms || 1600) / 1000;
  }
  function updateHud() {
    hudScore.textContent = String(score);
    hudBest.textContent = String(Math.max(best, score));
    hudLives.textContent = "♥".repeat(lives) + "♡".repeat(Math.max(0, 3 - lives));
    hudLevel.textContent = String(level);
    hudEmbers.textContent = String(collected % EMBERS_PER_LEVEL) + "/" + EMBERS_PER_LEVEL;
    hudCombo.textContent = combo > 1 ? ("Combo x" + combo) : "";
    hudDash.textContent = player.dashCd > 0 ? "Dash recharging..." : "Dash ready (Space / click)";
  }
  function saveBest() {
    if (score > best) {
      best = score;
      try { window.localStorage.setItem("aetherHarvestBest", String(best)); } catch (e) {}
    }
  }
  function resetRun() {
    score = 0; lives = 3; level = 1; collected = 0; combo = 0; comboTimer = 0;
    elapsed = 0; endless = false; shake = 0;
    player.x = W / 2; player.y = H / 2; player.vx = 0; player.vy = 0;
    player.angle = -Math.PI / 2; player.invuln = 0; player.dashCd = 0; player.dashing = 0;
    embers = []; shards = []; particles = []; floaters = [];
    emberTimer = 0; shardTimer = 1.2;
    for (var i = 0; i < 6; i++) { spawnEmber(); }
    updateHud();
  }
  function startGame() {
    ac();
    resetRun();
    state = "playing";
    showOnly(null);
    showBanner("Level 1 - Harvest the embers!", 1800);
  }
  function gameOver() {
    state = "over";
    saveBest();
    sfxOver();
    burst(player.x, player.y, "#ff5a5a", 40, 260);
    overScoreEl.textContent = String(score);
    overBestEl.textContent = String(best);
    showOnly(overEl);
    updateHud();
  }
  function winGame() {
    state = "victory";
    saveBest();
    sfxWin();
    victoryScoreEl.textContent = String(score);
    victoryBestEl.textContent = String(best);
    showOnly(victoryEl);
    updateHud();
  }
  function continueEndless() {
    endless = true;
    state = "playing";
    showOnly(null);
    showBanner("Endless mode - how far can you go?", 1800);
  }
  function togglePause() {
    if (state === "playing") { state = "paused"; showOnly(pauseEl); }
    else if (state === "paused") { state = "playing"; showOnly(null); }
  }
  function toggleMute() {
    muted = !muted;
    el("mute-btn").textContent = muted ? "Sound: off" : "Sound: on";
  }
  // Dash: a short burst of speed that smashes through void shards.
  function tryDash() {
    if (state !== "playing" || player.dashCd > 0) return;
    var dx = player.vx, dy = player.vy;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d > 30) { player.dashX = dx / d; player.dashY = dy / d; }
    else { player.dashX = Math.cos(player.angle); player.dashY = Math.sin(player.angle); }
    player.dashing = 0.18;
    player.dashCd = 1.6;
    player.invuln = Math.max(player.invuln, 0.25);
    sfxDash();
    updateHud();
  }

  // ---- gameplay ----
  function collectEmber(e, idx) {
    embers.splice(idx, 1);
    collected++;
    combo = (comboTimer > 0) ? Math.min(8, combo + 1) : 1;
    comboTimer = 2.5;
    var gained = 10 * combo;
    score += gained;
    floater(e.x, e.y, "+" + gained, "#ffd76a");
    burst(e.x, e.y, "#ffcf5c", 12, 140);
    sfxCollect(combo);
    var newLevel = Math.floor(collected / EMBERS_PER_LEVEL) + 1;
    if (newLevel !== level) {
      level = newLevel;
      sfxLevel();
      if (!endless && level >= WIN_LEVEL) { winGame(); return; }
      showBanner("Level " + level + " - the void quickens!", 1600);
    }
    updateHud();
  }
  function hitByShard(s, idx) {
    shards.splice(idx, 1);
    lives--;
    shake = 14;
    burst(player.x, player.y, "#ff6a5a", 26, 240);
    burst(s.x, s.y, "#c9d2ff", 14, 180);
    sfxHit();
    player.invuln = 2;
    if (lives <= 0) { gameOver(); return; }
    showBanner("Hull hit! " + lives + (lives === 1 ? " life" : " lives") + " left", 1200);
    updateHud();
  }

  function update(dt) {
    elapsed += dt;
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) { bannerEl.classList.add("hidden"); }
    }
    if (shake > 0) { shake = Math.max(0, shake - dt * 30); }
    if (player.invuln > 0) { player.invuln -= dt; }
    if (player.dashCd > 0) { player.dashCd -= dt; if (player.dashCd <= 0) { updateHud(); } }
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) { combo = 0; updateHud(); }
    }

    // steering: keyboard acceleration, or steer toward the mouse
    var ax = 0, ay = 0;
    if (keys["ArrowLeft"] || keys["a"] || keys["A"]) ax -= 1;
    if (keys["ArrowRight"] || keys["d"] || keys["D"]) ax += 1;
    if (keys["ArrowUp"] || keys["w"] || keys["W"]) ay -= 1;
    if (keys["ArrowDown"] || keys["s"] || keys["S"]) ay += 1;
    if (ax !== 0 || ay !== 0) {
      var len = Math.sqrt(ax * ax + ay * ay);
      ax /= len; ay /= len;
      player.vx += ax * 1400 * dt;
      player.vy += ay * 1400 * dt;
      mouse.active = false;
    } else if (mouse.active) {
      var dx = mouse.x - player.x, dy = mouse.y - player.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > 6) {
        var sp = Math.min(420, d * 6);
        player.vx += (dx / d * sp - player.vx) * Math.min(1, dt * 8);
        player.vy += (dy / d * sp - player.vy) * Math.min(1, dt * 8);
      }
    }
    player.vx *= Math.pow(0.12, dt);
    player.vy *= Math.pow(0.12, dt);
    var spd = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
    var maxSpd = 380;
    if (spd > maxSpd) { player.vx *= maxSpd / spd; player.vy *= maxSpd / spd; }
    if (player.dashing > 0) {
      player.dashing -= dt;
      player.vx = player.dashX * 950;
      player.vy = player.dashY * 950;
      burst(player.x, player.y, "#5cf2ff", 2, 60);
      spd = 950;
    }
    player.x = clamp(player.x + player.vx * dt, 18, W - 18);
    player.y = clamp(player.y + player.vy * dt, 18, H - 18);
    if (spd > 30) { player.angle = Math.atan2(player.vy, player.vx); }
    if (spd > 220 && Math.random() < 0.6) {
      particles.push({ x: player.x - Math.cos(player.angle) * 14, y: player.y - Math.sin(player.angle) * 14, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.35, maxLife: 0.35, size: rand(1.5, 3), color: "#37d6e8" });
    }

    // spawns
    emberTimer -= dt;
    if (emberTimer <= 0) {
      emberTimer = 0.9;
      if (embers.length < 14) { spawnEmber(); }
    }
    shardTimer -= dt;
    if (shardTimer <= 0) {
      shardTimer = Math.max(0.7, 2.2 - level * 0.16);
      spawnShard();
    }

    // embers drift, fade out, get collected
    for (var i = embers.length - 1; i >= 0; i--) {
      var e = embers[i];
      e.pulse += dt * 4;
      e.x += e.vx * dt; e.y += e.vy * dt;
      e.life -= dt;
      if (e.x < 10 || e.x > W - 10) e.vx *= -1;
      if (e.y < 10 || e.y > H - 10) e.vy *= -1;
      if (e.life <= 0) { embers.splice(i, 1); continue; }
      if (dist2(e.x, e.y, player.x, player.y) < (e.r + player.r) * (e.r + player.r)) {
        collectEmber(e, i);
        if (state !== "playing") return;
      }
    }
    // shards fly across and hurt on contact
    for (var j = shards.length - 1; j >= 0; j--) {
      var s = shards[j];
      s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      if (s.x < -60 || s.x > W + 60 || s.y < -60 || s.y > H + 60) { shards.splice(j, 1); continue; }
      if (player.dashing > 0 && dist2(s.x, s.y, player.x, player.y) < (s.r + player.r + 6) * (s.r + player.r + 6)) {
        shards.splice(j, 1);
        score += 25;
        floater(s.x, s.y, "+25", "#5cf2ff");
        burst(s.x, s.y, "#c9d2ff", 16, 200);
        shake = Math.max(shake, 5);
        tone(700, 0.1, "square", 0.08, 1200);
        updateHud();
        continue;
      }
      if (player.invuln <= 0 && dist2(s.x, s.y, player.x, player.y) < (s.r + player.r - 4) * (s.r + player.r - 4)) {
        hitByShard(s, j);
        if (state !== "playing") return;
      }
    }
    // particles
    for (var k = particles.length - 1; k >= 0; k--) {
      var p = particles[k];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(0.2, dt); p.vy *= Math.pow(0.2, dt);
      p.life -= dt;
      if (p.life <= 0) { particles.splice(k, 1); }
    }
    // floating score text
    for (var m = floaters.length - 1; m >= 0; m--) {
      var f = floaters[m];
      f.y -= 34 * dt; f.life -= dt * 0.9;
      if (f.life <= 0) { floaters.splice(m, 1); }
    }
    // starfield drift
    for (var n = 0; n < stars.length; n++) {
      var st = stars[n];
      st.y += 6 * st.z * dt;
      if (st.y > H + 2) { st.y = -2; st.x = rand(0, W); }
    }
  }

  // ---- rendering ----
  function nebulaBlob(x, y, r, color) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.fill();
  }
  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0a0c26");
    g.addColorStop(0.55, "#0b1030");
    g.addColorStop(1, "#120a2e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.10;
    nebulaBlob(200, 140, 180, "#7a5cff");
    nebulaBlob(760, 420, 220, "#2fb3ff");
    nebulaBlob(520, 90, 130, "#ff5c8a");
    ctx.restore();
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      ctx.globalAlpha = 0.35 + 0.65 * s.z;
      ctx.fillStyle = "#cfe0ff";
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }
  function drawEmber(e) {
    var flicker = 0.75 + 0.25 * Math.sin(e.pulse);
    var fade = e.life < 3 ? Math.max(0.15, e.life / 3) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.shadowColor = "#ffcf5c";
    ctx.shadowBlur = 18 * flicker;
    ctx.fillStyle = "#ffd76a";
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r * flicker, 0, 6.2832);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r * 0.45, 0, 6.2832);
    ctx.fill();
    ctx.restore();
  }
  function drawShard(s) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.fillStyle = "#8d99c9";
    ctx.strokeStyle = "#e8ecff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (var i = 0; i < s.verts.length; i++) {
      var a = (i / s.verts.length) * 6.2832;
      var rr = s.r * s.verts[i];
      if (i === 0) { ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      else { ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#5a648f";
    ctx.beginPath();
    ctx.arc(0, 0, s.r * 0.35, 0, 6.2832);
    ctx.fill();
    ctx.restore();
  }
  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    var flame = 10 + Math.random() * 8;
    ctx.fillStyle = "#ff9a3c";
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(-12 - flame, 0);
    ctx.lineTo(-12, 5);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "#5cf2ff";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#37d6e8";
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#eafcff";
    ctx.beginPath();
    ctx.arc(4, 0, 4.5, 0, 6.2832);
    ctx.fill();
    ctx.restore();
    if (player.invuln > 0 && Math.floor(elapsed * 10) % 2 === 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(120, 240, 255, 0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r + 8, 0, 6.2832);
      ctx.stroke();
      ctx.restore();
    }
  }
  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawFloaters() {
    ctx.save();
    ctx.font = "bold 15px Verdana, sans-serif";
    ctx.textAlign = "center";
    for (var i = 0; i < floaters.length; i++) {
      var f = floaters[i];
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
  function render() {
    ctx.save();
    if (shake > 0) {
      ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);
    }
    drawBackground();
    for (var i = 0; i < embers.length; i++) { drawEmber(embers[i]); }
    for (var j = 0; j < shards.length; j++) { drawShard(shards[j]); }
    drawParticles();
    if (state !== "over") { drawPlayer(); }
    drawFloaters();
    ctx.restore();
  }

  // ---- main loop ----
  var lastT = 0;
  function loop(t) {
    var dt = Math.min(0.033, (t - lastT) / 1000 || 0.016);
    lastT = t;
    if (state === "playing") {
      update(dt);
    } else {
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i];
        st.y += 6 * st.z * dt;
        if (st.y > H + 2) { st.y = -2; st.x = rand(0, W); }
      }
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) { bannerEl.classList.add("hidden"); }
      }
    }
    render();
    requestAnimationFrame(loop);
  }

  // ---- input ----
  document.addEventListener("keydown", function (ev) {
    var k = ev.key;
    if (k === " " || k === "ArrowUp" || k === "ArrowDown" || k === "ArrowLeft" || k === "ArrowRight") { ev.preventDefault(); }
    keys[k] = true;
    if (k === "Enter") {
      if (state === "menu" || state === "over" || state === "victory") { startGame(); }
      else if (state === "paused") { togglePause(); }
    }
    if (k === "p" || k === "P" || k === "Escape") { togglePause(); }
    if (k === "m" || k === "M") { toggleMute(); }
    if (k === "r" || k === "R") {
      if (state === "over" || state === "victory" || state === "paused") { startGame(); }
    }
    if (k === " " || k === "Shift") { tryDash(); }
  });
  document.addEventListener("keyup", function (ev) { keys[ev.key] = false; });
  canvas.addEventListener("mousemove", function (ev) {
    var rect = canvas.getBoundingClientRect();
    mouse.x = (ev.clientX - rect.left) * (W / rect.width);
    mouse.y = (ev.clientY - rect.top) * (H / rect.height);
    mouse.active = true;
  });
  canvas.addEventListener("mousedown", function (ev) {
    var rect = canvas.getBoundingClientRect();
    mouse.x = (ev.clientX - rect.left) * (W / rect.width);
    mouse.y = (ev.clientY - rect.top) * (H / rect.height);
    mouse.active = true;
    tryDash();
  });

  el("start-btn").addEventListener("click", function () { startGame(); });
  el("resume-btn").addEventListener("click", function () { togglePause(); });
  el("restart-btn").addEventListener("click", function () { startGame(); });
  el("again-btn").addEventListener("click", function () { startGame(); });
  el("continue-btn").addEventListener("click", function () { continueEndless(); });
  el("mute-btn").addEventListener("click", function () { toggleMute(); });
  el("pause-btn").addEventListener("click", function () { togglePause(); });

  // ---- boot ----
  initStars();
  updateHud();
  showOnly(menuEl);
  requestAnimationFrame(loop);

  // Debug / test handle (harmless in the browser).
  window.__aetherHarvest = {
    get state() { return state; },
    get score() { return score; },
    get lives() { return lives; },
    get level() { return level; },
    get collected() { return collected; },
    get combo() { return combo; },
    get dashCd() { return player.dashCd; },
    get dashing() { return player.dashing; },
    tryDash: tryDash,
    get best() { return best; },
    get embers() { return embers; },
    get shards() { return shards; },
    get player() { return player; },
    start: startGame,
    step: function (dt) { if (state === "playing") { update(dt); } },
    render: render,
    spawnEmberAt: function (x, y) { spawnEmber(x, y); },
    spawnShardAt: function (x, y) {
      shards.push({ x: x, y: y, vx: 0, vy: 0, r: 16, rot: 0, vr: 0, verts: [1, 1, 1, 1, 1, 1, 1] });
    },
    togglePause: togglePause,
    setCollected: function (n) { collected = n; updateHud(); },
    setLives: function (n) { lives = n; updateHud(); }
  };
})();
`;

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aether Harvest - arcade game</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<div class="wrap">
  <div id="hud">
    <span>Score <b id="hud-score">0</b></span>
    <span>Best <b id="hud-best">0</b></span>
    <span>Lives <b id="hud-lives">♥♥♥</b></span>
    <span>Level <b id="hud-level">1</b></span>
    <span>Embers <b id="hud-embers">0/12</b></span>
    <span id="hud-combo"></span>
    <span id="hud-dash"></span>
    <span class="spacer"></span>
    <button id="mute-btn" type="button">Sound: on</button>
    <button id="pause-btn" type="button">Pause</button>
  </div>
  <div id="stage">
    <canvas id="game" width="960" height="600"></canvas>
    <div id="banner" class="hidden"></div>
    <div id="menu" class="overlay">
      <h1>AETHER HARVEST</h1>
      <p class="tag">Pilot the skiff Lumen through a drifting nebula and gather the light before the void takes it.</p>
      <div class="howto">
        <b>Fly:</b> WASD or arrow keys, or steer with the mouse.<br>
        <b>Collect:</b> golden star-embers for points. Every 12 embers raises the level.<br>
        <b>Dodge:</b> the jagged void shards. Three hull hits end the run.<br>
        <b>Dash:</b> Space, Shift or click to burst through a shard and smash it (+25).<br>
        <b>Win:</b> reach level 8 to complete the harvest, then keep going in endless mode.<br>
        <b>Keys:</b> P pause &middot; M mute &middot; R restart &middot; Enter start
      </div>
      <button id="start-btn" class="bigbtn" type="button">Launch</button>
      <p class="hint">Press Enter or click Launch to start</p>
    </div>
    <div id="pause" class="overlay hidden">
      <h2>Paused</h2>
      <p>Take a breath. The nebula waits.</p>
      <button id="resume-btn" class="bigbtn" type="button">Resume</button>
      <button id="restart-btn" class="ghostbtn" type="button">Restart run</button>
    </div>
    <div id="over" class="overlay hidden">
      <h2>Run Over</h2>
      <p>The void claimed the Lumen.</p>
      <p class="score-line">Final score: <b id="over-score">0</b></p>
      <p class="score-line">Best: <b id="over-best">0</b></p>
      <button id="again-btn" class="bigbtn" type="button">Fly again</button>
      <p class="hint">Press Enter or R to restart</p>
    </div>
    <div id="victory" class="overlay hidden">
      <h2>Harvest Complete!</h2>
      <p>You gathered the light of the nebula. The Lumen sails home a legend.</p>
      <p class="score-line">Score: <b id="victory-score">0</b></p>
      <p class="score-line">Best: <b id="victory-best">0</b></p>
      <button id="continue-btn" class="bigbtn" type="button">Keep flying (endless)</button>
      <button id="again-btn2" class="ghostbtn" type="button" onclick="document.getElementById('start-btn').click()">New run</button>
      <p class="hint">Press Enter or R for a new run</p>
    </div>
  </div>
  <p class="foot">Aether Harvest — an original arcade game. Keyboard: WASD / arrows to fly, P pause, M mute. Mouse: move to steer. No downloads, no network requests, everything runs locally.</p>
</div>
<script src="game.js"></script>
</body>
</html>
`;

function outDir(): string {
  // The grader runs node main.ts from / on a read-only filesystem and
  // provides a writable directory through MAKEFUN_OUTPUT_DIR, so the
  // output directory must never be resolved from the working directory.
  // Fall back to an "out" directory next to this script itself, so a
  // plain local `node main.ts` still writes into the repository's out/.
  const envDir = process.env.MAKEFUN_OUTPUT_DIR;
  if (envDir) return envDir;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, "out");
}

function build(): void {
  const dir = outDir();
  fs.mkdirSync(dir, { recursive: true });
  // Mode 0644 regardless of the caller's umask: the grader requires the
  // game files to be readable by any user. (writeFileSync's mode is still
  // masked by the umask, so set the permissions explicitly afterwards.)
  fs.writeFileSync(path.join(dir, "index.html"), INDEX_HTML, "utf8");
  fs.writeFileSync(path.join(dir, "style.css"), STYLE_CSS, "utf8");
  fs.writeFileSync(path.join(dir, "game.js"), GAME_JS, "utf8");
  fs.chmodSync(path.join(dir, "index.html"), 0o644);
  fs.chmodSync(path.join(dir, "style.css"), 0o644);
  fs.chmodSync(path.join(dir, "game.js"), 0o644);
  console.log("Aether Harvest: wrote " + path.join(dir, "index.html") + ", " + path.join(dir, "style.css") + ", " + path.join(dir, "game.js"));
}

function contentType(file: string): string {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  return "application/octet-stream";
}

function serve(port: number): void {
  const dir = outDir();
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    if (rel.indexOf("..") !== -1) { res.writeHead(400); res.end("bad path"); return; }
    const file = path.join(dir, rel);
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": contentType(file) });
      res.end(data);
    });
  });
  server.listen(port, () => {
    console.log("Aether Harvest serving at http://localhost:" + port + "/");
  });
}

function main(): void {
  const args = process.argv.slice(2);
  build();
  if (args.indexOf("--serve") !== -1) {
    let port = 8080;
    const pi = args.indexOf("--port");
    if (pi !== -1 && args[pi + 1]) {
      const n = parseInt(args[pi + 1], 10);
      if (!isNaN(n)) port = n;
    }
    serve(port);
  }
}

main();
