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
        ['texture', 'Surface Texture', 0, 1, 0.05, 0.5, '%']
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
    hillCtx.restore();
  }
  function renderHills() {
    hillCtx.clearRect(0, 0, engine.width, engine.height);
    const all = [...state.hill.strokes, ...(state.hill.current ? [state.hill.current] : [])];
    all.sort((a, b) => b.settings.distance - a.settings.distance).forEach(drawHill);
    engine.notifyLayer('hill');
  }

  const rockCtx = engine.layers.rock.ctx;
  const rockSprite = document.createElement('canvas');
  const rockSpriteCtx = rockSprite.getContext('2d');
  function drawRock(pos, opts, seed) {
    const rnd = random(seed), light = engine.getLighting();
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
    rockCtx.save();
    // Contact shadows anchor the boulder to the ground plane.
    rockCtx.fillStyle = 'rgba(0,0,0,0.25)';
    rockCtx.beginPath(); rockCtx.ellipse(x, y + 2, rx * 1.12, ry * 0.23, 0, 0, Math.PI * 2); rockCtx.fill();
    rockCtx.beginPath();
    vertices.forEach((p, i) => { const px = x + p.x * rx, py = y - ry + p.y * ry; i ? rockCtx.lineTo(px, py) : rockCtx.moveTo(px, py); });
    rockCtx.closePath(); rockCtx.clip();
    const sw = Math.max(8, Math.ceil(rx * 2)), sh = Math.max(8, Math.ceil(ry * 2));
    rockSprite.width = sw; rockSprite.height = sh;
    const image = rockSpriteCtx.createImageData(sw, sh);
    const base = engine.parseColor({ granite: '#8c9190', sandstone: '#b59a72', basalt: '#535963' }[opts.palette]);
    const sun = engine.parseColor(light.lightColor), ambient = engine.parseColor(light.ambient);
    for (let py = 0; py < sh; py++) for (let px = 0; px < sw; px++) {
      const nx = px / sw * 2 - 1, ny = py / sh * 2 - 1;
      const n = fbm(px / 18, py / 18, seed);
      const dx = (fbm((px + 1) / 18, py / 18, seed) - fbm((px - 1) / 18, py / 18, seed)) * opts.roughness * 6;
      const dy = (fbm(px / 18, (py + 1) / 18, seed) - fbm(px / 18, (py - 1) / 18, seed)) * opts.roughness * 6;
      const normalX = nx + dx, normalY = ny + dy;
      const diffuse = Math.max(0, (normalX * light.dirX - normalY * light.dirY + 0.4) / Math.hypot(normalX, normalY, 1));
      const shade = (0.25 + diffuse * 0.7) * (0.3 + light.intensity * 0.7) * (0.75 + n * 0.45);
      const moss = ny < 0.25 && n > 1 - opts.moss * 0.75;
      const index = (py * sw + px) * 4;
      for (let c = 0; c < 3; c++) image.data[index + c] = (moss ? [80, 107, 47][c] : base[c]) * shade + sun[c] * diffuse * light.intensity * 0.12 + ambient[c] * 0.1;
      image.data[index + 3] = 255;
    }
    rockSpriteCtx.putImageData(image, 0, 0);
    rockCtx.drawImage(rockSprite, x - rx, y - ry * 2, rx * 2, ry * 2);
    rockCtx.restore();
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
    rocks.sort((a, b) => a.pos.y - b.pos.y).forEach((rock) => drawRock(rock.pos, rock.opts, rock.seed));
    engine.notifyLayer('rock');
  }

  const waterCtx = engine.layers.water.ctx;
  const mask = document.createElement('canvas'), reflection = document.createElement('canvas');
  const maskCtx = mask.getContext('2d'), reflectCtx = reflection.getContext('2d');
  const waterSurface = document.createElement('canvas'), waterSurfaceCtx = waterSurface.getContext('2d');
  let waterMaskDirty = true, reflectionDirty = true, lastWaterRender = 0;
  function renderWater() {
    const opts = state.water.settings;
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
    }
    waterCtx.clearRect(0, 0, engine.width, engine.height);
    if (!state.water.strokes.length && !state.water.current) return engine.notifyLayer('water');
    if (reflectionDirty) {
      reflection.width = engine.width; reflection.height = engine.height;
      const sky = engine.getSky();
      const gradient = reflectCtx.createLinearGradient(0, 0, 0, engine.groundY);
      sky.sky.forEach((color, i) => gradient.addColorStop(i / 3, color));
      reflectCtx.fillStyle = gradient; reflectCtx.fillRect(0, 0, engine.width, engine.height);
      const sx = sky.sun.x * engine.width, sy = sky.sun.y * engine.groundY;
      const glow = reflectCtx.createRadialGradient(sx, sy, 0, sx, sy, engine.width * 0.1);
      glow.addColorStop(0, engine.withAlpha(sky.sun.color, 0.9)); glow.addColorStop(1, engine.withAlpha(sky.sun.color, 0));
      reflectCtx.fillStyle = glow; reflectCtx.fillRect(0, 0, engine.width, engine.height);
      // Separate source excludes water itself, preventing reflection feedback.
      for (const name of ['cloud', 'hill', 'wood', 'leaf', 'folliage', 'rock']) reflectCtx.drawImage(engine.layers[name].canvas, 0, 0);
      reflectionDirty = false;
    }
    const sky = engine.getSky(), light = engine.getLighting();
    waterSurface.width = engine.width; waterSurface.height = engine.height;
    const tint = { blue: '#254c66', teal: '#215452', brown: '#514d30' }[opts.palette];
    const gradient = waterSurfaceCtx.createLinearGradient(0, engine.groundY, 0, engine.height);
    gradient.addColorStop(0, engine.mixColor(sky.hazeColor, lit(tint, 0.9), opts.depth * 0.6));
    gradient.addColorStop(1, lit(tint, 0.75 - opts.depth * 0.3));
    waterSurfaceCtx.fillStyle = gradient;
    waterSurfaceCtx.fillRect(0, engine.groundY, engine.width, engine.height - engine.groundY);
    const groundHeight = engine.height - engine.groundY;
    waterSurfaceCtx.globalAlpha = opts.reflection * (0.85 - opts.depth * 0.25);
    for (let y = Math.floor(engine.groundY); y < engine.height; y += 2) {
      const depth = (y - engine.groundY) / groundHeight;
      const sy = clamp(engine.groundY - depth * engine.groundY, 0, reflection.height - 2);
      const ripple = Math.sin(y / opts.rippleScale * Math.PI * 2) * opts.ripple * (2 + depth * 14);
      waterSurfaceCtx.drawImage(reflection, 0, sy, engine.width, 2, ripple, y, engine.width, 2);
    }
    waterSurfaceCtx.globalAlpha = 1;
    const rnd = random(7391);
    for (let i = 0; i < 1000; i++) {
      const x = rnd() * engine.width, y = engine.groundY + rnd() * groundHeight;
      const depth = (y - engine.groundY) / groundHeight;
      const nearSun = Math.exp(-Math.pow((x - sky.sun.x * engine.width) / (60 + depth * 180), 2));
      waterSurfaceCtx.fillStyle = engine.withAlpha(light.lightColor, (0.02 + nearSun * 0.25 * light.intensity) * opts.ripple);
      waterSurfaceCtx.fillRect(x, y, (3 + rnd() * opts.rippleScale) * (0.3 + depth), 0.6 + depth);
    }
    waterSurfaceCtx.globalCompositeOperation = 'destination-in';
    waterSurfaceCtx.drawImage(mask, 0, 0);
    waterSurfaceCtx.globalCompositeOperation = 'source-over';
    waterCtx.save(); waterCtx.beginPath(); waterCtx.rect(0, engine.groundY, engine.width, groundHeight); waterCtx.clip();
    waterCtx.drawImage(waterSurface, 0, 0); waterCtx.restore();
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
      onPointerDown(pos, event) {
        if (event.button !== 0 || (id !== 'hill' && pos.y < engine.groundY)) return;
        s.current = { seed: Math.floor(Math.random() * 1000000), settings: { ...s.settings }, points: [{ x: clamp(pos.x, 0, engine.width) / engine.width, y: clamp(pos.y, 0, engine.height) / engine.height }] };
        s.dirty = true;
      },
      onPointerMove: append, onPointerUp: finish, onDeactivate() { finish(); },
      onResize: redraw,
      onReset() { s.current = null; s.strokes = []; redraw(); },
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
        if (!s.dirty) return;
        if (id === 'water' && !s.current && time - lastWaterRender < 120) return;
        if (id === 'water') { if (s.current) waterMaskDirty = true; lastWaterRender = time; }
        renders[id](); s.dirty = false;
      }
    });
  }
  engine.on('skychange', () => {
    renderHills(); renderRocks(); reflectionDirty = true; state.water.dirty = true;
  });
  engine.on('layerchange', (name) => {
    if (name !== 'water') { reflectionDirty = true; state.water.dirty = true; }
  });
  engine.on('beforeexport', () => {
    if (state.water.dirty) { renderWater(); state.water.dirty = false; }
  });
})();
