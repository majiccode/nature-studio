(() => {
  const container = document.getElementById('canvas-container');
  const layerConfig = [
    { name: 'bg', id: 'bgCanvas' },
    { name: 'cloud', id: 'cloudCanvas' },
    { name: 'hill', id: 'hillCanvas' },
    { name: 'dirt', id: 'dirtCanvas' },
    { name: 'water', id: 'waterCanvas' },
    { name: 'scenery', id: 'sceneryCanvas' },
    { name: 'wood', id: 'woodCanvas' },
    { name: 'leaf', id: 'leafCanvas' },
    { name: 'folliage', id: 'folliageCanvas' },
    { name: 'rock', id: 'rockCanvas' },
    { name: 'snow', id: 'snowCanvas' }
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

  const inputCanvas = document.getElementById('viewCanvas');
  const viewCtx = inputCanvas.getContext('2d');
  const tools = new Map();
  const listeners = new Map();

  let activeToolId = null;
  let width = 0;
  let height = 0;
  let groundY = 0;
  const groundPresets = {
    woodland: { label: 'Woodland Earth', farColor: '#4a3f2c', nearColor: '#1b1710' },
    clay: { label: 'Red Clay', farColor: '#a65e40', nearColor: '#482a20' },
    sand: { label: 'Sandy Soil', farColor: '#c4aa72', nearColor: '#746044' },
    loam: { label: 'Rich Loam', farColor: '#514134', nearColor: '#201914' },
    chalk: { label: 'Pale Chalk', farColor: '#b5b2a1', nearColor: '#656657' }
  };
  const groundDefaults = { size: 0.14, soil: 'woodland', brightness: 1,
    horizonRoughness: 0.3, mistDepth: 0.3,
    farColor: groundPresets.woodland.farColor, nearColor: groundPresets.woodland.nearColor };
  const groundState = { ...groundDefaults };
  let pointerActive = false;
  let drawingPointer = null;
  let viewportWidth = 0;
  let viewportHeight = 0;
  const view = { zoom: 1, x: 0, y: 0 };
  const touches = new Map();
  let pan = null;
  let pinch = null;
  let frameNeeded = true;
  let overlayNeeded = false;
  let overlayRenderer = null;
  const overlayRenderers = new Set();
  let windState = { force: 0, gust: 0 };
  on('windchange', (state) => { windState = { ...state }; });

  function requestRender() {
    frameNeeded = true;
  }

  function requestOverlay() {
    overlayNeeded = true;
  }

  function setOverlayRenderer(fn) {
    overlayRenderer = typeof fn === 'function' ? fn : null;
    requestOverlay();
  }

  function addOverlayRenderer(fn) {
    overlayRenderers.add(fn);
    requestOverlay();
    return () => { overlayRenderers.delete(fn); requestOverlay(); };
  }

  function fitZoom() {
    return Math.min(viewportWidth / width, viewportHeight / height);
  }

  function updateView() {
    const scaledWidth = width * view.zoom;
    const scaledHeight = height * view.zoom;
    view.x = scaledWidth <= viewportWidth ? (viewportWidth - scaledWidth) / 2
      : clamp(view.x, viewportWidth - scaledWidth, 0);
    view.y = scaledHeight <= viewportHeight ? (viewportHeight - scaledHeight) / 2
      : clamp(view.y, viewportHeight - scaledHeight, 0);
    hdr?.setView(view.x, view.y, view.zoom);
    requestRender();
    emit('viewchange', { ...view, fit: fitZoom() });
  }

  function showEntireScene() {
    view.zoom = fitZoom();
    view.x = (viewportWidth - width * view.zoom) / 2;
    view.y = (viewportHeight - height * view.zoom) / 2;
    updateView();
  }

  function zoomAt(zoom, x, y) {
    const worldX = (x - view.x) / view.zoom;
    const worldY = (y - view.y) / view.zoom;
    view.zoom = clamp(zoom, fitZoom(), Math.max(8, fitZoom()));
    view.x = x - worldX * view.zoom;
    view.y = y - worldY * view.zoom;
    updateView();
  }

  function renderView() {
    viewCtx.setTransform(1, 0, 0, 1, 0, 0);
    viewCtx.fillStyle = '#101711';
    viewCtx.fillRect(0, 0, inputCanvas.width, inputCanvas.height);
    if (hdr) {
      // The GL canvas renders the visible viewport at screen resolution.
      const left = Math.max(0, Math.floor(view.x));
      const top = Math.max(0, Math.floor(view.y));
      const right = Math.ceil(Math.min(viewportWidth, view.x + width * view.zoom));
      const bottom = Math.ceil(Math.min(viewportHeight, view.y + height * view.zoom));
      const w = right - left;
      const h = bottom - top;
      if (w > 0 && h > 0) {
        viewCtx.drawImage(glCanvas, left, top, w, h, left, top, w, h);
      }
    } else {
      viewCtx.save();
      viewCtx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
      for (const { canvas } of Object.values(layers)) viewCtx.drawImage(canvas, 0, 0);
      const sky = getSky();
      const band = Math.max(1, height * (0.02 + groundState.mistDepth * 0.28));
      const mist = viewCtx.createLinearGradient(0, groundY - band, 0, groundY + band);
      const alpha = groundState.mistDepth === 0 ? 0 : Math.min(0.3, (0.07 + skyState.haze * 0.16) * (0.5 + groundState.mistDepth) * Math.max(0.5, Math.min(1.5, sky.hazeStrength)));
      mist.addColorStop(0, withAlpha(sky.hazeColor, 0));
      mist.addColorStop(0.5, withAlpha(sky.hazeColor, alpha));
      mist.addColorStop(1, withAlpha(sky.hazeColor, 0));
      viewCtx.fillStyle = mist;
      viewCtx.fillRect(0, groundY - band, width, band * 2);
      viewCtx.restore();
    }
    if (overlayRenderer || overlayRenderers.size) {
      viewCtx.save();
      viewCtx.setTransform(1, 0, 0, 1, 0, 0);
      const overlayState = {
        view: { ...view },
        width,
        height,
        groundY,
        viewportWidth,
        viewportHeight
      };
      if (overlayRenderer) overlayRenderer(viewCtx, overlayState);
      for (const render of overlayRenderers) {
        viewCtx.save();
        render(viewCtx, overlayState);
        viewCtx.restore();
      }
      viewCtx.restore();
    }
  }

  // Sky / atmosphere state. The rendered gradients and the tree lighting are
  // both derived from these values, so the whole scene stays consistent.
  const skyState = {
    hour: 12, haze: 0.35, glow: 0.6, exposure: 1.0, season: 'summer',
    customSky: false, skyTop: '#1f86e0', skyMid: '#41a8ef', skyHorizon: '#cdeefa',
    sunX: null, sunY: null
  };
  const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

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

  function tintColor(color, tint, amount) {
    const a = parseColor(color);
    const b = parseColor(tint);
    const k = clamp(amount, 0, 1);
    return `rgba(${Math.round(lerp(a[0], b[0], k))}, ${Math.round(
      lerp(a[1], b[1], k)
    )}, ${Math.round(lerp(a[2], b[2], k))}, ${a[3].toFixed(3)})`;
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

  // Seasonal grading shifts the time-of-day palette without breaking the
  // lighting pipeline: every colour stays in sync for HDR, trees and weather.
  const SEASON_GRADES = {
    spring: {
      skyTint: '#c7ece2', skyMix: 0.14, horizonTint: '#ffe0ea', horizonMix: 0.25,
      hazeTint: '#e6f4ec', hazeMix: 0.35, hazeStrength: 1.07,
      ambientTint: '#b6d4bc', ambientMix: 0.22, lightTint: '#fff5e2', lightMix: 0.18,
      shadowTint: '#1b2a2a', shadowMix: 0.14, sunTint: '#ffe9c9', sunMix: 0.12,
      glowMix: 0.15, sunIntensity: 1.03, groundMix: 0.12
    },
    summer: {
      skyTint: '#4f95d8', skyMix: 0.06, horizonTint: '#e8f4ff', horizonMix: 0.08,
      hazeTint: '#d8eaf2', hazeMix: 0.08, hazeStrength: 1.0,
      ambientTint: '#7a8c96', ambientMix: 0.08, lightTint: '#fffdf0', lightMix: 0.08,
      shadowTint: '#1c2026', shadowMix: 0.05, sunTint: '#fffbe8', sunMix: 0.05,
      glowMix: 0.05, sunIntensity: 1.04, groundMix: 0.04
    },
    autumn: {
      skyTint: '#e7c193', skyMix: 0.18, horizonTint: '#ffb266', horizonMix: 0.36,
      hazeTint: '#e9b07a', hazeMix: 0.42, hazeStrength: 1.12,
      ambientTint: '#c4a070', ambientMix: 0.26, lightTint: '#ffd190', lightMix: 0.3,
      shadowTint: '#2a1b14', shadowMix: 0.2, sunTint: '#ffc074', sunMix: 0.26,
      glowMix: 0.28, sunIntensity: 0.98, groundMix: 0.16
    },
    winter: {
      skyTint: '#b4c4d8', skyMix: 0.3, horizonTint: '#e6eef8', horizonMix: 0.4,
      hazeTint: '#dbe5ef', hazeMix: 0.5, hazeStrength: 1.18,
      ambientTint: '#b9c8db', ambientMix: 0.34, lightTint: '#edf3ff', lightMix: 0.34,
      shadowTint: '#2b3648', shadowMix: 0.26, sunTint: '#f1f6ff', sunMix: 0.34,
      glowMix: 0.25, sunIntensity: 0.82, groundMix: 0.3
    }
  };

  function gradeSeason(sky) {
    const season = SEASON_GRADES[skyState.season] ? skyState.season : 'summer';
    const g = SEASON_GRADES[season];
    const last = sky.sky.length - 1;
    sky.season = season;
    sky.sky = sky.sky.map((color, i) =>
      i >= last - 1 ? tintColor(color, g.horizonTint, g.horizonMix) : tintColor(color, g.skyTint, g.skyMix));
    sky.ground = sky.ground.map((color) => tintColor(color, g.skyTint, g.groundMix));
    sky.hazeColor = tintColor(sky.hazeColor, g.hazeTint, g.hazeMix);
    sky.hazeStrength *= g.hazeStrength;
    sky.ambient = tintColor(sky.ambient, g.ambientTint, g.ambientMix);
    sky.lightColor = tintColor(sky.lightColor, g.lightTint, g.lightMix);
    sky.shadowColor = tintColor(sky.shadowColor, g.shadowTint, g.shadowMix);
    sky.sun.color = tintColor(sky.sun.color, g.sunTint, g.sunMix);
    sky.sun.glow = tintColor(sky.sun.glow, g.sunTint, g.glowMix);
    sky.sun.intensity *= g.sunIntensity;
    return sky;
  }

  function getSky() {
    const sky = gradeSeason(interpolateSky(skyState.hour));
    if (skyState.customSky) {
      const top = /^#[0-9a-f]{6}$/i.test(skyState.skyTop || '') ? skyState.skyTop : sky.sky[0];
      const mid = /^#[0-9a-f]{6}$/i.test(skyState.skyMid || '') ? skyState.skyMid : sky.sky[1];
      const horizon = /^#[0-9a-f]{6}$/i.test(skyState.skyHorizon || '') ? skyState.skyHorizon : sky.sky[3];
      sky.sky = [top, mid, mixColor(mid, horizon, 0.62), horizon];
    }
    if (skyState.sunX != null || skyState.sunY != null) {
      if (skyState.sunX != null) sky.sun.x = clamp(skyState.sunX, 0, 1);
      if (skyState.sunY != null) sky.sun.y = clamp(skyState.sunY, 0, 1);
      if (skyState.sunX != null) sky.light.x = clamp(-(sky.sun.x - 0.5) * 2.8, -1, 1);
    }
    // Soil colours retain the same time-of-day illumination as the original earth.
    const reference = [groundPresets.woodland.farColor, '#332b1f', groundPresets.woodland.nearColor];
    const colors = [groundState.farColor, mixColor(groundState.farColor, groundState.nearColor, 0.48), groundState.nearColor];
    sky.ground = colors.map((color, i) => {
      const base = parseColor(color);
      const light = parseColor(sky.ground[i]);
      const ref = parseColor(reference[i]);
      return `rgb(${base.slice(0, 3).map((value, channel) =>
        Math.round(clamp(value * light[channel] / Math.max(1, ref[channel]) * groundState.brightness, 0, 255))).join(',')})`;
    });
    return sky;
  }

  function setGround(patch) {
    if (!patch) return;
    const previousSize = groundState.size;
    if (groundPresets[patch.soil]) {
      const { farColor, nearColor } = groundPresets[patch.soil];
      Object.assign(groundState, { farColor, nearColor, soil: patch.soil });
    }
    for (const [key, min, max] of [['size', 0.05, 0.75], ['brightness', 0.25, 2], ['horizonRoughness', 0, 1], ['mistDepth', 0, 1]]) {
      if (patch[key] != null && Number.isFinite(Number(patch[key]))) groundState[key] = clamp(Number(patch[key]), min, max);
    }
    for (const key of ['farColor', 'nearColor']) {
      if (/^#[0-9a-f]{6}$/i.test(patch[key] || '')) groundState[key] = patch[key];
    }
    groundY = height * (1 - groundState.size);
    hdr?.setGroundY(groundY);
    hdr?.setTerrain(groundState);
    drawBackground();
    requestRender();
    if (previousSize !== groundState.size) {
      for (const tool of tools.values()) tool.onResize?.(api);
    }
    emit('groundchange', { ...groundState });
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
    if (SEASONS.includes(patch.season)) skyState.season = patch.season;
    if (patch.customSky != null) skyState.customSky = Boolean(patch.customSky);
    for (const key of ['skyTop', 'skyMid', 'skyHorizon']) {
      if (/^#[0-9a-f]{6}$/i.test(patch[key] || '')) skyState[key] = patch[key];
    }
    for (const key of ['sunX', 'sunY']) {
      if (!(key in patch)) continue;
      if (patch[key] == null || patch[key] === '') {
        skyState[key] = null;
      } else {
        const value = parseFloat(patch[key]);
        if (Number.isFinite(value)) skyState[key] = clamp(value, 0, 1);
      }
    }
    drawBackground();
    requestRender();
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
    requestRender();
  }

  function getCameraState() {
    return {
      bypass: cameraState.bypass,
      effects: cameraState.effects.map((e) => ({ ...e }))
    };
  }

  function notifyLayer(name, rect) {
    hdr?.markDirty(name, rect);
    requestRender();
    emit('layerchange', name);
  }

  function renderHDR() {
    hdr?.render(Object.fromEntries(Object.entries(layers).map(([name, layer]) => [name, layer.canvas])));
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    const wasFit = !width || Math.abs(view.zoom - fitZoom()) < 0.0001;
    const centerX = (viewportWidth / 2 - view.x) / view.zoom;
    const centerY = (viewportHeight / 2 - view.y) / view.zoom;
    viewportWidth = Math.max(1, Math.round(rect.width));
    viewportHeight = Math.max(1, Math.round(rect.height));
    inputCanvas.width = viewportWidth;
    inputCanvas.height = viewportHeight;
    if (width) {
      hdr?.resize(viewportWidth, viewportHeight, width, height, groundY);
      if (wasFit) showEntireScene();
      else {
        view.zoom = Math.max(fitZoom(), view.zoom);
        view.x = viewportWidth / 2 - centerX * view.zoom;
        view.y = viewportHeight / 2 - centerY * view.zoom;
        updateView();
      }
      requestRender();
      return;
    }
    // Keep a larger, fixed world independent of the window and view camera.
    const worldScale = Math.min(3, 4096 / Math.max(viewportWidth, viewportHeight));
    width = Math.round(viewportWidth * worldScale);
    height = Math.round(viewportHeight * worldScale);
    groundY = height * (1 - groundState.size);

    for (const { canvas } of Object.values(layers)) {
      canvas.width = width;
      canvas.height = height;
    }

    if (hdr) {
      hdr.resize(viewportWidth, viewportHeight, width, height, groundY);
      hdr.markDirty('wood');
      hdr.markDirty('leaf');
      hdr.markDirty('folliage');
      hdr.markDirty('cloud');
      hdr.markDirty('snow');
    }

    drawBackground();
    emit('resize', api);
    for (const tool of tools.values()) tool.onResize?.(api);
    showEntireScene();
    requestRender();
  }

  function getPos(e) {
    const rect = inputCanvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left - view.x) / view.zoom,
      y: (e.clientY - rect.top - view.y) / view.zoom
    };
  }

  inputCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { inputCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size >= 2) {
        cancelDrawing(e);
        pan = null;
        const [a, b] = Array.from(touches.values());
        const rect = inputCanvas.getBoundingClientRect();
        const x = (a.x + b.x) / 2 - rect.left;
        const y = (a.y + b.y) / 2 - rect.top;
        pinch = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          zoom: view.zoom, worldX: (x - view.x) / view.zoom, worldY: (y - view.y) / view.zoom };
        return;
      }
    }
    if (e.metaKey || e.ctrlKey) {
      pan = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, viewX: view.x, viewY: view.y };
      container.classList.add('panning');
      return;
    }
    const pos = getPos(e);
    if (pos.x < 0 || pos.y < 0 || pos.x > width || pos.y > height) return;
    const tool = api.activeTool;
    if (!tool || tool.nonBrush) return;
    pointerActive = true;
    drawingPointer = e.pointerId;
    try {
      inputCanvas.setPointerCapture?.(e.pointerId);
    } catch (_) {}
    tool.onPointerDown?.(getPos(e), e);
  });

  inputCanvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) {
      if (touches.size < 2) return;
      const [a, b] = Array.from(touches.values());
      const rect = inputCanvas.getBoundingClientRect();
      view.zoom = clamp(pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance, fitZoom(), Math.max(8, fitZoom()));
      view.x = (a.x + b.x) / 2 - rect.left - pinch.worldX * view.zoom;
      view.y = (a.y + b.y) / 2 - rect.top - pinch.worldY * view.zoom;
      updateView();
      return;
    }
    if (pan?.pointerId === e.pointerId) {
      view.x = pan.viewX + e.clientX - pan.x;
      view.y = pan.viewY + e.clientY - pan.y;
      updateView();
      return;
    }
    if (drawingPointer != null && drawingPointer !== e.pointerId) return;
    const tool = api.activeTool;
    if (!tool || tool.nonBrush) return;
    if (!pointerActive && !tool.onPointerMove) return;
    tool.onPointerMove?.(getPos(e), e);
  });

  function endPointer(e) {
    touches.delete(e.pointerId);
    if (pinch) {
      if (!touches.size) pinch = null;
      return;
    }
    if (pan?.pointerId === e.pointerId) {
      pan = null;
      container.classList.remove('panning');
      return;
    }
    const tool = api.activeTool;
    if (!pointerActive || drawingPointer !== e.pointerId) return;
    pointerActive = false;
    drawingPointer = null;
    try {
      if (inputCanvas.hasPointerCapture?.(e.pointerId)) {
        inputCanvas.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}
    tool?.onPointerUp?.(getPos(e), e);
    if (e.type !== 'pointercancel') emit('scenecommit');
  }

  inputCanvas.addEventListener('pointerup', endPointer);
  inputCanvas.addEventListener('pointercancel', endPointer);

  function cancelDrawing(e) {
    if (!pointerActive) return;
    pointerActive = false;
    drawingPointer = null;
    api.activeTool?.onPointerUp?.(getPos(e), { type: 'pointercancel' });
  }

  inputCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (pointerActive || pan || pinch) return;
    const rect = inputCanvas.getBoundingClientRect();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewportHeight : 1);
    zoomAt(view.zoom * Math.exp(-clamp(delta, -250, 250) * (e.ctrlKey ? 0.01 : 0.002)),
      e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  // Safari sends native trackpad pinch as GestureEvents instead of wheel.
  let gestureZoom = null;
  inputCanvas.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    cancelDrawing(e);
    gestureZoom = view.zoom;
  }, { passive: false });
  inputCanvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (gestureZoom == null) return;
    const rect = inputCanvas.getBoundingClientRect();
    zoomAt(gestureZoom * e.scale, e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });
  inputCanvas.addEventListener('gestureend', (e) => { e.preventDefault(); gestureZoom = null; });
  inputCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function resetCanvas() {
    pointerActive = false;
    drawingPointer = null;
    for (const [name, { ctx }] of Object.entries(layers)) {
      if (name === 'bg') continue;
      ctx.clearRect(0, 0, width, height);
    }
    if (hdr) {
      for (const name of ['cloud', 'hill', 'dirt', 'water', 'scenery', 'wood', 'leaf', 'folliage', 'rock', 'snow']) {
        hdr.markDirty(name);
      }
    }
    requestRender();
    for (const tool of tools.values()) tool.onReset?.(api);
  }

  function exportPNG(filename = 'painted-tree.png') {
    for (const tool of tools.values()) tool.tick?.(performance.now(), api);
    emit('beforeexport');
    if (hdr && glCanvas) {
      renderHDR();
    }
    renderView();

    const link = document.createElement('a');
    link.download = filename;
    link.href = inputCanvas.toDataURL('image/png');
    link.click();
  }

  const api = {
    layers,
    on,
    emit,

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
      drawingPointer = null;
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
      emit('scenecommit');
    },
    getTool: (id) => tools.get(id),
    serializeScene() {
      return { version: 1, width, height, sky: getSkyState(), ground: api.getGroundState(),
        camera: getCameraState(), tools: Object.fromEntries([...tools].filter(([, tool]) => tool.serialize)
          .map(([id, tool]) => [id, tool.serialize()])) };
    },
    restoreScene(scene) {
      api.setActiveTool(null);
      resetCanvas();
      setGround(scene.ground);
      setSky(scene.sky);
      if (scene.camera) setCamera(scene.camera);
      for (const [id, data] of Object.entries(scene.tools || {})) tools.get(id)?.restore?.(data, scene);
      emit('scenerestore');
      requestRender();
    },
    getSceneObjects: () => [...tools].flatMap(([tool, instance]) =>
      (instance.getObjects?.() || []).map((object) => ({ ...object, tool }))),
    transformObject: (tool, id, transform) => tools.get(tool)?.transformObject?.(id, transform),
    deleteObject: (tool, id) => tools.get(tool)?.deleteObject?.(id),
    varyObject: (tool, id) => tools.get(tool)?.varyObject?.(id),

    // Sky / lighting API
    setSky,
    getSky,
    getSkyState,
    setGround,
    getGroundState: () => ({ ...groundState }),
    getGroundPresets: () => Object.fromEntries(Object.entries(groundPresets).map(([id, preset]) => [id, { ...preset }])),
    resetGround: () => setGround(groundDefaults),
    getLighting,
    redrawBackground: drawBackground,

    // Camera / post-processing API
    setCamera,
    getCameraState,
    notifyLayer,
    requestOverlay,
    setOverlayRenderer,
    addOverlayRenderer,
    getHabitat: () => ({
      flowers: tools.get('folliage')?.getFlowerAnchors?.() || [],
      branches: tools.get('tree')?.getBranchAnchors?.() || [],
      grass: tools.get('folliage')?.getGrassAnchors?.() || [],
      water: tools.get('water')?.getWaterAnchors?.() || []
    }),
    getWind: () => ({ ...windState }),
    showEntireScene,
    getViewState: () => ({ ...view, width: viewportWidth, height: viewportHeight, fit: fitZoom() }),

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
    if (frameNeeded || overlayNeeded) {
      if (frameNeeded && hdr) {
        renderHDR();
      }
      renderView();
      frameNeeded = false;
      overlayNeeded = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
