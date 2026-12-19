(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function random(seed) {
    return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  }
  function noise(x, y, seed = 0) {
    const hash = (a, b) => {
      const v = Math.sin(a * 127.1 + b * 311.7 + seed) * 43758.5453;
      return v - Math.floor(v);
    };
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), u), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
  }
  function fbm(x, y, seed) {
    return noise(x, y, seed) * 0.57 + noise(x * 2, y * 2, seed) * 0.28 + noise(x * 4, y * 4, seed) * 0.15;
  }
  const defs = {
    hill: {
      label: 'Hills', subtitle: 'Draw ridgelines into the distance',
      hint: 'Draw a ridge across the sky • Terrain fills beneath it toward the horizon',
      icon: '<path d="m2 20 7-13 5 8 3-5 5 10ZM6 13l3 2 2-3"/>',
      controls: [
        ['height', 'Height', 0.3, 2, 0.1, 1, '×'],
        ['ruggedness', 'Ruggedness', 0, 1, 0.05, 0.35, '%'],
        ['distance', 'Atmospheric Distance', 0, 1, 0.05, 0.55, '%'],
        ['texture', 'Surface Texture', 0, 1, 0.05, 0.5, '%'],
        ['forest', 'Distant Forests', 0, 1, 0.05, 0.45, '%'],
        ['snowcaps', 'Snow-capped Peaks', 0, 1, 0.05, 0.25, '%']
      ],
      palettes: { green: 'Wooded Green', slate: 'Blue Slate', earth: 'Earth & Ochre' },
      note: 'Draw left or right to trace a distant ridge. Layer more ridges for depth. Settings apply to new ridges.'
    },
    rock: {
      label: 'Rocks', subtitle: 'Scatter sun-lit, weathered boulders',
      hint: 'Click on the ground for a boulder • Drag for a scattered rock cluster',
      icon: '<path d="m3 20-1-8 6-7 8-2 6 9-3 8ZM2 12l9 2 5-11M11 14l8 6"/>',
      controls: [
        ['size', 'Boulder Size', 20, 320, 5, 120, 'px'],
        ['density', 'Scatter Density', 0.1, 1, 0.05, 0.5, '%'],
        ['angularity', 'Angularity', 0, 1, 0.05, 0.6, '%'],
        ['roughness', 'Surface Roughness', 0, 1, 0.05, 0.65, '%'],
        ['moss', 'Moss Coverage', 0, 1, 0.05, 0.25, '%']
      ],
      palettes: { granite: 'Grey Granite', sandstone: 'Warm Sandstone', basalt: 'Dark Basalt' },
      note: 'Rock sizes follow ground perspective. Drag to scatter varied stones. Settings apply to new strokes.'
    },
    water: {
      label: 'Water', subtitle: 'Paint reflective ponds & winding streams',
      hint: 'Brush across the ground to paint ponds, lakes or winding streams',
      icon: '<path d="M2 8q3-4 6 0t6 0 8 0M2 14q3-4 6 0t6 0 8 0M2 20q3-4 6 0t6 0 8 0"/>',
      controls: [
        ['size', 'Brush Size', 30, 700, 10, 300, 'px'],
        ['depth', 'Depth / Tint', 0, 1, 0.05, 0.45, '%'],
        ['reflection', 'Reflection Strength', 0, 1, 0.05, 0.7, '%'],
        ['ripple', 'Ripple Strength', 0, 1, 0.05, 0.35, '%'],
        ['rippleScale', 'Ripple Scale', 5, 80, 1, 22, 'px'],
        ['softness', 'Shoreline Softness', 0.05, 1, 0.05, 0.35, '%']
      ],
      palettes: { blue: 'Lake Blue', teal: 'Deep Teal', brown: 'Woodland Pool' },
      note: 'Overlapping strokes merge into water. Reflections follow scene changes. Depth, reflections and ripples update all water; brush settings apply to new strokes.'
    }
  };
  const state = {};
  const toolbar = document.getElementById('toolbar');
  for (const [id, def] of Object.entries(defs)) {
    const settings = Object.fromEntries(def.controls.map(([key, , , , , value]) => [key, value]));
    settings.palette = Object.keys(def.palettes)[0];
    state[id] = { settings, strokes: [], current: null, dirty: false };
    const button = document.createElement('button');
    button.id = `${id}ToolBtn`;
    button.className = 'tool-btn';
    button.dataset.tool = id;
    button.title = `${def.label} brush`;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${def.icon}</svg><span class="tool-label">${def.label}</span>`;
    toolbar.insertBefore(button, document.getElementById('skyToolBtn'));
    const panel = document.createElement('aside');
    panel.id = `${id}Panel`;
    panel.className = 'properties';
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('aria-label', `${def.label} brush properties`);
    panel.innerHTML = `<header class="panel-head"><span class="eyebrow">Landscape brush</span><h2>${def.label}</h2><p class="panel-sub">${def.subtitle}</p><button class="panel-close" aria-label="Close ${def.label} properties">&times;</button></header>
      <div class="panel-body"><section class="panel-section"><h3 class="section-title">Shape &amp; surface</h3>${def.controls.map(([key, label, min, max, step, value]) => `<div class="control"><div class="control-head"><label for="${id}-${key}">${label}</label><span class="value" id="${id}-${key}-value"></span></div><input id="${id}-${key}" data-setting="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></div>`).join('')}
      <div class="control"><div class="control-head"><label for="${id}-palette">Palette</label></div><select id="${id}-palette">${Object.entries(def.palettes).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div></section>
      <section class="panel-section"><h3 class="section-title">Actions</h3><div class="actions-grid"><button class="action-btn" data-action="undoStroke">Undo ${id === 'hill' ? 'Ridge' : 'Stroke'}</button><button class="action-btn" data-action="clear">Clear ${def.label}</button></div><p class="pipeline-note">${def.note}</p></section></div>`;
    document.getElementById('workspace').appendChild(panel);
    panel.querySelector('.panel-close').onclick = () => setPanel(id, false);
    for (const [key, , , , , , unit] of def.controls) {
      const input = document.getElementById(`${id}-${key}`);
      const sync = () => {
        settings[key] = Number(input.value);
        document.getElementById(`${id}-${key}-value`).textContent = unit === '%'
          ? `${Math.round(settings[key] * 100)}%` : `${settings[key]}${unit === 'px' ? ' px' : unit}`;
        if (id === 'water') state.water.dirty = true;
      };
      input.addEventListener('input', sync);
      sync();
    }
    panel.querySelector('select').onchange = (event) => {
      settings.palette = event.target.value;
      if (id === 'water') state.water.dirty = true;
    };
    panel.querySelectorAll('[data-action]').forEach((btn) => {
      btn.onclick = () => engine.runAction(btn.dataset.action);
    });
  }
  function setPanel(id, open) {
    const panel = document.getElementById(`${id}Panel`);
    panel.classList.toggle('open', open);
    panel.setAttribute('aria-hidden', String(!open));
  }
  window.NatureLandscapeUI = {
    select(id) { Object.keys(defs).forEach((key) => setPanel(key, key === id)); },
    toggle(id) { const panel = document.getElementById(`${id}Panel`); setPanel(id, !panel.classList.contains('open')); }
  };

  function lit(color, brightness, distance = 0) {
    const light = engine.getLighting();
    const shaded = engine.mixColor(light.shadowColor, color, clamp(brightness * (0.2 + light.intensity * 0.8), 0, 1));
    return engine.mixColor(shaded, engine.getSky().hazeColor, distance * 0.8);
  }
  function pointsOf(stroke) {
    return stroke.points.map((p) => ({ x: p.x * engine.width, y: p.y * engine.height }));
  }
  function eachStamp(stroke, spacing, fn) {
    const points = pointsOf(stroke);
    fn(points[0], 0);
    let carry = 0, index = 1;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      for (let d = spacing - carry; d <= length; d += spacing) {
        const t = d / length;
        fn({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }, index++);
      }
      carry = (carry + length) % spacing;
    }
  }

  const hillCtx = engine.layers.hill.ctx;
  function drawHill(stroke) {
    const opts = stroke.settings, light = engine.getLighting();
    const palette = { green: '#425e3e', slate: '#536578', earth: '#8a7049' }[opts.palette];
    const source = pointsOf(stroke).sort((a, b) => a.x - b.x);
    if (source.length < 2 || source[source.length - 1].x - source[0].x < 4) return;
    const ridge = [];
    const left = Math.max(0, source[0].x), right = Math.min(engine.width, source[source.length - 1].x);
    let segment = 1;
    for (let x = left; x <= right + 3; x += 3) {
      while (segment < source.length - 1 && source[segment].x < x) segment++;
      const a = source[segment - 1], b = source[segment];
      const t = clamp((x - a.x) / Math.max(1, b.x - a.x), 0, 1);
      const y = lerp(a.y, b.y, t);
      const detail = (fbm(x / 90, 2.7, stroke.seed) - 0.5) * 110 * opts.ruggedness;
      ridge.push({ x, y: clamp(engine.groundY - (engine.groundY - y) * opts.height + detail, 0, engine.groundY) });
    }
    hillCtx.save();
    hillCtx.beginPath();
    hillCtx.moveTo(left, engine.groundY + 1);
    ridge.forEach((p) => hillCtx.lineTo(p.x, p.y));
    hillCtx.lineTo(right, engine.groundY + 1);
    hillCtx.closePath();
    hillCtx.clip();
    const gradient = hillCtx.createLinearGradient(0, Math.min(...ridge.map((p) => p.y)), 0, engine.groundY);
    gradient.addColorStop(0, lit(palette, 0.95, opts.distance));
    gradient.addColorStop(1, lit(palette, 0.45, Math.min(1, opts.distance + 0.2)));
    hillCtx.fillStyle = gradient;
    hillCtx.fillRect(left, 0, right - left + 4, engine.groundY + 2);
    for (let i = 1; i < ridge.length; i++) {
      const p = ridge[i];
      const slope = (p.y - ridge[i - 1].y) / 3;
      const exposure = clamp(0.55 + slope * light.dirX * 0.45, 0, 1);
      const mottle = fbm(p.x / 65, p.y / 110, stroke.seed);
      hillCtx.strokeStyle = engine.withAlpha(lit(exposure > 0.5 ? '#899573' : '#203342', 0.7, opts.distance), opts.texture * 0.1 * mottle);
      hillCtx.lineWidth = 3.5;
      hillCtx.beginPath();
      hillCtx.moveTo(p.x, p.y);
      hillCtx.quadraticCurveTo(p.x + slope * 25, p.y + 80, p.x + slope * 60, engine.groundY);
      hillCtx.stroke();
    }
    const rnd = random(stroke.seed);
    const summit = Math.min(...ridge.map((p) => p.y));
    const snowAmount = opts.snowcaps ?? 0.25;
    const snowLine = summit + (engine.groundY - summit) * snowAmount * 0.55;
    if (snowAmount > 0) {
      hillCtx.fillStyle = lit('#edf3f4', 1, opts.distance * 0.6);
      hillCtx.beginPath(); hillCtx.moveTo(left, 0); hillCtx.lineTo(right, 0);
      for (let i = ridge.length - 1; i >= 0; i -= 3) {
        const p = ridge[i];
        hillCtx.lineTo(p.x, snowLine + (fbm(p.x / 45, 4, stroke.seed) - 0.5) * 35 + Math.sin(p.x / 17) * 5);
      }
      hillCtx.closePath(); hillCtx.fill();
    }
    hillCtx.fillStyle = lit('#233c2d', 0.65, opts.distance);
    const forestAmount = opts.forest ?? 0.45;
    for (let i = 2; i < ridge.length - 2; i += 3) {
      if (rnd() > forestAmount) continue;
      const p = ridge[i];
      for (let row = 0; row < 3; row++) {
        const y = p.y + 12 + row * (12 + rnd() * 18);
        if (y < snowLine + 8 && snowAmount > 0 || y > engine.groundY) continue;
        const size = (5 + rnd() * 10) * (1 - opts.distance * 0.65);
        const x = p.x + (rnd() - 0.5) * 10;
        hillCtx.beginPath(); hillCtx.moveTo(x, y - size);
        hillCtx.lineTo(x + size * 0.38, y); hillCtx.lineTo(x - size * 0.38, y);
        hillCtx.closePath(); hillCtx.fill();
      }
    }
    hillCtx.restore();
  }
  function renderHills() {
    hillCtx.clearRect(0, 0, engine.width, engine.height);
    const all = [...state.hill.strokes, ...(state.hill.current ? [state.hill.current] : [])];
    all.sort((a, b) => b.settings.distance - a.settings.distance).forEach(drawHill);
    engine.notifyLayer('hill');
  }

  const rockCtx = engine.layers.rock.ctx;
  const bankRock = document.createElement('canvas'), bankRockCtx = bankRock.getContext('2d');
  const rockWaterMask = document.createElement('canvas');
  rockWaterMask.width = 256; rockWaterMask.height = 128;
  const rockWaterCtx = rockWaterMask.getContext('2d', { willReadFrequently: true });
  let rockWaterPixels = null;
  function rockInWater(x, y) {
    if (!rockWaterPixels) return false;
    const px = clamp(Math.floor(x / engine.width * 256), 0, 255);
    const py = clamp(Math.floor(y / engine.height * 128), 0, 127);
    return rockWaterPixels[(py * 256 + px) * 4 + 3] > 80;
  }
  const rockCache = new Map();
  let reflectionRocks = [];
  let rockCachePixels = 0;
  const MAX_ROCK_CACHE_ENTRIES = 160;
  const MAX_ROCK_CACHE_PIXELS = 8000000;

  function rockHash(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed | 0, 362437);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function rockNoise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(
      lerp(rockHash(ix, iy, seed), rockHash(ix + 1, iy, seed), u),
      lerp(rockHash(ix, iy + 1, seed), rockHash(ix + 1, iy + 1, seed), u),
      v
    );
  }
  function rockFbm(x, y, seed) {
    return rockNoise(x, y, seed) * 0.57 + rockNoise(x * 2, y * 2, seed) * 0.28 + rockNoise(x * 4, y * 4, seed) * 0.15;
  }

  function clearRockCache() {
    rockCache.clear();
    rockCachePixels = 0;
  }

  function evictRockCache() {
    while (rockCache.size > MAX_ROCK_CACHE_ENTRIES || rockCachePixels > MAX_ROCK_CACHE_PIXELS) {
      const oldest = rockCache.keys().next().value;
      const entry = rockCache.get(oldest);
      if (!entry) break;
      rockCachePixels -= entry.pixels;
      rockCache.delete(oldest);
    }
  }

  function buildRockSprite(sw, sh, seed, opts, light, vertices) {
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(sw, sh);
    const cols = sw + 2;
    const heights = new Float32Array(cols * (sh + 2));
    for (let iy = 0; iy < sh + 2; iy++) {
      const fy = (iy - 1) / 18;
      const row = iy * cols;
      for (let ix = 0; ix < cols; ix++) {
        heights[row + ix] = rockFbm((ix - 1) / 18, fy, seed);
      }
    }
    const base = engine.parseColor({ granite: '#8c9190', sandstone: '#b59a72', basalt: '#535963' }[opts.palette]);
    const sun = engine.parseColor(light.lightColor), ambient = engine.parseColor(light.ambient);
    const mossColor = [80, 107, 47];
    const mutability = opts.roughness * 6;
    const mossThreshold = 1 - opts.moss * 0.75;
    const lightIntensity = light.intensity;
    const diffuseBase = (0.3 + lightIntensity * 0.7);
    const data = image.data;
    for (let py = 0; py < sh; py++) {
      const ny = py / sh * 2 - 1;
      const row = (py + 1) * cols;
      const prevRow = py * cols;
      const nextRow = (py + 2) * cols;
      for (let px = 0; px < sw; px++) {
        const nx = px / sw * 2 - 1;
        const n = heights[row + px + 1];
        const normalX = nx + (heights[row + px + 2] - heights[row + px]) * mutability;
        const normalY = ny + (heights[nextRow + px + 1] - heights[prevRow + px + 1]) * mutability;
        const dot = normalX * light.dirX - normalY * light.dirY + 0.4;
        const diffuse = dot > 0 ? dot / Math.sqrt(normalX * normalX + normalY * normalY + 1) : 0;
        const shade = (0.25 + diffuse * 0.7) * diffuseBase * (0.75 + n * 0.45);
        const moss = ny < 0.25 && n > mossThreshold;
        const index = (py * sw + px) * 4;
        const sunTerm = diffuse * lightIntensity * 0.12;
        for (let c = 0; c < 3; c++) {
          const albedo = moss ? mossColor[c] : base[c];
          data[index + c] = albedo * shade + sun[c] * sunTerm + ambient[c] * 0.1;
        }
        data[index + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    for (let i = 0; i < vertices.length; i++) {
      const p = vertices[i];
      const px = (1 + p.x) * 0.5 * sw;
      const py = (1 + p.y) * 0.5 * sh;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    return { canvas, pixels: sw * sh };
  }

  function rockSpriteFor(sw, sh, seed, opts, light, vertices) {
    const key = `${seed}|${sw}|${sh}|${opts.angularity}|${opts.roughness}|${opts.moss}|${opts.palette}|${light.dirX}|${light.dirY}|${light.intensity}|${light.lightColor}|${light.ambient}`;
    const cached = rockCache.get(key);
    if (cached) {
      rockCache.delete(key);
      rockCache.set(key, cached);
      return cached.canvas;
    }
    const entry = buildRockSprite(sw, sh, seed, opts, light, vertices);
    rockCache.set(key, entry);
    rockCachePixels += entry.pixels;
    evictRockCache();
    return entry.canvas;
  }

  function drawRock(pos, opts, seed, light) {
    const rnd = random(seed);
    const depth = clamp((pos.y - engine.groundY) / (engine.height - engine.groundY), 0, 1);
    const size = opts.size * (0.3 + depth * 0.7) * (0.7 + rnd() * 0.6);
    const rx = size * (0.5 + rnd() * 0.2), ry = size * (0.35 + rnd() * 0.22);
    const x = pos.x, y = pos.y;
    const vertices = [];
    for (let i = 0; i < 10; i++) {
      const angle = i / 10 * Math.PI * 2;
      const r = 1 - rnd() * opts.angularity * 0.25;
      vertices.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
    }
    const sw = Math.max(8, Math.ceil(rx * 2)), sh = Math.max(8, Math.ceil(ry * 2));
    const sprite = rockSpriteFor(sw, sh, seed, opts, light, vertices);
    if (rockInWater(x, y)) {
      const submerged = 0.2;
      const dryHeight = sh * (1 - submerged);
      rockCtx.drawImage(sprite, 0, 0, sw, dryHeight, x - rx, y - ry * 2, rx * 2, ry * 2 * (1 - submerged));
      rockCtx.save(); rockCtx.globalAlpha = 0.32;
      rockCtx.drawImage(sprite, 0, dryHeight, sw, sh - dryHeight, x - rx, y - ry * 2 * submerged, rx * 2, ry * 2 * submerged);
      rockCtx.globalAlpha = 0.5; rockCtx.strokeStyle = '#b6d0d6'; rockCtx.lineWidth = 1.2;
      rockCtx.beginPath(); rockCtx.ellipse(x, y - ry * 2 * submerged, rx * 0.85, Math.max(2, ry * 0.045), 0, 0, Math.PI); rockCtx.stroke();
      rockCtx.globalAlpha = 0.2;
      rockCtx.beginPath(); rockCtx.ellipse(x, y + 3, rx * 1.12, ry * 0.14, 0, 0, Math.PI * 2); rockCtx.stroke();
      rockCtx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        rockCtx.globalAlpha = 0.22 / i;
        rockCtx.beginPath();
        rockCtx.ellipse(x + i * 4, y + 3 + i * 4, rx * (1 + i * 0.17), ry * (0.12 + i * 0.035), 0, 0.15, Math.PI - 0.15);
        rockCtx.stroke();
      }
      rockCtx.restore(); return;
    }
    rockCtx.fillStyle = 'rgba(0,0,0,0.25)';
    rockCtx.beginPath(); rockCtx.ellipse(x, y + 2, rx * 1.12, ry * 0.23, 0, 0, Math.PI * 2); rockCtx.fill();
    rockCtx.drawImage(sprite, x - rx, y - ry * 2, rx * 2, ry * 2);
  }
  function renderRocks() {
    rockCtx.clearRect(0, 0, engine.width, engine.height);
    const rocks = [];
    for (const stroke of [...state.rock.strokes, ...(state.rock.current ? [state.rock.current] : [])]) {
      const opts = stroke.settings, rnd = random(stroke.seed);
      eachStamp(stroke, opts.size * (1.1 - opts.density * 0.75), (pos, index) => {
        if (pos.y < engine.groundY) return;
        rocks.push({ pos: { x: pos.x + (index ? (rnd() - 0.5) * opts.size * 0.6 : 0), y: clamp(pos.y + (index ? (rnd() - 0.5) * opts.size * 0.15 : 0), engine.groundY, engine.height) }, opts, seed: stroke.seed + index * 7919 });
      });
    }
    const light = engine.getLighting();
    reflectionRocks = rocks;
    for (const rock of rocks.sort((a, b) => a.pos.y - b.pos.y)) {
      if (rock.opts.bank) {
        if (bankRock.width !== engine.width || bankRock.height !== engine.height) { bankRock.width = engine.width; bankRock.height = engine.height; }
        bankRockCtx.clearRect(0, 0, engine.width, engine.height); bankRockCtx.drawImage(rockCtx.canvas, 0, 0);
        rockCtx.clearRect(0, 0, engine.width, engine.height);
        drawRock(rock.pos, rock.opts, rock.seed, light);
        rockCtx.globalCompositeOperation = 'destination-out';
        engine.getTool('tree')?.drawForegroundMask(rockCtx, rock.pos.y);
        rockCtx.globalCompositeOperation = 'destination-over'; rockCtx.drawImage(bankRock, 0, 0);
        rockCtx.globalCompositeOperation = 'source-over';
      } else drawRock(rock.pos, rock.opts, rock.seed, light);
    }
    engine.notifyLayer('rock');
  }

  const waterCtx = engine.layers.water.ctx;
  const mask = document.createElement('canvas'), reflection = document.createElement('canvas');
  const maskCtx = mask.getContext('2d'), reflectCtx = reflection.getContext('2d');
  const waterSurface = document.createElement('canvas'), waterSurfaceCtx = waterSurface.getContext('2d');
  const shore = document.createElement('canvas'), shoreCtx = shore.getContext('2d');
  const interior = document.createElement('canvas'), interiorCtx = interior.getContext('2d');
  const reflectedPixels = document.createElement('canvas');
  const reflectedPixelCtx = reflectedPixels.getContext('2d', { willReadFrequently: true });
  const bumpSurface = document.createElement('canvas'), bumpCtx = bumpSurface.getContext('2d');
  let reflectionData = null;
  const depthMask = document.createElement('canvas');
  const depthMaskCtx = depthMask.getContext('2d', { willReadFrequently: true });
  let depthPixels = null;
  const waterPerm = new Uint16Array(512);
  const waterShuffle = Array.from({ length: 256 }, (_, index) => index);
  const waterRandom = random(42819);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(waterRandom() * (i + 1));
    [waterShuffle[i], waterShuffle[j]] = [waterShuffle[j], waterShuffle[i]];
  }
  for (let i = 0; i < 512; i++) waterPerm[i] = waterShuffle[i & 255];
  function waterNoise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const grad = (hash, dx, dy) => {
      switch (hash & 7) {
        case 0: return dx + dy;
        case 1: return -dx + dy;
        case 2: return dx - dy;
        case 3: return -dx - dy;
        case 4: return dx;
        case 5: return -dx;
        case 6: return dy;
        default: return -dy;
      }
    };
    const a = waterPerm[ix & 255] + (iy & 255);
    const b = waterPerm[(ix + 1) & 255] + (iy & 255);
    return lerp(lerp(grad(waterPerm[a], fx, fy), grad(waterPerm[b], fx - 1, fy), u),
      lerp(grad(waterPerm[a + 1], fx, fy - 1), grad(waterPerm[b + 1], fx - 1, fy - 1), u), v);
  }
  function renderBumpWater(opts, sky, light, time) {
    const w = Math.min(512, engine.width);
    const groundHeight = engine.height - engine.groundY;
    const h = Math.max(1, Math.ceil(groundHeight * w / engine.width));
    if (bumpSurface.width !== w || bumpSurface.height !== h) { bumpSurface.width = w; bumpSurface.height = h; }
    const image = bumpCtx.createImageData(w, h), data = image.data;
    const cols = w + 2, heights = new Float32Array(cols * (h + 2));
    const scale = Math.max(80, opts.rippleScale * 14);
    const wind = engine.getWind().force;
    const drift = time * (0.12 + Math.abs(wind) * 0.04);
    for (let y = 0; y < h + 2; y++) {
      const depth = (y - 1) / h;
      const perspective = 0.22 + depth * 0.78;
      const ny = Math.log(1 + depth * 2) * groundHeight / (scale * 0.32) + drift * 0.4;
      for (let x = 0; x < cols; x++) {
        const nx = (x - 1) / w * engine.width / (scale * perspective) + drift + wind * 0.08;
        const bend = waterNoise(nx * 0.45 + 7, ny * 0.35 - drift * 0.15) * 0.3;
        heights[y * cols + x] = waterNoise(nx + bend, ny) * 0.78
          + waterNoise(nx * 1.8 - drift * 0.3, ny * 1.8 + bend) * 0.18
          + waterNoise(nx * 3.6 + drift * 0.2, ny * 3.6) * 0.04;
      }
    }
    const tint = engine.parseColor({ blue: '#294956', teal: '#2a5149', brown: '#4a4e39' }[opts.palette]);
    const sun = engine.parseColor(light.lightColor), haze = engine.parseColor(sky.hazeColor);
    const rw = reflectedPixels.width, rh = reflectedPixels.height;
    const amplitude = opts.ripple * (0.8 + Math.abs(wind) * 0.15);
    for (let y = 0; y < h; y++) {
      const depth = (y + 0.5) / h;
      const row = (y + 1) * cols;
      for (let x = 0; x < w; x++) {
        const calm = 0.35 + clamp(heights[row + x + 1] + 0.4, 0, 1) * 0.65;
        const distanceScale = 0.45 + depth * 0.55;
        const dx = (heights[row + x + 2] - heights[row + x]) * amplitude * 5 * calm * distanceScale;
        const dy = (heights[(y + 2) * cols + x + 1] - heights[y * cols + x + 1]) * amplitude * 5 * calm * distanceScale;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        const viewAngle = clamp((0.24 + depth * 0.38 + dy * 0.25) * inv, 0.02, 1);
        const fresnel = opts.reflection * (0.55 + Math.pow(1 - viewAngle, 3) * 0.45);
        const sx = clamp((x + 0.5) / w * rw + dx * (8 + depth * 24), 0, rw - 1.001);
        const sy = clamp(depth * rh + dy * (5 + depth * 20), 0, rh - 1.001);
        const x0 = Math.floor(sx), y0 = Math.floor(sy), tx = sx - x0, ty = sy - y0;
        const i0 = (y0 * rw + x0) * 4, i1 = i0 + 4, i2 = i0 + rw * 4, i3 = i2 + 4;
        const diffuse = clamp((-dx * light.dirX - dy * light.dirY + 0.7) * inv, 0, 1);
        const halfX = light.dirX * 0.3;
        const halfY = (light.dirY - (0.25 + depth * 0.45)) * 0.35;
        const halfLength = Math.sqrt(halfX * halfX + halfY * halfY + 1);
        const normalLight = clamp((-dx * halfX - dy * halfY + 1) * inv / halfLength, 0, 1);
        const glint = Math.pow(normalLight, 110);
        const sunPath = Math.exp(-Math.pow(((x + 0.5) / w - sky.sun.x) / (0.018 + depth * 0.09), 2));
        const shimmer = clamp(waterNoise(x * 0.17 + time * 0.8, y * 0.4 - time * 0.5) * 1.8 + 0.25, 0, 1);
        const crest = Math.pow(clamp(-dy * 1.2, 0, 1), 3) * opts.ripple;
        const waveShade = clamp((-dx * light.dirX - dy * light.dirY) * 0.09, -0.07, 0.07);
        const trough = clamp(dy * 0.25, 0, 0.1) * opts.ripple;
        const index = (y * w + x) * 4;
        const maskX = clamp(Math.floor((x + 0.5) / w * depthMask.width), 0, depthMask.width - 1);
        const maskY = clamp(Math.floor((engine.groundY + depth * groundHeight) / engine.height * depthMask.height), 0, depthMask.height - 1);
        const shoreDepth = depthPixels ? depthPixels[(maskY * depthMask.width + maskX) * 4 + 3] / 255 : 1;
        const shallows = Math.pow(1 - shoreDepth, 0.7) * (0.65 - opts.depth * 0.3);
        const bedNoise = waterNoise(x * 0.22, y * 0.35) * 8;
        for (let c = 0; c < 3; c++) {
          const reflected = lerp(lerp(reflectionData[i0 + c], reflectionData[i1 + c], tx),
            lerp(reflectionData[i2 + c], reflectionData[i3 + c], tx), ty);
          const body = tint[c] * (0.7 + light.intensity * 0.55) * (1 - opts.depth * depth * 0.25);
          const base = lerp(body, haze[c], Math.pow(1 - depth, 4) * 0.2);
          const surface = (base * (1 - fresnel) + reflected * fresnel) * (1 - trough + waveShade)
            + sun[c] * glint * sunPath * light.intensity * (0.15 + amplitude * 1.6) * (0.35 + shimmer * 0.65)
            + (diffuse - 0.65) * 8 * amplitude
            + haze[c] * crest * (0.06 + light.intensity * 0.1);
          const bed = [111, 93, 62][c] * (0.45 + light.intensity * 0.55) + bedNoise;
          data[index + c] = lerp(surface, bed, shallows);
        }
        data[index + 3] = 255;
      }
    }
    bumpCtx.putImageData(image, 0, 0);
    waterSurfaceCtx.drawImage(bumpSurface, 0, engine.groundY, engine.width, groundHeight);
    const sparkleRandom = random(87231);
    waterSurfaceCtx.save();
    waterSurfaceCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 100; i++) {
      const depth = sparkleRandom();
      const spread = 0.012 + depth * 0.07;
      const x = (sky.sun.x + (sparkleRandom() - 0.5) * spread * 2) * engine.width;
      const y = engine.groundY + depth * groundHeight;
      const phase = sparkleRandom() * Math.PI * 2;
      const pulse = Math.pow(Math.max(0, Math.sin(time * (1.2 + sparkleRandom()) + phase)), 10);
      const alpha = pulse * light.intensity * opts.ripple * 0.85;
      if (alpha < 0.08) continue;
      const length = (2 + sparkleRandom() * 9) * (0.3 + depth);
      waterSurfaceCtx.strokeStyle = engine.withAlpha(light.lightColor, alpha);
      waterSurfaceCtx.lineWidth = 0.6 + depth * 0.6;
      waterSurfaceCtx.beginPath(); waterSurfaceCtx.moveTo(x - length, y); waterSurfaceCtx.lineTo(x + length, y);
      if (pulse > 0.9 && i % 9 === 0) {
        waterSurfaceCtx.moveTo(x, y - length * 0.3); waterSurfaceCtx.lineTo(x, y + length * 0.3);
      }
      waterSurfaceCtx.stroke();
    }
    waterSurfaceCtx.restore();
  }
  let waterMaskDirty = true, reflectionDirty = true, lastWaterRender = 0;
  let waterWasDrawn = false;
  const REFLECT_SCALE = 2;
  function hasWater() {
    return state.water.strokes.length > 0 || Boolean(state.water.current);
  }
  function renderWater() {
    const opts = state.water.settings;
    if (!hasWater()) {
      if (waterWasDrawn) {
        waterCtx.clearRect(0, 0, engine.width, engine.height);
        waterWasDrawn = false;
        rockWaterPixels = null;
        state.rock.dirty = true;
        engine.notifyLayer('water');
      }
      return;
    }
    if (waterMaskDirty) {
      mask.width = engine.width; mask.height = engine.height;
      for (const stroke of [...state.water.strokes, ...(state.water.current ? [state.water.current] : [])]) {
        eachStamp(stroke, Math.max(4, stroke.settings.size * 0.08), (p) => {
          if (p.y < engine.groundY) return;
          const depth = clamp((p.y - engine.groundY) / (engine.height - engine.groundY), 0, 1);
          const rx = stroke.settings.size * 0.5 * (0.3 + depth * 0.7), ry = rx * (0.3 + depth * 0.3);
          maskCtx.save(); maskCtx.translate(p.x, p.y); maskCtx.scale(1, ry / rx);
          const edge = maskCtx.createRadialGradient(0, 0, rx * (1 - stroke.settings.softness * 0.45), 0, 0, rx);
          edge.addColorStop(0, '#fff'); edge.addColorStop(1, 'rgba(255,255,255,0)');
          maskCtx.fillStyle = edge; maskCtx.fillRect(-rx, -rx, rx * 2, rx * 2); maskCtx.restore();
        });
      }
      waterMaskDirty = false;
      depthMask.width = 384;
      depthMask.height = Math.max(1, Math.ceil(engine.height / engine.width * 384));
      depthMaskCtx.drawImage(mask, 0, 0, depthMask.width, depthMask.height);
      depthPixels = depthMaskCtx.getImageData(0, 0, depthMask.width, depthMask.height).data;
      rockWaterCtx.clearRect(0, 0, 256, 128);
      rockWaterCtx.drawImage(mask, 0, 0, 256, 128);
      rockWaterPixels = rockWaterCtx.getImageData(0, 0, 256, 128).data;
      state.rock.dirty = true;
      interior.width = shore.width = engine.width;
      interior.height = shore.height = engine.height;
      interiorCtx.drawImage(mask, 0, 0);
      interiorCtx.globalCompositeOperation = 'destination-in';
      for (const [x, y] of [[-10, 0], [10, 0], [0, -5], [0, 5]]) interiorCtx.drawImage(mask, x, y);
      interiorCtx.globalCompositeOperation = 'source-over';
      shoreCtx.drawImage(mask, 0, 0);
      shoreCtx.globalCompositeOperation = 'destination-out';
      shoreCtx.drawImage(interior, 0, 0);
      shoreCtx.globalCompositeOperation = 'source-in';
      shoreCtx.fillStyle = '#738a79';
      shoreCtx.fillRect(0, 0, engine.width, engine.height);
      shoreCtx.globalCompositeOperation = 'source-over';
    }
    waterCtx.clearRect(0, 0, engine.width, engine.height);
    if (reflectionDirty) {
      // The reflection is blurred by ripples, so half resolution is plenty
      // and cuts the per-update compositing cost by roughly four times.
      const rw = Math.max(1, Math.ceil(engine.width / REFLECT_SCALE));
      const rh = Math.max(1, Math.ceil((engine.height - engine.groundY) / REFLECT_SCALE));
      reflection.width = rw; reflection.height = rh;
      const sky = engine.getSky();
      reflectCtx.save();
      reflectCtx.translate(0, rh); reflectCtx.scale(1, -1);
      reflectCtx.drawImage(engine.layers.bg.canvas, 0, 0, engine.width, engine.groundY, 0, 0, rw, rh);
      reflectCtx.restore();
      // Separate source excludes water itself, preventing reflection feedback.
      reflectCtx.save();
      reflectCtx.scale(1 / REFLECT_SCALE, 1 / REFLECT_SCALE);
      reflectCtx.translate(0, engine.groundY); reflectCtx.scale(1, -1);
      for (const name of ['cloud', 'hill', 'scenery', 'wood', 'leaf', 'folliage']) {
        reflectCtx.drawImage(engine.layers[name].canvas, 0, 0);
      }
      reflectCtx.restore();
      const light = engine.getLighting();
      reflectCtx.save(); reflectCtx.scale(1 / REFLECT_SCALE, 1 / REFLECT_SCALE);
      for (const rock of reflectionRocks) {
        if (!rockInWater(rock.pos.x, rock.pos.y)) continue;
        const rnd = random(rock.seed);
        const depth = clamp((rock.pos.y - engine.groundY) / (engine.height - engine.groundY), 0, 1);
        const size = rock.opts.size * (0.3 + depth * 0.7) * (0.7 + rnd() * 0.6);
        const rx = size * (0.5 + rnd() * 0.2), ry = size * (0.35 + rnd() * 0.22);
        const vertices = Array.from({ length: 10 }, (_, i) => {
          const angle = i / 10 * Math.PI * 2, r = 1 - rnd() * rock.opts.angularity * 0.25;
          return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
        });
        const sprite = rockSpriteFor(Math.max(8, Math.ceil(rx * 2)), Math.max(8, Math.ceil(ry * 2)), rock.seed, rock.opts, light, vertices);
        reflectCtx.save();
        reflectCtx.translate(rock.pos.x, rock.pos.y - engine.groundY - ry * 0.4);
        reflectCtx.scale(1, -0.65); reflectCtx.globalAlpha = 0.65;
        reflectCtx.drawImage(sprite, -rx, -ry * 1.6, rx * 2, ry * 1.6);
        reflectCtx.restore();
      }
      reflectCtx.restore();
      reflectedPixels.width = Math.min(640, reflection.width);
      reflectedPixels.height = Math.max(2, Math.ceil(reflection.height * reflectedPixels.width / reflection.width));
      reflectedPixelCtx.drawImage(reflection, 0, 0, reflectedPixels.width, reflectedPixels.height);
      reflectionData = reflectedPixelCtx.getImageData(0, 0, reflectedPixels.width, reflectedPixels.height).data;
      reflectionDirty = false;
    }
    const sky = engine.getSky(), light = engine.getLighting();
    if (waterSurface.width !== engine.width || waterSurface.height !== engine.height) {
      waterSurface.width = engine.width; waterSurface.height = engine.height;
    }
    waterSurfaceCtx.clearRect(0, 0, engine.width, engine.height);
    const groundHeight = engine.height - engine.groundY;
    const time = performance.now() / 1000;
    renderBumpWater(opts, sky, light, time);
    waterSurfaceCtx.globalCompositeOperation = 'destination-in';
    waterSurfaceCtx.drawImage(mask, 0, 0);
    waterSurfaceCtx.globalCompositeOperation = 'source-over';
    waterSurfaceCtx.globalAlpha = 0.45;
    waterSurfaceCtx.drawImage(shore, 0, 0);
    waterSurfaceCtx.globalAlpha = 1;
    waterCtx.save(); waterCtx.beginPath(); waterCtx.rect(0, engine.groundY, engine.width, groundHeight); waterCtx.clip();
    waterCtx.drawImage(waterSurface, 0, 0); waterCtx.restore();
    waterWasDrawn = true;
    engine.notifyLayer('water');
  }

  const renders = { hill: renderHills, rock: renderRocks, water: renderWater };
  for (const [id, def] of Object.entries(defs)) {
    const s = state[id];
    function redraw() { if (id === 'water') waterMaskDirty = true; renders[id](); s.dirty = false; }
    function append(pos) {
      if (!s.current) return;
      const p = { x: clamp(pos.x, 0, engine.width) / engine.width, y: clamp(pos.y, 0, engine.height) / engine.height };
      const last = s.current.points[s.current.points.length - 1];
      if (Math.hypot((p.x - last.x) * engine.width, (p.y - last.y) * engine.height) < 3) return;
      s.current.points.push(p); s.dirty = true;
    }
    function finish(pos, event) {
      if (!s.current) return;
      if (event?.type !== 'pointercancel') { if (pos) append(pos); s.strokes.push(s.current); }
      s.current = null; redraw();
    }
    engine.registerTool(id, {
      label: def.label, hint: def.hint,
      serialize: () => ({ settings: { ...s.settings }, strokes: JSON.parse(JSON.stringify(s.strokes)) }),
      restore(data) { Object.assign(s.settings, data.settings); s.strokes = data.strokes || []; s.current = null; redraw(); },
      getObjects() {
        return s.strokes.map((stroke, index) => {
          const points = pointsOf(stroke), margin = (stroke.settings.size || 30) * 0.6;
          return { id: index, label: def.label, depth: Math.max(...points.map((p) => p.y)),
            x0: Math.min(...points.map((p) => p.x)) - margin, x1: Math.max(...points.map((p) => p.x)) + margin,
            y0: Math.min(...points.map((p) => p.y)) - margin, y1: Math.max(...points.map((p) => p.y)) + margin };
        });
      },
      transformObject(index, { dx = 0, dy = 0, scale = 1, x = 0, y = 0 }) {
        const stroke = s.strokes[index]; if (!stroke) return;
        for (const p of stroke.points) { p.x = (x + (p.x * engine.width - x) * scale + dx) / engine.width;
          p.y = (y + (p.y * engine.height - y) * scale + dy) / engine.height; }
        if (stroke.settings.size) stroke.settings.size *= scale;
        redraw();
      },
      deleteObject(index) { s.strokes.splice(index, 1); redraw(); },
      varyObject(index) {
        const stroke = s.strokes[index]; if (!stroke) return;
        stroke.seed = Math.floor(Math.random() * 1000000); redraw();
      },
      addStroke(points, patch = {}) {
        s.strokes.push({ seed: Math.floor(Math.random() * 1000000), settings: { ...s.settings, ...patch },
          points: points.map((p) => ({ x: p.x / engine.width, y: p.y / engine.height })) }); redraw();
      },
      getWaterAnchors() {
        if (id !== 'water') return [];
        const anchors = [];
        for (const stroke of s.strokes) eachStamp(stroke, Math.max(30, stroke.settings.size * 0.4), (pos) => {
          if (pos.y >= engine.groundY && anchors.length < 160) anchors.push({ ...pos, size: stroke.settings.size });
        });
        return anchors;
      },
      onPointerDown(pos, event) {
        if (event.button !== 0 || (id !== 'hill' && pos.y < engine.groundY)) return;
        s.current = { seed: Math.floor(Math.random() * 1000000), settings: { ...s.settings }, points: [{ x: clamp(pos.x, 0, engine.width) / engine.width, y: clamp(pos.y, 0, engine.height) / engine.height }] };
        s.dirty = true;
      },
      onPointerMove: append, onPointerUp: finish, onDeactivate() { finish(); },
      onResize() { if (id === 'rock') clearRockCache(); redraw(); },
      onReset() { s.current = null; s.strokes = []; if (id === 'rock') clearRockCache(); redraw(); },
      setSettings(patch) {
        for (const [key, , min, max] of def.controls) if (Number.isFinite(patch[key])) s.settings[key] = clamp(patch[key], min, max);
        if (Object.hasOwn(def.palettes, patch.palette)) s.settings.palette = patch.palette;
        if (id === 'water') s.dirty = true;
      },
      actions: {
        undoStroke() { s.current = null; s.strokes.pop(); redraw(); },
        clear() { s.current = null; s.strokes = []; redraw(); }
      },
      tick(time = performance.now()) {
        if (id === 'water' && hasWater() && time - lastWaterRender > 180) s.dirty = true;
        if (!s.dirty) return;
        if (id === 'water' && !s.current && time - lastWaterRender < 180) return;
        if (id === 'water') { if (s.current) waterMaskDirty = true; lastWaterRender = time; }
        renders[id](); s.dirty = false;
      }
    });
  }
  engine.on('skychange', () => {
    if (state.hill.strokes.length || state.hill.current) renderHills();
    clearRockCache();
    if (state.rock.strokes.length || state.rock.current) renderRocks();
    if (hasWater()) { reflectionDirty = true; state.water.dirty = true; }
  });
  engine.on('layerchange', (name) => {
    if (name === 'wood' && state.rock.strokes.some((stroke) => stroke.settings.bank)) state.rock.dirty = true;
    if (name !== 'water' && name !== 'snow' && hasWater()) { reflectionDirty = true; state.water.dirty = true; }
  });
  engine.on('beforeexport', () => {
    if (state.water.dirty) { renderWater(); state.water.dirty = false; }
  });
  let lastWindWater = 0;
  engine.on('windchange', () => {
    const now = performance.now();
    if (hasWater() && now - lastWindWater > 600) { state.water.dirty = true; lastWindWater = now; }
  });
})();
