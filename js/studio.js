(() => {
  const e = window.NatureEngine;
  if (!e) return;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const history = [], future = [];
  let restoring = false, timer = null, selection = null, drag = null;
  let guides = [], guideStep = -1, recording = false;
  const finish = { mist: 0, details: false };
  let forestJob = 0, forestBusy = false;
  let selectedPalette = null;
  const paintingPalettes = {
    woodland: { label: 'Soft Woodland', grass: '#59774b', accent: '#a8b879', soil: '#6d5a42', bark: '#74624d', leaves: ['#3e6343', '#587c4c', '#759559', '#96ac72'] },
    autumn: { label: 'Warm Autumn', grass: '#82734a', accent: '#bfa163', soil: '#856344', bark: '#79533b', leaves: ['#a14f32', '#c97938', '#dca548', '#855b39'] },
    pastel: { label: 'Pastel Spring', grass: '#87a879', accent: '#c0cc95', soil: '#948473', bark: '#928071', leaves: ['#8fab87', '#b4c99d', '#a3bd9a', '#d2d7ae'] },
    moon: { label: 'Moonlit Blue', grass: '#4f7372', accent: '#91aeb1', soil: '#535e67', bark: '#62717c', leaves: ['#385f68', '#507d83', '#6d959b', '#8eaeb5'] }
  };
  const panel = document.createElement('aside');
  panel.className = 'properties studio-panel'; panel.id = 'studioPanel';
  panel.setAttribute('aria-label', 'Easy painting studio'); panel.setAttribute('aria-hidden', 'true');
  panel.innerHTML = `<header class="panel-head"><span class="eyebrow">Happy little landscapes</span><h2>Painting Studio</h2><p class="panel-sub">Simple marks. Beautiful places.</p><button class="panel-close" aria-label="Close painting studio">×</button></header>
    <div class="panel-body"><section class="panel-section"><h3 class="section-title">Easy brushes</h3>
    <div class="actions-grid"><button class="action-btn" data-brush="easyTree">Complete Tree</button><button class="action-btn" data-brush="forest">Forest Sweep</button><button class="action-btn" data-brush="river">River & Banks</button><button class="action-btn" data-brush="edit">Move Objects</button></div>
    <div class="control"><label for="studioSpecies">Tree species</label><select id="studioSpecies"><option value="broadleaf">Broadleaf</option><option value="pine">Pine</option><option value="japanese">Japanese maple</option></select></div>
    <p class="pipeline-note">Click for a tree, or drag up to set its height. Sweep a forest across the ground. Draw a winding river; stones and banks follow your stroke.</p></section>
    <section class="panel-section"><h3 class="section-title">Composition starters</h3><div class="actions-grid"><button class="action-btn" data-layout="stream">Woodland Stream</button><button class="action-btn" data-layout="lake">Mountain Lake</button><button class="action-btn" data-layout="meadow">Sunset Meadow</button><button class="action-btn" data-layout="winter">Snowy Forest</button></div><p class="pipeline-note">Starter guides suggest a composition without replacing your painting.</p><button class="action-btn wide" id="studioGuide">Start Guided Painting</button><p id="studioStep" class="pipeline-note" aria-live="polite"></p><button class="action-btn wide" id="studioNext">Next Step</button><button class="action-btn wide" id="studioHideGuides">Hide Guides</button></section>
    <section class="panel-section"><h3 class="section-title">Lighting looks</h3><div class="actions-grid"><button class="action-btn" data-look="golden">Golden Afternoon</button><button class="action-btn" data-look="mist">Misty Morning</button><button class="action-btn" data-look="moon">Moonlit Lake</button><button class="action-btn" data-look="winter">Winter Dusk</button></div><button id="studioFinish" class="action-btn wide">Gentle Finishing Touches</button></section>
    <section class="panel-section"><h3 class="section-title">Selected object</h3><p id="studioSelected" class="pipeline-note">Choose Move Objects, then click an object.</p><div class="actions-grid"><button id="studioSmaller" class="action-btn">Smaller</button><button id="studioLarger" class="action-btn">Larger</button><button id="studioDelete" class="action-btn">Remove</button></div></section>
    <section class="panel-section"><h3 class="section-title">Your painting</h3><div class="actions-grid"><button id="studioUndo" class="action-btn">Undo</button><button id="studioRedo" class="action-btn">Redo</button><button id="studioSave" class="action-btn">Save Painting</button><button id="studioOpen" class="action-btn">Open Painting</button></div><input id="studioFile" type="file" accept="application/json,.json" hidden><button id="studioVideo" class="action-btn wide">Record Living Postcard · 8 seconds</button><p id="studioMessage" class="pipeline-note" aria-live="polite"></p></section></div>`;
  document.getElementById('workspace').appendChild(panel);
  const button = document.createElement('button'); button.className = 'topbar-btn'; button.textContent = 'Painting Studio';
  document.querySelector('.topbar-actions').appendChild(button);
  function open(value = true) { panel.classList.toggle('open', value); panel.setAttribute('aria-hidden', String(!value)); }
  button.onclick = () => open(!panel.classList.contains('open'));
  panel.querySelector('.panel-close').onclick = () => open(false);
  const message = (text) => { document.getElementById('studioMessage').textContent = text; };
  const variationButton = document.createElement('button'); variationButton.id = 'studioVary';
  variationButton.className = 'action-btn'; variationButton.textContent = 'Try Another Shape';
  document.getElementById('studioDelete').parentElement.appendChild(variationButton);
  const palettesSection = document.createElement('section'); palettesSection.className = 'panel-section';
  palettesSection.innerHTML = `<h3 class="section-title">Painting palettes</h3><div class="actions-grid">${Object.entries(paintingPalettes).map(([id, palette]) => `<button class="action-btn" data-painting-palette="${id}" aria-pressed="false">${palette.label}</button>`).join('')}</div><p class="pipeline-note">Coordinate new trees, vegetation, logs and soil. Your existing marks keep their colours.</p>`;
  panel.querySelector('.panel-body').insertBefore(palettesSection, document.getElementById('studioSelected').closest('section'));
  const timelapseButton = document.createElement('button'); timelapseButton.id = 'studioTimelapse';
  timelapseButton.className = 'action-btn wide'; timelapseButton.textContent = 'Record Painting Timelapse';
  document.getElementById('studioVideo').after(timelapseButton);
  const species = () => document.getElementById('studioSpecies').value;
  let selectedLayout = null;
  function pressed(button, active) {
    button.classList.toggle('active', Boolean(active));
    button.setAttribute('aria-pressed', String(Boolean(active)));
  }
  function syncButtons() {
    panel.querySelectorAll('[data-brush]').forEach((b) => pressed(b, b.dataset.brush === e.activeToolId));
    panel.querySelectorAll('[data-layout]').forEach((b) => pressed(b, b.dataset.layout === selectedLayout && guides.length));
    const sky = e.getSkyState();
    panel.querySelectorAll('[data-look]').forEach((b) => pressed(b,
      Object.entries(looks[b.dataset.look]).every(([key, value]) => typeof value === 'number'
        ? Math.abs(sky[key] - value) < 0.001 : sky[key] === value)));
    pressed(document.getElementById('studioFinish'), finish.details);
    pressed(document.getElementById('studioGuide'), guideStep >= 0 && guides.length);
    panel.querySelectorAll('[data-painting-palette]').forEach((b) => pressed(b, b.dataset.paintingPalette === selectedPalette));
    variationButton.disabled = !selection || !e.getTool(selection.tool)?.varyObject;
  }
  function snapshot() { return { ...e.serializeScene(), studio: { finish: { ...finish }, selectedLayout, selectedPalette } }; }
  function syncHistory() {
    document.getElementById('studioUndo').disabled = history.length < 2;
    document.getElementById('studioRedo').disabled = !future.length;
  }
  function commit() {
    clearTimeout(timer);
    syncButtons();
    if (restoring || drag || forestBusy || recording) return;
    const scene = snapshot();
    if (history.length && JSON.stringify(history.at(-1)) === JSON.stringify(scene)) return;
    history.push(scene); if (history.length > 24) history.shift(); future.length = 0; syncHistory();
  }
  function restore(scene) {
    forestJob++;
    restoring = true;
    try {
      e.restoreScene(clone(scene)); Object.assign(finish, scene.studio?.finish || { mist: 0, details: false });
      selection = null; selectedLayout = scene.studio?.selectedLayout || null;
      selectedPalette = scene.studio?.selectedPalette || null;
      if (selectedPalette && paintingPalettes[selectedPalette]) e.emit('paintingpalette', { id: selectedPalette, colors: paintingPalettes[selectedPalette] });
    }
    finally { restoring = false; }
    syncHistory(); syncButtons(); e.requestOverlay();
  }
  function undo() { if (recording || history.length < 2) return; future.push(history.pop()); restore(history.at(-1)); }
  function redo() { if (recording || !future.length) return; const scene = future.pop(); history.push(scene); restore(scene); }
  e.on('scenecommit', commit);
  for (const event of ['skychange', 'groundchange', 'camerachange']) e.on(event, () => {
    if (!restoring) { clearTimeout(timer); timer = setTimeout(commit, 450); }
  });
  document.getElementById('studioUndo').onclick = undo; document.getElementById('studioRedo').onclick = redo;
  document.addEventListener('keydown', (event) => {
    if (event.target.matches('input,select,textarea')) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); event.stopImmediatePropagation(); event.shiftKey ? redo() : undo();
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault(); event.stopImmediatePropagation(); redo();
    }
    if (event.key === 'Delete' || event.key === 'Backspace') { if (selection) { event.preventDefault(); remove(); } }
  }, true);
  function download(blob, name) {
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  document.getElementById('studioSave').onclick = () => download(new Blob([JSON.stringify(snapshot())], { type: 'application/json' }), 'nature-painting.json');
  const file = document.getElementById('studioFile'); document.getElementById('studioOpen').onclick = () => file.click();
  file.onchange = async () => {
    if (!file.files[0]) return;
    try {
      const scene = JSON.parse(await file.files[0].text());
      if (scene.version !== 1 || !scene.tools || !Number.isFinite(scene.width) || !Number.isFinite(scene.height)) throw new Error('Unsupported painting file');
      restore(scene); commit(); message('Painting reopened. Every brush stroke is editable.');
    } catch (error) { message(`Could not open painting: ${error.message}`); }
    file.value = '';
  };
  function markTree(pos, height, deferRender = false) { e.getTool('tree').plantTree(pos, height, species(), deferRender); }
  let points = [];
  const preview = () => e.requestOverlay();
  e.registerTool('easyTree', {
    label: 'Complete Tree', hint: 'Click to plant a tree, or drag up for height',
    onPointerDown(pos) { if (pos.y < e.groundY) return; points = [{ ...pos }]; preview(); },
    onPointerMove(pos) { if (points.length) { points[1] = { ...pos }; preview(); } },
    onPointerUp(pos, event) {
      if (!points.length) return;
      if (event?.type !== 'pointercancel') { const root = points[0]; const depth = (root.y - e.groundY) / Math.max(1, e.height - e.groundY);
        markTree(root, Math.max(80, Math.abs((pos?.y ?? root.y) - root.y) || 320 * (0.35 + depth * 0.65))); }
      points = []; preview();
    }, onDeactivate() { points = []; preview(); }
  });
  e.registerTool('forest', {
    label: 'Forest Sweep', hint: 'Sweep across the ground to plant a varied forest',
    onPointerDown(pos) { if (!forestBusy) points = pos.y >= e.groundY ? [{ ...pos }] : []; },
    onPointerMove(pos) { if (points.length && Math.hypot(pos.x - points.at(-1).x, pos.y - points.at(-1).y) > 100) points.push({ ...pos }); preview(); },
    async onPointerUp(pos, event) {
      if (forestBusy) return;
      const planting = event?.type === 'pointercancel' ? [] : points.slice(0, 18);
      points = []; preview();
      if (!planting.length) return;
      const job = ++forestJob; forestBusy = true;
      try {
        for (const p of planting) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          if (job !== forestJob) break;
          const depth = Math.max(0, (p.y - e.groundY) / Math.max(1, e.height - e.groundY));
          markTree({ x: p.x + (Math.random() - 0.5) * 35, y: Math.max(e.groundY, p.y + (Math.random() - 0.5) * 25) }, (220 + Math.random() * 170) * (0.35 + depth * 0.65), true);
          e.getTool('tree').finishPlanting();
        }
      } finally { forestBusy = false; if (job === forestJob) commit(); preview(); }
    }, onDeactivate() { points = []; preview(); }
  });
  e.registerTool('river', {
    label: 'River & Banks', hint: 'Draw a winding stream; banks and stones follow',
    onPointerDown(pos) { points = pos.y >= e.groundY ? [{ ...pos }] : []; },
    onPointerMove(pos) { if (points.length && Math.hypot(pos.x - points.at(-1).x, pos.y - points.at(-1).y) > 10) points.push({ ...pos }); preview(); },
    onPointerUp(pos, event) {
      if (points.length && event?.type !== 'pointercancel') {
        const water = e.getTool('water'); water.addStroke(points, { size: 420, softness: 0.65 });
        for (const side of [-1, 1]) {
          const bank = points.filter((_, index) => index % 4 === 0).map((p) => ({ x: p.x + side * 100, y: Math.max(e.groundY, p.y + side * 18) }));
          e.getTool('rock').addStroke(bank, { size: 45, density: 0.3, moss: 0.5, bank: true });
          const grass = e.getTool('folliage');
          if (bank.length) { grass.setBankMode(true); grass.onPointerDown(bank[0], { button: 0 }); for (const p of bank.slice(1)) grass.onPointerMove(p); grass.onPointerUp(); grass.setBankMode(false); }
        }
      }
      points = []; preview();
    }, onDeactivate() { points = []; preview(); }
  });
  function selectedText() { document.getElementById('studioSelected').textContent = selection ? `${selection.label} selected — drag to move.` : 'Click an object to select it.'; syncButtons(); }
  e.registerTool('edit', {
    label: 'Move Objects',
    onPointerDown(pos) {
      selection = e.getSceneObjects().filter((o) => pos.x >= o.x0 && pos.x <= o.x1 && pos.y >= o.y0 && pos.y <= o.y1)
        .sort((a, b) => (b.depth || b.y1) - (a.depth || a.y1))[0] || null;
      drag = selection ? { start: { ...pos }, current: { ...pos } } : null; selectedText(); preview();
    },
    onPointerMove(pos) { if (drag) { drag.current = { ...pos }; preview(); } },
    onPointerUp(pos, event) {
      if (drag && event?.type !== 'pointercancel') {
        const p = pos || drag.current;
        e.transformObject(selection.tool, selection.id, { dx: p.x - drag.start.x, dy: p.y - drag.start.y });
        selection = e.getSceneObjects().find((o) => o.tool === selection.tool && o.id === selection.id);
      }
      drag = null; preview();
    }, onDeactivate() { drag = null; preview(); }
  });
  function resize(scale) {
    if (!selection) return;
    e.transformObject(selection.tool, selection.id, { scale, x: (selection.x0 + selection.x1) / 2, y: selection.y1 });
    selection = e.getSceneObjects().find((o) => o.tool === selection.tool && o.id === selection.id); commit(); preview();
  }
  function remove() { if (!selection) return; e.deleteObject(selection.tool, selection.id); selection = null; selectedText(); commit(); preview(); }
  document.getElementById('studioSmaller').onclick = () => resize(0.85); document.getElementById('studioLarger').onclick = () => resize(1.15);
  document.getElementById('studioDelete').onclick = remove;
  variationButton.onclick = () => {
    if (!selection) return;
    e.varyObject(selection.tool, selection.id);
    selection = e.getSceneObjects().find((o) => o.tool === selection.tool && o.id === selection.id);
    selectedText(); commit(); preview();
  };
  palettesSection.querySelectorAll('[data-painting-palette]').forEach((b) => {
    b.onclick = () => {
      selectedPalette = b.dataset.paintingPalette;
      const colors = paintingPalettes[selectedPalette];
      e.emit('paintingpalette', { id: selectedPalette, colors });
      e.setGround({ farColor: colors.soil, nearColor: colors.soil });
      commit(); syncButtons();
    };
  });
  panel.querySelectorAll('[data-brush]').forEach((b) => { b.onclick = () => { e.setActiveTool(b.dataset.brush); open(); }; });
  const looks = {
    golden: { hour: 17, season: 'summer', haze: 0.25, glow: 0.8, exposure: 1 },
    mist: { hour: 7, season: 'spring', haze: 0.75, glow: 0.35, exposure: 1.05 },
    moon: { hour: 23, season: 'summer', haze: 0.3, glow: 0.8, exposure: 1.1 },
    winter: { hour: 16, season: 'winter', haze: 0.55, glow: 0.65, exposure: 0.95 }
  };
  panel.querySelectorAll('[data-look]').forEach((b) => { b.onclick = () => { e.setSky(looks[b.dataset.look]); finish.mist = b.dataset.look === 'mist' ? 0.45 : 0; commit(); }; });
  function layout(id) {
    selectedLayout = id;
    const w = e.width, h = e.height;
    e.setGround({ size: 0.4 });
    const g = e.groundY;
    guides = [{ type: 'ridge', points: [{ x: 0, y: g * 0.7 }, { x: w * 0.3, y: g * 0.35 }, { x: w * 0.65, y: g * 0.65 }, { x: w, y: g * 0.45 }] },
      { type: 'tree', x: w * 0.22, y: h * 0.88, height: h * 0.4 },
      { type: 'tree', x: w * 0.78, y: h * 0.75, height: h * 0.25 }];
    if (id === 'stream' || id === 'lake') guides.push({ type: 'water', points: id === 'stream'
      ? [{ x: w * 0.62, y: g + 20 }, { x: w * 0.4, y: h * 0.76 }, { x: w * 0.62, y: h * 0.98 }]
      : [{ x: w * 0.25, y: h * 0.8 }, { x: w * 0.75, y: h * 0.8 }] });
    e.setSky(id === 'winter' ? looks.winter : id === 'meadow' ? looks.golden : looks.mist);
    message('Follow the faint guides, or make the scene your own.'); commit(); preview();
  }
  panel.querySelectorAll('[data-layout]').forEach((b) => { b.onclick = () => layout(b.dataset.layout); });
  const steps = [
    ['hill', '1 · Trace a distant ridge along the guide.'], ['river', '2 · Draw a winding stream through the ground.'],
    ['easyTree', '3 · Plant a foreground tree, dragging up for height.'], ['forest', '4 · Add a small group of distant trees.'],
    ['folliage', '5 · Add grass, then use Wildflower Shower.'], ['cloud', '6 · Add a few soft clouds.'],
    [null, '7 · Choose a lighting look, add finishing touches, and save your painting.']
  ];
  function nextStep() { guideStep = Math.min(steps.length - 1, guideStep + 1); const [tool, text] = steps[guideStep];
    document.getElementById('studioStep').textContent = text; if (tool) e.setActiveTool(tool); syncButtons(); }
  document.getElementById('studioGuide').onclick = () => { layout('stream'); guideStep = -1; nextStep(); };
  document.getElementById('studioNext').onclick = nextStep;
  document.getElementById('studioHideGuides').onclick = () => { guides = []; selectedLayout = null; guideStep = -1; syncButtons(); preview(); };
  document.getElementById('studioFinish').onclick = () => { finish.details = !finish.details; finish.mist = finish.details ? 0.18 : 0; commit(); preview(); };
  e.addOverlayRenderer((ctx, { view, width, height, groundY }) => {
    ctx.save(); ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
    if (finish.mist) { const grad = ctx.createLinearGradient(0, groundY - 120, 0, groundY + 80);
      grad.addColorStop(0, 'rgba(220,235,224,0)'); grad.addColorStop(0.55, `rgba(220,235,224,${finish.mist})`); grad.addColorStop(1, 'rgba(220,235,224,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, groundY - 120, width, 200); }
    if (finish.details) {
      ctx.fillStyle = 'rgba(203,183,120,0.3)';
      for (let i = 0; i < 90; i++) { const x = ((i * 719) % 997) / 997 * width, y = groundY + ((i * 313) % 991) / 991 * (height - groundY);
        ctx.beginPath(); ctx.ellipse(x, y, 3, 1, i, 0, Math.PI * 2); ctx.fill(); }
    }
    if (!recording) {
      ctx.strokeStyle = 'rgba(201,232,179,0.35)'; ctx.lineWidth = 1.5 / view.zoom; ctx.setLineDash([10 / view.zoom, 8 / view.zoom]);
      for (const guide of guides) {
        ctx.beginPath(); if (guide.points) guide.points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        else { ctx.moveTo(guide.x, guide.y); ctx.lineTo(guide.x, guide.y - guide.height); ctx.moveTo(guide.x - guide.height * 0.18, guide.y - guide.height * 0.55); ctx.lineTo(guide.x + guide.height * 0.18, guide.y - guide.height * 0.55); } ctx.stroke();
      }
      if (points.length) { ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
      if (selection && e.activeToolId === 'edit') { const dx = drag ? drag.current.x - drag.start.x : 0, dy = drag ? drag.current.y - drag.start.y : 0;
        ctx.strokeStyle = '#b8ff5a'; ctx.strokeRect(selection.x0 + dx, selection.y0 + dy, selection.x1 - selection.x0, selection.y1 - selection.y0); }
    }
    ctx.restore();
  });
  document.getElementById('studioVideo').onclick = async () => {
    if (recording) return;
    const canvas = document.getElementById('viewCanvas');
    if (!window.MediaRecorder || !canvas.captureStream) { message('Video recording is unavailable in this browser.'); return; }
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find((mime) => MediaRecorder.isTypeSupported(mime));
    const stream = canvas.captureStream(30), chunks = [];
    let interval = null;
    try {
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined); recording = true;
      document.getElementById('studioVideo').disabled = true; message('Recording your living postcard…');
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = reject; });
      recorder.start(); interval = setInterval(() => e.requestOverlay(), 33);
      await new Promise((resolve) => setTimeout(resolve, 8000)); recorder.stop(); clearInterval(interval); await stopped;
      download(new Blob(chunks, { type: recorder.mimeType }), `nature-postcard.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`);
      message('Postcard recorded. The animation lasts 8 seconds.');
    } catch (error) { message(`Recording failed: ${error.message}`); }
    finally { clearInterval(interval); stream.getTracks().forEach((track) => track.stop()); recording = false; document.getElementById('studioVideo').disabled = false; }
  };
  timelapseButton.onclick = async () => {
    if (recording || forestBusy) return;
    commit();
    if (history.length < 2) { message('Paint a few strokes first, then record how your scene was built.'); return; }
    const canvas = document.getElementById('viewCanvas');
    if (!window.MediaRecorder || !canvas.captureStream) { message('Video recording is unavailable in this browser.'); return; }
    const finalScene = snapshot(), frames = history.map(clone), active = e.activeToolId;
    const originalGuides = guides, originalSelection = selection;
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find((mime) => MediaRecorder.isTypeSupported(mime));
    const stream = canvas.captureStream(30), chunks = [];
    let interval = null, recorder = null;
    try {
      recording = true; guides = []; selection = null;
      timelapseButton.disabled = true; document.getElementById('studioVideo').disabled = true;
      message('Replaying your painting, then recording the living landscape…');
      restore(frames[0]);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = reject; });
      recorder.start(); interval = setInterval(() => e.requestOverlay(), 33);
      const duration = Math.max(180, 6000 / frames.length);
      for (const frame of frames.slice(1)) { await new Promise((resolve) => setTimeout(resolve, duration)); restore(frame); }
      restore(finalScene);
      await new Promise((resolve) => setTimeout(resolve, 2500));
      recorder.stop(); await stopped;
      download(new Blob(chunks, { type: recorder.mimeType }), `nature-timelapse.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`);
      message('Painting timelapse recorded. Your editable painting is restored.');
    } catch (error) { message(`Timelapse failed: ${error.message}`); }
    finally {
      clearInterval(interval);
      if (recorder?.state === 'recording') recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
      restore(finalScene); guides = originalGuides; selection = originalSelection; e.setActiveTool(active);
      recording = false; timelapseButton.disabled = false; document.getElementById('studioVideo').disabled = false;
      preview();
    }
  };
  const resetButton = document.getElementById('topbarResetBtn'); resetButton.addEventListener('click', () => { selection = null; guides = []; finish.mist = 0; finish.details = false; commit(); });
  resetButton.addEventListener('click', () => { forestJob++; });
  e.on('toolchange', () => { syncButtons(); if (['easyTree', 'forest', 'river', 'edit', 'fog'].includes(e.activeToolId)) open(); });
  e.on('skychange', syncButtons);
  syncButtons();
  setTimeout(commit, 0);
  window.NatureStudio = { commit, undo, redo, getState: () => ({ undo: history.length - 1, redo: future.length, selected: selection?.label, guidedStep: guideStep, recording }) };
})();
