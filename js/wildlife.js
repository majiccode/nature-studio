(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  const butterflies = [];
  const flocks = [];
  const perchBirds = [], fireflies = [], dragonflies = [];
  const colors = ['#efa64d', '#f3df83', '#9bbdea', '#dfabcf', '#eee9cd'];
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  let habitat = { flowers: [], branches: [] };
  let habitatDirty = true;
  let lastHabitatCheck = -Infinity;
  let lastTime = null;
  let nextButterfly = 0;
  let nextFlock = 2;
  let nextPerch = 2;
  let clock = 0;
  let season = engine.getSkyState().season;

  function chooseDestination(butterfly) {
    const branches = habitat.branches;
    const flowers = habitat.flowers;
    const branchVisit = branches.length && Math.random() < 0.24;
    const anchors = branchVisit ? branches : flowers;
    const anchor = pick(anchors);
    if (!anchor) return;
    butterfly.fromX = butterfly.x;
    butterfly.fromY = butterfly.y;
    butterfly.target = { ...anchor, kind: branchVisit ? 'branch' : 'flower' };
    butterfly.progress = 0;
    butterfly.duration = Math.max(1.8, Math.hypot(anchor.x - butterfly.x, anchor.y - butterfly.y) / rand(65, 110));
    butterfly.arc = rand(35, 120);
    butterfly.state = 'flying';
  }

  function spawnButterfly() {
    const anchor = pick(habitat.flowers);
    const butterfly = {
      x: anchor.x + rand(-100, 100), y: Math.max(0, anchor.y - rand(40, 150)),
      size: rand(9, 15), color: pick(colors), phase: rand(0, Math.PI * 2),
      alpha: 0, state: 'flying', heading: 0
    };
    chooseDestination(butterfly);
    butterflies.push(butterfly);
  }

  function updateButterflies(delta, enabled) {
    const targetCount = enabled ? Math.min(14, Math.max(2, Math.ceil(habitat.flowers.length / 9))) : 0;
    if (butterflies.length < targetCount && clock >= nextButterfly) {
      spawnButterfly();
      nextButterfly = clock + rand(0.8, 2);
    }
    for (let i = butterflies.length - 1; i >= 0; i--) {
      const butterfly = butterflies[i];
      const keep = enabled && i < targetCount;
      butterfly.alpha = Math.max(0, Math.min(1, butterfly.alpha + delta * (keep ? 0.7 : -0.45)));
      if (!keep && butterfly.alpha === 0) { butterflies.splice(i, 1); continue; }
      butterfly.phase += delta * (butterfly.state === 'landed' ? 2 : 17);
      const anchors = butterfly.target.kind === 'branch' ? habitat.branches : habitat.flowers;
      const anchor = anchors.find((item) => item.id === butterfly.target.id);
      if (anchor) {
        butterfly.target.x = anchor.x;
        butterfly.target.y = anchor.y;
      } else if (enabled) {
        chooseDestination(butterfly);
      }
      if (butterfly.state === 'landed') {
        butterfly.x = butterfly.target.x;
        butterfly.y = butterfly.target.y - 2;
        butterfly.rest -= delta;
        if (butterfly.rest <= 0 && enabled) chooseDestination(butterfly);
        continue;
      }
      butterfly.progress = Math.min(1, butterfly.progress + delta / butterfly.duration);
      const t = butterfly.progress;
      const ease = t * t * (3 - 2 * t);
      const arc = Math.sin(t * Math.PI);
      const oldX = butterfly.x, oldY = butterfly.y;
      butterfly.x = butterfly.fromX + (butterfly.target.x - butterfly.fromX) * ease + (Math.sin(butterfly.phase * 0.48) * 13 + engine.getWind().force * 15) * arc;
      butterfly.y = butterfly.fromY + (butterfly.target.y - 2 - butterfly.fromY) * ease - arc * butterfly.arc + Math.sin(butterfly.phase * 0.7) * arc * 7;
      if (Math.hypot(butterfly.x - oldX, butterfly.y - oldY) > 0.1) {
        butterfly.heading = Math.atan2(butterfly.y - oldY, butterfly.x - oldX);
      }
      if (t === 1) {
        butterfly.state = 'landed';
        butterfly.rest = rand(2, 7);
      }
    }
  }

  function spawnFlock() {
    const migration = season === 'autumn' ? 0.75 : season === 'spring' ? 0.45 : 0.08;
    const starlingChance = season === 'autumn' || season === 'winter' ? 0.8 : 0.45;
    const type = Math.random() < migration ? 'geese' : Math.random() < starlingChance ? 'starlings' : 'bird';
    const direction = Math.random() < 0.5 ? -1 : 1;
    const count = type === 'geese' ? Math.floor(rand(7, 14)) : type === 'starlings' ? Math.floor(rand(12, 29)) : Math.floor(rand(1, 4));
    const flock = {
      type, direction, x: direction > 0 ? -80 : engine.width + 80,
      y: engine.groundY * rand(0.15, 0.46), speed: rand(160, 240),
      phase: rand(0, Math.PI * 2), age: 0,
      birds: Array.from({ length: count }, (_, index) => ({
        index, phase: rand(0, Math.PI * 2), size: type === 'geese' ? rand(17, 23) : rand(9, 14),
        dx: rand(-170, 170), dy: rand(-45, 45)
      }))
    };
    flocks.push(flock);
    engine.emit('birdcall', { type });
  }

  function updateBirds(delta) {
    if (flocks.length < 2 && clock >= nextFlock) {
      spawnFlock();
      nextFlock = clock + rand(10, 18);
    }
    for (let i = flocks.length - 1; i >= 0; i--) {
      const flock = flocks[i];
      flock.age += delta;
      flock.x += flock.direction * flock.speed * delta;
      if (flock.x < -600 || flock.x > engine.width + 600) flocks.splice(i, 1);
    }
  }

  function updateVisitors(delta) {
    if (habitat.branches.length && clock >= nextPerch && perchBirds.length < 4) {
      const anchor = pick(habitat.branches);
      perchBirds.push({ x: anchor.x + rand(-180, 180), y: anchor.y - 100, target: anchor,
        age: 0, rest: rand(4, 10), state: 'arriving', alpha: 0 });
      nextPerch = clock + rand(7, 14);
    }
    for (let i = perchBirds.length - 1; i >= 0; i--) {
      const bird = perchBirds[i]; bird.age += delta;
      if (bird.state !== 'leaving') bird.alpha = Math.min(1, bird.alpha + delta);
      if (!habitat.branches.some((anchor) => anchor.id === bird.target.id)) bird.state = 'leaving';
      if (bird.state === 'arriving') {
        const blend = 1 - Math.exp(-delta * 2);
        bird.x += (bird.target.x - bird.x) * blend;
        bird.y += (bird.target.y - 5 - bird.y) * blend;
        if (Math.hypot(bird.x - bird.target.x, bird.y - bird.target.y + 5) < 3) {
          bird.state = 'perched'; bird.age = 0; engine.emit('birdcall', { type: 'perched' });
        }
      } else if (bird.state === 'perched') {
        bird.rest -= delta;
        if (bird.rest <= 0) bird.state = 'leaving';
        else if (bird.age > 2 && Math.random() < delta * 0.3) {
          const near = habitat.branches.filter((anchor) => Math.hypot(anchor.x - bird.x, anchor.y - bird.y) < 140);
          bird.target = pick(near) || bird.target; bird.state = 'arriving'; bird.age = 0;
        }
      } else {
        bird.x += delta * 100; bird.y -= delta * 70; bird.alpha -= delta * 0.5;
        if (bird.alpha <= 0) perchBirds.splice(i, 1);
      }
    }
    const hour = engine.getSkyState().hour;
    const warm = season === 'spring' || season === 'summer';
    const night = hour >= 18 || hour <= 4;
    const flyAnchors = [...(habitat.grass || []), ...habitat.flowers, ...(habitat.water || [])];
    const fireflyTarget = season === 'summer' && night && flyAnchors.length ? 20 : 0;
    const dragonflyTarget = warm && !night && habitat.water?.length ? 5 : 0;
    for (const [list, target, anchors] of [[fireflies, fireflyTarget, flyAnchors], [dragonflies, dragonflyTarget, habitat.water || []]]) {
      if (list.length < target && Math.random() < delta * 3) {
        const anchor = pick(anchors);
        list.push({ anchor, phase: rand(0, 6.28), age: 0, alpha: 0, x: anchor.x, y: anchor.y - 30 });
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const bug = list[i]; bug.age += delta;
        bug.alpha = Math.max(0, Math.min(1, bug.alpha + delta * (i < target ? 0.6 : -0.5)));
        if (bug.alpha === 0 && i >= target) { list.splice(i, 1); continue; }
        bug.x = bug.anchor.x + Math.sin(bug.age * 0.8 + bug.phase) * (list === fireflies ? 45 : 100) + engine.getWind().force * 8;
        bug.y = bug.anchor.y - 30 - Math.sin(bug.age * 1.2 + bug.phase) * 20;
      }
    }
  }

  function drawVisitors(ctx) {
    for (const bird of perchBirds) {
      ctx.save(); ctx.translate(bird.x, bird.y); ctx.globalAlpha = bird.alpha * 0.9;
      if (bird.state !== 'perched') {
        ctx.strokeStyle = '#384a48'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-12, Math.sin(bird.age * 18) * 9); ctx.lineTo(0, 0);
        ctx.lineTo(12, Math.sin(bird.age * 18) * 9); ctx.stroke();
      }
      ctx.fillStyle = '#485c55'; ctx.beginPath(); ctx.ellipse(0, 0, 8, 5, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c5b89b'; ctx.beginPath(); ctx.arc(5, -4, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#252d2b'; ctx.fillRect(6, -5, 1, 1);
      ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(12, -3); ctx.lineTo(8, -2); ctx.fill(); ctx.restore();
    }
    for (const bug of fireflies) {
      const glow = (0.3 + Math.pow(Math.max(0, Math.sin(bug.age * 2 + bug.phase)), 3) * 0.7) * bug.alpha;
      const grad = ctx.createRadialGradient(bug.x, bug.y, 0, bug.x, bug.y, 15);
      grad.addColorStop(0, `rgba(237, 255, 140, ${glow * 0.6})`); grad.addColorStop(1, 'rgba(220, 255, 120, 0)');
      ctx.fillStyle = grad; ctx.fillRect(bug.x - 15, bug.y - 15, 30, 30);
      ctx.fillStyle = `rgba(250, 255, 177, ${glow})`; ctx.beginPath(); ctx.arc(bug.x, bug.y, 2, 0, Math.PI * 2); ctx.fill();
    }
    for (const bug of dragonflies) {
      ctx.save(); ctx.translate(bug.x, bug.y); ctx.globalAlpha = bug.alpha;
      ctx.strokeStyle = '#4eaca9'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(9, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(212, 239, 238, 0.7)'; ctx.lineWidth = 1.4;
      const span = 6 + Math.abs(Math.sin(bug.age * 50)) * 5;
      ctx.beginPath(); ctx.moveTo(-3, -span); ctx.lineTo(3, span); ctx.moveTo(3, -span); ctx.lineTo(-3, span); ctx.stroke(); ctx.restore();
    }
  }

  function drawButterfly(ctx, butterfly) {
    ctx.save();
    ctx.translate(butterfly.x, butterfly.y);
    ctx.rotate(butterfly.state === 'landed' ? -0.18 : butterfly.heading + Math.PI / 2);
    ctx.globalAlpha = butterfly.alpha * 0.9;
    const size = butterfly.size;
    const spread = butterfly.state === 'landed'
      ? 0.25 + Math.abs(Math.sin(butterfly.phase)) * 0.3
      : 0.18 + Math.abs(Math.sin(butterfly.phase)) * 0.82;
    ctx.fillStyle = butterfly.color;
    ctx.strokeStyle = '#4e3b32';
    ctx.lineWidth = 0.8;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * size * 0.35 * spread, -size * 0.18, size * 0.43 * spread, size * 0.4, side * -0.25, 0, Math.PI * 2);
      ctx.ellipse(side * size * 0.25 * spread, size * 0.25, size * 0.3 * spread, size * 0.29, side * 0.3, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff0ce';
      ctx.beginPath();
      ctx.arc(side * size * 0.47 * spread, -size * 0.24, size * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = butterfly.color;
    }
    ctx.strokeStyle = '#352c29';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -size * 0.4); ctx.lineTo(0, size * 0.4); ctx.stroke();
    ctx.restore();
  }

  function drawBird(ctx, flock, bird) {
    let dx = bird.dx, dy = bird.dy;
    if (flock.type === 'geese') {
      const rank = Math.ceil(bird.index / 2);
      dx = -flock.direction * rank * 36;
      dy = bird.index === 0 ? 0 : (bird.index % 2 ? -1 : 1) * rank * 24;
    } else if (flock.type === 'starlings') {
      dx += Math.sin(flock.age * 0.65 + bird.phase) * 25;
      dy += Math.sin(flock.age * 0.9 + bird.phase) * 16;
    }
    ctx.save();
    ctx.translate(flock.x + dx, flock.y + dy + Math.sin(flock.age * 0.45 + flock.phase) * 28);
    ctx.scale(flock.direction, 1);
    const size = Math.max(bird.size, 4 / engine.getViewState().zoom);
    const flap = Math.sin(flock.age * (flock.type === 'geese' ? 5.5 : 9) + bird.phase);
    ctx.strokeStyle = '#303c44';
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = Math.max(flock.type === 'geese' ? 1.8 : 1.3, 0.9 / engine.getViewState().zoom);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-size, flap * size * 0.55);
    ctx.quadraticCurveTo(-size * 0.5, -size * 0.24, 0, 0);
    ctx.quadraticCurveTo(size * 0.5, -size * 0.24, size, flap * size * 0.55);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-size * 0.25, 1); ctx.lineTo(size * 0.35, -1);
    if (flock.type === 'geese') ctx.lineTo(size * 0.62, -size * 0.15);
    ctx.stroke();
    ctx.restore();
  }

  function draw(ctx, { view, width, height }) {
    if (!butterflies.length && !flocks.length && !perchBirds.length && !fireflies.length && !dragonflies.length) return;
    ctx.save();
    ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
    ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    for (const flock of flocks) for (const bird of flock.birds) drawBird(ctx, flock, bird);
    for (const butterfly of butterflies) drawButterfly(ctx, butterfly);
    drawVisitors(ctx);
    ctx.restore();
  }

  engine.addOverlayRenderer(draw);
  engine.on('layerchange', (name) => {
    if (name === 'wood' || name === 'folliage' || name === 'water') habitatDirty = true;
  });
  engine.on('skychange', () => { season = engine.getSkyState().season; habitatDirty = true; });
  engine.registerTool('wildlife', {
    label: 'Wildlife', nonBrush: true,
    onResize() { habitatDirty = true; },
    onReset() {
      butterflies.length = 0;
      flocks.length = 0;
      perchBirds.length = 0; fireflies.length = 0; dragonflies.length = 0; nextPerch = 2;
      habitat = { flowers: [], branches: [] };
      habitatDirty = true;
      lastHabitatCheck = -Infinity;
      clock = 0;
      nextButterfly = 0;
      nextFlock = rand(1, 3);
      lastTime = null;
      engine.requestOverlay();
    },
    tick(time) {
      const delta = lastTime == null ? 0 : Math.max(0, Math.min(0.05, (time - lastTime) / 1000));
      lastTime = time;
      clock += delta;
      if ((habitatDirty || butterflies.length) && time - lastHabitatCheck > 700) {
        habitat = engine.getHabitat();
        habitatDirty = false;
        lastHabitatCheck = time;
      }
      const wasActive = butterflies.length || flocks.length || perchBirds.length || fireflies.length || dragonflies.length;
      const enabled = (season === 'spring' || season === 'summer') && habitat.flowers.length > 0;
      updateButterflies(delta, enabled);
      updateBirds(delta);
      updateVisitors(delta);
      if (wasActive || butterflies.length || flocks.length || perchBirds.length || fireflies.length || dragonflies.length) engine.requestOverlay();
    }
  });
  window.NatureWildlife = {
    getState: () => ({
      season, flowers: habitat.flowers.length, branches: habitat.branches.length,
      butterflies: butterflies.length,
      perchedBirds: perchBirds.filter((bird) => bird.state === 'perched').length,
      visitingBirds: perchBirds.length, fireflies: fireflies.length, dragonflies: dragonflies.length,
      landedOnFlowers: butterflies.filter((b) => b.state === 'landed' && b.target.kind === 'flower').length,
      landedOnBranches: butterflies.filter((b) => b.state === 'landed' && b.target.kind === 'branch').length,
      flocks: flocks.map((flock) => ({ type: flock.type, birds: flock.birds.length, formation: flock.type === 'geese' ? 'V' : 'loose' }))
    })
  };
})();
