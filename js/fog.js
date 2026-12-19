(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  let strokes = [], current = null, dirty = true;
  const settings = { size: 300, density: 0.22 };
  const panel = document.getElementById('studioPanel');
  const brush = document.createElement('button'); brush.className = 'action-btn';
  brush.dataset.brush = 'fog'; brush.textContent = 'Paint Fog'; brush.setAttribute('aria-pressed', 'false');
  panel.querySelector('[data-brush]').parentElement.appendChild(brush);
  const controls = document.createElement('section'); controls.className = 'panel-section';
  controls.innerHTML = `<h3 class="section-title">Painted fog</h3><div class="control"><div class="control-head"><label for="fogSize">Brush Size</label><span id="fogSizeValue" class="value">300 px</span></div><input id="fogSize" type="range" min="60" max="800" step="10" value="300"></div><div class="control"><div class="control-head"><label for="fogDensity">Mist Density</label><span id="fogDensityValue" class="value">22%</span></div><input id="fogDensity" type="range" min="3" max="65" step="1" value="22"></div><button id="fogClear" class="action-btn wide">Clear Painted Fog</button>`;
  panel.querySelector('.panel-body').appendChild(controls);
  brush.onclick = () => engine.setActiveTool('fog');
  for (const [id, key, divisor, unit] of [['fogSize', 'size', 1, ' px'], ['fogDensity', 'density', 100, '%']]) {
    const input = document.getElementById(id);
    input.oninput = () => { settings[key] = Number(input.value) / divisor; document.getElementById(`${id}Value`).textContent = input.value + unit; };
  }
  function append(pos) {
    if (!current) return;
    const last = current.points.at(-1);
    if (!last || Math.hypot(pos.x - last.x * engine.width, pos.y - last.y * engine.height) > 8) {
      current.points.push({ x: pos.x / engine.width, y: pos.y / engine.height }); dirty = true;
    }
  }
  function redraw() {
    const scale = Math.min(1, 640 / engine.width);
    const w = Math.ceil(engine.width * scale), h = Math.ceil(engine.height * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const color = engine.parseColor(engine.getSky().hazeColor);
    for (const stroke of [...strokes, ...(current ? [current] : [])]) {
      const stamp = (x, y) => {
        const radius = stroke.size * 0.5;
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.42);
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
        gradient.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},${stroke.density * 0.2})`);
        gradient.addColorStop(0.45, `rgba(${color[0]},${color[1]},${color[2]},${stroke.density * 0.13})`);
        gradient.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
        ctx.fillStyle = gradient; ctx.fillRect(-radius, -radius, radius * 2, radius * 2); ctx.restore();
      };
      for (let i = 0; i < stroke.points.length; i++) {
        const b = stroke.points[i], a = stroke.points[Math.max(0, i - 1)];
        const dx = (b.x - a.x) * engine.width, dy = (b.y - a.y) * engine.height;
        const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (stroke.size * 0.12)));
        for (let j = 0; j < count; j++) stamp(a.x * engine.width + dx * j / count, a.y * engine.height + dy * j / count);
      }
    }
    dirty = false; engine.requestOverlay();
  }
  engine.addOverlayRenderer((target, { view, width, height }) => {
    if (!strokes.length && !current) return;
    target.save(); target.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
    target.drawImage(canvas, 0, 0, width, height); target.restore();
  });
  engine.on('skychange', () => { dirty = true; });
  engine.registerTool('fog', {
    label: 'Fog',
    onPointerDown(pos, event) { if (event.button !== 0) return; current = { ...settings, points: [] }; append(pos); },
    onPointerMove: append,
    onPointerUp(pos, event) {
      if (!current) return;
      if (event?.type !== 'pointercancel') { if (pos) append(pos); strokes.push(current); }
      current = null; dirty = true;
    },
    onDeactivate() { if (current) { strokes.push(current); current = null; dirty = true; } },
    onResize() { dirty = true; }, onReset() { strokes = []; current = null; dirty = true; },
    serialize: () => ({ settings: { ...settings }, strokes: JSON.parse(JSON.stringify(strokes)) }),
    restore(data) { Object.assign(settings, data.settings); strokes = data.strokes || []; current = null; dirty = true; redraw(); },
    actions: { clear() { strokes = []; current = null; dirty = true; } },
    tick() { if (dirty) redraw(); }
  });
  document.getElementById('fogClear').onclick = () => {
    engine.getTool('fog').actions.clear(); engine.emit('scenecommit');
  };
})();
