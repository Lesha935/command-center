(() => {
  window.PIXEL_SCENES = window.PIXEL_SCENES || {};

  const STAR_PALETTE = [
    [255, 255, 255], // pure white
    [214, 234, 255], // crisp ice-blue
    [172, 206, 248], // deep starlight blue
    [255, 238, 204], // faint warm ivory
    [188, 196, 246], // subtle Milky Way lavender-blue
  ];

  // Crisp pixel-art flame & coal palettes (zero blur)
  const COAL_COLORS = [
    "#2d0c09",
    "#6b180e",
    "#b52f11",
    "#e86419",
    "#ffb13b",
  ];

  const SPARK_COLORS = [
    "#fff0ad",
    "#ffc242",
    "#eb681a",
    "#b52d10",
    "#5e160d",
  ];

  function isPointPair(v) {
    return Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
  }

  function resolveAnchors(api) {
    const { W, H, isPortrait, anchors } = api;
    const a = anchors || {};

    const fire = isPointPair(a.fire)
      ? [Math.round(a.fire[0]), Math.round(a.fire[1])]
      : [Math.round(W * (isPortrait ? 0.50 : 0.48)), Math.round(H * (isPortrait ? 0.72 : 0.76))];

    const smokeOrigin = isPointPair(a.smoke_origin)
      ? [a.smoke_origin[0], a.smoke_origin[1]]
      : [fire[0], fire[1] - 13];

    const tent = Array.isArray(a.tent) && a.tent.length >= 4 && a.tent.every(Number.isFinite)
      ? [a.tent[0], a.tent[1], a.tent[2], a.tent[3]]
      : (isPortrait
        ? [Math.round(W * 0.12), fire[1] - 34, 68, 42]
        : [fire[0] - 118, fire[1] - 36, 84, 48]);

    const tentGlow = isPointPair(a.tent_glow)
      ? [a.tent_glow[0], a.tent_glow[1]]
      : [tent[0] + tent[2] * 0.56, tent[1] + tent[3] * 0.58];

    const ridgeMistY = Number.isFinite(a.ridge_mist_y)
      ? Math.round(a.ridge_mist_y)
      : Math.round(H * (isPortrait ? 0.56 : 0.59));

    const pineTips = Array.isArray(a.pine_tips)
      ? a.pine_tips.filter(isPointPair).map((p) => [Math.round(p[0]), Math.round(p[1])])
      : [];

    return { fire, smokeOrigin, tent, tentGlow, ridgeMistY, pineTips };
  }

  function fireFlicker(api, t) {
    const { fbm, clamp } = api;
    const swell = Math.sin(t * 0.88) * 0.08 + Math.sin(t * 1.67 + 1.2) * 0.055;
    const crackle = (fbm(t * 3.8, 17, 3) - 0.5) * 0.25;
    const snapRaw = fbm(t * 9.2, 43, 2);
    const snap = snapRaw > 0.77 ? (snapRaw - 0.77) * 0.52 : 0;
    return clamp(0.93 + swell + crackle + snap, 0.74, 1.22);
  }

  function buildMaskedGlowCanvas(api, mask, rampFn, minVal = 20) {
    if (!mask) return null;
    const { W, H, bayer, createOffscreen } = api;
    const off = createOffscreen(W, H);
    const id = off.ctx.createImageData(W, H);
    const d = id.data;
    for (let y = 0; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const m = mask[row + x];
        if (m < minVal) continue;
        const v = m / 255;
        if (v * 1.15 <= bayer(x, y)) continue;
        const col = rampFn(v);
        const o = (row + x) * 4;
        d[o] = col[0];
        d[o + 1] = col[1];
        d[o + 2] = col[2];
        d[o + 3] = 255;
      }
    }
    off.ctx.putImageData(id, 0, 0);
    return off.canvas;
  }

  function makeFallbackStars(api, maxY) {
    const { W, rng } = api;
    const r = rng(7013);
    const list = [];
    const count = api.isPortrait ? 130 : 150;
    for (let i = 0; i < count; i++) {
      list.push([
        Math.floor(r() * W),
        Math.floor(r() * Math.max(20, maxY - 4)),
        r() < 0.14 ? 2 : 1,
        r() * Math.PI * 2,
        Math.floor(r() * STAR_PALETTE.length),
      ]);
    }
    return list;
  }

  function makeCoals(api, fireX, fireY, scale) {
    const r = api.rng(3191);
    const list = [];
    const rx = Math.round(9.5 * scale);
    const ry = Math.round(2.5 * scale);
    for (let dy = -ry + 1; dy <= ry; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        const nx = dx / (rx + 0.4);
        const ny = dy / (ry + 0.4);
        if (nx * nx + ny * ny > 1.0) continue;
        if (r() < 0.16 && Math.hypot(nx, ny) > 0.72) continue;
        const edge = Math.hypot(nx, ny);
        list.push({
          dx,
          dy,
          baseHeat: api.clamp(1.0 - edge * 0.62 + (r() - 0.5) * 0.25, 0.08, 1.0),
          phase: r() * Math.PI * 2,
          speed: 1.4 + r() * 2.8,
        });
      }
    }
    return list;
  }

  function makeFlameTongues(scale) {
    return [
      { offsetX: 0.0 * scale, w: 6.2 * scale, h: 16.0 * scale, swaySpeed: 3.1, phase: 0.0, leanWeight: 1.05, seed: 101 },
      { offsetX: -3.5 * scale, w: 4.4 * scale, h: 11.8 * scale, swaySpeed: 3.8, phase: 1.9, leanWeight: 0.88, seed: 137 },
      { offsetX: 3.4 * scale, w: 4.5 * scale, h: 12.6 * scale, swaySpeed: 3.5, phase: 3.4, leanWeight: 0.96, seed: 179 },
      { offsetX: -6.2 * scale, w: 3.1 * scale, h: 7.8 * scale, swaySpeed: 4.3, phase: 4.7, leanWeight: 0.70, seed: 211 },
      { offsetX: 6.1 * scale, w: 3.0 * scale, h: 7.2 * scale, swaySpeed: 4.1, phase: 2.6, leanWeight: 0.74, seed: 251 },
    ];
  }

  function spawnSpark(st, s, r, prewarm = false) {
    const { fireX, fireY, flameScale } = st;
    s.x = fireX + (r() - 0.5) * 9.0 * flameScale;
    s.y = fireY - (3.5 + r() * 7.5) * flameScale;
    s.vy = 11 + r() * 17;
    s.driftX = (r() - 0.5) * 6.5;
    s.windFactor = 0.65 + r() * 0.75;
    s.freq = 1.6 + r() * 2.8;
    s.swirlAmp = 3.0 + r() * 6.8;
    s.phase = r() * Math.PI * 2;
    s.maxAge = 1.6 + r() * 3.1;
    s.tall = r() < 0.24;
    if (s.tall) {
      s.vy += 5;
      s.maxAge += 1.4;
    }
    s.age = prewarm ? r() * s.maxAge : 0;
    if (prewarm) {
      s.y -= s.vy * s.age * 0.85;
      s.x += s.driftX * s.age * 0.6 + Math.sin(s.phase) * 3.0;
    }
  }

  function spawnSmokePuff(st, p, r, prewarm = false) {
    const [ox, oy] = st.smokeOrigin;
    p.x = ox + (r() - 0.5) * 4.0;
    p.y = oy - r() * 2.0;
    p.vy = 10.5 + r() * 6.5;
    p.r0 = 2.0 + r() * 1.4;
    p.r1 = 7.0 + r() * 4.5;
    p.phase = r() * Math.PI * 2;
    p.swirlAmp = 2.8 + r() * 4.5;
    p.maxAge = 5.4 + r() * 2.9;
    p.age = prewarm ? r() * p.maxAge : 0;
    if (prewarm) {
      const u = p.age / p.maxAge;
      p.y -= p.vy * p.age * 0.92;
      p.x += (st.smokeDriftBias * (0.4 + u * 0.8) + Math.sin(p.phase + u * 3.2) * 3.5) * u * 3.2;
    }
  }

  function init(api) {
    const { W, H, isPortrait, rng, makeSnow, makeMeteorState, masks, stars, lerp } = api;
    const pos = resolveAnchors(api);
    const [fireX, fireY] = pos.fire;
    const [tentGlowX, tentGlowY] = pos.tentGlow;
    const [, , tentW, tentH] = pos.tent;
    const flameScale = isPortrait ? 1.08 : 1.0;

    // Gentle bias so calm-air smoke drifts away from the tent silhouette
    const smokeDriftBias = tentGlowX < fireX ? 4.8 : -4.8;

    const meteorMaxY = Math.max(48, Math.min(pos.ridgeMistY - 8, Math.floor(H * (isPortrait ? 0.44 : 0.48))));
    const useStars = Array.isArray(stars) && stars.length > 0 ? stars : makeFallbackStars(api, meteorMaxY + 12);

    // Subtle Milky Way micro-sparkle subset (strictly existing sky stars)
    const brightSparkleStars = [];
    for (let i = 0; i < useStars.length; i++) {
      const st = useStars[i];
      if (st[1] < pos.ridgeMistY - 10 && (st[2] >= 2 || (i % 9 === 0))) {
        brightSparkleStars.push({ idx: i, x: st[0] | 0, y: st[1] | 0, size: st[2] || 1, phase: st[3] || 0 });
      }
    }

    // Pre-bake Bayer-dithered warm layers respecting the artist's grayscale masks (0..255)
    const snowGlowCanvas = buildMaskedGlowCanvas(
      api,
      masks.snow_lit_mask,
      (v) => [
        Math.round(lerp(184, 255, Math.min(1, v * 1.15))),
        Math.round(lerp(66, 152, v)),
        Math.round(lerp(16, 42, v)),
      ],
      22
    );

    const tentGlowCanvas = buildMaskedGlowCanvas(
      api,
      masks.tent_lit_mask,
      (v) => [
        Math.round(lerp(210, 255, v)),
        Math.round(lerp(106, 206, v)),
        Math.round(lerp(26, 98, v)),
      ],
      22
    );

    // Distance from campfire to tent ensures the campfire bounce always reaches the tent
    const distFT = Math.hypot(tentGlowX - fireX, tentGlowY - fireY);
    const tentFireRx = Math.max(96, distFT * 1.65 + tentW * 0.85);
    const tentFireRy = Math.max(66, distFT * 1.15 + tentH * 0.90);

    const st = {
      fireX,
      fireY,
      smokeOrigin: pos.smokeOrigin,
      tent: pos.tent,
      tentGlowX,
      tentGlowY,
      tentW,
      tentH,
      tentFireRx,
      tentFireRy,
      ridgeMistY: pos.ridgeMistY,
      pineTips: pos.pineTips,
      flameScale,
      smokeDriftBias,
      meteorMaxY,
      stars: useStars,
      brightSparkleStars,
      meteor: makeMeteorState(4099),
      snow: makeSnow(isPortrait ? 94 : 108, 6221, { x0: 0, x1: W, y0: 0, y1: H }),
      snowGlowCanvas,
      tentGlowCanvas,
      coals: makeCoals(api, fireX, fireY, flameScale),
      tongues: makeFlameTongues(flameScale),
      sparks: [],
      smokePuffs: [],
      pineDust: [],
      sparkRng: rng(8821),
      smokeRng: rng(5503),
      dustRng: rng(9941),
      // Precomputed subtle wisps of detached leaping flame licks
      licks: [
        { phase: 0.4, speed: 1.85, ox: -1.4 * flameScale, height: 18 * flameScale },
        { phase: 2.3, speed: 2.15, ox: 1.8 * flameScale, height: 16.5 * flameScale },
        { phase: 4.1, speed: 1.60, ox: 0.2 * flameScale, height: 20.5 * flameScale },
      ],
    };

    const sparkCount = 26;
    for (let i = 0; i < sparkCount; i++) {
      const sp = {};
      spawnSpark(st, sp, st.sparkRng, true);
      st.sparks.push(sp);
    }

    const puffCount = 14;
    for (let i = 0; i < puffCount; i++) {
      const p = {};
      spawnSmokePuff(st, p, st.smokeRng, true);
      st.smokePuffs.push(p);
    }

    api.__campfire = st;
  }

  function drawStarShimmer(api, st, t) {
    const { ctx } = api;
    const list = st.brightSparkleStars;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const pulse = Math.sin(t * (1.1 + (s.idx % 5) * 0.37) + s.phase * 1.3);
      if (pulse < 0.84) continue;
      const a = (pulse - 0.84) / 0.16;
      const x = s.x, y = s.y;
      ctx.fillStyle = `rgba(255,255,255,${(0.55 + 0.45 * a).toFixed(2)})`;
      ctx.fillRect(x, y, 1, 1);
      if (s.size >= 2 && a > 0.38) {
        ctx.fillStyle = `rgba(205,228,255,${(0.32 * a).toFixed(2)})`;
        ctx.fillRect(x - 1, y - 1, 1, 1);
        ctx.fillRect(x + 1, y - 1, 1, 1);
        ctx.fillRect(x - 1, y + 1, 1, 1);
        ctx.fillRect(x + 1, y + 1, 1, 1);
      }
    }
  }

  function drawValleyMist(api, st, t, wind) {
    const { W, H, ctx, bayer, fbm } = api;
    const mistY = st.ridgeMistY;
    const halfH = api.isPortrait ? 11 : 9;
    const yStart = Math.max(0, mistY - halfH);
    const yEnd = Math.min(H, mistY + halfH);
    const drift1 = t * 2.1 + wind * 0.14;
    const drift2 = -t * 1.35 + wind * 0.09;

    ctx.save();
    // Upper cool slate-blue mist ribbon
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = "rgb(74,98,136)";
    for (let x = 0; x < W; x++) {
      const n = fbm((x - drift1) * 0.032, 311, 3);
      const waveY = mistY + Math.sin(x * 0.025 + t * 0.18) * 2.2 - 1.5;
      const thick = 3.2 + n * 5.8;
      const y0 = Math.max(yStart, Math.floor(waveY - thick));
      const y1 = Math.min(yEnd, Math.ceil(waveY + thick * 0.7));
      for (let y = y0; y < y1; y++) {
        const edge = 1 - Math.abs(y - waveY) / Math.max(1, thick);
        const val = edge * (0.28 + n * 0.56);
        if (val > bayer(x, y)) ctx.fillRect(x, y, 1, 1);
      }
    }

    // Lower moonlit wisp gliding gently in counter-phase
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = "rgb(104,132,172)";
    for (let x = 0; x < W; x++) {
      const n = fbm((x - drift2) * 0.044, 521, 2);
      if (n < 0.28) continue;
      const waveY = mistY + 3.0 + Math.cos(x * 0.031 - t * 0.22) * 1.8;
      const thick = 2.0 + (n - 0.28) * 5.5;
      const y0 = Math.max(yStart, Math.floor(waveY - thick * 0.6));
      const y1 = Math.min(yEnd, Math.ceil(waveY + thick));
      for (let y = y0; y < y1; y++) {
        const edge = 1 - Math.abs(y - waveY) / Math.max(1, thick);
        const val = edge * (n - 0.22) * 0.66;
        if (val > bayer(x, y)) ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.restore();
  }

  function drawFireBounce(api, st, t, flick, lean) {
    const { ctx, masks, drawDitherGlow, clamp, lerp, fbm } = api;
    const { fireX, fireY, tentGlowX, tentGlowY, tentW, tentH, tentFireRx, tentFireRy } = st;
    const fNorm = clamp((flick - 0.74) / 0.48, 0, 1);
    const lanternBreath = 0.90 + 0.11 * Math.sin(t * 0.62) + 0.045 * Math.sin(t * 1.43 + 0.9);
    const gx = fireX + lean * 1.1 + (fbm(t * 2.5, 71, 2) - 0.5) * 3.0;
    const gy = fireY + (fbm(t * 3.0, 89, 2) - 0.5) * 1.8 - (flick - 0.93) * 3.0;

    // 1. Dynamic warm orange-amber bounce strictly inside snow_lit_mask
    if (masks.snow_lit_mask) {
      if (st.snowGlowCanvas) {
        ctx.save();
        ctx.globalAlpha = clamp(0.18 + 0.14 * fNorm, 0.14, 0.34);
        ctx.drawImage(st.snowGlowCanvas, 0, 0);
        ctx.restore();
      }

      const outerRx = (api.isPortrait ? 78 : 96) * lerp(0.92, 1.09, fNorm);
      const outerRy = (api.isPortrait ? 32 : 38) * lerp(0.92, 1.08, fNorm);
      ctx.save();
      ctx.globalAlpha = clamp(0.42 * flick, 0.28, 0.56);
      drawDitherGlow(gx, gy + 2, outerRx, outerRy, [242, 114, 28], clamp(0.48 * flick, 0.30, 0.65), 1.9, ctx, 1, masks.snow_lit_mask);
      ctx.restore();

      const innerRx = (api.isPortrait ? 40 : 48) * lerp(0.89, 1.13, fNorm);
      const innerRy = (api.isPortrait ? 16 : 20) * lerp(0.89, 1.12, fNorm);
      ctx.save();
      ctx.globalAlpha = clamp(0.54 * flick, 0.36, 0.72);
      drawDitherGlow(gx * 0.65 + fireX * 0.35, gy + 1, innerRx, innerRy, [255, 166, 52], clamp(0.60 * flick, 0.40, 0.80), 1.7, ctx, 1, masks.snow_lit_mask);
      ctx.restore();

      // Tiny warm incandescent lift immediately around coals on snow
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(0.28 * flick, 0.18, 0.38);
      drawDitherGlow(fireX, fireY + 2, 24 * lerp(0.92, 1.10, fNorm), 11 * lerp(0.92, 1.10, fNorm), [255, 138, 36], 0.58, 1.8, ctx, 1, masks.snow_lit_mask);
      ctx.restore();
    }

    // 2. Dynamic campfire flicker + inner lantern breathing strictly inside tent_lit_mask
    if (masks.tent_lit_mask) {
      if (st.tentGlowCanvas) {
        ctx.save();
        ctx.globalAlpha = clamp(0.16 * lanternBreath + 0.11 * fNorm, 0.14, 0.31);
        ctx.drawImage(st.tentGlowCanvas, 0, 0);
        ctx.restore();
      }

      // Campfire-side dancing orange wash across tent wall
      ctx.save();
      ctx.globalAlpha = clamp(0.24 * flick, 0.15, 0.33);
      drawDitherGlow(
        fireX + lean * 0.9,
        fireY - 2,
        tentFireRx * lerp(0.95, 1.07, fNorm),
        tentFireRy * lerp(0.95, 1.07, fNorm),
        [255, 134, 34],
        clamp(0.62 * flick, 0.36, 0.82),
        1.35,
        ctx,
        1,
        masks.tent_lit_mask
      );
      ctx.restore();

      // Soft warm golden lantern breathing from inside the tent
      ctx.save();
      ctx.globalAlpha = clamp(0.26 * lanternBreath, 0.18, 0.36);
      drawDitherGlow(
        tentGlowX,
        tentGlowY,
        Math.max(24, tentW * 0.64),
        Math.max(20, tentH * 0.70),
        [255, 206, 98],
        clamp(0.68 * lanternBreath * (0.86 + 0.14 * fNorm), 0.44, 0.86),
        1.5,
        ctx,
        1,
        masks.tent_lit_mask
      );
      ctx.restore();
    }

    return { gx, gy, fNorm, lanternBreath };
  }

  function drawCampfire(api, st, t, flick, lean) {
    const { ctx, bayer, fbm, clamp, drawDitherGlow } = api;
    const { fireX, fireY, flameScale, coals, tongues, licks } = st;

    // Tight, cozy zero-blur Bayer aura in the cold night air directly around the flame
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = clamp(0.20 * flick, 0.12, 0.28);
    drawDitherGlow(
      fireX + lean * 0.6,
      fireY - 6 * flameScale,
      20 * flameScale * (0.9 + 0.12 * flick),
      15 * flameScale * (0.9 + 0.12 * flick),
      [230, 98, 22],
      0.58,
      1.85,
      ctx,
      1,
      null
    );
    ctx.restore();

    // 1. Pulsing ember bed coals
    for (let i = 0; i < coals.length; i++) {
      const c = coals[i];
      const pulse = 0.5 + 0.5 * Math.sin(t * c.speed + c.phase);
      const h = clamp(c.baseHeat * (0.72 + 0.28 * pulse) * (0.86 + 0.16 * flick), 0, 1);
      const idx = Math.min(COAL_COLORS.length - 1, Math.floor(h * COAL_COLORS.length));
      ctx.fillStyle = COAL_COLORS[idx];
      ctx.fillRect(fireX + c.dx, fireY + c.dy, 1, 1);
    }

    // 2. Multi-tongue sinuous pixel flames
    const minDx = Math.floor(-13 * flameScale);
    const maxDx = Math.ceil(13 * flameScale);
    const minDy = Math.floor(-24 * flameScale);
    const maxDy = Math.ceil(2 * flameScale);
    const hBoost = clamp(0.84 + (flick - 0.74) * 0.62, 0.78, 1.18);

    for (let dy = minDy; dy <= maxDy; dy++) {
      const py = fireY + dy;
      const baseH = -dy;
      for (let dx = minDx; dx <= maxDx; dx++) {
        const px = fireX + dx;
        let heat = 0;

        for (let k = 0; k < tongues.length; k++) {
          const tg = tongues[k];
          const th = tg.h * hBoost * (0.9 + 0.14 * Math.sin(t * (tg.swaySpeed * 0.65) + tg.phase));
          if (baseH < -2.2 || baseH > th) continue;
          const u = clamp(baseH / th, 0, 1);
          const sway =
            lean * tg.leanWeight * (u * u) +
            Math.sin(t * tg.swaySpeed + tg.phase - u * 4.5) * (0.9 + u * 2.1) * flameScale;
          const waver = 0.85 + 0.30 * fbm(u * 2.3 - t * 4.9, tg.seed, 2);
          const halfW = tg.w * Math.pow(1 - u, 1.28) * waver;
          if (halfW <= 0.15) continue;
          const nd = Math.abs(dx - (tg.offsetX + sway)) / halfW;
          if (nd >= 1.0) continue;
          const local = (1.0 - nd * nd) * (1.0 - u * 0.66) * (1.0 - u * u * 0.32) * flick;
          if (local > heat) heat = local;
        }

        if (heat <= 0.08) continue;

        let col = null;
        if (heat > 0.78) col = "#fff6cf";       // bright cream-white dancing core
        else if (heat > 0.60) col = "#ffd659";  // golden yellow
        else if (heat > 0.42) col = "#ff9424";  // vibrant tangerine
        else if (heat > 0.25) col = "#e04814";  // rich flame orange-red
        else if (heat > 0.14) col = "#9e2010";  // deep red-orange silhouette
        else if (bayer(px, py) < (heat - 0.08) * 14.0) col = "#61110b"; // crisp 1px fringe

        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }

    // 3. Detached tiny leaping flame licks above tips
    for (let i = 0; i < licks.length; i++) {
      const lk = licks[i];
      const u = (t * lk.speed * 0.55 + lk.phase) % 1.0;
      if (u > 0.68) continue;
      const life = u / 0.68;
      const lx = Math.round(
        fireX + lk.ox + lean * (0.6 + life * 1.15) + Math.sin(t * 4.2 + lk.phase) * 2.2 * flameScale
      );
      const ly = Math.round(fireY - lk.height * hBoost + 3.0 - life * 7.0 * flameScale);
      ctx.fillStyle = life < 0.35 ? "#ffba3b" : life < 0.7 ? "#e85418" : "#9c2210";
      ctx.fillRect(lx, ly, 1, 1);
      if (life < 0.28) {
        ctx.fillStyle = "#e85418";
        ctx.fillRect(lx, ly + 1, 1, 1);
      }
    }
  }

  function drawSmokeLayer(api, st, t, dt, wind) {
    const { W, ctx, drawSmoke, clamp } = api;
    const stepDt = Math.min(Math.max(0, dt), 0.35);

    // Delicate curling wisps of smoke (warm-tinted near fire -> cool grey-blue higher up)
    const lowPuffs = [];
    const highPuffs = [];
    for (let i = 0; i < st.smokePuffs.length; i++) {
      const p = st.smokePuffs[i];
      if (stepDt > 0) {
        p.age += stepDt;
        if (p.age >= p.maxAge) {
          spawnSmokePuff(st, p, st.smokeRng, false);
        } else {
          const u = clamp(p.age / p.maxAge, 0, 1);
          const curl = Math.sin(t * 1.05 + p.phase + u * 3.6) * (2.6 + u * p.swirlAmp);
          const windPush = wind * (0.20 + u * 0.50);
          const drift = st.smokeDriftBias * (0.25 + u * 0.85);
          p.x += (drift + windPush + curl) * stepDt;
          p.y -= p.vy * (1.0 - u * 0.30) * stepDt;
        }
      }
      if (p.y < -16 || p.x < -16 || p.x > W + 16) continue;
      const u = clamp(p.age / p.maxAge, 0, 1);
      if (u < 0.34) lowPuffs.push(p);
      else highPuffs.push(p);
    }

    if (lowPuffs.length > 0) drawSmoke(lowPuffs, [138, 120, 114], 0.24, ctx, null);
    if (highPuffs.length > 0) drawSmoke(highPuffs, [112, 128, 158], 0.20, ctx, null);
  }

  function drawSparks(api, st, t, dt, wind) {
    const { W, H, ctx, clamp } = api;
    const stepDt = Math.min(Math.max(0, dt), 0.35);

    // Continuous stream of rising golden embers/sparks
    for (let i = 0; i < st.sparks.length; i++) {
      const sp = st.sparks[i];
      if (stepDt > 0) {
        sp.age += stepDt;
        if (sp.age >= sp.maxAge || sp.y < -4 || sp.x < -4 || sp.x > W + 4) {
          spawnSpark(st, sp, st.sparkRng, false);
        } else {
          const swirl = Math.sin(t * sp.freq + sp.phase) * sp.swirlAmp;
          sp.x += (sp.driftX + wind * 0.28 * sp.windFactor + swirl) * stepDt;
          sp.y -= sp.vy * stepDt;
        }
      }
      const u = clamp(sp.age / sp.maxAge, 0, 1);
      // Subtle ember wink-twinkle while cooling
      if (u > 0.62 && Math.sin(t * 15.0 + sp.phase * 4.0) < -0.35) continue;

      const cIdx = u < 0.22 ? 0 : u < 0.48 ? 1 : u < 0.75 ? 2 : u < 0.92 ? 3 : 4;
      const ix = Math.round(sp.x);
      const iy = Math.round(sp.y);
      if (ix < 0 || ix >= W || iy < 0 || iy >= H) continue;
      ctx.fillStyle = SPARK_COLORS[cIdx];
      ctx.fillRect(ix, iy, 1, 1);
    }
  }

  function drawPineSnowGusts(api, st, dt, wind) {
    const { W, H, ctx } = api;
    const tips = st.pineTips;
    if (!tips || tips.length === 0) return;

    const stepDt = Math.min(Math.max(0, dt), 0.25);
    const list = st.pineDust;
    const r = st.dustRng;

    if (stepDt > 0 && Math.abs(wind) > 8.5 && list.length < 18 && r() < 0.35) {
      const tip = tips[Math.floor(r() * tips.length)];
      list.push({
        x: tip[0] + (r() - 0.5) * 4,
        y: tip[1] + (r() - 0.5) * 3,
        vx: wind * (0.65 + r() * 0.45),
        vy: 5 + r() * 8,
        age: 0,
        maxAge: 0.9 + r() * 0.8,
      });
    }

    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (stepDt > 0) {
        p.age += stepDt;
        p.x += p.vx * stepDt;
        p.y += p.vy * stepDt;
      }
      if (p.age >= p.maxAge || p.x < -2 || p.x >= W + 2 || p.y >= H + 2) {
        list.splice(i, 1);
        continue;
      }
      const a = (1 - p.age / p.maxAge) * 0.62;
      ctx.fillStyle = `rgba(218,236,255,${a.toFixed(2)})`;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
  }

  function frame(api, t, dt) {
    const st = api.__campfire;
    if (!st) return;

    const { ctx, W, H, drawLayer, drawStars, updateMeteors, drawSnow, windAt, clamp, lerp } = api;
    const wind = windAt(t);
    const flick = fireFlicker(api, t);
    const lean = clamp(wind * 0.095, -2.6, 2.6);

    // 1. Pure OLED night sky + dense twinkling stars + periodic shooting stars
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
    drawLayer("sky");
    drawStars(st.stars, t, ctx, null, STAR_PALETTE);
    drawStarShimmer(api, st, t);
    updateMeteors(st.meteor, t, dt, { maxY: st.meteorMaxY, minWait: 7, maxWait: 13 });

    // 2. Distant mountains + serene Bayer-dithered valley mist ribbon
    drawLayer("mountains");
    drawValleyMist(api, st, t, wind);

    // 3. Static camp ridge ledge, rocks, log bench, tent & pines
    drawLayer("camp_mid");

    // 4. Dynamic firelight bounce strictly through snow_lit_mask & tent_lit_mask
    const bounce = drawFireBounce(api, st, t, flick, lean);

    // 5. Delicate curling smoke behind flame, crackling multi-tongue campfire, rising sparks in front
    drawSmokeLayer(api, st, t, dt, wind);
    drawCampfire(api, st, t, flick, lean);
    drawSparks(api, st, t, dt, wind);

    // 6. Subtle pine-tip wind snow gusts when breeze picks up
    drawPineSnowGusts(api, st, dt, wind);

    // 7. Three-layer crisp pixel snowfall (warm amber-gold near fire & tent, cool silver-blue in sky)
    const warmLights = [
      {
        x: bounce.gx * 0.6 + st.fireX * 0.4,
        y: st.fireY - 8 * st.flameScale,
        r: (api.isPortrait ? 78 : 88) * lerp(0.92, 1.12, bounce.fNorm),
        rgb: [255, 178, 72],
        mix: 0.92,
      },
      {
        x: st.fireX,
        y: st.fireY - 12 * st.flameScale,
        r: (api.isPortrait ? 128 : 148) * lerp(0.94, 1.09, bounce.fNorm),
        rgb: [255, 128, 48],
        mix: 0.44,
      },
      {
        x: st.tentGlowX,
        y: st.tentGlowY,
        r: Math.max(38, st.tentW * 0.85),
        rgb: [255, 206, 118],
        mix: 0.62,
      },
    ];
    drawSnow(st.snow, t, dt, {
      ctx,
      wind,
      color: [216, 232, 255],
      warmLights,
    });
  }

  window.PIXEL_SCENES["campfire_ridge"] = { init, frame };
})();
