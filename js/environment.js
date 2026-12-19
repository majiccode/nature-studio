(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const ripples = [], puddles = [];
  let habitat = { water: [], grass: [] };
  let dirty = true, lastHabitat = -Infinity, lastTime = null;
  let clock = 0, gust = 0, force = 0, lastWind = 0, rippleTimer = 0, puddleTimer = 0;
  let frost = 0, frostDirty = true, lastFrost = -Infinity;
  const frostCanvas = document.createElement('canvas');
  const frostCtx = frostCanvas.getContext('2d');
  const waterMask = document.createElement('canvas');
  waterMask.width = 192; waterMask.height = 96;
  const waterCtx = waterMask.getContext('2d', { willReadFrequently: true });
  let waterPixels = new Uint8ClampedArray(192 * 96 * 4);

  function refresh() {
    habitat = engine.getHabitat();
    waterCtx.clearRect(0, 0, 192, 96);
    waterCtx.drawImage(engine.layers.water.canvas, 0, 0, 192, 96);
    waterPixels = waterCtx.getImageData(0, 0, 192, 96).data;
    dirty = false;
  }
  function onWater(x, y) {
    const px = Math.max(0, Math.min(191, Math.floor(x / engine.width * 192)));
    const py = Math.max(0, Math.min(95, Math.floor(y / engine.height * 96)));
    return waterPixels[(py * 192 + px) * 4 + 3] > 40;
  }
  function buildFrost() {
    const scale = Math.min(1, 640 / engine.width);
    frostCanvas.width = Math.ceil(engine.width * scale);
    frostCanvas.height = Math.ceil(engine.height * scale);
    frostCtx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const name of ['hill', 'wood', 'leaf', 'folliage', 'rock']) frostCtx.drawImage(engine.layers[name].canvas, 0, 0);
    frostCtx.globalCompositeOperation = 'source-in';
    frostCtx.fillStyle = '#dceef7';
    frostCtx.fillRect(0, 0, engine.width, engine.height);
    frostCtx.globalCompositeOperation = 'source-over';
    frostDirty = false;
  }
  function draw(ctx, { view, width, height, groundY }) {
    if (!ripples.length && !puddles.length && frost < 0.005) return;
    ctx.save(); ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    for (const puddle of puddles) {
      const alpha = puddle.wet * 0.24;
      ctx.fillStyle = `rgba(122, 160, 181, ${alpha})`;
      ctx.beginPath(); ctx.ellipse(puddle.x, puddle.y, puddle.size, puddle.size * 0.24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(193, 220, 231, ${alpha * 0.8})`; ctx.lineWidth = 0.9; ctx.stroke();
    }
    ctx.lineWidth = 1.2;
    for (const ripple of ripples) {
      const t = ripple.age / ripple.life;
      ctx.strokeStyle = `rgba(211, 231, 242, ${(1 - t) * 0.5})`;
      ctx.beginPath(); ctx.ellipse(ripple.x, ripple.y, 2 + t * ripple.size, 0.6 + t * ripple.size * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (frost > 0.005 && frostCanvas.width) {
      ctx.globalAlpha = frost * 0.28;
      ctx.drawImage(frostCanvas, 0, 0, width, height);
      ctx.globalAlpha = frost * 0.15;
      ctx.fillStyle = '#dceef7'; ctx.fillRect(0, groundY, width, height - groundY);
    }
    ctx.restore();
  }
  engine.addOverlayRenderer(draw);
  engine.on('layerchange', (name) => {
    if (name === 'water' || name === 'folliage') dirty = true;
    if (['hill', 'wood', 'leaf', 'folliage', 'rock'].includes(name)) frostDirty = true;
  });
  engine.on('windgust', ({ force: value }) => { gust = value; });
  engine.on('skychange', () => { frostDirty = true; });
  engine.registerTool('environment', {
    nonBrush: true, label: 'Living environment',
    onResize() { dirty = true; frostDirty = true; },
    onReset() {
      ripples.length = 0; puddles.length = 0; frost = 0; gust = 0; force = 0;
      clock = 0; lastTime = null; dirty = true; frostDirty = true;
      engine.emit('windchange', { force: 0, gust: 0 }); engine.requestOverlay();
    },
    tick(time) {
      const delta = lastTime == null ? 0 : Math.max(0, Math.min(0.05, (time - lastTime) / 1000));
      lastTime = time; clock += delta;
      const sky = engine.getSkyState();
      const weather = window.NatureWeather?.getState();
      gust *= Math.exp(-delta * 0.7);
      if (Math.abs(gust) < 0.01) gust = 0;
      if (time - lastWind > 100) {
        force = Math.sin(clock * 0.23) * 0.65 + Math.sin(clock * 0.71) * 0.28 + gust * 0.12;
        if (weather?.storm) force *= 1.6;
        engine.emit('windchange', { force, gust }); lastWind = time;
      }
      if (dirty && time - lastHabitat > 1000) { refresh(); lastHabitat = time; }
      const rain = weather?.precip === 'rain';
      rippleTimer -= delta; puddleTimer -= delta;
      if (rain && rippleTimer <= 0) {
        for (let i = 0; i < 5 && ripples.length < 65; i++) {
          const x = rand(0, engine.width), y = rand(engine.groundY, engine.height);
          const puddle = puddles.find((p) => Math.hypot((x - p.x) / p.size, (y - p.y) / (p.size * 0.24)) < 1);
          if (onWater(x, y) || puddle) ripples.push({ x, y, age: 0, life: rand(0.6, 1.2), size: rand(10, 30) });
        }
        rippleTimer = 0.08;
      }
      if (rain && puddleTimer <= 0 && puddles.length < 24) {
        const x = rand(0, engine.width), y = rand(engine.groundY + 3, engine.height);
        if (!onWater(x, y)) puddles.push({ x, y, size: rand(18, 65), wet: 0.1 });
        puddleTimer = rand(1, 2.5);
      }
      for (let i = puddles.length - 1; i >= 0; i--) {
        puddles[i].wet = Math.max(0, Math.min(1, puddles[i].wet + delta * (rain ? 0.06 : -0.015)));
        if (!puddles[i].wet) puddles.splice(i, 1);
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].age += delta; if (ripples[i].age >= ripples[i].life) ripples.splice(i, 1);
      }
      const coldMorning = (sky.season === 'winter' || sky.season === 'autumn') && sky.hour >= 4 && sky.hour <= 8;
      const oldFrost = frost;
      frost = Math.max(0, Math.min(1, frost + delta * (coldMorning ? 0.1 : -0.15)));
      if (frost > 0.005 && frostDirty && time - lastFrost > 500) { buildFrost(); lastFrost = time; }
      if (rain || puddles.length || ripples.length || frost > 0.005 || oldFrost !== frost) engine.requestOverlay();
    }
  });
  window.NatureEnvironment = { getState: () => ({ wind: force, gust, puddles: puddles.length, ripples: ripples.length, frost }) };
})();
