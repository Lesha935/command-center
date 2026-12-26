(() => {
  const SCENE_ID = "attic_window";

  let S = null;

  function isPoint(v) {
    return Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
  }

  function makeBoxMask(W, H, box) {
    const m = new Uint8Array(W * H);
    const x0 = Math.max(0, Math.floor(box[0]));
    const y0 = Math.max(0, Math.floor(box[1]));
    const x1 = Math.min(W, Math.ceil(box[2]));
    const y1 = Math.min(H, Math.ceil(box[3]));
    for (let y = y0; y < y1; y++) {
      const row = y * W;
      for (let x = x0; x < x1; x++) m[row + x] = 255;
    }
    return m;
  }

  function buildClouds(api, box, seed) {
    const { rng, fbm, lerp } = api;
    const r = rng(seed);
    const gw = Math.max(32, box[2] - box[0]);
    const gh = Math.max(32, box[3] - box[1]);
    const count = api.isPortrait ? 5 : 6;
    const clouds = [];
    for (let i = 0; i < count; i++) {
      const w = Math.round(lerp(Math.min(46, gw * 0.22), Math.min(88, gw * 0.44), r()));
      const h = Math.round(lerp(6, 11, r()));
      const grid = new Float32Array(w * h);
      const baseSeed = Math.floor(r() * 10000);
      for (let py = 0; py < h; py++) {
        const ny = (py / Math.max(1, h - 1)) * 2 - 1;
        const vert = Math.max(0, 1 - ny * ny);
        for (let px = 0; px < w; px++) {
          const nx = (px / Math.max(1, w - 1)) * 2 - 1;
          const horiz = Math.max(0, 1 - nx * nx);
          const ridge = fbm(px * 0.14 + py * 0.43, baseSeed, 3);
          const d = Math.pow(horiz, 0.75) * Math.pow(vert, 0.95) * ridge;
          grid[py * w + px] = d > 0.2 ? Math.min(1, (d - 0.2) * 1.45) : 0;
        }
      }
      clouds.push({
        w,
        h,
        grid,
        x0: box[0] - w + r() * (gw + w * 1.4),
        y: Math.round(box[1] + lerp(0.05, 0.50, r()) * gh),
        speed: lerp(1.15, 2.75, r()),
        alpha: lerp(0.24, 0.40, r()),
      });
    }
    return clouds;
  }

  function buildFallbackStars(api, box, winMask, moon, seed) {
    const { rng, maskAt, lerp } = api;
    const r = rng(seed);
    const stars = [];
    const gw = box[2] - box[0];
    const gh = box[3] - box[1];
    const target = Math.max(14, Math.min(44, Math.round((gw * gh) / 1400)));
    for (let tries = 0; tries < target * 12 && stars.length < target; tries++) {
      const x = Math.round(lerp(box[0] + 4, box[2] - 4, r()));
      const y = Math.round(lerp(box[1] + 4, box[1] + gh * 0.52, r()));
      if (maskAt(winMask, x, y) < 200) continue;
      if (
        maskAt(winMask, x - 2, y) < 128 ||
        maskAt(winMask, x + 2, y) < 128 ||
        maskAt(winMask, x, y - 2) < 128 ||
        maskAt(winMask, x, y + 2) < 128
      ) continue;
      if (moon) {
        const dx = x - moon[0];
        const dy = y - moon[1];
        if (dx * dx + dy * dy <= (moon[2] + 5) * (moon[2] + 5)) continue;
      }
      stars.push([x, y, r() < 0.22 ? 2 : 1, r() * Math.PI * 2, Math.floor(r() * 5)]);
    }
    return stars;
  }

  function sampleCatSurface(api, catAnchor) {
    const { W, H, layers, createOffscreen } = api;
    const cx = Math.round(catAnchor[0]);
    const cy = Math.round(catAnchor[1]);
    const fallback = {
      breath: [
        [cx, cy],
        [cx + 1, cy],
        [cx - 1, cy],
      ],
      twitch: [cx, cy - 1],
      sampled: false,
    };
    if (!layers.room_fg) return fallback;
    try {
      const o = createOffscreen(W, H);
      o.ctx.drawImage(layers.room_fg, 0, 0, W, H);
      const rad = 7;
      const x0 = Math.max(0, cx - rad);
      const y0 = Math.max(0, cy - rad);
      const x1 = Math.min(W - 1, cx + rad);
      const y1 = Math.min(H - 1, cy + rad);
      const sw = x1 - x0 + 1;
      const sh = y1 - y0 + 1;
      if (sw < 3 || sh < 3) return fallback;
      const data = o.ctx.getImageData(x0, y0, sw, sh).data;
      const solidAt = (x, y) => {
        if (x < x0 || x > x1 || y < y0 || y > y1) return false;
        const idx = ((y - y0) * sw + (x - x0)) * 4;
        return data[idx + 3] >= 200;
      };
      const edgePts = [];
      for (let y = y0 + 1; y < y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!solidAt(x, y)) continue;
          // Prefer subtle upper silhouette pixels (back/shoulder rim) close to anchor
          if (!solidAt(x, y - 1)) {
            const dist = Math.hypot(x - cx, y - cy);
            if (dist <= 6.2) edgePts.push([x, y, dist]);
          }
        }
      }
      if (edgePts.length >= 2) {
        edgePts.sort((a, b) => a[2] - b[2]);
        const breath = edgePts.slice(0, 4).map((p) => [p[0], p[1]]);
        const twitchPt = edgePts[Math.min(edgePts.length - 1, 3)];
        return { breath, twitch: [twitchPt[0], twitchPt[1]], sampled: true };
      }
      // Fallback: collect solid interior pixels nearest to anchor
      const near = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const px = cx + dx;
          const py = cy + dy;
          if (solidAt(px, py)) near.push([px, py, Math.hypot(dx, dy)]);
        }
      }
      if (near.length > 0) {
        near.sort((a, b) => a[2] - b[2]);
        return {
          breath: near.slice(0, 3).map((p) => [p[0], p[1]]),
          twitch: [near[0][0], near[0][1]],
          sampled: true,
        };
      }
    } catch (_err) {
      // Ignore canvas readback failures and use safe anchor-local fallback
    }
    return fallback;
  }

  function spawnSteamPuff(steamState, origin, r, age = 0) {
    steamState.puffs.push({
      x: origin[0] + (r() - 0.5) * 2.2,
      y: origin[1] + (r() - 0.5) * 0.8,
      baseX: origin[0],
      vx: (r() - 0.45) * 1.4,
      vy: -(6.8 + r() * 3.6),
      age,
      maxAge: 4.1 + r() * 1.9,
      r0: 1.0,
      r1: 2.3 + r() * 1.1,
      phase: r() * Math.PI * 2,
      freq: 0.9 + r() * 0.85,
      amp: 2.1 + r() * 2.0,
      drift: (r() - 0.48) * 1.9,
    });
  }

  function updateSteam(steamState, origin, t, dt) {
    if (dt <= 0) return;
    steamState.spawnTimer -= dt;
    while (steamState.spawnTimer <= 0) {
      spawnSteamPuff(steamState, origin, steamState.r, 0);
      steamState.spawnTimer += 0.36 + steamState.r() * 0.22;
    }
    for (let i = steamState.puffs.length - 1; i >= 0; i--) {
      const p = steamState.puffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        steamState.puffs.splice(i, 1);
        continue;
      }
      const u = p.age / p.maxAge;
      const sway = Math.sin(t * p.freq + p.phase) * p.amp * (0.35 + u * 0.75);
      p.y += p.vy * (1 - u * 0.28) * dt;
      p.x += (p.vx + p.drift * u + sway * 0.85) * dt;
    }
    if (steamState.puffs.length > 26) {
      steamState.puffs.splice(0, steamState.puffs.length - 26);
    }
  }

  function init(api) {
    const { W, H, isPortrait, anchors, masks, rng, lerp, maskAt, makeSnow, makeMeteorState } = api;

    // 1. Safe window glass bounding box
    const rawBox = anchors.glass_box;
    let glassBox;
    if (
      Array.isArray(rawBox) &&
      rawBox.length >= 4 &&
      rawBox.every(Number.isFinite) &&
      rawBox[2] > rawBox[0] + 8 &&
      rawBox[3] > rawBox[1] + 8
    ) {
      glassBox = [
        Math.max(0, Math.floor(rawBox[0])),
        Math.max(0, Math.floor(rawBox[1])),
        Math.min(W, Math.ceil(rawBox[2])),
        Math.min(H, Math.ceil(rawBox[3])),
      ];
    } else {
      glassBox = [
        Math.round(W * 0.12),
        Math.round(H * 0.08),
        Math.round(W * 0.88),
        Math.round(H * (isPortrait ? 0.62 : 0.72)),
      ];
    }

    const winMask = masks.window_mask || makeBoxMask(W, H, glassBox);

    // 2. Optional anchors with graceful safe defaults
    const moon =
      Array.isArray(anchors.moon) &&
      anchors.moon.length >= 3 &&
      Number.isFinite(anchors.moon[0]) &&
      Number.isFinite(anchors.moon[1]) &&
      Number.isFinite(anchors.moon[2])
        ? [anchors.moon[0], anchors.moon[1], Math.max(2, anchors.moon[2])]
        : null;

    const streetlamp = isPoint(anchors.streetlamp) ? [anchors.streetlamp[0], anchors.streetlamp[1]] : null;
    const candle = isPoint(anchors.candle) ? [anchors.candle[0], anchors.candle[1]] : null;
    const mugSteam = isPoint(anchors.mug_steam) ? [anchors.mug_steam[0], anchors.mug_steam[1]] : null;
    const cat = isPoint(anchors.cat) ? [anchors.cat[0], anchors.cat[1]] : null;

    const bulbRng = rng(isPortrait ? 4073 : 2029);
    const fairyBulbs = Array.isArray(anchors.fairy_bulbs)
      ? anchors.fairy_bulbs.filter(isPoint).map((pt, i) => ({
          x: Math.round(pt[0]),
          y: Math.round(pt[1]),
          phase: i * 1.37 + bulbRng() * Math.PI * 2,
          speed: lerp(0.58, 1.08, bulbRng()),
          tint: i % 3 === 0 ? [255, 224, 158] : i % 3 === 1 ? [255, 206, 128] : [255, 232, 182],
        }))
      : [];

    const winRng = rng(isPortrait ? 9187 : 6113);
    const outsideWindows = Array.isArray(anchors.outside_windows)
      ? anchors.outside_windows
          .filter((w) => Array.isArray(w) && w.length >= 4 && w.every(Number.isFinite))
          .map((w, i) => ({
            x: Math.round(w[0]),
            y: Math.round(w[1]),
            w: Math.max(1, Math.round(w[2])),
            h: Math.max(1, Math.round(w[3])),
            phase: i * 1.71 + winRng() * Math.PI * 2,
            speed: lerp(0.32, 0.72, winRng()),
            seed: 100 + i * 29,
          }))
      : [];

    // 3. Filter stars cleanly inside window_mask (2px inset) and outside moon disk
    let stars = [];
    if (Array.isArray(api.stars) && api.stars.length > 0) {
      for (let i = 0; i < api.stars.length; i++) {
        const st = api.stars[i];
        if (!Array.isArray(st) || st.length < 2 || !Number.isFinite(st[0]) || !Number.isFinite(st[1])) continue;
        const sx = st[0] | 0;
        const sy = st[1] | 0;
        if (maskAt(winMask, sx, sy) < 192) continue;
        if (
          maskAt(winMask, sx - 2, sy) < 128 ||
          maskAt(winMask, sx + 2, sy) < 128 ||
          maskAt(winMask, sx, sy - 2) < 128 ||
          maskAt(winMask, sx, sy + 2) < 128
        ) continue;
        if (moon) {
          const dx = sx - moon[0];
          const dy = sy - moon[1];
          if (dx * dx + dy * dy <= (moon[2] + 4) * (moon[2] + 4)) continue;
        }
        stars.push(st);
      }
    } else {
      stars = buildFallbackStars(api, glassBox, winMask, moon, isPortrait ? 881 : 443);
    }

    // 4. Clouds drifting calmly across upper window sky
    const clouds = buildClouds(api, glassBox, isPortrait ? 5501 : 3319);

    // 5. Three-layer outside snowfall strictly confined to glass_box
    const gw = glassBox[2] - glassBox[0];
    const gh = glassBox[3] - glassBox[1];
    const snowCount = Math.max(92, Math.min(230, Math.round(gw * gh * 0.0026)));
    const snow = makeSnow(snowCount, isPortrait ? 7717 : 5147, {
      x0: glassBox[0],
      x1: glassBox[2],
      y0: glassBox[1],
      y1: glassBox[3],
    });
    // Patch amp explicitly: pixel_scene.html's makeSnow omits the 3rd arg to lerp(), yielding NaN.
    const snowAmpRng = rng(isPortrait ? 3191 : 1721);
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      if (!Number.isFinite(f.amp)) {
        f.amp =
          f.layer === 0
            ? lerp(1.4, 3.6, snowAmpRng())
            : f.layer === 1
              ? lerp(2.8, 6.2, snowAmpRng())
              : lerp(3.8, 8.0, snowAmpRng());
      }
      f.vy *= 0.84; // Gentle tranquil winter drift
    }

    // Warm lights that tint passing snowflakes outside
    const snowWarmLights = [];
    if (streetlamp) {
      snowWarmLights.push({
        x: streetlamp[0],
        y: streetlamp[1] + 5,
        r: isPortrait ? 54 : 62,
        rgb: [255, 212, 130],
        mix: 0.92,
      });
    }
    const maxLitWins = Math.min(outsideWindows.length, 6);
    for (let i = 0; i < maxLitWins; i++) {
      const ow = outsideWindows[i];
      snowWarmLights.push({
        x: ow.x + ow.w * 0.5,
        y: ow.y + ow.h * 0.5,
        r: Math.max(12, Math.max(ow.w, ow.h) * 2.4 + 6),
        rgb: [255, 206, 132],
        mix: 0.52,
      });
    }

    // 6. Rare outside shooting stars
    const meteors = makeMeteorState(isPortrait ? 601 : 307);
    meteors.cooldown = 5.5 + meteors.r() * 7.5;
    meteors.lastRef = null;

    // 7. Delicate curling indoor mug steam (pre-warmed so t=0 is already alive)
    const steam = mugSteam
      ? { r: rng(isPortrait ? 8089 : 4993), puffs: [], spawnTimer: 0.25 }
      : null;
    if (steam && mugSteam) {
      let wt = 0;
      for (let i = 0; i < 70; i++) {
        wt += 0.1;
        updateSteam(steam, mugSteam, wt, 0.1);
      }
    }

    // 8. Subtle cat surface points anchored safely onto room_fg silhouette
    const catMeta = cat ? sampleCatSurface(api, cat) : null;

    S = {
      glassBox,
      winMask,
      moon,
      streetlamp,
      candle,
      mugSteam,
      cat,
      catMeta,
      fairyBulbs,
      outsideWindows,
      stars,
      clouds,
      snow,
      snowWarmLights,
      meteors,
      steam,
      starPalette: [
        [248, 250, 255],
        [206, 228, 255],
        [176, 208, 244],
        [255, 240, 212],
        [154, 178, 216],
      ],
    };
  }

  function drawClouds(api, t) {
    const { ctx, bayer, maskAt } = api;
    const box = S.glassBox;
    const winMask = S.winMask;
    const moon = S.moon;
    const gw = box[2] - box[0];
    const spanPad = 96;
    const span = gw + spanPad * 2;
    const moonR = moon ? moon[2] : 0;
    const moonGlowR2 = moon ? (moonR + 18) * (moonR + 18) : 0;
    const moonCoreR2 = moon ? (moonR + 1) * (moonR + 1) : 0;

    for (let i = 0; i < S.clouds.length; i++) {
      const c = S.clouds[i];
      const baseX = Math.round(box[0] - spanPad + (((c.x0 - (box[0] - spanPad)) + t * c.speed) % span + span) % span);
      for (let py = 0; py < c.h; py++) {
        const wy = c.y + py;
        if (wy < box[1] || wy >= box[3]) continue;
        const row = py * c.w;
        for (let px = 0; px < c.w; px++) {
          const d = c.grid[row + px];
          if (d <= 0) continue;
          const wx = baseX + px;
          if (wx < box[0] || wx >= box[2]) continue;
          if (maskAt(winMask, wx, wy) < 128) continue;

          let val = d * c.alpha;
          let col = "#0c1426";
          if (moon) {
            const dx = wx - moon[0];
            const dy = wy - moon[1];
            const d2 = dx * dx + dy * dy;
            if (d2 < moonCoreR2) {
              // Keep moon serene and visible even as a wispy ribbon passes
              val *= 0.56;
              col = "#162138";
            } else if (d2 < moonGlowR2) {
              const near = 1 - Math.sqrt(d2) / (moonR + 18);
              col = near > 0.45 ? "#35496d" : "#22314f";
              val = Math.min(0.46, val * (1.05 + near * 0.25));
            }
          }
          if (val > bayer(wx, wy)) {
            ctx.fillStyle = col;
            ctx.fillRect(wx, wy, 1, 1);
          }
        }
      }
    }
  }

  function drawOutsideWindows(api, t) {
    const { ctx, maskAt, fbm, drawDitherGlow } = api;
    const winMask = S.winMask;
    for (let i = 0; i < S.outsideWindows.length; i++) {
      const ow = S.outsideWindows[i];
      const breathe = 0.5 + 0.5 * Math.sin(t * ow.speed + ow.phase);
      const organic = fbm(t * 0.42 + ow.phase, ow.seed, 2);
      const level = 0.35 + breathe * 0.42 + (organic - 0.5) * 0.26;
      const clamped = api.clamp(level, 0.14, 1.0);

      // Gentle warm breathing tint inside each tiny cottage window
      ctx.fillStyle = `rgba(255,212,136,${(0.08 + clamped * 0.22).toFixed(2)})`;
      for (let dy = 0; dy < ow.h; dy++) {
        const py = ow.y + dy;
        for (let dx = 0; dx < ow.w; dx++) {
          const px = ow.x + dx;
          if (maskAt(winMask, px, py) >= 128) {
            ctx.fillRect(px, py, 1, 1);
          }
        }
      }
      // Faint Bayer-dithered amber halo softly spilling onto snow/air outside
      const rx = Math.max(4, Math.round(ow.w * 1.4 + 2.5));
      const ry = Math.max(4, Math.round(ow.h * 1.4 + 2.5));
      drawDitherGlow(
        ow.x + ow.w * 0.5,
        ow.y + ow.h * 0.5,
        rx,
        ry,
        [255, 192, 102],
        0.08 + clamped * 0.11,
        2.1,
        ctx,
        1,
        winMask
      );
    }
  }

  function drawStreetlamp(api, t) {
    if (!S.streetlamp) return;
    const { ctx, fbm, drawDitherCone, drawDitherGlow } = api;
    const lx = S.streetlamp[0];
    const ly = S.streetlamp[1];
    const winMask = S.winMask;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.72 + 0.4);
    const flicker = fbm(t * 1.5, 421, 2);
    const strength = api.clamp(0.84 + pulse * 0.16 + (flicker - 0.5) * 0.14, 0.72, 1.08);
    const coneLen = api.isPortrait ? 52 : 60;

    // Soft downward cone strictly masked to glass panes
    drawDitherCone(lx, ly + 1, Math.PI * 0.5, 0.52, coneLen, [255, 188, 96], 0.15 * strength, ctx, winMask, 1);
    // Outer warm atmospheric amber pool
    drawDitherGlow(lx, ly + 1, 34, 30, [255, 190, 98], 0.20 * strength, 2.0, ctx, 1, winMask);
    // Mid bright halo around lantern glass (keeps painted ironwork crisp)
    drawDitherGlow(lx, ly, 15, 14, [255, 214, 134], 0.24 * strength, 1.7, ctx, 1, winMask);
    // Warm crisp core
    drawDitherGlow(lx, ly, 4, 4, [255, 238, 192], 0.36 * strength, 1.45, ctx, 1, winMask);
  }

  function drawCandle(api, t) {
    if (!S.candle) return;
    const { ctx, pix, fbm, drawDitherGlow } = api;
    const cx = Math.round(S.candle[0]);
    const cy = Math.round(S.candle[1]);

    const w1 = Math.sin(t * 6.4) * 0.32 + Math.sin(t * 11.7 + 1.3) * 0.18;
    const n1 = (fbm(t * 2.5, 71, 2) - 0.5) * 0.72;
    const flick = api.clamp(0.62 + w1 * 0.55 + n1, 0.25, 1.0);
    const swayRaw = (fbm(t * 2.0, 17, 2) - 0.5) * 1.45 + Math.sin(t * 4.3 + 0.8) * 0.35;
    const swayTip = swayRaw > 0.38 ? 1 : swayRaw < -0.38 ? -1 : 0;
    const swayMid = swayRaw > 0.65 ? 1 : swayRaw < -0.65 ? -1 : 0;

    // Warm indoor Bayer-dithered bounce across sill, holder & nearby glass rim (unmasked!)
    drawDitherGlow(cx, cy + 4, 30, 12, [255, 158, 66], 0.10 + flick * 0.04, 2.15, ctx, 1, null);
    drawDitherGlow(cx, cy - 1, 24, 20, [255, 178, 86], 0.12 + flick * 0.05, 2.0, ctx, 1, null);
    drawDitherGlow(cx, cy, 11, 12, [255, 210, 124], 0.24 + flick * 0.09, 1.7, ctx, 1, null);
    drawDitherGlow(cx, cy, 4, 5, [255, 238, 184], 0.36 + flick * 0.10, 1.4, ctx, 1, null);

    // Compact 3-4 px flickering tear-drop pixel flame
    pix(cx, cy + 1, "#d87020");
    if (flick > 0.48) {
      pix(cx - 1, cy, "rgba(238,132,36,0.78)");
      pix(cx + 1, cy, "rgba(238,132,36,0.78)");
    } else {
      pix(cx + (swayTip || 1), cy, "rgba(232,120,30,0.62)");
    }
    pix(cx, cy, "#fff6d4");
    pix(cx + swayMid, cy - 1, flick > 0.52 ? "#ffdb70" : "#f6ad3b");
    pix(cx + swayTip, cy - 2, flick > 0.65 ? "#f59d32" : "rgba(234,122,32,0.85)");
    if (flick > 0.78) {
      pix(cx + swayTip, cy - 3, "rgba(242,128,36,0.68)");
    }
  }

  function drawFairyBulbs(api, t) {
    const { ctx, pix, drawDitherGlow } = api;
    for (let i = 0; i < S.fairyBulbs.length; i++) {
      const b = S.fairyBulbs[i];
      const wave = 0.5 + 0.5 * Math.sin(t * b.speed + b.phase);
      const glow = 0.35 + wave * 0.65;

      drawDitherGlow(b.x, b.y, 7, 7, b.tint, 0.11 + glow * 0.15, 1.9, ctx, 1, null);
      drawDitherGlow(b.x, b.y, 3, 3, [255, 236, 192], 0.20 + glow * 0.22, 1.45, ctx, 1, null);

      pix(
        b.x,
        b.y,
        glow > 0.72 ? "#fff4d6" : glow > 0.45 ? "#ffdf9e" : "#e5b870"
      );
      if (glow > 0.80) {
        const arm = `rgba(${b.tint[0]},${b.tint[1]},${b.tint[2]},0.30)`;
        pix(b.x - 1, b.y, arm);
        pix(b.x + 1, b.y, arm);
        pix(b.x, b.y - 1, arm);
        pix(b.x, b.y + 1, arm);
      }
    }
  }

  function drawCatLife(api, t) {
    if (!S.catMeta) return;
    const { pix } = api;
    // Ultra-gentle sleeping breath (~4.7s cycle)
    const breath = Math.pow(0.5 + 0.5 * Math.sin(t * 1.33 + 0.6), 1.6);
    if (breath > 0.52) {
      const a = (breath - 0.52) * 0.36;
      const col = `rgba(255,212,152,${a.toFixed(2)})`;
      for (let i = 0; i < S.catMeta.breath.length; i++) {
        const pt = S.catMeta.breath[i];
        pix(pt[0], pt[1], col);
      }
    }
    // Very rare, subtle 1px ear/shoulder warmth twitch (~every 14.5s for 0.65s)
    const cycle = t % 14.5;
    if (cycle > 9.4 && cycle < 10.05) {
      const tw = Math.sin(((cycle - 9.4) / 0.65) * Math.PI);
      const pt = S.catMeta.twitch;
      pix(pt[0], pt[1], `rgba(255,222,170,${(tw * 0.24).toFixed(2)})`);
    }
  }

  function frame(api, t, dt) {
    const { ctx, W, H, drawLayer, drawStars, updateMeteors, drawSnow, drawSmoke } = api;
    if (!S) init(api);

    // Clear cleanly to pure black base
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);

    // ------------------------------------------------------------
    // PLANE 1: Strict outside night sky (masked to window_mask)
    // ------------------------------------------------------------
    drawLayer("outside_sky");
    drawStars(S.stars, t, ctx, S.winMask, S.starPalette);
    drawClouds(api, t);

    // Rare crisp shooting star strictly in upper glass sky
    const meteorMaxY = Math.round(S.glassBox[1] + (S.glassBox[3] - S.glassBox[1]) * 0.58);
    updateMeteors(S.meteors, t, dt, {
      maxY: meteorMaxY,
      mask: S.winMask,
      minWait: 9,
      maxWait: 20,
    });
    // Ensure newly spawned meteor actually traverses the visible glass pane (especially portrait!)
    if (S.meteors.active && S.meteors.active !== S.meteors.lastRef) {
      const m = S.meteors.active;
      const gw = Math.max(20, S.glassBox[2] - S.glassBox[0]);
      const gh = Math.max(20, meteorMaxY - S.glassBox[1]);
      if (m.y < S.glassBox[1] + 2 || m.y > meteorMaxY - 8) {
        m.y = S.glassBox[1] + 4 + S.meteors.r() * Math.max(4, gh * 0.48);
      }
      if (m.x < S.glassBox[0] + 2 || m.x > S.glassBox[2] - 2) {
        m.x = S.glassBox[0] + gw * (0.18 + S.meteors.r() * 0.64);
      }
      S.meteors.lastRef = m;
    } else if (!S.meteors.active) {
      S.meteors.lastRef = null;
    }

    // ------------------------------------------------------------
    // PLANE 2: Outside village, warm windows, streetlamp & snow
    // ------------------------------------------------------------
    drawLayer("outside_village");
    drawOutsideWindows(api, t);
    drawStreetlamp(api, t);

    // Crisp 3-layer pixel snowfall strictly BEHIND the glass panes
    drawSnow(S.snow, t, dt, {
      mask: S.winMask,
      windScale: 0.42,
      color: [222, 236, 255],
      warmLights: S.snowWarmLights,
    });

    // ------------------------------------------------------------
    // PLANE 3: Cozy foreground room (ALWAYS in front of glass/snow)
    // ------------------------------------------------------------
    drawLayer("room_fg");
    drawFairyBulbs(api, t);
    drawCandle(api, t);

    // Delicate curling pixel steam rising UNMASKED in front of glass & snow
    if (S.steam && S.mugSteam) {
      updateSteam(S.steam, S.mugSteam, t, dt);
      drawSmoke(S.steam.puffs, [220, 228, 240], 0.36, ctx, null);
    }

    // Ultra-subtle sleeping cat breathing warmth & rare twitch
    drawCatLife(api, t);
  }

  window.PIXEL_SCENES[SCENE_ID] = { init, frame };
})();
