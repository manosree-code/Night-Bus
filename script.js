/**
 * Night Bus — Core Game Structure
 * Clean, modular 2D HTML5 Canvas horror game scaffold.
 * Runs directly in any browser with zero external dependencies.
 */
(() => {
  "use strict";

  // =========================================================================
  // 1. CONFIGURATION
  // =========================================================================
  const CONFIG = {
    width: 1280,
    height: 720,
    maxDelta: 0.05, // Clamp dt to prevent tab-switch jumps

    // Player-controlled night bus geometry & physics
    bus: {
      width: 316,
      height: 102,
      startX: 250,
      startY: 586,
      minX: 120,
      maxX: 520,
      minY: 536,
      maxY: 676,
      steerSpeed: 190,
      moveXSpeed: 210,
      roadSpeed: 420,
      minSpeed: 180,
      maxSpeed: 680,
      batteryDrainPerSec: 0.85,
      batteryRechargePerSec: 4.0,
      sanityDrainInDark: 3.0,
      sanityRecoverInLight: 2.2,
    },

    // Route & atmosphere
    routeDurationSec: 120,
    level2StopTimer: 12,
    level2SpeedMultiplier: 1.55,
    level3StopTimer: 16,
    level3SpeedMultiplier: 1.85,
    level4StopTimer: 10,
    level4SpeedMultiplier: 2.15,
    level5StopTimer: 9,
    level5SpeedMultiplier: 2.3,
    streetlightInterval: 980,
    rainCount: 165,
    treeCount: 44,
    poleCount: 8,
    fogCount: 18,
  };

  // Game modes
  const GAME_STATE = {
    TITLE: "TITLE",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    GAMEOVER: "GAMEOVER",
    VICTORY: "VICTORY",
  };

  // =========================================================================
  // 2. DOM REFERENCES & CANVAS SETUP
  // =========================================================================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // Offscreen lighting buffer for smooth darkness mask & flashlight carving
  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = CONFIG.width;
  lightCanvas.height = CONFIG.height;
  const lightCtx = lightCanvas.getContext("2d");

  const ui = {
    hud: document.getElementById("hud"),
    hudLevel: document.getElementById("hud-level"),
    hudKm: document.getElementById("hud-km"),
    hudScore: document.getElementById("hud-score"),
    hudStop: document.getElementById("hud-stop"),
    hudSafeStops: document.getElementById("hud-safe-stops"),
    hudStatus: document.getElementById("hud-status"),
    hudMessage: document.getElementById("hud-message"),
    stopBtn: document.getElementById("stop-btn"),
    lightsBtn: document.getElementById("lights-btn"),
    muteBtn: document.getElementById("mute-btn"),
    volumeSlider: document.getElementById("volume-slider"),
    batteryFill: document.getElementById("battery-fill"),
    sanityFill: document.getElementById("sanity-fill"),
    titleScreen: document.getElementById("title-screen"),
    pauseScreen: document.getElementById("pause-screen"),
    gameoverScreen: document.getElementById("gameover-screen"),
    gameoverTitle: document.getElementById("gameover-title"),
    gameoverReason: document.getElementById("gameover-reason"),
    gameoverScore: document.getElementById("gameover-score"),
    victoryScreen: document.getElementById("victory-screen"),
    victoryScore: document.getElementById("victory-score"),
    victoryRestartBtn: document.getElementById("victory-restart-btn"),
    startBtn: document.getElementById("start-btn"),
    resumeBtn: document.getElementById("resume-btn"),
    restartPauseBtn: document.getElementById("restart-pause-btn"),
    restartBtn: document.getElementById("restart-btn"),
  };

  // =========================================================================
  // 3. GAME STATE & WORLD DATA
  // =========================================================================
  const input = {
    keys: new Set(),
    mouseX: CONFIG.width * 0.68,
    mouseY: CONFIG.height * 0.52,
    pointerInside: false,
  };

  const state = {
    mode: GAME_STATE.TITLE,
    time: 0,
    roadOffset: 0,
    busBounce: 0,
    routeTimer: CONFIG.routeDurationSec,
    powerDipTimer: 4.5,
    powerDipDuration: 0,
    messageText: "",
    messageTimer: 0,
    bus: {
      x: 250,
      y: 586,
      vx: 0,
      vy: 0,
      speed: 420,
      pitch: 0,
      braking: false,
      headlightsOn: true,
      battery: 100,
      sanity: 100,
    },
    cabinFlickerOffset: 0.8,
    trees: [],
    poles: [],
    rain: [],
    streetlights: [],
    fogBanks: [],
    roadsideProps: [],
    busStops: [],
    activeBusStop: null,
    stopsCleared: 0,
    score: 0,
    kilometers: 0,
    level: 1,
    trainingSafeCount: 0,
    obstacles: [],
    obstacleTimer: 1.8,
    level5FrontTree: { x: 1040, height: 220, width: 84 },
    level5Bats: [
      { offsetX: 390, y: 310, phase: 0.2, speed: 120 },
      { offsetX: 470, y: 265, phase: 1.6, speed: 145 },
      { offsetX: 545, y: 335, phase: 3.1, speed: 130 },
      { offsetX: 625, y: 285, phase: 4.5, speed: 155 },
    ],
    follower: {
      distance: 270,
      warnedClose: false,
    },
  };

  function createTrainingStops() {
    return [
      {
        x: 610,
        kind: "shelter",
        isSafe: true,
        label: "404",
        hint: "SAFE: Warm Light",
        handled: false,
        flickerOffset: 0.5,
      },
      {
        x: 870,
        kind: "broken",
        isSafe: false,
        label: "NO STOP",
        hint: "DANGER: Red Flicker",
        handled: false,
        flickerOffset: 1.9,
      },
      {
        x: 1120,
        kind: "lantern",
        isSafe: true,
        label: "BUS STOP",
        hint: "SAFE: Lit Lantern",
        handled: false,
        flickerOffset: 3.1,
      },
    ];
  }

  function createBusStop(x) {
    const variants = [
      { kind: "shelter", isSafe: true, label: "404" },
      { kind: "lantern", isSafe: true, label: "BUS STOP" },
      { kind: "brick", isSafe: true, label: "ROUTE 404" },
      { kind: "broken", isSafe: false, label: "NO STOP" },
      { kind: "cursed", isSafe: false, label: "???" },
    ];
    const pick = variants[Math.floor(Math.random() * variants.length)];
    return {
      x,
      kind: pick.kind,
      isSafe: pick.isSafe,
      label: pick.label,
      handled: false,
      flickerOffset: Math.random() * 6,
    };
  }

  function initWorld() {
    state.trees = [];
    for (let i = 0; i < CONFIG.treeCount; i++) {
      const layer = i % 3; // 0 = far ridge, 1 = mid forest, 2 = near roadside
      state.trees.push({
        x: (i / CONFIG.treeCount) * (CONFIG.width + 320) - 160,
        width: layer === 0 ? 32 + Math.random() * 44 : layer === 1 ? 42 + Math.random() * 58 : 50 + Math.random() * 68,
        height: layer === 0 ? 95 + Math.random() * 90 : layer === 1 ? 135 + Math.random() * 140 : 165 + Math.random() * 165,
        layer,
        kind: Math.random() < 0.24 ? "dead" : "pine",
        lean: (Math.random() - 0.5) * 14,
        shade: 6 + Math.floor(Math.random() * 9),
        hasEyes: layer === 1 && Math.random() < 0.08,
      });
    }

    state.poles = [];
    for (let i = 0; i < CONFIG.poleCount; i++) {
      state.poles.push({
        x: i * (CONFIG.width / (CONFIG.poleCount - 2)),
      });
    }

    state.streetlights = [
      { x: CONFIG.width + 180, flickerOffset: 0.7, faulty: false },
      { x: CONFIG.width + 180 + CONFIG.streetlightInterval, flickerOffset: 2.4, faulty: true },
    ];

    state.fogBanks = [];
    for (let i = 0; i < CONFIG.fogCount; i++) {
      const band = i % 3; // 0 = high mist, 1 = forest-edge fog, 2 = low road fog
      state.fogBanks.push({
        x: Math.random() * (CONFIG.width + 500) - 250,
        y: band === 0 ? 110 + Math.random() * 130 : band === 1 ? 375 + Math.random() * 75 : 495 + Math.random() * 95,
        rx: 170 + Math.random() * 230,
        ry: band === 2 ? 26 + Math.random() * 24 : 42 + Math.random() * 48,
        speed: band === 0 ? 28 + Math.random() * 22 : band === 1 ? 75 + Math.random() * 45 : 155 + Math.random() * 85,
        alpha: band === 0 ? 0.045 + Math.random() * 0.04 : band === 1 ? 0.08 + Math.random() * 0.08 : 0.1 + Math.random() * 0.09,
        phase: Math.random() * Math.PI * 2,
        band,
      });
    }

    state.roadsideProps = [
      { x: 420, type: "sign", label: "404" },
      { x: 1080, type: "sign", label: "NO EXIT" },
    ];

    state.busStops = [
      createBusStop(CONFIG.width + 240),
      createBusStop(CONFIG.width + 1120),
    ];

    state.rain = [];
    for (let i = 0; i < CONFIG.rainCount; i++) {
      state.rain.push({
        x: Math.random() * CONFIG.width,
        y: Math.random() * CONFIG.height,
        len: 14 + Math.random() * 20,
        speed: 520 + Math.random() * 320,
        alpha: 0.14 + Math.random() * 0.25,
      });
    }
  }

  // =========================================================================
  // 4. OPTIONAL PROCEDURAL AUDIO (Zero external files)
  // =========================================================================
  const audio = {
    ctx: null,
    masterGain: null,
    engineOsc: null,
    initialized: false,
    muted: false,
    userMuted: false,
    volume: 0.5,

    unlock() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume * 0.16;
        this.masterGain.connect(this.ctx.destination);

        // Low idling bus engine rumble
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const engineFilter = this.ctx.createBiquadFilter();
        const engineGain = this.ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.value = 46;
        sub.type = "sine";
        sub.frequency.value = 31;
        this.engineOsc = osc;

        engineFilter.type = "lowpass";
        engineFilter.frequency.value = 120;
        engineGain.gain.value = 0.55;

        osc.connect(engineFilter);
        sub.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(this.masterGain);
        osc.start();
        sub.start();

        // Atmospheric horror background drone (slow eerie minor interval)
        const drone1 = this.ctx.createOscillator();
        const drone2 = this.ctx.createOscillator();
        const droneFilter = this.ctx.createBiquadFilter();
        const droneGain = this.ctx.createGain();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();

        drone1.type = "sine";
        drone1.frequency.value = 55; // A1
        drone2.type = "triangle";
        drone2.frequency.value = 65.4; // C2 (minor third)
        droneFilter.type = "lowpass";
        droneFilter.frequency.value = 180;
        droneGain.gain.value = 0.24;

        lfo.type = "sine";
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 0.1;
        lfo.connect(lfoGain);
        lfoGain.connect(droneGain.gain);

        drone1.connect(droneFilter);
        drone2.connect(droneFilter);
        droneFilter.connect(droneGain);
        droneGain.connect(this.masterGain);
        drone1.start();
        drone2.start();
        lfo.start();

        // Soft filtered rain hiss
        const bufferSize = this.ctx.sampleRate * 2;
        const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        const rainSource = this.ctx.createBufferSource();
        rainSource.buffer = noiseBuffer;
        rainSource.loop = true;

        const rainFilter = this.ctx.createBiquadFilter();
        rainFilter.type = "bandpass";
        rainFilter.frequency.value = 1800;
        rainFilter.Q.value = 0.7;

        const rainGain = this.ctx.createGain();
        rainGain.gain.value = 0.2;

        rainSource.connect(rainFilter);
        rainFilter.connect(rainGain);
        rainGain.connect(this.masterGain);
        rainSource.start();

        // Low howling wind ambiance
        const windSource = this.ctx.createBufferSource();
        windSource.buffer = noiseBuffer;
        windSource.loop = true;

        const windFilter = this.ctx.createBiquadFilter();
        windFilter.type = "bandpass";
        windFilter.frequency.value = 340;
        windFilter.Q.value = 2.4;

        const windGain = this.ctx.createGain();
        windGain.gain.value = 0.18;

        windSource.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(this.masterGain);
        windSource.start();

        this.initialized = true;
        this.applyGain();
      } catch {
        // Ignore audio initialization errors if blocked by browser policy
      }
    },

    applyGain() {
      if (!this.masterGain || !this.ctx) return;
      const target = this.muted || this.userMuted ? 0 : this.volume * 0.16;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    },

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      this.applyGain();
    },

    toggleMute() {
      this.userMuted = !this.userMuted;
      this.applyGain();
      if (ui.muteBtn) {
        ui.muteBtn.textContent = this.userMuted ? "SFX: OFF" : "SFX: ON";
      }
    },

    updateEngineSpeed(speedRatio) {
      if (!this.engineOsc || !this.ctx) return;
      const freq = 40 + Math.min(2.2, speedRatio) * 14;
      this.engineOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.12);
    },

    playFootstep() {
      if (!this.ctx || !this.masterGain || this.muted || this.userMuted) return;
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(110 + Math.random() * 25, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(38, this.ctx.currentTime + 0.09);
        gain.gain.setValueAtTime(0.45, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.1);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.11);
      } catch {
        // No-op
      }
    },

    playWarning() {
      if (!this.ctx || !this.masterGain || this.muted || this.userMuted) return;
      try {
        const now = this.ctx.currentTime;
        for (const offset of [0, 0.18]) {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(220, now + offset);
          osc.frequency.exponentialRampToValueAtTime(140, now + offset + 0.14);
          gain.gain.setValueAtTime(0.32, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
          osc.connect(gain);
          gain.connect(this.masterGain);
          osc.start(now + offset);
          osc.stop(now + offset + 0.16);
        }
      } catch {
        // No-op
      }
    },

    playClick(pitch = 620) {
      if (!this.ctx || !this.masterGain) return;
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(pitch, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, this.ctx.currentTime + 0.045);
        gain.gain.setValueAtTime(0.35, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.055);
      } catch {
        // No-op
      }
    },

    setMuted(muted) {
      this.muted = muted;
      this.applyGain();
    },
  };

  // =========================================================================
  // 5. STATE TRANSITIONS & UI HELPERS
  // =========================================================================
  function showMessage(text, duration = 3.2) {
    state.messageText = text;
    state.messageTimer = duration;
    ui.hudMessage.textContent = text;
    ui.hudMessage.classList.add("visible");
  }

  function resetGame() {
    state.routeTimer = CONFIG.routeDurationSec;
    state.powerDipTimer = 5 + Math.random() * 5;
    state.powerDipDuration = 0;

    state.bus.x = CONFIG.bus.startX;
    state.bus.y = CONFIG.bus.startY;
    state.bus.vx = 0;
    state.bus.vy = 0;
    state.bus.speed = CONFIG.bus.roadSpeed;
    state.bus.pitch = 0;
    state.bus.braking = false;
    state.bus.headlightsOn = true;
    state.bus.battery = 100;
    state.bus.sanity = 100;
    state.activeBusStop = null;
    state.stopsCleared = 0;
    state.score = 0;
    state.kilometers = 0;
    state.level = 1;
    state.trainingSafeCount = 0;
    state.obstacles = [];
    state.obstacleTimer = 1.8;
    state.level5FrontTree.x = 1040;
    state.follower.distance = 270;
    state.follower.warnedClose = false;
    state.busStops = createTrainingStops();

    showMessage("LEVEL 1 TRAINING: Something follows behind... pick the 2 SAFE stops. No time limit!", 4.8);
    updateHUD();
  }

  function setMode(nextMode) {
    state.mode = nextMode;

    ui.titleScreen.classList.toggle("hidden", nextMode !== GAME_STATE.TITLE);
    ui.pauseScreen.classList.toggle("hidden", nextMode !== GAME_STATE.PAUSED);
    ui.gameoverScreen.classList.toggle("hidden", nextMode !== GAME_STATE.GAMEOVER);
    ui.victoryScreen.classList.toggle("hidden", nextMode !== GAME_STATE.VICTORY);
    ui.hud.classList.toggle("hidden", nextMode === GAME_STATE.TITLE);

    audio.setMuted(nextMode === GAME_STATE.PAUSED || nextMode === GAME_STATE.TITLE);
  }

  function startGame() {
    audio.unlock();
    resetGame();
    setMode(GAME_STATE.PLAYING);
  }

  function togglePause() {
    if (state.mode === GAME_STATE.PLAYING) {
      setMode(GAME_STATE.PAUSED);
    } else if (state.mode === GAME_STATE.PAUSED) {
      setMode(GAME_STATE.PLAYING);
    }
  }

  function triggerGameOver(title, reason) {
    ui.gameoverTitle.textContent = title;
    ui.gameoverReason.textContent = reason;
    if (ui.gameoverScore) ui.gameoverScore.textContent = String(state.score);
    audio.playWarning();
    setMode(GAME_STATE.GAMEOVER);
  }

  function triggerVictory() {
    ui.victoryScore.textContent = String(state.score);
    audio.playClick(920);
    setMode(GAME_STATE.VICTORY);
  }

  function formatTime(totalSeconds) {
    const clamped = Math.max(0, Math.ceil(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function updateHUD() {
    ui.hudLevel.textContent = String(state.level);
    if (ui.hudKm) ui.hudKm.textContent = state.kilometers.toFixed(1);
    ui.hudScore.textContent = String(state.score);
    ui.hudStop.textContent = state.level === 1 ? "TRAIN" : formatTime(state.routeTimer);
    ui.hudStop.style.color = state.level >= 2 && state.routeTimer < 5 ? "#e06565" : "";
    ui.hudSafeStops.textContent =
      state.level === 1 ? `${state.trainingSafeCount}/2` : String(state.stopsCleared);

    let statusText = "ON ROUTE";
    if (state.mode === GAME_STATE.PAUSED) statusText = "PAUSED";
    else if (state.mode === GAME_STATE.GAMEOVER) statusText = "GAME OVER";
    else if (state.level === 1) statusText = "TRAINING";
    else if (state.follower.distance < 95 || state.bus.sanity < 30 || state.routeTimer < 5) {
      statusText = "DANGER";
    }
    ui.hudStatus.textContent = statusText;
    ui.hudStatus.style.color = statusText === "DANGER" || statusText === "GAME OVER" ? "#e06565" : "";

    ui.batteryFill.style.width = `${Math.max(0, Math.min(100, state.bus.battery))}%`;
    ui.sanityFill.style.width = `${Math.max(0, Math.min(100, state.bus.sanity))}%`;

    ui.batteryFill.classList.toggle("low", state.bus.battery < 25);
    ui.sanityFill.classList.toggle("low", state.bus.sanity < 30);

    const hasStop = Boolean(state.activeBusStop);
    ui.stopBtn.disabled = !hasStop;
    ui.stopBtn.classList.toggle("ready", hasStop);
    ui.stopBtn.textContent = hasStop ? "STOP HERE [E / SPACE]" : "NO STOP NEARBY";
    ui.lightsBtn.textContent = state.bus.headlightsOn ? "HEADLIGHTS: ON [F]" : "HEADLIGHTS: OFF [F]";
  }

  function toggleHeadlights() {
    if (state.mode !== GAME_STATE.PLAYING) return;
    if (state.bus.battery > 1 || state.bus.headlightsOn) {
      state.bus.headlightsOn = !state.bus.headlightsOn;
      audio.playClick(state.bus.headlightsOn ? 720 : 480);
      updateHUD();
    } else {
      showMessage("The bus headlight battery is drained.", 2.2);
    }
  }

  function selectActiveBusStop() {
    if (state.mode !== GAME_STATE.PLAYING || !state.activeBusStop) return;
    const stop = state.activeBusStop;
    stop.handled = true;
    state.activeBusStop = null;

    if (stop.isSafe) {
      state.stopsCleared += 1;
      const stopPoints = state.level >= 3 ? 200 : 100;
      state.score += stopPoints;
      state.bus.sanity = Math.min(100, state.bus.sanity + 18);
      state.bus.battery = Math.min(100, state.bus.battery + 25);
      state.follower.distance = Math.min(310, state.follower.distance + 85);
      state.follower.warnedClose = false;
      audio.playClick(820);

      if (state.level === 1) {
        state.trainingSafeCount += 1;
        if (state.trainingSafeCount >= 2) {
          state.level = 2;
          state.bus.x = CONFIG.bus.startX;
          state.routeTimer = CONFIG.level2StopTimer;
          state.follower.distance = 190;
          state.follower.warnedClose = false;
          state.obstacles = [];
          state.obstacleTimer = 1.1;
          state.busStops = [
            createBusStop(CONFIG.width + 240),
            createBusStop(CONFIG.width + 1120),
          ];
          showMessage("LEVEL 2! Faster obstacles, 12s timer & the follower is closer!", 4.4);
        } else {
          showMessage("Good choice! Lit stops are SAFE (+100). Find the other safe stop!", 3.8);
        }
      } else if (state.level === 2 && state.stopsCleared >= 5) {
        state.level = 3;
        state.bus.y = 340;
        state.routeTimer = CONFIG.level3StopTimer;
        state.follower.distance = 160;
        state.follower.warnedClose = false;
        state.obstacles = [];
        state.obstacleTimer = 0.85;
        state.busStops = [
          createBusStop(CONFIG.width + 260),
          createBusStop(CONFIG.width + 1080),
        ];
        showMessage("LEVEL 3! The bus takes flight! +200 per safe stop (600 pts), 16s timer!", 4.6);
      } else if (state.level === 3 && state.stopsCleared >= 8) {
        state.level = 4;
        state.routeTimer = CONFIG.level4StopTimer;
        state.follower.distance = 145;
        state.follower.warnedClose = false;
        state.obstacles = [];
        state.obstacleTimer = 0.7;
        state.busStops = [
          createBusStop(CONFIG.width + 260),
          createBusStop(CONFIG.width + 1040),
        ];
        showMessage("LEVEL 4! Final Chase: The shadow is sprinting! 10s timer!", 4.6);
      } else if (state.level === 4 && state.stopsCleared >= 11) {
        state.level = 5;
        state.bus.y = CONFIG.bus.startY;
        state.routeTimer = CONFIG.level5StopTimer;
        state.follower.distance = 135;
        state.follower.warnedClose = false;
        state.obstacles = [];
        state.obstacleTimer = 0.65;
        state.busStops = [
          createBusStop(CONFIG.width + 260),
          createBusStop(CONFIG.width + 1040),
        ];
        showMessage("LEVEL 5! Bus landed on the road! Outrun the tri-color monster!", 4.6);
      } else if (state.level === 5 && state.stopsCleared >= 14) {
        updateHUD();
        triggerVictory();
        return;
      } else if (state.level === 5) {
        const nextTimer = Math.max(6, CONFIG.level5StopTimer - (state.stopsCleared - 11));
        state.routeTimer = nextTimer;
        showMessage(`Level 5 stop! +200 Score • ${nextTimer}s left!`, 3.4);
      } else if (state.level === 4) {
        const nextTimer = Math.max(7, CONFIG.level4StopTimer - (state.stopsCleared - 8));
        state.routeTimer = nextTimer;
        showMessage(`Level 4 stop! +200 Score • ${nextTimer}s left!`, 3.4);
      } else if (state.level === 3) {
        const nextTimer = Math.max(12, CONFIG.level3StopTimer - (state.stopsCleared - 5) * 2);
        state.routeTimer = nextTimer;
        showMessage(`Level 3 stop! +200 Score • ${nextTimer}s left!`, 3.4);
      } else {
        const nextTimer = Math.max(7, CONFIG.level2StopTimer - Math.floor((state.stopsCleared - 2) * 0.6));
        state.routeTimer = nextTimer;
        showMessage(`Safe stop #${state.stopsCleared}! +100 Score • ${nextTimer}s left!`, 3.4);
      }
      updateHUD();
    } else if (state.level === 1) {
      stop.handled = false;
      audio.playClick(240);
      showMessage("CAREFUL! Dark/red flickering stops are DANGEROUS. Choose a lit stop!", 3.8);
    } else {
      audio.playClick(180);
      triggerGameOver(
        "WRONG STOP",
        "Something was waiting in the dark. The doors locked behind it."
      );
    }
  }

  // =========================================================================
  // 6. INPUT HANDLING
  // =========================================================================
  function updatePointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    input.mouseX = ((clientX - rect.left) / rect.width) * CONFIG.width;
    input.mouseY = ((clientY - rect.top) / rect.height) * CONFIG.height;
    input.pointerInside = true;
  }

  canvas.addEventListener("mousemove", (e) => {
    updatePointer(e.clientX, e.clientY);
  });

  canvas.addEventListener("mouseleave", () => {
    input.pointerInside = false;
  });

  window.addEventListener("keydown", (e) => {
    const code = e.code;

    if (
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code)
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    input.keys.add(code);

    if (code === "KeyP" || code === "Escape") {
      togglePause();
      return;
    }

    if (state.mode !== GAME_STATE.PLAYING) return;

    if (code === "KeyF" || code === "KeyH") {
      toggleHeadlights();
    }

    if (code === "KeyE" || code === "Space") {
      selectActiveBusStop();
    }
  });

  window.addEventListener("keyup", (e) => {
    input.keys.delete(e.code);
  });

  ui.startBtn.addEventListener("click", startGame);
  ui.resumeBtn.addEventListener("click", () => setMode(GAME_STATE.PLAYING));
  ui.restartPauseBtn.addEventListener("click", startGame);
  ui.restartBtn.addEventListener("click", startGame);
  if (ui.victoryRestartBtn) {
    ui.victoryRestartBtn.addEventListener("click", startGame);
  }
  ui.stopBtn.addEventListener("click", selectActiveBusStop);
  ui.lightsBtn.addEventListener("click", toggleHeadlights);
  if (ui.muteBtn) {
    ui.muteBtn.addEventListener("click", () => {
      audio.unlock();
      audio.toggleMute();
    });
  }
  if (ui.volumeSlider) {
    ui.volumeSlider.addEventListener("input", (e) => {
      audio.unlock();
      audio.setVolume(parseFloat(e.target.value));
    });
  }

  // =========================================================================
  // 7. UPDATE LOOP
  // =========================================================================
  function updateEnvironment(dt) {
    const levelMult =
      state.level >= 5
        ? CONFIG.level5SpeedMultiplier
        : state.level === 4
          ? CONFIG.level4SpeedMultiplier
          : state.level === 3
            ? CONFIG.level3SpeedMultiplier
            : state.level === 2
              ? CONFIG.level2SpeedMultiplier
              : 1.0;
    const speedRatio = (state.bus.speed / CONFIG.bus.roadSpeed) * levelMult;
    state.roadOffset = (state.roadOffset + state.bus.speed * levelMult * dt) % 140;
    if (state.mode === GAME_STATE.PLAYING) {
      state.kilometers += (state.bus.speed * levelMult * dt) / 220;
    }
    audio.updateEngineSpeed(speedRatio);
    state.busBounce =
      Math.sin(state.time * (8.5 + speedRatio * 2.5)) * 1.15 +
      Math.sin(state.time * 23.0) * 0.45;

    // Trees parallax (3 depth layers)
    for (const tree of state.trees) {
      const baseSpeed = tree.layer === 0 ? 75 : tree.layer === 1 ? 150 : 255;
      tree.x -= baseSpeed * speedRatio * dt;
      if (tree.x + tree.width < -160) {
        tree.x = CONFIG.width + 70 + Math.random() * 160;
        tree.height =
          tree.layer === 0
            ? 95 + Math.random() * 90
            : tree.layer === 1
              ? 135 + Math.random() * 140
              : 165 + Math.random() * 165;
        tree.kind = Math.random() < 0.24 ? "dead" : "pine";
        tree.hasEyes = tree.layer === 1 && Math.random() < 0.08;
      }
    }

    // Drifting fog banks
    for (const fog of state.fogBanks) {
      fog.x -= fog.speed * (0.4 + speedRatio * 0.6) * dt;
      if (fog.x + fog.rx < -120) {
        fog.x = CONFIG.width + fog.rx + Math.random() * 180;
      }
    }

    // Lonely roadside signs
    const signLabels = ["404", "NO EXIT", "DEAD END", "KEEP OUT"];
    for (const prop of state.roadsideProps) {
      prop.x -= state.bus.speed * 0.92 * dt;
      if (prop.x < -120) {
        prop.x = CONFIG.width + 520 + Math.random() * 640;
        prop.label = signLabels[Math.floor(Math.random() * signLabels.length)];
      }
    }

    // Utility poles
    for (const pole of state.poles) {
      pole.x -= 360 * speedRatio * dt;
      if (pole.x < -140) {
        pole.x = CONFIG.width + 140 + Math.random() * 100;
      }
    }

    // Passing sodium streetlights
    for (const lamp of state.streetlights) {
      lamp.x -= state.bus.speed * 1.12 * dt;
      if (lamp.x < -320) {
        lamp.x = CONFIG.width + CONFIG.streetlightInterval + Math.random() * 480;
        lamp.faulty = Math.random() < 0.45;
      }
    }

    // Bus stops along the roadside (stationary in Level 1 training so all 3 stay visible)
    if (state.level !== 1) {
      for (let i = 0; i < state.busStops.length; i++) {
        const stop = state.busStops[i];
        stop.x -= state.bus.speed * 0.96 * dt;
        if (stop.x < -220) {
          if (state.mode === GAME_STATE.PLAYING && stop.isSafe && !stop.handled) {
            state.bus.sanity = Math.max(0, state.bus.sanity - 8);
            showMessage("You drove past a safe bus stop...", 2.4);
          }
          state.busStops[i] = createBusStop(CONFIG.width + 420 + Math.random() * 460);
        }
      }
    }

    // Level 5 foreground: looming tree & 4 black bat-like birds in front of the bus
    if (state.level >= 5) {
      state.level5FrontTree.x -= state.bus.speed * CONFIG.level5SpeedMultiplier * 1.08 * dt;
      if (state.level5FrontTree.x < -160) {
        state.level5FrontTree.x = CONFIG.width + 180 + Math.random() * 240;
      }
      for (const bat of state.level5Bats) {
        bat.offsetX -= bat.speed * dt;
        if (bat.offsetX < 180) {
          bat.offsetX = 760 + Math.random() * 220;
          bat.y = 240 + Math.random() * 140;
        }
      }
    }

    // Rain streaks
    for (const drop of state.rain) {
      drop.x -= drop.speed * 0.42 * dt;
      drop.y += drop.speed * dt;
      if (drop.y > CONFIG.height + 24 || drop.x < -40) {
        drop.x = Math.random() * (CONFIG.width + 260);
        drop.y = -24 - Math.random() * 80;
      }
    }

    // Random subtle cabin power dips
    if (state.powerDipDuration > 0) {
      state.powerDipDuration -= dt;
    } else {
      state.powerDipTimer -= dt;
      if (state.powerDipTimer <= 0) {
        state.powerDipDuration = 0.25 + Math.random() * 1.4;
        state.powerDipTimer = 6.0 + Math.random() * 8.5;
      }
    }
  }

  function update(dt) {
    state.time += dt;
    updateEnvironment(dt);

    if (state.mode !== GAME_STATE.PLAYING) return;

    const bus = state.bus;

    // Horizontal throttle / brake & screen position
    let moveX = 0;
    if (input.keys.has("KeyA") || input.keys.has("ArrowLeft")) moveX -= 1;
    if (input.keys.has("KeyD") || input.keys.has("ArrowRight")) moveX += 1;

    // Vertical lane steering across the lonely road
    let moveY = 0;
    if (input.keys.has("KeyW") || input.keys.has("ArrowUp")) moveY -= 1;
    if (input.keys.has("KeyS") || input.keys.has("ArrowDown")) moveY += 1;

    bus.braking = moveX < 0;

    // Smooth road speed & bus x/y movement
    const targetSpeed =
      moveX > 0
        ? CONFIG.bus.maxSpeed
        : moveX < 0
          ? CONFIG.bus.minSpeed
          : CONFIG.bus.roadSpeed;
    bus.speed += (targetSpeed - bus.speed) * Math.min(1, dt * 4.5);

    const steerSpeed = state.level === 3 || state.level === 4 ? 255 : CONFIG.bus.steerSpeed;
    bus.vx = moveX * CONFIG.bus.moveXSpeed;
    bus.vy = moveY * steerSpeed;

    const maxBusX = state.level === 1 ? 920 : CONFIG.bus.maxX;
    const minBusY = state.level === 3 || state.level === 4 ? 165 : CONFIG.bus.minY;
    bus.x = Math.max(CONFIG.bus.minX, Math.min(maxBusX, bus.x + bus.vx * dt));
    bus.y = Math.max(minBusY, Math.min(CONFIG.bus.maxY, bus.y + bus.vy * dt));

    // Subtle suspension pitch when steering or accelerating/braking
    const targetPitch = moveY * 0.022 + moveX * -0.012;
    bus.pitch += (targetPitch - bus.pitch) * Math.min(1, dt * 8);

    // Headlight battery logic
    if (bus.headlightsOn) {
      bus.battery -= CONFIG.bus.batteryDrainPerSec * dt;
      if (bus.battery <= 0) {
        bus.battery = 0;
        bus.headlightsOn = false;
        audio.playClick(340);
        showMessage("The bus headlights flicker out!", 2.8);
      }
    } else {
      bus.battery = Math.min(100, bus.battery + CONFIG.bus.batteryRechargePerSec * dt);
    }

    // Sanity (calm) responds to driving in the dark without headlights
    const inPowerDip = state.powerDipDuration > 0;
    if (!bus.headlightsOn && inPowerDip) {
      bus.sanity -= CONFIG.bus.sanityDrainInDark * 1.8 * dt;
    } else if (!bus.headlightsOn) {
      bus.sanity -= CONFIG.bus.sanityDrainInDark * dt;
    } else {
      bus.sanity += CONFIG.bus.sanityRecoverInLight * dt;
    }
    bus.sanity = Math.max(0, Math.min(100, bus.sanity));

    // Check nearby bus stop for [E] / [Space] selection
    state.activeBusStop = null;
    const busCenterX = bus.x + CONFIG.bus.width * 0.5;
    for (const stop of state.busStops) {
      if (stop.handled) continue;
      if (Math.abs(stop.x - busCenterX) < 175) {
        state.activeBusStop = stop;
        break;
      }
    }

    // Timed status message
    if (state.messageTimer > 0) {
      state.messageTimer -= dt;
      if (state.messageTimer <= 0) {
        ui.hudMessage.classList.remove("visible");
      }
    }

    // In Level 1 training, there is no time pressure, sanity drain, or follower threat
    if (state.level !== 1) {
      // Countdown timer: limited time to choose a safe stop in Level 2
      state.routeTimer = Math.max(0, state.routeTimer - dt);
      if (state.routeTimer === 0) {
        triggerGameOver(
          "TIME RAN OUT",
          "You hesitated too long on Route 404. The night closed in."
        );
        return;
      }

      // Moving road obstacles in Level 2: abandoned vehicles, road barriers, mysterious shadows
      state.obstacleTimer -= dt;
      if (state.obstacleTimer <= 0) {
        const types = ["vehicle", "barrier", "shadow"];
        const type = types[Math.floor(Math.random() * types.length)];
        const laneY =
          state.level >= 3 && type === "shadow"
            ? 190 + Math.random() * 440
            : CONFIG.bus.minY + 14 + Math.random() * (CONFIG.bus.maxY - CONFIG.bus.minY - 28);
        state.obstacles.push({
          x: CONFIG.width + 110,
          y: laneY,
          baseY: laneY,
          type,
          w: type === "vehicle" ? 112 : type === "barrier" ? 48 : 34,
          h: type === "vehicle" ? 42 : type === "barrier" ? 28 : 68,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: type === "shadow" ? 38 : type === "barrier" ? 18 : 0,
          swaySpeed: type === "shadow" ? 3.2 : 2.1,
          speedMult: type === "vehicle" ? 0.92 : type === "shadow" ? 1.18 : 1.04,
          hit: false,
        });
        state.obstacleTimer =
          state.level >= 4
            ? 0.72 + Math.random() * 0.75
            : state.level === 3
              ? 0.95 + Math.random() * 0.95
              : 1.6 + Math.random() * 1.4;
      }

      const busLeft = bus.x + 22;
      const busRight = bus.x + CONFIG.bus.width - 18;
      const busY = bus.y;
      const obLevelMult =
        state.level >= 5
          ? CONFIG.level5SpeedMultiplier
          : state.level === 4
            ? CONFIG.level4SpeedMultiplier
            : state.level === 3
              ? CONFIG.level3SpeedMultiplier
              : CONFIG.level2SpeedMultiplier;
      for (let i = state.obstacles.length - 1; i >= 0; i--) {
        const ob = state.obstacles[i];
        ob.x -= bus.speed * obLevelMult * ob.speedMult * dt;
        if (ob.swayAmp > 0) {
          const obMinY = state.level >= 3 && ob.type === "shadow" ? 165 : CONFIG.bus.minY;
          ob.y = Math.max(
            obMinY,
            Math.min(CONFIG.bus.maxY, ob.baseY + Math.sin(state.time * ob.swaySpeed + ob.swayPhase) * ob.swayAmp)
          );
        }

        const hitDistY = ob.type === "vehicle" ? 30 : 26;
        if (
          !ob.hit &&
          ob.x + ob.w * 0.48 > busLeft &&
          ob.x - ob.w * 0.48 < busRight &&
          Math.abs(ob.y - busY) < hitDistY
        ) {
          ob.hit = true;
          if (ob.type === "vehicle") {
            bus.sanity = Math.max(0, bus.sanity - 24);
            state.follower.distance = Math.max(30, state.follower.distance - 38);
            state.powerDipDuration = 0.55;
            audio.playClick(160);
            showMessage("CRASH! You hit an abandoned vehicle!", 2.6);
          } else if (ob.type === "shadow") {
            bus.sanity = Math.max(0, bus.sanity - 22);
            state.follower.distance = Math.max(30, state.follower.distance - 34);
            state.powerDipDuration = 0.8;
            audio.playClick(130);
            showMessage("COLD SHIVER! A mysterious shadow struck the bus!", 2.8);
          } else {
            bus.sanity = Math.max(0, bus.sanity - 18);
            state.follower.distance = Math.max(30, state.follower.distance - 26);
            state.powerDipDuration = 0.4;
            audio.playClick(210);
            showMessage("IMPACT! Watch out for road barriers!", 2.4);
          }
        }

        if (ob.x < -140) {
          state.obstacles.splice(i, 1);
        }
      }

      // Sanity (calm) responds to driving in the dark without headlights
      const inPowerDip = state.powerDipDuration > 0;
      if (!bus.headlightsOn && inPowerDip) {
        bus.sanity -= CONFIG.bus.sanityDrainInDark * 1.8 * dt;
      } else if (!bus.headlightsOn) {
        bus.sanity -= CONFIG.bus.sanityDrainInDark * dt;
      } else {
        bus.sanity += CONFIG.bus.sanityRecoverInLight * dt;
      }
      bus.sanity = Math.max(0, Math.min(100, bus.sanity));

      if (bus.sanity <= 0) {
        triggerGameOver(
          "LOST IN THE DARK",
          "Driving blind down Route 404 overwhelmed your nerves."
        );
      }

      // Mysterious shadow follower creeps closer faster in Level 2, 3 & sprints in Level 4
      const speedFactor = moveX > 0 ? 0.45 : moveX < 0 ? 1.85 : 1.0;
      const baseRate = state.level >= 4 ? 16.5 : state.level === 3 ? 9.4 : 7.2;
      const pursuitRate = baseRate + Math.min(4.5, Math.max(0, state.stopsCleared - 2) * 0.45);
      state.follower.distance -= pursuitRate * speedFactor * dt;
      if (state.follower.distance < 95 && !state.follower.warnedClose) {
        state.follower.warnedClose = true;
        audio.playWarning();
        showMessage("Something is right behind the bus...", 3.2);
      }
      if (state.follower.distance < 150 && Math.random() < dt * (state.level >= 4 ? 4.2 : 2.2)) {
        audio.playFootstep();
      }
      if (state.follower.distance <= 26) {
        triggerGameOver(
          "YOU WERE CAUGHT",
          "You were caught by the dark shadow figure at the back of the bus."
        );
      }
    }

    updateHUD();
  }

  // =========================================================================
  // 8. RENDERING
  // =========================================================================

  function getStreetlightIntensity(lamp) {
    if (!lamp.faulty) {
      return 0.92 + Math.sin(state.time * 7.5 + lamp.flickerOffset) * 0.08;
    }
    const pulse =
      Math.sin(state.time * 19 + lamp.flickerOffset) *
      Math.sin(state.time * 6.3 + lamp.flickerOffset * 1.7);
    return pulse > 0.45 ? 0.18 : 0.78 + pulse * 0.2;
  }

  function drawTreeSilhouette(targetCtx, tree, baseY, scale = 1) {
    const w = tree.width * scale;
    const h = tree.height * scale;
    const cx = tree.x + w * 0.5;
    const lean = tree.lean * scale;

    if (tree.kind === "dead") {
      // Skeletal gnarled deadwood with reaching branches
      targetCtx.lineCap = "round";
      targetCtx.strokeStyle = targetCtx.fillStyle;
      targetCtx.lineWidth = Math.max(2.5, w * 0.14);
      targetCtx.beginPath();
      targetCtx.moveTo(cx, baseY);
      targetCtx.quadraticCurveTo(cx + lean * 0.4, baseY - h * 0.5, cx + lean, baseY - h);
      targetCtx.stroke();

      targetCtx.lineWidth = Math.max(1.5, w * 0.07);
      const branches = [
        [0.42, -0.45, 0.28],
        [0.58, 0.5, 0.34],
        [0.74, -0.38, 0.24],
        [0.84, 0.34, 0.22],
      ];
      for (const [t, dir, len] of branches) {
        const bx = cx + lean * t;
        const by = baseY - h * t;
        targetCtx.beginPath();
        targetCtx.moveTo(bx, by);
        targetCtx.lineTo(bx + w * dir, by - h * len);
        targetCtx.stroke();
      }
      return;
    }

    // Multi-tiered jagged horror pine
    const tiers = 3;
    for (let i = 0; i < tiers; i++) {
      const t0 = i / tiers;
      const t1 = (i + 1.25) / tiers;
      const tierBaseY = baseY - h * t0 * 0.72;
      const tierTopY = baseY - h * Math.min(1, t1 * 0.92);
      const tierHalfW = (w * 0.55) * (1 - t0 * 0.52);

      targetCtx.beginPath();
      targetCtx.moveTo(cx - tierHalfW, tierBaseY);
      targetCtx.lineTo(cx + lean * (i / tiers), tierTopY);
      targetCtx.lineTo(cx + tierHalfW, tierBaseY);
      targetCtx.closePath();
      targetCtx.fill();
    }
  }

  function drawFogBand(targetCtx, bandFilter, alphaScale = 1) {
    for (const fog of state.fogBanks) {
      if (fog.band !== bandFilter) continue;
      const driftY = Math.sin(state.time * 0.55 + fog.phase) * 6;
      const grad = targetCtx.createRadialGradient(
        fog.x,
        fog.y + driftY,
        fog.rx * 0.12,
        fog.x,
        fog.y + driftY,
        fog.rx
      );
      const a = fog.alpha * alphaScale;
      grad.addColorStop(0, `rgba(148, 170, 192, ${a})`);
      grad.addColorStop(0.55, `rgba(110, 132, 155, ${a * 0.45})`);
      grad.addColorStop(1, "rgba(70, 90, 110, 0)");

      targetCtx.save();
      targetCtx.translate(fog.x, fog.y + driftY);
      targetCtx.scale(1, fog.ry / fog.rx);
      targetCtx.fillStyle = grad;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, fog.rx, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.restore();
    }
  }

  function drawNightOutside() {
    // Deep abyssal night sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.height);
    skyGrad.addColorStop(0, "#020307");
    skyGrad.addColorStop(0.45, "#070c14");
    skyGrad.addColorStop(0.74, "#0d1520");
    skyGrad.addColorStop(1, "#05070a");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // Pale overcast moon veiled behind mist
    const moonX = 930;
    const moonY = 112;
    const moonHalo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 240);
    moonHalo.addColorStop(0, "rgba(205, 222, 240, 0.22)");
    moonHalo.addColorStop(0.35, "rgba(120, 145, 175, 0.08)");
    moonHalo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = moonHalo;
    ctx.fillRect(0, 0, CONFIG.width, 370);

    ctx.fillStyle = "rgba(215, 228, 242, 0.22)";
    ctx.beginPath();
    ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
    ctx.fill();

    // High drifting night mist
    drawFogBand(ctx, 0, 1);

    // Distant dark forest ridge silhouette
    ctx.fillStyle = "#06090f";
    ctx.beginPath();
    ctx.moveTo(0, 480);
    for (let x = 0; x <= CONFIG.width; x += 80) {
      const ridgeY = 418 + Math.sin(x * 0.008 + 1.2) * 18 + Math.cos(x * 0.021) * 9;
      ctx.lineTo(x, ridgeY);
    }
    ctx.lineTo(CONFIG.width, 480);
    ctx.closePath();
    ctx.fill();

    // Far & mid dark forest silhouettes
    for (let layer = 0; layer <= 1; layer++) {
      for (const tree of state.trees) {
        if (tree.layer !== layer) continue;
        const baseY = layer === 0 ? 462 : 498;
        ctx.fillStyle =
          layer === 0
            ? `rgb(${tree.shade}, ${tree.shade + 3}, ${tree.shade + 9})`
            : `rgb(${Math.max(4, tree.shade - 3)}, ${Math.max(6, tree.shade)}, ${tree.shade + 4})`;
        drawTreeSilhouette(ctx, tree, baseY, 1);

        // Rare eerie glinting eyes deep in the dark woods
        if (tree.hasEyes) {
          const eyeY = baseY - tree.height * 0.32;
          const eyeX = tree.x + tree.width * 0.5;
          ctx.fillStyle = "rgba(215, 230, 220, 0.34)";
          ctx.fillRect(eyeX - 4, eyeY, 2, 2);
          ctx.fillRect(eyeX + 3, eyeY, 2, 2);
        }
      }
    }

    // Forest-edge creeping fog
    drawFogBand(ctx, 1, 1.05);

    // Near roadside looming silhouettes
    for (const tree of state.trees) {
      if (tree.layer !== 2) continue;
      ctx.fillStyle = "#040609";
      drawTreeSilhouette(ctx, tree, 520, 1);
    }

    // Utility poles & sagging power lines
    const sortedPoles = [...state.poles].sort((a, b) => a.x - b.x);
    ctx.strokeStyle = "rgba(18, 24, 34, 0.85)";
    ctx.lineWidth = 1.3;
    for (let i = 0; i < sortedPoles.length - 1; i++) {
      const p1 = sortedPoles[i];
      const p2 = sortedPoles[i + 1];
      const midX = (p1.x + p2.x) * 0.5;
      for (const wireOffset of [-12, 12]) {
        ctx.beginPath();
        ctx.moveTo(p1.x + wireOffset, 148);
        ctx.quadraticCurveTo(midX + wireOffset, 174, p2.x + wireOffset, 148);
        ctx.stroke();
      }
    }

    ctx.fillStyle = "#07090d";
    for (const pole of sortedPoles) {
      ctx.fillRect(pole.x - 3, 120, 6, 396);
      ctx.fillRect(pole.x - 17, 146, 34, 4);
    }

    // Lonely roadside warning signs
    for (const prop of state.roadsideProps) {
      ctx.fillStyle = "#161a20";
      ctx.fillRect(prop.x - 2, 456, 4, 62);
      ctx.save();
      ctx.translate(prop.x, 452);
      ctx.rotate(-0.04);
      ctx.fillStyle = "#262b30";
      ctx.fillRect(-24, -14, 48, 22);
      ctx.strokeStyle = "#4c535b";
      ctx.lineWidth = 1;
      ctx.strokeRect(-24, -14, 48, 22);
      ctx.fillStyle = "rgba(210, 200, 175, 0.55)";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(prop.label, 0, 0);
      ctx.restore();
    }

    // Wet lonely road & shoulder
    ctx.fillStyle = "#0b0e12";
    ctx.fillRect(0, 514, CONFIG.width, 10); // gravel verge

    const roadGrad = ctx.createLinearGradient(0, 524, 0, CONFIG.height);
    roadGrad.addColorStop(0, "#090c10");
    roadGrad.addColorStop(0.45, "#0d1117");
    roadGrad.addColorStop(1, "#050709");
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, 524, CONFIG.width, CONFIG.height - 524);

    // Passing guardrail posts along far edge
    ctx.fillStyle = "#171c22";
    for (let x = -(state.roadOffset * 0.9) % 90; x < CONFIG.width + 90; x += 90) {
      ctx.fillRect(x, 504, 4, 16);
      ctx.fillStyle = "rgba(215, 165, 85, 0.25)";
      ctx.fillRect(x, 506, 4, 3);
      ctx.fillStyle = "#171c22";
    }

    // Passing sodium streetlights: curved poles, volumetric fog cones, wet asphalt reflections
    for (const lamp of state.streetlights) {
      const intensity = getStreetlightIntensity(lamp);

      // Pole & curved arm
      ctx.strokeStyle = "#0a0c10";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(lamp.x, 516);
      ctx.lineTo(lamp.x, 165);
      ctx.quadraticCurveTo(lamp.x, 134, lamp.x - 28, 134);
      ctx.stroke();

      // Lamp housing
      ctx.fillStyle = "#111419";
      ctx.fillRect(lamp.x - 38, 130, 20, 7);

      if (intensity > 0.05) {
        const bulbX = lamp.x - 30;
        const bulbY = 138;

        // Volumetric downward fog cone
        const coneGrad = ctx.createLinearGradient(bulbX, bulbY, bulbX, 550);
        coneGrad.addColorStop(0, `rgba(255, 198, 108, ${0.34 * intensity})`);
        coneGrad.addColorStop(0.55, `rgba(218, 148, 58, ${0.12 * intensity})`);
        coneGrad.addColorStop(1, "rgba(218, 148, 58, 0)");
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(bulbX - 10, bulbY);
        ctx.lineTo(bulbX + 10, bulbY);
        ctx.lineTo(bulbX + 145, 555);
        ctx.lineTo(bulbX - 145, 555);
        ctx.closePath();
        ctx.fill();

        // Bulb radial bloom
        const glow = ctx.createRadialGradient(bulbX, bulbY, 4, bulbX, bulbY, 190);
        glow.addColorStop(0, `rgba(255, 212, 132, ${0.75 * intensity})`);
        glow.addColorStop(0.3, `rgba(217, 145, 58, ${0.22 * intensity})`);
        glow.addColorStop(1, "rgba(217, 145, 58, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(bulbX, bulbY, 190, 0, Math.PI * 2);
        ctx.fill();

        // Bulb filament
        ctx.fillStyle = `rgba(255, 232, 178, ${intensity})`;
        ctx.fillRect(bulbX - 6, bulbY - 2, 12, 4);

        // Wet road reflection pool beneath lamp
        const poolGrad = ctx.createRadialGradient(bulbX, 562, 10, bulbX, 562, 135);
        poolGrad.addColorStop(0, `rgba(235, 165, 72, ${0.22 * intensity})`);
        poolGrad.addColorStop(1, "rgba(235, 165, 72, 0)");
        ctx.save();
        ctx.translate(bulbX, 562);
        ctx.scale(1.4, 0.32);
        ctx.fillStyle = poolGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 135, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Scrolling road markings: faded edge lines, dashed center line & cat's-eye reflectors
    ctx.fillStyle = "rgba(185, 195, 205, 0.14)";
    ctx.fillRect(0, 529, CONFIG.width, 3);
    ctx.fillRect(0, 703, CONFIG.width, 3);

    for (let x = -state.roadOffset; x < CONFIG.width + 140; x += 140) {
      ctx.fillStyle = "rgba(210, 180, 115, 0.26)";
      ctx.fillRect(x, 608, 66, 6);
      ctx.fillStyle = "rgba(255, 218, 138, 0.34)";
      ctx.fillRect(x + 98, 610, 4, 2);
    }

    // Low road-hugging fog behind the bus
    drawFogBand(ctx, 2, 0.85);
  }

  function drawBusStops() {
    const baseY = 516;
    for (const stop of state.busStops) {
      if (stop.x < -160 || stop.x > CONFIG.width + 160) continue;
      const sx = stop.x;

      ctx.save();
      if (stop.kind === "shelter") {
        // Safe #1: Warm Glass Shelter
        const glow = ctx.createRadialGradient(sx, baseY - 48, 8, sx, baseY - 48, 95);
        glow.addColorStop(0, "rgba(255, 206, 120, 0.34)");
        glow.addColorStop(1, "rgba(255, 206, 120, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, baseY - 48, 95, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(38, 52, 66, 0.45)";
        ctx.fillRect(sx - 34, baseY - 68, 68, 68);
        ctx.strokeStyle = "#3a4552";
        ctx.lineWidth = 3;
        ctx.strokeRect(sx - 34, baseY - 68, 68, 68);
        ctx.fillStyle = "#1c242e";
        ctx.fillRect(sx - 40, baseY - 74, 80, 8);
        // Warm overhead light & bench
        ctx.fillStyle = "#ffe29a";
        ctx.fillRect(sx - 18, baseY - 66, 36, 4);
        ctx.fillStyle = "#4b382a";
        ctx.fillRect(sx - 24, baseY - 18, 48, 5);
        ctx.fillRect(sx - 20, baseY - 13, 4, 13);
        ctx.fillRect(sx + 16, baseY - 13, 4, 13);
      } else if (stop.kind === "lantern") {
        // Safe #2: Lit Lantern Post + Wooden Bench
        const glow = ctx.createRadialGradient(sx - 22, baseY - 74, 6, sx - 22, baseY - 74, 85);
        glow.addColorStop(0, "rgba(255, 224, 148, 0.42)");
        glow.addColorStop(1, "rgba(255, 224, 148, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx - 22, baseY - 74, 85, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#1c2026";
        ctx.fillRect(sx - 24, baseY - 82, 5, 82);
        ctx.fillStyle = "#ffe5a3";
        ctx.beginPath();
        ctx.arc(sx - 21.5, baseY - 80, 6, 0, Math.PI * 2);
        ctx.fill();
        // Route sign
        ctx.fillStyle = "#2b4257";
        ctx.fillRect(sx - 16, baseY - 66, 34, 16);
        ctx.fillStyle = "#e8dfd0";
        ctx.font = "bold 7px monospace";
        ctx.fillText(stop.label, sx - 13, baseY - 56);
        // Bench
        ctx.fillStyle = "#563e2c";
        ctx.fillRect(sx - 4, baseY - 16, 40, 5);
        ctx.fillRect(sx, baseY - 11, 4, 11);
        ctx.fillRect(sx + 28, baseY - 11, 4, 11);
      } else if (stop.kind === "brick") {
        // Safe #3: Old Brick Waiting Booth
        const glow = ctx.createRadialGradient(sx, baseY - 42, 6, sx, baseY - 42, 85);
        glow.addColorStop(0, "rgba(245, 188, 92, 0.3)");
        glow.addColorStop(1, "rgba(245, 188, 92, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, baseY - 42, 85, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#3a2320";
        ctx.fillRect(sx - 30, baseY - 64, 60, 64);
        ctx.fillStyle = "#1a1414";
        ctx.fillRect(sx - 16, baseY - 50, 32, 50);
        ctx.fillStyle = "#ffcf70";
        ctx.fillRect(sx - 10, baseY - 60, 20, 5);
        ctx.fillStyle = "#261a18";
        ctx.fillRect(sx - 34, baseY - 70, 68, 7);
      } else if (stop.kind === "broken") {
        // Unsafe #1: Shattered Dark Shelter + Shadowy Figure
        const flicker = Math.sin(state.time * 22 + stop.flickerOffset) > 0.3 ? 0.38 : 0.06;
        const glow = ctx.createRadialGradient(sx, baseY - 45, 4, sx, baseY - 45, 70);
        glow.addColorStop(0, `rgba(195, 42, 42, ${flicker})`);
        glow.addColorStop(1, "rgba(195, 42, 42, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, baseY - 45, 70, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(sx, baseY);
        ctx.rotate(0.05);
        ctx.strokeStyle = "#24282e";
        ctx.lineWidth = 3;
        ctx.strokeRect(-32, -66, 64, 66);
        ctx.fillStyle = "#15171c";
        ctx.fillRect(-36, -72, 72, 7);
        // Shadowy figure inside
        ctx.fillStyle = "#060709";
        ctx.beginPath();
        ctx.arc(4, -46, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-4, -39, 16, 39);
        ctx.restore();
      } else {
        // Unsafe #2: Tilted Cursed Post + Glowing Eyes
        ctx.save();
        ctx.translate(sx, baseY);
        ctx.rotate(-0.08);
        ctx.fillStyle = "#181416";
        ctx.fillRect(-3, -78, 6, 78);
        ctx.fillStyle = "#3a1b1b";
        ctx.fillRect(-16, -70, 32, 14);
        ctx.fillStyle = "rgba(215, 70, 70, 0.7)";
        ctx.font = "bold 7px monospace";
        ctx.fillText(stop.label, -9, -60);
        ctx.restore();

        // Faint eyes peeking from behind
        ctx.fillStyle = "rgba(220, 65, 65, 0.75)";
        ctx.fillRect(sx + 14, baseY - 34, 3, 3);
        ctx.fillRect(sx + 21, baseY - 34, 3, 3);
      }

      // Level 1 training label teaching players how to identify safe vs dangerous stops
      if (state.level === 1 && stop.hint) {
        const badgeText = stop.handled ? "SAFE (DONE)" : stop.hint;
        ctx.font = 'bold 10px "Courier New", monospace';
        const bw = ctx.measureText(badgeText).width + 12;
        const bh = 18;
        const by = baseY - 96;
        ctx.fillStyle = stop.isSafe ? "rgba(38, 62, 46, 0.9)" : "rgba(72, 24, 24, 0.9)";
        ctx.strokeStyle = stop.isSafe ? "#7bc48a" : "#e06565";
        ctx.lineWidth = 1;
        ctx.fillRect(sx - bw / 2, by - bh / 2, bw, bh);
        ctx.strokeRect(sx - bw / 2, by - bh / 2, bw, bh);
        ctx.fillStyle = "#f2f4f7";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeText, sx, by + 0.5);
      }

      ctx.restore();
    }
  }

  function drawBusStopPrompt() {
    if (state.mode !== GAME_STATE.PLAYING || !state.activeBusStop) return;
    const stop = state.activeBusStop;
    const px = stop.x;
    const py = 426;
    const text = "[E / SPACE] STOP HERE";

    ctx.save();
    ctx.font = 'bold 12px "Courier New", monospace';
    const boxW = ctx.measureText(text).width + 18;
    const boxH = 24;
    ctx.fillStyle = "rgba(5, 7, 10, 0.88)";
    ctx.strokeStyle = "rgba(217, 155, 67, 0.75)";
    ctx.lineWidth = 1;
    ctx.fillRect(px - boxW / 2, py - boxH / 2, boxW, boxH);
    ctx.strokeRect(px - boxW / 2, py - boxH / 2, boxW, boxH);

    ctx.fillStyle = "#f2dfb5";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, px, py + 0.5);
    ctx.restore();
  }

  function getBusLightFactor() {
    const dip = state.powerDipDuration > 0 ? 0.22 : 1.0;
    const wave =
      Math.sin(state.time * 13 + state.cabinFlickerOffset) *
      Math.sin(state.time * 3.7 + state.cabinFlickerOffset * 2.3);
    const flicker = wave > 0.82 ? 0.35 : 0.92 + wave * 0.08;
    return 0.78 * flicker * dip;
  }

  function drawPlayerBus() {
    const bus = state.bus;
    const w = CONFIG.bus.width;
    const h = CONFIG.bus.height;
    const by = bus.y + state.busBounce;
    const bx = bus.x;
    const wheelR = 17;
    const chassisBottom = by - 7;
    const chassisTop = chassisBottom - h;
    const cabinAlpha = getBusLightFactor();

    // Ground contact shadow (fades and shrinks as the bus flies higher in Level 3)
    const altitude = Math.max(0, 560 - bus.y);
    const shadowScale = Math.max(0.35, 1 - altitude / 520);
    const shadowAlpha = Math.max(0.18, 0.74 - altitude / 540);
    const shadowY = Math.max(by + 3, 592);
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(bx + w * 0.5, shadowY, w * 0.52 * shadowScale, 10 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle crimson taillight reflection on wet road behind bus
    const tailAlpha = bus.braking ? 0.56 : 0.28;
    const tailGlow = ctx.createRadialGradient(bx - 14, by - 22, 4, bx - 42, by - 8, bus.braking ? 145 : 95);
    tailGlow.addColorStop(0, `rgba(220, 38, 38, ${tailAlpha})`);
    tailGlow.addColorStop(0.55, `rgba(165, 22, 22, ${tailAlpha * 0.35})`);
    tailGlow.addColorStop(1, "rgba(165, 22, 22, 0)");
    ctx.fillStyle = tailGlow;
    ctx.beginPath();
    ctx.arc(bx - 42, by - 8, bus.braking ? 145 : 95, 0, Math.PI * 2);
    ctx.fill();

    // Volumetric headlights sweeping ahead of the bus
    if (bus.headlightsOn && bus.battery > 0) {
      const headX = bx + w - 4;
      const headY = chassisBottom - 19;
      const beamLen = 520;

      // Primary warm volumetric cone
      const beamGrad = ctx.createLinearGradient(headX, headY, headX + beamLen, headY + 24);
      beamGrad.addColorStop(0, "rgba(255, 236, 185, 0.44)");
      beamGrad.addColorStop(0.42, "rgba(245, 210, 145, 0.18)");
      beamGrad.addColorStop(1, "rgba(245, 210, 145, 0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(headX, headY - 7);
      ctx.lineTo(headX + beamLen, headY - 74);
      ctx.lineTo(headX + beamLen, headY + 78);
      ctx.lineTo(headX, headY + 9);
      ctx.closePath();
      ctx.fill();

      // Secondary inner bright core beam
      const coreGrad = ctx.createLinearGradient(headX, headY, headX + 310, headY + 10);
      coreGrad.addColorStop(0, "rgba(255, 248, 225, 0.36)");
      coreGrad.addColorStop(1, "rgba(255, 248, 225, 0)");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.moveTo(headX, headY - 4);
      ctx.lineTo(headX + 310, headY - 30);
      ctx.lineTo(headX + 310, headY + 34);
      ctx.lineTo(headX, headY + 5);
      ctx.closePath();
      ctx.fill();

      // Wet asphalt reflection sheen in front of bus
      const roadSheen = ctx.createRadialGradient(headX + 125, by + 2, 10, headX + 125, by + 2, 165);
      roadSheen.addColorStop(0, "rgba(255, 224, 155, 0.16)");
      roadSheen.addColorStop(1, "rgba(255, 224, 155, 0)");
      ctx.save();
      ctx.translate(headX + 125, by + 2);
      ctx.scale(1.4, 0.25);
      ctx.fillStyle = roadSheen;
      ctx.beginPath();
      ctx.arc(0, 0, 165, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Apply subtle suspension pitch around bus center
    ctx.translate(bx + w * 0.5, chassisBottom);
    ctx.rotate(bus.pitch);
    ctx.translate(-(bx + w * 0.5), -chassisBottom);

    // Rooftop AC pod & vents
    ctx.fillStyle = "#12171e";
    ctx.beginPath();
    ctx.roundRect(bx + 76, chassisTop - 8, 66, 9, [4, 4, 0, 0]);
    ctx.fill();
    ctx.fillRect(bx + 188, chassisTop - 5, 34, 6);

    // Main bus body shell (crimson red in Level 3, dark brown in Level 4)
    const bodyGrad = ctx.createLinearGradient(0, chassisTop, 0, chassisBottom);
    if (state.level >= 4) {
      bodyGrad.addColorStop(0, "#754726");
      bodyGrad.addColorStop(0.55, "#4f2e17");
      bodyGrad.addColorStop(1, "#2b180c");
    } else if (state.level === 3) {
      bodyGrad.addColorStop(0, "#7c191f");
      bodyGrad.addColorStop(0.55, "#541015");
      bodyGrad.addColorStop(1, "#2f080b");
    } else {
      bodyGrad.addColorStop(0, "#242c38");
      bodyGrad.addColorStop(0.55, "#192029");
      bodyGrad.addColorStop(1, "#0f141a");
    }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(bx + 10, chassisTop);
    ctx.lineTo(bx + w - 28, chassisTop);
    ctx.quadraticCurveTo(bx + w - 10, chassisTop, bx + w - 6, chassisTop + 20);
    ctx.lineTo(bx + w, chassisBottom - 18);
    ctx.quadraticCurveTo(bx + w, chassisBottom, bx + w - 12, chassisBottom);
    ctx.lineTo(bx + 8, chassisBottom);
    ctx.quadraticCurveTo(bx, chassisBottom, bx, chassisBottom - 10);
    ctx.lineTo(bx, chassisTop + 12);
    ctx.quadraticCurveTo(bx, chassisTop, bx + 10, chassisTop);
    ctx.closePath();
    ctx.fill();

    // Passing streetlight rim-highlight on bus roof
    for (const lamp of state.streetlights) {
      if (lamp.x < bx - 180 || lamp.x > bx + w + 180) continue;
      const intensity = getStreetlightIntensity(lamp);
      if (intensity <= 0.05) continue;
      const roofGlow = ctx.createRadialGradient(lamp.x, chassisTop, 6, lamp.x, chassisTop, 140);
      roofGlow.addColorStop(0, `rgba(255, 200, 115, ${0.35 * intensity})`);
      roofGlow.addColorStop(1, "rgba(255, 200, 115, 0)");
      ctx.fillStyle = roofGlow;
      ctx.fillRect(bx + 4, chassisTop - 2, w - 16, 16);
    }

    // Lower skirt & weathered amber transit stripe
    ctx.fillStyle = state.level >= 4 ? "#1a0f07" : state.level === 3 ? "#1f0709" : "#0b0e13";
    ctx.fillRect(bx + 2, chassisBottom - 24, w - 5, 22);
    ctx.fillStyle = "#a56e28";
    ctx.fillRect(bx + 4, chassisBottom - 40, w - 10, 6);
    ctx.fillStyle = "rgba(225, 175, 95, 0.35)";
    ctx.fillRect(bx + 4, chassisBottom - 40, w - 10, 1.5);

    // Route "404" stencil on rear side panel
    ctx.fillStyle = "rgba(215, 195, 155, 0.48)";
    ctx.font = "bold 9px monospace";
    ctx.fillText("404", bx + 14, chassisBottom - 28);

    // Illuminated amber destination sign above windshield
    ctx.fillStyle = "#0b0d10";
    ctx.fillRect(bx + w - 52, chassisTop + 7, 36, 11);
    ctx.fillStyle = `rgba(255, 192, 92, ${0.68 + cabinAlpha * 0.25})`;
    ctx.fillRect(bx + w - 50, chassisTop + 9, 32, 7);
    ctx.fillStyle = "#1a1106";
    ctx.font = "bold 6px monospace";
    ctx.fillText("404", bx + w - 41, chassisTop + 14.5);

    // Passenger windows (5 warm-lit horror cabin panes)
    const winStartX = bx + 20;
    const winY = chassisTop + 18;
    const winW = 38;
    const winH = 34;
    const winGap = 7;

    for (let i = 0; i < 5; i++) {
      const wx = winStartX + i * (winW + winGap);

      // Warm flickering interior glow
      const winGrad = ctx.createLinearGradient(wx, winY, wx, winY + winH);
      winGrad.addColorStop(0, `rgba(235, 182, 102, ${0.32 * cabinAlpha})`);
      winGrad.addColorStop(1, `rgba(45, 58, 70, ${0.55})`);
      ctx.fillStyle = winGrad;
      ctx.beginPath();
      ctx.roundRect(wx, winY, winW, winH, 4);
      ctx.fill();

      // Seat headrest silhouette inside
      ctx.fillStyle = "rgba(12, 15, 20, 0.72)";
      ctx.fillRect(wx + 7, winY + 18, 9, 16);
      ctx.fillRect(wx + 24, winY + 18, 9, 16);

      // Subtle hanging strap
      const sway = Math.sin(state.time * 2.8 + i) * 2;
      ctx.strokeStyle = "rgba(20, 24, 30, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(wx + 19, winY);
      ctx.lineTo(wx + 19 + sway, winY + 11);
      ctx.stroke();

      // Glass reflection streak
      ctx.fillStyle = "rgba(195, 220, 245, 0.08)";
      ctx.beginPath();
      ctx.moveTo(wx + 6, winY);
      ctx.lineTo(wx + 15, winY);
      ctx.lineTo(wx + 7, winY + winH);
      ctx.lineTo(wx + 1, winY + winH);
      ctx.closePath();
      ctx.fill();

      // Rubber window frame
      ctx.strokeStyle = "#0b0e12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(wx, winY, winW, winH, 4);
      ctx.stroke();
    }

    // Front sloped windshield & driver silhouette
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bx + w - 58, winY);
    ctx.lineTo(bx + w - 12, winY);
    ctx.lineTo(bx + w - 5, winY + 38);
    ctx.lineTo(bx + w - 58, winY + 38);
    ctx.closePath();
    ctx.clip();

    const windGrad = ctx.createLinearGradient(bx + w - 58, winY, bx + w - 5, winY + 38);
    windGrad.addColorStop(0, "#101824");
    windGrad.addColorStop(1, "#223042");
    ctx.fillStyle = windGrad;
    ctx.fillRect(bx + w - 60, winY, 60, 40);

    // Driver silhouette
    ctx.fillStyle = "#0a0d12";
    ctx.beginPath();
    ctx.arc(bx + w - 33, winY + 16, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(bx + w - 41, winY + 22, 16, 18, 4);
    ctx.fill();

    // Faint green dashboard glow
    ctx.fillStyle = "rgba(88, 195, 145, 0.55)";
    ctx.fillRect(bx + w - 22, winY + 33, 8, 2.5);
    ctx.restore();

    ctx.strokeStyle = "#0b0e12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + w - 58, winY);
    ctx.lineTo(bx + w - 12, winY);
    ctx.lineTo(bx + w - 5, winY + 38);
    ctx.lineTo(bx + w - 58, winY + 38);
    ctx.closePath();
    ctx.stroke();

    // Side-view mirror
    ctx.strokeStyle = "#12171e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + w - 8, winY + 10);
    ctx.lineTo(bx + w + 5, winY + 10);
    ctx.lineTo(bx + w + 5, winY + 24);
    ctx.stroke();
    ctx.fillStyle = "#1d242e";
    ctx.fillRect(bx + w + 2, winY + 12, 5, 13);

    // Roof clearance marker lights
    ctx.fillStyle = "rgba(255, 178, 72, 0.85)";
    ctx.fillRect(bx + w - 14, chassisTop + 2, 5, 3);
    ctx.fillStyle = "rgba(215, 48, 48, 0.85)";
    ctx.fillRect(bx + 4, chassisTop + 2, 5, 3);

    // Rear taillight / brake light lens
    ctx.fillStyle = bus.braking ? "#ff3b3b" : "#a82424";
    ctx.fillRect(bx - 1, chassisBottom - 28, 4, 12);

    // Front headlight lens & bumper
    ctx.fillStyle = bus.headlightsOn && bus.battery > 0 ? "#fff3c4" : "#3a3934";
    ctx.fillRect(bx + w - 4, chassisBottom - 24, 5, 10);
    ctx.fillStyle = "#262d36";
    ctx.fillRect(bx + w - 10, chassisBottom - 8, 12, 6);
    ctx.fillRect(bx - 3, chassisBottom - 8, 12, 6);

    // Wheel arches
    const rearWheelX = bx + 68;
    const frontWheelX = bx + w - 66;
    for (const wx of [rearWheelX, frontWheelX]) {
      ctx.fillStyle = "#06080b";
      ctx.beginPath();
      ctx.arc(wx, chassisBottom, wheelR + 4, Math.PI, Math.PI * 2);
      ctx.fill();

      // Hover-thruster glow under wheels only while flying in Level 3 & Level 4
      if (state.level === 3 || state.level === 4) {
        const pulse = 0.72 + Math.sin(state.time * 16) * 0.18;
        const thrust = ctx.createRadialGradient(wx, by + 4, 2, wx, by + 18, 34);
        thrust.addColorStop(0, `rgba(115, 220, 210, ${0.72 * pulse})`);
        thrust.addColorStop(0.5, `rgba(80, 175, 195, ${0.28 * pulse})`);
        thrust.addColorStop(1, "rgba(80, 175, 195, 0)");
        ctx.fillStyle = thrust;
        ctx.beginPath();
        ctx.arc(wx, by + 14, 34, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Spinning wheels
    drawWheel(rearWheelX, by - wheelR + 2, wheelR);
    drawWheel(frontWheelX, by - wheelR + 2, wheelR);

    ctx.restore();
  }

  function drawWheel(x, y, radius) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.roadOffset * 0.055);

    ctx.fillStyle = "#090b0f";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#2b323d";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#3f4957";
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
      ctx.lineTo(Math.cos(a) * (radius * 0.54), Math.sin(a) * (radius * 0.54));
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawRainOverlay() {
    ctx.save();
    ctx.lineWidth = 1.1;
    for (const drop of state.rain) {
      ctx.strokeStyle = `rgba(175, 198, 224, ${drop.alpha})`;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.len * 0.42, drop.y + drop.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLightingMask() {
    const bus = state.bus;
    const w = CONFIG.bus.width;
    const by = bus.y + state.busBounce;
    const cabinAlpha = getBusLightFactor();

    // Fill offscreen canvas with deep nocturnal darkness
    lightCtx.globalCompositeOperation = "source-over";
    lightCtx.clearRect(0, 0, CONFIG.width, CONFIG.height);
    lightCtx.fillStyle =
      state.powerDipDuration > 0
        ? "rgba(2, 3, 6, 0.9)"
        : "rgba(3, 5, 9, 0.72)";
    lightCtx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // Cut out light sources with destination-out
    lightCtx.globalCompositeOperation = "destination-out";

    // Soft glow around the bus cabin windows & destination sign
    const busAura = lightCtx.createRadialGradient(
      bus.x + w * 0.5,
      by - 58,
      20,
      bus.x + w * 0.5,
      by - 58,
      220
    );
    busAura.addColorStop(0, `rgba(0, 0, 0, ${0.72 * cabinAlpha})`);
    busAura.addColorStop(0.65, `rgba(0, 0, 0, ${0.28 * cabinAlpha})`);
    busAura.addColorStop(1, "rgba(0, 0, 0, 0)");
    lightCtx.fillStyle = busAura;
    lightCtx.beginPath();
    lightCtx.arc(bus.x + w * 0.5, by - 58, 220, 0, Math.PI * 2);
    lightCtx.fill();

    // Passing streetlights briefly wash across the bus and wet road
    for (const lamp of state.streetlights) {
      if (lamp.x < -220 || lamp.x > CONFIG.width + 220) continue;
      const intensity = getStreetlightIntensity(lamp);
      if (intensity <= 0.05) continue;
      const g = lightCtx.createRadialGradient(lamp.x - 24, 330, 24, lamp.x - 24, 330, 350);
      g.addColorStop(0, `rgba(0, 0, 0, ${0.76 * intensity})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      lightCtx.fillStyle = g;
      lightCtx.beginPath();
      lightCtx.arc(lamp.x - 24, 330, 350, 0, Math.PI * 2);
      lightCtx.fill();
    }

    // Safe bus stops glow warmly through the darkness; dangerous ones only flicker dimly
    for (const stop of state.busStops) {
      if (stop.x < -160 || stop.x > CONFIG.width + 160) continue;
      const radius = stop.isSafe ? 130 : 75;
      const alpha = stop.isSafe
        ? 0.72
        : Math.sin(state.time * 22 + stop.flickerOffset) > 0.3
          ? 0.35
          : 0.08;
      const sg = lightCtx.createRadialGradient(stop.x, 470, 10, stop.x, 470, radius);
      sg.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
      sg.addColorStop(1, "rgba(0, 0, 0, 0)");
      lightCtx.fillStyle = sg;
      lightCtx.beginPath();
      lightCtx.arc(stop.x, 470, radius, 0, Math.PI * 2);
      lightCtx.fill();
    }

    // Bus rear taillight / brake light glow
    const tailRadius = bus.braking ? 145 : 105;
    const tailLightCut = lightCtx.createRadialGradient(bus.x - 16, by - 22, 10, bus.x - 16, by - 22, tailRadius);
    tailLightCut.addColorStop(0, bus.braking ? "rgba(0, 0, 0, 0.72)" : "rgba(0, 0, 0, 0.5)");
    tailLightCut.addColorStop(1, "rgba(0, 0, 0, 0)");
    lightCtx.fillStyle = tailLightCut;
    lightCtx.beginPath();
    lightCtx.arc(bus.x - 16, by - 22, tailRadius, 0, Math.PI * 2);
    lightCtx.fill();

    // Bus headlights carve a long beam through the darkness & fog
    if (bus.headlightsOn && bus.battery > 0) {
      const ox = bus.x + w - 4;
      const oy = by - 26;
      const beamLen = 540;
      const spread = 0.22;

      const headGrad = lightCtx.createRadialGradient(ox, oy, 12, ox, oy, beamLen);
      headGrad.addColorStop(0, "rgba(0, 0, 0, 0.98)");
      headGrad.addColorStop(0.62, "rgba(0, 0, 0, 0.74)");
      headGrad.addColorStop(1, "rgba(0, 0, 0, 0)");

      lightCtx.fillStyle = headGrad;
      lightCtx.beginPath();
      lightCtx.moveTo(ox, oy);
      lightCtx.arc(ox, oy, beamLen, -spread + bus.pitch, spread + bus.pitch);
      lightCtx.closePath();
      lightCtx.fill();
    }

    // Apply darkness mask over main scene
    ctx.drawImage(lightCanvas, 0, 0);

    // Subtle warm tint inside active headlight beam
    if (bus.headlightsOn && bus.battery > 0) {
      const ox = bus.x + w - 4;
      const oy = by - 26;
      const tint = ctx.createRadialGradient(ox, oy, 8, ox, oy, 500);
      tint.addColorStop(0, "rgba(255, 232, 180, 0.14)");
      tint.addColorStop(1, "rgba(255, 232, 180, 0)");
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, 500, -0.2 + bus.pitch, 0.2 + bus.pitch);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawFollower() {
    const bus = state.bus;
    const dist = state.level === 1 ? 195 + Math.sin(state.time * 0.9) * 14 : state.follower.distance;
    const fx = bus.x - dist;
    if (fx < -80) return;

    const fy = bus.y + 2;
    const lurch = Math.sin(state.time * 5.2) * 3.5;
    const stride = Math.sin(state.time * 7.5) * 8;
    const closeness = Math.max(0, Math.min(1, 1 - state.follower.distance / 280));

    ctx.save();
    ctx.translate(fx, fy);

    // Dark shadow pool beneath creature
    ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eerie mist aura around the creature (green toxic glow in Level 5)
    const aura = ctx.createRadialGradient(0, -52, 6, 0, -52, 68);
    if (state.level >= 5) {
      aura.addColorStop(0, `rgba(45, 210, 95, ${0.26 + closeness * 0.28})`);
      aura.addColorStop(0.55, `rgba(220, 45, 45, ${0.14 + closeness * 0.16})`);
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    } else {
      aura.addColorStop(0, `rgba(120, 18, 22, ${0.14 + closeness * 0.22})`);
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -52, 68, 0, Math.PI * 2);
    ctx.fill();

    // Gaunt, elongated limbs (green in Level 5)
    ctx.strokeStyle = state.level >= 5 ? "#1f7a38" : "#050608";
    ctx.lineCap = "round";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-5, -38 + lurch * 0.3);
    ctx.lineTo(-7 + stride, 0);
    ctx.moveTo(5, -38 + lurch * 0.3);
    ctx.lineTo(7 - stride, 0);
    ctx.stroke();

    // Hunched torso & tattered silhouette (crimson red in Level 5)
    ctx.fillStyle = state.level >= 5 ? "#b52323" : "#050608";
    ctx.beginPath();
    ctx.moveTo(-14, -36 + lurch * 0.5);
    ctx.quadraticCurveTo(-18, -76 + lurch, 2, -88 + lurch);
    ctx.quadraticCurveTo(18, -72 + lurch, 14, -34 + lurch * 0.5);
    ctx.closePath();
    ctx.fill();

    // Yellow & green spines/markings on the Level 5 monster
    if (state.level >= 5) {
      ctx.fillStyle = "#e8c438";
      ctx.fillRect(-5, -74 + lurch, 10, 4);
      ctx.fillStyle = "#29a84a";
      ctx.fillRect(-7, -60 + lurch, 14, 5);
    }

    // Long reaching claw-like arm toward the bus (yellow-tipped claw in Level 5)
    ctx.strokeStyle = state.level >= 5 ? "#b52323" : "#050608";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(8, -68 + lurch);
    ctx.quadraticCurveTo(22, -62 + lurch, 30, -52 + lurch);
    ctx.stroke();
    if (state.level >= 5) {
      ctx.fillStyle = "#f0d443";
      ctx.beginPath();
      ctx.arc(31, -51 + lurch, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Head (green in Level 5)
    ctx.fillStyle = state.level >= 5 ? "#268c42" : "#050608";
    ctx.beginPath();
    ctx.arc(4, -95 + lurch, 10.5, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eyes staring at the bus (bright yellow in Level 5, pale-crimson otherwise)
    ctx.fillStyle =
      state.level >= 5
        ? `rgba(255, 226, 65, ${0.88 + closeness * 0.12})`
        : `rgba(255, 110, 110, ${0.75 + closeness * 0.25})`;
    ctx.fillRect(6, -97 + lurch, 3, 2.5);
    ctx.fillRect(11, -97 + lurch, 3, 2.5);

    ctx.restore();
  }

  function drawObstacles() {
    if (state.level < 2) return;
    for (const ob of state.obstacles) {
      ctx.save();
      ctx.translate(ob.x, ob.y);

      // Ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.beginPath();
      ctx.ellipse(0, 6, ob.w * 0.55, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      if (ob.type === "vehicle") {
        // Abandoned rusted car silhouette with flickering hazard tail-light
        ctx.fillStyle = "#262324";
        ctx.beginPath();
        ctx.roundRect(-56, -26, 112, 24, [8, 12, 4, 4]);
        ctx.fill();
        ctx.fillStyle = "#1d1c1f";
        ctx.beginPath();
        ctx.moveTo(-34, -26);
        ctx.lineTo(-20, -44);
        ctx.lineTo(20, -44);
        ctx.lineTo(36, -26);
        ctx.closePath();
        ctx.fill();
        // Broken windshield / side glass
        ctx.fillStyle = "rgba(18, 24, 32, 0.9)";
        ctx.fillRect(-18, -40, 18, 12);
        ctx.fillRect(4, -40, 16, 12);
        // Wheels
        ctx.fillStyle = "#08090c";
        ctx.beginPath();
        ctx.arc(-34, -2, 10, 0, Math.PI * 2);
        ctx.arc(34, -2, 10, 0, Math.PI * 2);
        ctx.fill();
        // Dim flickering hazard light
        const blink = Math.sin(state.time * 9 + ob.swayPhase) > 0.1;
        if (blink) {
          ctx.fillStyle = "rgba(255, 110, 48, 0.85)";
          ctx.fillRect(-56, -18, 5, 6);
          const hg = ctx.createRadialGradient(-56, -15, 2, -56, -15, 32);
          hg.addColorStop(0, "rgba(255, 110, 48, 0.4)");
          hg.addColorStop(1, "rgba(255, 110, 48, 0)");
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(-56, -15, 32, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ob.type === "barrier") {
        // Road barrier with hazard stripes
        ctx.fillStyle = "#2b2f36";
        ctx.fillRect(-19, -24, 4, 28);
        ctx.fillRect(15, -24, 4, 28);
        ctx.fillStyle = "#d99b43";
        ctx.fillRect(-24, -22, 48, 11);
        ctx.fillStyle = "#14161a";
        ctx.fillRect(-14, -22, 8, 11);
        ctx.fillRect(4, -22, 8, 11);
      } else {
        // Mysterious shadow drifting across the road
        const sway = Math.sin(state.time * 6 + ob.swayPhase) * 3;
        const aura = ctx.createRadialGradient(0, -34, 4, 0, -34, 44);
        aura.addColorStop(0, "rgba(110, 22, 28, 0.28)");
        aura.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, -34, 44, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(6, 7, 10, 0.92)";
        ctx.beginPath();
        ctx.moveTo(-14, 4);
        ctx.quadraticCurveTo(-18 + sway, -38, 0, -64);
        ctx.quadraticCurveTo(18 - sway, -38, 14, 4);
        ctx.closePath();
        ctx.fill();

        // Pale-crimson eyes
        ctx.fillStyle = "rgba(255, 110, 110, 0.8)";
        ctx.fillRect(-6, -48, 3, 2.5);
        ctx.fillRect(3, -48, 3, 2.5);
      }

      ctx.restore();
    }
  }

  function drawLevel5Foreground() {
    if (state.level < 5) return;

    // Gnarled dark tree passing in front of the bus along the foreground edge
    const tree = state.level5FrontTree;
    ctx.save();
    ctx.fillStyle = "#040508";
    drawTreeSilhouette(
      ctx,
      { x: tree.x, width: tree.width, height: tree.height, kind: "dead", lean: -16 },
      720,
      1
    );

    // 4 black bat-like birds flying in front of the bus
    const busFrontX = state.bus.x + CONFIG.bus.width;
    for (const bat of state.level5Bats) {
      const bx = busFrontX + (bat.offsetX - 360);
      const by = bat.y + Math.sin(state.time * 4.2 + bat.phase) * 16;
      const flap = Math.sin(state.time * 16 + bat.phase) * 11;

      ctx.save();
      ctx.translate(bx, by);
      ctx.fillStyle = "#050507";
      ctx.strokeStyle = "#050507";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";

      // Scalloped bat wings
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-12, -10 - flap, -22, -2 - flap * 0.6);
      ctx.quadraticCurveTo(-12, 3, 0, 2);
      ctx.quadraticCurveTo(12, 3, 22, -2 - flap * 0.6);
      ctx.quadraticCurveTo(12, -10 - flap, 0, 0);
      ctx.fill();

      // Small bat body & pointed ears
      ctx.beginPath();
      ctx.ellipse(0, 1, 4.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3, -4);
      ctx.lineTo(-4, -9);
      ctx.lineTo(-1, -5);
      ctx.moveTo(3, -4);
      ctx.lineTo(4, -9);
      ctx.lineTo(1, -5);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function render() {
    drawNightOutside();
    drawBusStops();
    drawObstacles();
    drawRainOverlay();
    drawFollower();
    drawPlayerBus();
    drawLevel5Foreground();
    drawLightingMask();
    drawFogBand(ctx, 2, 0.42);
    drawBusStopPrompt();
  }

  // =========================================================================
  // 9. MAIN LOOP & INITIALIZATION
  // =========================================================================
  let lastTime = 0;

  function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(CONFIG.maxDelta, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  initWorld();
  updateHUD();
  setMode(GAME_STATE.TITLE);
  requestAnimationFrame(gameLoop);
})();
