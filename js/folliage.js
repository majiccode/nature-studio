(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  const ctx = engine.layers.folliage.ctx;
  const bankBackground = document.createElement('canvas');
  const bankBackgroundCtx = bankBackground.getContext('2d');
  const snapshot = document.createElement('canvas');
  const snapshotCtx = snapshot.getContext('2d');
  const settledSnapshot = document.createElement('canvas');
  const settledCtx = settledSnapshot.getContext('2d');
  const settings = {
    flowerAmount: 60, flowerSize: 7,
    brushSize: 42, maxHeight: 48, density: 0.65, bend: 0.35,
    mossMix: 0.55, variation: 0.6, noiseScale: 80, octaves: 4,
    color: '#5c9f3a', accentColor: '#c9d653'
  };
  const limits = {
    flowerAmount: [10, 160], flowerSize: [3, 18],
    brushSize: [12, 100], maxHeight: [12, Infinity], density: [0.1, 1],
    bend: [0, 1], mossMix: [0, 1], variation: [0, 1],
    noiseScale: [20, 200], octaves: [1, 6]
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  let strokes = [];
  let activeStroke = null;
  let dirty = false;
  let grassTips = new Map();
  let collectingTips = null;
  let renderingStroke = null;
  let bladeIndex = 0;
  let flowers = [];
  let fallingFlowers = [];
  let detachedFlowers = [];
  let dormantFlowers = [];
  let ambientWind = 0;
  let coverSeason = engine.getSkyState().season;
  let lastAmbientRender = -Infinity;
  let settledDirty = true;
  let windForce = 0;
  let windPhase = 0;
  let lastTime = null;
  let nextStrokeId = 1;
  let undoGroups = [];

  const FLOWERS = [
    { name: 'poppy', petals: 5, width: 0.72, colors: ['#eb443c', '#f26a48', '#cc2e49'], center: '#29202c' },
    { name: 'daisy', petals: 12, width: 0.23, colors: ['#fff8df', '#ffffff', '#f8e4ed'], center: '#edb937' },
    { name: 'buttercup', petals: 5, width: 0.55, colors: ['#ffd338', '#ffe665', '#f7b82c'], center: '#bd8520' },
    { name: 'cosmos', petals: 8, width: 0.42, colors: ['#e26ca8', '#c85799', '#f6afd1', '#fff0f2'], center: '#efc24c' },
    { name: 'cornflower', petals: 11, width: 0.32, colors: ['#5989ed', '#7770d9', '#a88be8'], center: '#403365' }
  ];

  function drawFlower(flower, x, y, falling, light) {
    const type = FLOWERS[flower.type];
    const size = flower.size;
    const shade = (color) => engine.mixColor(light.shadowColor, color, 0.3 + light.intensity * 0.7);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flower.grow ?? 1, flower.grow ?? 1);
    ctx.rotate(flower.angle + (falling ? Math.sin(flower.progress * 10 + flower.phase) * 0.6 : 0));
    ctx.scale(1, falling ? 0.75 + Math.sin(flower.progress * 16) * 0.2 : flower.tilt);
    for (let i = 0; i < type.petals; i++) {
      ctx.save();
      ctx.rotate(i / type.petals * Math.PI * 2);
      ctx.fillStyle = shade(type.colors[flower.color]);
      ctx.beginPath();
      if (type.name === 'cornflower') {
        ctx.moveTo(size * 0.12, -size * 0.12);
        ctx.lineTo(size * 0.9, -size * 0.32);
        ctx.lineTo(size * 0.74, -size * 0.08);
        ctx.lineTo(size, 0);
        ctx.lineTo(size * 0.74, size * 0.1);
        ctx.lineTo(size * 0.9, size * 0.32);
        ctx.lineTo(size * 0.12, size * 0.12);
      } else {
        ctx.ellipse(size * 0.57, 0, size * 0.5, size * type.width, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = engine.withAlpha(light.lightColor, 0.15 * light.intensity);
      ctx.lineWidth = Math.max(0.35, size * 0.045);
      ctx.beginPath();
      ctx.moveTo(size * 0.3, 0);
      ctx.lineTo(size * 0.86, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = shade(type.center);
    ctx.beginPath();
    ctx.arc(0, 0, size * (type.name === 'poppy' ? 0.3 : 0.25), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = engine.withAlpha('#fff3b0', 0.7 * light.intensity);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.fillRect(Math.cos(a) * size * 0.15, Math.sin(a) * size * 0.15, 0.65, 0.65);
    }
    ctx.restore();
  }

  // Only actual blade tips are anchors. Moss pixels, tree branches and empty
  // ground never enter this registry. Tree masks exclude overlapping heads.
  function treeFree(tip, radius, masks) {
    for (let y = Math.floor(tip.y - radius); y <= tip.y + radius; y += 2) {
      for (let x = Math.floor(tip.x - radius); x <= tip.x + radius; x += 2) {
        if (x < 0 || y < 0 || x >= ctx.canvas.width || y >= ctx.canvas.height) continue;
        const index = (y * ctx.canvas.width + x) * 4 + 3;
        if (masks.some((mask) => mask[index] > 28)) return false;
      }
    }
    return true;
  }

  function treeMasks() {
    return ['wood', 'leaf', 'rock', 'water'].map((name) => engine.layers[name].ctx.getImageData(
      0, 0, ctx.canvas.width, ctx.canvas.height
    ).data);
  }

  function wildflowerShower() {
    finishStroke();
    if (!grassTips.size) return;
    const masks = treeMasks();
    const candidates = Array.from(grassTips.values());
    // Shuffle without replacement; reserve a little space around each head.
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    let added = 0;
    const occupied = [...flowers, ...fallingFlowers];
    for (const tip of candidates) {
      if (added >= settings.flowerAmount || occupied.length >= 1200) break;
      const size = settings.flowerSize * tip.depth * (0.7 + Math.random() * 0.6);
      if (tip.y < size + 2 || !treeFree(tip, size, masks)) continue;
      if (occupied.some((flower) => {
        const anchor = grassTips.get(flower.target);
        return anchor && Math.hypot(anchor.x - tip.x, anchor.y - tip.y) < (flower.size + size) * 1.15;
      })) continue;
      const type = Math.floor(Math.random() * FLOWERS.length);
      const flower = {
        target: tip.id, size, type, color: Math.floor(Math.random() * FLOWERS[type].colors.length),
        angle: Math.random() * Math.PI * 2, tilt: 0.6 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2, progress: -Math.random() * 0.5,
        duration: 2.4 + Math.random() * 1.6
      };
      fallingFlowers.push(flower);
      occupied.push(flower);
      added++;
    }
    dirty = true;
  }

  function flowerPosition(flower) {
    if (flower.detached) return { x: flower.x, y: flower.y };
    const tip = grassTips.get(flower.target);
    if (!tip) return null;
    const t = Math.min(1, flower.progress);
    return {
      x: tip.x + Math.sin(t * Math.PI) * Math.sin(t * 9 + flower.phase) * 24 +
        (windForce + ambientWind) * (1.2 + Math.sin(windPhase + flower.phase) * 0.4),
      y: lerp(-flower.size * 3, tip.y, t)
    };
  }

  function flowerOutOfBounds(flower, position) {
    if (!position) return true;
    const radius = flower.size * 1.5;
    if (position.y + radius >= 0) flower.enteredView = true;
    return position.x + radius < 0 || position.x - radius > engine.width ||
      position.y - radius > engine.height || (flower.enteredView && position.y + radius < 0);
  }

  function renderFlowers(list) {
    const light = engine.getLighting();
    for (const flower of list) {
      if (flower.progress < 0) continue;
      const position = flowerPosition(flower);
      if (!position) continue;
      drawFlower(flower, position.x, position.y, flower.progress < 1, light);
    }
  }

  function renderFlowerLayer() {
    ctx.clearRect(0, 0, engine.width, engine.height);
    if (windForce || ambientWind) {
      ctx.drawImage(snapshot, ambientWind * 2, 0);
      renderFlowers(flowers);
    } else {
      if (settledDirty) {
        ctx.drawImage(snapshot, 0, 0);
        renderFlowers(flowers);
        settledSnapshot.width = ctx.canvas.width;
        settledSnapshot.height = ctx.canvas.height;
        settledCtx.drawImage(ctx.canvas, 0, 0);
        settledDirty = false;
      } else {
        ctx.drawImage(settledSnapshot, 0, 0);
      }
    }
    if (activeStroke) renderStroke(activeStroke);
    renderFlowers(fallingFlowers);
    renderFlowers(detachedFlowers);
    engine.notifyLayer('folliage');
    dirty = false;
  }

  function random(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Seeded gradient Perlin noise. All octaves share a spatial field, so nearby
  // blades belong to the same green patch instead of looking like confetti.
  function makePerlin(seed) {
    const rnd = random(seed);
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    const p = [...perm, ...perm];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const grad = (h, x, y) => {
      switch (h & 7) {
        case 0: return x + y;
        case 1: return -x + y;
        case 2: return x - y;
        case 3: return -x - y;
        case 4: return x;
        case 5: return -x;
        case 6: return y;
        default: return -y;
      }
    };
    return (x, y) => {
      const ix = Math.floor(x) & 255;
      const iy = Math.floor(y) & 255;
      x -= Math.floor(x);
      y -= Math.floor(y);
      const u = fade(x);
      const v = fade(y);
      return lerp(
        lerp(grad(p[p[ix] + iy], x, y), grad(p[p[ix + 1] + iy], x - 1, y), u),
        lerp(grad(p[p[ix] + iy + 1], x, y - 1), grad(p[p[ix + 1] + iy + 1], x - 1, y - 1), u), v
      );
    };
  }

  const noise = makePerlin(71943);
  function octaves(x, y, opts) {
    let value = 0;
    let weight = 0;
    let amplitude = 1;
    x = x / opts.noiseScale + 17.31;
    y = y / opts.noiseScale + 43.76;
    for (let i = 0; i < opts.octaves; i++) {
      value += noise(x, y) * amplitude;
      weight += amplitude;
      amplitude *= 0.5;
      x *= 2;
      y *= 2;
    }
    return clamp(0.5 + value / weight * 0.85, 0, 1);
  }

  const foliageColorCache = new Map();
  function parseFoliageColor(color) {
    let cached = foliageColorCache.get(color);
    if (!cached) {
      const parsed = engine.parseColor(color);
      cached = [parsed[0], parsed[1], parsed[2]];
      foliageColorCache.set(color, cached);
    }
    return cached;
  }

  function foliageColor(x, y, opts, light, moss = false) {
    const n = (octaves(x, y, opts) - 0.5) * opts.variation;
    const primary = parseFoliageColor(
      moss ? (opts.accentColor || opts.color || '#c9d653') : (opts.color || '#5c9f3a'));
    const secondary = parseFoliageColor(
      moss ? (opts.color || '#5c9f3a') : (opts.accentColor || '#c9d653'));
    const mix = clamp((moss ? 0.45 : 0.2) + n * 1.4, 0, 1);
    const tone = (moss ? 0.58 : 1) * clamp(0.9 + n * 0.35, 0.55, 1.35);
    const intensity = light.intensity == null ? 0.8 : light.intensity;
    const exposure = tone * (0.24 + intensity * 0.8);
    const r = clamp(lerp(primary[0], secondary[0], mix) * exposure, 0, 255);
    const g = clamp(lerp(primary[1], secondary[1], mix) * exposure, 0, 255);
    const b = clamp(lerp(primary[2], secondary[2], mix) * exposure, 0, 255);
    return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  }

  function drawBlade(x, y, length, lean, thickness, color, light) {
    const tipX = x + lean;
    const tipY = y - length;
    const midX = x + lean * 0.18;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - thickness * 0.5, y);
    ctx.quadraticCurveTo(midX - thickness * 0.4, y - length * 0.65, tipX, tipY);
    ctx.quadraticCurveTo(midX + thickness * 0.6, y - length * 0.47, x + thickness * 0.5, y);
    ctx.fill();
    if (length > 9) {
      ctx.strokeStyle = engine.withAlpha(light.lightColor, 0.08 + light.intensity * 0.15);
      ctx.lineWidth = Math.max(0.35, thickness * 0.22);
      ctx.beginPath();
      ctx.moveTo(x, y - 1);
      ctx.quadraticCurveTo(midX, y - length * 0.55, tipX, tipY);
      ctx.stroke();
    }
  }

  function drawStamp(x, y, bladeHeight, opts, rnd, light, mossAmount, direction, upright = false) {
    const groundY = engine.groundY;
    const depth = clamp((y - groundY) / Math.max(1, engine.height - groundY), 0, 1);
    const perspective = 0.48 + depth * 0.52;
    const radius = opts.brushSize * 0.5 * perspective;
    // Moss lies flat on the plane; only the blades can rise above the horizon.
    if (mossAmount > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, groundY, engine.width, engine.height - groundY);
      ctx.clip();
      for (let i = 0; i < 12 + opts.density * 32; i++) {
        const angle = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * radius;
        const mx = x + Math.cos(angle) * r;
        const my = y + Math.sin(angle) * r * 0.38;
        const size = (1 + rnd() * 3.8) * perspective;
        ctx.globalAlpha = mossAmount * (0.32 + rnd() * 0.45);
        ctx.fillStyle = foliageColor(mx, my, opts, light, true);
        ctx.beginPath();
        ctx.ellipse(mx, my, size * 2, size * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = engine.withAlpha(light.lightColor, 0.22 * light.intensity);
        ctx.fillRect(mx, my - size * 0.45, Math.max(0.6, size * 0.65), 0.65);
      }
      ctx.restore();
    }
    const blades = Math.round((7 + opts.density * 25) * (1 - mossAmount * 0.4));
    const roots = [];
    for (let i = 0; i < blades; i++) {
      roots.push({
        x: x + (rnd() - 0.5) * radius * 2,
        y: clamp(y + (rnd() - 0.5) * radius * 0.55, groundY, engine.height - 0.5),
        length: Math.min(opts.maxHeight, engine.height, bladeHeight) *
          (upright ? 1 : perspective) * (0.35 + rnd() * 0.65),
        lean: (rnd() - 0.5) * opts.bend + direction * 0.18,
        width: (0.7 + rnd() * 1.4) * perspective
      });
    }
    roots.sort((a, b) => a.y - b.y);
    for (const root of roots) {
      drawBlade(root.x, root.y, root.length, root.lean * root.length,
        root.width, foliageColor(root.x, root.y, opts, light), light);
      const id = `${renderingStroke.id}:${bladeIndex++}`;
      const tipX = root.x + root.lean * root.length;
      const tipY = root.y - root.length;
      if (collectingTips && root.length >= 10 && tipX > 2 && tipX < engine.width - 2 && tipY > 4) {
        collectingTips.set(id, { id, x: tipX, y: tipY, depth: perspective });
      }
    }
  }

  function renderStroke(stroke) {
    renderingStroke = stroke;
    bladeIndex = 0;
    const opts = stroke.settings;
    const rnd = random(stroke.seed);
    const light = engine.getLighting();
    const points = stroke.points.map((p) => ({ x: p.x * engine.width, y: p.y * engine.height }));
    const first = points[0];
    let length = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (i) length += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
    const last = points[points.length - 1];
    const direct = Math.hypot(last.x - first.x, last.y - first.y);
    const filling = clamp(1 - direct / Math.max(1, length), 0, 1);
    const lift = first.y - last.y;
    const upright = lift > 9 && length < direct * 1.8 &&
      (last.y < engine.groundY || lift > direct * 0.6);
    const bladeHeight = Math.min(opts.maxHeight, engine.height, 7 + length * (upright ? 1 : 0.3));
    if (upright) {
      drawStamp(first.x, first.y, bladeHeight, opts, rnd, light, opts.mossMix * 0.08,
        clamp((last.x - first.x) / Math.max(1, lift), -1, 1), true);
      return;
    }
    const moss = opts.mossMix * (0.5 + filling * 0.5);
    const spacing = Math.max(3, opts.brushSize * 0.18);
    let remaining = 0;
    for (let i = 0; i < points.length; i++) {
      const a = i ? points[i - 1] : points[i];
      const b = points[i];
      // Do not connect separate ground segments through the sky.
      if (a.y < engine.groundY || b.y < engine.groundY) continue;
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      if (!i) drawStamp(b.x, b.y, bladeHeight, opts, rnd, light, moss, 0);
      for (let d = spacing - remaining; d <= distance; d += spacing) {
        const t = d / distance;
        drawStamp(lerp(a.x, b.x, t), lerp(a.y, b.y, t),
          bladeHeight * (1 - filling * 0.35), opts, rnd, light, moss, 0);
      }
      remaining = (remaining + distance) % spacing;
    }
  }

  function saveSnapshot() {
    snapshot.width = ctx.canvas.width;
    snapshot.height = ctx.canvas.height;
    snapshotCtx.drawImage(ctx.canvas, 0, 0);
  }

  function redraw() {
    ctx.clearRect(0, 0, engine.width, engine.height);
    collectingTips = new Map();
    for (const stroke of strokes) {
      if (stroke.settings.bank) {
        bankBackground.width = ctx.canvas.width; bankBackground.height = ctx.canvas.height;
        bankBackgroundCtx.drawImage(ctx.canvas, 0, 0);
        ctx.clearRect(0, 0, engine.width, engine.height);
        renderStroke(stroke);
        ctx.globalCompositeOperation = 'destination-out';
        const depth = Math.max(...stroke.points.map((p) => p.y * engine.height));
        engine.getTool('tree')?.drawForegroundMask(ctx, depth);
        ctx.globalCompositeOperation = 'destination-over'; ctx.drawImage(bankBackground, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
      } else renderStroke(stroke);
    }
    grassTips = collectingTips;
    collectingTips = null;
    flowers = flowers.filter((flower) => grassTips.has(flower.target));
    fallingFlowers = fallingFlowers.filter((flower) => grassTips.has(flower.target));
    saveSnapshot();
    settledDirty = true;
    renderFlowerLayer();
  }

  function appendPoint(pos) {
    const p = { x: clamp(pos.x, 0, engine.width), y: clamp(pos.y, 0, engine.height - 0.5) };
    const last = activeStroke.points[activeStroke.points.length - 1];
    if (Math.hypot(p.x - last.x * engine.width, p.y - last.y * engine.height) < 2) return;
    activeStroke.points.push({ x: p.x / engine.width, y: p.y / engine.height });
    dirty = true;
  }

  function finishStroke(pos, event) {
    if (!activeStroke) return;
    if (event?.type === 'pointercancel') {
      activeStroke = null;
      redraw();
      return;
    }
    if (pos) appendPoint(pos);
    strokes.push(activeStroke);
    undoGroups.push([activeStroke.id]);
    activeStroke = null;
    redraw();
  }

  function fillMeadow() {
    finishStroke();
    const groundY = engine.groundY;
    const span = engine.height - groundY;
    if (!engine.width || span <= 1) return;
    const addedIds = [];
    const base = { ...settings };
    const fillBrush = Math.max(Number(base.brushSize) || 42, 96);
    const rowStep = Math.max(14, fillBrush * 0.2);
    const rows = Math.max(2, Math.ceil(span / rowStep));
    const segments = 26;
    for (let r = 0; r < rows; r++) {
      const t = rows === 1 ? 0.5 : r / (rows - 1);
      const y = groundY + (0.03 + t * 0.92) * span + (Math.random() - 0.5) * rowStep * 0.8;
      const points = [];
      let drift = 0;
      for (let k = 0; k <= segments; k++) {
        drift = drift * 0.55 + (Math.random() - 0.5) * rowStep * 0.85;
        const x = (k / segments) * engine.width + (Math.random() - 0.5) * 110;
        const yy = clamp(y + drift, groundY, engine.height - 0.5);
        points.push({ x: clamp(x, 0, engine.width) / engine.width, y: yy / engine.height });
      }
      const id = nextStrokeId++;
      addedIds.push(id);
      strokes.push({
        id,
        seed: Math.floor(Math.random() * 4294967296),
        settings: { ...base, bank: false, brushSize: fillBrush * (0.94 + Math.random() * 0.12) },
        points
      });
    }
    undoGroups.push(addedIds);
    redraw();
  }

  engine.on('windchange', ({ force }) => { ambientWind = force; });
  let bankMaskDirty = false;
  engine.on('layerchange', (name) => {
    if (name === 'wood' && strokes.some((stroke) => stroke.settings.bank)) bankMaskDirty = true;
  });
  engine.on('skychange', () => {
    const season = engine.getSkyState().season;
    if (season !== coverSeason && (season === 'spring' || season === 'summer')) {
      for (const flower of dormantFlowers) if (grassTips.has(flower.target)) {
        flowers.push({ ...flower, progress: 1, grow: 0.05 });
      }
      dormantFlowers = [];
    }
    coverSeason = season;
    redraw();
  });
  engine.on('windgust', ({ force, seasonal }) => {
    windForce = force;
    if (seasonal) {
      dormantFlowers.push(...flowers.map((flower) => ({ ...flower })));
      for (const flower of [...flowers, ...fallingFlowers]) {
        if (flower.progress < 0) continue;
        const position = flowerPosition(flower);
        if (!position) continue;
        detachedFlowers.push({
          ...flower, ...position, detached: true, progress: 0,
          vx: force * (2 + Math.random() * 2), vy: -12 - Math.random() * 25,
          age: 0, life: 3 + Math.random() * 2, delay: Math.random() * 0.6
        });
      }
      flowers = [];
      fallingFlowers = [];
      settledDirty = true;
    }
    dirty = true;
  });
  engine.registerTool('folliage', {
    label: 'Folliage',
    setBankMode(value) { settings.bank = Boolean(value); },
    serialize: () => JSON.parse(JSON.stringify({ settings, strokes, flowers, fallingFlowers, dormantFlowers, nextStrokeId })),
    restore(data) {
      Object.assign(settings, data.settings); strokes = data.strokes || []; flowers = data.flowers || [];
      fallingFlowers = data.fallingFlowers || []; dormantFlowers = data.dormantFlowers || [];
      nextStrokeId = data.nextStrokeId || 1; detachedFlowers = []; activeStroke = null; undoGroups = []; redraw();
    },
    getObjects() {
      return strokes.map((stroke) => ({ id: stroke.id, label: 'Ground cover',
        x0: Math.min(...stroke.points.map((p) => p.x * engine.width)) - stroke.settings.brushSize,
        x1: Math.max(...stroke.points.map((p) => p.x * engine.width)) + stroke.settings.brushSize,
        y0: Math.min(...stroke.points.map((p) => p.y * engine.height)) - stroke.settings.maxHeight,
        y1: Math.max(...stroke.points.map((p) => p.y * engine.height)) + stroke.settings.brushSize }));
    },
    transformObject(id, { dx = 0, dy = 0, scale = 1, x = 0, y = 0 }) {
      const stroke = strokes.find((s) => s.id === id); if (!stroke) return;
      for (const p of stroke.points) { p.x = (x + (p.x * engine.width - x) * scale + dx) / engine.width;
        p.y = (y + (p.y * engine.height - y) * scale + dy) / engine.height; }
      stroke.settings.brushSize *= scale; stroke.settings.maxHeight *= scale; redraw();
    },
    deleteObject(id) { strokes = strokes.filter((s) => s.id !== id); redraw(); },
    getFlowerState: () => ({ attached: flowers.length, incoming: fallingFlowers.length, detached: detachedFlowers.length, windForce }),
    getGrassAnchors() {
      const stride = Math.max(1, Math.ceil(grassTips.size / 160));
      return [...grassTips.values()].filter((tip, index) => index % stride === 0).map((tip) => ({ ...tip }));
    },
    getFlowerAnchors() {
      return flowers.map((flower) => {
        const position = flowerPosition(flower);
        return position && { ...position, id: flower.target, size: flower.size };
      }).filter(Boolean);
    },
    hint: 'Start on the ground • Pull up for grass • Add a Wildflower Shower in properties',
    onPointerDown(pos, event) {
      if (event.button !== 0 || pos.y < engine.groundY - 3) return;
      activeStroke = {
        id: nextStrokeId++,
        seed: Math.floor(Math.random() * 4294967296), settings: { ...settings },
        points: [{ x: clamp(pos.x, 0, engine.width) / engine.width,
          y: clamp(pos.y, engine.groundY, engine.height - 0.5) / engine.height }]
      };
      dirty = true;
    },
    onPointerMove(pos) {
      if (activeStroke) appendPoint(pos);
    },
    onPointerUp: finishStroke,
    onDeactivate() { finishStroke(); },
    onResize: redraw,
    onReset() {
      strokes = [];
      flowers = [];
      fallingFlowers = [];
      detachedFlowers = [];
      dormantFlowers = [];
      windForce = 0;
      activeStroke = null;
      undoGroups = [];
      redraw();
    },
    setSettings(patch) {
      for (const [key, bounds] of Object.entries(limits)) {
        const value = Number(patch[key]);
        if (patch[key] != null && Number.isFinite(value)) settings[key] = clamp(value, ...bounds);
      }
      for (const key of ['color', 'accentColor']) {
        if (typeof patch[key] === 'string' && /^#[0-9a-f]{6}$/i.test(patch[key])) settings[key] = patch[key];
      }
      settings.octaves = Math.round(settings.octaves);
    },
    actions: {
      wildflowerShower,
      fillMeadow,
      clearFlowers() { flowers = []; fallingFlowers = []; detachedFlowers = []; dormantFlowers = []; settledDirty = true; dirty = true; },
      undoStroke() {
        activeStroke = null;
        while (undoGroups.length) {
          const ids = new Set(undoGroups.pop());
          const remaining = strokes.filter((stroke) => !ids.has(stroke.id));
          if (remaining.length !== strokes.length) {
            strokes = remaining;
            redraw();
            return;
          }
        }
        strokes.pop();
        redraw();
      },
      clearCover() { activeStroke = null; strokes = []; undoGroups = []; redraw(); }
    },
    tick(time) {
      if (bankMaskDirty) { bankMaskDirty = false; redraw(); }
      const delta = lastTime == null ? 0 : Math.min(0.05, Math.max(0, (time - lastTime) / 1000));
      lastTime = time;
      const wasWindy = windForce !== 0;
      const growing = flowers.some((flower) => flower.grow != null);
      if (!dirty && !fallingFlowers.length && !detachedFlowers.length && !windForce && !growing && time - lastAmbientRender < 100) return;
      lastAmbientRender = time;
      windForce *= Math.exp(-2.5 * delta);
      if (Math.abs(windForce) < 0.02) windForce = 0;
      if (!dirty && !fallingFlowers.length && !detachedFlowers.length && !windForce && !(ambientWind && strokes.length) && !growing && !wasWindy) return;
      windPhase += delta * 1.5;
      if (growing) {
        for (const flower of flowers) {
          if (flower.grow == null) continue;
          flower.grow = Math.min(1, flower.grow + delta * 0.35);
          if (flower.grow === 1) delete flower.grow;
        }
        settledDirty = true;
      }
      for (let i = detachedFlowers.length - 1; i >= 0; i--) {
        const flower = detachedFlowers[i];
        flower.delay -= delta;
        if (flower.delay > 0) continue;
        flower.age += delta;
        flower.progress += delta;
        flower.vy += delta * 80;
        flower.vx *= Math.exp(-delta * 0.3);
        flower.x += (flower.vx + windForce * 2 + Math.sin(flower.phase + flower.age * 6) * 12) * delta;
        flower.y += flower.vy * delta;
        flower.angle += delta * 1.5;
        if (flower.age >= flower.life || flower.y > engine.height + flower.size || flower.x < -flower.size || flower.x > engine.width + flower.size) {
          detachedFlowers.splice(i, 1);
        }
      }
      if (windForce) {
        const remaining = flowers.filter((flower) => !flowerOutOfBounds(flower, flowerPosition(flower)));
        if (remaining.length !== flowers.length) settledDirty = true;
        flowers = remaining;
      }
      let masks = null;
      for (let i = fallingFlowers.length - 1; i >= 0; i--) {
        const flower = fallingFlowers[i];
        flower.progress += delta / flower.duration;
        if (flower.progress < 0) continue;
        if (flowerOutOfBounds(flower, flowerPosition(flower))) {
          fallingFlowers.splice(i, 1);
          continue;
        }
        if (flower.progress >= 1) {
          masks ||= treeMasks();
          const tip = grassTips.get(flower.target);
          if (tip && treeFree(tip, flower.size, masks)) {
            flower.progress = 1;
            flowers.push(flower);
            settledDirty = true;
          }
          fallingFlowers.splice(i, 1);
        }
      }
      renderFlowerLayer();
    }
  });
  engine.on('paintingpalette', ({ colors }) => { settings.color = colors.grass; settings.accentColor = colors.accent; });
})();
