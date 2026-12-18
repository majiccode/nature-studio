(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  const woodCtx = engine.layers.wood.ctx;
  const leafCtx = engine.layers.leaf.ctx;

  // Brush settings, driven by the UI layer (js/ui.js)
  const settings = {
    thickness: 1.1,
    organic: 0.9,
    bark: 'oak',
    foliage: 'summer'
  };

  let width = 0;
  let height = 0;
  let groundY = 0;

  // State
  let branches = [];
  let currentStroke = null;
  let isDrawing = false;

  // Spatial grid for twig attachment points
  const GRID_SIZE = 24;
  let twigGrid = new Map();
  let twigNodes = [];

  // Leaves
  let fallingLeaves = [];
  let attachedClusters = [];
  let windForce = 0;
  let windPhase = 0;
  let leafLayerHasContent = false;

  // Palettes sampled from real bark: a full tonal range (deep shadow -> rim)
  // plus moss and a texture type so each species reads distinctly.
  const BARK_PALETTES = {
    oak: {
      type: 'fissured',
      deepShadow: '#1a1109',
      shadow: '#2e2015',
      base: '#4a3826',
      midtone: '#5c4630',
      highlight: '#7a5f42',
      rim: '#9a7d5a',
      grain: '#1c130b',
      moss: '#4a5a2a'
    },
    birch: {
      type: 'birch',
      deepShadow: '#7c776e',
      shadow: '#a8a39a',
      base: '#d6d2c8',
      midtone: '#e2ded4',
      highlight: '#f4f1ea',
      rim: '#ffffff',
      grain: '#2a2622',
      moss: '#6a7a3a'
    },
    redwood: {
      type: 'fissured',
      deepShadow: '#20100a',
      shadow: '#3a1a10',
      base: '#5e2e1e',
      midtone: '#74392a',
      highlight: '#8f4a33',
      rim: '#b06a4a',
      grain: '#2a0f08',
      moss: '#4a5a2a'
    },
    dark: {
      type: 'fissured',
      deepShadow: '#0d0b0a',
      shadow: '#1c1815',
      base: '#332d29',
      midtone: '#443c36',
      highlight: '#5c524a',
      rim: '#786c62',
      grain: '#0a0807',
      moss: '#3a4a2a'
    },
    pine: {
      type: 'fissured',
      deepShadow: '#241810',
      shadow: '#33241a',
      base: '#5a4433',
      midtone: '#6a5140',
      highlight: '#7a5f45',
      rim: '#96785a',
      grain: '#1e130c',
      moss: '#3f5230'
    },
    willow: {
      type: 'fissured',
      deepShadow: '#2a2218',
      shadow: '#3f3527',
      base: '#6a5a44',
      midtone: '#7a6a52',
      highlight: '#8a785c',
      rim: '#a8946e',
      grain: '#2a2218',
      moss: '#56603a'
    }
  };

  // Deterministic PRNG so bark texture is stable across redraws.
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function currentLight() {
    if (engine.getLighting) return engine.getLighting();
    return {
      dirX: 0.4,
      dirY: 0.8,
      intensity: 0.8,
      lightColor: '#fff4d6',
      shadowColor: '#151515',
      ambient: '#5a5a5a'
    };
  }

  // Find the closest existing limb node to a branch start point. The reach
  // grows with the node radius so clicking anywhere on a trunk's edge attaches.
  function findJunction(pt) {
    let best = null;
    const consider = (node, branch) => {
      const d = Math.hypot(pt.x - node.x, pt.y - node.y);
      const reach = node.r + 16;
      if (d > reach) return;
      const score = d - node.r;
      if (!best || score < best.score) best = { node, branch, score };
    };

    for (const b of branches) {
      for (const n of b.nodes) consider(n, b);
      for (const twig of b.subTwigs) {
        for (const n of twig.nodes) consider(n, b);
      }
    }
    return best;
  }

  const LEAF_PALETTES = {
    summer: ['#2d5a27', '#3a7532', '#4c9141', '#6ab04c', '#8bc34a', '#1e421a'],
    autumn: ['#c0392b', '#d35400', '#e67e22', '#f39c12', '#f1c40f', '#8e281d'],
    sakura: ['#ffb7c5', '#ff9eb5', '#ffcce0', '#f78da7', '#fff0f5', '#e86f8c'],
    meadow: ['#4c9141', '#8bc34a', '#f1c40f', '#e67e22', '#ffb7c5', '#3a7532']
  };

  // Smooth & organically perturb a raw user stroke
  function morphStrokeToBranch(rawPoints) {
    if (rawPoints.length < 2) return null;

    // Resample points evenly
    const resampled = [rawPoints[0]];
    const step = 6;
    let accDist = 0;

    for (let i = 1; i < rawPoints.length; i++) {
      const prev = rawPoints[i - 1];
      const curr = rawPoints[i];
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const d = Math.hypot(dx, dy);
      if (d === 0) continue;

      let remaining = d;
      let sx = prev.x;
      let sy = prev.y;
      const ux = dx / d;
      const uy = dy / d;

      while (accDist + remaining >= step) {
        const needed = step - accDist;
        sx += ux * needed;
        sy += uy * needed;
        resampled.push({ x: sx, y: sy });
        remaining -= needed;
        accDist = 0;
      }
      accDist += remaining;
    }
    resampled.push(rawPoints[rawPoints.length - 1]);

    if (resampled.length < 2) return null;

    const scale = settings.thickness;
    const wiggle = settings.organic;
    let palette = BARK_PALETTES[settings.bark];

    const startPt = resampled[0];
    const endPt = resampled[resampled.length - 1];

    // Height factor: 1 near ground, smaller higher up
    const groundProximityStart = Math.max(0.15, Math.min(1.25, (startPt.y / groundY)));
    const groundProximityEnd = Math.max(0.08, Math.min(1.0, (endPt.y / groundY)));

    // If the stroke starts on an existing limb, snap to it, inherit its bark
    // palette and match its width so the join reads as one continuous tree.
    const junction = findJunction(startPt);
    let baseRadius;
    let tipRadius;
    let rootFlareEnabled = false;

    if (junction) {
      const node = junction.node;
      startPt.x = node.x;
      startPt.y = node.y;
      resampled[0] = startPt;
      baseRadius = Math.max(1.4, node.r * 0.98);
      // Match the parent width at the join, then taper to a believable tip
      tipRadius = Math.max(1.1, Math.min(baseRadius * 0.22, 4.5 * scale));
      palette = junction.branch.palette;
    } else {
      baseRadius = Math.pow(groundProximityStart, 1.8) * 26 * scale;
      tipRadius = Math.max(1.2, Math.pow(groundProximityEnd, 2.2) * 8 * scale);
      rootFlareEnabled = groundProximityStart > 0.88;
    }

    // Ensure taper from base to tip
    if (tipRadius > baseRadius * 0.65) {
      tipRadius = Math.max(1.1, baseRadius * 0.32);
    }

    // Apply organic wood grain curvature (low-frequency noise walk)
    let angleOffset = (Math.random() - 0.5) * 0.4;
    const nodes = [];
    const totalLen = resampled.length - 1;

    for (let i = 0; i < resampled.length; i++) {
      const t = i / totalLen;
      const pt = resampled[i];

      // Taper profile (thicker flare at the very base if near ground)
      const rootFlare = (rootFlareEnabled && t < 0.18)
        ? Math.pow((0.18 - t) / 0.18, 2) * 10 * scale
        : 0;

      const radius = baseRadius * Math.pow(1 - t, 0.85) + tipRadius * t + rootFlare;

      // Subtle organic bend perpendicular to stroke
      angleOffset += (Math.random() - 0.5) * 0.35 * wiggle;
      angleOffset *= 0.88;

      let nx = 0, ny = 0;
      if (i < totalLen) {
        const next = resampled[i + 1];
        const ang = Math.atan2(next.y - pt.y, next.x - pt.x) + Math.PI / 2;
        const amp = Math.sin(t * Math.PI) * 5.5 * wiggle;
        nx = Math.cos(ang) * Math.sin(angleOffset) * amp;
        ny = Math.sin(ang) * Math.sin(angleOffset) * amp;
      }

      nodes.push({
        x: pt.x + nx,
        y: pt.y + ny,
        r: Math.max(1.0, radius)
      });
    }

    // Generate automatic fine secondary twigs near the upper half of the stroke
    const subTwigs = [];
    if (baseRadius > 4) {
      const twigCount = Math.floor(totalLen * 0.22);
      for (let k = 0; k < twigCount; k++) {
        const idx = Math.floor((0.45 + Math.random() * 0.52) * totalLen);
        const parent = nodes[idx];
        if (!parent || parent.r > 9) continue;

        const prev = nodes[Math.max(0, idx - 1)];
        const baseAng = Math.atan2(parent.y - prev.y, parent.x - prev.x);
        const side = Math.random() < 0.5 ? -1 : 1;
        const twigAng = baseAng + side * (0.45 + Math.random() * 0.55);
        const twigLen = (14 + Math.random() * 24) * scale;

        const twigPts = [];
        const steps = 4;
        let cx = parent.x;
        let cy = parent.y;
        let curAng = twigAng;

        for (let s = 0; s <= steps; s++) {
          const st = s / steps;
          twigPts.push({
            x: cx,
            y: cy,
            r: Math.max(0.7, parent.r * 0.55 * (1 - st * 0.75))
          });
          curAng += (Math.random() - 0.5) * 0.3;
          cx += Math.cos(curAng) * (twigLen / steps);
          cy += Math.sin(curAng) * (twigLen / steps);
        }
        subTwigs.push({
          nodes: twigPts,
          seed: (Math.random() * 1e9) | 0
        });
      }
    }

    return {
      nodes,
      subTwigs,
      palette,
      seed: (Math.random() * 1e9) | 0,
      junction
    };
  }

  function renderBranch(ctx, branch) {
    drawTaperedLimb(ctx, branch.nodes, branch.palette, {
      drawBarkTexture: true,
      baseMoss: true,
      seed: branch.seed,
      junction: branch.junction
    });
    for (const twig of branch.subTwigs) {
      drawTaperedLimb(ctx, twig.nodes, branch.palette, {
        drawBarkTexture: false,
        seed: twig.seed
      });
    }
  }

  function strokeSide(ctx, side) {
    ctx.beginPath();
    ctx.moveTo(side[0].x, side[0].y);
    for (let i = 1; i < side.length; i++) {
      ctx.lineTo(side[i].x, side[i].y);
    }
    ctx.stroke();
  }

  function drawFissures(ctx, nodes, perps, rng, deepCol, rimCol) {
    const maxR = nodes[0].r;
    const ridges = Math.min(18, Math.max(3, Math.floor(maxR / 2.2)));

    for (let r = 0; r < ridges; r++) {
      const off = ((r + 0.5) / ridges) * 1.7 - 0.85;
      const phase = rng() * Math.PI * 2;
      const wobble = 0.05 + rng() * 0.12;
      const lw = Math.max(0.5, maxR * 0.045 * (0.6 + rng()));

      ctx.strokeStyle = deepCol;
      ctx.globalAlpha = 0.16 + rng() * 0.3;
      ctx.lineWidth = lw;
      ctx.beginPath();
      let started = false;

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const p = perps[i];
        const t = i / (nodes.length - 1);
        const lateral = off + Math.sin(t * 6.283 + phase) * wobble;
        const gx = n.x + p.x * lateral * n.r;
        const gy = n.y + p.y * lateral * n.r;

        if (rng() < 0.08) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(gx, gy);
          started = true;
        } else {
          ctx.lineTo(gx, gy);
        }
      }
      ctx.stroke();

      // Raised bark catches a little light on the lit side of each fissure
      if (rng() < 0.6) {
        ctx.strokeStyle = rimCol;
        ctx.globalAlpha = 0.08 + rng() * 0.1;
        ctx.lineWidth = Math.max(0.4, lw * 0.7);
        ctx.beginPath();
        started = false;

        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const p = perps[i];
          const t = i / (nodes.length - 1);
          const lateral = off + 0.06 + Math.sin(t * 6.283 + phase) * wobble;
          const gx = n.x + p.x * lateral * n.r;
          const gy = n.y + p.y * lateral * n.r;

          if (!started) {
            ctx.moveTo(gx, gy);
            started = true;
          } else {
            ctx.lineTo(gx, gy);
          }
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawLenticels(ctx, nodes, perps, palette, rng) {
    const count = Math.floor(nodes.length * 0.7);
    for (let k = 0; k < count; k++) {
      const idx = Math.floor(rng() * nodes.length);
      const n = nodes[idx];
      const p = perps[idx];
      if (n.r < 2.2) continue;

      const lateral = (rng() * 2 - 1) * 0.82;
      const cx = n.x + p.x * lateral * n.r;
      const cy = n.y + p.y * lateral * n.r;
      const len = Math.max(2, n.r * (0.18 + rng() * 0.4));
      const ang = Math.atan2(p.y, p.x);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.22 + rng() * 0.34;
      ctx.fillStyle = palette.grain;
      ctx.beginPath();
      ctx.ellipse(0, 0, len, len * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawSpeckle(ctx, nodes, perps, rng, deepCol, rimCol) {
    const maxR = nodes[0].r;
    const count = Math.floor(maxR * 1.6);
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(rng() * nodes.length);
      const n = nodes[idx];
      const p = perps[idx];
      const lateral = (rng() * 2 - 1) * 0.92;
      const x = n.x + p.x * lateral * n.r + (rng() - 0.5) * 2;
      const y = n.y + p.y * lateral * n.r + (rng() - 0.5) * 2;
      const s = 0.6 + rng() * 1.6;

      ctx.globalAlpha = 0.06 + rng() * 0.14;
      ctx.fillStyle = rng() < 0.55 ? deepCol : rimCol;
      ctx.fillRect(x, y, s, s);
    }
    ctx.globalAlpha = 1;
  }

  function drawMoss(ctx, nodes, perps, palette, rng) {
    const limit = Math.max(2, Math.floor(nodes.length * 0.3));
    for (let i = 0; i < 12; i++) {
      const idx = Math.floor(rng() * limit);
      const n = nodes[idx];
      const p = perps[idx];
      const lateral = (rng() * 2 - 1) * 0.75;
      const x = n.x + p.x * lateral * n.r;
      const y = n.y + p.y * lateral * n.r;
      const rad = 2 + rng() * 6;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, engine.withAlpha(palette.moss, 0.28 + rng() * 0.2));
      g.addColorStop(1, engine.withAlpha(palette.moss, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTaperedLimb(ctx, nodes, palette, opts = {}) {
    if (nodes.length < 2) return;

    const rng = mulberry32(opts.seed == null ? 1 : opts.seed);
    const light = currentLight();
    const litX = -light.dirX;
    const litY = -light.dirY;
    const intensity = light.intensity == null ? 0.8 : light.intensity;
    const mix = engine.mixColor;

    const rimCol = mix(palette.rim || palette.highlight, light.lightColor, 0.55 * intensity);
    const hiCol = mix(palette.highlight, light.lightColor, 0.35 * intensity);
    const midCol = mix(palette.midtone || palette.base, light.ambient, 0.1);
    const baseCol = mix(palette.base, light.ambient, 0.08);
    const shadeCol = mix(palette.shadow, light.shadowColor, 0.5);
    const deepCol = mix(palette.deepShadow || palette.shadow, light.shadowColor, 0.65);

    const leftSide = [];
    const rightSide = [];
    const perps = [];

    for (let i = 0; i < nodes.length; i++) {
      const curr = nodes[i];
      const prev = nodes[Math.max(0, i - 1)];
      const next = nodes[Math.min(nodes.length - 1, i + 1)];

      const ang = Math.atan2(next.y - prev.y, next.x - prev.x);
      const perp = ang + Math.PI / 2;
      const px = Math.cos(perp);
      const py = Math.sin(perp);

      perps.push({ x: px, y: py });
      leftSide.push({ x: curr.x + px * curr.r, y: curr.y + py * curr.r });
      rightSide.push({ x: curr.x - px * curr.r, y: curr.y - py * curr.r });
    }

    // Build closed polygon path
    ctx.beginPath();
    ctx.moveTo(leftSide[0].x, leftSide[0].y);
    for (let i = 1; i < leftSide.length; i++) {
      ctx.lineTo(leftSide[i].x, leftSide[i].y);
    }
    for (let i = rightSide.length - 1; i >= 0; i--) {
      ctx.lineTo(rightSide[i].x, rightSide[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = baseCol;
    ctx.fill();

    // Shading and texture are clipped to the limb silhouette
    ctx.save();
    ctx.clip();

    // Cylindrical cross-section shading driven by the current sun direction
    for (let i = 0; i < nodes.length - 1; i++) {
      const n1 = nodes[i];
      const n2 = nodes[i + 1];
      const mx = (n1.x + n2.x) / 2;
      const my = (n1.y + n2.y) / 2;
      const r = (n1.r + n2.r) / 2;
      const p = perps[i];
      const dot = p.x * litX + p.y * litY;
      const lpx = dot >= 0 ? p.x : -p.x;
      const lpy = dot >= 0 ? p.y : -p.y;

      const grad = ctx.createLinearGradient(
        mx + lpx * r, my + lpy * r,
        mx - lpx * r, my - lpy * r
      );
      grad.addColorStop(0, rimCol);
      grad.addColorStop(0.14, hiCol);
      grad.addColorStop(0.38, midCol);
      grad.addColorStop(0.6, baseCol);
      grad.addColorStop(0.85, shadeCol);
      grad.addColorStop(1, deepCol);

      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(n1.r, n2.r) * 2.05;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(n1.x, n1.y);
      ctx.lineTo(n2.x, n2.y);
      ctx.stroke();
    }

    // Ambient occlusion on the shadow edge, rim light on the lit edge
    let avgDot = 0;
    for (const p of perps) avgDot += p.x * litX + p.y * litY;
    const litSide = avgDot >= 0 ? leftSide : rightSide;
    const shadowSide = avgDot >= 0 ? rightSide : leftSide;
    const maxR = Math.max(nodes[0].r, nodes[nodes.length - 1].r);

    ctx.strokeStyle = deepCol;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = Math.max(0.8, maxR * 0.07);
    strokeSide(ctx, shadowSide);

    ctx.strokeStyle = rimCol;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = Math.max(0.7, maxR * 0.05);
    strokeSide(ctx, litSide);
    ctx.globalAlpha = 1;

    // Species-specific bark texture
    if (opts.drawBarkTexture && maxR > 3.2) {
      if (palette.type === 'birch') {
        drawLenticels(ctx, nodes, perps, palette, rng);
      } else {
        drawFissures(ctx, nodes, perps, rng, deepCol, rimCol);
      }
      drawSpeckle(ctx, nodes, perps, rng, deepCol, rimCol);
    }

    // Moss gathering around the base of ground-rooted trunks
    if (opts.baseMoss && palette.moss && nodes[0].y > groundY - 45) {
      drawMoss(ctx, nodes, perps, palette, rng);
    }

    ctx.restore();
  }

  function rebuildTwigSpatialIndex() {
    twigGrid.clear();
    twigNodes = [];

    const registerNode = (pt) => {
      // Only attach leaves to thinner branches/twigs above the ground
      if (pt.r <= 6.5 && pt.y < groundY - 12) {
        twigNodes.push(pt);
        const gx = Math.floor(pt.x / GRID_SIZE);
        const gy = Math.floor(pt.y / GRID_SIZE);
        const key = `${gx},${gy}`;
        if (!twigGrid.has(key)) twigGrid.set(key, []);
        twigGrid.get(key).push(pt);
      }
    };

    for (const b of branches) {
      for (const n of b.nodes) registerNode(n);
      for (const twig of b.subTwigs) {
        for (const tn of twig.nodes) registerNode(tn);
      }
    }
  }

  function redrawAllWood() {
    woodCtx.clearRect(0, 0, width, height);
    for (const b of branches) {
      renderBranch(woodCtx, b);
    }
    rebuildTwigSpatialIndex();
    engine.notifyLayer?.('wood');
  }

  // Interactive stroke preview
  function drawGuidePreview(points) {
    redrawAllWood();
    if (points.length < 2) return;

    woodCtx.save();
    woodCtx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    woodCtx.lineWidth = 2;
    woodCtx.setLineDash([5, 5]);
    woodCtx.beginPath();
    woodCtx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      woodCtx.lineTo(points[i].x, points[i].y);
    }
    woodCtx.stroke();
    woodCtx.restore();
    engine.notifyLayer?.('wood');
  }

  // Pointer handlers, called by the engine for the active brush
  function onPointerDown(pos) {
    isDrawing = true;
    // Snap near ground if user starts close to ground plane
    if (Math.abs(pos.y - groundY) < 18) {
      pos.y = groundY + 3;
    }
    currentStroke = [pos];
  }

  function onPointerMove(pos) {
    if (!isDrawing) return;
    currentStroke.push(pos);
    drawGuidePreview(currentStroke);
  }

  function finishStroke() {
    if (!isDrawing) return;
    isDrawing = false;
    if (currentStroke && currentStroke.length >= 2) {
      const branch = morphStrokeToBranch(currentStroke);
      if (branch) {
        branches.push(branch);
      }
    }
    currentStroke = null;
    redrawAllWood();
  }

  // Leaf Shower & Lush Foliage Clusters
  function spawnLeafShower() {
    const palette = LEAF_PALETTES[settings.foliage];

    // Determine horizontal spawn range around existing twigs (or full screen if none)
    let minX = width * 0.1;
    let maxX = width * 0.9;
    if (twigNodes.length > 0) {
      minX = Infinity;
      maxX = -Infinity;
      for (const n of twigNodes) {
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
      }
      minX = Math.max(20, minX - 90);
      maxX = Math.min(width - 20, maxX + 90);
    }

    const count = 340;
    for (let i = 0; i < count; i++) {
      fallingLeaves.push({
        x: minX + Math.random() * (maxX - minX),
        y: -20 - Math.random() * 260,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 1.5 + Math.random() * 2.2,
        size: 5 + Math.random() * 5,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.08,
        swayOffset: Math.random() * Math.PI * 2,
        color: palette[Math.floor(Math.random() * palette.length)],
        palette: palette,
        catchChance: 0.45 + Math.random() * 0.45
      });
    }
  }

  function createFoliageCluster(x, y, palette) {
    // Generate a painterly multi-leaf cluster so trees look lush & full
    const leaves = [];
    const clusterCount = 7 + Math.floor(Math.random() * 7);
    const spread = 14 + Math.random() * 14;

    for (let i = 0; i < clusterCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * spread;
      const lx = Math.cos(ang) * dist;
      const ly = Math.sin(ang) * dist * 0.78; // slightly flatter canopy shape

      // Darker leaves underneath/center, brighter on top/outer edge
      let colorIdx = Math.floor(Math.random() * palette.length);
      if (ly < -spread * 0.25) {
        colorIdx = Math.min(palette.length - 1, colorIdx + 1);
      } else if (ly > spread * 0.25) {
        colorIdx = Math.max(0, colorIdx - 1);
      }

      leaves.push({
        dx: lx,
        dy: ly,
        size: 5.5 + Math.random() * 5.5,
        rot: Math.random() * Math.PI * 2,
        color: palette[colorIdx]
      });
    }

    attachedClusters.push({
      x,
      y,
      phase: Math.random() * Math.PI * 2,
      stiffness: 0.6 + Math.random() * 0.7,
      leaves
    });
  }

  function drawTriangleLeaf(ctx, x, y, size, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.72, size * 0.65);
    ctx.lineTo(-size * 0.72, size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function checkTwigCollision(x, y) {
    const gx = Math.floor(x / GRID_SIZE);
    const gy = Math.floor(y / GRID_SIZE);

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const bucket = twigGrid.get(`${gx + ox},${gy + oy}`);
        if (!bucket) continue;
        for (const node of bucket) {
          const d = Math.hypot(x - node.x, y - node.y);
          if (d < 16) {
            return node;
          }
        }
      }
    }
    return null;
  }

  function updateAndRenderLeaves() {
    if (!width || !height) return;
    leafCtx.clearRect(0, 0, width, height);
    let drewSomething = false;

    // Gentle ambient breeze + optional wind gusts
    windPhase += 0.025;
    windForce *= 0.96;
    const currentWind = Math.sin(windPhase) * 0.6 + windForce;

    // 1. Render attached lush foliage clusters with gentle wind sway
    for (const cluster of attachedClusters) {
      const swayX = Math.sin(windPhase * 1.4 + cluster.phase) * (1.8 + Math.abs(windForce) * 2.5) * cluster.stiffness + windForce * 1.8;
      const swayY = Math.cos(windPhase * 1.1 + cluster.phase) * 0.8 * cluster.stiffness;

      for (const l of cluster.leaves) {
        drewSomething = true;
        drawTriangleLeaf(
          leafCtx,
          cluster.x + l.dx + swayX,
          cluster.y + l.dy + swayY,
          l.size,
          l.rot + swayX * 0.04,
          l.color
        );
      }
    }

    // 2. Update & render falling leaves
    for (let i = fallingLeaves.length - 1; i >= 0; i--) {
      const leaf = fallingLeaves[i];
      leaf.swayOffset += 0.06;
      leaf.x += leaf.vx + Math.sin(leaf.swayOffset) * 1.1 + currentWind * 0.7;
      leaf.y += leaf.vy;
      leaf.angle += leaf.spin + currentWind * 0.02;

      // Check attachment to upper twigs
      const hitNode = checkTwigCollision(leaf.x, leaf.y);
      if (hitNode && Math.random() < leaf.catchChance * 0.22) {
        createFoliageCluster(
          hitNode.x + (Math.random() - 0.5) * 10,
          hitNode.y + (Math.random() - 0.5) * 10,
          leaf.palette
        );
        fallingLeaves.splice(i, 1);
        continue;
      }

      // Settle briefly on ground then fade/remove
      if (leaf.y >= groundY) {
        leaf.y = groundY;
        leaf.vy = 0;
        leaf.vx *= 0.85;
        leaf.spin = 0;
        if (Math.random() < 0.03) {
          fallingLeaves.splice(i, 1);
          continue;
        }
      }

      drewSomething = true;
      drawTriangleLeaf(leafCtx, leaf.x, leaf.y, leaf.size, leaf.angle, leaf.color);
    }

    if (drewSomething || leafLayerHasContent) {
      engine.notifyLayer?.('leaf');
    }
    leafLayerHasContent = drewSomething;
  }

  // Engine actions, exposed to the UI layer
  function leafShower() {
    if (branches.length === 0) {
      // Paint a graceful starter tree automatically if canvas is blank
      paintStarterTree();
    }
    spawnLeafShower();
  }

  function windGust() {
    windForce = (Math.random() < 0.5 ? -1 : 1) * (4.5 + Math.random() * 3.5);
    // Shake a few leaves loose into the breeze
    if (attachedClusters.length > 0) {
      const palette = LEAF_PALETTES[settings.foliage];
      for (let i = 0; i < 18; i++) {
        const c = attachedClusters[Math.floor(Math.random() * attachedClusters.length)];
        fallingLeaves.push({
          x: c.x + (Math.random() - 0.5) * 20,
          y: c.y + (Math.random() - 0.5) * 20,
          vx: windForce * 0.8,
          vy: 1.2 + Math.random() * 1.5,
          size: 5 + Math.random() * 4,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.12,
          swayOffset: Math.random() * 6,
          color: palette[Math.floor(Math.random() * palette.length)],
          palette: palette,
          catchChance: 0.1
        });
      }
    }
  }

  function undoBranch() {
    branches.pop();
    redrawAllWood();
  }

  function clearLeaves() {
    fallingLeaves = [];
    attachedClusters = [];
  }

  function resetCanvas() {
    branches = [];
    fallingLeaves = [];
    attachedClusters = [];
    redrawAllWood();
  }

  function paintStarterTree() {
    const cx = width * 0.5;
    const trunkPts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      trunkPts.push({
        x: cx + Math.sin(t * 2.5) * 14,
        y: groundY + 4 - t * (height * 0.42)
      });
    }
    branches.push(morphStrokeToBranch(trunkPts));

    const limbConfigs = [
      { startT: 0.55, dx: -130, dy: -120 },
      { startT: 0.65, dx: 140, dy: -115 },
      { startT: 0.82, dx: -95, dy: -135 },
      { startT: 0.88, dx: 85, dy: -140 },
      { startT: 0.95, dx: -15, dy: -125 }
    ];

    for (const cfg of limbConfigs) {
      const sx = cx + Math.sin(cfg.startT * 2.5) * 14;
      const sy = groundY + 4 - cfg.startT * (height * 0.42);
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push({
          x: sx + cfg.dx * t + Math.sin(t * 3) * 8,
          y: sy + cfg.dy * Math.pow(t, 0.85)
        });
      }
      branches.push(morphStrokeToBranch(pts));
    }
    redrawAllWood();
  }

  // Re-light the wood whenever the sky conditions change
  engine.on?.('skychange', () => {
    if (width) redrawAllWood();
  });

  engine.registerTool('tree', {
    label: 'Tree',
    hint: 'Drag upward from the ground to paint trunks & limbs',

    onResize() {
      width = engine.width;
      height = engine.height;
      groundY = engine.groundY;
      redrawAllWood();
    },

    onDeactivate() {
      isDrawing = false;
      currentStroke = null;
      redrawAllWood();
    },

    onReset: resetCanvas,

    onPointerDown,
    onPointerMove,
    onPointerUp: finishStroke,

    setSettings(patch) {
      Object.assign(settings, patch);
    },

    actions: {
      leafShower,
      windGust,
      undoBranch,
      clearLeaves
    },

    tick() {
      updateAndRenderLeaves();
    }
  });
})();
