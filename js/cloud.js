(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const ctx = engine.layers.cloud.ctx;
  const surface = document.createElement('canvas');
  const surfaceCtx = surface.getContext('2d');
  const settings = {
    size: 180, opacity: 0.3, perspective: 0.65, noiseScale: 0.55,
    octaves: 5, bump: 0.8, shadow: 0.65, softness: 0.55
  };
  const limits = {
    size: [30, 500], opacity: [0.05, 1], perspective: [0, 1],
    noiseScale: [0.15, 1.5], octaves: [1, 7], bump: [0, 2],
    shadow: [0, 1], softness: [0.1, 1]
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  let strokes = [];
  let current = null;
  let density = new Float32Array(0);
  let committed = new Float32Array(0);
  let gridWidth = 0;
  let gridHeight = 0;
  let scale = 2;
  let dirty = false;
  let previewDirty = false;
  let shadeDirty = null;
  let fullShadePending = true;

  // Gradient Perlin noise with a stable shuffled permutation, then fBm octaves.
  const permutation = (() => {
    const p = Array.from({ length: 256 }, (_, i) => i);
    let seed = 894731;
    for (let i = 255; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor(seed / 4294967296 * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    return [...p, ...p];
  })();
  function perlin(x, y) {
    const ix = Math.floor(x) & 255;
    const iy = Math.floor(y) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const grad = (h, a, b) => ((h & 1) ? -a : a) + ((h & 2) ? -b : b);
    const p = permutation;
    return lerp(
      lerp(grad(p[p[ix] + iy], x, y), grad(p[p[ix + 1] + iy], x - 1, y), fade(x)),
      lerp(grad(p[p[ix] + iy + 1], x, y - 1), grad(p[p[ix + 1] + iy + 1], x - 1, y - 1), fade(x)), fade(y)
    );
  }
  function fbm(x, y, octaves) {
    let sum = 0;
    let amplitude = 1;
    let weight = 0;
    for (let i = 0; i < octaves; i++) {
      sum += perlin(x, y) * amplitude;
      weight += amplitude;
      x = x * 2.03 + 13.7;
      y = y * 2.03 + 8.3;
      amplitude *= 0.5;
    }
    return sum / weight;
  }

  function stamp(x, y, opts, seed) {
    const horizon = engine.groundY;
    const distance = clamp(y / horizon, 0, 1);
    const perspective = lerp(1, 0.23 + 0.77 * Math.pow(1 - distance, 0.65), opts.perspective);
    const rx = opts.size * 0.5 * perspective;
    const ry = rx * lerp(0.82, 0.3, distance * opts.perspective);
    const minX = Math.max(0, Math.floor((x - rx * 1.15) / scale));
    const maxX = Math.min(gridWidth - 1, Math.ceil((x + rx * 1.15) / scale));
    const minY = Math.max(0, Math.floor((y - ry * 1.15) / scale));
    const maxY = Math.min(gridHeight - 1, Math.ceil((y + ry * 1.15) / scale));
    if (!shadeDirty) {
      shadeDirty = { x0: minX, y0: minY, x1: maxX + 1, y1: maxY + 1 };
    } else {
      shadeDirty.x0 = Math.min(shadeDirty.x0, minX);
      shadeDirty.y0 = Math.min(shadeDirty.y0, minY);
      shadeDirty.x1 = Math.max(shadeDirty.x1, maxX + 1);
      shadeDirty.y1 = Math.max(shadeDirty.y1, maxY + 1);
    }
    for (let gy = minY; gy <= maxY; gy++) {
      const py = (gy + 0.5) * scale;
      const ny = (py - y) / ry;
      const horizonFade = clamp((horizon - py) / Math.max(5, ry * 0.25), 0, 1);
      for (let gx = minX; gx <= maxX; gx++) {
        const px = (gx + 0.5) * scale;
        const nx = (px - x) / rx;
        if (nx * nx + ny * ny > 1.3) continue;
        // Use a continuous world-space noise field within each stroke, so its
        // billows join naturally across stamps rather than forming polka dots.
        const frequency = 1 / Math.max(5, opts.size * opts.noiseScale * perspective);
        const n = fbm(px * frequency + seed, py * frequency * 1.25 + seed * 0.37, opts.octaves);
        const shape = 1 - Math.hypot(nx, ny) + n * 0.65;
        const edge = clamp(shape / (0.18 + opts.softness * 0.55), 0, 1);
        const billow = clamp(0.58 + n * 1.3, 0.04, 1.2);
        const amount = edge * edge * (3 - 2 * edge) * billow * opts.opacity * 0.65 * horizonFade;
        const index = gy * gridWidth + gx;
        density[index] = Math.min(12, density[index] + amount);
      }
    }
  }

  function paintStroke(stroke, resume = false) {
    const opts = stroke.settings;
    const points = stroke.points;
    if (!points.length) return;
    const state = resume
      ? (stroke._paint || (stroke._paint = { processed: -1, carry: 0 }))
      : (stroke._paint = { processed: -1, carry: 0 });
    const spacing = Math.max(3, opts.size * 0.1 * lerp(1, 0.3, opts.perspective));
    if (state.processed < 0) {
      const first = points[0];
      stamp(first.x * engine.width, first.y * engine.height, opts, stroke.seed);
      state.processed = 0;
    }
    for (let i = state.processed + 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const ax = a.x * engine.width;
      const ay = a.y * engine.height;
      const bx = b.x * engine.width;
      const by = b.y * engine.height;
      const length = Math.hypot(bx - ax, by - ay);
      if (length <= 0) {
        state.processed = i;
        continue;
      }
      for (let d = spacing - state.carry; d <= length; d += spacing) {
        const t = d / length;
        stamp(lerp(ax, bx, t), lerp(ay, by, t), opts, stroke.seed);
      }
      state.carry = (state.carry + length) % spacing;
      state.processed = i;
    }
  }

  function shade(forceFull = false) {
    if (!gridWidth || !gridHeight) return;
    const full = forceFull || fullShadePending || !shadeDirty;
    let rx0 = 0;
    let ry0 = 0;
    let rx1 = gridWidth;
    let ry1 = gridHeight;
    if (!full) {
      // Neighbour sampling reaches 7 cells upward, so pad the dirty region.
      const margin = 8;
      rx0 = Math.max(0, shadeDirty.x0 - margin);
      ry0 = Math.max(0, shadeDirty.y0 - margin);
      rx1 = Math.min(gridWidth, shadeDirty.x1 + margin);
      ry1 = Math.min(gridHeight, shadeDirty.y1 + margin);
    }
    shadeDirty = null;
    fullShadePending = false;
    if (rx1 <= rx0 || ry1 <= ry0) {
      dirty = false;
      return;
    }

    const sky = engine.getSky();
    const light = engine.getLighting();
    const ambient = engine.parseColor(sky.sky[1]);
    const horizonColor = engine.parseColor(sky.hazeColor);
    const sun = engine.parseColor(sky.lightColor);
    const shadow = engine.parseColor(sky.shadowColor);
    const rw = rx1 - rx0;
    const rh = ry1 - ry0;
    const image = surfaceCtx.createImageData(rw, rh);
    const data = image.data;
    const sample = (x, y) => density[clamp(y, 0, gridHeight - 1) * gridWidth + clamp(x, 0, gridWidth - 1)];
    const sunX = sky.sun.x * engine.width;
    const sunY = sky.sun.y * engine.groundY;
    const worldW = Math.max(1, engine.width);
    const worldH = Math.max(1, engine.groundY);
    const intensity = light.intensity;
    const skyFill = [0, 1, 2].map((channel) =>
      ambient[channel] * (0.18 + intensity * 0.12) + (18 + 35 * intensity));
    for (let y = ry0; y < ry1; y++) {
      const py = (y + 0.5) * scale;
      const depth = clamp(py / engine.groundY, 0, 1);
      const rowOut = (y - ry0) * rw;
      for (let x = rx0; x < rx1; x++) {
        const i = y * gridWidth + x;
        const d = density[i];
        if (d < 0.002) continue;
        const px = (x + 0.5) * scale;
        // The accumulated optical thickness is also a relief height field.
        // Central differences create bump normals for the visible cloud face.
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * settings.bump * 5;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * settings.bump * 5;
        const normalLength = Math.hypot(dx, dy, 1);
        const lx = (sunX - px) / worldW * 2.5;
        const ly = (sunY - py) / worldH * 2.5 - 0.35;
        const lz = 0.65;
        const lightLength = Math.hypot(lx, ly, lz);
        const diffuse = Math.max(0, (-dx * lx - dy * ly + lz) / (normalLength * lightLength));
        const thick = 1 - Math.exp(-d * 0.9);
        // Density above a sample blocks sunlight; lower relief slopes expose
        // the shaded underside, while thin edges retain silver-lined light.
        const above = sample(x, y - 3) + sample(x, y - 7) * 0.55;
        const underside = clamp((above - d * 0.45) * 0.7 + Math.max(0, -dy) * 0.12, 0, 1);
        const transmission = Math.exp(-d * (0.35 + underside) * settings.shadow);
        const sunlit = (0.35 + diffuse * 0.65) * transmission * intensity;
        const darkness = settings.shadow * thick * (0.25 + underside * 0.65);
        const rim = Math.pow(1 - thick, 2) * diffuse * intensity * 0.18;
        const haze = Math.pow(depth, 5) * settings.perspective * 0.55;
        const out = (rowOut + x - rx0) * 4;
        for (let channel = 0; channel < 3; channel++) {
          const direct = sun[channel] * (sunlit * 0.5 + rim);
          const base = (skyFill[channel] + direct + 16 * intensity) * (1 - darkness * 0.55);
          const shaded = lerp(base, shadow[channel] * 1.3, darkness * 0.15);
          data[out + channel] = clamp(lerp(shaded, horizonColor[channel], haze), 0, 255);
        }
        data[out + 3] = Math.round((1 - Math.exp(-d * 1.3)) * 255);
      }
    }
    surfaceCtx.putImageData(image, rx0, ry0);
    const groundHeight = Math.min(engine.height, engine.groundY + 1);
    ctx.clearRect(0, 0, engine.width, groundHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, engine.width, engine.groundY);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(surface, cloudDrift, 0, gridWidth * scale, gridHeight * scale);
    if (cloudDrift > 0) ctx.drawImage(surface, cloudDrift - engine.width, 0, gridWidth * scale, gridHeight * scale);
    if (cloudDrift < 0) ctx.drawImage(surface, cloudDrift + engine.width, 0, gridWidth * scale, gridHeight * scale);
    ctx.restore();
    if (full || cloudDrift !== 0) {
      engine.notifyLayer('cloud');
    } else {
      const wx0 = rx0 * scale;
      const wy0 = ry0 * scale;
      const wx1 = Math.min(engine.width, rx1 * scale);
      const wy1 = Math.min(engine.groundY, ry1 * scale);
      if (wx1 > wx0 && wy1 > wy0) {
        engine.notifyLayer('cloud', { x: wx0, y: wy0, w: wx1 - wx0, h: wy1 - wy0 });
      }
    }
    dirty = false;
  }

  function rebuild() {
    density.fill(0);
    shadeDirty = null;
    fullShadePending = true;
    for (const stroke of strokes) paintStroke(stroke);
    committed.set(density);
    if (current) paintStroke(current);
    previewDirty = false;
    dirty = true;
    shade(true);
  }

  function append(pos) {
    if (!current) return;
    const p = { x: clamp(pos.x, 0, engine.width) / engine.width,
      y: clamp(pos.y, 0, engine.height) / engine.height };
    const last = current.points[current.points.length - 1];
    if (Math.hypot((p.x - last.x) * engine.width, (p.y - last.y) * engine.height) < 2) return;
    current.points.push(p);
    previewDirty = true;
  }

  function finish(pos, event) {
    if (!current) return;
    if (event?.type !== 'pointercancel') {
      if (pos) append(pos);
      paintStroke(current, true);
      strokes.push(current);
      committed.set(density);
      current = null;
      previewDirty = false;
      dirty = true;
      shade();
    } else {
      density.set(committed);
      current = null;
      previewDirty = false;
      dirty = true;
      shade(true);
    }
  }

  let cloudDrift = 0;
  let lastDrift = 0;
  engine.on('skychange', () => {
    dirty = true;
    fullShadePending = true;
    shade(true);
  });
  engine.registerTool('cloud', {
    label: 'Cloud',
    serialize: () => ({ settings: { ...settings }, strokes: JSON.parse(JSON.stringify(strokes)), cloudDrift }),
    restore(data) { Object.assign(settings, data.settings); strokes = data.strokes || []; current = null; cloudDrift = data.cloudDrift || 0; rebuild(); },
    getObjects() {
      return strokes.map((stroke, id) => ({ id, label: 'Cloud',
        x0: Math.min(...stroke.points.map((p) => p.x * engine.width)) - stroke.settings.size,
        x1: Math.max(...stroke.points.map((p) => p.x * engine.width)) + stroke.settings.size,
        y0: Math.min(...stroke.points.map((p) => p.y * engine.height)) - stroke.settings.size * 0.5,
        y1: Math.max(...stroke.points.map((p) => p.y * engine.height)) + stroke.settings.size * 0.5 }));
    },
    transformObject(id, { dx = 0, dy = 0, scale = 1, x = 0, y = 0 }) {
      const stroke = strokes[id]; if (!stroke) return;
      for (const p of stroke.points) { p.x = (x + (p.x * engine.width - x) * scale + dx) / engine.width;
        p.y = (y + (p.y * engine.height - y) * scale + dy) / engine.height; }
      stroke.settings.size *= scale; rebuild();
    },
    deleteObject(id) { strokes.splice(id, 1); rebuild(); },
    hint: 'Paint the sky • Overlap translucent strokes to build denser, shaded clouds',
    onPointerDown(pos, event) {
      if (event.button !== 0 || pos.y >= engine.groundY) return;
      density.set(committed);
      current = { seed: Math.random() * 500, settings: { ...settings }, points: [] };
      current.points.push({ x: clamp(pos.x, 0, engine.width) / engine.width, y: Math.max(0, pos.y) / engine.height });
      previewDirty = true;
    },
    onPointerMove: append,
    onPointerUp: finish,
    onDeactivate() { finish(); },
    onResize() {
      // Half-resolution density keeps interactive shading affordable; cap the
      // grid for very large displays without changing saved stroke coordinates.
      scale = Math.max(2, Math.ceil(engine.width / 1100));
      gridWidth = Math.max(1, Math.ceil(engine.width / scale));
      gridHeight = Math.max(1, Math.ceil(engine.groundY / scale));
      surface.width = gridWidth;
      surface.height = gridHeight;
      shadeDirty = null;
      fullShadePending = true;
      density = new Float32Array(gridWidth * gridHeight);
      committed = new Float32Array(density.length);
      rebuild();
    },
    onReset() { current = null; strokes = []; cloudDrift = 0; rebuild(); },
    setSettings(patch) {
      const previousBump = settings.bump;
      const previousShadow = settings.shadow;
      for (const [key, bounds] of Object.entries(limits)) {
        const value = Number(patch[key]);
        if (patch[key] != null && Number.isFinite(value)) settings[key] = clamp(value, ...bounds);
      }
      settings.octaves = Math.round(settings.octaves);
      if (settings.bump !== previousBump || settings.shadow !== previousShadow) {
        fullShadePending = true;
        dirty = true;
      }
    },
    actions: {
      undoStroke() { current = null; strokes.pop(); rebuild(); },
      clearClouds() { current = null; strokes = []; rebuild(); }
    },
    tick(time = performance.now()) {
      if (strokes.length && !current && time - lastDrift > 250) {
        const elapsed = Math.min(0.3, Math.max(0, (time - lastDrift) / 1000));
        lastDrift = time;
        cloudDrift = (cloudDrift + engine.getWind().force * elapsed * 5) % engine.width;
        const h = engine.groundY;
        ctx.clearRect(0, 0, engine.width, h + 1);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, engine.width, h); ctx.clip();
        ctx.drawImage(surface, cloudDrift, 0, gridWidth * scale, gridHeight * scale);
        ctx.drawImage(surface, cloudDrift + (cloudDrift > 0 ? -engine.width : engine.width), 0, gridWidth * scale, gridHeight * scale);
        ctx.restore();
        engine.notifyLayer('cloud');
      }
      if (previewDirty) {
        if (current) paintStroke(current, true);
        previewDirty = false;
        dirty = true;
      }
      if (dirty) shade();
    }
  });
})();
