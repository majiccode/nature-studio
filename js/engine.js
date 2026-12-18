(() => {
  const container = document.getElementById('canvas-container');
  const layerConfig = [
    { name: 'bg', id: 'bgCanvas' },
    { name: 'cloud', id: 'cloudCanvas' },
    { name: 'wood', id: 'woodCanvas' },
    { name: 'leaf', id: 'leafCanvas' },
    { name: 'folliage', id: 'folliageCanvas' }
  ];

  const layers = {};
  for (const cfg of layerConfig) {
    const canvas = document.getElementById(cfg.id);
    layers[cfg.name] = { canvas, ctx: canvas.getContext('2d') };
  }

  const glCanvas = document.getElementById('glCanvas');
  const hdr =
    window.NatureHDR && glCanvas ? window.NatureHDR.create(glCanvas) : null;
  if (hdr) container.classList.add('hdr');

  const inputCanvas = layers.leaf.canvas;
  const tools = new Map();
  const listeners = new Map();

  let activeToolId = null;
  let width = 0;
  let height = 0;
  let groundY = 0;
  let pointerActive = false;

  // Sky / atmosphere state. The rendered gradients and the tree lighting are
  // both derived from these values, so the whole scene stays consistent.
  const skyState = { hour: 12, haze: 0.35, glow: 0.6, exposure: 1.0 };

  // Ordered post-effect stack, driven by the Camera tool UI
  const cameraState = {
    bypass: false,
    effects: [
      { id: 'vignette', param: 0.22, enabled: true },
      { id: 'grain', param: 0.1, enabled: true }
    ]
  };
  if (hdr) hdr.setCamera(cameraState);

  // Colour helpers -----------------------------------------------------------

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function parseColor(color) {
    if (!color) return [0, 0, 0, 1];
    if (color[0] === '#') {
      let hex = color.slice(1);
      if (hex.length === 3) {
        hex = hex.split('').map((c) => c + c).join('');
      }
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const match = color.match(/rgba?\(([^)]+)\)/i);
    if (match) {
      const parts = match[1].split(',').map((p) => parseFloat(p.trim()));
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts[3] == null ? 1 : parts[3]];
    }
    return [0, 0, 0, 1];
  }

  function mixColor(c1, c2, t) {
    const a = parseColor(c1);
    const b = parseColor(c2);
    const k = clamp(t, 0, 1);
    return `rgba(${Math.round(lerp(a[0], b[0], k))}, ${Math.round(
      lerp(a[1], b[1], k)
    )}, ${Math.round(lerp(a[2], b[2], k))}, ${lerp(a[3], b[3], k).toFixed(3)})`;
  }

  function withAlpha(color, alpha) {
    const c = parseColor(color);
    return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(
      c[2]
    )}, ${clamp(alpha * c[3], 0, 1).toFixed(3)})`;
  }

  // Sky palettes -------------------------------------------------------------
  // Each preset is sampled from real-world light: a four-stop sky gradient
  // (zenith -> horizon), a three-stop ground, and the matching sun/ambient
  // colours. Hours in between are colour-interpolated.
  const SKY_PRESETS = [
    {
      hour: 0,
      name: 'Night',
      sky: ['#050914', '#0a1226', '#152238', '#1d2c44'],
      ground: ['#0a0d0b', '#070a08', '#040605'],
      hazeColor: '#1a2740',
      hazeStrength: 0.5,
      sun: {
        x: 0.72,
        y: 0.18,
        radius: 0.022,
        color: '#dfe8ff',
        glow: 'rgba(170, 195, 255, 0.5)',
        intensity: 0.18
      },
      ambient: '#1a2233',
      light: { x: -0.5, y: 0.55 },
      lightColor: '#9fb4dd',
      shadowColor: '#03050a',
      stars: 1
    },
    {
      hour: 5,
      name: 'Pre-dawn',
      sky: ['#0d1428', '#243050', '#5a4a63', '#9a6a63'],
      ground: ['#12100f', '#0d0c0b', '#080706'],
      hazeColor: '#4a3a4a',
      hazeStrength: 0.6,
      sun: {
        x: 0.16,
        y: 0.72,
        radius: 0.03,
        color: '#ffb27a',
        glow: 'rgba(255, 140, 90, 0.45)',
        intensity: 0.35
      },
      ambient: '#2a2a3a',
      light: { x: 0.85, y: 0.4 },
      lightColor: '#c98a7a',
      shadowColor: '#0a0a12',
      stars: 0.55
    },
    {
      hour: 6.5,
      name: 'Sunrise',
      sky: ['#2a3a5e', '#6a6a8e', '#d98f6a', '#ffc48a'],
      ground: ['#2a211b', '#1d1713', '#100c0a'],
      hazeColor: '#d9906a',
      hazeStrength: 0.65,
      sun: {
        x: 0.14,
        y: 0.82,
        radius: 0.035,
        color: '#ffd9a0',
        glow: 'rgba(255, 170, 110, 0.6)',
        intensity: 0.7
      },
      ambient: '#4a4250',
      light: { x: 0.9, y: 0.35 },
      lightColor: '#ffc48a',
      shadowColor: '#1a1420',
      stars: 0.1
    },
    {
      hour: 9,
      name: 'Morning',
      sky: ['#3f6fa8', '#79a6cf', '#bcd8ea', '#e6f0f5'],
      ground: ['#3a3326', '#2a251c', '#17140f'],
      hazeColor: '#cfe0e8',
      hazeStrength: 0.4,
      sun: {
        x: 0.32,
        y: 0.4,
        radius: 0.03,
        color: '#fff2cc',
        glow: 'rgba(255, 240, 200, 0.5)',
        intensity: 0.85
      },
      ambient: '#5a6a78',
      light: { x: 0.5, y: 0.75 },
      lightColor: '#fff4d6',
      shadowColor: '#1a1e24',
      stars: 0
    },
    {
      hour: 12,
      name: 'Noon',
      sky: ['#3b78bd', '#74a8db', '#b8d8ee', '#e8f2f8'],
      ground: ['#4a3f2c', '#332b1f', '#1b1710'],
      hazeColor: '#d8e8f0',
      hazeStrength: 0.3,
      sun: {
        x: 0.5,
        y: 0.2,
        radius: 0.028,
        color: '#fffbe8',
        glow: 'rgba(255, 250, 220, 0.55)',
        intensity: 1
      },
      ambient: '#6a7a86',
      light: { x: 0.12, y: 0.95 },
      lightColor: '#fffdf0',
      shadowColor: '#1c2026',
      stars: 0
    },
    {
      hour: 15,
      name: 'Afternoon',
      sky: ['#4a7fb8', '#86b0d6', '#cfe0e8', '#f0e6cf'],
      ground: ['#463b2a', '#30281d', '#191510'],
      hazeColor: '#e0d8c4',
      hazeStrength: 0.35,
      sun: {
        x: 0.72,
        y: 0.32,
        radius: 0.03,
        color: '#fff0cc',
        glow: 'rgba(255, 235, 190, 0.55)',
        intensity: 0.92
      },
      ambient: '#66707a',
      light: { x: -0.45, y: 0.8 },
      lightColor: '#ffeecb',
      shadowColor: '#1b1e22',
      stars: 0
    },
    {
      hour: 18,
      name: 'Golden Hour',
      sky: ['#3a4f7a', '#8a6a7a', '#d98a5a', '#ffcf8a'],
      ground: ['#3a2a1c', '#281d14', '#140e0a'],
      hazeColor: '#e8a06a',
      hazeStrength: 0.55,
      sun: {
        x: 0.82,
        y: 0.72,
        radius: 0.04,
        color: '#ffcf8a',
        glow: 'rgba(255, 170, 100, 0.7)',
        intensity: 0.9
      },
      ambient: '#5a4a44',
      light: { x: -0.85, y: 0.4 },
      lightColor: '#ffcf8a',
      shadowColor: '#1a1216',
      stars: 0
    },
    {
      hour: 19.5,
      name: 'Sunset',
      sky: ['#2a2a4e', '#6a3a5a', '#c05a4a', '#ff9a5a'],
      ground: ['#2a1a14', '#1d120e', '#0d0806'],
      hazeColor: '#e0704a',
      hazeStrength: 0.65,
      sun: {
        x: 0.9,
        y: 0.84,
        radius: 0.045,
        color: '#ff9a5a',
        glow: 'rgba(255, 110, 60, 0.7)',
        intensity: 0.75
      },
      ambient: '#4a2e36',
      light: { x: -0.9, y: 0.3 },
      lightColor: '#ff9a5a',
      shadowColor: '#140a10',
      stars: 0.05
    },
    {
      hour: 21,
      name: 'Dusk',
      sky: ['#0e1630', '#22284a', '#4a3a5a', '#7a4a5a'],
      ground: ['#14100f', '#0e0b0a', '#070505'],
      hazeColor: '#5a3a4a',
      hazeStrength: 0.55,
      sun: {
        x: 0.95,
        y: 0.95,
        radius: 0.03,
        color: '#c96a6a',
        glow: 'rgba(160, 80, 90, 0.45)',
        intensity: 0.3
      },
      ambient: '#2a2434',
      light: { x: -0.8, y: 0.2 },
      lightColor: '#b07a8a',
      shadowColor: '#06060c',
      stars: 0.7
    },
    {
      hour: 24,
      name: 'Night',
      sky: ['#050914', '#0a1226', '#152238', '#1d2c44'],
      ground: ['#0a0d0b', '#070a08', '#040605'],
      hazeColor: '#1a2740',
      hazeStrength: 0.5,
      sun: {
        x: 0.72,
        y: 0.18,
        radius: 0.022,
        color: '#dfe8ff',
        glow: 'rgba(170, 195, 255, 0.5)',
        intensity: 0.18
      },
      ambient: '#1a2233',
      light: { x: -0.5, y: 0.55 },
      lightColor: '#9fb4dd',
      shadowColor: '#03050a',
      stars: 1
    }
  ];

  function interpolateSky(hour) {
    const h = clamp(hour, 0, 24);
    let a = SKY_PRESETS[0];
    let b = SKY_PRESETS[SKY_PRESETS.length - 1];
    for (let i = 0; i < SKY_PRESETS.length - 1; i++) {
      if (h >= SKY_PRESETS[i].hour && h <= SKY_PRESETS[i + 1].hour) {
        a = SKY_PRESETS[i];
        b = SKY_PRESETS[i + 1];
        break;
      }
    }
    const span = b.hour - a.hour || 1;
    const t = clamp((h - a.hour) / span, 0, 1);
    const mixArr = (x, y) => x.map((c, i) => mixColor(c, y[i], t));

    return {
      hour: h,
      name: t < 0.5 ? a.name : b.name,
      sky: mixArr(a.sky, b.sky),
      ground: mixArr(a.ground, b.ground),
      hazeColor: mixColor(a.hazeColor, b.hazeColor, t),
      hazeStrength: lerp(a.hazeStrength, b.hazeStrength, t),
      sun: {
        x: lerp(a.sun.x, b.sun.x, t),
        y: lerp(a.sun.y, b.sun.y, t),
        radius: lerp(a.sun.radius, b.sun.radius, t),
        color: mixColor(a.sun.color, b.sun.color, t),
        glow: mixColor(a.sun.glow, b.sun.glow, t),
        intensity: lerp(a.sun.intensity, b.sun.intensity, t)
      },
      ambient: mixColor(a.ambient, b.ambient, t),
      light: {
        x: lerp(a.light.x, b.light.x, t),
        y: lerp(a.light.y, b.light.y, t)
      },
      lightColor: mixColor(a.lightColor, b.lightColor, t),
      shadowColor: mixColor(a.shadowColor, b.shadowColor, t),
      stars: lerp(a.stars, b.stars, t)
    };
  }

  function getSky() {
    return interpolateSky(skyState.hour);
  }

  function getSkyState() {
    return { ...skyState };
  }

  function getLighting() {
    const s = getSky();
    const len = Math.hypot(s.light.x, s.light.y) || 1;
    return {
      dirX: s.light.x / len,
      dirY: s.light.y / len,
      intensity: s.sun.intensity,
      lightColor: s.lightColor,
      shadowColor: s.shadowColor,
      ambient: s.ambient
    };
  }

  // Stars are generated once with a fixed seed so they never shimmer on redraw.
  const STARS = (() => {
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    return Array.from({ length: 170 }, () => ({
      x: rnd(),
      y: rnd() * 0.9,
      size: 0.5 + rnd() * 1.3,
      alpha: 0.35 + rnd() * 0.65
    }));
  })();

  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  }

  function emit(event, payload) {
    const fns = listeners.get(event);
    if (!fns) return;
    for (const fn of fns) fn(payload);
  }

  function drawStars(ctx, amount) {
    if (amount <= 0.02) return;
    for (const star of STARS) {
      const alpha = clamp(amount * star.alpha, 0, 1);
      ctx.fillStyle = `rgba(226, 236, 255, ${alpha.toFixed(3)})`;
      ctx.fillRect(star.x * width, star.y * groundY, star.size, star.size);
    }
  }

  function drawBackground() {
    if (!width || !height) return;
    if (hdr) {
      hdr.setSky(getSky(), skyState);
      return;
    }
    const ctx = layers.bg.ctx;
    const s = getSky();
    const hazeAmt = skyState.haze;
    const glowAmt = skyState.glow;

    // Sky gradient (zenith -> horizon)
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, s.sky[0]);
    sky.addColorStop(0.45, s.sky[1]);
    sky.addColorStop(0.78, s.sky[2]);
    sky.addColorStop(1, s.sky[3]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, groundY);

    // Sun / moon glow
    const sx = s.sun.x * width;
    const sy = s.sun.y * groundY;
    const glowRadius =
      Math.max(width, height) * (0.22 + s.sun.intensity * 0.28) * (0.7 + glowAmt * 0.8);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, glowRadius);
    glow.addColorStop(0, withAlpha(s.sun.glow, 0.55 * glowAmt * (0.4 + s.sun.intensity)));
    glow.addColorStop(0.4, withAlpha(s.sun.glow, 0.18 * glowAmt));
    glow.addColorStop(1, withAlpha(s.sun.glow, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, groundY);

    // Sun / moon disc
    const discRadius = Math.max(8, s.sun.radius * width) * (0.7 + glowAmt * 0.5);
    const disc = ctx.createRadialGradient(sx, sy, 0, sx, sy, discRadius);
    disc.addColorStop(0, s.sun.color);
    disc.addColorStop(0.55, s.sun.color);
    disc.addColorStop(1, withAlpha(s.sun.color, 0));
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sx, sy, discRadius, 0, Math.PI * 2);
    ctx.fill();

    // Night sky stars
    drawStars(ctx, s.stars);

    // Atmospheric haze near the horizon
    const haze = ctx.createLinearGradient(0, groundY * 0.5, 0, groundY);
    haze.addColorStop(0, withAlpha(s.hazeColor, 0));
    haze.addColorStop(0.7, withAlpha(s.hazeColor, 0.1 + hazeAmt * 0.35 * s.hazeStrength));
    haze.addColorStop(1, withAlpha(s.hazeColor, 0.18 + hazeAmt * 0.45 * s.hazeStrength));
    ctx.fillStyle = haze;
    ctx.fillRect(0, groundY * 0.5, width, groundY * 0.5);

    // Ground plane
    const ground = ctx.createLinearGradient(0, groundY, 0, height);
    ground.addColorStop(0, s.ground[0]);
    ground.addColorStop(0.2, s.ground[1]);
    ground.addColorStop(1, s.ground[2]);
    ctx.fillStyle = ground;
    ctx.fillRect(0, groundY, width, height - groundY);

    // Atmospheric perspective fading the ground into the horizon
    const groundHaze = ctx.createLinearGradient(0, groundY, 0, groundY + (height - groundY) * 0.5);
    groundHaze.addColorStop(0, withAlpha(s.hazeColor, 0.16 + hazeAmt * 0.28 * s.hazeStrength));
    groundHaze.addColorStop(1, withAlpha(s.hazeColor, 0));
    ctx.fillStyle = groundHaze;
    ctx.fillRect(0, groundY, width, (height - groundY) * 0.5);

    // Soft horizon line
    ctx.strokeStyle = withAlpha(s.hazeColor, 0.12);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width, groundY);
    ctx.stroke();
  }

  function setSky(patch) {
    if (patch.hour != null) skyState.hour = clamp(parseFloat(patch.hour), 0, 24);
    if (patch.haze != null) skyState.haze = clamp(parseFloat(patch.haze), 0, 1);
    if (patch.glow != null) skyState.glow = clamp(parseFloat(patch.glow), 0, 1);
    if (patch.exposure != null) {
      skyState.exposure = clamp(parseFloat(patch.exposure), 0.1, 3);
    }
    drawBackground();
    emit('skychange', getSky());
  }

  function setCamera(patch) {
    if (!patch) return;
    if (patch.bypass != null) cameraState.bypass = Boolean(patch.bypass);
    if (Array.isArray(patch.effects)) {
      cameraState.effects = patch.effects.map((e) => ({
        id: e.id,
        param: e.param == null ? 0.5 : e.param,
        enabled: e.enabled !== false
      }));
    }
    hdr?.setCamera(cameraState);
  }

  function getCameraState() {
    return {
      bypass: cameraState.bypass,
      effects: cameraState.effects.map((e) => ({ ...e }))
    };
  }

  function notifyLayer(name) {
    hdr?.markDirty(name);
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

    if (hdr) {
      hdr.resize(width, height, groundY);
      hdr.markDirty('wood');
      hdr.markDirty('leaf');
      hdr.markDirty('folliage');
      hdr.markDirty('cloud');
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
    if (!tool || tool.nonBrush) return;
    pointerActive = true;
    try {
      inputCanvas.setPointerCapture?.(e.pointerId);
    } catch (_) {}
    tool.onPointerDown?.(getPos(e), e);
  });

  inputCanvas.addEventListener('pointermove', (e) => {
    const tool = api.activeTool;
    if (!tool || tool.nonBrush) return;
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
    if (hdr) {
      hdr.markDirty('wood');
      hdr.markDirty('leaf');
      hdr.markDirty('folliage');
      hdr.markDirty('cloud');
    }
    for (const tool of tools.values()) tool.onReset?.(api);
  }

  function exportPNG(filename = 'painted-tree.png') {
    let url;
    if (hdr && glCanvas) {
      hdr.render({ cloud: layers.cloud.canvas, wood: layers.wood.canvas, leaf: layers.leaf.canvas, folliage: layers.folliage.canvas });
      url = glCanvas.toDataURL('image/png');
    } else {
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const ctx = out.getContext('2d');
      for (const { canvas } of Object.values(layers)) {
        ctx.drawImage(canvas, 0, 0);
      }
      url = out.toDataURL('image/png');
    }

    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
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
      container.classList.toggle('brush-active', Boolean(next) && !next.nonBrush);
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

    // Sky / lighting API
    setSky,
    getSky,
    getSkyState,
    getLighting,
    redrawBackground: drawBackground,

    // Camera / post-processing API
    setCamera,
    getCameraState,
    notifyLayer,

    // Colour helpers shared with the brushes
    mixColor,
    withAlpha,
    parseColor,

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
    if (hdr) {
      hdr.render({ cloud: layers.cloud.canvas, wood: layers.wood.canvas, leaf: layers.leaf.canvas, folliage: layers.folliage.canvas });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
