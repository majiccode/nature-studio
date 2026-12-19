(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  const snowCtx = engine.layers.snow.ctx;
  const MAX_SNOW_DEPTH = 16;
  const MAX_SNOW_COVER = 0.9;
  const SNOW_COLOR = '#eef5ff';

  let width = 0;
  let height = 0;
  let groundY = 0;
  let viewW = 0;
  let viewH = 0;
  let season = 'summer';
  let storm = false;
  let precip = 'none';
  let previousPrecip = 'none';
  let cloudCover = 0;
  let cloudDarkness = 0;
  let cloudSampleNow = true;
  let lastWeatherCheck = 0;
  let snowLevel = 0;
  let drawnSnowLevel = 0;
  let snowDirty = true;
  let snowWasDrawn = false;
  let lastSnowDraw = 0;
  let lastTime = null;
  let thunderstorm = false;
  let lightningWait = 0;
  let lightning = null;
  let lightningStrikes = 0;
  let treeStrikes = 0;
  const fires = [];
  const fireParticles = [];
  const cloudFlash = document.createElement('canvas');
  const cloudFlashCtx = cloudFlash.getContext('2d');

  const drops = [];
  const flakes = [];

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 96;
  sampleCanvas.height = 54;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  const scratchA = document.createElement('canvas');
  const scratchB = document.createElement('canvas');
  const aCtx = scratchA.getContext('2d');
  const bCtx = scratchB.getContext('2d');

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  function sampleClouds() {
    if (!width || !height || !groundY) return;
    const cloud = engine.layers.cloud.canvas;
    const sw = sampleCanvas.width;
    const sh = sampleCanvas.height;
    try {
      sampleCtx.clearRect(0, 0, sw, sh);
      sampleCtx.drawImage(cloud, 0, 0, cloud.width, Math.max(1, groundY), 0, 0, sw, sh);
      const data = sampleCtx.getImageData(0, 0, sw, sh).data;
      let alphaSum = 0;
      let darkSum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3] / 255;
        if (a <= 0.01) continue;
        alphaSum += a;
        const lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
        darkSum += a * (1 - lum);
      }
      const count = sw * sh;
      cloudCover = alphaSum / count;
      cloudDarkness = darkSum / count;
    } catch (_) {
      cloudCover = 0;
      cloudDarkness = 0;
    }
    // Hysteresis keeps the weather steady while a cloud brush is moving.
    if (storm) {
      if (cloudCover < 0.26 || cloudDarkness < 0.06) storm = false;
    } else if (cloudCover > 0.33 && cloudDarkness > 0.1) {
      storm = true;
    }
  }

  function fillParticles() {
    const dropTarget = Math.min(420, Math.max(120, Math.round(viewW * viewH / 4200)));
    const flakeTarget = Math.min(320, Math.max(90, Math.round(viewW * viewH / 5000)));
    if (drops.length < dropTarget) {
      while (drops.length < dropTarget) {
        const vy = rand(720, 1180);
        drops.push({
          x: rand(-120, viewW + 120),
          y: rand(-viewH, viewH),
          vx: -vy * rand(0.14, 0.24),
          vy,
          len: rand(0.016, 0.026),
          width: rand(0.7, 1.5),
          alpha: rand(0.22, 0.55)
        });
      }
    }
    if (flakes.length < flakeTarget) {
      while (flakes.length < flakeTarget) {
        flakes.push({
          x: rand(-60, viewW + 60),
          y: rand(-viewH, viewH),
          radius: rand(0.8, 2.9),
          vy: rand(28, 76),
          drift: rand(-9, 9),
          sway: rand(8, 26),
          phase: rand(0, Math.PI * 2),
          spin: rand(0.6, 1.8),
          alpha: rand(0.45, 0.9)
        });
      }
    }
  }

  function updateParticles(delta) {
    if (precip === 'rain') {
      fillParticles();
      for (const drop of drops) {
        drop.x += (drop.vx + engine.getWind().force * 35) * delta;
        drop.y += drop.vy * delta;
        if (drop.y > viewH + 40) {
          drop.y = rand(-90, -10);
          drop.x = rand(0, viewW + 120);
        }
        if (drop.x < -140) drop.x += viewW + 280;
      }
    } else if (precip === 'snow') {
      fillParticles();
      for (const flake of flakes) {
        flake.phase += delta * flake.spin;
        flake.x += (Math.sin(flake.phase) * flake.sway + flake.drift + engine.getWind().force * 12) * delta;
        flake.y += flake.vy * delta;
        if (flake.y > viewH + 8) {
          flake.y = rand(-40, -8);
          flake.x = rand(-20, viewW + 20);
        }
        if (flake.x < -40) flake.x += viewW + 80;
        if (flake.x > viewW + 40) flake.x -= viewW + 80;
      }
    }
  }

  function igniteTree(target) {
    if (fires.length >= 3 || fires.some((fire) => Math.hypot(fire.x - target.x, fire.y - target.y) < 80)) return;
    fires.push({ x: target.x, y: target.y, age: 0, life: rand(12, 22), emission: 0 });
  }

  function buildCloudFlash(origin) {
    const scale = Math.min(1, 640 / width);
    cloudFlash.width = Math.max(1, Math.ceil(width * scale));
    cloudFlash.height = Math.max(1, Math.ceil(groundY * scale));
    const ctx = cloudFlashCtx;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.drawImage(engine.layers.cloud.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    const radius = Math.max(width * 0.38, groundY * 0.6);
    const glow = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, radius);
    glow.addColorStop(0, 'rgba(245, 249, 255, 0.98)');
    glow.addColorStop(0.25, 'rgba(215, 232, 255, 0.85)');
    glow.addColorStop(0.65, 'rgba(172, 202, 255, 0.4)');
    glow.addColorStop(1, 'rgba(148, 181, 242, 0.08)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, groundY);
    ctx.globalCompositeOperation = 'destination-out';
    for (const name of ['hill', 'wood', 'leaf', 'folliage', 'rock']) {
      ctx.drawImage(engine.layers[name].canvas, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function strikeLightning() {
    const branches = engine.getHabitat().branches.filter((branch) => branch.y < groundY - 20);
    const tree = branches.length && Math.random() < 0.35
      ? branches[Math.floor(Math.random() * branches.length)] : null;
    const target = tree || { x: rand(width * 0.1, width * 0.9), y: groundY + rand(0, (height - groundY) * 0.4) };
    const start = { x: clamp(target.x + rand(-width * 0.18, width * 0.18), 0, width), y: rand(0, groundY * 0.18) };
    const points = [start];
    const segments = 14;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      points.push({
        x: start.x + (target.x - start.x) * t + rand(-45, 45) * Math.sin(t * Math.PI),
        y: start.y + (target.y - start.y) * t
      });
    }
    points.push({ x: target.x, y: target.y });
    const forks = [];
    for (let i = 3; i < segments - 2; i += 4) {
      const p = points[i];
      forks.push([p,
        { x: p.x + rand(-90, 90), y: p.y + rand(20, 60) },
        { x: p.x + rand(-150, 150), y: p.y + rand(70, 140) }]);
    }
    lightning = { points, forks, age: 0, life: 0.46, tree: Boolean(tree) };
    buildCloudFlash(start);
    lightningStrikes++;
    engine.emit('lightningstrike', { x: target.x, y: target.y, tree: Boolean(tree) });
    if (tree) { treeStrikes++; igniteTree(target); }
  }

  function updateThunder(delta) {
    if (thunderstorm) {
      lightningWait -= delta;
      if (lightningWait <= 0) {
        strikeLightning();
        lightningWait = rand(5, 12);
      }
    }
    if (lightning) {
      lightning.age += delta;
      if (lightning.age >= lightning.life) lightning = null;
    }
    for (let i = fires.length - 1; i >= 0; i--) {
      const fire = fires[i];
      fire.age += delta * (precip === 'rain' ? 1.7 : precip === 'snow' ? 2.2 : 1);
      const strength = Math.min(1, (fire.life - fire.age) / 4);
      if (strength <= 0) { fires.splice(i, 1); continue; }
      fire.emission = Math.min(4, fire.emission + delta * 32 * strength);
      while (fire.emission >= 1) {
        fire.emission--;
        if (fireParticles.length >= 180) break;
        const smoke = Math.random() < 0.3;
        fireParticles.push({
          x: fire.x + rand(-9, 9), y: fire.y + rand(-3, 7),
          vx: rand(-12, 12), vy: smoke ? rand(-35, -18) : rand(-75, -35),
          age: 0, life: smoke ? rand(1.5, 3) : rand(0.35, 1),
          size: smoke ? rand(5, 11) : rand(3, 8), smoke, phase: rand(0, Math.PI * 2)
        });
      }
    }
    for (let i = fireParticles.length - 1; i >= 0; i--) {
      const particle = fireParticles[i];
      particle.age += delta;
      if (particle.age >= particle.life) { fireParticles.splice(i, 1); continue; }
      particle.x += (particle.vx + Math.sin(particle.age * 8 + particle.phase) * 7) * delta;
      particle.y += particle.vy * delta;
    }
  }

  function drawThunder(ctx, { view }) {
    ctx.save();
    ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    if (lightning) {
      const pulse = lightning.age < 0.08 ? 1 : lightning.age > 0.14 && lightning.age < 0.23 ? 0.8 : 0.22;
      const fade = Math.max(0, 1 - lightning.age / lightning.life);
      ctx.fillStyle = `rgba(214, 228, 255, ${pulse * fade * 0.2})`;
      ctx.fillRect(0, 0, width, height);
      ctx.save();
      ctx.globalAlpha = pulse * fade;
      ctx.drawImage(cloudFlash, 0, 0, width, groundY);
      ctx.restore();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const path = (points) => {
        ctx.beginPath();
        points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
        ctx.stroke();
      };
      ctx.strokeStyle = `rgba(140, 181, 255, ${pulse * fade * 0.45})`;
      ctx.lineWidth = 15;
      path(lightning.points);
      ctx.strokeStyle = `rgba(235, 245, 255, ${pulse * fade})`;
      ctx.lineWidth = 3;
      path(lightning.points);
      ctx.lineWidth = 1.4;
      for (const fork of lightning.forks) path(fork);
    }
    for (const fire of fires) {
      const strength = Math.min(1, (fire.life - fire.age) / 4);
      const glow = ctx.createRadialGradient(fire.x, fire.y, 0, fire.x, fire.y, 40);
      glow.addColorStop(0, `rgba(255, 156, 38, ${strength * 0.4})`);
      glow.addColorStop(1, 'rgba(255, 100, 20, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(fire.x - 40, fire.y - 40, 80, 80);
    }
    for (const particle of fireParticles) {
      const t = particle.age / particle.life;
      ctx.fillStyle = particle.smoke
        ? `rgba(65, 69, 74, ${(1 - t) * 0.25})`
        : `rgba(255, ${Math.round(210 - t * 140)}, ${Math.round(95 * (1 - t))}, ${(1 - t) * 0.9})`;
      ctx.beginPath();
      const radius = particle.size * (particle.smoke ? 1 + t : 1 - t * 0.7);
      ctx.ellipse(particle.x, particle.y, radius * 0.6, radius, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOverlay(ctx, state) {
    if (lightning || fires.length || fireParticles.length) drawThunder(ctx, state);
    if (precip === 'none') return;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    if (precip === 'rain') {
      ctx.lineCap = 'round';
      for (const drop of drops) {
        if (drop.y < -40 || drop.y > h + 40) continue;
        ctx.strokeStyle = `rgba(186, 214, 238, ${drop.alpha.toFixed(3)})`;
        ctx.lineWidth = drop.width;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x + drop.vx * drop.len, drop.y + drop.vy * drop.len);
        ctx.stroke();
      }
    } else {
      for (const flake of flakes) {
        if (flake.y < -10 || flake.y > h + 10) continue;
        ctx.fillStyle = `rgba(246, 251, 255, ${flake.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function resetScratch() {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    for (const canvas of [scratchA, scratchB]) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function silhouetteInto(source) {
    aCtx.globalAlpha = 1;
    aCtx.globalCompositeOperation = 'source-over';
    aCtx.clearRect(0, 0, width, height);
    aCtx.drawImage(source, 0, 0);
    aCtx.globalCompositeOperation = 'source-in';
    aCtx.fillStyle = SNOW_COLOR;
    aCtx.fillRect(0, 0, width, height);
    aCtx.globalCompositeOperation = 'source-over';
  }

  function topCapFrom(depth, alpha, clipAbove) {
    if (alpha <= 0 || depth <= 0) return;
    bCtx.globalAlpha = 1;
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.clearRect(0, 0, width, height);
    bCtx.drawImage(scratchA, 0, 0);
    // Remove the interior and bottom edge, keeping only the top depth band.
    bCtx.globalCompositeOperation = 'destination-out';
    bCtx.drawImage(scratchA, 0, depth);
    bCtx.globalCompositeOperation = 'source-over';
    snowCtx.save();
    if (clipAbove != null) {
      snowCtx.beginPath();
      snowCtx.rect(0, 0, width, Math.max(0, clipAbove));
      snowCtx.clip();
    }
    snowCtx.globalAlpha = clamp(alpha, 0, 1);
    snowCtx.drawImage(scratchB, 0, 0);
    snowCtx.restore();
  }

  function addSnowLayer(source, depth, capAlpha, dustAlpha, clipAbove) {
    if (!source) return;
    silhouetteInto(source);
    if (dustAlpha > 0) {
      snowCtx.save();
      if (clipAbove != null) {
        snowCtx.beginPath();
        snowCtx.rect(0, 0, width, Math.max(0, clipAbove));
        snowCtx.clip();
      }
      snowCtx.globalAlpha = clamp(dustAlpha, 0, 1);
      snowCtx.drawImage(scratchA, 0, 0);
      snowCtx.restore();
    }
    topCapFrom(depth, capAlpha, clipAbove);
  }

  function occludeSnow(...names) {
    snowCtx.save();
    snowCtx.globalAlpha = 1;
    snowCtx.globalCompositeOperation = 'destination-out';
    for (const name of names) snowCtx.drawImage(engine.layers[name].canvas, 0, 0);
    snowCtx.restore();
  }

  function drawSnowLayer() {
    if (!width || !height) return;
    if (snowLevel <= 0.0005) {
      if (snowWasDrawn) {
        snowCtx.clearRect(0, 0, width, height);
        snowWasDrawn = false;
        drawnSnowLevel = 0;
        engine.notifyLayer('snow');
      }
      snowDirty = false;
      return;
    }

    const depthCap = Math.min(MAX_SNOW_DEPTH, snowLevel * MAX_SNOW_DEPTH);
    const cover = clamp(snowLevel * 1.25, 0, MAX_SNOW_COVER);
    snowCtx.clearRect(0, 0, width, height);

    const groundHeight = Math.max(0, height - groundY);
    if (groundHeight > 0) {
      snowCtx.save();
      snowCtx.beginPath();
      snowCtx.rect(0, groundY, width, groundHeight);
      snowCtx.clip();
      const grad = snowCtx.createLinearGradient(0, groundY, 0, height);
      grad.addColorStop(0, `rgba(238, 245, 255, ${(0.28 + cover * 0.5).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(232, 241, 252, ${(0.4 + cover * 0.5).toFixed(3)})`);
      grad.addColorStop(1, `rgba(220, 232, 248, ${(0.46 + cover * 0.46).toFixed(3)})`);
      snowCtx.fillStyle = grad;
      snowCtx.fillRect(0, groundY, width, groundHeight);
      // Keep water, rocks and grass readable through the snow blanket.
      snowCtx.globalCompositeOperation = 'destination-out';
      snowCtx.globalAlpha = 1;
      snowCtx.drawImage(engine.layers.water.canvas, 0, 0);
      snowCtx.globalAlpha = 0.9;
      snowCtx.drawImage(engine.layers.rock.canvas, 0, 0);
      snowCtx.globalAlpha = 0.55;
      snowCtx.drawImage(engine.layers.folliage.canvas, 0, 0);
      snowCtx.globalCompositeOperation = 'source-over';
      snowCtx.globalAlpha = 1;
      snowCtx.restore();
    }

    addSnowLayer(engine.layers.hill.canvas,
      Math.min(8, 2 + depthCap * 0.5), cover * 0.92, cover * 0.55, null);
    occludeSnow('water', 'scenery', 'wood', 'leaf', 'folliage', 'rock');
    addSnowLayer(engine.layers.scenery.canvas,
      Math.min(8, 1 + depthCap * 0.4), cover * 0.9, cover * 0.28, null);
    occludeSnow('wood', 'leaf', 'folliage', 'rock');
    addSnowLayer(engine.layers.wood.canvas,
      Math.min(11, 1.5 + depthCap * 0.55), Math.min(1, cover * 0.98),
      Math.min(0.45, cover * 0.38), groundY);
    occludeSnow('leaf', 'folliage', 'rock');
    addSnowLayer(engine.layers.leaf.canvas,
      Math.min(10, 2 + depthCap * 0.6), Math.min(1, cover * 0.98),
      Math.min(0.6, cover * 0.55), null);
    occludeSnow('folliage', 'rock');
    addSnowLayer(engine.layers.folliage.canvas,
      Math.min(9, 1.5 + depthCap * 0.45), Math.min(1, cover * 0.96),
      Math.min(0.55, cover * 0.5), null);
    occludeSnow('rock');
    addSnowLayer(engine.layers.rock.canvas,
      Math.min(5, 1.2 + depthCap * 0.28), cover * 0.9, cover * 0.2, null);

    snowWasDrawn = true;
    drawnSnowLevel = snowLevel;
    snowDirty = false;
    engine.notifyLayer('snow');
  }

  engine.setOverlayRenderer(drawOverlay);

  engine.on('layerchange', (name) => {
    if (name === 'cloud') {
      cloudSampleNow = true;
    } else if (['wood', 'leaf', 'hill', 'rock', 'folliage', 'water', 'scenery'].includes(name)) {
      snowDirty = true;
    }
  });

  engine.on('skychange', () => {
    cloudSampleNow = true;
  });

  engine.on('beforeexport', () => {
    if (snowDirty || Math.abs(snowLevel - drawnSnowLevel) > 0.0005) drawSnowLayer();
  });

  engine.registerTool('weather', {
    label: 'Weather',
    serialize: () => ({ snowLevel }),
    restore(data) { snowLevel = clamp(data.snowLevel || 0, 0, 1); snowDirty = true; drawSnowLayer(); },
    hint: 'Heavy cloud cover brings rain, or snow in winter',
    nonBrush: true,

    onResize() {
      width = engine.width;
      height = engine.height;
      groundY = engine.groundY;
      const view = engine.getViewState();
      viewW = view.width;
      viewH = view.height;
      resetScratch();
      drops.length = 0;
      flakes.length = 0;
      snowDirty = true;
      cloudSampleNow = true;
      engine.requestOverlay();
    },

    onReset() {
      thunderstorm = false;
      lightningWait = 0;
      lightning = null;
      lightningStrikes = 0;
      treeStrikes = 0;
      fires.length = 0;
      fireParticles.length = 0;
      lastTime = null;
      storm = false;
      cloudCover = 0;
      cloudDarkness = 0;
      cloudSampleNow = true;
      snowLevel = 0;
      drawnSnowLevel = 0;
      snowWasDrawn = false;
      snowDirty = false;
      precip = 'none';
      previousPrecip = 'none';
      drops.length = 0;
      flakes.length = 0;
      engine.requestOverlay();
    },

    tick(time) {
      const delta = lastTime == null ? 0 : clamp((time - lastTime) / 1000, 0, 0.05);
      lastTime = time;
      const now = time || performance.now();
      const view = engine.getViewState();
      viewW = view.width;
      viewH = view.height;

      const sampleDue = cloudSampleNow && now - lastWeatherCheck > 110;
      if (sampleDue) {
        cloudSampleNow = false;
        lastWeatherCheck = now;
        season = engine.getSkyState().season;
        sampleClouds();
        precip = storm ? (season === 'winter' ? 'snow' : 'rain') : 'none';
        const wasThunderstorm = thunderstorm;
        thunderstorm = season === 'summer' && storm && (thunderstorm
          ? cloudCover >= 0.72 && cloudDarkness >= 0.18
          : cloudCover >= 0.8 && cloudDarkness >= 0.24);
        if (thunderstorm && !wasThunderstorm) lightningWait = rand(1, 3);
      }

      const hadThunderEffects = lightning || fires.length || fireParticles.length;
      updateThunder(delta);
      if (hadThunderEffects || lightning || fires.length || fireParticles.length) engine.requestOverlay();

      const snowing = storm && season === 'winter';
      if (snowing) {
        snowLevel = Math.min(1, snowLevel + delta * 0.07);
      } else if (snowLevel > 0) {
        snowLevel = Math.max(0, snowLevel - delta * (season === 'winter' ? 0.012 : 0.075));
      }

      if (precip !== 'none') {
        updateParticles(delta);
        engine.requestOverlay();
      } else if (previousPrecip !== 'none') {
        engine.requestOverlay();
      }
      previousPrecip = precip;

      if (snowLevel <= 0.0005) snowDirty = false;
      const levelChanged = Math.abs(snowLevel - drawnSnowLevel) > 0.015;
      const needsLayer = levelChanged || (snowDirty && snowLevel > 0.0005) ||
        (snowLevel <= 0.0005 && snowWasDrawn);
      if (needsLayer && now - lastSnowDraw > 140) {
        lastSnowDraw = now;
        drawSnowLayer();
      }
    }
  });

  window.NatureWeather = {
    getState: () => ({
      precip,
      storm,
      thunderstorm,
      lightning: Boolean(lightning),
      lightningStrikes,
      treeStrikes,
      fires: fires.length,
      fireParticles: fireParticles.length,
      season,
      snowLevel,
      cloudCover,
      cloudDarkness,
      maxSnowDepth: MAX_SNOW_DEPTH
    })
  };
})();
