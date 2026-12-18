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

  function paintStroke(stroke) {
    const opts = stroke.settings;
    const points = stroke.points;
    if (!points.length) return;
    const first = points[0];
    stamp(first.x * engine.width, first.y * engine.height, opts, stroke.seed);
    let carry = 0;
    for (let i = 1; i < points.length; i++) {
      const a = { x: points[i - 1].x * engine.width, y: points[i - 1].y * engine.height };
      const b = { x: points[i].x * engine.width, y: points[i].y * engine.height };
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const spacing = Math.max(3, opts.size * 0.1 * lerp(1, 0.3, opts.perspective));
      for (let d = spacing - carry; d <= length; d += spacing) {
        const t = d / length;
        stamp(lerp(a.x, b.x, t), lerp(a.y, b.y, t), opts, stroke.seed);
      }
      carry = (carry + length) % spacing;
    }
  }

  function shade() {
    if (!gridWidth || !gridHeight) return;
    const sky = engine.getSky();
    const light = engine.getLighting();
    const ambient = engine.parseColor(sky.sky[1]);
    const horizonColor = engine.parseColor(sky.hazeColor);
    const sun = engine.parseColor(sky.lightColor);
    const shadow = engine.parseColor(sky.shadowColor);
    const image = surfaceCtx.createImageData(gridWidth, gridHeight);
    const data = image.data;
    const sample = (x, y) => density[clamp(y, 0, gridHeight - 1) * gridWidth + clamp(x, 0, gridWidth - 1)];
    const sunX = sky.sun.x * engine.width;
    const sunY = sky.sun.y * engine.groundY;
    for (let y = 0; y < gridHeight; y++) {
      const py = (y + 0.5) * scale;
      const depth = clamp(py / engine.groundY, 0, 1);
      for (let x = 0; x < gridWidth; x++) {
        const i = y * gridWidth + x;
        const d = density[i];
        if (d < 0.002) continue;
        const px = (x + 0.5) * scale;
        // The accumulated optical thickness is also a relief height field.
        // Central differences create bump normals for the visible cloud face.
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * settings.bump * 5;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * settings.bump * 5;
        const normalLength = Math.hypot(dx, dy, 1);
        const lx = (sunX - px) / Math.max(1, engine.width) * 2.5;
        const ly = (sunY - py) / Math.max(1, engine.groundY) * 2.5 - 0.35;
        const lz = 0.65;
        const lightLength = Math.hypot(lx, ly, lz);
        const diffuse = Math.max(0, (-dx * lx - dy * ly + lz) / (normalLength * lightLength));
        const thick = 1 - Math.exp(-d * 0.9);
        // Density above a sample blocks sunlight; lower relief slopes expose
        // the shaded underside, while thin edges retain silver-lined light.
        const above = sample(x, y - 3) + sample(x, y - 7) * 0.55;
        const underside = clamp((above - d * 0.45) * 0.7 + Math.max(0, -dy) * 0.12, 0, 1);
        const transmission = Math.exp(-d * (0.35 + underside) * settings.shadow);
        const sunlit = (0.35 + diffuse * 0.65) * transmission * light.intensity;
        const darkness = settings.shadow * thick * (0.25 + underside * 0.65);
        const rim = Math.pow(1 - thick, 2) * diffuse * light.intensity * 0.18;
        const haze = Math.pow(depth, 5) * settings.perspective * 0.55;
        for (let channel = 0; channel < 3; channel++) {
          const skyFill = ambient[channel] * (0.18 + light.intensity * 0.12) +
            (18 + 35 * light.intensity);
          const direct = sun[channel] * (sunlit * 0.5 + rim);
          const base = (skyFill + direct + 16 * light.intensity) * (1 - darkness * 0.55);
          const shaded = lerp(base, shadow[channel] * 1.3, darkness * 0.15);
          data[i * 4 + channel] = clamp(lerp(shaded, horizonColor[channel], haze), 0, 255);
        }
        data[i * 4 + 3] = Math.round((1 - Math.exp(-d * 1.3)) * 255);
      }
    }
    surfaceCtx.putImageData(image, 0, 0);
    ctx.clearRect(0, 0, engine.width, engine.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, engine.width, engine.groundY);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(surface, 0, 0, gridWidth * scale, gridHeight * scale);
    ctx.restore();
    engine.notifyLayer('cloud');
    dirty = false;
  }

  function rebuild() {
    density.fill(0);
    for (const stroke of strokes) paintStroke(stroke);
    committed.set(density);
    if (current) paintStroke(current);
    previewDirty = false;
    dirty = true;
    shade();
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
      density.set(committed);
      paintStroke(current);
      strokes.push(current);
      committed.set(density);
    } else density.set(committed);
    current = null;
    previewDirty = false;
    dirty = true;
    shade();
  }

  engine.on('skychange', () => { dirty = true; shade(); });
  engine.registerTool('cloud', {
    label: 'Cloud',
    hint: 'Paint the sky • Overlap translucent strokes to build denser, shaded clouds',
    onPointerDown(pos, event) {
      if (event.button !== 0 || pos.y >= engine.groundY) return;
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
      density = new Float32Array(gridWidth * gridHeight);
      committed = new Float32Array(density.length);
      rebuild();
    },
    onReset() { current = null; strokes = []; rebuild(); },
    setSettings(patch) {
      const previousBump = settings.bump;
      const previousShadow = settings.shadow;
      for (const [key, bounds] of Object.entries(limits)) {
        const value = Number(patch[key]);
        if (patch[key] != null && Number.isFinite(value)) settings[key] = clamp(value, ...bounds);
      }
      settings.octaves = Math.round(settings.octaves);
      if (settings.bump !== previousBump || settings.shadow !== previousShadow) dirty = true;
    },
    actions: {
      undoStroke() { current = null; strokes.pop(); rebuild(); },
      clearClouds() { current = null; strokes = []; rebuild(); }
    },
    tick() {
      if (previewDirty) {
        density.set(committed);
        if (current) paintStroke(current);
        previewDirty = false;
        dirty = true;
      }
      if (dirty) shade();
    }
  });
})();
