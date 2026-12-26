(() => {
  "use strict";

  window.PIXEL_SCENES = window.PIXEL_SCENES || {};

  // Color helpers (crisp RGB strings without blur or gradients)
  const PAL = {
    // Locomotive & tender
    ironDeep: "#0c111b",
    ironDark: "#141c29",
    ironMid: "#222e42",
    ironHi: "#3a4d6b",
    ironRim: "#5c7394",
    rodDark: "#495870",
    rodHi: "#8da4c2",
    boilerDark: "#101724",
    boilerMid: "#1e2a3f",
    boilerHi: "#2f415e",
    boilerTop: "#4c6387",
    brassDark: "#967236",
    brassHi: "#dbb86c",
    liveryDark: "#5e262c",
    liveryMid: "#82363e",
    coalDark: "#0b0e16",
    coalHi: "#2d3a50",

    // Carriages
    carShadow: "#0e1522",
    carDark: "#152033",
    carMid: "#1e2e47",
    carHi: "#2f4466",
    roofDark: "#101724",
    roofSnowEdge: "#a8c2e0",
    roofSnowTop: "#dceafa",
    doorSeam: "#0c111a",

    // Warm lights
    lampCore: "#fffce6",
    lampRim: "#ffda82",
    winBright: "#fff0bf",
    winWarm: "#ffdb8a",
    winAmber: "#f5aa44",
    winCurtain: "#b86d28",
    winDrape: "#2d2126",
    winDim: "#4a3228",
    winOff: "#21293c",
    fireGlow: "#ff7e2e",
    fireCore: "#ffbe55",

    // Tail lanterns
    tailCore: "#ff8c78",
    tailRed: "#f53b30",
    tailDark: "#8f1c1c",

    // Signals
    sigAmberCore: "#fff2c9",
    sigAmberMid: "#ffbc58",
    sigEmeraldCore: "#e2fff1",
    sigEmeraldMid: "#4ed69a",
    sigHood: "#101622",

    // Snow specs
    snowEdge: "#9cb6d6",
    snowHi: "#d4e6f8",
    railGlint: "#ffdf99",
  };

  const RGB = {
    headOuter: [255, 208, 118],
    headInner: [255, 242, 198],
    underGlow: [255, 176, 74],
    archGlow: [255, 166, 68],
    tailGlow: [255, 58, 48],
    sigAmber: [255, 176, 72],
    sigEmerald: [72, 214, 150],
    steamCold: [204, 222, 246],
    steamHot: [242, 230, 212],
    steamHiss: [178, 200, 228],
    mistBack: [92, 122, 162],
    mistMid: [134, 166, 206],
    mistFg: [152, 182, 220],
    snowCold: [222, 236, 255],
    snowBeam: [255, 228, 156],
    snowWarm: [255, 196, 108],
    snowTail: [255, 96, 82],
  };

  // Internal scene state
  let S = null;

  function buildMoonMask(W, H, moon) {
    if (!Array.isArray(moon) || moon.length < 3) return null;
    const mx = Number(moon[0]);
    const my = Number(moon[1]);
    const mr = Number(moon[2]);
    if (!Number.isFinite(mx) || !Number.isFinite(my) || !Number.isFinite(mr) || mr <= 0) return null;
    const mask = new Uint8Array(W * H);
    mask.fill(255);
    const rr = mr + 4;
    const rr2 = rr * rr;
    const x0 = Math.max(0, Math.floor(mx - rr));
    const x1 = Math.min(W - 1, Math.ceil(mx + rr));
    const y0 = Math.max(0, Math.floor(my - rr));
    const y1 = Math.min(H - 1, Math.ceil(my + rr));
    for (let y = y0; y <= y1; y++) {
      const dy = y - my;
      const row = y * W;
      for (let x = x0; x <= x1; x++) {
        const dx = x - mx;
        if (dx * dx + dy * dy <= rr2) mask[row + x] = 0;
      }
    }
    return mask;
  }

  function normalizeAnchors(api) {
    const { W, H, isPortrait, anchors } = api;
    const a = anchors || {};

    const trackY = Number.isFinite(a.track_y)
      ? Math.round(a.track_y)
      : Math.round(H * (isPortrait ? 0.56 : 0.54));

    const bridgeX0 = Number.isFinite(a.bridge_x0)
      ? Math.round(a.bridge_x0)
      : (isPortrait ? 0 : Math.round(W * 0.08));

    const bridgeX1 = Number.isFinite(a.bridge_x1)
      ? Math.round(a.bridge_x1)
      : (isPortrait ? W : Math.round(W * 0.92));

    let arches = [];
    if (Array.isArray(a.bridge_arch_centers) && a.bridge_arch_centers.length > 0) {
      arches = a.bridge_arch_centers
        .map((v) => Math.round(Number(v)))
        .filter((v) => Number.isFinite(v));
    } else {
      const span = Math.max(80, bridgeX1 - bridgeX0);
      const count = isPortrait ? 4 : 7;
      for (let i = 0; i < count; i++) {
        arches.push(Math.round(bridgeX0 + (span * (i + 0.5)) / count));
      }
    }

    const signals = [];
    if (Array.isArray(a.signals)) {
      for (let i = 0; i < a.signals.length; i++) {
        const s = a.signals[i];
        if (!Array.isArray(s) || s.length < 2) continue;
        const sx = Math.round(Number(s[0]));
        const sy = Math.round(Number(s[1]));
        if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
        const kind = String(s[2] || "amber").toLowerCase().indexOf("em") >= 0 ? "emerald" : "amber";
        signals.push({ x: sx, y: sy, kind, phase: i * 1.9 + 0.4 });
      }
    }

    const gorgeY = Number.isFinite(a.gorge_y)
      ? Math.round(a.gorge_y)
      : Math.min(H - 16, trackY + (isPortrait ? 90 : 62));

    const treeLineY = Number.isFinite(a.tree_line_y)
      ? Math.round(a.tree_line_y)
      : Math.max(20, trackY - (isPortrait ? 44 : 30));

    const moon = Array.isArray(a.moon) && a.moon.length >= 3 ? a.moon : null;

    return { trackY, bridgeX0, bridgeX1, arches, signals, gorgeY, treeLineY, moon };
  }

  function buildTrainSpec(api) {
    const { W, isPortrait } = api;
    if (isPortrait) {
      const locoW = 40;
      const tenderW = 17;
      const carW = 34;
      const carCount = 4;
      const carGap = 2;
      const locoTenderGap = 2;
      const tenderCarGap = 2;
      const trainLen =
        locoW + locoTenderGap + tenderW + tenderCarGap +
        carCount * carW + (carCount - 1) * carGap;
      const startX = -92;
      const endX = W + trainLen + 36;
      const speed = 34; // px/sec — calm hypnotic climb across 288px portrait
      const crossDur = (endX - startX) / speed;
      const pauseDur = 8.0;
      const cycleDur = crossDur + pauseDur;
      // Place locomotive front around ~44% across at t=0 so frame 0 looks iconic immediately
      const t0X = Math.round(W * 0.44);
      const tOffset = (t0X - startX) / speed;
      return {
        locoW, tenderW, carW, carCount, carGap,
        locoTenderGap, tenderCarGap, trainLen,
        diningIdx: 1,
        stackOffFromBack: 30.5,
        stackTopDy: 18,
        headlampOffFromBack: 36,
        headlampDy: 11,
        headConeLen: 108,
        headInnerLen: 54,
        startX, endX, speed, crossDur, pauseDur, cycleDur, tOffset,
      };
    }

    const locoW = 46;
    const tenderW = 20;
    const carW = 38;
    const carCount = 6;
    const carGap = 3;
    const locoTenderGap = 2;
    const tenderCarGap = 3;
    const trainLen =
      locoW + locoTenderGap + tenderW + tenderCarGap +
      carCount * carW + (carCount - 1) * carGap;
    const startX = -102;
    const endX = W + trainLen + 42;
    const speed = 50; // px/sec — graceful ~10s screen transit across 512px
    const crossDur = (endX - startX) / speed;
    const pauseDur = 7.9;
    const cycleDur = crossDur + pauseDur;
    // Start locomotive crossing viaduct near ~41% across at t=0
    const t0X = Math.round(W * 0.41);
    const tOffset = (t0X - startX) / speed;
    return {
      locoW, tenderW, carW, carCount, carGap,
      locoTenderGap, tenderCarGap, trainLen,
      diningIdx: 2,
      stackOffFromBack: 35.5,
      stackTopDy: 19,
      headlampOffFromBack: 42,
      headlampDy: 11,
      headConeLen: 146,
      headInnerLen: 72,
      startX, endX, speed, crossDur, pauseDur, cycleDur, tOffset,
    };
  }

  function trainStateAt(t) {
    const spec = S.spec;
    const shifted = Math.max(0, t + spec.tOffset);
    const cycleIdx = Math.floor(shifted / spec.cycleDur);
    const phase = shifted - cycleIdx * spec.cycleDur;
    const onRun = phase <= spec.crossDur;
    const locoFrontX = onRun
      ? spec.startX + phase * spec.speed
      : spec.endX + 40;
    const approachingLeft = !onRun && (spec.cycleDur - phase) < 2.2;
    const approachFrac = approachingLeft
      ? apiClamp((2.2 - (spec.cycleDur - phase)) / 2.2, 0, 1)
      : 0;
    return {
      cycleIdx,
      phase,
      onRun,
      locoFrontX,
      locoBackX: locoFrontX - spec.locoW,
      approachingLeft,
      approachFrac,
    };
  }

  function apiClamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function resetParticles() {
    S.steamCold = [];
    S.steamHot = [];
    S.steamHiss = [];
    S.sparks = [];
    S.steamTimer = 0;
    S.hissTimer = 0;
    S.sparkTimer = 0;
    S.lastT = 0;
    S.rand = S.api.rng(20261226 + (S.api.isPortrait ? 91 : 0));
  }

  function stepParticles(api, t, dt, ts) {
    if (dt <= 0) return;
    const spec = S.spec;
    const trackY = S.anc.trackY;
    const wind = api.windAt(t);
    const r = S.rand;

    const stackX = ts.locoBackX + spec.stackOffFromBack;
    const stackY = trackY - spec.stackTopDy;
    const stackVisible = ts.onRun && stackX > -60 && stackX < api.W + 24;

    if (stackVisible) {
      S.steamTimer += dt;
      const emitEvery = 0.068;
      while (S.steamTimer >= emitEvery) {
        S.steamTimer -= emitEvery;
        // Fresh warm puff right at the smokestack mouth
        S.steamHot.push({
          x: stackX + (r() - 0.5) * 1.4,
          y: stackY - 0.5,
          vx: -12 - r() * 8,
          vy: -16 - r() * 6,
          r0: 1.3 + r() * 0.6,
          r1: 2.8 + r() * 1.1,
          age: 0,
          maxAge: 0.42 + r() * 0.16,
        });
        // Billowing moonlit blue-white plume curling back over the cars
        S.steamCold.push({
          x: stackX - 1 + (r() - 0.5) * 1.8,
          y: stackY - 1.5,
          vx: -17 - r() * 12,
          vy: -13 - r() * 7,
          r0: 1.8 + r() * 0.8,
          r1: (api.isPortrait ? 5.6 : 7.2) + r() * 2.8,
          age: 0,
          maxAge: 2.1 + r() * 1.1,
        });
      }

      // Subtle low cylinder steam hiss near the front wheels
      S.hissTimer += dt;
      const hissEvery = 0.24;
      while (S.hissTimer >= hissEvery) {
        S.hissTimer -= hissEvery;
        const pulse = Math.sin(ts.locoFrontX * 0.34);
        if (pulse > -0.25) {
          S.steamHiss.push({
            x: ts.locoBackX + (api.isPortrait ? 31 : 36),
            y: trackY - 2.5,
            vx: -16 - r() * 10,
            vy: -3 - r() * 3.5,
            r0: 1.0,
            r1: 2.8 + r() * 1.1,
            age: 0,
            maxAge: 0.65 + r() * 0.3,
          });
        }
      }

      // Rare tiny amber cinders from the stack
      S.sparkTimer += dt;
      const sparkEvery = 0.28 + r() * 0.22;
      if (S.sparkTimer >= sparkEvery) {
        S.sparkTimer = 0;
        if (r() < 0.72) {
          S.sparks.push({
            x: stackX + (r() - 0.5) * 1.6,
            y: stackY - 1,
            vx: -26 - r() * 20,
            vy: -18 - r() * 14,
            age: 0,
            maxAge: 0.45 + r() * 0.38,
            bright: r() < 0.45,
          });
        }
      }
    }

    // Update puff lists
    for (let i = S.steamHot.length - 1; i >= 0; i--) {
      const p = S.steamHot[i];
      p.age += dt;
      if (p.age >= p.maxAge) { S.steamHot.splice(i, 1); continue; }
      p.x += (p.vx + wind * 0.28) * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.55, dt);
    }

    for (let i = S.steamCold.length - 1; i >= 0; i--) {
      const p = S.steamCold[i];
      p.age += dt;
      if (p.age >= p.maxAge) { S.steamCold.splice(i, 1); continue; }
      const u = p.age / p.maxAge;
      p.x += (p.vx + wind * (0.35 + u * 0.38)) * dt;
      p.y += p.vy * (1 - u * 0.62) * dt;
      p.vx *= Math.pow(0.68, dt);
    }

    for (let i = S.steamHiss.length - 1; i >= 0; i--) {
      const p = S.steamHiss[i];
      p.age += dt;
      if (p.age >= p.maxAge) { S.steamHiss.splice(i, 1); continue; }
      p.x += (p.vx + wind * 0.25) * dt;
      p.y += p.vy * dt;
    }

    for (let i = S.sparks.length - 1; i >= 0; i--) {
      const sp = S.sparks[i];
      sp.age += dt;
      if (sp.age >= sp.maxAge) { S.sparks.splice(i, 1); continue; }
      sp.x += (sp.vx + wind * 0.55) * dt;
      sp.y += sp.vy * dt;
      sp.vy += 26 * dt; // subtle gravity arc
    }

    // Hard caps keep performance locked forever
    if (S.steamCold.length > 52) S.steamCold.splice(0, S.steamCold.length - 52);
    if (S.steamHot.length > 10) S.steamHot.splice(0, S.steamHot.length - 10);
    if (S.steamHiss.length > 10) S.steamHiss.splice(0, S.steamHiss.length - 10);
    if (S.sparks.length > 12) S.sparks.splice(0, S.sparks.length - 12);
  }

  function warmUpAtZero(api) {
    // Pre-simulate steam trail leading up to t=0 so frame 0 already has a lush trailing plume!
    const warmupDur = 2.6;
    const step = 0.06;
    for (let s = -warmupDur; s < 0; s += step) {
      const shifted = s + S.spec.tOffset;
      if (shifted >= 0) {
        const cycleIdx = Math.floor(shifted / S.spec.cycleDur);
        const phase = shifted - cycleIdx * S.spec.cycleDur;
        const onRun = phase <= S.spec.crossDur;
        const fx = onRun ? S.spec.startX + phase * S.spec.speed : S.spec.endX + 40;
        stepParticles(api, Math.max(0, s + warmupDur), step, {
          onRun,
          locoFrontX: fx,
          locoBackX: fx - S.spec.locoW,
        });
      }
    }
  }

  // Bayer-dithered alpine mist ribbons drifting behind and in front of the viaduct
  function drawMistBand(api, t, cfg) {
    const { W, H, ctx, bayer, fbm } = api;
    const yStart = Math.max(0, Math.round(cfg.topY));
    const yEnd = Math.min(H, Math.round(cfg.botY));
    if (yEnd <= yStart) return;
    const bandH = Math.max(1, yEnd - yStart);
    const drift = t * cfg.speed;
    const stepX = cfg.stepX || 2;
    const stepY = cfg.stepY || 2;
    const drawW = cfg.drawW || stepX;
    const drawH = cfg.drawH || 1;
    const rgb = cfg.rgb;

    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(cfg.fillAlpha ?? 0.14).toFixed(3)})`;
    for (let x = 0; x < W; x += stepX) {
      const n1 = fbm((x + drift) * cfg.freq, cfg.seed, 2);
      const n2 = fbm((x - drift * 0.45) * (cfg.freq * 1.9), cfg.seed + 19, 2);
      const crest = yStart + (n1 - 0.5) * cfg.waveAmp + (n2 - 0.5) * (cfg.waveAmp * 0.45);
      const densityMod = 0.62 + 0.38 * n2;
      for (let y = yStart; y < yEnd; y += stepY) {
        if (y < crest) continue;
        const distFromCrest = (y - crest) / bandH;
        const env = cfg.bottomSolid
          ? Math.min(1, distFromCrest * 2.4) * (1 - distFromCrest * 0.25)
          : Math.sin(Math.min(1, distFromCrest * 1.35) * Math.PI);
        const val = env * cfg.alpha * densityMod;
        if (val > bayer(x, y)) {
          ctx.fillRect(x, y, drawW, drawH);
        }
      }
    }
  }

  // Tiny breathing signal lamps placed at anchors.signals
  function drawSignals(api, t, ts) {
    const { ctx, drawDitherGlow, rect, pix } = api;
    const signals = S.anc.signals;
    if (!signals.length) return;
    const headlampX = ts.locoBackX + S.spec.headlampOffFromBack;

    for (let i = 0; i < signals.length; i++) {
      const sig = signals[i];
      const breathe = 0.72 + 0.28 * Math.sin(t * 1.38 + sig.phase);
      // Slight gentle glint when the express headlight sweeps past the signal
      let beamBoost = 0;
      if (ts.onRun) {
        const dx = sig.x - headlampX;
        if (dx > -10 && dx < S.spec.headConeLen * 0.85) {
          beamBoost = (1 - Math.abs(dx - 28) / (S.spec.headConeLen * 0.85)) * 0.24;
          if (beamBoost < 0) beamBoost = 0;
        }
      }
      const amp = apiClamp(breathe + beamBoost, 0.55, 1.0);
      const isEm = sig.kind === "emerald";
      const glowRgb = isEm ? RGB.sigEmerald : RGB.sigAmber;
      const midCol = isEm ? PAL.sigEmeraldMid : PAL.sigAmberMid;
      const coreCol = isEm ? PAL.sigEmeraldCore : PAL.sigAmberCore;

      // Subtle Bayer halo (kept compact & crisp)
      drawDitherGlow(sig.x, sig.y, 7 + Math.round(amp * 2), 7 + Math.round(amp * 2), glowRgb, 0.34 * amp, 1.9, ctx, 1);

      // Tiny crisp iron collar pixel below/behind bulb for definition
      pix(sig.x, sig.y + 1, PAL.sigHood);
      // Bright bulb
      rect(sig.x, sig.y - 1, 1, 2, midCol);
      pix(sig.x, sig.y, coreCol);
    }
  }

  // Subtle distant amber headlight shimmer poking through left pines before re-entry
  function drawApproachingGlow(api, t, ts) {
    if (!ts.approachingLeft || ts.approachFrac <= 0.01) return;
    const { ctx, drawDitherCone, drawDitherGlow } = api;
    const trackY = S.anc.trackY;
    const treeFlicker = 0.62 + 0.38 * Math.sin(t * 9.5 + Math.sin(t * 3.1));
    const strength = ts.approachFrac * ts.approachFrac * treeFlicker;
    drawDitherGlow(2, trackY - 7, 26, 16, RGB.headOuter, 0.34 * strength, 1.8, ctx, 2);
    drawDitherCone(-6, trackY - 11, 0.09, 0.22, Math.round(65 + 45 * ts.approachFrac), RGB.headOuter, 0.26 * strength, ctx, null, 2);
  }

  // Draw one cozy pixel wheel (rounded octagon or compact 3x3) with rotating crank glint
  function drawWheel(api, cx, bottomY, r, angle, isDriver) {
    const { rect, pix } = api;
    const icx = Math.round(cx);
    const cy = bottomY - r;
    if (r >= 2) {
      // 5x5 crisp rounded locomotive driving wheel
      rect(icx - 1, bottomY, 3, 1, PAL.ironDeep);
      rect(icx - 2, cy - 1, 5, 3, PAL.ironDeep);
      rect(icx - 1, cy - 2, 3, 1, PAL.ironDeep);
      // Inner spoke rim
      rect(icx - 1, cy - 1, 3, 3, PAL.ironMid);
      pix(icx, cy, isDriver ? PAL.ironHi : PAL.ironRim);
      // Steel flange glint touching the top of rail
      pix(icx, bottomY, PAL.ironHi);
      if (isDriver) {
        const px = icx + Math.round(Math.cos(angle) * 1.15);
        const py = cy + Math.round(Math.sin(angle) * 1.15);
        pix(px, py, PAL.rodHi);
      }
    } else {
      // Compact 3x3 pilot/bogie wheel
      rect(icx - 1, bottomY - 1, 3, 2, PAL.ironDeep);
      pix(icx, bottomY - 1, PAL.ironMid);
      pix(icx, bottomY, PAL.ironHi);
      if (Math.sin(angle * 1.3) > 0.3) pix(icx + (Math.cos(angle) > 0 ? 1 : -1), bottomY - 1, PAL.ironRim);
    }
  }

  // Detailed steam locomotive facing RIGHT
  function drawLocomotive(api, x0, trackY, t, isPort) {
    const { rect, pix } = api;
    const ix = Math.round(x0);
    const bottomY = trackY - 1;
    const w = S.spec.locoW;
    const angle = x0 * 0.34;
    const fireFlick = 0.72 + 0.28 * Math.sin(t * 7.8 + Math.sin(t * 2.9));

    if (isPort) {
      // Compact 40px locomotive for 288px portrait
      // Wheels (bottom pixel rests cleanly on trackY - 1)
      drawWheel(api, ix + 11, bottomY, 2, angle, true);
      drawWheel(api, ix + 18, bottomY, 2, angle, true);
      drawWheel(api, ix + 25, bottomY, 2, angle, true);
      drawWheel(api, ix + 32, bottomY, 1, angle * 1.4, false);

      // Connecting side rod driven by wheel phase
      const rodOffX = Math.round(Math.cos(angle) * 1.1);
      const rodOffY = Math.round(Math.sin(angle) * 1.1);
      rect(ix + 11 + rodOffX, bottomY - 2 + rodOffY, 15, 1, PAL.rodDark);
      rect(ix + 12 + rodOffX, bottomY - 2 + rodOffY, 13, 1, PAL.rodHi);

      // Sloped snowplow / cowcatcher
      rect(ix + 34, bottomY, 6, 1, PAL.ironDeep);
      rect(ix + 34, bottomY - 1, 5, 1, PAL.ironMid);
      rect(ix + 34, bottomY - 2, 4, 1, PAL.ironMid);
      rect(ix + 34, bottomY - 3, 3, 1, PAL.ironHi);
      rect(ix + 34, bottomY - 4, 2, 1, PAL.ironHi);
      pix(ix + 39, bottomY, PAL.snowEdge);
      pix(ix + 38, bottomY - 1, PAL.snowEdge);
      pix(ix + 37, bottomY - 2, PAL.ironRim);

      // Subtle warm firebox glow beneath cab
      rect(ix + 3, bottomY - 3, 5, 2, fireFlick > 0.8 ? PAL.fireCore : PAL.fireGlow);
      pix(ix + 5, bottomY - 2, PAL.fireCore);

      // Chassis / running board
      rect(ix, bottomY - 4, 36, 1, PAL.ironDeep);
      rect(ix + 1, bottomY - 5, 34, 1, PAL.liveryMid);
      rect(ix + 31, bottomY - 5, 5, 1, PAL.ironHi);

      // Boiler & smokebox
      rect(ix + 11, bottomY - 6, 23, 1, PAL.boilerDark);
      rect(ix + 11, bottomY - 11, 23, 5, PAL.boilerMid);
      rect(ix + 11, bottomY - 11, 22, 2, PAL.boilerHi);
      rect(ix + 11, bottomY - 12, 22, 1, PAL.boilerTop);
      rect(ix + 34, bottomY - 11, 1, 5, PAL.boilerDark);
      // Brass boiler bands
      rect(ix + 16, bottomY - 11, 1, 5, PAL.brassDark);
      pix(ix + 16, bottomY - 12, PAL.brassHi);
      rect(ix + 22, bottomY - 11, 1, 5, PAL.brassDark);
      pix(ix + 22, bottomY - 12, PAL.brassHi);
      rect(ix + 28, bottomY - 11, 1, 5, PAL.brassDark);
      pix(ix + 28, bottomY - 12, PAL.brassHi);
      // Steam & sand domes
      rect(ix + 18, bottomY - 14, 3, 2, PAL.boilerMid);
      rect(ix + 19, bottomY - 14, 1, 1, PAL.brassHi);
      rect(ix + 24, bottomY - 13, 2, 1, PAL.boilerHi);
      // Flared smokestack (top at trackY - 18)
      rect(ix + 30, bottomY - 15, 2, 3, PAL.ironDark);
      rect(ix + 29, bottomY - 16, 4, 1, PAL.brassDark);
      rect(ix + 29, bottomY - 17, 4, 1, PAL.ironMid);
      rect(ix + 29, bottomY - 17, 2, 1, PAL.ironRim);
      pix(ix + 30, bottomY - 17, fireFlick > 0.86 ? PAL.fireGlow : PAL.ironDark);
      pix(ix + 31, bottomY - 17, PAL.ironDeep);

      // Front headlamp
      rect(ix + 34, bottomY - 12, 2, 3, PAL.brassDark);
      rect(ix + 35, bottomY - 11, 2, 2, PAL.lampRim);
      pix(ix + 36, bottomY - 10, PAL.lampCore);
      pix(ix + 36, bottomY - 11, PAL.lampCore);

      // Engineer's cab
      rect(ix, bottomY - 15, 12, 10, PAL.carDark);
      rect(ix + 1, bottomY - 14, 10, 9, PAL.boilerHi);
      rect(ix + 1, bottomY - 6, 10, 1, PAL.liveryMid);
      // Cab roof + crisp snow cap
      rect(ix - 1, bottomY - 15, 14, 1, PAL.ironDeep);
      rect(ix, bottomY - 16, 12, 1, PAL.snowEdge);
      rect(ix + 2, bottomY - 16, 8, 1, PAL.snowHi);
      // Warm lit cab window
      rect(ix + 3, bottomY - 12, 6, 4, PAL.winAmber);
      rect(ix + 4, bottomY - 11, 4, 2, fireFlick > 0.78 ? PAL.winBright : PAL.winWarm);
      rect(ix + 6, bottomY - 12, 1, 4, PAL.carShadow);
      pix(ix + 4, bottomY - 9, PAL.carShadow); // tiny engineer silhouette
      // Brass whistle
      pix(ix + 12, bottomY - 13, PAL.brassHi);
      return;
    }

    // Full-detail 46px locomotive for 512px landscape
    // 3 large driving wheels + front pilot wheel (bottom row at trackY - 1)
    drawWheel(api, ix + 13, bottomY, 2, angle, true);
    drawWheel(api, ix + 21, bottomY, 2, angle, true);
    drawWheel(api, ix + 29, bottomY, 2, angle, true);
    drawWheel(api, ix + 37, bottomY, 1, angle * 1.4, false);

    // Connecting steel side rod & valve gear
    const rodOffX = Math.round(Math.cos(angle) * 1.2);
    const rodOffY = Math.round(Math.sin(angle) * 1.2);
    rect(ix + 13 + rodOffX, bottomY - 2 + rodOffY, 17, 1, PAL.rodDark);
    rect(ix + 14 + rodOffX, bottomY - 2 + rodOffY, 15, 1, PAL.rodHi);
    rect(ix + 30 + Math.round(rodOffX * 0.5), bottomY - 3, 5, 1, PAL.ironHi);

    // Sloped cowcatcher / snowplow
    rect(ix + 39, bottomY, 7, 1, PAL.ironDeep);
    rect(ix + 39, bottomY - 1, 6, 1, PAL.ironMid);
    rect(ix + 39, bottomY - 2, 5, 1, PAL.ironMid);
    rect(ix + 39, bottomY - 3, 4, 1, PAL.ironHi);
    rect(ix + 39, bottomY - 4, 3, 1, PAL.ironHi);
    // Diagonal steel slats + icy snow edge
    pix(ix + 45, bottomY, PAL.snowHi);
    pix(ix + 44, bottomY - 1, PAL.snowEdge);
    pix(ix + 43, bottomY - 2, PAL.ironRim);
    pix(ix + 42, bottomY - 3, PAL.snowEdge);
    pix(ix + 41, bottomY - 1, PAL.ironDeep);
    pix(ix + 40, bottomY - 2, PAL.ironDeep);

    // Warm flickering firebox glow beneath cab
    rect(ix + 4, bottomY - 3, 5, 2, fireFlick > 0.8 ? PAL.fireCore : PAL.fireGlow);
    pix(ix + 6, bottomY - 2, PAL.lampRim);

    // Chassis frame & classic burgundy running-board stripe
    rect(ix, bottomY - 4, 41, 1, PAL.ironDeep);
    rect(ix + 1, bottomY - 5, 39, 1, PAL.liveryDark);
    rect(ix + 3, bottomY - 5, 32, 1, PAL.liveryMid);
    rect(ix + 36, bottomY - 5, 5, 1, PAL.ironHi);
    pix(ix + 39, bottomY - 6, PAL.ironRim);

    // Cylindrical dark navy-charcoal boiler & smokebox
    rect(ix + 13, bottomY - 6, 26, 1, PAL.boilerDark);
    rect(ix + 13, bottomY - 12, 26, 6, PAL.boilerMid);
    rect(ix + 13, bottomY - 12, 25, 2, PAL.boilerHi);
    rect(ix + 13, bottomY - 13, 25, 1, PAL.boilerTop);
    // Darker riveted smokebox front
    rect(ix + 34, bottomY - 12, 6, 6, PAL.ironDark);
    rect(ix + 34, bottomY - 12, 5, 1, PAL.ironHi);
    rect(ix + 39, bottomY - 11, 1, 5, PAL.boilerDark);
    pix(ix + 39, bottomY - 8, PAL.ironRim);
    // Subtle moonlit snow dusting on cool rear boiler edge
    pix(ix + 15, bottomY - 13, PAL.snowEdge);
    pix(ix + 16, bottomY - 13, PAL.snowEdge);

    // 3 Brass boiler bands
    rect(ix + 19, bottomY - 12, 1, 6, PAL.brassDark);
    pix(ix + 19, bottomY - 13, PAL.brassHi);
    rect(ix + 26, bottomY - 12, 1, 6, PAL.brassDark);
    pix(ix + 26, bottomY - 13, PAL.brassHi);
    rect(ix + 32, bottomY - 12, 1, 6, PAL.brassDark);
    pix(ix + 32, bottomY - 13, PAL.brassHi);

    // Steam dome & sand dome
    rect(ix + 21, bottomY - 15, 4, 2, PAL.boilerHi);
    rect(ix + 22, bottomY - 16, 2, 1, PAL.brassHi);
    rect(ix + 28, bottomY - 14, 3, 1, PAL.boilerTop);
    pix(ix + 29, bottomY - 15, PAL.brassDark);

    // Tall flared cast-iron smokestack (top at trackY - 19)
    rect(ix + 35, bottomY - 15, 2, 3, PAL.ironDark);
    rect(ix + 34, bottomY - 16, 4, 1, PAL.brassDark);
    rect(ix + 34, bottomY - 18, 4, 2, PAL.ironMid);
    pix(ix + 34, bottomY - 18, PAL.ironRim);
    pix(ix + 34, bottomY - 17, PAL.ironRim);
    pix(ix + 35, bottomY - 18, fireFlick > 0.85 ? PAL.fireGlow : PAL.ironDeep);
    pix(ix + 36, bottomY - 18, PAL.ironDeep);

    // Brass headlamp housing & blazing warm cream core
    rect(ix + 39, bottomY - 12, 3, 4, PAL.ironDark);
    rect(ix + 40, bottomY - 12, 2, 3, PAL.brassDark);
    rect(ix + 41, bottomY - 11, 2, 2, PAL.lampRim);
    pix(ix + 42, bottomY - 11, PAL.lampCore);
    pix(ix + 42, bottomY - 10, PAL.lampCore);
    pix(ix + 40, bottomY - 13, PAL.brassHi);

    // Engineer's Cab (x0..13)
    rect(ix, bottomY - 15, 14, 10, PAL.carDark);
    rect(ix + 1, bottomY - 14, 12, 9, PAL.boilerHi);
    rect(ix + 1, bottomY - 6, 12, 1, PAL.liveryMid);
    pix(ix + 1, bottomY - 7, PAL.brassDark);
    pix(ix + 12, bottomY - 7, PAL.brassDark);
    // Overhanging arched cab roof + crisp snow strip
    rect(ix - 1, bottomY - 16, 16, 1, PAL.ironDeep);
    rect(ix, bottomY - 17, 14, 1, PAL.snowEdge);
    rect(ix + 2, bottomY - 17, 10, 1, PAL.snowHi);
    // Cozy warm glowing cab window with mullion & engineer silhouette
    rect(ix + 4, bottomY - 13, 6, 4, PAL.winAmber);
    rect(ix + 5, bottomY - 12, 4, 2, fireFlick > 0.78 ? PAL.winBright : PAL.winWarm);
    rect(ix + 7, bottomY - 13, 1, 4, PAL.carShadow);
    pix(ix + 5, bottomY - 10, PAL.carShadow);
    pix(ix + 5, bottomY - 11, PAL.ironDeep);
    // Brass bell/whistle ahead of cab
    pix(ix + 14, bottomY - 14, PAL.brassHi);
    pix(ix + 14, bottomY - 13, PAL.brassDark);
    void w;
  }

  // Coal tender coupled directly behind the locomotive
  function drawTender(api, x0, trackY, isPort) {
    const { rect, pix } = api;
    const ix = Math.round(x0);
    const bottomY = trackY - 1;
    const tw = S.spec.tenderW;
    const angle = x0 * 0.34;

    // 2 wheelsets resting cleanly on trackY - 1
    drawWheel(api, ix + 4, bottomY, 1, angle, false);
    drawWheel(api, ix + tw - 5, bottomY, 1, angle, false);
    // Undercarriage & sill
    rect(ix + 1, bottomY - 2, tw - 2, 1, PAL.ironDeep);
    rect(ix, bottomY - 3, tw, 1, PAL.ironDark);
    // Body panel & burgundy express stripe
    rect(ix, bottomY - 10, tw, 7, PAL.carDark);
    rect(ix + 1, bottomY - 9, tw - 2, 5, PAL.carMid);
    rect(ix, bottomY - 4, tw, 1, PAL.liveryMid);
    rect(ix + 1, bottomY - 10, tw - 2, 1, PAL.carHi);
    // Subtle brass corner rivets
    pix(ix + 2, bottomY - 7, PAL.brassDark);
    pix(ix + tw - 3, bottomY - 7, PAL.brassDark);
    if (!isPort) pix(ix + Math.floor(tw / 2), bottomY - 7, PAL.brassDark);
    // Mounded coal pile peeking above tender rim + cold snow flecks on rear
    rect(ix + 2, bottomY - 11, tw - 4, 1, PAL.coalDark);
    rect(ix + 4, bottomY - 12, tw - 8, 1, PAL.coalDark);
    pix(ix + 5, bottomY - 11, PAL.coalHi);
    pix(ix + 9, bottomY - 12, PAL.coalHi);
    pix(ix + 1, bottomY - 10, PAL.snowEdge);
    pix(ix + 2, bottomY - 10, PAL.snowEdge);
    pix(ix + 3, bottomY - 11, PAL.snowEdge);
  }

  // Arched-roof winter express passenger / dining carriage
  function drawCarriage(api, x0, trackY, carIdx, cycleIdx, t, isLast, isPort) {
    const { rect, pix, hash1 } = api;
    const ix = Math.round(x0);
    const cw = S.spec.carW;
    const bottomY = trackY - 1;
    const angle = x0 * 0.34;
    const isDining = carIdx === S.spec.diningIdx;

    // Wheel bogies (bottom pixels touch trackY - 1 exactly)
    const bogieL = ix + 4;
    const bogieR = ix + cw - 11;
    rect(bogieL, bottomY - 2, 7, 1, PAL.ironDeep);
    rect(bogieR, bottomY - 2, 7, 1, PAL.ironDeep);
    drawWheel(api, bogieL + 1, bottomY, 1, angle, false);
    drawWheel(api, bogieL + 5, bottomY, 1, angle, false);
    drawWheel(api, bogieR + 1, bottomY, 1, angle, false);
    drawWheel(api, bogieR + 5, bottomY, 1, angle, false);
    // Undercarriage battery box
    rect(ix + Math.floor(cw * 0.36), bottomY - 2, Math.floor(cw * 0.28), 2, PAL.ironDeep);

    // Lower sill & deep midnight-navy carriage body
    rect(ix, bottomY - 2, cw, 1, PAL.ironDeep);
    rect(ix, bottomY - 10, cw, 8, PAL.carMid);
    rect(ix, bottomY - 3, cw, 1, PAL.carShadow);
    // Classic warm burgundy stripe & faint brass crest accents
    rect(ix + 1, bottomY - 4, cw - 2, 1, PAL.liveryMid);
    rect(ix, bottomY - 4, 1, 1, PAL.liveryDark);
    rect(ix + cw - 1, bottomY - 4, 1, 1, PAL.liveryDark);
    rect(ix, bottomY - 10, cw, 1, PAL.carHi);
    // Slight brass pinstripe tick between body and stripe
    pix(ix + 3, bottomY - 5, PAL.brassDark);
    pix(ix + cw - 4, bottomY - 5, PAL.brassDark);
    if (isDining) {
      pix(ix + Math.floor(cw / 2), bottomY - 5, PAL.brassHi);
      pix(ix + Math.floor(cw / 2) - 1, bottomY - 5, PAL.brassDark);
      pix(ix + Math.floor(cw / 2) + 1, bottomY - 5, PAL.brassDark);
    }

    // End vestibule doors
    rect(ix + 1, bottomY - 9, 2, 6, PAL.carDark);
    rect(ix + cw - 3, bottomY - 9, 2, 6, PAL.carDark);
    pix(ix + 1, bottomY - 9, PAL.doorSeam);
    pix(ix + cw - 2, bottomY - 9, PAL.doorSeam);
    pix(ix + 2, bottomY - 6, PAL.brassDark);
    pix(ix + cw - 3, bottomY - 6, PAL.brassDark);

    // Arched dark roof with crisp moonlit snow strip & tiny vents
    rect(ix, bottomY - 11, cw, 1, PAL.roofDark);
    rect(ix + 1, bottomY - 12, cw - 2, 1, PAL.roofSnowEdge);
    rect(ix + 2, bottomY - 13, cw - 4, 1, PAL.roofSnowTop);
    pix(ix + Math.floor(cw * 0.28), bottomY - 14, PAL.ironDark);
    pix(ix + Math.floor(cw * 0.72), bottomY - 14, PAL.ironDark);

    // Windows layout (extra-wide golden panoramic windows on dining car!)
    let wins;
    if (isPort) {
      wins = isDining
        ? [[5, 7], [14, 6], [22, 7]]
        : [[4, 5], [11, 5], [18, 5], [25, 5]];
    } else {
      wins = isDining
        ? [[4, 6], [12, 6], [20, 6], [28, 6]]
        : [[5, 4], [11, 4], [17, 4], [23, 4], [29, 4]];
    }

    for (let wIdx = 0; wIdx < wins.length; wIdx++) {
      const wx = ix + wins[wIdx][0];
      const ww = wins[wIdx][1];
      const wy = bottomY - 9; // rows trackY-10 .. trackY-7 (4px tall!)
      const seedKey = cycleIdx * 97 + carIdx * 31 + wIdx * 13 + (isPort ? 7 : 3);
      const roll = hash1(seedKey, 409);

      // Dining car stays warmly lit & inviting; sleepers mix bright, curtained & dimmed
      if (isDining) {
        rect(wx, wy, ww, 4, PAL.winAmber);
        rect(wx + 1, wy, ww - 2, 3, PAL.winBright);
        rect(wx + 1, wy + 2, ww - 2, 1, PAL.winWarm);
        // Tiny warm glowing table-lamp dot right inside panoramic window
        const shimmer = Math.sin(t * 2.2 + wIdx * 1.4 + carIdx) > -0.3;
        pix(wx + Math.floor(ww / 2), wy + 2, shimmer ? PAL.lampCore : PAL.winBright);
        pix(wx, wy + 3, PAL.winAmber);
        pix(wx + ww - 1, wy + 3, PAL.winAmber);
      } else if (roll < 0.66) {
        const flick = Math.sin(t * 1.7 + wIdx * 2.1 + carIdx * 3.3) > 0.65;
        rect(wx, wy, ww, 4, PAL.winAmber);
        rect(wx + 1, wy, Math.max(1, ww - 2), 2, flick ? PAL.winBright : PAL.winWarm);
        rect(wx, wy + 3, ww, 1, PAL.winAmber);
        if (ww >= 4) pix(wx + 1, wy + 2, PAL.winWarm);
      } else if (roll < 0.86) {
        // Softly curtained compartment
        rect(wx, wy, ww, 4, PAL.winCurtain);
        rect(wx + 1, wy + 1, Math.max(1, ww - 2), 2, PAL.winAmber);
        // Dark drape on left or right side
        if ((wIdx & 1) === 0) rect(wx, wy, 1, 4, PAL.winDrape);
        else rect(wx + ww - 1, wy, 1, 4, PAL.winDrape);
        pix(wx + (ww >= 5 ? 2 : 1), wy, PAL.winDrape);
      } else if (roll < 0.94) {
        // Cozy dimmed night-lamp sleeper
        rect(wx, wy, ww, 4, PAL.winDim);
        pix(wx + Math.floor(ww / 2), wy + 2, PAL.winCurtain);
      } else {
        // Dark sleeping compartment catching moonlight
        rect(wx, wy, ww, 4, PAL.winOff);
        pix(wx + 1, wy, PAL.carHi);
      }
      // Subtle top frame shadow inside window
      rect(wx, wy - 1, ww, 1, PAL.carDark);
    }

    // Twin ruby-red tail lanterns mounted on rear wall of the final carriage!
    if (isLast) {
      pix(ix - 1, bottomY - 5, PAL.tailDark);
      pix(ix - 1, bottomY - 6, PAL.tailRed);
      pix(ix - 2, bottomY - 6, PAL.tailCore);
      pix(ix - 1, bottomY - 10, PAL.tailRed);
      pix(ix - 2, bottomY - 10, PAL.tailCore);
    }
  }

  // Dark gangway bellows between coupled cars
  function drawGangway(api, gapLeftX, gapW, trackY) {
    const { rect, pix } = api;
    const bottomY = trackY - 1;
    rect(Math.round(gapLeftX), bottomY - 10, Math.round(gapW), 8, PAL.ironDeep);
    rect(Math.round(gapLeftX), bottomY - 11, Math.round(gapW), 1, PAL.ironMid);
    pix(Math.round(gapLeftX), bottomY - 11, PAL.snowEdge);
  }

  // Main Night Express composition: under-glow, headlight cone, rails glint, train, steam, sparks
  function drawTrainSystem(api, t, ts) {
    const { W, ctx, drawDitherCone, drawDitherGlow, rect, pix } = api;
    if (!ts.onRun) return;

    const spec = S.spec;
    const isPort = api.isPortrait;
    const trackY = S.anc.trackY;
    const bx0 = S.anc.bridgeX0 - 16;
    const bx1 = S.anc.bridgeX1 + 16;
    const locoBackX = ts.locoBackX;
    const headlampX = locoBackX + spec.headlampOffFromBack;
    const headlampY = trackY - spec.headlampDy;

    // Collect car X bounds once for both under-glow and drawing
    const cars = [];
    const tenderFrontX = locoBackX - spec.locoTenderGap;
    const tenderBackX = tenderFrontX - spec.tenderW;
    let cursorX = tenderBackX - spec.tenderCarGap;
    for (let i = 0; i < spec.carCount; i++) {
      const carRight = cursorX;
      const carLeft = carRight - spec.carW;
      cars.push({ left: carLeft, right: carRight, idx: i });
      cursorX = carLeft - spec.carGap;
    }

    // 1. Subtle rolling warm under-glow across snowy viaduct parapet & arch crowns
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.right < -20 || c.left > W + 20) continue;
      const cx = (c.left + c.right) * 0.5;
      if (cx < bx0 - 12 || cx > bx1 + 12) continue;
      const isDining = c.idx === spec.diningIdx;
      drawDitherGlow(
        cx, trackY + 3,
        Math.round(spec.carW * 0.58), isDining ? 12 : 10,
        RGB.underGlow,
        isDining ? 0.30 : 0.22,
        1.85,
        ctx, 2
      );
    }
    // Warm firebox / cab glow on the parapet right under the locomotive cab
    if (locoBackX + 16 > bx0 && locoBackX < bx1) {
      drawDitherGlow(locoBackX + 8, trackY + 2, 13, 8, RGB.underGlow, 0.25, 1.8, ctx, 2);
    }
    // Faint warm glow hugging viaduct arch tops directly beneath passing lit cars
    const arches = S.anc.arches;
    for (let aIdx = 0; aIdx < arches.length; aIdx++) {
      const ax = arches[aIdx];
      let litWeight = 0;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        const dist = Math.abs((c.left + c.right) * 0.5 - ax);
        if (dist < spec.carW * 0.78) {
          const w = 1 - dist / (spec.carW * 0.78);
          if (w > litWeight) litWeight = w;
        }
      }
      if (litWeight > 0.08) {
        drawDitherGlow(ax, trackY + 13, 15, 9, RGB.archGlow, 0.16 * litWeight, 1.9, ctx, 2);
      }
    }

    // 2. Crisp steel rail top glint racing ahead inside the headlight beam
    if (headlampX < W && headlampX + spec.headConeLen > 0) {
      const gx0 = Math.max(0, Math.round(headlampX + 2));
      const gx1 = Math.min(W - 1, Math.round(headlampX + spec.headConeLen * 0.68));
      for (let x = gx0; x <= gx1; x += 2) {
        const dFrac = (x - gx0) / Math.max(1, spec.headConeLen * 0.68);
        if (dFrac < 0.55 || ((x + (Math.round(headlampX) & 1)) & 3) === 0) {
          pix(x, trackY, dFrac < 0.28 ? PAL.lampCore : PAL.railGlint);
        }
      }
    }

    // 3. Soft sweeping Bayer-dithered headlight cone cutting through the snow
    if (headlampX < W + 16 && headlampX + spec.headConeLen > -8) {
      drawDitherCone(
        headlampX + 1, headlampY,
        0.088, 0.215, spec.headConeLen,
        RGB.headOuter, 0.34,
        ctx, null, 2
      );
      drawDitherCone(
        headlampX + 1, headlampY,
        0.082, 0.095, spec.headInnerLen,
        RGB.headInner, 0.46,
        ctx, null, 2
      );
      // Crisp tiny headlamp bloom right around the brass lamp bulb
      drawDitherGlow(headlampX + 1, headlampY, 8, 7, RGB.headInner, 0.55, 1.7, ctx, 1);
    }

    // 4. Tail lantern subtle crimson halo trailing off final carriage
    const tailCar = cars[cars.length - 1];
    if (tailCar && tailCar.left > -20 && tailCar.left < W + 24) {
      drawDitherGlow(tailCar.left - 3, trackY - 7, 8, 6, RGB.tailGlow, 0.42, 1.75, ctx, 1);
    }

    // 5. Coupling bar loco <-> tender & gangway tender <-> first carriage
    if (locoBackX > -12 && tenderFrontX < W + 12) {
      rect(Math.round(tenderFrontX), trackY - 4, spec.locoTenderGap, 2, PAL.ironDeep);
      pix(Math.round(tenderFrontX), trackY - 4, PAL.ironHi);
    }
    if (cars.length > 0 && tenderBackX > -12 && cars[0].right < W + 12) {
      drawGangway(api, cars[0].right, spec.tenderCarGap, trackY);
    }

    // 6. Gangways between carriages & carriages themselves
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (i > 0) {
        const prev = cars[i - 1];
        if (prev.left > -10 && c.right < W + 10) {
          drawGangway(api, c.right, spec.carGap, trackY);
        }
      }
      if (c.right < -8 || c.left > W + 8) continue;
      drawCarriage(api, c.left, trackY, c.idx, ts.cycleIdx, t, i === cars.length - 1, isPort);
    }

    // 7. Tender & Steam Locomotive
    if (tenderFrontX > -8 && tenderBackX < W + 8) {
      drawTender(api, tenderBackX, trackY, isPort);
    }
    if (ts.locoFrontX > -12 && locoBackX < W + 12) {
      drawLocomotive(api, locoBackX, trackY, t, isPort);
    }

    // 8. Billowing steam plumes (cold trailing plume -> warm fresh puffs -> wheel hiss) & sparks
    if (S.steamCold.length > 0) api.drawSmoke(S.steamCold, RGB.steamCold, 0.62, ctx);
    if (S.steamHot.length > 0) api.drawSmoke(S.steamHot, RGB.steamHot, 0.72, ctx);
    if (S.steamHiss.length > 0) api.drawSmoke(S.steamHiss, RGB.steamHiss, 0.42, ctx);

    for (let i = 0; i < S.sparks.length; i++) {
      const sp = S.sparks[i];
      const u = sp.age / sp.maxAge;
      const sx = Math.round(sp.x);
      const sy = Math.round(sp.y);
      if (sx < 0 || sx >= W || sy < 0 || sy >= api.H) continue;
      if (u < 0.7 || ((sx + sy) & 1) === 0) {
        pix(sx, sy, sp.bright && u < 0.4 ? PAL.lampCore : PAL.fireCore);
      }
    }
  }

  // Build compact warmLights list so falling snowflakes ignite gold in the beam & window glow
  function buildSnowLights(ts) {
    const lights = [];
    if (!ts.onRun) return lights;
    const spec = S.spec;
    const trackY = S.anc.trackY;
    const headlampX = ts.locoBackX + spec.headlampOffFromBack;
    const headlampY = trackY - spec.headlampDy;

    lights.push({ x: headlampX + 34, y: headlampY + 2, r: 48, rgb: RGB.snowBeam, mix: 0.92 });
    lights.push({ x: headlampX + Math.round(spec.headConeLen * 0.64), y: headlampY + 6, r: 44, rgb: RGB.snowWarm, mix: 0.70 });
    lights.push({ x: ts.locoBackX + 7, y: trackY - 11, r: 24, rgb: RGB.snowWarm, mix: 0.72 });

    // Up to 2 broad carriage window light pools keeps per-flake math super fast
    const tenderBackX = ts.locoBackX - spec.locoTenderGap - spec.tenderW;
    const carSpan = spec.carCount * spec.carW + (spec.carCount - 1) * spec.carGap;
    const carMidFront = tenderBackX - spec.tenderCarGap - carSpan * 0.28;
    const carMidRear = tenderBackX - spec.tenderCarGap - carSpan * 0.74;
    const tailX = tenderBackX - spec.tenderCarGap - carSpan;

    lights.push({ x: carMidFront, y: trackY - 8, r: 52, rgb: RGB.snowWarm, mix: 0.62 });
    lights.push({ x: carMidRear, y: trackY - 8, r: 48, rgb: RGB.snowWarm, mix: 0.56 });
    lights.push({ x: tailX - 2, y: trackY - 7, r: 18, rgb: RGB.snowTail, mix: 0.85 });
    return lights;
  }

  function init(api) {
    const anc = normalizeAnchors(api);
    const spec = buildTrainSpec(api);
    const moonMask = buildMoonMask(api.W, api.H, anc.moon);
    const snow = api.makeSnow(api.isPortrait ? 135 : 178, 198407, {
      x0: 0, x1: api.W, y0: 0, y1: api.H,
    });
    const meteors = api.makeMeteorState(31415);

    S = {
      api,
      anc,
      spec,
      moonMask,
      snow,
      meteors,
      steamCold: [],
      steamHot: [],
      steamHiss: [],
      sparks: [],
      steamTimer: 0,
      hissTimer: 0,
      sparkTimer: 0,
      lastT: 0,
      rand: api.rng(20261226 + (api.isPortrait ? 91 : 0)),
    };

    warmUpAtZero(api);
  }

  function frame(api, t, rawDt) {
    if (!S) init(api);
    const dt = Math.max(0, Math.min(0.15, Number(rawDt) || 0));

    // Handle timeline resets (e.g. window.setTime rewind) deterministically
    if (t + 0.001 < S.lastT) {
      resetParticles();
      if (t <= 0.001) warmUpAtZero(api);
    }
    S.lastT = t;

    const { W, H, ctx, isPortrait } = api;
    const ts = trainStateAt(t);
    stepParticles(api, t, dt, ts);

    // 1. Sky backdrop
    api.drawLayer("sky");

    // 2. Crisp twinkling stars (masked away from moon disk)
    api.drawStars(api.stars, t, ctx, S.moonMask);

    // 3. Rare diagonal shooting star high above the pines
    const meteorMaxY = Math.max(28, Math.min(S.anc.treeLineY - 6, Math.floor(H * 0.44)));
    api.updateMeteors(S.meteors, t, dt, { maxY: meteorMaxY, mask: S.moonMask, minWait: 8, maxWait: 18 });

    // 4. Midground forest & alpine ridge silhouette
    api.drawLayer("mid_back");

    // 5. Slow-drifting Bayer-dithered gorge mist ribbons behind the stone viaduct
    drawMistBand(api, t, {
      topY: S.anc.gorgeY - (isPortrait ? 34 : 24),
      botY: H,
      speed: 2.8,
      freq: 0.015,
      waveAmp: isPortrait ? 18 : 14,
      alpha: 0.22,
      fillAlpha: 0.14,
      rgb: RGB.mistBack,
      seed: 17,
      stepX: 1,
      stepY: 1,
      drawW: 1,
      drawH: 1,
      bottomSolid: true,
    });
    drawMistBand(api, t, {
      topY: S.anc.trackY + (isPortrait ? 18 : 14),
      botY: Math.min(H, S.anc.gorgeY + (isPortrait ? 18 : 12)),
      speed: -4.2,
      freq: 0.022,
      waveAmp: isPortrait ? 14 : 11,
      alpha: 0.15,
      fillAlpha: 0.10,
      rgb: RGB.mistMid,
      seed: 53,
      stepX: 1,
      stepY: 1,
      drawW: 1,
      drawH: 1,
      bottomSolid: false,
    });

    // 6. Stone viaduct layer (static architecture without train)
    api.drawLayer("viaduct");

    // 7. Tiny breathing railway signal lamps + distant approaching beam foreshadowing
    drawSignals(api, t, ts);
    drawApproachingGlow(api, t, ts);

    // 8. THE LIVING NIGHT EXPRESS crossing cleanly along track_y
    drawTrainSystem(api, t, ts);

    // 9. Foreground snowy pines overlapping outer viaduct edges for cinema depth
    api.drawLayer("fg");

    // 10. Subtle foreground drifting mist wisps across lower valley
    drawMistBand(api, t, {
      topY: S.anc.gorgeY - (isPortrait ? 12 : 8),
      botY: H,
      speed: 6.4,
      freq: 0.019,
      waveAmp: isPortrait ? 16 : 12,
      alpha: 0.11,
      fillAlpha: 0.08,
      rgb: RGB.mistFg,
      seed: 97,
      stepX: 1,
      stepY: 1,
      drawW: 1,
      drawH: 1,
      bottomSolid: false,
    });

    // 11. 3-layer crisp pixel snow catching golden tint inside headlight beam & warm windows
    const warmLights = buildSnowLights(ts);
    api.drawSnow(S.snow, t, dt, {
      wind: api.windAt(t),
      windScale: 0.95,
      color: RGB.snowCold,
      warmLights,
    });
  }

  window.PIXEL_SCENES["winter_train"] = { init, frame };
})();
