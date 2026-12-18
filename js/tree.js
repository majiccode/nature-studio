(() => {
  const container = document.getElementById('canvas-container');
  const bgCanvas = document.getElementById('bgCanvas');
  const woodCanvas = document.getElementById('woodCanvas');
  const leafCanvas = document.getElementById('leafCanvas');

  const bgCtx = bgCanvas.getContext('2d');
  const woodCtx = woodCanvas.getContext('2d');
  const leafCtx = leafCanvas.getContext('2d');

  // Controls
  const thicknessInput = document.getElementById('thickness');
  const organicInput = document.getElementById('organic');
  const barkSelect = document.getElementById('barkStyle');
  const paletteSelect = document.getElementById('foliagePalette');
  const showerBtn = document.getElementById('showerBtn');
  const windBtn = document.getElementById('windBtn');
  const undoBtn = document.getElementById('undoBtn');
  const clearLeavesBtn = document.getElementById('clearLeavesBtn');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const exportBtn = document.getElementById('exportBtn');

  // Palette tree tool toggle
  const treeToolBtn = document.getElementById('treeToolBtn');
  const treeMenu = document.getElementById('treeMenu');

  treeToolBtn.addEventListener('click', () => {
    const open = treeMenu.classList.toggle('open');
    treeToolBtn.setAttribute('aria-pressed', String(open));
  });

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

  const BARK_PALETTES = {
    oak: {
      base: '#4a3525',
      shadow: '#2b1d12',
      highlight: '#6e523b',
      grain: '#1e130b'
    },
    birch: {
      base: '#d8d4cc',
      shadow: '#9e9990',
      highlight: '#f2efe9',
      grain: '#332f2c'
    },
    redwood: {
      base: '#5c2c1d',
      shadow: '#36170e',
      highlight: '#85432e',
      grain: '#240d07'
    },
    dark: {
      base: '#302b29',
      shadow: '#191615',
      highlight: '#4d4642',
      grain: '#0f0d0c'
    }
  };

  const LEAF_PALETTES = {
    summer: ['#2d5a27', '#3a7532', '#4c9141', '#6ab04c', '#8bc34a', '#1e421a'],
    autumn: ['#c0392b', '#d35400', '#e67e22', '#f39c12', '#f1c40f', '#8e281d'],
    sakura: ['#ffb7c5', '#ff9eb5', '#ffcce0', '#f78da7', '#fff0f5', '#e86f8c'],
    meadow: ['#4c9141', '#8bc34a', '#f1c40f', '#e67e22', '#ffb7c5', '#3a7532']
  };

  function resize() {
    const rect = container.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    groundY = height * 0.86;

    [bgCanvas, woodCanvas, leafCanvas].forEach(c => {
      c.width = width;
      c.height = height;
    });

    drawBackground();
    redrawAllWood();
  }

  function drawBackground() {
    // Painterly atmospheric sky gradient
    const skyGrad = bgCtx.createLinearGradient(0, 0, 0, groundY);
    skyGrad.addColorStop(0, '#1e2430');
    skyGrad.addColorStop(0.55, '#2b3342');
    skyGrad.addColorStop(1, '#3b4252');
    bgCtx.fillStyle = skyGrad;
    bgCtx.fillRect(0, 0, width, groundY);

    // Subtle soft sun glow
    const sunGrad = bgCtx.createRadialGradient(width * 0.25, height * 0.22, 10, width * 0.25, height * 0.22, width * 0.45);
    sunGrad.addColorStop(0, 'rgba(255, 238, 200, 0.12)');
    sunGrad.addColorStop(1, 'rgba(255, 238, 200, 0)');
    bgCtx.fillStyle = sunGrad;
    bgCtx.fillRect(0, 0, width, groundY);

    // Ground plane
    const groundGrad = bgCtx.createLinearGradient(0, groundY, 0, height);
    groundGrad.addColorStop(0, '#2a2622');
    groundGrad.addColorStop(0.25, '#211d1a');
    groundGrad.addColorStop(1, '#141210');
    bgCtx.fillStyle = groundGrad;
    bgCtx.fillRect(0, groundY, width, height - groundY);

    // Horizon line highlight
    bgCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    bgCtx.lineWidth = 1.5;
    bgCtx.beginPath();
    bgCtx.moveTo(0, groundY);
    bgCtx.lineTo(width, groundY);
    bgCtx.stroke();
  }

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

    const scale = parseFloat(thicknessInput.value);
    const wiggle = parseFloat(organicInput.value);
    const palette = BARK_PALETTES[barkSelect.value];

    // Determine start thickness based on proximity to ground or existing thicker limbs
    const startPt = resampled[0];
    const endPt = resampled[resampled.length - 1];

    // Height factor: 1 near ground, smaller higher up
    const groundProximityStart = Math.max(0.15, Math.min(1.25, (startPt.y / groundY)));
    const groundProximityEnd = Math.max(0.08, Math.min(1.0, (endPt.y / groundY)));

    let baseRadius = Math.pow(groundProximityStart, 1.8) * 26 * scale;
    let tipRadius = Math.max(1.2, Math.pow(groundProximityEnd, 2.2) * 8 * scale);

    // Ensure taper from base to tip
    if (tipRadius > baseRadius * 0.65) {
      tipRadius = Math.max(1.2, baseRadius * 0.35);
    }

    // Apply organic wood grain curvature (low-frequency noise walk)
    let angleOffset = (Math.random() - 0.5) * 0.4;
    const nodes = [];
    const totalLen = resampled.length - 1;

    for (let i = 0; i < resampled.length; i++) {
      const t = i / totalLen;
      const pt = resampled[i];

      // Taper profile (thicker flare at the very base if near ground)
      const rootFlare = (groundProximityStart > 0.88 && t < 0.18)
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
        subTwigs.push(twigPts);
      }
    }

    return {
      nodes,
      subTwigs,
      palette
    };
  }

  function renderBranch(ctx, branch) {
    drawTaperedLimb(ctx, branch.nodes, branch.palette, true);
    for (const twig of branch.subTwigs) {
      drawTaperedLimb(ctx, twig, branch.palette, false);
    }
  }

  function drawTaperedLimb(ctx, nodes, palette, drawBarkTexture) {
    if (nodes.length < 2) return;

    const leftSide = [];
    const rightSide = [];

    for (let i = 0; i < nodes.length; i++) {
      const curr = nodes[i];
      const prev = nodes[Math.max(0, i - 1)];
      const next = nodes[Math.min(nodes.length - 1, i + 1)];

      const ang = Math.atan2(next.y - prev.y, next.x - prev.x);
      const perp = ang + Math.PI / 2;

      leftSide.push({
        x: curr.x + Math.cos(perp) * curr.r,
        y: curr.y + Math.sin(perp) * curr.r
      });
      rightSide.push({
        x: curr.x - Math.cos(perp) * curr.r,
        y: curr.y - Math.sin(perp) * curr.r
      });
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

    // Base fill
    ctx.fillStyle = palette.base;
    ctx.fill();

    // Directional lighting & bark texture clipped inside limb
    ctx.save();
    ctx.clip();

    // Sunlit highlight on left/top edge and shadow on right/bottom
    for (let i = 0; i < nodes.length - 1; i++) {
      const n1 = nodes[i];
      const n2 = nodes[i + 1];
      const grad = ctx.createLinearGradient(
        leftSide[i].x, leftSide[i].y,
        rightSide[i].x, rightSide[i].y
      );
      grad.addColorStop(0, palette.highlight);
      grad.addColorStop(0.45, palette.base);
      grad.addColorStop(1, palette.shadow);

      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(n1.r, n2.r) * 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(n1.x, n1.y);
      ctx.lineTo(n2.x, n2.y);
      ctx.stroke();
    }

    // Bark grain ridges
    if (drawBarkTexture && nodes[0].r > 3.5) {
      ctx.strokeStyle = palette.grain;
      ctx.globalAlpha = 0.35;

      const ridges = Math.min(10, Math.floor(nodes[0].r * 0.6));
      for (let r = 0; r < ridges; r++) {
        const offsetRatio = ((r + 0.5) / ridges) * 1.6 - 0.8;
        ctx.lineWidth = Math.max(0.6, nodes[0].r * 0.06);
        ctx.beginPath();
        let started = false;

        for (let i = 0; i < nodes.length; i++) {
          if (Math.random() < 0.18) {
            started = false;
            continue;
          }
          const curr = nodes[i];
          const prev = nodes[Math.max(0, i - 1)];
          const next = nodes[Math.min(nodes.length - 1, i + 1)];
          const perp = Math.atan2(next.y - prev.y, next.x - prev.x) + Math.PI / 2;

          const jitter = (Math.random() - 0.5) * curr.r * 0.18;
          const gx = curr.x + Math.cos(perp) * (curr.r * offsetRatio + jitter);
          const gy = curr.y + Math.sin(perp) * (curr.r * offsetRatio + jitter);

          if (!started) {
            ctx.moveTo(gx, gy);
            started = true;
          } else {
            ctx.lineTo(gx, gy);
          }
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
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
        for (const tn of twig) registerNode(tn);
      }
    }
  }

  function redrawAllWood() {
    woodCtx.clearRect(0, 0, width, height);
    for (const b of branches) {
      renderBranch(woodCtx, b);
    }
    rebuildTwigSpatialIndex();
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
  }

  // Pointer Events
  function getPos(e) {
    const rect = leafCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }

  leafCanvas.addEventListener('pointerdown', (e) => {
    isDrawing = true;
    const pos = getPos(e);
    // Snap near ground if user starts close to ground plane
    if (Math.abs(pos.y - groundY) < 18) {
      pos.y = groundY + 3;
    }
    currentStroke = [pos];
  });

  leafCanvas.addEventListener('pointermove', (e) => {
    if (!isDrawing) return;
    const pos = getPos(e);
    currentStroke.push(pos);
    drawGuidePreview(currentStroke);
  });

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

  leafCanvas.addEventListener('pointerup', finishStroke);
  leafCanvas.addEventListener('pointercancel', finishStroke);

  // Leaf Shower & Lush Foliage Clusters
  function spawnLeafShower() {
    const palette = LEAF_PALETTES[paletteSelect.value];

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
    leafCtx.clearRect(0, 0, width, height);

    // Gentle ambient breeze + optional wind gusts
    windPhase += 0.025;
    windForce *= 0.96;
    const currentWind = Math.sin(windPhase) * 0.6 + windForce;

    // 1. Render attached lush foliage clusters with gentle wind sway
    for (const cluster of attachedClusters) {
      const swayX = Math.sin(windPhase * 1.4 + cluster.phase) * (1.8 + Math.abs(windForce) * 2.5) * cluster.stiffness + windForce * 1.8;
      const swayY = Math.cos(windPhase * 1.1 + cluster.phase) * 0.8 * cluster.stiffness;

      for (const l of cluster.leaves) {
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

      drawTriangleLeaf(leafCtx, leaf.x, leaf.y, leaf.size, leaf.angle, leaf.color);
    }

    requestAnimationFrame(updateAndRenderLeaves);
  }

  // UI Button Actions
  showerBtn.addEventListener('click', () => {
    if (branches.length === 0) {
      // Paint a graceful starter tree automatically if canvas is blank
      paintStarterTree();
    }
    spawnLeafShower();
  });

  windBtn.addEventListener('click', () => {
    windForce = (Math.random() < 0.5 ? -1 : 1) * (4.5 + Math.random() * 3.5);
    // Shake a few leaves loose into the breeze
    if (attachedClusters.length > 0) {
      const palette = LEAF_PALETTES[paletteSelect.value];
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
  });

  undoBtn.addEventListener('click', () => {
    branches.pop();
    redrawAllWood();
  });

  clearLeavesBtn.addEventListener('click', () => {
    fallingLeaves = [];
    attachedClusters = [];
  });

  clearAllBtn.addEventListener('click', () => {
    branches = [];
    fallingLeaves = [];
    attachedClusters = [];
    redrawAllWood();
  });

  exportBtn.addEventListener('click', () => {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const octx = out.getContext('2d');
    octx.drawImage(bgCanvas, 0, 0);
    octx.drawImage(woodCanvas, 0, 0);
    octx.drawImage(leafCanvas, 0, 0);

    const link = document.createElement('a');
    link.download = 'painted-tree.png';
    link.href = out.toDataURL('image/png');
    link.click();
  });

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

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(updateAndRenderLeaves);
})();
