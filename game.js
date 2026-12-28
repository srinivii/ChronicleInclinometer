(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const levelEl = document.getElementById("level");
  const angleEl = document.getElementById("angle");
  const targetAngleEl = document.getElementById("targetAngle");
  const balanceEl = document.getElementById("balance");
  const actionsEl = document.getElementById("actions");
  const progressEl = document.getElementById("progress");
  const inkTimeEl = document.getElementById("inkTime");
  const livesEl = document.getElementById("lives");
  const overlayEl = document.getElementById("overlay");
  const overlayTitleEl = document.getElementById("overlayTitle");
  const overlayDescEl = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");
  const levelsBtn = document.getElementById("levelsBtn");
  const levelsBackBtn = document.getElementById("levelsBackBtn");
  const levelsView = document.getElementById("levelsView");
  const levelBtns = Array.from(document.querySelectorAll(".level-btn"));
  const restartBtn = document.getElementById("restartBtn");
  const menuBtn = document.getElementById("menuBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const soundBtn = document.getElementById("soundBtn");
  const backBtn = document.getElementById("backBtn");
  const menuView = document.getElementById("menuView");
  const instructionsView = document.getElementById("instructionsView");
  const pauseBtn = document.getElementById("pauseBtn");
  const tiltLeftBtn = document.getElementById("tiltLeftBtn");
  const tiltRightBtn = document.getElementById("tiltRightBtn");
  const nudgeLeftBtn = document.getElementById("nudgeLeftBtn");
  const nudgeRightBtn = document.getElementById("nudgeRightBtn");
  const zeroLevelBtn = document.getElementById("zeroLevelBtn");
  const levelBeamBtn = document.getElementById("levelBeamBtn");

  const BEST_SCORE_KEY = "chronicle-inclinometer-best";
  const SOUND_KEY = "chronicle-inclinometer-sound";
  const UNLOCKED_KEY = "chronicle-inclinometer-unlocked";

  let unlockedLevel = Math.min(5, Math.max(1, Number(localStorage.getItem(UNLOCKED_KEY) || 1)));
  let completedLevel = 1;
  const levelStartPass = [0, 0, 3, 7, 10, 13]; // 1-indexed level -> starting challengeIndex
  const levelEndPass = [0, 2, 6, 9, 12, 15]; // 1-indexed level -> ending challengeIndex

  let soundEnabled = localStorage.getItem(SOUND_KEY) !== "off";
  let audioCtx = null;

  function playTone(freq, duration, type = "triangle", volume = 0.08) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(volume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // Ignore audio errors on restricted environments
    }
  }

  function updateSoundButton() {
    soundBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundBtn.innerHTML = soundEnabled
      ? "&#128266;&nbsp; Sound: On"
      : "&#128263;&nbsp; Sound: Off";
  }

  // Logical viewport dimensions (updated on resize)
  let width = 800;
  let height = 500;
  let dpr = 1;

  // Game state
  let state = "menu"; // "menu" | "playing" | "paused" | "gameover"
  let score = 0;
  let bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
  let combo = 1;
  let comboTimer = 0;
  let lives = 3;
  let elapsed = 0;
  let lastTime = 0;
  let spawnTimer = 0;
  let screenShake = 0;
  let actionCount = 0;
  let inkTime = 60;

  // Gravity rotates 90° clockwise every 5 player actions
  const gravityLabels = ["DOWN", "LEFT", "UP", "RIGHT"];
  let gravityStep = 0; // 0: down, 1: left, 2: up, 3: right
  let gravityTargetAngle = 0;
  let gravityDisplayAngle = 0;
  let gravityFlash = 0;

  // Input state
  const input = {
    left: false,
    right: false,
    nudgeLeft: false,
    nudgeRight: false,
    lengthen: false,
    shorten: false,
    pointerTilt: null, // -1 to 1 when dragging on canvas
  };

  // Beam & orb state (beam coordinates are relative to its center pivot)
  const beam = {
    angle: 0,
    angularVel: 0,
    maxAngle: 0.42, // radians (~24 deg)
    halfLength: 230,
    thickness: 14,
  };

  const orb = {
    pos: 0, // position along beam (-halfLength..halfLength)
    vel: 0,
    radius: 15,
    spin: 0, // visual roll angle in radians
  };

  // Plumb bobs hanging from both beam ends (movable along beam + damped pendulum physics)
  const plumbs = [
    { side: -1, angle: 0, angVel: 0, length: 64, offset: 0.85 },
    { side: 1, angle: 0, angVel: 0, length: 64, offset: 0.85 },
  ];

  let items = [];
  let particles = [];
  let marginalia = [];
  let marginaliaTimer = 2.8;
  const marginaliaGlyphs = ["§", "‡", "✠", "NB", "¶", "∠", "※"];

  // Switchback grading challenges (Level 1 teaches the 3 core mechanics gently)
  const switchbacks = [
    {
      name: "Inclinometer Basics",
      targetDeg: 6,
      toleranceDeg: 4,
      holdRequired: 1.8,
      hint: "Tilt with ← / → (or drag) to match the +6° notch.",
    },
    {
      name: "Plumb Bob Balance",
      targetDeg: 0,
      toleranceDeg: 4,
      holdRequired: 1.8,
      hint: "Level to 0° (or press Space) until the plumb bobs turn green.",
    },
    {
      name: "Mountain Grading",
      targetDeg: -6,
      toleranceDeg: 4,
      holdRequired: 1.8,
      hint: "Hold the -6° slope steady to complete the grade.",
    },
    {
      name: "Cairn Switchback",
      targetDeg: -10,
      toleranceDeg: 3,
      holdRequired: 2.4,
      hint: "Watch the rotating dial and counter the orb's weight.",
    },
    {
      name: "Timberline Grade",
      targetDeg: 14,
      toleranceDeg: 3,
      holdRequired: 2.4,
      hint: "Use fine mouse-wheel scroll or gentle taps for +14°.",
    },
    {
      name: "Windy Hairpin",
      targetDeg: -14,
      toleranceDeg: 3,
      holdRequired: 2.4,
      hint: "Brace for falling iron weights jolting the beam.",
    },
    {
      name: "Summit Crest",
      targetDeg: 0,
      toleranceDeg: 3,
      holdRequired: 2.4,
      hint: "Balance the crest at 0° to reach Level 3.",
    },
    {
      name: "Obsidian Crag",
      targetDeg: 18,
      toleranceDeg: 2.5,
      holdRequired: 2.6,
      hint: "Level 3: Gravity shifts periodically—hold +18° steady!",
    },
    {
      name: "Inverted Pass",
      targetDeg: -18,
      toleranceDeg: 2.5,
      holdRequired: 2.6,
      hint: "Counter the rotated gravity and dodge fading marginalia.",
    },
    {
      name: "Crown of the Gale",
      targetDeg: 0,
      toleranceDeg: 2.5,
      holdRequired: 2.8,
      hint: "Hold dead level at 0° to unlock Level 4.",
    },
    {
      name: "Inkwell Gorge",
      targetDeg: 20,
      toleranceDeg: 2.2,
      holdRequired: 2.8,
      hint: "Level 4: Heavy marginalia ink & rapid gravity shifts! Hold +20°.",
    },
    {
      name: "Abyssal Switchback",
      targetDeg: -20,
      toleranceDeg: 2.2,
      holdRequired: 2.8,
      hint: "Balance -20° through faster drifting ink blots.",
    },
    {
      name: "Grand Chronicle",
      targetDeg: 0,
      toleranceDeg: 2.0,
      holdRequired: 3.0,
      hint: "Hold dead level at 0° to unlock the final Level 5!",
    },
    {
      name: "Tempest Ridge",
      targetDeg: 22,
      toleranceDeg: 2.0,
      holdRequired: 3.0,
      hint: "Level 5 Finale: All mechanics active—hold +22°!",
    },
    {
      name: "Maelstrom Hairpin",
      targetDeg: -22,
      toleranceDeg: 2.0,
      holdRequired: 3.0,
      hint: "Survive rapid gravity shifts & dense ink while holding -22°.",
    },
    {
      name: "The Chronicle Apex",
      targetDeg: 0,
      toleranceDeg: 1.8,
      holdRequired: 3.2,
      hint: "Final trial: hold dead level at 0° for 3.2s to win!",
    },
  ];
  let level3ShiftTimer = 12;
  let challengeIndex = 0;
  let challengeHold = 0; // seconds held within tolerance
  let challengeHoldRequired = switchbacks[0].holdRequired;
  let challengeToleranceDeg = switchbacks[0].toleranceDeg;
  let stuckTimer = 0;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = Math.max(320, Math.floor(rect.width));
    height = Math.max(260, Math.floor(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    beam.halfLength = Math.min(260, Math.max(130, width * 0.34));
  }

  function getCurrentLevel() {
    if (challengeIndex < 3) return 1;
    if (challengeIndex < 7) return 2;
    if (challengeIndex < 10) return 3;
    if (challengeIndex < 13) return 4;
    return 5;
  }

  function updateHUD() {
    const ch = switchbacks[challengeIndex % switchbacks.length];
    const deg = Math.round((beam.angle * 180) / Math.PI);
    const absDeg = Math.abs(deg);
    const targetDeg = ch.targetDeg;
    const isMatched = Math.abs((beam.angle * 180) / Math.PI - targetDeg) <= challengeToleranceDeg;
    const pct = Math.min(100, Math.round((challengeHold / Math.max(0.1, challengeHoldRequired)) * 100));

    scoreEl.textContent = String(score);
    livesEl.textContent = String(lives);
    levelEl.textContent = String(getCurrentLevel());
    angleEl.textContent = `${deg > 0 ? "+" : ""}${deg}°`;
    targetAngleEl.textContent = targetDeg === 0 ? "0°" : `${targetDeg > 0 ? "+" : ""}${targetDeg}°`;
    actionsEl.textContent = String(actionCount);
    progressEl.textContent = `${pct}%`;
    inkTimeEl.textContent = `${Math.max(0, Math.ceil(inkTime))}s`;

    angleEl.classList.toggle("balance-ok", isMatched);
    balanceEl.classList.remove("balance-ok", "balance-warn", "balance-bad");
    if (isMatched) {
      balanceEl.textContent = "MATCHED";
      balanceEl.classList.add("balance-ok");
    } else if (absDeg <= 15) {
      balanceEl.textContent = deg < targetDeg ? "Move Right" : "Move Left";
      balanceEl.classList.add("balance-warn");
    } else {
      balanceEl.textContent = "Unbalanced";
      balanceEl.classList.add("balance-bad");
    }
  }

  function updateLevelButtons() {
    for (const btn of levelBtns) {
      const lvl = Number(btn.dataset.level);
      const locked = lvl > unlockedLevel;
      btn.disabled = locked;
      btn.textContent = locked ? `🔒 ${lvl}` : `Lv. ${lvl}`;
    }
  }

  function setOverlay(visible, title, desc, buttonText) {
    overlayEl.classList.toggle("visible", visible);
    if (visible) {
      menuView.hidden = false;
      instructionsView.hidden = true;
      levelsView.hidden = true;
      const inRun = state === "paused" || state === "levelwin" || state === "gameover";
      restartBtn.hidden = !inRun;
      menuBtn.hidden = !inRun;
      updateLevelButtons();
    }
    if (title) overlayTitleEl.textContent = title;
    if (desc) overlayDescEl.textContent = desc;
    if (buttonText) startBtn.innerHTML = `&#9654;&nbsp; ${buttonText}`;
  }

  function resetGame(startPass = 0) {
    score = startPass === 0 ? 0 : score;
    combo = 1;
    comboTimer = 0;
    lives = 3;
    elapsed = 0;
    spawnTimer = 0.5;
    screenShake = 0;
    actionCount = 0;
    inkTime = 60;
    gravityStep = 0;
    gravityTargetAngle = 0;
    gravityDisplayAngle = 0;
    gravityFlash = 0;
    level3ShiftTimer = 12;

    beam.angle = 0;
    beam.angularVel = 0;
    orb.pos = 0;
    orb.vel = 0;
    orb.spin = 0;
    for (const p of plumbs) {
      p.angle = 0;
      p.angVel = 0;
      p.offset = 0.85;
    }

    items = [];
    particles = [];
    marginalia = [];
    marginaliaTimer = 2.8;
    challengeIndex = Math.max(0, Math.min(startPass, switchbacks.length - 1));
    challengeHold = 0;
    stuckTimer = 0;
    const ch = switchbacks[challengeIndex];
    challengeToleranceDeg = ch.toleranceDeg;
    challengeHoldRequired = ch.holdRequired;
    updateHUD();
  }

  function startGame(startPass = 0) {
    resetGame(startPass);
    state = "playing";
    setOverlay(false);
    lastTime = performance.now();
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      setOverlay(
        true,
        "Paused",
        "Take a breath. Your inclinometer is holding steady.",
        "Resume"
      );
    } else if (state === "paused") {
      state = "playing";
      setOverlay(false);
      lastTime = performance.now();
    }
  }

  function loseLife(reasonX, reasonY, color) {
    lives -= 1;
    combo = 1;
    comboTimer = 0;
    screenShake = 10;
    playTone(150, 0.28, "sawtooth", 0.08);
    spawnBurst(reasonX, reasonY, color, 18);
    updateHUD();

    if (lives <= 0) {
      const failedLvl = getCurrentLevel();
      state = "gameover";
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
        updateHUD();
      }
      setOverlay(
        true,
        `Level ${failedLvl} Failed`,
        `Out of balance! Score: ${score}  |  Best: ${bestScore}  |  Unlocked: Lv.${unlockedLevel}`,
        `Retry Level ${failedLvl}`
      );
      return;
    }

    // Re-center the orb gently after a fall/hit
    orb.pos = 0;
    orb.vel = 0;
    beam.angle = 0;
    beam.angularVel = 0;
  }

  function getBeamPivot() {
    return {
      x: width / 2,
      y: height * 0.72,
    };
  }

  function getOrbWorldPos() {
    const pivot = getBeamPivot();
    const cos = Math.cos(beam.angle);
    const sin = Math.sin(beam.angle);
    const offsetY = -(beam.thickness / 2 + orb.radius);
    return {
      x: pivot.x + orb.pos * cos - offsetY * sin,
      y: pivot.y + orb.pos * sin + offsetY * cos,
    };
  }

  function spawnItem() {
    const margin = 48;
    const x = margin + Math.random() * (width - margin * 2);
    const levelBoost = getCurrentLevel() >= 2 ? 1 : 0;
    const hazardChance = Math.min(0.46, 0.18 + levelBoost * 0.08 + elapsed * 0.004);
    const isHazard = Math.random() < hazardChance;
    const speedBase = 120 + levelBoost * 32 + Math.min(180, elapsed * 3.5);

    items.push({
      x,
      y: -24,
      vy: speedBase + Math.random() * 55,
      radius: isHazard ? 14 : 12,
      type: isHazard ? "hazard" : "chrono",
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 3,
    });
  }

  function spawnBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 70 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        size: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function completeCurrentPass() {
    if (state !== "playing") return;
    const finishedLvl = getCurrentLevel();
    const isLevelEnd = challengeIndex === levelEndPass[finishedLvl];
    const finalAngle = Math.round((beam.angle * 180) / Math.PI);
    const targetDeg = switchbacks[challengeIndex % switchbacks.length].targetDeg;
    const finalAngleText = finalAngle === 0 ? "0°" : `${finalAngle > 0 ? "+" : ""}${finalAngle}°`;
    const targetText = targetDeg === 0 ? "0°" : `${targetDeg > 0 ? "+" : ""}${targetDeg}°`;

    challengeHold = 0;
    stuckTimer = 0;
    challengeIndex += 1;

    if (isLevelEnd) {
      completedLevel = finishedLvl;
      const timeTaken = Math.round(elapsed);
      score += (finishedLvl === 5 ? 200 : 100) * combo;
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
      }
      playTone(523, 0.14, "triangle", 0.08);
      setTimeout(() => playTone(659, 0.14, "triangle", 0.08), 110);
      setTimeout(() => playTone(784, 0.28, "triangle", 0.09), 220);

      if (finishedLvl >= 5) {
        state = "gameover";
        progressEl.textContent = "100%";
        setOverlay(
          true,
          "CHRONICLE MASTER!",
          `ALL FIVE LEVELS COMPLETED! Final Score: ${score}  |  Time: ${timeTaken}s  |  Actions: ${actionCount}`,
          "PLAY AGAIN"
        );
        restartBtn.textContent = "↺ Replay Level 5";
        return;
      }

      unlockedLevel = Math.max(unlockedLevel, finishedLvl + 1);
      localStorage.setItem(UNLOCKED_KEY, String(unlockedLevel));
      state = "levelwin";
      progressEl.textContent = "100%";
      setOverlay(
        true,
        `LEVEL ${finishedLvl} COMPLETED!`,
        `Congratulations! You balanced the inclinometer. Angle: ${finalAngleText} / Target: ${targetText}  |  Score: ${score}  |  Actions: ${actionCount}  |  Status: 100%`,
        `NEXT LEVEL →`
      );
      restartBtn.textContent = "↺ REPLAY LEVEL";
      return;
    }

    const nextChallenge = switchbacks[challengeIndex];
    challengeToleranceDeg = nextChallenge.toleranceDeg;
    challengeHoldRequired = nextChallenge.holdRequired;
    inkTime = Math.min(99, inkTime + 15);
    score += 50 * combo;
    combo = Math.min(8, combo + 1);
    comboTimer = 4.0;
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
    }
    const p = getBeamPivot();
    spawnBurst(p.x, p.y, "#f4c96b", 20);
    playTone(660, 0.12, "triangle", 0.08);
    setTimeout(() => playTone(880, 0.18, "triangle", 0.08), 90);
    updateHUD();
  }

  function update(dt) {
    elapsed += dt;

    if (screenShake > 0) {
      screenShake = Math.max(0, screenShake - dt * 28);
    }

    // Smoothly animate gravity rotation toward target 90° clockwise step
    const angleDiff = gravityTargetAngle - gravityDisplayAngle;
    gravityDisplayAngle += angleDiff * Math.min(1, dt * 6);
    if (gravityFlash > 0) {
      gravityFlash = Math.max(0, gravityFlash - dt);
    }

    // Remove unwanted time-based gravity rotation:
    // Gravity rotates strictly 90° clockwise after every 5 player actions (Level 3+).

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 1;
        updateHUD();
      }
    }

    // Beam tilt control with rotational inertia & orb-weight torque
    let targetInput = 0;
    if (input.pointerTilt !== null) {
      targetInput = input.pointerTilt;
    } else {
      if (input.left) targetInput -= 1;
      if (input.right) targetInput += 1;
    }

    // Move plumb bobs visibly along the beam with Q (Bob 1) / E (Bob 2)
    if (input.nudgeLeft) {
      plumbs[0].offset = plumbs[0].offset <= 0.35 ? 0.92 : plumbs[0].offset - 0.85 * dt;
    }
    if (input.nudgeRight) {
      plumbs[1].offset = plumbs[1].offset <= 0.35 ? 0.92 : plumbs[1].offset - 0.85 * dt;
    }

    // Balance torque includes orb position + both movable plumb-bobs
    const plumbTorque = (plumbs[1].offset - plumbs[0].offset) * 1.4;
    const inputTorque = targetInput * 4.2;
    const orbTorque = (orb.pos / Math.max(beam.halfLength, 1)) * 0.6;
    // No automatic self-centering: the beam stays where the player places it
    beam.angularVel += (inputTorque + orbTorque + plumbTorque) * dt;
    beam.angularVel *= Math.pow(0.02, dt); // smooth rotational damping
    beam.angle += beam.angularVel * dt;

    if (beam.angle > beam.maxAngle) {
      beam.angle = beam.maxAngle;
      beam.angularVel = Math.min(0, beam.angularVel) * -0.25;
    } else if (beam.angle < -beam.maxAngle) {
      beam.angle = -beam.maxAngle;
      beam.angularVel = Math.max(0, beam.angularVel) * -0.25;
    }

    // Update hanging plumb bobs with damped pendulum swing
    for (const p of plumbs) {
      const accel = -18 * Math.sin(p.angle) - p.side * beam.angularVel * 0.45;
      p.angVel += accel * dt;
      p.angVel *= Math.pow(0.22, dt);
      p.angle += p.angVel * dt;
      p.angle = Math.max(-0.55, Math.min(0.55, p.angle));
    }

    // Adjust beam length with W/S or Up/Down arrows
    const lengthSpeed = 120;
    const minLen = 130;
    const maxLen = Math.min(310, width * 0.42);
    if (input.lengthen) beam.halfLength = Math.min(maxLen, beam.halfLength + lengthSpeed * dt);
    if (input.shorten) beam.halfLength = Math.max(minLen, beam.halfLength - lengthSpeed * dt);

    // Orb rolling physics: realistic yet slow & controllable for beginners
    const gravity = 260;
    orb.vel += Math.sin(beam.angle - gravityDisplayAngle) * gravity * dt;
    if (input.nudgeLeft) orb.vel -= 320 * dt;
    if (input.nudgeRight) orb.vel += 320 * dt;
    orb.vel *= Math.pow(0.35, dt); // smooth rolling damping
    orb.pos += orb.vel * dt;
    orb.spin += (orb.vel * dt) / orb.radius;

    // Check if orb rolled off the beam
    if (Math.abs(orb.pos) > beam.halfLength + orb.radius * 0.5) {
      const world = getOrbWorldPos();
      loseLife(world.x, world.y, "#e05a47");
      return;
    }

    // Ink time countdown
    inkTime -= dt;
    if (inkTime <= 0) {
      const failedLvl = getCurrentLevel();
      inkTime = 0;
      state = "gameover";
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
      }
      updateHUD();
      setOverlay(
        true,
        `Level ${failedLvl} Failed`,
        `Out of ink! Score: ${score}  |  Best: ${bestScore}  |  Unlocked: Lv.${unlockedLevel}`,
        `Retry Level ${failedLvl}`
      );
      return;
    }

    // Update switchback grading challenge progress
    const currentChallenge = switchbacks[challengeIndex % switchbacks.length];
    challengeToleranceDeg = currentChallenge.toleranceDeg;
    challengeHoldRequired = currentChallenge.holdRequired;
    const currentDeg = (beam.angle * 180) / Math.PI;
    if (Math.abs(currentDeg - currentChallenge.targetDeg) <= challengeToleranceDeg) {
      stuckTimer = 0;
      challengeHold += dt;
      if (challengeHold >= challengeHoldRequired) {
        completeCurrentPass();
        return;
      }
    } else {
      stuckTimer += dt;
      challengeHold = Math.max(0, challengeHold - dt * 0.6);
    }

    // Spawn falling items
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnItem();
      const interval = Math.max(0.45, 1.05 - elapsed * 0.01);
      spawnTimer = interval + Math.random() * 0.25;
    }

    // Update items & collisions (against orb AND tilted beam)
    const orbWorld = getOrbWorldPos();
    const pivot = getBeamPivot();
    const cosB = Math.cos(beam.angle);
    const sinB = Math.sin(beam.angle);

    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      item.y += item.vy * dt;
      item.rot += item.rotSpeed * dt;

      // 1. Circle-vs-orb collision
      const dx = item.x - orbWorld.x;
      const dy = item.y - orbWorld.y;
      const hitDist = item.radius + orb.radius;

      if (dx * dx + dy * dy <= hitDist * hitDist) {
        if (item.type === "chrono") {
          score += 10 * combo;
          combo = Math.min(8, combo + 1);
          comboTimer = 3.2;
          if (score > bestScore) {
            bestScore = score;
            localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
          }
          spawnBurst(item.x, item.y, "#f4c96b", 12);
          playTone(520 + combo * 45, 0.14, "triangle", 0.07);
          updateHUD();
        } else {
          items.splice(i, 1);
          loseLife(item.x, item.y, "#e05a47");
          return;
        }
        items.splice(i, 1);
        continue;
      }

      // 2. Circle-vs-tilted-beam collision (hazards jolt the beam realistically)
      const relX = item.x - pivot.x;
      const relY = item.y - pivot.y;
      const localX = relX * cosB + relY * sinB;
      const localY = -relX * sinB + relY * cosB;
      if (
        item.type === "hazard" &&
        Math.abs(localX) <= beam.halfLength &&
        Math.abs(localY) <= beam.thickness / 2 + item.radius
      ) {
        // Apply rotational impact impulse based on where the hazard struck the beam
        const lever = localX / Math.max(beam.halfLength, 1);
        beam.angularVel += lever * 2.2;
        screenShake = Math.max(screenShake, 5);
        spawnBurst(item.x, item.y, "#b86b3a", 8);
        playTone(210, 0.12, "square", 0.04);
        items.splice(i, 1);
        continue;
      }

      if (item.y > height + 36) {
        items.splice(i, 1);
      }
    }

    // Spawn moving & fading marginalia ink hazards (Level 2+)
    const inkLevel = getCurrentLevel();
    if (inkLevel >= 2) {
      marginaliaTimer -= dt;
      if (marginaliaTimer <= 0) {
        const fromLeft = Math.random() < 0.5;
        marginalia.push({
          x: fromLeft ? -28 : width + 28,
          y: height * (0.28 + Math.random() * 0.46),
          vx: (fromLeft ? 1 : -1) * (48 + Math.random() * 38 + (inkLevel - 1) * 20),
          vy: (Math.random() - 0.5) * (inkLevel >= 4 ? 30 : 18),
          radius: inkLevel >= 4 ? 20 : 17,
          glyph: marginaliaGlyphs[Math.floor(Math.random() * marginaliaGlyphs.length)],
          age: 0,
          life: 6.5 + Math.random() * 2.5,
        });
        marginaliaTimer = Math.max(1.4, 4.2 - (inkLevel - 1) * 0.9) + Math.random() * 1.1;
      }
    }

    // Update marginalia ink & check collision against the orb when dark/solid
    for (let i = marginalia.length - 1; i >= 0; i -= 1) {
      const m = marginalia[i];
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      // Smooth fade-in → solid → fade-out envelope
      const t = m.age / m.life;
      const alpha = t < 0.2 ? t / 0.2 : t > 0.8 ? (1 - t) / 0.2 : 1;

      if (alpha > 0.45) {
        const dx = m.x - orbWorld.x;
        const dy = m.y - orbWorld.y;
        const hitDist = m.radius + orb.radius * 0.85;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          marginalia.splice(i, 1);
          loseLife(m.x, m.y, "#2b1d14");
          return;
        }
      }

      if (m.age >= m.life || m.x < -60 || m.x > width + 60) {
        marginalia.splice(i, 1);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }

    updateHUD();
  }

  function drawParchmentBackground() {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      Math.min(width, height) * 0.1,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    grad.addColorStop(0, "#f5e8c6");
    grad.addColorStop(0.58, "#e6cf9b");
    grad.addColorStop(1, "#c8a468");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle cartographic grid lines
    ctx.save();
    ctx.strokeStyle = "rgba(107, 71, 32, 0.11)";
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Inner double ink frame
    ctx.strokeStyle = "rgba(92, 59, 24, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10, 10, width - 20, height - 20);
    ctx.strokeStyle = "rgba(92, 59, 24, 0.2)";
    ctx.lineWidth = 1;
    ctx.strokeRect(15, 15, width - 30, height - 30);

    // Faint compass rose in top-left corner
    const cx = 62;
    const cy = 62;
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(92, 59, 24, 0.28)";
    ctx.fillStyle = "rgba(139, 46, 33, 0.26)";
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(4, -5);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(-4, -5);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawMountainPaths() {
    ctx.save();

    // Distant ridge (Level 2: twin peaks, Level 3: jagged triple alpine crags)
    const lvl = getCurrentLevel();
    const isLevel2 = lvl >= 2;
    const isLevel3 = lvl >= 3;
    ctx.fillStyle = isLevel3
      ? "rgba(86, 66, 52, 0.42)"
      : isLevel2
        ? "rgba(116, 94, 68, 0.34)"
        : "rgba(148, 114, 70, 0.28)";
    ctx.strokeStyle = isLevel3
      ? "rgba(52, 34, 22, 0.58)"
      : isLevel2
        ? "rgba(74, 52, 28, 0.48)"
        : "rgba(96, 66, 34, 0.38)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, height);
    if (isLevel3) {
      ctx.lineTo(0, height * 0.48);
      ctx.lineTo(width * 0.1, height * 0.22);
      ctx.lineTo(width * 0.22, height * 0.46);
      ctx.lineTo(width * 0.34, height * 0.16);
      ctx.lineTo(width * 0.48, height * 0.42);
      ctx.lineTo(width * 0.62, height * 0.14);
      ctx.lineTo(width * 0.74, height * 0.4);
      ctx.lineTo(width * 0.88, height * 0.2);
      ctx.lineTo(width, height * 0.44);
    } else if (isLevel2) {
      ctx.lineTo(0, height * 0.56);
      ctx.lineTo(width * 0.12, height * 0.34);
      ctx.lineTo(width * 0.24, height * 0.52);
      ctx.lineTo(width * 0.38, height * 0.24);
      ctx.lineTo(width * 0.52, height * 0.46);
      ctx.lineTo(width * 0.68, height * 0.22);
      ctx.lineTo(width * 0.84, height * 0.44);
      ctx.lineTo(width * 0.94, height * 0.3);
      ctx.lineTo(width, height * 0.46);
    } else {
      ctx.lineTo(0, height * 0.62);
      ctx.lineTo(width * 0.14, height * 0.44);
      ctx.lineTo(width * 0.28, height * 0.56);
      ctx.lineTo(width * 0.46, height * 0.32);
      ctx.lineTo(width * 0.62, height * 0.5);
      ctx.lineTo(width * 0.78, height * 0.36);
      ctx.lineTo(width * 0.92, height * 0.52);
      ctx.lineTo(width, height * 0.44);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Near ridge
    ctx.fillStyle = "rgba(122, 86, 48, 0.3)";
    ctx.strokeStyle = "rgba(74, 48, 22, 0.48)";
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, height * 0.76);
    ctx.lineTo(width * 0.18, height * 0.62);
    ctx.lineTo(width * 0.33, height * 0.7);
    ctx.lineTo(width * 0.52, height * 0.54);
    ctx.lineTo(width * 0.72, height * 0.68);
    ctx.lineTo(width * 0.88, height * 0.58);
    ctx.lineTo(width, height * 0.66);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Winding dashed mountain path on the left slope
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = "rgba(124, 31, 22, 0.58)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(width * 0.04, height * 0.92);
    ctx.bezierCurveTo(
      width * 0.14, height * 0.82,
      width * 0.1, height * 0.72,
      width * 0.21, height * 0.66
    );
    ctx.bezierCurveTo(
      width * 0.3, height * 0.61,
      width * 0.28, height * 0.48,
      width * 0.46, height * 0.33
    );
    ctx.stroke();

    // Winding dashed mountain path on the right slope
    ctx.beginPath();
    ctx.moveTo(width * 0.96, height * 0.92);
    ctx.bezierCurveTo(
      width * 0.84, height * 0.82,
      width * 0.88, height * 0.71,
      width * 0.76, height * 0.65
    );
    ctx.bezierCurveTo(
      width * 0.66, height * 0.6,
      width * 0.72, height * 0.46,
      width * 0.78, height * 0.37
    );
    ctx.stroke();
    ctx.setLineDash([]);

    // Small crimson flag(s) at the summit(s)
    const sx = isLevel2 ? width * 0.38 : width * 0.46;
    const sy = isLevel2 ? height * 0.24 : height * 0.32;
    ctx.strokeStyle = "#4a3016";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy - 20);
    ctx.stroke();
    ctx.fillStyle = "#8e2b20";
    ctx.beginPath();
    ctx.moveTo(sx, sy - 20);
    ctx.lineTo(sx + 14, sy - 15);
    ctx.lineTo(sx, sy - 10);
    ctx.closePath();
    ctx.fill();

    // Extra Level 2 summit flag & high-ridge connecting switchback trail
    if (isLevel2) {
      const sx2 = width * 0.68;
      const sy2 = height * 0.22;
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = "rgba(124, 31, 22, 0.5)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 4);
      ctx.quadraticCurveTo(width * 0.53, height * 0.48, sx2, sy2 + 4);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#4a3016";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx2, sy2);
      ctx.lineTo(sx2, sy2 - 20);
      ctx.stroke();
      ctx.fillStyle = "#2e7d5a";
      ctx.beginPath();
      ctx.moveTo(sx2, sy2 - 20);
      ctx.lineTo(sx2 + 14, sy2 - 15);
      ctx.lineTo(sx2, sy2 - 10);
      ctx.closePath();
      ctx.fill();
    }

    // Level 3 third golden summit beacon flag
    if (isLevel3) {
      const sx3 = width * 0.88;
      const sy3 = height * 0.2;
      ctx.strokeStyle = "#3a2510";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx3, sy3);
      ctx.lineTo(sx3, sy3 - 22);
      ctx.stroke();
      ctx.fillStyle = "#d9a441";
      ctx.beginPath();
      ctx.moveTo(sx3, sy3 - 22);
      ctx.lineTo(sx3 + 15, sy3 - 17);
      ctx.lineTo(sx3, sy3 - 12);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  function drawInclinometerDial(pivot) {
    const dialRadius = beam.halfLength + 24;
    ctx.save();

    // Outer brass arc
    ctx.strokeStyle = "rgba(107, 71, 32, 0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pivot.x, pivot.y, dialRadius, Math.PI * 1.05, Math.PI * 1.95, false);
    ctx.stroke();

    ctx.strokeStyle = "rgba(107, 71, 32, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pivot.x, pivot.y, dialRadius - 18, Math.PI * 1.08, Math.PI * 1.92, false);
    ctx.stroke();

    // Degree tick marks & labels
    ctx.font = "600 10px Georgia, serif";
    ctx.fillStyle = "#5c3b18";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let deg = -60; deg <= 60; deg += 10) {
      const rad = ((deg - 90) * Math.PI) / 180;
      const isMajor = deg % 30 === 0;
      const inner = isMajor ? dialRadius - 14 : dialRadius - 7;
      ctx.strokeStyle = isMajor ? "#5c3b18" : "rgba(92, 59, 24, 0.45)";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(pivot.x + Math.cos(rad) * inner, pivot.y + Math.sin(rad) * inner);
      ctx.lineTo(pivot.x + Math.cos(rad) * dialRadius, pivot.y + Math.sin(rad) * dialRadius);
      ctx.stroke();

      if (isMajor) {
        const labelR = dialRadius + 14;
        ctx.fillText(
          `${deg}°`,
          pivot.x + Math.cos(rad) * labelR,
          pivot.y + Math.sin(rad) * labelR
        );
      }
    }

    // Target switchback grade marker notch on the outer brass arc
    const currentChallenge = switchbacks[challengeIndex % switchbacks.length];
    const targetRad = ((currentChallenge.targetDeg - 90) * Math.PI) / 180;
    const isMatched =
      Math.abs((beam.angle * 180) / Math.PI - currentChallenge.targetDeg) <=
      challengeToleranceDeg;
    const mx = pivot.x + Math.cos(targetRad) * dialRadius;
    const my = pivot.y + Math.sin(targetRad) * dialRadius;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(targetRad + Math.PI / 2);
    ctx.fillStyle = isMatched ? "#2e7d5a" : "#c48422";
    ctx.strokeStyle = "#3a2510";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(-7, 4);
    ctx.lineTo(7, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Central vertical plumb reference line below the pivot
    const refLen = Math.min(height - pivot.y - 44, 86);
    const balanced = absDeg <= 5;
    ctx.strokeStyle = balanced ? "rgba(46, 125, 90, 0.7)" : "rgba(142, 43, 32, 0.65)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pivot.x, pivot.y);
    ctx.lineTo(pivot.x, pivot.y + refLen);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small brass teardrop plumb bob on center reference
    drawPlumbBobShape(pivot.x, pivot.y + refLen, 7, 13, 0, balanced ? "balanced" : absDeg <= 15 ? "warn" : "unbalanced");

    // Balance status label beneath central plumb bob
    ctx.fillStyle = balanced ? "#1f5c41" : "#7c1f16";
    ctx.font = "700 10px Georgia, serif";
    ctx.fillText(balanced ? "BALANCED" : "UNBALANCED", pivot.x, pivot.y + refLen + 22);

    // Angle readout badge directly under the dial
    const degVal = Math.round((beam.angle * 180) / Math.PI);
    const absDeg = Math.abs(degVal);
    const label = absDeg <= 1 ? "0° LEVEL" : `${degVal > 0 ? "+" : ""}${degVal}°`;
    ctx.fillStyle = "rgba(245, 232, 198, 0.9)";
    ctx.strokeStyle = absDeg <= 5 ? "#2e7d5a" : absDeg <= 15 ? "#8b5a24" : "#8e2b20";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pivot.x - 42, pivot.y - dialRadius - 30, 84, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = absDeg <= 5 ? "#1f5c41" : absDeg <= 15 ? "#3a2510" : "#7c1f16";
    ctx.font = "700 11px Georgia, serif";
    ctx.fillText(label, pivot.x, pivot.y - dialRadius - 19);

    ctx.restore();
  }

  function drawRotatingInclinometer(pivot) {
    const r = 34;
    const degVal = Math.round((beam.angle * 180) / Math.PI);
    const absDeg = Math.abs(degVal);

    ctx.save();
    ctx.translate(pivot.x, pivot.y);

    // Outer brass bezel (rotates with the beam)
    ctx.save();
    ctx.rotate(beam.angle);

    // Parchment-glass face
    const faceGrad = ctx.createRadialGradient(0, -6, 4, 0, 0, r);
    faceGrad.addColorStop(0, "rgba(255, 250, 232, 0.96)");
    faceGrad.addColorStop(1, "rgba(222, 197, 146, 0.94)");
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Balance-zone arc near 0° (top of the dial)
    ctx.strokeStyle = absDeg <= 5 ? "rgba(46, 125, 90, 0.65)" : "rgba(46, 125, 90, 0.35)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, r - 6, -Math.PI / 2 - 0.14, -Math.PI / 2 + 0.14);
    ctx.stroke();

    // Rotating degree ticks around the inner rim
    for (let deg = -30; deg <= 30; deg += 5) {
      const a = -Math.PI / 2 + (deg * Math.PI) / 180;
      const major = deg % 15 === 0;
      const inner = major ? r - 11 : r - 7;
      ctx.strokeStyle = deg === 0 ? "#2e7d5a" : major ? "#4a3016" : "rgba(74, 48, 22, 0.45)";
      ctx.lineWidth = deg === 0 ? 2.2 : major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
      ctx.stroke();
    }

    // Brass rim ring
    ctx.strokeStyle = "#6b4720";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#f0c869";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Fixed true-vertical needle pointing up toward 0°
    ctx.strokeStyle = absDeg <= 5 ? "#2e7d5a" : absDeg <= 15 ? "#b36b18" : "#8e2b20";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(0, -r + 5);
    ctx.stroke();

    // Needle tip triangle
    ctx.fillStyle = absDeg <= 5 ? "#2e7d5a" : absDeg <= 15 ? "#b36b18" : "#8e2b20";
    ctx.beginPath();
    ctx.moveTo(0, -r + 2);
    ctx.lineTo(-4, -r + 10);
    ctx.lineTo(4, -r + 10);
    ctx.closePath();
    ctx.fill();

    // Center pivot cap
    ctx.fillStyle = "#d9a441";
    ctx.strokeStyle = "#3e270d";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawPlumbBobShape(x, y, rx, h, tilt, status = "warn") {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);

    // Subtle status halo around the plumb bob
    if (status === "balanced" || status === "unbalanced") {
      ctx.fillStyle = status === "balanced"
        ? "rgba(46, 125, 90, 0.22)"
        : "rgba(180, 52, 38, 0.22)";
      ctx.beginPath();
      ctx.arc(0, h * 0.45, rx + 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Brass teardrop bob (tinted by balance state)
    const bobGrad = ctx.createLinearGradient(-rx, 0, rx, 0);
    if (status === "balanced") {
      bobGrad.addColorStop(0, "#1d573d");
      bobGrad.addColorStop(0.45, "#59c496");
      bobGrad.addColorStop(1, "#194a34");
    } else if (status === "unbalanced") {
      bobGrad.addColorStop(0, "#661810");
      bobGrad.addColorStop(0.45, "#e05a47");
      bobGrad.addColorStop(1, "#52130c");
    } else {
      bobGrad.addColorStop(0, "#7c541c");
      bobGrad.addColorStop(0.45, "#f0c869");
      bobGrad.addColorStop(1, "#6b4416");
    }
    ctx.fillStyle = bobGrad;
    ctx.strokeStyle = "#3e270d";
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.quadraticCurveTo(rx, h * 0.25, rx * 0.65, 0);
    ctx.lineTo(-rx * 0.65, 0);
    ctx.quadraticCurveTo(-rx, h * 0.25, 0, h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Small cap ring
    ctx.beginPath();
    ctx.arc(0, -1, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "#d9a441";
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawBackground(pivot) {
    drawParchmentBackground();
    drawMountainPaths();
    drawInclinometerDial(pivot);
  }

  function drawBeamAndOrb(pivot) {
    ctx.save();
    ctx.translate(pivot.x, pivot.y);
    ctx.rotate(beam.angle);

    // Beam shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.roundRect(
      -beam.halfLength,
      -beam.thickness / 2 + 5,
      beam.halfLength * 2,
      beam.thickness,
      7
    );
    ctx.fill();

    // Brass beam
    const grad = ctx.createLinearGradient(0, -beam.thickness / 2, 0, beam.thickness / 2);
    grad.addColorStop(0, "#f4c96b");
    grad.addColorStop(0.5, "#d9a441");
    grad.addColorStop(1, "#8e6420");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(
      -beam.halfLength,
      -beam.thickness / 2,
      beam.halfLength * 2,
      beam.thickness,
      7
    );
    ctx.fill();

    // End caps
    ctx.fillStyle = "#5f4316";
    ctx.beginPath();
    ctx.arc(-beam.halfLength + 6, 0, 3.5, 0, Math.PI * 2);
    ctx.arc(beam.halfLength - 6, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Orb sitting on top of the beam
    const orbY = -(beam.thickness / 2 + orb.radius);
    const orbGrad = ctx.createRadialGradient(
      orb.pos - 5,
      orbY - 5,
      2,
      orb.pos,
      orbY,
      orb.radius
    );
    orbGrad.addColorStop(0, "#e6fffd");
    orbGrad.addColorStop(0.45, "#4dc0b5");
    orbGrad.addColorStop(1, "#1e6e67");
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(orb.pos, orbY, orb.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Rolling brass band on the orb so rotation is visually clear
    ctx.save();
    ctx.translate(orb.pos, orbY);
    ctx.rotate(orb.spin);
    ctx.strokeStyle = "rgba(244, 201, 107, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-orb.radius + 3, 0);
    ctx.lineTo(orb.radius - 3, 0);
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Rotating brass inclinometer mounted at the pivot
    drawRotatingInclinometer(pivot);

    // Hanging plumb bobs suspended from both ends of the tilting beam
    const cos = Math.cos(beam.angle);
    const sin = Math.sin(beam.angle);
    const degAbs = Math.abs(Math.round((beam.angle * 180) / Math.PI));
    const bobStatus = degAbs <= 5 ? "balanced" : degAbs <= 15 ? "warn" : "unbalanced";

    for (const p of plumbs) {
      const anchorX = pivot.x + p.side * (beam.halfLength * p.offset) * cos;
      const anchorY = pivot.y + p.side * (beam.halfLength * p.offset) * sin;
      const bobX = anchorX + Math.sin(p.angle) * p.length;
      const bobY = anchorY + Math.cos(p.angle) * p.length;

      // Dashed true-gravity vertical reference line under each anchor
      ctx.save();
      ctx.strokeStyle = "rgba(74, 48, 22, 0.28)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(anchorX, anchorY + p.length + 12);
      ctx.stroke();
      ctx.setLineDash([]);

      // Live swinging cord
      ctx.strokeStyle = bobStatus === "balanced" ? "#1f5c41" : bobStatus === "unbalanced" ? "#7c1f16" : "rgba(62, 39, 13, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(bobX, bobY);
      ctx.stroke();
      ctx.restore();

      drawPlumbBobShape(bobX, bobY, 8, 16, -p.angle, bobStatus);
    }
  }

  function drawItems() {
    for (const item of items) {
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rot);

      if (item.type === "chrono") {
        // Golden diamond chrono
        ctx.fillStyle = "#f4c96b";
        ctx.strokeStyle = "#fff1c1";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -item.radius);
        ctx.lineTo(item.radius * 0.85, 0);
        ctx.lineTo(0, item.radius);
        ctx.lineTo(-item.radius * 0.85, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Spiked iron weight hazard
        ctx.fillStyle = "#e05a47";
        ctx.strokeStyle = "#7a2318";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const r = i % 2 === 0 ? item.radius + 2 : item.radius * 0.58;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    if (screenShake > 0) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
    }

    const pivot = getBeamPivot();
    drawBackground(pivot);
    drawMarginalia();
    drawItems();
    drawBeamAndOrb(pivot);
    drawParticles();
    drawChallengeBanner();
    drawGravityIndicator();

    ctx.restore();
  }

  function drawMarginalia() {
    for (const m of marginalia) {
      const t = m.age / m.life;
      const alpha = Math.max(0, t < 0.2 ? t / 0.2 : t > 0.8 ? (1 - t) / 0.2 : 1);
      const dangerous = alpha > 0.45;

      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.globalAlpha = alpha * 0.92;

      // Dark sepia ink blot halo
      const blotGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, m.radius + 5);
      blotGrad.addColorStop(0, "rgba(38, 24, 16, 0.92)");
      blotGrad.addColorStop(0.6, dangerous ? "rgba(74, 24, 18, 0.55)" : "rgba(62, 42, 26, 0.35)");
      blotGrad.addColorStop(1, "rgba(38, 24, 16, 0)");
      ctx.fillStyle = blotGrad;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 5, 0, Math.PI * 2);
      ctx.fill();

      // Faint warning ring when solid enough to damage the orb
      if (dangerous) {
        ctx.strokeStyle = "rgba(142, 43, 32, 0.65)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Medieval marginalia glyph
      ctx.fillStyle = "#f4e2bc";
      ctx.font = "700 14px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(m.glyph, 0, 1);

      ctx.restore();
    }
  }

  function drawGravityIndicator() {
    if (getCurrentLevel() < 2) return;
    const cx = width - 54;
    const cy = 54;
    const r = 26;
    const pulse = gravityFlash > 0 ? 1 + Math.sin(gravityFlash * 14) * 0.14 : 1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // Outer highlight ring during a 90° rotation
    if (gravityFlash > 0) {
      ctx.strokeStyle = `rgba(142, 43, 32, ${Math.min(0.85, gravityFlash * 0.6)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Parchment dial face
    ctx.fillStyle = "rgba(245, 232, 198, 0.92)";
    ctx.strokeStyle = gravityFlash > 0 ? "#8e2b20" : "#6b4720";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated rotating gravity arrow
    ctx.save();
    ctx.rotate(gravityDisplayAngle);
    ctx.strokeStyle = "#8e2b20";
    ctx.fillStyle = "#8e2b20";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(0, 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(-6, 6);
    ctx.lineTo(6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Label below dial
    ctx.fillStyle = "#3a2510";
    ctx.font = "700 9px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`G: ${gravityLabels[gravityStep]}`, 0, r + 13);

    // Next-shift countdown pips (actions remaining before next 90° turn)
    const mod = actionCount % 5;
    ctx.fillStyle = "#6b4720";
    ctx.font = "600 9px Georgia, serif";
    ctx.fillText(`${5 - mod} left`, 0, r + 24);

    ctx.restore();
  }

  function drawChallengeBanner() {
    const ch = switchbacks[challengeIndex % switchbacks.length];
    const progress = Math.min(1, challengeHold / Math.max(0.1, challengeHoldRequired));
    const bw = Math.min(340, width - 36);
    const bx = width / 2 - bw / 2;
    const by = 14;
    const bh = ch.hint ? 62 : 46;

    ctx.save();
    ctx.fillStyle = "rgba(245, 232, 198, 0.92)";
    ctx.strokeStyle = "#6b4720";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    const targetLabel =
      ch.targetDeg === 0 ? "0° LEVEL" : `${ch.targetDeg > 0 ? "+" : ""}${ch.targetDeg}°`;

    ctx.fillStyle = "#3a2510";
    ctx.font = "700 11px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      `LVL ${getCurrentLevel()} · PASS ${challengeIndex + 1}: ${ch.name.toUpperCase()}  ·  GRADE ${targetLabel}`,
      width / 2,
      by + 15
    );

    // Hold-progress bar
    const pad = 16;
    const barW = bw - pad * 2;
    const barH = 8;
    const barX = bx + pad;
    const barY = by + 27;
    ctx.fillStyle = "rgba(107, 71, 32, 0.22)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();

    if (progress > 0) {
      ctx.fillStyle = progress >= 0.95 ? "#2e7d5a" : "#c48422";
      ctx.beginPath();
      ctx.roundRect(barX, barY, Math.max(8, barW * progress), barH, 4);
      ctx.fill();
    }

    // Always show exact real-time status: MOVE LEFT / MOVE RIGHT / TARGET MATCHED!
    const currentDeg = (beam.angle * 180) / Math.PI;
    const diff = ch.targetDeg - currentDeg;
    let hintText = ch.hint;
    const onTarget = Math.abs(diff) <= challengeToleranceDeg;
    if (onTarget) {
      hintText = "TARGET MATCHED! · KEEP BALANCED · PROGRESS INCREASING";
    } else if (diff > 0) {
      hintText = `MOVE RIGHT →  (Current: ${Math.round(currentDeg)}°  |  Target: ${targetLabel})`;
    } else {
      hintText = `← MOVE LEFT  (Current: ${Math.round(currentDeg)}°  |  Target: ${targetLabel})`;
    }
    ctx.fillStyle = onTarget ? "#1f5c41" : "#5c3b18";
    ctx.font = onTarget ? "700 11px Georgia, serif" : "700 11px Georgia, serif";
    ctx.fillText(hintText, width / 2, by + 48);

    ctx.restore();
  }

  function loop(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    if (state === "playing") {
      update(dt);
    }

    draw();
    requestAnimationFrame(loop);
  }

  // Event listeners
  window.addEventListener("resize", resize);

  // Single action counter shared across keyboard, mouse, and on-screen buttons
  function registerAction() {
    if (state !== "playing") return;
    actionCount += 1;
    // Gravity rotates strictly 90° clockwise after every 5 valid actions (Level 2+)
    if (getCurrentLevel() >= 2 && actionCount % 5 === 0) {
      gravityStep = (gravityStep + 1) % 4;
      gravityTargetAngle += Math.PI / 2;
      gravityFlash = 1.6;
      screenShake = Math.max(screenShake, 6);
      playTone(260, 0.16, "sawtooth", 0.05);
      setTimeout(() => playTone(195, 0.22, "triangle", 0.06), 110);
    }
    updateHUD();
  }

  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (!e.repeat && state === "playing") {
      if (
        key === "arrowleft" ||
        key === "a" ||
        key === "arrowright" ||
        key === "d" ||
        key === "arrowup" ||
        key === "w" ||
        key === "arrowdown" ||
        key === "s" ||
        key === "q" ||
        key === "e" ||
        key === " "
      ) {
        registerAction();
      }
    }
    if (key === "arrowleft" || key === "a") input.left = true;
    if (key === "arrowright" || key === "d") input.right = true;
    if (key === "arrowup" || key === "w") input.lengthen = true;
    if (key === "arrowdown" || key === "s") input.shorten = true;
    if (key === "q") input.nudgeLeft = true;
    if (key === "e") input.nudgeRight = true;
    if (key === " " && state === "playing") {
      e.preventDefault();
      confirmAlignment();
    }
    if (key === "p") togglePause();
    if (key === "r" && (state === "playing" || state === "gameover" || state === "paused" || state === "levelwin")) {
      startGame(levelStartPass[getCurrentLevel()]);
    }
  });

  window.addEventListener("keyup", (e) => {
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") input.left = false;
    if (key === "arrowright" || key === "d") input.right = false;
    if (key === "arrowup" || key === "w") input.lengthen = false;
    if (key === "arrowdown" || key === "s") input.shorten = false;
    if (key === "q") input.nudgeLeft = false;
    if (key === "e") input.nudgeRight = false;
  });

  // Mouse wheel fine-rotates the inclinometer beam
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (state !== "playing") return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.035 : -0.035;
      beam.angle = Math.max(-beam.maxAngle, Math.min(beam.maxAngle, beam.angle + delta));
      registerAction();
    },
    { passive: false }
  );

  // Pointer drag/tilt support on canvas
  function updatePointerTilt(clientX) {
    const rect = canvas.getBoundingClientRect();
    const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
    input.pointerTilt = Math.max(-1, Math.min(1, norm));
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state !== "playing") return;
    canvas.setPointerCapture(e.pointerId);
    updatePointerTilt(e.clientX);
    registerAction();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (input.pointerTilt === null) return;
    updatePointerTilt(e.clientX);
  });

  canvas.addEventListener("pointerup", () => {
    input.pointerTilt = null;
  });

  canvas.addEventListener("pointercancel", () => {
    input.pointerTilt = null;
  });

  // Touch & mouse buttons: apply an immediate visible step on every click/tap
  // AND support continuous smooth movement while held down.
  const STEP_ANGLE = (2.5 * Math.PI) / 180; // 2.5° visible step per tap
  const STEP_PLUMB = 0.12; // visible slide per tap

  function applyInstantStep(key) {
    if (state !== "playing") return;
    if (key === "left") {
      beam.angle = Math.max(-beam.maxAngle, beam.angle - STEP_ANGLE);
      beam.angularVel -= 0.45;
    } else if (key === "right") {
      beam.angle = Math.min(beam.maxAngle, beam.angle + STEP_ANGLE);
      beam.angularVel += 0.45;
    } else if (key === "nudgeLeft") {
      plumbs[0].offset = plumbs[0].offset <= 0.35 ? 0.92 : Math.max(0.35, plumbs[0].offset - STEP_PLUMB);
      plumbs[0].angVel -= 1.4;
    } else if (key === "nudgeRight") {
      plumbs[1].offset = plumbs[1].offset <= 0.35 ? 0.92 : Math.max(0.35, plumbs[1].offset - STEP_PLUMB);
      plumbs[1].angVel += 1.4;
    }
    updateHUD();
    draw();
  }

  const bindHold = (btn, key) => {
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (state !== "playing") return;
      if (!input[key]) {
        registerAction();
        applyInstantStep(key);
      }
      input[key] = true;
    });
    const release = () => {
      input[key] = false;
    };
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointerleave", release);
    btn.addEventListener("pointercancel", release);
  };
  bindHold(tiltLeftBtn, "left");
  bindHold(tiltRightBtn, "right");
  bindHold(nudgeLeftBtn, "nudgeLeft");
  bindHold(nudgeRightBtn, "nudgeRight");
  // Confirm alignment: immediately completes the current pass when aligned inside
  // the target tolerance, or gives feedback if still off target.
  function confirmAlignment() {
    if (state !== "playing") return;
    const ch = switchbacks[challengeIndex % switchbacks.length];
    const currentDeg = (beam.angle * 180) / Math.PI;
    if (Math.abs(currentDeg - ch.targetDeg) <= challengeToleranceDeg) {
      completeCurrentPass();
    } else {
      screenShake = Math.max(screenShake, 4);
      playTone(190, 0.12, "square", 0.05);
      updateHUD();
    }
  }

  zeroLevelBtn.addEventListener("click", () => {
    if (state !== "playing") return;
    beam.angle = 0;
    beam.angularVel = 0;
    registerAction();
    playTone(440, 0.08, "triangle", 0.05);
  });

  levelBeamBtn.addEventListener("click", () => {
    if (state !== "playing") return;
    registerAction();
    confirmAlignment();
  });

  startBtn.addEventListener("click", () => {
    playTone(392, 0.09, "triangle", 0.06);
    if (state === "paused") {
      togglePause();
    } else if (state === "levelwin") {
      // Advance directly to the newly unlocked level
      startGame(challengeIndex);
    } else if (state === "gameover") {
      // Retry the failed level if not a full victory, else restart from Level 1
      const retryStart = overlayTitleEl.textContent.includes("MASTER")
        ? 0
        : levelStartPass[getCurrentLevel()];
      startGame(retryStart);
    } else {
      startGame(0);
    }
  });

  instructionsBtn.addEventListener("click", () => {
    playTone(330, 0.08, "triangle", 0.05);
    menuView.hidden = true;
    levelsView.hidden = true;
    instructionsView.hidden = false;
  });

  backBtn.addEventListener("click", () => {
    playTone(294, 0.08, "triangle", 0.05);
    instructionsView.hidden = true;
    menuView.hidden = false;
  });

  levelsBtn.addEventListener("click", () => {
    playTone(330, 0.08, "triangle", 0.05);
    updateLevelButtons();
    menuView.hidden = true;
    instructionsView.hidden = true;
    levelsView.hidden = false;
  });

  levelsBackBtn.addEventListener("click", () => {
    playTone(294, 0.08, "triangle", 0.05);
    levelsView.hidden = true;
    menuView.hidden = false;
  });

  for (const btn of levelBtns) {
    btn.addEventListener("click", () => {
      const lvl = Number(btn.dataset.level);
      if (lvl > unlockedLevel) return;
      playTone(440, 0.09, "triangle", 0.06);
      startGame(levelStartPass[lvl]);
    });
  }

  restartBtn.addEventListener("click", () => {
    playTone(392, 0.09, "triangle", 0.06);
    const replayLvl = state === "levelwin" ? completedLevel : getCurrentLevel();
    startGame(levelStartPass[replayLvl]);
  });

  menuBtn.addEventListener("click", () => {
    playTone(294, 0.08, "triangle", 0.05);
    state = "menu";
    resetGame(0);
    setOverlay(
      true,
      "Chronicle Inclinometer",
      "Balance the brass beam to guide the celestial orb, gather falling golden chronos, and avoid iron weights.",
      "Play"
    );
  });

  soundBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem(SOUND_KEY, soundEnabled ? "on" : "off");
    updateSoundButton();
    if (soundEnabled) {
      playTone(440, 0.1, "triangle", 0.06);
    }
  });

  pauseBtn.addEventListener("click", () => {
    if (state === "playing" || state === "paused") {
      togglePause();
    }
  });

  // Init
  updateSoundButton();
  resize();
  updateHUD();
  lastTime = performance.now();
  requestAnimationFrame(loop);
})();
