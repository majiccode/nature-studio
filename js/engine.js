(() => {
  const container = document.getElementById('canvas-container');
  const layerConfig = [
    { name: 'bg', id: 'bgCanvas' },
    { name: 'wood', id: 'woodCanvas' },
    { name: 'leaf', id: 'leafCanvas' }
  ];

  const layers = {};
  for (const cfg of layerConfig) {
    const canvas = document.getElementById(cfg.id);
    layers[cfg.name] = { canvas, ctx: canvas.getContext('2d') };
  }

  const inputCanvas = layers.leaf.canvas;
  const tools = new Map();
  const listeners = new Map();

  let activeToolId = null;
  let width = 0;
  let height = 0;
  let groundY = 0;
  let pointerActive = false;

  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  }

  function emit(event, payload) {
    const fns = listeners.get(event);
    if (!fns) return;
    for (const fn of fns) fn(payload);
  }

  function drawBackground() {
    const ctx = layers.bg.ctx;

    // Painterly atmospheric sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
    skyGrad.addColorStop(0, '#1e2430');
    skyGrad.addColorStop(0.55, '#2b3342');
    skyGrad.addColorStop(1, '#3b4252');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, groundY);

    // Subtle soft sun glow
    const sunGrad = ctx.createRadialGradient(
      width * 0.25, height * 0.22, 10,
      width * 0.25, height * 0.22, width * 0.45
    );
    sunGrad.addColorStop(0, 'rgba(255, 238, 200, 0.12)');
    sunGrad.addColorStop(1, 'rgba(255, 238, 200, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, groundY);

    // Ground plane
    const groundGrad = ctx.createLinearGradient(0, groundY, 0, height);
    groundGrad.addColorStop(0, '#2a2622');
    groundGrad.addColorStop(0.25, '#211d1a');
    groundGrad.addColorStop(1, '#141210');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundY, width, height - groundY);

    // Horizon line highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width, groundY);
    ctx.stroke();
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    groundY = height * 0.86;

    for (const { canvas } of Object.values(layers)) {
      canvas.width = width;
      canvas.height = height;
    }

    drawBackground();
    emit('resize', api);
    for (const tool of tools.values()) tool.onResize?.(api);
  }

  function getPos(e) {
    const rect = inputCanvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  inputCanvas.addEventListener('pointerdown', (e) => {
    const tool = api.activeTool;
    if (!tool) return;
    pointerActive = true;
    try {
      inputCanvas.setPointerCapture?.(e.pointerId);
    } catch (_) {}
    tool.onPointerDown?.(getPos(e), e);
  });

  inputCanvas.addEventListener('pointermove', (e) => {
    const tool = api.activeTool;
    if (!tool) return;
    if (!pointerActive && !tool.onPointerMove) return;
    tool.onPointerMove?.(getPos(e), e);
  });

  function endPointer(e) {
    const tool = api.activeTool;
    if (!pointerActive) return;
    pointerActive = false;
    try {
      if (inputCanvas.hasPointerCapture?.(e.pointerId)) {
        inputCanvas.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}
    tool?.onPointerUp?.(getPos(e), e);
  }

  inputCanvas.addEventListener('pointerup', endPointer);
  inputCanvas.addEventListener('pointercancel', endPointer);

  function resetCanvas() {
    for (const [name, { ctx }] of Object.entries(layers)) {
      if (name === 'bg') continue;
      ctx.clearRect(0, 0, width, height);
    }
    for (const tool of tools.values()) tool.onReset?.(api);
  }

  function exportPNG(filename = 'painted-tree.png') {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    for (const { canvas } of Object.values(layers)) {
      ctx.drawImage(canvas, 0, 0);
    }

    const link = document.createElement('a');
    link.download = filename;
    link.href = out.toDataURL('image/png');
    link.click();
  }

  const api = {
    layers,
    on,

    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get groundY() {
      return groundY;
    },
    get activeTool() {
      return tools.get(activeToolId) || null;
    },
    get activeToolId() {
      return activeToolId;
    },

    registerTool(id, tool) {
      tools.set(id, tool);
      if (width > 0) tool.onResize?.(api);
      return api;
    },

    setActiveTool(id) {
      const next = id ? tools.get(id) || null : null;
      if (id && !next) return false;
      const nextId = next ? id : null;
      if (activeToolId === nextId) return true;

      const prev = api.activeTool;
      prev?.onDeactivate?.(api);
      pointerActive = false;
      activeToolId = nextId;
      container.classList.toggle('brush-active', Boolean(next));
      next?.onActivate?.(api);
      emit('toolchange', api);
      return true;
    },

    setSettings(patch) {
      api.activeTool?.setSettings?.(patch);
    },

    runAction(name) {
      api.activeTool?.actions?.[name]?.(api);
    },

    resetCanvas,
    exportPNG
  };

  window.NatureEngine = api;

  window.addEventListener('resize', resize);
  resize();

  function frame(time) {
    for (const tool of tools.values()) {
      tool.tick?.(time, api);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
