window.PIXEL_SCENES = window.PIXEL_SCENES || {};

(() => {
  const BAYER_FLAT = new Float32Array([
     0 / 16,  8 / 16,  2 / 16, 10 / 16,
    12 / 16,  4 / 16, 14 / 16,  6 / 16,
     3 / 16, 11 / 16,  1 / 16,  9 / 16,
    15 / 16,  7 / 16, 13 / 16,  5 / 16,
  ]);

  // Muted serene arctic aurora palette (no neon green/purple)
  const C_TEAL    = [42, 143, 123];
  const C_EMERALD = [77, 187, 160];
  const C_CYAN    = [110, 168, 200];

  // Deep arctic ocean base stops (#061322 at horizon -> #020710 near viewer)
  const OCEAN_STOPS = [
    [6, 19, 34],
    [4, 14, 27],
    [3, 10, 21],
    [2, 7, 16],
  ];

  const BEAM_SPEED = 0.45; // ~13.96s calm sweep cycle
  const SMOKE_COLOR = [170, 186, 208];
  const SNOW_BASE_COLOR = [222, 236, 252];

  // Scene state (preallocated in init)
  let W = 512;
  let H = 288;
  let isPortrait = false;

  let waterY = 196;
  let maskMinY = 196;
  let auroraY0 = 22;
  let auroraY1 = 114;
  let auroraH = 93;
  let beamX = 328;
  let beamY = 98;
  let chimney = null;
  let windows = [];
  let iceFloes = [];

  let seaCenterX = 180;
  let seaWindDir = 1;
  let beamPhaseOffset = -1.25;
  let hasWaterCol = null;
  let waterMask = null;
  let waterAlphaMask = null;
  let shorePixels = [];
  let iceEdgePixels = [];
  let waveCrests = [];

  // Preallocated offscreen canvases & buffers
  let aboveBuf = null;
  let auroraBuf = null;
  let auroraImgData = null;
  let auroraData = null;
  let reflBuf = null;
  let waterGradCanvas = null;

  // Preallocated aurora column arrays
  let aEdge1 = null;
  let aH1 = null;
  let aAmp1 = null;
  let aEdge2 = null;
  let aH2 = null;
  let aAmp2 = null;
  let aEnvX = null;

  // Particles & reused arrays
  let snow = [];
  let meteorState = null;
  let smokePuffs = [];
  let smokeSpawn = 0.25;
  let smokeRng = null;
  let warmLightsBuf = [];

  function parseAnchors(api) {
    const a = api.anchors || {};
    W = api.W;
    H = api.H;
    isPortrait = !!api.isPortrait;

    waterY = Number.isFinite(a.water_y)
      ? api.clamp(Math.round(a.water_y), 40, H - 14)
      : Math.round(H * (isPortrait ? 0.66 : 0.68));

    auroraY0 = Number.isFinite(a.aurora_y0)
      ? api.clamp(Math.round(a.aurora_y0), 4, Math.max(20, waterY - 30))
      : Math.round(H * (isPortrait ? 0.12 : 0.08));

    auroraY1 = Number.isFinite(a.aurora_y1)
      ? api.clamp(Math.round(a.aurora_y1), auroraY0 + 18, Math.max(auroraY0 + 18, waterY - 6))
      : Math.round(H * (isPortrait ? 0.42 : 0.40));

    auroraH = Math.max(18, auroraY1 - auroraY0 + 1);

    if (Array.isArray(a.beam_origin) && a.beam_origin.length >= 2 &&
        Number.isFinite(a.beam_origin[0]) && Number.isFinite(a.beam_origin[1])) {
      beamX = Math.round(api.clamp(a.beam_origin[0], 0, W - 1));
      beamY = Math.round(api.clamp(a.beam_origin[1], 0, H - 1));
    } else {
      beamX = Math.round(W * (isPortrait ? 0.56 : 0.64));
      beamY = Math.round(H * (isPortrait ? 0.44 : 0.34));
    }

    if (Array.isArray(a.cottage_chimney) && a.cottage_chimney.length >= 2 &&
        Number.isFinite(a.cottage_chimney[0]) && Number.isFinite(a.cottage_chimney[1])) {
      const cx = Math.round(a.cottage_chimney[0]);
      const cy = Math.round(a.cottage_chimney[1]);
      chimney = (cx >= 0 && cx < W && cy >= 0 && cy < H) ? [cx, cy] : null;
    } else {
      chimney = null;
    }

    windows = [];
    if (Array.isArray(a.windows)) {
      for (let i = 0; i < a.windows.length; i++) {
        const w = a.windows[i];
        if (Array.isArray(w) && w.length >= 4 &&
            Number.isFinite(w[0]) && Number.isFinite(w[1]) &&
            Number.isFinite(w[2]) && Number.isFinite(w[3]) &&
            w[2] > 0 && w[3] > 0) {
          windows.push([Math.round(w[0]), Math.round(w[1]), Math.round(w[2]), Math.round(w[3])]);
        }
      }
    }

    iceFloes = [];
    if (Array.isArray(a.ice_floes)) {
      for (let i = 0; i < a.ice_floes.length; i++) {
        const fl = a.ice_floes[i];
        if (Array.isArray(fl) && fl.length >= 4 &&
            Number.isFinite(fl[0]) && Number.isFinite(fl[1]) &&
            Number.isFinite(fl[2]) && Number.isFinite(fl[3]) &&
            fl[2] > 0 && fl[3] > 0) {
          iceFloes.push([Math.round(fl[0]), Math.round(fl[1]), Math.round(fl[2]), Math.round(fl[3])]);
        }
      }
    }
  }

  function analyzeWaterMask(api) {
    waterMask = (api.masks && api.masks.water_mask) ? api.masks.water_mask : null;
    waterAlphaMask = (api.alphaMasks && api.alphaMasks.water_mask) ? api.alphaMasks.water_mask : null;
    hasWaterCol = new Uint8Array(W);
    shorePixels = [];
    iceEdgePixels = [];
    maskMinY = waterY;

    const visited = new Uint8Array(W * H);
    const r = api.rng(313);

    if (waterMask) {
      let cliffAlpha = null;
      if (api.layers && api.layers.cliff) {
        const tmp = api.createOffscreen(W, H);
        tmp.ctx.drawImage(api.layers.cliff, 0, 0, W, H);
        const cd = tmp.ctx.getImageData(0, 0, W, H).data;
        cliffAlpha = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) cliffAlpha[i] = cd[i * 4 + 3];
      }

      let sumX = 0;
      let count = 0;
      let foundMinY = waterY;

      const scanStartY = Math.max(0, waterY - 12);
      for (let y = scanStartY; y < H; y++) {
        const rowOff = y * W;
        for (let x = 0; x < W; x++) {
          if (waterMask[rowOff + x] >= 128) {
            if (y < foundMinY) foundMinY = y;
            hasWaterCol[x] = 1;
            sumX += x;
            count++;

            // Only place shoreline foam against actual cliff rock / ice floes (not open sky horizon)
            let hitUp = false;
            let hitUp2 = false;
            let hitSide = false;
            if (cliffAlpha) {
              hitUp = y > 0 && waterMask[rowOff - W + x] < 128 && cliffAlpha[rowOff - W + x] >= 128;
              hitUp2 = y > 1 && waterMask[rowOff - W * 2 + x] < 128 && cliffAlpha[rowOff - W * 2 + x] >= 128;
              const hitL = x > 0 && waterMask[rowOff + x - 1] < 128 && cliffAlpha[rowOff + x - 1] >= 128;
              const hitR = x < W - 1 && waterMask[rowOff + x + 1] < 128 && cliffAlpha[rowOff + x + 1] >= 128;
              hitSide = hitL || hitR;
            } else {
              hitUp = y > waterY + 2 && waterMask[rowOff - W + x] < 128;
              hitUp2 = y > waterY + 3 && waterMask[rowOff - W * 2 + x] < 128;
              const hitL = x > 0 && y > waterY + 1 && waterMask[rowOff + x - 1] < 128;
              const hitR = x < W - 1 && y > waterY + 1 && waterMask[rowOff + x + 1] < 128;
              hitSide = hitL || hitR;
            }

            if ((hitUp || hitSide) && y >= waterY - 10) {
              visited[rowOff + x] = 1;
              shorePixels.push({
                x,
                y,
                phase: r() * Math.PI * 2,
                speed: 0.9 + r() * 0.6,
                edge: hitUp ? 1.0 : 0.72,
              });
            } else if (hitUp2 && y >= waterY - 10 && r() < 0.45) {
              visited[rowOff + x] = 1;
              shorePixels.push({
                x,
                y,
                phase: r() * Math.PI * 2,
                speed: 0.8 + r() * 0.5,
                edge: 0.48,
              });
            }
          }
        }
      }
      maskMinY = foundMinY;
      seaCenterX = count > 0 ? sumX / count : Math.round(W * 0.35);
    } else {
      hasWaterCol.fill(1);
      seaCenterX = beamX > W * 0.5 ? W * 0.32 : W * 0.68;
      // Fallback shoreline foam right along water_y
      for (let x = 0; x < W; x++) {
        if (r() < 0.7) {
          shorePixels.push({
            x,
            y: waterY,
            phase: r() * Math.PI * 2,
            speed: 0.9 + r() * 0.5,
            edge: 0.85,
          });
        }
      }
    }

    // Subtle waterline foam along bottom edges of anchored ice floes
    for (let i = 0; i < iceFloes.length; i++) {
      const fl = iceFloes[i];
      const fx0 = Math.max(0, fl[0] - 1);
      const fx1 = Math.min(W - 1, fl[0] + fl[2]);
      const fy = Math.min(H - 1, Math.max(maskMinY, fl[1] + fl[3]));
      for (let x = fx0; x <= fx1; x++) {
        const idx = fy * W + x;
        if (visited[idx]) continue;
        if (waterMask && waterMask[idx] < 128) continue;
        visited[idx] = 1;
        iceEdgePixels.push({
          x,
          y: fy,
          phase: r() * Math.PI * 2,
          speed: 0.75 + r() * 0.5,
        });
      }
    }

    // Orient sea breeze gently blowing off the sea toward land, and start beam over open sea at t=0
    const seaOnLeft = seaCenterX < beamX;
    seaWindDir = seaOnLeft ? 1 : -1;
    beamPhaseOffset = seaOnLeft ? -1.25 : 1.25;
  }

  function buildOceanBase(api) {
    const oc = api.createOffscreen(W, H);
    const g = oc.ctx;
    const id = g.createImageData(W, H);
    const d = id.data;
    const startY = Math.max(0, maskMinY);
    const span = Math.max(1, H - startY);
    const maxSeg = OCEAN_STOPS.length - 1;

    for (let y = startY; y < H; y++) {
      const frac = api.clamp((y - startY) / span, 0, 1);
      const scaled = frac * maxSeg;
      const idx0 = Math.min(maxSeg, scaled | 0);
      const idx1 = Math.min(maxSeg, idx0 + 1);
      const localT = scaled - idx0;
      const c0 = OCEAN_STOPS[idx0];
      const c1 = OCEAN_STOPS[idx1];
      const by = (y & 3) << 2;
      const rowOff = y * W;

      for (let x = 0; x < W; x++) {
        const pick = localT > BAYER_FLAT[by | (x & 3)] ? c1 : c0;
        const p = (rowOff + x) * 4;
        d[p] = pick[0];
        d[p + 1] = pick[1];
        d[p + 2] = pick[2];
        d[p + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    waterGradCanvas = oc.canvas;
  }

  function buildWaveCrests(api) {
    const r = api.rng(701);
    waveCrests = [];
    const depth = Math.max(1, H - waterY);
    const count = isPortrait ? 58 : 68;
    for (let i = 0; i < count; i++) {
      // Skew slightly toward horizon for calm perspective spacing
      const frac = Math.pow(r(), 0.78);
      const y = Math.min(H - 2, waterY + 2 + Math.floor(frac * (depth - 3)));
      const len = Math.max(3, Math.round(api.lerp(4, 15, frac) * (0.7 + r() * 0.6)));
      waveCrests.push({
        x: r() * W,
        y,
        len,
        speed: api.lerp(1.4, 5.2, frac) * (r() < 0.75 ? seaWindDir : -seaWindDir),
        phase: r() * Math.PI * 2,
        freq: 0.45 + r() * 0.75,
        alpha: api.lerp(0.14, 0.30, 1 - frac * 0.45),
      });
    }
  }

  function updateSmoke(api, t, dt, wind) {
    if (!chimney) return;
    if (dt > 0) {
      smokeSpawn -= dt;
      if (smokeSpawn <= 0) {
        if (smokePuffs.length < 18) {
          smokePuffs.push({
            x: chimney[0] + (smokeRng() - 0.5) * 1.0,
            y: chimney[1] - 1,
            vy: -api.lerp(7.0, 10.5, smokeRng()),
            r0: 1.0 + smokeRng() * 0.5,
            r1: 3.4 + smokeRng() * 1.4,
            age: 0,
            maxAge: api.lerp(4.6, 6.8, smokeRng()),
            phase: smokeRng() * Math.PI * 2,
          });
        }
        smokeSpawn = api.lerp(0.54, 0.86, smokeRng());
      }

      const breeze = wind * 0.32 + seaWindDir * 4.8;
      for (let i = smokePuffs.length - 1; i >= 0; i--) {
        const p = smokePuffs[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          smokePuffs.splice(i, 1);
          continue;
        }
        const u = p.age / p.maxAge;
        p.x += (breeze * (0.35 + u * 0.85) + Math.sin(t * 0.9 + p.phase) * 2.8) * dt;
        p.y += p.vy * (1.0 - u * 0.32) * dt;
      }
    }
  }

  function init(api) {
    parseAnchors(api);
    analyzeWaterMask(api);
    buildOceanBase(api);
    buildWaveCrests(api);

    aboveBuf = api.createOffscreen(W, H);
    auroraBuf = api.createOffscreen(W, auroraH);
    auroraImgData = auroraBuf.ctx.createImageData(W, auroraH);
    auroraData = auroraImgData.data;
    reflBuf = api.createOffscreen(W, H);

    aEdge1 = new Float32Array(W);
    aH1    = new Float32Array(W);
    aAmp1  = new Float32Array(W);
    aEdge2 = new Float32Array(W);
    aH2    = new Float32Array(W);
    aAmp2  = new Float32Array(W);
    aEnvX  = new Float32Array(W);

    for (let x = 0; x < W; x++) {
      const nx = x / Math.max(1, W - 1);
      const edgeL = Math.min(1, nx / 0.08);
      const edgeR = Math.min(1, (1 - nx) / 0.08);
      const e = Math.min(edgeL, edgeR);
      aEnvX[x] = e * e * (3 - 2 * e);
    }

    // 3-layer calm coastal snowfall
    const flakeCount = isPortrait ? 172 : 196;
    snow = api.makeSnow(flakeCount, 409);
    const fixRng = api.rng(419);
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      // Guard against missing 3rd arg in helper lerp(a, b) -> NaN amp
      if (!Number.isFinite(f.amp)) {
        f.amp = f.layer === 0
          ? api.lerp(1.5, 4.0, fixRng())
          : f.layer === 1
            ? api.lerp(3.0, 6.8, fixRng())
            : api.lerp(4.0, 8.5, fixRng());
      }
      if (!Number.isFinite(f.x)) f.x = fixRng() * W;
      if (!Number.isFinite(f.y)) f.y = fixRng() * H;
    }

    meteorState = api.makeMeteorState(811);
    smokeRng = api.rng(907);
    smokePuffs = [];
    smokeSpawn = 0.2;
    warmLightsBuf = [];

    // Pre-warm chimney smoke so even t = 0 shows a cozy drifting curl
    if (chimney) {
      let wt = 0;
      for (let i = 0; i < 36; i++) {
        wt += 0.22;
        updateSmoke(api, wt, 0.22, api.windAt(wt) * 0.65);
      }
    }
  }

  function renderAurora(api, t) {
    const d = auroraData;
    const h = auroraH;
    const invW = 1 / Math.max(1, W);
    const base1 = h * 0.74;
    const base2 = h * 0.50;

    // Clear alpha only (fast)
    for (let i = 3; i < d.length; i += 4) d[i] = 0;

    // Precompute both ribbon curtains per integer column x
    for (let x = 0; x < W; x++) {
      const nx = x * invW;
      const env = aEnvX[x];

      // Ribbon 1: front emerald -> teal -> soft cyan curtain
      aEdge1[x] = base1
        + Math.sin(nx * 5.2 + t * 0.14) * (h * 0.14)
        + Math.sin(nx * 11.4 - t * 0.09 + 1.1) * (h * 0.065)
        + Math.cos(nx * 2.7 + t * 0.05) * (h * 0.045);
      aH1[x] = h * (0.44 + 0.14 * Math.sin(nx * 4.3 - t * 0.11 + 0.8) + 0.07 * Math.sin(nx * 9.7 + t * 0.18));
      const ray1 = 0.48
        + 0.34 * api.fbm(x * 0.055 + t * 0.12, 17, 2)
        + 0.24 * Math.sin(x * 0.18 - t * 0.26 + Math.sin(nx * 6.0 + t * 0.10) * 1.3);
      const breath1 = 0.76 + 0.18 * Math.sin(t * 0.20 + nx * 2.3) + 0.06 * Math.cos(t * 0.41 - 0.5);
      aAmp1[x] = api.clamp(ray1 * breath1 * env, 0, 1.0);

      // Ribbon 2: calmer upper back veil weaving across Ribbon 1
      aEdge2[x] = base2
        + Math.sin(nx * 4.1 - t * 0.09 + 2.3) * (h * 0.14)
        + Math.cos(nx * 8.6 + t * 0.06) * (h * 0.06);
      aH2[x] = h * (0.40 + 0.13 * Math.cos(nx * 3.8 + t * 0.08 + 0.4));
      const ray2 = 0.42
        + 0.32 * api.fbm(x * 0.048 - t * 0.09, 53, 2)
        + 0.22 * Math.sin(x * 0.14 + t * 0.19 + 0.7);
      const breath2 = 0.70 + 0.20 * Math.cos(t * 0.16 - nx * 2.0);
      aAmp2[x] = api.clamp(ray2 * breath2 * env, 0, 1.0);
    }

    const fadeMargin = Math.min(8, Math.floor(h * 0.16));
    for (let ly = 0; ly < h; ly++) {
      let envY = 1.0;
      if (ly < fadeMargin) envY = ly / fadeMargin;
      else if (ly > h - 1 - fadeMargin) envY = (h - 1 - ly) / fadeMargin;
      if (envY <= 0.01) continue;

      const worldY = auroraY0 + ly;
      const by = (worldY & 3) << 2;
      const rowOff = ly * W * 4;

      for (let x = 0; x < W; x++) {
        let v1 = 0;
        let u1 = 0;
        const d1 = aEdge1[x] - ly;
        const h1 = aH1[x];
        if (d1 >= -2 && d1 <= h1) {
          u1 = d1 <= 0 ? 0 : d1 / h1;
          const rim = d1 < 0 ? 1.0 + d1 * 0.5 : Math.pow(1.0 - u1, 1.48);
          v1 = rim * aAmp1[x] * 0.68 * envY;
        }

        let v2 = 0;
        let u2 = 0;
        const d2 = aEdge2[x] - ly;
        const h2 = aH2[x];
        if (d2 >= -2 && d2 <= h2) {
          u2 = d2 <= 0 ? 0 : d2 / h2;
          const rim = d2 < 0 ? 1.0 + d2 * 0.5 : Math.pow(1.0 - u2, 1.55);
          v2 = rim * aAmp2[x] * 0.46 * envY;
        }

        const total = v1 + v2 * 0.75;
        if (total <= 0.02) continue;

        const bv = BAYER_FLAT[by | (x & 3)];
        const val = total > 0.74 ? 0.74 : total;
        if (val <= bv) continue;

        let col;
        let alpha;
        const jitter = (bv - 0.5) * 0.18;
        if (v1 >= v2) {
          const tc = u1 + jitter;
          if (tc < 0.28) {
            col = C_EMERALD;
            alpha = 112;
          } else if (tc < 0.64) {
            col = C_TEAL;
            alpha = 92;
          } else {
            col = C_CYAN;
            alpha = 68;
          }
        } else {
          const tc = u2 + jitter;
          if (tc < 0.44) {
            col = C_TEAL;
            alpha = 84;
          } else {
            col = C_CYAN;
            alpha = 62;
          }
        }

        const p = rowOff + x * 4;
        d[p] = col[0];
        d[p + 1] = col[1];
        d[p + 2] = col[2];
        d[p + 3] = alpha;
      }
    }

    auroraBuf.ctx.putImageData(auroraImgData, 0, 0);
  }

  function computeBeamState(api, t) {
    const phi = t * BEAM_SPEED + beamPhaseOffset;
    const hx = Math.sin(phi); // -1 left, +1 right, 0 front/back
    const hz = Math.cos(phi); // +1 toward viewer, -1 behind tower
    const absX = Math.abs(hx);

    const tilt = 0.055 + 0.042 * Math.max(0, hz);
    const angle = hx >= 0 ? tilt : Math.PI - tilt;
    const halfSpread = api.lerp(0.20, 0.125, absX);
    const length = W * api.lerp(0.14, isPortrait ? 0.90 : 0.76, absX);

    const sideVis = Math.pow(absX, 0.78);
    const depthFade = hz >= 0 ? api.lerp(0.54, 0.42, hz) : api.lerp(0.54, 0.20, -hz);
    const sideAlpha = sideVis * depthFade;

    // Brief calm bright lantern flare when rotating toward the viewer
    const frontFlare = Math.pow(Math.max(0, hz), 4.2);
    const corePulse = 0.78 + 0.14 * Math.sin(t * 2.2) + 0.08 * Math.sin(t * 4.7);

    return {
      phi,
      hx,
      hz,
      absX,
      angle,
      halfSpread,
      length,
      sideAlpha,
      frontFlare,
      corePulse,
      cosA: Math.cos(angle),
      sinA: Math.sin(angle),
      tanHalf: Math.tan(halfSpread),
    };
  }

  function renderReflections(api, t, beam) {
    const rc = reflBuf.ctx;
    const aboveCanvas = aboveBuf.canvas;
    const depth = Math.max(1, H - waterY);
    const vScale = api.clamp((waterY / depth) * 0.96, 1.0, 2.2);

    rc.globalCompositeOperation = "source-over";
    rc.globalAlpha = 1;
    const clearY = Math.max(0, maskMinY);
    rc.clearRect(0, clearY, W, H - clearY);
    rc.drawImage(waterGradCanvas, 0, 0);

    // Flip & dual-sine ripple sky + aurora + stars across waterY..H
    for (let y = waterY; y < H; y++) {
      const dy = y - waterY;
      const sy = waterY - 1 - Math.floor(dy * vScale);
      if (sy < 0) break;
      const frac = dy / depth;
      const amp = 0.9 + frac * 3.6;
      const shift = Math.round(
        Math.sin(dy * 0.44 - t * 1.85 + frac * 2.2) * amp +
        Math.cos(dy * 1.09 + t * 1.15) * (0.5 + frac * 0.85)
      );
      rc.globalAlpha = api.clamp(0.56 * (1.0 - frac * 0.46), 0.18, 0.62);
      rc.drawImage(aboveCanvas, 0, sy, W, 1, shift, y, W, 1);
      // Clamp outer 1..4px edge columns so wave displacement leaves no dark seam
      if (shift > 0) {
        rc.drawImage(aboveCanvas, 0, sy, 1, 1, 0, y, shift, 1);
      } else if (shift < 0) {
        rc.drawImage(aboveCanvas, W - 1, sy, 1, 1, W + shift, y, -shift, 1);
      }
      // Subtle scanline darkening troughs
      if (((Math.floor(dy * 0.65 - t * 1.9)) & 3) === 0) {
        rc.globalAlpha = 0.20;
        rc.fillStyle = "#020710";
        rc.fillRect(0, y, W, 1);
      }
    }
    rc.globalAlpha = 1;

    // Subtle moving horizontal pale-slate wave crests
    for (let i = 0; i < waveCrests.length; i++) {
      const wc = waveCrests[i];
      const wx = ((wc.x + t * wc.speed) % (W + wc.len) + (W + wc.len)) % (W + wc.len) - wc.len;
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * wc.freq + wc.phase));
      const a = wc.alpha * pulse;
      if (a < 0.06) continue;
      rc.fillStyle = `rgba(138,170,196,${a.toFixed(2)})`;
      rc.fillRect(Math.round(wx), wc.y, wc.len, 1);
    }

    // Flickering golden reflection streaks when lighthouse beam sweeps across sea direction
    const sweepPower = beam.sideAlpha * (beam.hz >= -0.3 ? 1.0 : 0.45);
    if (sweepPower > 0.06) {
      const dirX = beam.hx >= 0 ? 1 : -1;
      const reach = Math.max(40, Math.round(W * api.lerp(0.22, 0.72, beam.absX)));
      const streakStep = 2;
      for (let y = waterY + 1; y < H; y += streakStep) {
        const dy = y - waterY;
        const frac = dy / depth;
        // Perspective fan: reflections appear gently offset outward along beam side
        const centerX = beamX + dirX * (8 + reach * (0.16 + 0.42 * frac));
        const spread = 14 + reach * (0.28 + 0.24 * frac);
        const waveMod = 0.5 + 0.5 * Math.sin(dy * 0.72 - t * 2.9 + Math.cos(dy * 0.25 + t));
        if (waveMod < 0.34) continue;

        const rowAlpha = sweepPower * (1.0 - frac * 0.36) * (0.35 + 0.65 * waveMod);
        const xMin = Math.max(0, Math.floor(centerX - spread));
        const xMax = Math.min(W - 1, Math.ceil(centerX + spread));

        for (let x = xMin; x <= xMax; x += 4) {
          if ((x - beamX) * dirX <= 2) continue;
          if (!hasWaterCol[x]) continue;
          const distNorm = Math.abs(x - centerX) / spread;
          if (distNorm >= 1) continue;
          const flick = api.fbm(x * 0.09 + dy * 0.22 + t * 1.4, 29, 2);
          const val = (1 - distNorm * distNorm) * rowAlpha * (0.45 + 0.75 * flick);
          if (val < 0.14) continue;
          const segLen = Math.min(xMax - x + 1, 2 + ((val * 7) | 0));
          const col = val > 0.36 ? "255,224,154" : "228,180,104";
          const a = Math.min(0.62, val * 1.15);
          rc.fillStyle = `rgba(${col},${a.toFixed(2)})`;
          rc.fillRect(x, y, segLen, 1);
        }
      }
    }

    // Brief calm golden vertical shimmer directly beneath lantern when beam faces viewer
    if (beam.frontFlare > 0.06) {
      const flareP = beam.frontFlare;
      for (let y = waterY + 1; y < H; y += 2) {
        const dy = y - waterY;
        const frac = dy / depth;
        const halfW = Math.round(4 + frac * 18);
        const wave = 0.5 + 0.5 * Math.sin(dy * 0.85 - t * 3.4);
        if (wave < 0.28) continue;
        const segW = Math.max(2, Math.round(halfW * (0.55 + 0.9 * wave)));
        const sx = Math.round(beamX - segW * 0.5 + Math.sin(dy * 0.5 + t * 2.1) * (1.2 + frac * 2.0));
        const a = api.clamp(flareP * (1 - frac * 0.48) * wave * 0.62, 0, 0.68);
        if (a < 0.08) continue;
        rc.fillStyle = wave > 0.72
          ? `rgba(255,236,184,${a.toFixed(2)})`
          : `rgba(242,196,118,${a.toFixed(2)})`;
        rc.fillRect(sx, y, segW, 1);
      }
    }

    // Clip reflections strictly inside sea water mask so nothing leaks onto cliff or ice floes
    if (waterAlphaMask) {
      rc.globalCompositeOperation = "destination-in";
      rc.globalAlpha = 1;
      rc.drawImage(waterAlphaMask, 0, 0, W, H);
      rc.globalCompositeOperation = "source-over";
    }
  }

  function drawShoreFoam(api, t) {
    const ctx = api.ctx;
    for (let i = 0; i < shorePixels.length; i++) {
      const p = shorePixels[i];
      const wave = 0.5 + 0.5 * Math.sin(t * p.speed + p.x * 0.17 + p.phase);
      const pulse = Math.pow(wave, 2.2) * p.edge;
      if (pulse < 0.22) continue;
      const a = Math.min(0.56, pulse * 0.62);
      ctx.fillStyle = pulse > 0.62
        ? `rgba(220,236,248,${a.toFixed(2)})`
        : `rgba(176,208,228,${a.toFixed(2)})`;
      ctx.fillRect(p.x, p.y, 1, 1);
    }

    for (let i = 0; i < iceEdgePixels.length; i++) {
      const p = iceEdgePixels[i];
      const wave = 0.5 + 0.5 * Math.sin(t * p.speed + p.x * 0.23 + p.phase);
      const pulse = Math.pow(wave, 2.4);
      if (pulse < 0.28) continue;
      const a = Math.min(0.46, pulse * 0.50);
      ctx.fillStyle = `rgba(196,222,240,${a.toFixed(2)})`;
      ctx.fillRect(p.x, p.y, 1, 1);
    }
  }

  function drawWindowGlows(api, t) {
    const ctx = api.ctx;
    warmLightsBuf.length = 0;

    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      const x = w[0], y = w[1], ww = w[2], wh = w[3];
      const fl = 0.84 + 0.10 * Math.sin(t * 2.1 + i * 1.9) + 0.06 * Math.sin(t * 5.3 + i * 3.7);
      const cx = x + ww * 0.5;
      const cy = y + wh * 0.5;

      // Subtle hearth pulse over painted window glass
      ctx.fillStyle = `rgba(255,204,116,${(0.16 * fl).toFixed(2)})`;
      ctx.fillRect(x, y, ww, wh);

      // Soft pixel-dithered amber aura tightly hugging the window
      const rx = Math.max(4, Math.round(ww * 1.15 + 3));
      const ry = Math.max(4, Math.round(wh * 1.10 + 3));
      api.drawDitherGlow(cx, cy, rx, ry, [255, 192, 98], 0.20 * fl, 2.2, ctx, 1);

      warmLightsBuf.push({
        x: cx,
        y: cy,
        r: Math.max(12, Math.max(ww, wh) * 3.2),
        rgb: [255, 208, 128],
        mix: 0.72 * fl,
      });
    }
  }

  function drawBeamAndLantern(api, beam) {
    const ctx = api.ctx;

    // 1. Sweeping delicate Bayer-dithered lighthouse beam cone (step=1, soft translucent light)
    if (beam.sideAlpha > 0.04) {
      // Wide outer warm-amber atmospheric scatter
      api.drawDitherCone(
        beamX, beamY, beam.angle, beam.halfSpread, beam.length,
        [232, 196, 128], beam.sideAlpha * 0.34, ctx, null, 1
      );
      // Crisp 1px pale-gold inner beam core near the lantern
      api.drawDitherCone(
        beamX, beamY, beam.angle, beam.halfSpread * 0.46, Math.max(24, beam.length * 0.42),
        [255, 240, 196], beam.sideAlpha * 0.48, ctx, null, 1
      );
    }

    // 2. Soft pulsing lantern room halo (grows warmly during viewer-facing flare)
    const flare = beam.frontFlare;
    const haloR = Math.round(9 + flare * 20 + beam.corePulse * 2);
    api.drawDitherGlow(
      beamX, beamY, haloR, haloR,
      [255, 214, 134], api.clamp(0.24 * beam.corePulse + flare * 0.38, 0.14, 0.66),
      2.0, ctx, 1
    );

    if (flare > 0.10) {
      const innerR = Math.round(4 + flare * 9);
      api.drawDitherGlow(
        beamX, beamY, innerR, innerR,
        [255, 242, 204], api.clamp(flare * 0.62, 0, 0.72),
        1.5, ctx, 1
      );
      // Crisp pixel starburst cross arms at peak Fresnel flare
      const arm = Math.round(3 + flare * 10);
      for (let s = 1; s <= arm; s++) {
        const a = flare * (1 - s / (arm + 1)) * 0.78;
        if (a < 0.08) continue;
        ctx.fillStyle = `rgba(255,244,210,${a.toFixed(2)})`;
        ctx.fillRect(beamX - s, beamY, 1, 1);
        ctx.fillRect(beamX + s, beamY, 1, 1);
        ctx.fillRect(beamX, beamY - s, 1, 1);
        ctx.fillRect(beamX, beamY + s, 1, 1);
      }
      const diag = Math.round(flare * 4);
      for (let s = 1; s <= diag; s++) {
        const a = flare * (1 - s / (diag + 1)) * 0.42;
        if (a < 0.08) continue;
        ctx.fillStyle = `rgba(255,232,174,${a.toFixed(2)})`;
        ctx.fillRect(beamX - s, beamY - s, 1, 1);
        ctx.fillRect(beamX + s, beamY - s, 1, 1);
        ctx.fillRect(beamX - s, beamY + s, 1, 1);
        ctx.fillRect(beamX + s, beamY + s, 1, 1);
      }
    }

    // 3. Crisp pinpoint warm lantern core pulsing smoothly at beam_origin
    const coreA = api.clamp(0.76 + 0.16 * beam.corePulse + flare * 0.14, 0.72, 1.0);
    ctx.fillStyle = `rgba(255,222,148,${(coreA * 0.68).toFixed(2)})`;
    ctx.fillRect(beamX - 1, beamY, 3, 1);
    ctx.fillRect(beamX, beamY - 1, 1, 3);
    ctx.fillStyle = `rgba(255,248,224,${coreA.toFixed(2)})`;
    ctx.fillRect(beamX, beamY, 1, 1);
    if (beam.corePulse > 0.85 || flare > 0.25) {
      ctx.fillStyle = `rgba(255,242,198,${(coreA * 0.82).toFixed(2)})`;
      ctx.fillRect(beamX + 1, beamY, 1, 1);
      ctx.fillRect(beamX, beamY + 1, 1, 1);
    }

    // Let snowflakes near lantern catch warm golden light
    warmLightsBuf.push({
      x: beamX,
      y: beamY,
      r: haloR + 10,
      rgb: [255, 224, 152],
      mix: api.clamp(0.72 + flare * 0.25, 0.65, 0.96),
    });
  }

  function drawBeamLitSnow(api, beam) {
    if (beam.sideAlpha <= 0.05) return;
    const ctx = api.ctx;
    const cosA = beam.cosA;
    const sinA = beam.sinA;
    const tanHalf = beam.tanHalf;
    const len = beam.length;
    const vis = beam.sideAlpha;

    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      const ix = Math.round(f.x);
      const iy = Math.round(f.y);
      const dx = ix - beamX;
      const dy = iy - beamY;
      const proj = dx * cosA + dy * sinA;
      if (proj <= 2 || proj >= len) continue;
      const perp = Math.abs(-dx * sinA + dy * cosA);
      const halfW = proj * tanHalf;
      if (perp >= halfW) continue;

      const tCone = Math.pow(1 - perp / halfW, 1.1) * Math.pow(1 - proj / len, 0.85);
      const glow = api.clamp(tCone * vis * 1.65, 0, 1);
      if (glow < 0.08) continue;

      const cr = Math.round(api.lerp(240, 255, glow));
      const cg = Math.round(api.lerp(226, 240, glow));
      const cb = Math.round(api.lerp(176, 198, glow));
      const a = Math.min(0.98, Math.max(f.alpha, 0.52 + glow * 0.46));

      ctx.fillStyle = `rgba(${cr},${cg},${cb},${a.toFixed(2)})`;
      if (f.cross) {
        ctx.fillRect(ix, iy, 1, 1);
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${(a * 0.62).toFixed(2)})`;
        ctx.fillRect(ix - 1, iy, 1, 1);
        ctx.fillRect(ix + 1, iy, 1, 1);
        ctx.fillRect(ix, iy - 1, 1, 1);
        ctx.fillRect(ix, iy + 1, 1, 1);
      } else if (f.layer === 2) {
        ctx.fillRect(ix, iy, 2, 2);
      } else {
        ctx.fillRect(ix, iy, 1, 1);
      }
    }
  }

  function frame(api, t, dt) {
    const ctx = api.ctx;
    const aboveCtx = aboveBuf.ctx;
    const wind = api.windAt(t);
    // Sea breeze gently nudges flakes diagonally off the open water
    const snowWind = wind * 0.68 + seaWindDir * (9.5 + 2.8 * Math.sin(t * 0.19));
    const beam = computeBeamState(api, t);

    // 1. Sky + twinkling stars + serene Bayer-dithered aurora ribbons into aboveBuf
    if (api.layers && api.layers.sky) {
      api.drawLayer("sky", 0, 0, 1, aboveCtx);
    } else {
      aboveCtx.fillStyle = "#02060e";
      aboveCtx.fillRect(0, 0, W, H);
    }
    api.drawStars(api.stars, t, aboveCtx);
    renderAurora(api, t);
    aboveCtx.drawImage(auroraBuf.canvas, 0, auroraY0);

    // 2. True living arctic sea reflections (clipped strictly to water_mask)
    renderReflections(api, t, beam);

    // Composite sky/aurora -> rare shooting star (behind cliff) -> living reflections
    ctx.drawImage(aboveBuf.canvas, 0, 0);
    api.updateMeteors(meteorState, t, dt, { maxY: waterY, minWait: 8, maxWait: 18 });
    ctx.drawImage(reflBuf.canvas, 0, 0);

    // 3. Cliff, lighthouse & cottage -> shoreline foam -> chimney smoke -> flickering windows
    api.drawLayer("cliff", 0, 0, 1, ctx);
    drawShoreFoam(api, t);

    if (chimney) {
      updateSmoke(api, t, dt, wind);
      api.drawSmoke(smokePuffs, SMOKE_COLOR, 0.44, ctx);
    }

    drawWindowGlows(api, t);

    // 4. Slow rotating lighthouse beam & pulsing lantern core
    drawBeamAndLantern(api, beam);

    // 5. Foreground silhouettes -> 3-layer crisp pixel snowfall (beam-lit to warm pale gold)
    api.drawLayer("fg", 0, 0, 1, ctx);
    api.drawSnow(snow, t, dt, {
      wind: snowWind,
      windScale: 1.0,
      color: SNOW_BASE_COLOR,
      warmLights: warmLightsBuf,
    });
    drawBeamLitSnow(api, beam);
  }

  window.PIXEL_SCENES["nordic_lighthouse"] = { init, frame };
})();
