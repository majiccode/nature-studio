(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const layer = engine.layers.scenery.ctx;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const types = {
    bush: { label: 'Bushes', hint: 'Click or sweep the ground for natural bush clumps', size: 110, color: '#507948' },
    reeds: { label: 'Reeds', hint: 'Paint reed clumps along the water’s edge', size: 120, color: '#82945a' },
    fern: { label: 'Ferns', hint: 'Click or sweep beneath trees for fern clumps', size: 95, color: '#4f8754' },
    log: { label: 'Logs', hint: 'Drag to place a fallen log; logs in water become driftwood', size: 32, color: '#78604a' },
    waterfall: { label: 'Waterfalls', hint: 'Drag downward for a waterfall with foam and spray', size: 65, color: '#d2e9ee' },
    rapids: { label: 'Rapids', hint: 'Brush painted water around rocks for foam and ripples', size: 110, color: '#d2e9ee' }
  };
  const objects = [];
  let nextId = 1, current = null, dirty = true, clock = 0, lastTime = null, lastRender = -Infinity;
  let sprites = new Map(), waterDirty = true, waterPixels = null;
  const waterSample = document.createElement('canvas'); waterSample.width = 192; waterSample.height = 96;
  const waterCtx = waterSample.getContext('2d', { willReadFrequently: true });
  const settings = Object.fromEntries(Object.entries(types).map(([id, type]) => [id, { size: type.size, color: type.color, density: 0.6 }]));
  function random(seed) {
    return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  }
  function refreshWater() {
    waterCtx.clearRect(0, 0, 192, 96);
    waterCtx.drawImage(engine.layers.water.canvas, 0, 0, 192, 96);
    waterPixels = waterCtx.getImageData(0, 0, 192, 96).data;
    waterDirty = false;
  }
  function onWater(x, y) {
    const px = clamp(Math.floor(x / engine.width * 192), 0, 191);
    const py = clamp(Math.floor(y / engine.height * 96), 0, 95);
    return waterPixels && waterPixels[(py * 192 + px) * 4 + 3] > 65;
  }
  function world(object) {
    return object.points.map((p) => ({ x: p.x * engine.width, y: p.y * engine.height }));
  }
  function depthScale(y) {
    return 0.35 + clamp((y - engine.groundY) / Math.max(1, engine.height - engine.groundY), 0, 1) * 0.65;
  }
  function objectBounds(object) {
    const points = world(object), root = points[0];
    const size = object.settings.size * depthScale(root.y);
    const margin = object.type === 'log' ? size : size * 1.25;
    return { id: object.id, label: types[object.type].label, depth: Math.max(...points.map((p) => p.y)),
      x0: Math.min(...points.map((p) => p.x)) - margin, x1: Math.max(...points.map((p) => p.x)) + margin,
      y0: Math.min(...points.map((p) => p.y)) - margin, y1: Math.max(...points.map((p) => p.y)) + margin * 0.5 };
  }
  function drawPlant(ctx, object, light) {
    const root = world(object)[0], rnd = random(object.seed), size = object.settings.size * depthScale(root.y);
    const color = engine.mixColor(light.shadowColor, object.settings.color, 0.35 + light.intensity * 0.65);
    ctx.save(); ctx.translate(root.x, root.y);
    ctx.fillStyle = 'rgba(12,20,14,0.18)'; ctx.beginPath(); ctx.ellipse(0, 2, size * 0.65, size * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    if (object.type === 'bush') {
      const count = 18 + Math.round(object.settings.density * 24);
      const patches = Array.from({ length: count }, () => ({ x: (rnd() - 0.5) * size * 1.3,
        y: -rnd() * size * 0.7, r: size * (0.1 + rnd() * 0.17), tone: rnd() }));
      patches.sort((a, b) => a.y - b.y);
      ctx.strokeStyle = engine.mixColor(color, '#443a29', 0.6); ctx.lineWidth = Math.max(1, size * 0.018);
      for (const patch of patches) {
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(patch.x * 0.6, -size * 0.2, patch.x, patch.y); ctx.stroke();
        ctx.fillStyle = engine.mixColor(color, patch.y < -size * 0.35 ? '#a5b96d' : '#172f25', patch.tone * 0.28);
        ctx.beginPath(); ctx.ellipse(patch.x, patch.y, patch.r, patch.r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = engine.withAlpha(light.lightColor, 0.1 * light.intensity);
        ctx.beginPath(); ctx.ellipse(patch.x - patch.r * 0.15, patch.y - patch.r * 0.35, patch.r * 0.55, patch.r * 0.2, -0.3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (object.type === 'reeds') {
      for (let i = 0; i < 12 + object.settings.density * 22; i++) {
        const x = (rnd() - 0.5) * size * 0.7, height = size * (0.55 + rnd() * 0.65), bend = (rnd() - 0.5) * size * 0.25;
        ctx.strokeStyle = engine.mixColor(color, '#c5b875', rnd() * 0.3); ctx.lineWidth = 0.8 + size * 0.009;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + bend * 0.25, -height * 0.6, x + bend, -height); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, -height * 0.28); ctx.quadraticCurveTo(x + size * 0.18, -height * 0.5, x + size * 0.25, -height * 0.48); ctx.stroke();
        if (rnd() > 0.4) {
          ctx.strokeStyle = engine.mixColor('#604733', light.shadowColor, 0.25); ctx.lineWidth = Math.max(2, size * 0.035); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x + bend, -height); ctx.lineTo(x + bend, -height + size * 0.13); ctx.stroke();
        }
      }
    } else {
      for (let frond = 0; frond < 8 + object.settings.density * 5; frond++) {
        const angle = -Math.PI * 0.9 + rnd() * Math.PI * 0.8, length = size * (0.55 + rnd() * 0.55);
        const tip = { x: Math.cos(angle) * length, y: Math.sin(angle) * length };
        ctx.strokeStyle = color; ctx.lineWidth = Math.max(0.8, size * 0.013);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(tip.x * 0.3, tip.y * 0.9, tip.x, tip.y); ctx.stroke();
        for (let i = 1; i < 12; i++) {
          const t = i / 12, x = tip.x * t, y = tip.y * (1.8 * t - 0.8 * t * t);
          const span = Math.sin(t * Math.PI) * size * 0.13;
          for (const side of [-1, 1]) {
            ctx.fillStyle = engine.mixColor(color, '#b3c675', t * 0.18);
            ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + side * span, y + span * 0.1, x + side * span, y - span * 0.65);
            ctx.quadraticCurveTo(x + side * span * 0.35, y - span * 0.25, x, y); ctx.fill();
          }
        }
      }
    }
    ctx.restore();
  }
  function drawLog(ctx, object, light) {
    const points = world(object), a = points[0], b = points.at(-1), rnd = random(object.seed);
    const radius = object.settings.size * depthScale(Math.max(a.y, b.y)) * 0.5;
    const length = Math.max(radius * 3, Math.hypot(b.x - a.x, b.y - a.y));
    const angle = Math.atan2(b.y - a.y, b.x - a.x), wet = onWater((a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(angle);
    ctx.lineCap = 'round'; ctx.strokeStyle = wet ? 'rgba(176,205,215,0.15)' : 'rgba(12,15,10,0.25)'; ctx.lineWidth = radius * 2.5;
    ctx.beginPath(); ctx.moveTo(0, radius * 0.45); ctx.lineTo(length, radius * 0.45); ctx.stroke();
    const gradient = ctx.createLinearGradient(0, -radius, 0, radius);
    const bark = engine.mixColor(light.shadowColor, object.settings.color, 0.3 + light.intensity * 0.7);
    gradient.addColorStop(0, engine.mixColor(bark, '#b5a27c', 0.3)); gradient.addColorStop(0.4, bark); gradient.addColorStop(1, engine.mixColor(bark, '#231e19', 0.55));
    ctx.strokeStyle = gradient; ctx.lineWidth = radius * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(length, 0); ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const y = (rnd() - 0.5) * radius * 1.7;
      ctx.strokeStyle = engine.withAlpha(rnd() > 0.5 ? '#241b16' : '#c3b293', 0.25); ctx.lineWidth = 0.7 + rnd();
      ctx.beginPath(); ctx.moveTo(rnd() * length * 0.1, y); ctx.bezierCurveTo(length * 0.3, y + rnd() * 3, length * 0.7, y - 2, length, y); ctx.stroke();
    }
    ctx.fillStyle = engine.mixColor('#b99c70', light.shadowColor, 0.25); ctx.beginPath(); ctx.ellipse(length, 0, radius * 0.35, radius, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(79,53,32,0.45)'; ctx.lineWidth = 0.7;
    for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.ellipse(length, 0, radius * 0.35 * i / 5, radius * i / 5, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = engine.mixColor('#536940', light.shadowColor, 0.2); ctx.lineWidth = radius * 0.45;
    ctx.beginPath(); ctx.moveTo(length * 0.2, -radius * 0.65); ctx.lineTo(length * (0.45 + rnd() * 0.3), -radius * 0.65); ctx.stroke();
    if (wet) {
      ctx.fillStyle = 'rgba(96,150,166,0.35)'; ctx.fillRect(-radius * 0.2, radius * 0.45, length + radius * 0.4, radius * 0.55);
      ctx.strokeStyle = 'rgba(211,232,233,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, radius * 0.5); ctx.lineTo(length, radius * 0.5); ctx.stroke();
    }
    ctx.restore();
  }
  function sprite(object) {
    if (sprites.has(object.id)) return sprites.get(object.id);
    const bounds = objectBounds(object), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(bounds.x1 - bounds.x0)); canvas.height = Math.max(1, Math.ceil(bounds.y1 - bounds.y0));
    const ctx = canvas.getContext('2d'); ctx.translate(-bounds.x0, -bounds.y0);
    const light = engine.getLighting();
    if (object.type === 'log') drawLog(ctx, object, light); else drawPlant(ctx, object, light);
    const result = { ...bounds, canvas }; sprites.set(object.id, result); return result;
  }
  function redraw() {
    if (waterDirty) refreshWater();
    layer.clearRect(0, 0, engine.width, engine.height);
    for (const object of [...objects, ...(current ? [current] : [])].sort((a, b) => objectBounds(a).depth - objectBounds(b).depth)) {
      if (object.type === 'waterfall' || object.type === 'rapids') continue;
      const s = sprite(object); layer.drawImage(s.canvas, s.x0, s.y0);
    }
    dirty = false; engine.notifyLayer('scenery');
  }
  function add(type, points) {
    if (type === 'reeds') {
      const anchors = engine.getHabitat().water;
      points = points.map((point) => {
        const anchor = anchors.reduce((nearest, item) => !nearest || Math.hypot(item.x - point.x, item.y - point.y)
          < Math.hypot(nearest.x - point.x, nearest.y - point.y) ? item : nearest, null);
        if (!anchor || Math.hypot(anchor.x - point.x, anchor.y - point.y) > settings.reeds.size * 1.5) return point;
        const side = point.x < anchor.x ? -1 : 1;
        return { x: anchor.x + side * anchor.size * depthScale(anchor.y) * 0.42, y: anchor.y };
      });
    }
    const object = { id: nextId++, type, seed: Math.floor(Math.random() * 1e9), settings: { ...settings[type] },
      points: points.map((p) => ({ x: p.x / engine.width, y: p.y / engine.height })) };
    objects.push(object); dirty = true; engine.requestOverlay(); return object;
  }
  const panel = document.getElementById('studioPanel');
  const group = panel.querySelector('[data-brush]').parentElement;
  for (const [id, type] of Object.entries(types)) {
    const button = document.createElement('button'); button.className = 'action-btn'; button.dataset.brush = id;
    button.textContent = type.label; button.setAttribute('aria-pressed', 'false'); group.appendChild(button);
    button.onclick = () => engine.setActiveTool(id);
    engine.registerTool(id, {
      label: type.label, hint: type.hint,
      onPointerDown(pos, event) {
        if (event.button !== 0 || (id !== 'waterfall' && pos.y < engine.groundY)) return;
        if (waterDirty) refreshWater();
        if (id === 'rapids' && !onWater(pos.x, pos.y)) return;
        current = { id: -1, type: id, seed: Math.floor(Math.random() * 1e9), settings: { ...settings[id] },
          points: [{ x: pos.x / engine.width, y: pos.y / engine.height }] }; dirty = true;
      },
      onPointerMove(pos) {
        if (!current || current.type !== id) return;
        if (['log', 'waterfall'].includes(id)) {
          current.points[1] = { x: pos.x / engine.width, y: pos.y / engine.height };
        } else {
          const p = current.points.at(-1);
          if (Math.hypot(pos.x - p.x * engine.width, pos.y - p.y * engine.height) < settings[id].size * 0.7) return;
          current.points.push({ x: pos.x / engine.width, y: pos.y / engine.height });
        }
        sprites.delete(-1); dirty = true; engine.requestOverlay();
      },
      onPointerUp(pos, event) {
        if (!current || current.type !== id) return;
        if (event?.type !== 'pointercancel') {
          const points = world(current);
          if (['log', 'waterfall'].includes(id)) {
            if (points.length < 2) points.push({ x: points[0].x + (id === 'log' ? settings[id].size * 5 : 0), y: points[0].y + (id === 'waterfall' ? 140 : 0) });
            add(id, points);
          } else for (const p of points.slice(0, 30)) if (id !== 'rapids' || onWater(p.x, p.y)) add(id, [p]);
        }
        current = null; sprites.delete(-1); dirty = true; engine.requestOverlay();
      },
      onDeactivate() { current = null; sprites.delete(-1); dirty = true; },
      setSettings(patch) {
        if (Number.isFinite(patch.size)) settings[id].size = clamp(patch.size, 12, 300);
        if (Number.isFinite(patch.density)) settings[id].density = clamp(patch.density, 0.1, 1);
        if (/^#[0-9a-f]{6}$/i.test(patch.color)) settings[id].color = patch.color;
      }
    });
  }
  const controls = document.createElement('section'); controls.className = 'panel-section';
  controls.innerHTML = `<h3 class="section-title">Scenery brush</h3><div class="control"><div class="control-head"><label for="scenerySize">Size</label><span id="scenerySizeValue" class="value">110 px</span></div><input id="scenerySize" type="range" min="12" max="300" step="1" value="110"></div><div class="control"><div class="control-head"><label for="sceneryDensity">Detail / Spray</label><span id="sceneryDensityValue" class="value">60%</span></div><input id="sceneryDensity" type="range" min="10" max="100" step="5" value="60"></div><div class="control"><div class="control-head"><label for="sceneryColor">Colour</label><input id="sceneryColor" type="color" value="#507948"></div></div><p class="pipeline-note" id="sceneryHint">Choose a scenery brush above. Logs automatically become partly submerged driftwood in painted water.</p>`;
  panel.querySelector('.panel-body').appendChild(controls);
  function sync() {
    const id = engine.activeToolId;
    if (!types[id]) return;
    const opts = settings[id];
    document.getElementById('scenerySize').value = opts.size; document.getElementById('scenerySizeValue').textContent = `${opts.size} px`;
    document.getElementById('sceneryDensity').value = opts.density * 100; document.getElementById('sceneryDensityValue').textContent = `${Math.round(opts.density * 100)}%`;
    document.getElementById('sceneryColor').value = opts.color; document.getElementById('sceneryHint').textContent = types[id].hint;
  }
  for (const [input, key, divisor] of [['scenerySize', 'size', 1], ['sceneryDensity', 'density', 100], ['sceneryColor', 'color', 0]]) {
    document.getElementById(input).oninput = (event) => {
      if (!types[engine.activeToolId]) return;
      engine.setSettings({ [key]: divisor ? Number(event.target.value) / divisor : event.target.value }); sync();
    };
  }
  engine.on('toolchange', () => {
    sync();
    if (types[engine.activeToolId]) { panel.classList.add('open'); panel.setAttribute('aria-hidden', 'false'); }
  });
  engine.on('skychange', () => { sprites.clear(); dirty = true; });
  engine.on('paintingpalette', ({ colors }) => {
    settings.bush.color = colors.grass; settings.fern.color = colors.grass;
    settings.reeds.color = colors.accent; settings.log.color = colors.bark;
    sync();
  });
  engine.on('layerchange', (name) => {
    if (name === 'water') { waterDirty = true; for (const object of objects) if (object.type === 'log') sprites.delete(object.id); dirty = true; }
  });
  engine.addOverlayRenderer((ctx, { view, width, height }) => {
    const moving = [...objects, ...(current ? [current] : [])].filter((o) => ['waterfall', 'rapids'].includes(o.type));
    if (!moving.length) return;
    ctx.save(); ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y); ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    for (const object of moving) {
      const points = world(object), a = points[0], b = points.at(-1), rnd = random(object.seed);
      const size = object.settings.size * depthScale(Math.max(a.y, b.y));
      if (object.type === 'waterfall') {
        const end = b.y > a.y ? b : { x: b.x, y: a.y + Math.max(80, Math.abs(b.y - a.y)) };
        const gradient = ctx.createLinearGradient(a.x, a.y, end.x, end.y);
        gradient.addColorStop(0, engine.withAlpha(object.settings.color, 0.45));
        gradient.addColorStop(0.65, engine.withAlpha(object.settings.color, 0.7));
        gradient.addColorStop(1, 'rgba(239,249,249,0.35)');
        ctx.strokeStyle = gradient; ctx.lineWidth = size; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(a.x + size * 0.15, (a.y + end.y) / 2, end.x, end.y); ctx.stroke();
        ctx.lineWidth = Math.max(1, size * 0.025);
        for (let i = 0; i < 28; i++) {
          const offset = (rnd() - 0.5) * size * 0.8, t = (rnd() + clock * (0.25 + rnd() * 0.25)) % 1;
          const length = 0.07 + rnd() * 0.16;
          ctx.strokeStyle = `rgba(237,250,252,${0.25 + rnd() * 0.4})`;
          ctx.beginPath(); ctx.moveTo(a.x + (end.x - a.x) * t + offset, a.y + (end.y - a.y) * t);
          ctx.lineTo(a.x + (end.x - a.x) * Math.min(1, t + length) + offset, a.y + (end.y - a.y) * Math.min(1, t + length)); ctx.stroke();
        }
        for (let i = 0; i < 22 * object.settings.density; i++) {
          const t = (rnd() + clock * 0.4) % 1, spread = (rnd() - 0.5) * size * (0.8 + t);
          ctx.fillStyle = `rgba(224,244,248,${(1 - t) * 0.35})`;
          ctx.beginPath(); ctx.arc(end.x + spread, end.y - Math.sin(t * Math.PI) * size * 0.7, 1 + t * 3, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(225,241,245,0.35)'; ctx.lineWidth = 1.2;
        for (let i = 0; i < 3; i++) { const t = (clock * 0.35 + i / 3) % 1; ctx.globalAlpha = 1 - t;
          ctx.beginPath(); ctx.ellipse(end.x, end.y + t * size * 0.25, size * (0.6 + t), size * (0.12 + t * 0.2), 0, 0, Math.PI * 2); ctx.stroke(); }
        ctx.globalAlpha = 1;
      } else {
        for (let i = 0; i < 35 * object.settings.density; i++) {
          const t = (rnd() + clock * 0.35) % 1, x = a.x + (rnd() - 0.5) * size * 1.6;
          const y = a.y + (t - 0.5) * size * 0.65;
          if (!onWater(x, y)) continue;
          ctx.strokeStyle = `rgba(231,246,246,${Math.sin(t * Math.PI) * (0.2 + rnd() * 0.4)})`; ctx.lineWidth = 0.8 + rnd() * 1.5;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + size * 0.06, y - 2, x + size * (0.05 + rnd() * 0.12), y); ctx.stroke();
        }
      }
    }
    ctx.restore();
  });
  engine.registerTool('scenery', {
    nonBrush: true, label: 'Scenery',
    serialize: () => ({ objects: copy(objects), settings: copy(settings), nextId }),
    restore(data) { objects.splice(0, objects.length, ...(data.objects || [])); Object.assign(settings, data.settings); nextId = data.nextId || objects.length + 1; sprites.clear(); dirty = true; redraw(); },
    getObjects: () => objects.map(objectBounds),
    transformObject(id, { dx = 0, dy = 0, scale = 1, x = 0, y = 0 }) {
      const object = objects.find((o) => o.id === id); if (!object) return;
      for (const p of object.points) { p.x = (x + (p.x * engine.width - x) * scale + dx) / engine.width; p.y = (y + (p.y * engine.height - y) * scale + dy) / engine.height; }
      object.settings.size *= scale; sprites.delete(id); dirty = true;
    },
    deleteObject(id) { const index = objects.findIndex((o) => o.id === id); if (index >= 0) objects.splice(index, 1); sprites.delete(id); dirty = true; engine.requestOverlay(); },
    varyObject(id) { const object = objects.find((o) => o.id === id); if (!object) return; object.seed = Math.floor(Math.random() * 1e9); sprites.delete(id); dirty = true; engine.requestOverlay(); },
    onResize() { sprites.clear(); waterDirty = true; dirty = true; },
    onReset() { objects.length = 0; current = null; sprites.clear(); nextId = 1; dirty = true; },
    tick(time) {
      const delta = lastTime == null ? 0 : clamp((time - lastTime) / 1000, 0, 0.05); lastTime = time; clock += delta;
      if (dirty && time - lastRender > 50) { redraw(); lastRender = time; }
      if (objects.some((o) => ['waterfall', 'rapids'].includes(o.type)) || current) engine.requestOverlay();
    }
  });
  engine.on('beforeexport', () => { if (dirty) redraw(); });
})();
