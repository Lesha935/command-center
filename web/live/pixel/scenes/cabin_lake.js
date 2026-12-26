window.PIXEL_SCENES = window.PIXEL_SCENES || {};

(() => {
  let state = null;

  function clampInt(v, lo, hi) {
    const n = Math.round(v);
    return n < lo ? lo : n > hi ? hi : n;
  }

  function buildNonWaterMidMask(api, waterMask) {
    const W = api.W;
    const H = api.H;
    const midImg = api.layers.mid;
    if (!midImg) return null;

    const buf = api.createOffscreen(W, H);
    buf.ctx.drawImage(midImg, 0, 0, W, H);
    const imgData = buf.ctx.getImageData(0, 0, W, H);
    const d = imgData.data;
    const mask = new Uint8Array(W * H);

    for (let i = 0; i < W * H; i++) {
      const a = d[i * 4 + 3];
      const wv = waterMask ? waterMask[i] : 0;
      mask[i] = a >= 128 && wv < 128 ? 255 : 0;
    }

    if (api.alphaMasks && api.alphaMasks.water_mask) {
      buf.ctx.globalCompositeOperation = "destination-out";
      buf.ctx.drawImage(api.alphaMasks.water_mask, 0, 0, W, H);
      buf.ctx.globalCompositeOperation = "source-over";
    }

    return { canvas: buf.canvas, mask };
  }

  function findShoreSparkles(api, waterMask, midMask, waterY, waterBottom) {
    const W = api.W;
    const H = api.H;
    const r = api.rng(311);
    const candidates = [];

    if (waterMask) {
      const yStart = Math.max(2, waterY - 12);
      const yEnd = Math.min(H - 2, waterBottom - 2);
      for (let y = yStart; y < yEnd; y++) {
        const row = y * W;
        for (let x = 2; x < W - 2; x++) {
          const idx = row + x;
          if (waterMask[idx] >= 128) continue;
          if (midMask && midMask[idx] < 128) continue;
          const touchesWater =
            waterMask[idx + W] >= 128 ||
            waterMask[idx + W * 2] >= 128 ||
            waterMask[idx - 1] >= 128 ||
            waterMask[idx + 1] >= 128;
          if (touchesWater && r() < 0.16) {
            candidates.push(x, y);
          }
        }
      }
    }

    const total = candidates.length >> 1;
    const targetCount = api.isPortrait ? 24 : 34;
    const sparkles = [];
    if (total > 0) {
      const stride = Math.max(1, Math.floor(total / targetCount));
      for (let i = 0; i < total && sparkles.length < targetCount; i += stride) {
        const pick = Math.min(total - 1, i + Math.floor(r() * stride));
        sparkles.push({
          x: candidates[pick * 2],
          y: candidates[pick * 2 + 1],
          phase: r() * Math.PI * 2,
          freq: 0.42 + r() * 0.58,
          cool: r() < 0.65,
        });
      }
    } else {
      for (let i = 0; i < 16; i++) {
        sparkles.push({
          x: Math.floor(r() * W),
          y: clampInt(waterY - 2 + (r() * 4 - 2), 0, H - 1),
          phase: r() * Math.PI * 2,
          freq: 0.45 + r() * 0.55,
          cool: r() < 0.65,
        });
      }
    }
    return sparkles;
  }

  function makePuff(api, r, chimneyX, chimneyY, ageFrac) {
    const maxAge = api.lerp(4.6, 6.8, r());
    const puff = {
      x: chimneyX + (r() - 0.5) * 2.2,
      y: chimneyY - 1.5,
      age: 0,
      maxAge,
      r0: api.lerp(1.4, 2.2, r()),
      r1: api.lerp(5.2, 8.4, r()),
      vyBase: -api.lerp(7.5, 11.2, r()),
      vxBase: api.lerp(-1.2, 1.4, r()),
      wobblePhase: r() * Math.PI * 2,
      wobbleFreq: api.lerp(0.85, 1.55, r()),
    };
    if (ageFrac > 0) {
      const targetAge = ageFrac * maxAge;
      const steps = Math.max(1, Math.ceil(targetAge / 0.08));
      const dt = targetAge / steps;
      const w0 = api.windAt(0);
      for (let i = 0; i < steps; i++) {
        advancePuff(puff, i * dt, dt, w0);
      }
      puff.age = targetAge;
    }
    return puff;
  }

  function advancePuff(p, t, dt, wind) {
    p.age += dt;
    const u = Math.min(1, p.age / p.maxAge);
    const windPush = wind * (0.16 + 0.52 * u);
    const wobble = Math.sin(t * p.wobbleFreq + p.wobblePhase) * (1.2 + 2.8 * u);
    p.x += (p.vxBase + windPush + wobble) * dt;
    p.y += p.vyBase * (1 - 0.34 * u) * dt;
  }

  function createLakeBaseBuffer(api, minWaterY, maxWaterY) {
    const W = api.W;
    const H = api.H;
    const buf = api.createOffscreen(W, H);
    const g = buf.ctx;
    const depth = Math.max(1, maxWaterY - minWaterY);
    const bands = [
      [4, 8, 20],
      [5, 11, 25],
      [6, 14, 32],
      [7, 17, 36],
      [5, 12, 27],
    ];

    for (let y = minWaterY; y < maxWaterY; y++) {
      const frac = (y - minWaterY) / depth;
      const scaled = frac * (bands.length - 1);
      const i0 = Math.min(bands.length - 2, Math.floor(scaled));
      const blend = scaled - i0;
      const c0 = bands[i0];
      const c1 = bands[i0 + 1];
      for (let x = 0; x < W; x++) {
        const useNext = blend > api.bayer(x, y);
        const c = useNext ? c1 : c0;
        g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        g.fillRect(x, y, 1, 1);
      }
    }
    return buf.canvas;
  }

  function init(api) {
    const W = api.W;
    const H = api.H;
    const anchors = api.anchors || {};
    const isPort = !!api.isPortrait;

    const waterY = clampInt(
      typeof anchors.water_y === "number" ? anchors.water_y : Math.round(H * (isPort ? 0.60 : 0.62)),
      16,
      H - 12
    );
    const waterBottom = clampInt(
      typeof anchors.water_bottom === "number" ? anchors.water_bottom : H,
      waterY + 4,
      H
    );

    const rawChimney = Array.isArray(anchors.chimney) && anchors.chimney.length >= 2
      ? anchors.chimney
      : [Math.round(W * (isPort ? 0.42 : 0.34)), Math.round(H * (isPort ? 0.49 : 0.46))];
    const chimney = [Math.round(rawChimney[0]), Math.round(rawChimney[1])];

    const rawLantern = Array.isArray(anchors.lantern) && anchors.lantern.length >= 2
      ? anchors.lantern
      : null;
    const lantern = rawLantern ? [Math.round(rawLantern[0]), Math.round(rawLantern[1])] : null;

    const windows = [];
    if (Array.isArray(anchors.windows)) {
      for (let i = 0; i < anchors.windows.length; i++) {
        const w = anchors.windows[i];
        if (Array.isArray(w) && w.length >= 4) {
          const wx = Math.round(w[0]);
          const wy = Math.round(w[1]);
          const ww = Math.max(1, Math.round(w[2]));
          const wh = Math.max(1, Math.round(w[3]));
          windows.push({
            x: wx,
            y: wy,
            w: ww,
            h: wh,
            cx: wx + ww * 0.5,
            cy: wy + wh * 0.5,
            phase: i * 1.93 + 0.4,
            flicker: 0.85,
            glowRx: api.clamp(Math.round(ww * 2.1 + 10), 14, 30),
            glowRy: api.clamp(Math.round(wh * 2.0 + 9), 13, 26),
            coreRx: api.clamp(Math.round(ww * 1.15 + 5), 8, 16),
            coreRy: api.clamp(Math.round(wh * 1.1 + 4), 7, 14),
            reflLen: api.clamp(Math.round(wh * 4.5 + 20), 24, 52),
          });
        }
      }
    }

    const rawMoon = Array.isArray(anchors.moon) && anchors.moon.length >= 2
      ? anchors.moon
      : [Math.round(W * (isPort ? 0.72 : 0.78)), Math.round(H * (isPort ? 0.16 : 0.18)), isPort ? 11 : 12];
    const moon = [
      Math.round(rawMoon[0]),
      Math.round(rawMoon[1]),
      Math.max(4, Math.round(rawMoon[2] || (isPort ? 11 : 12))),
    ];

    const auroraY = clampInt(
      typeof anchors.aurora_y === "number" ? anchors.aurora_y : Math.round(waterY * 0.34),
      8,
      Math.max(16, waterY - 24)
    );

    const waterMask = (api.masks && api.masks.water_mask) || null;
    const waterAlphaMask = (api.alphaMasks && api.alphaMasks.water_mask) || null;

    let minWaterY = waterY;
    let maxWaterY = waterBottom;
    if (waterMask) {
      let foundMin = H;
      let foundMax = 0;
      for (let y = 0; y < H; y++) {
        const row = y * W;
        for (let x = 0; x < W; x++) {
          if (waterMask[row + x] >= 128) {
            if (y < foundMin) foundMin = y;
            if (y + 1 > foundMax) foundMax = y + 1;
            break;
          }
        }
      }
      if (foundMax > foundMin) {
        minWaterY = Math.min(waterY, foundMin);
        maxWaterY = Math.max(waterBottom, foundMax);
      }
    }

    const moonSkipR2 = (moon[2] + 4) * (moon[2] + 4);
    const filteredStars = [];
    if (Array.isArray(api.stars)) {
      for (let i = 0; i < api.stars.length; i++) {
        const st = api.stars[i];
        const dx = st[0] - moon[0];
        const dy = st[1] - moon[1];
        if (dx * dx + dy * dy > moonSkipR2) {
          filteredStars.push(st);
        }
      }
    }

    const aboveBuf = api.createOffscreen(W, H);
    const reflBuf = api.createOffscreen(W, H);
    const midNonWater = buildNonWaterMidMask(api, waterMask);
    const lakeBaseCanvas = createLakeBaseBuffer(api, minWaterY, maxWaterY);

    const smokeRng = api.rng(509);
    const smokePuffs = [];
    const puffCount = 18;
    for (let i = 0; i < puffCount; i++) {
      smokePuffs.push(makePuff(api, smokeRng, chimney[0], chimney[1], (i + 0.35) / puffCount));
    }

    const allSnow = api.makeSnow(isPort ? 140 : 170, 2026, { x0: 0, x1: W, y0: 0, y1: H });
    const snowBack = [];
    const snowFront = [];
    for (let i = 0; i < allSnow.length; i++) {
      if (allSnow[i].layer === 2) snowFront.push(allSnow[i]);
      else snowBack.push(allSnow[i]);
    }

    const warmLights = [];
    for (let i = 0; i < windows.length; i++) {
      const win = windows[i];
      warmLights.push({
        x: win.cx,
        y: win.cy,
        r: Math.max(24, Math.max(win.w, win.h) * 3.1),
        mix: 0.80,
        rgb: [255, 198, 108],
      });
    }
    if (lantern) {
      warmLights.push({
        x: lantern[0],
        y: lantern[1],
        r: 32,
        mix: 0.88,
        rgb: [255, 188, 90],
      });
    }

    const shoreSparkles = findShoreSparkles(
      api,
      waterMask,
      midNonWater ? midNonWater.mask : null,
      waterY,
      maxWaterY
    );

    const glintRng = api.rng(817);
    const winGlints = windows.map((win) => {
      const bars = [];
      const count = api.clamp(Math.round(win.reflLen * 0.55), 12, 26);
      for (let k = 0; k < count; k++) {
        bars.push({
          dyFrac: k / count + glintRng() * (0.6 / count),
          offX: (glintRng() - 0.5) * Math.max(4, win.w * 0.9),
          phase: glintRng() * Math.PI * 2,
          freq: 1.5 + glintRng() * 1.9,
          width: 1 + (glintRng() < 0.45 ? 1 : 0) + (glintRng() < 0.16 ? 1 : 0),
        });
      }
      return bars;
    });

    const lanternGlints = [];
    if (lantern) {
      for (let k = 0; k < 28; k++) {
        lanternGlints.push({
          dyFrac: k / 28 + glintRng() * 0.025,
          offX: (glintRng() - 0.5) * 4.5,
          phase: glintRng() * Math.PI * 2,
          freq: 1.8 + glintRng() * 2.2,
          width: k < 10 ? (glintRng() < 0.6 ? 2 : 1) : 1,
        });
      }
    }

    state = {
      waterY,
      waterBottom,
      minWaterY,
      maxWaterY,
      chimney,
      lantern,
      windows,
      moon,
      moonSkipR2,
      moonSideSign: moon[0] >= W * 0.5 ? 1 : -1,
      auroraY,
      waterMask,
      waterAlphaMask,
      filteredStars,
      aboveBuf,
      reflBuf,
      midNonWater,
      lakeBaseCanvas,
      smokeRng,
      smokePuffs,
      snowBack,
      snowFront,
      warmLights,
      lanternFlicker: 0.86,
      shoreSparkles,
      winGlints,
      lanternGlints,
      meteorState: api.makeMeteorState(73),
    };
  }

  function updateAndDrawMeteor(api, s, t, dt, targetCtx) {
    const ms = s.meteorState;
    const maxY = Math.max(24, s.waterY - 12);
    const W = api.W;
    if (dt > 0) {
      ms.cooldown -= dt;
      if (!ms.active && ms.cooldown <= 0) {
        const fromRight = ms.r() < 0.4;
        const ang = fromRight ? api.lerp(2.44, 2.72, ms.r()) : api.lerp(0.42, 0.70, ms.r());
        const spd = api.lerp(105, 168, ms.r());
        ms.active = {
          x: fromRight ? api.lerp(W * 0.56, W * 0.94, ms.r()) : api.lerp(W * 0.06, W * 0.60, ms.r()),
          y: api.lerp(6, Math.max(12, maxY * 0.48), ms.r()),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          len: Math.floor(api.lerp(18, 34, ms.r())),
          life: 0,
          maxLife: api.lerp(0.48, 0.82, ms.r()),
        };
        ms.cooldown = api.lerp(7.5, 16.5, ms.r());
      }
      if (ms.active) {
        ms.active.life += dt;
        ms.active.x += ms.active.vx * dt;
        ms.active.y += ms.active.vy * dt;
        if (ms.active.life >= ms.active.maxLife || ms.active.y > maxY + 18) {
          ms.active = null;
        }
      }
    }

    const m = ms.active;
    if (!m) return;
    const p = m.life / m.maxLife;
    const fade = p < 0.16 ? p / 0.16 : 1 - (p - 0.16) / 0.84;
    const mag = Math.hypot(m.vx, m.vy) || 1;
    const ux = m.vx / mag;
    const uy = m.vy / mag;
    const mx = s.moon[0];
    const my = s.moon[1];
    const skipR2 = (s.moon[2] + 3) * (s.moon[2] + 3);

    for (let k = 0; k < m.len; k++) {
      const px = Math.round(m.x - ux * k);
      const py = Math.round(m.y - uy * k);
      if (px < 0 || px >= W || py < 0 || py >= maxY) continue;
      const dx = px - mx;
      const dy = py - my;
      if (dx * dx + dy * dy <= skipR2) continue;
      const a = fade * (1 - k / m.len);
      if (a <= 0.08) continue;
      if (k > m.len * 0.48 && a * 1.15 < api.bayer(px, py)) continue;
      targetCtx.fillStyle = k < 2
        ? `rgba(255,255,255,${Math.min(1, a * 1.15).toFixed(2)})`
        : k < 8
          ? `rgba(206,232,255,${(a * 0.92).toFixed(2)})`
          : `rgba(148,188,228,${(a * 0.72).toFixed(2)})`;
      targetCtx.fillRect(px, py, 1, 1);
    }
  }

  function drawMoonBreathHalo(api, s, t, targetCtx) {
    const mx = s.moon[0];
    const my = s.moon[1];
    const mr = s.moon[2];
    const breath = 0.065 + 0.025 * Math.sin(t * 0.42 + 0.8);
    targetCtx.save();
    targetCtx.globalAlpha = breath;
    api.drawDitherGlow(mx, my, mr + 14, mr + 14, [168, 198, 232], 0.9, 2.35, targetCtx, 1, null);
    targetCtx.restore();
  }

  function drawSubtleAurora(api, s, t, targetCtx) {
    const W = api.W;
    const baseY = s.auroraY;
    const breath = 0.55 + 0.30 * Math.sin(t * 0.19 - 0.5);
    const bandH = api.isPortrait ? 40 : 34;
    const xStart = Math.round(W * 0.08);
    const xEnd = Math.round(W * 0.92);

    // Ultra-delicate continuous arctic slate-teal mist (never boxy)
    targetCtx.save();
    for (let x = xStart; x < xEnd; x++) {
      const u = (x - xStart) / Math.max(1, xEnd - xStart);
      const edgeFade = Math.pow(Math.sin(u * Math.PI), 2.0);
      const wave =
        Math.sin(x * 0.015 + t * 0.16) * 7.5 +
        Math.sin(x * 0.031 - t * 0.10 + 1.3) * 3.5;
      const curtain =
        (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(x * 0.034 + t * 0.18))) *
        (0.55 + 0.45 * api.fbm(x * 0.025 + t * 0.04, 17, 2));
      const colStrength = edgeFade * curtain * breath;
      if (colStrength < 0.03) continue;

      const topY = Math.max(0, Math.round(baseY - bandH * 0.5 + wave));
      const botY = Math.min(s.waterY - 14, Math.round(baseY + bandH * 0.5 + wave));
      if (botY <= topY) continue;
      const span = botY - topY;

      for (let y = topY; y < botY; y++) {
        const v = (y - topY) / span;
        const vProf = Math.sin(v * Math.PI) * (0.55 + 0.45 * v);
        const a = colStrength * vProf * 0.16;
        if (a <= 0.02 || a * 2.2 <= api.bayer(x, y)) continue;
        targetCtx.fillStyle = v > 0.55
          ? `rgba(110,170,172,${a.toFixed(3)})`
          : `rgba(74,116,144,${(a * 0.85).toFixed(3)})`;
        targetCtx.fillRect(x, y, 1, 1);
      }
    }
    targetCtx.restore();
  }

  function updateFlickers(api, s, t) {
    for (let i = 0; i < s.windows.length; i++) {
      const win = s.windows[i];
      const f =
        0.74 +
        0.14 * Math.sin(t * (2.5 + i * 0.67) + win.phase) +
        0.07 * Math.sin(t * (6.7 + i * 1.29) + win.phase * 0.5) +
        0.06 * (api.noise1(t * 4.1 + i * 7.3, 41) - 0.5) * 2;
      win.flicker = api.clamp(f, 0.54, 1.0);
    }
    if (s.lantern) {
      const lf =
        0.72 +
        0.15 * Math.sin(t * 5.6 + 0.7) +
        0.09 * Math.sin(t * 11.2 + 2.3) +
        0.07 * (api.noise1(t * 6.0, 88) - 0.5) * 2;
      s.lanternFlicker = api.clamp(lf, 0.50, 1.0);
    }
  }

  function drawWindowLanternCores(api, s, t, targetCtx) {
    // Subtle flickering hearth overlay inside cabin windows (preserves mullions!)
    for (let i = 0; i < s.windows.length; i++) {
      const win = s.windows[i];
      const f = win.flicker;
      const washA = 0.05 + (f - 0.54) * 0.30;
      targetCtx.fillStyle = `rgba(255,204,108,${washA.toFixed(3)})`;
      targetCtx.fillRect(win.x, win.y, win.w, win.h);

      // Gentle dancing cream-gold pixels strictly inside the pane interior
      if (win.w >= 2 && win.h >= 2) {
        const y0 = win.y + (win.h >= 4 ? 1 : 0);
        const y1 = win.y + win.h - (win.h >= 4 ? 1 : 0);
        const x0 = win.x + (win.w >= 4 ? 1 : 0);
        const x1 = win.x + win.w - (win.w >= 4 ? 1 : 0);
        for (let y = y0; y < y1; y++) {
          const vy = (y - y0) / Math.max(1, y1 - y0);
          for (let x = x0; x < x1; x++) {
            const p = Math.sin(t * (3.8 + i * 0.9) + x * 1.7 + y * 2.3 + win.phase);
            if (p > 0.35 && vy > 0.25) {
              targetCtx.fillStyle = `rgba(255,234,168,${((f - 0.32) * 0.38).toFixed(3)})`;
              targetCtx.fillRect(x, y, 1, 1);
            }
          }
        }
      }
    }

    // Pier lantern core flame flicker
    if (s.lantern) {
      const lx = s.lantern[0];
      const ly = s.lantern[1];
      const lf = s.lanternFlicker;
      const sWave = Math.sin(t * 7.8);
      const sway = sWave > 0.78 ? 1 : sWave < -0.78 ? -1 : 0;
      targetCtx.fillStyle = `rgba(255,184,74,${(0.32 + lf * 0.28).toFixed(3)})`;
      targetCtx.fillRect(lx - 1, ly, 3, 2);
      targetCtx.fillStyle = `rgba(255,236,164,${(0.48 + lf * 0.44).toFixed(3)})`;
      targetCtx.fillRect(lx, ly, 1, 1);
      if (lf > 0.72) {
        targetCtx.fillStyle = `rgba(255,246,204,${((lf - 0.65) * 0.9).toFixed(3)})`;
        targetCtx.fillRect(lx + sway, ly - 1, 1, 1);
      }
    }
  }

  function drawOuterGlows(api, s, targetCtx, mask) {
    targetCtx.save();
    for (let i = 0; i < s.windows.length; i++) {
      const win = s.windows[i];
      const f = win.flicker;
      targetCtx.globalAlpha = 0.14 + 0.11 * f;
      api.drawDitherGlow(win.cx, win.cy, win.glowRx, win.glowRy, [255, 170, 62], 0.92, 2.15, targetCtx, 1, mask);
      targetCtx.globalAlpha = 0.12 + 0.08 * f;
      api.drawDitherGlow(win.cx, win.cy, win.coreRx, win.coreRy, [255, 214, 120], 0.85, 1.85, targetCtx, 1, mask);
    }

    if (s.lantern) {
      const lx = s.lantern[0];
      const ly = s.lantern[1];
      const lf = s.lanternFlicker;
      const lr = Math.round(18 + lf * 5);
      targetCtx.globalAlpha = 0.18 + 0.15 * lf;
      api.drawDitherGlow(lx, ly, lr, lr, [255, 168, 60], 0.95, 2.15, targetCtx, 1, mask);
      targetCtx.globalAlpha = 0.18 + 0.14 * lf;
      api.drawDitherGlow(lx, ly, 8, 8, [255, 216, 118], 0.90, 1.75, targetCtx, 1, mask);
    }
    targetCtx.restore();
  }

  function updateAndDrawSmoke(api, s, t, dt, targetCtx) {
    const puffs = s.smokePuffs;
    const wind = api.windAt(t);
    const W = api.W;
    const H = api.H;

    if (dt > 0) {
      const subSteps = Math.max(1, Math.ceil(dt / 0.08));
      const subDt = dt / subSteps;
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        for (let k = 0; k < subSteps; k++) {
          advancePuff(p, t - dt + k * subDt, subDt, wind);
        }
        if (p.age >= p.maxAge) {
          puffs[i] = makePuff(api, s.smokeRng, s.chimney[0], s.chimney[1], 0);
        }
      }
    }

    // Two-tone sculptural Bayer-dithered puffs (moonlit top-side + cool shadowed underside)
    const moonSign = s.moonSideSign;
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      const u = api.clamp(p.age / p.maxAge, 0, 1);
      const r = Math.max(1, Math.round(api.lerp(p.r0, p.r1, u)));
      const fadeIn = u < 0.12 ? u / 0.12 : 1.0;
      const alpha = 0.62 * fadeIn * (1 - u * 0.88);
      if (alpha < 0.04) continue;
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      const r2 = r * r + 0.5;
      const invR = 1 / (r + 0.65);

      for (let dy = -r; dy <= r; dy++) {
        const py = cy + dy;
        if (py < 0 || py >= H) continue;
        for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const px = cx + dx;
          if (px < 0 || px >= W) continue;
          const edge = 1 - Math.sqrt(d2) * invR;
          if (alpha * (0.36 + 0.78 * edge) <= api.bayer(px, py)) continue;
          const lit = dx * moonSign >= 0 && dy <= 0;
          targetCtx.fillStyle = lit
            ? "rgba(182,198,222,0.72)"
            : dy > r * 0.3
              ? "rgba(104,122,148,0.68)"
              : "rgba(136,154,182,0.70)";
          targetCtx.fillRect(px, py, 1, 1);
        }
      }
    }
  }

  function renderWaterReflection(api, s, t) {
    const W = api.W;
    const H = api.H;
    const rg = s.reflBuf.ctx;
    const waterY = s.waterY;
    const maxWaterY = s.maxWaterY;
    const depth = Math.max(1, maxWaterY - waterY);
    const windJitter = api.clamp(api.windAt(t) * 0.032, -0.75, 0.75);

    rg.clearRect(0, 0, W, H);
    rg.drawImage(s.lakeBaseCanvas, 0, 0);

    // Flipped scanline reflection from aboveBuf with smooth dual-sine wave displacement
    for (let y = waterY; y < maxWaterY; y++) {
      const dy = y - waterY;
      const sy = waterY - 1 - dy;
      if (sy < 0) break;
      const frac = dy / depth;
      const shift = Math.round(
        Math.sin(dy * 0.52 - t * 1.75 + windJitter) * (0.85 + 1.85 * frac) +
        Math.cos(dy * 1.12 + t * 1.10) * (0.45 + 0.65 * frac)
      );
      rg.globalAlpha = api.clamp(0.66 * (1 - frac * 0.45), 0.16, 0.70);
      rg.drawImage(s.aboveBuf.canvas, 0, sy, W, 1, shift, y, W, 1);
    }
    rg.globalAlpha = 1;

    // Subtle dark ripple scanlines gliding over the lake
    rg.fillStyle = "rgba(3,6,15,0.28)";
    for (let y = waterY; y < maxWaterY; y++) {
      const dy = y - waterY;
      const wave = Math.sin(dy * 0.78 - t * 1.65) + Math.cos(dy * 0.37 + t * 0.92);
      if (wave > 1.18) {
        rg.fillRect(0, y, W, 1);
      } else if (wave < -1.35) {
        rg.fillStyle = "rgba(2,5,12,0.18)";
        rg.fillRect(0, y, W, 1);
        rg.fillStyle = "rgba(3,6,15,0.28)";
      }
    }

    // Broken silver-blue moon shimmer glints (delicate scattered pixels, never stacked bars)
    const mx = s.moon[0];
    const my = s.moon[1];
    const mr = s.moon[2];
    const moonDist = Math.max(8, waterY - my);
    const shimmerTop = waterY + Math.max(2, Math.round(moonDist * 0.12));
    const shimmerBot = Math.min(maxWaterY - 1, waterY + Math.round(depth * 0.88));
    for (let y = shimmerTop; y < shimmerBot; y++) {
      const dy = y - waterY;
      const frac = (y - shimmerTop) / Math.max(1, shimmerBot - shimmerTop);
      const halfSpread = Math.max(3, Math.round(mr * (0.55 + frac * 0.9)));
      const sway = Math.round(
        Math.sin(dy * 0.52 - t * 1.65) * (0.9 + frac * 1.8) +
        Math.cos(dy * 1.12 + t * 1.05) * 0.5
      );
      const pulse = Math.sin(dy * 0.78 - t * 1.9 + frac * 5.0);
      if (pulse < 0.05) continue;
      const cx = mx + sway;
      const alpha = (1 - frac * 0.58) * (0.24 + 0.34 * pulse);
      for (let ox = -halfSpread; ox <= halfSpread; ox++) {
        const px = cx + ox;
        const dNorm = Math.abs(ox) / Math.max(1, halfSpread);
        const prob = (1 - dNorm) * (0.45 + 0.45 * pulse);
        if (prob > api.bayer(px, y)) {
          rg.fillStyle = (dNorm < 0.28 && pulse > 0.65)
            ? `rgba(218,236,255,${Math.min(0.75, alpha + 0.14).toFixed(2)})`
            : `rgba(148,182,220,${(alpha * (1 - dNorm * 0.4)).toFixed(2)})`;
          rg.fillRect(px, y, 1, 1);
        }
      }
    }

    // Twinkling amber glints mirroring the actual flickering cabin windows
    for (let i = 0; i < s.windows.length; i++) {
      const win = s.windows[i];
      const f = win.flicker;
      const bars = s.winGlints[i];
      const dyBase = Math.max(1, Math.round((waterY - (win.y + win.h)) * 0.45));
      const rLen = win.reflLen;

      for (let k = 0; k < bars.length; k++) {
        const b = bars[k];
        const dy = dyBase + Math.round(b.dyFrac * rLen);
        const y = waterY + dy;
        if (y < waterY || y >= maxWaterY) continue;
        const frac = dy / depth;
        const sway = Math.round(
          Math.sin(dy * 0.52 - t * 1.75) * (0.85 + 1.85 * frac) +
          Math.cos(dy * 1.12 + t * 1.10) * (0.45 + 0.65 * frac)
        );
        const tw = 0.5 + 0.5 * Math.sin(t * b.freq + b.phase);
        if (tw < 0.24) continue;
        const alpha = (1 - b.dyFrac * 0.72) * (0.28 + 0.58 * tw) * f;
        const gx = Math.round(win.cx + b.offX + sway);
        rg.fillStyle = tw > 0.78 && b.dyFrac < 0.55
          ? `rgba(255,222,146,${Math.min(0.92, alpha + 0.14).toFixed(2)})`
          : `rgba(244,174,78,${alpha.toFixed(2)})`;
        rg.fillRect(gx, y, b.width, 1);
      }
    }

    // Pier lantern shimmering golden reflection column
    if (s.lantern) {
      const lx = s.lantern[0];
      const ly = s.lantern[1];
      const lf = s.lanternFlicker;
      const dyBase = Math.max(1, Math.round((waterY - ly) * 0.35));
      const lLen = api.clamp(Math.round(depth * 0.62), 28, 66);
      for (let k = 0; k < s.lanternGlints.length; k++) {
        const b = s.lanternGlints[k];
        const dy = dyBase + Math.round(b.dyFrac * lLen);
        const y = waterY + dy;
        if (y < waterY || y >= maxWaterY) continue;
        const frac = dy / depth;
        const sway = Math.round(
          Math.sin(dy * 0.52 - t * 1.75) * (0.85 + 1.85 * frac) +
          Math.cos(dy * 1.12 + t * 1.10) * (0.45 + 0.65 * frac)
        );
        const tw = 0.5 + 0.5 * Math.sin(t * b.freq + b.phase);
        if (tw < 0.18) continue;
        const alpha = (1 - b.dyFrac * 0.68) * (0.34 + 0.58 * tw) * lf;
        const gx = Math.round(lx + b.offX + sway);
        rg.fillStyle = tw > 0.74 && b.dyFrac < 0.45
          ? `rgba(255,232,162,${Math.min(0.95, alpha + 0.16).toFixed(2)})`
          : `rgba(248,176,74,${alpha.toFixed(2)})`;
        rg.fillRect(gx, y, b.width, 1);
      }
    }

    // Exact shoreline clipping — zero reflection spill on rocks/pier/boat
    if (s.waterAlphaMask) {
      rg.globalCompositeOperation = "destination-in";
      rg.drawImage(s.waterAlphaMask, 0, 0, W, H);
      rg.globalCompositeOperation = "source-over";
    }
  }

  function drawShoreMist(api, s, t, targetCtx) {
    const W = api.W;
    const y0 = Math.max(0, s.waterY - 8);
    const y1 = Math.min(api.H, s.waterY + 2);
    const span = Math.max(1, y1 - y0);
    const breath = 0.56 + 0.44 * Math.sin(t * 0.23 + 0.6);

    targetCtx.save();
    for (let y = y0; y < y1; y++) {
      const v = (y - y0) / span;
      const vert = Math.sin(v * Math.PI);
      const drift1 = t * (0.28 + (y - y0) * 0.015);
      const drift2 = -t * 0.14;
      for (let x = 0; x < W; x++) {
        const wave =
          0.5 +
          0.3 * Math.sin(x * 0.022 - drift1) +
          0.2 * Math.sin(x * 0.051 + drift2 + y * 0.4);
        const val = vert * wave * breath * 0.36;
        if (val > api.bayer(x, y)) {
          targetCtx.fillStyle = v < 0.55
            ? "rgba(176,200,226,0.34)"
            : "rgba(142,168,200,0.28)";
          targetCtx.fillRect(x, y, 1, 1);
        }
      }
    }
    targetCtx.restore();
  }

  function drawFrostSparkles(s, t, targetCtx) {
    const list = s.shoreSparkles;
    for (let i = 0; i < list.length; i++) {
      const sp = list[i];
      const wave = Math.sin(t * sp.freq + sp.phase);
      if (wave < 0.86) continue;
      const g = (wave - 0.86) / 0.14;
      const a = 0.25 + 0.68 * g * g;
      targetCtx.fillStyle = sp.cool
        ? `rgba(214,236,255,${a.toFixed(2)})`
        : `rgba(255,255,255,${a.toFixed(2)})`;
      targetCtx.fillRect(sp.x, sp.y, 1, 1);
    }
  }

  function frame(api, t, dt) {
    if (!state) init(api);
    const s = state;
    const mainCtx = api.ctx;
    const aboveCtx = s.aboveBuf.ctx;

    updateFlickers(api, s, t);

    // 1. Compose aboveBuf: sky -> stars -> shooting star -> subtle aurora -> moon halo -> mid -> smoke -> cabin lights
    api.drawLayer("sky", 0, 0, 1, aboveCtx);
    api.drawStars(s.filteredStars, t, aboveCtx, null, null);
    updateAndDrawMeteor(api, s, t, dt, aboveCtx);
    drawMoonBreathHalo(api, s, t, aboveCtx);
    drawSubtleAurora(api, s, t, aboveCtx);
    api.drawLayer("mid", 0, 0, 1, aboveCtx);
    updateAndDrawSmoke(api, s, t, dt, aboveCtx);
    drawWindowLanternCores(api, s, t, aboveCtx);
    drawOuterGlows(api, s, aboveCtx, null);

    // 2. Render living lake reflection strictly inside water_mask
    renderWaterReflection(api, s, t);

    // 3. Draw scene + living lake reflection onto main ctx
    mainCtx.drawImage(s.aboveBuf.canvas, 0, 0);
    mainCtx.drawImage(s.reflBuf.canvas, 0, 0);

    // 4. Restore razor-sharp non-water shoreline/pier/boat/cabin edges from mid
    if (s.midNonWater) {
      mainCtx.drawImage(s.midNonWater.canvas, 0, 0);
    } else {
      api.drawLayer("mid", 0, 0, 1, mainCtx);
    }

    // 5. Breathing low winter mist above far lake shore
    drawShoreMist(api, s, t, mainCtx);

    // 6. Re-apply crisp flickering lights + glow strictly onto non-water mid pixels (never doubling sky glow!)
    if (s.midNonWater) {
      drawWindowLanternCores(api, s, t, mainCtx);
      drawOuterGlows(api, s, mainCtx, s.midNonWater.mask);
    }

    // 7. Tiny occasional frost sparkle glints along snowy pier/shoreline
    drawFrostSparkles(s, t, mainCtx);

    // 8. Snowfall with depth split around fg + warm amber tint near cabin windows & lantern
    const wind = api.windAt(t);
    api.drawSnow(s.snowBack, t, dt, {
      ctx: mainCtx,
      wind,
      windScale: 0.95,
      warmLights: s.warmLights,
      color: [224, 236, 255],
    });

    api.drawLayer("fg", 0, 0, 1, mainCtx);

    api.drawSnow(s.snowFront, t, dt, {
      ctx: mainCtx,
      wind,
      windScale: 1.05,
      warmLights: s.warmLights,
      color: [232, 242, 255],
    });
  }

  window.PIXEL_SCENES["cabin_lake"] = { init, frame };
})();
