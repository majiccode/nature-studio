(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  const panel = document.getElementById('properties');
  const closePanelBtn = document.getElementById('closePanel');
  const statusEl = document.getElementById('status');
  const statusText = document.getElementById('statusText');
  const toolButtons = Array.from(document.querySelectorAll('.tool-btn'));

  const thicknessInput = document.getElementById('thickness');
  const organicInput = document.getElementById('organic');
  const roughnessInput = document.getElementById('roughness');
  const barkSelect = document.getElementById('barkStyle');
  const foliageSelect = document.getElementById('foliagePalette');
  const treeSpeciesSelect = document.getElementById('treeSpecies');
  const canopyDensityInput = document.getElementById('canopyDensity');
  const leafCarpetAmountInput = document.getElementById('leafCarpetAmount');

  const skyPanel = document.getElementById('skyPanel');
  const closeSkyPanelBtn = document.getElementById('closeSkyPanel');
  const timeOfDayInput = document.getElementById('timeOfDay');
  const timeOfDayValue = document.getElementById('timeOfDayValue');
  const hazeInput = document.getElementById('haze');
  const hazeValue = document.getElementById('hazeValue');
  const glowInput = document.getElementById('glow');
  const glowValue = document.getElementById('glowValue');
  const exposureInput = document.getElementById('exposure');
  const exposureValue = document.getElementById('exposureValue');
  const skyPresets = document.getElementById('skyPresets');
  const seasonPresets = document.getElementById('seasonPresets');
  const skySwatches = document.getElementById('skySwatches');
  const customSkyToggle = document.getElementById('customSkyToggle');
  const skyTopColor = document.getElementById('skyTopColor');
  const skyMidColor = document.getElementById('skyMidColor');
  const skyHorizonColor = document.getElementById('skyHorizonColor');
  const sunXInput = document.getElementById('sunX');
  const sunYInput = document.getElementById('sunY');
  const sunXValue = document.getElementById('sunXValue');
  const sunYValue = document.getElementById('sunYValue');
  let sunPinned = false;
  let selectedSeason = engine.getSkyState().season;

  const cameraPanel = document.getElementById('cameraPanel');
  const closeCameraPanelBtn = document.getElementById('closeCameraPanel');
  const cameraBypassInput = document.getElementById('cameraBypass');
  const effectList = document.getElementById('effectList');
  const effectAddSelect = document.getElementById('effectAddSelect');
  const effectAddBtn = document.getElementById('effectAddBtn');

  let panelOpen = false;
  let skyPanelOpen = false;
  let cameraPanelOpen = false;
  const folliagePanel = document.getElementById('folliagePanel');
  let folliagePanelOpen = false;
  const cloudPanel = document.getElementById('cloudPanel');
  let cloudPanelOpen = false;
  const groundPanel = document.getElementById('groundPanel');
  let groundPanelOpen = false;

  function setGroundPanel(open) {
    groundPanelOpen = Boolean(open);
    groundPanel.classList.toggle('open', groundPanelOpen);
    groundPanel.setAttribute('aria-hidden', String(!groundPanelOpen));
  }

  function setCloudPanel(open) {
    cloudPanelOpen = Boolean(open);
    cloudPanel.classList.toggle('open', cloudPanelOpen);
    cloudPanel.setAttribute('aria-hidden', String(!cloudPanelOpen));
  }

  function setFolliagePanel(open) {
    folliagePanelOpen = Boolean(open);
    folliagePanel.classList.toggle('open', folliagePanelOpen);
    folliagePanel.setAttribute('aria-hidden', String(!folliagePanelOpen));
  }

  function setPanel(open) {
    panelOpen = Boolean(open);
    panel.classList.toggle('open', panelOpen);
    panel.setAttribute('aria-hidden', String(!panelOpen));
  }

  function setSkyPanel(open) {
    skyPanelOpen = Boolean(open);
    skyPanel.classList.toggle('open', skyPanelOpen);
    skyPanel.setAttribute('aria-hidden', String(!skyPanelOpen));
  }

  function setCameraPanel(open) {
    cameraPanelOpen = Boolean(open);
    cameraPanel.classList.toggle('open', cameraPanelOpen);
    cameraPanel.setAttribute('aria-hidden', String(!cameraPanelOpen));
  }

  function updateStatus() {
    const tool = engine.activeTool;
    statusEl.classList.toggle('idle', !tool);
    statusText.textContent = tool
      ? `${tool.label} ${tool.nonBrush ? 'active' : 'brush active'}`
      : 'Idle';
  }

  function applySettings() {
    engine.setSettings({
      thickness: parseFloat(thicknessInput.value),
      organic: parseFloat(organicInput.value),
      roughness: parseFloat(roughnessInput.value),
      bark: barkSelect.value,
      foliage: foliageSelect.value,
      species: treeSpeciesSelect.value,
      canopyDensity: parseFloat(canopyDensityInput.value),
      leafCarpetAmount: parseFloat(leafCarpetAmountInput.value)
    });
  }

  function selectTool(tool) {
    engine.setActiveTool(tool);
    setFolliagePanel(tool === 'folliage');
    setCloudPanel(tool === 'cloud');
    setGroundPanel(tool === 'ground');
    window.NatureLandscapeUI?.select(tool);
    toolButtons.forEach((btn) => {
      const on = btn.dataset.tool === tool;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    if (tool === 'cloud') {
      applyCloudSettings();
      setPanel(false);
      setSkyPanel(false);
      setCameraPanel(false);
    } else if (tool === 'folliage') {
      applyFolliageSettings();
      setPanel(false);
      setSkyPanel(false);
      setCameraPanel(false);
    } else if (tool === 'tree') {
      applySettings();
      setPanel(true);
      setSkyPanel(false);
      setCameraPanel(false);
    } else if (tool === 'sky') {
      setPanel(false);
      setSkyPanel(true);
      setCameraPanel(false);
      syncSkyControls();
    } else if (tool === 'camera') {
      setPanel(false);
      setSkyPanel(false);
      setCameraPanel(true);
    } else {
      setPanel(false);
      setSkyPanel(false);
      setCameraPanel(false);
    }
    updateStatus();
  }

  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      if (engine.activeToolId === tool) {
        if (['hill', 'rock', 'water'].includes(tool)) {
          window.NatureLandscapeUI?.toggle(tool);
        } else if (tool === 'ground') {
          setGroundPanel(!groundPanelOpen);
        } else if (tool === 'cloud') {
          setCloudPanel(!cloudPanelOpen);
        } else if (tool === 'folliage') {
          setFolliagePanel(!folliagePanelOpen);
        } else if (tool === 'sky') {
          setSkyPanel(!skyPanelOpen);
        } else if (tool === 'camera') {
          setCameraPanel(!cameraPanelOpen);
        } else {
          setPanel(!panelOpen);
        }
        return;
      }
      selectTool(tool);
    });
  });

  closePanelBtn.addEventListener('click', () => {
    setPanel(false);
  });

  document.getElementById('closeFolliagePanel').addEventListener('click', () => {
    setFolliagePanel(false);
  });
  document.getElementById('closeCloudPanel').addEventListener('click', () => setCloudPanel(false));
  document.getElementById('closeGroundPanel').addEventListener('click', () => setGroundPanel(false));

  closeSkyPanelBtn.addEventListener('click', () => {
    setSkyPanel(false);
  });

  closeCameraPanelBtn.addEventListener('click', () => {
    setCameraPanel(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      window.NatureLandscapeUI?.select(null);
      setCloudPanel(false);
      setGroundPanel(false);
      setFolliagePanel(false);
      setPanel(false);
      setSkyPanel(false);
      setCameraPanel(false);
    }
  });

  // Ground plane and soil controls
  engine.registerTool('ground', {
    label: 'Ground', nonBrush: true,
    hint: 'Adjust the ground plane size, dirt type and soil colours in Ground options'
  });
  const groundSoil = document.getElementById('groundSoil');
  for (const [id, preset] of Object.entries(engine.getGroundPresets())) {
    groundSoil.add(new Option(preset.label, id));
  }
  const groundSize = document.getElementById('groundSize');
  const groundBrightness = document.getElementById('groundBrightness');
  const groundRoughness = document.getElementById('groundRoughness');
  const groundMistDepth = document.getElementById('groundMistDepth');
  const groundFarColor = document.getElementById('groundFarColor');
  const groundNearColor = document.getElementById('groundNearColor');
  function syncGroundControls() {
    const ground = engine.getGroundState();
    groundSize.value = Math.round(ground.size * 100);
    document.getElementById('groundSizeValue').textContent = `${groundSize.value}%`;
    groundBrightness.value = Math.round(ground.brightness * 100);
    document.getElementById('groundBrightnessValue').textContent = `${groundBrightness.value}%`;
    groundSoil.value = ground.soil;
    groundFarColor.value = ground.farColor;
    groundNearColor.value = ground.nearColor;
    groundRoughness.value = Math.round(ground.horizonRoughness * 100);
    groundMistDepth.value = Math.round(ground.mistDepth * 100);
    document.getElementById('groundRoughnessValue').textContent = `${groundRoughness.value}%`;
    document.getElementById('groundMistDepthValue').textContent = `${groundMistDepth.value}%`;
  }
  groundSize.addEventListener('input', () => engine.setGround({ size: Number(groundSize.value) / 100 }));
  groundBrightness.addEventListener('input', () => engine.setGround({ brightness: Number(groundBrightness.value) / 100 }));
  groundRoughness.addEventListener('input', () => engine.setGround({ horizonRoughness: Number(groundRoughness.value) / 100 }));
  groundMistDepth.addEventListener('input', () => engine.setGround({ mistDepth: Number(groundMistDepth.value) / 100 }));
  groundSoil.addEventListener('change', () => engine.setGround({ soil: groundSoil.value }));
  groundFarColor.addEventListener('input', () => engine.setGround({ farColor: groundFarColor.value }));
  groundNearColor.addEventListener('input', () => engine.setGround({ nearColor: groundNearColor.value }));
  document.getElementById('resetGroundBtn').addEventListener('click', () => engine.resetGround());
  engine.on('groundchange', syncGroundControls);
  syncGroundControls();

  // Tree brush controls
  function bindRange(input, valueEl) {
    const sync = () => {
      valueEl.textContent = parseFloat(input.value).toFixed(1);
      applySettings();
    };
    input.addEventListener('input', sync);
    valueEl.textContent = parseFloat(input.value).toFixed(1);
  }

  function bindSelect(select) {
    select.addEventListener('change', applySettings);
  }

  bindRange(thicknessInput, document.getElementById('thicknessValue'));
  bindRange(organicInput, document.getElementById('organicValue'));
  bindRange(roughnessInput, document.getElementById('roughnessValue'));
  const canopyDensityValue = document.getElementById('canopyDensityValue');
  const leafCarpetAmountValue = document.getElementById('leafCarpetAmountValue');
  canopyDensityInput.addEventListener('input', () => {
    canopyDensityValue.textContent = `${parseFloat(canopyDensityInput.value).toFixed(1)}\u00d7`;
    applySettings();
  });
  canopyDensityValue.textContent = `${parseFloat(canopyDensityInput.value).toFixed(1)}\u00d7`;
  leafCarpetAmountInput.addEventListener('input', () => {
    leafCarpetAmountValue.textContent = String(Math.round(Number(leafCarpetAmountInput.value)));
    applySettings();
  });
  leafCarpetAmountValue.textContent = String(Math.round(Number(leafCarpetAmountInput.value)));
  bindSelect(barkSelect);
  bindSelect(foliageSelect);
  treeSpeciesSelect.addEventListener('change', () => {
    const species = treeSpeciesSelect.value;
    if (species === 'pine') {
      barkSelect.value = 'pine';
      foliageSelect.value = 'pine';
    } else if (species === 'japanese') {
      barkSelect.value = 'acer';
      foliageSelect.value = 'maple';
    } else if (foliageSelect.value === 'pine') {
      foliageSelect.value = 'summer';
    }
    applySettings();
  });

  // Ground-cover controls apply to new strokes; previous strokes retain their
  // own settings for deterministic undo, resizing, and time-of-day relighting.
  const folliageInputs = Array.from(document.querySelectorAll('[data-folliage]'));
  const folliageColorInputs = Array.from(document.querySelectorAll('[data-folliage-color]'));
  function syncGrassHeightLimit() {
    const input = document.getElementById('grassMaxHeight');
    input.max = Math.max(12, Math.ceil(engine.height));
    input.dispatchEvent(new Event('input'));
  }
  function applyFolliageSettings() {
    if (engine.activeToolId !== 'folliage') return;
    const patch = Object.fromEntries(folliageInputs.map((input) => [
      input.dataset.folliage, parseFloat(input.value)
    ]));
    folliageColorInputs.forEach((input) => {
      patch[input.dataset.folliageColor] = input.value;
    });
    engine.setSettings(patch);
  }
  folliageColorInputs.forEach((input) => {
    input.addEventListener('input', applyFolliageSettings);
  });
  folliageInputs.forEach((input) => {
    const sync = () => {
      const key = input.dataset.folliage;
      const value = Number(input.value);
      document.getElementById(`${input.id}Value`).textContent =
        ['brushSize', 'maxHeight', 'noiseScale', 'flowerSize'].includes(key) ? `${value} px`
          : ['octaves', 'flowerAmount'].includes(key) ? String(value) : `${Math.round(value * 100)}%`;
      applyFolliageSettings();
    };
    input.addEventListener('input', sync);
    sync();
  });
  engine.on('resize', syncGrassHeightLimit);
  syncGrassHeightLimit();
  document.getElementById('wildflowerShowerBtn').addEventListener('click', () => engine.runAction('wildflowerShower'));
  document.getElementById('clearFlowersBtn').addEventListener('click', () => engine.runAction('clearFlowers'));
  document.getElementById('fillMeadowBtn').addEventListener('click', () => engine.runAction('fillMeadow'));
  document.getElementById('undoFolliageBtn').addEventListener('click', () => engine.runAction('undoStroke'));
  document.getElementById('clearFolliageBtn').addEventListener('click', () => engine.runAction('clearCover'));

  // Cloud brush controls
  const cloudInputs = Array.from(document.querySelectorAll('[data-cloud]'));
  function applyCloudSettings() {
    if (engine.activeToolId !== 'cloud') return;
    engine.setSettings(Object.fromEntries(cloudInputs.map((input) => [input.dataset.cloud, Number(input.value)])));
  }
  cloudInputs.forEach((input) => {
    const sync = () => {
      const value = Number(input.value);
      document.getElementById(`${input.id}Value`).textContent = input.dataset.cloud === 'size'
        ? `${value} px` : input.dataset.cloud === 'octaves' ? String(value) : `${Math.round(value * 100)}%`;
      applyCloudSettings();
    };
    input.addEventListener('input', sync);
    sync();
  });
  document.getElementById('undoCloudBtn').addEventListener('click', () => engine.runAction('undoStroke'));
  document.getElementById('clearCloudsBtn').addEventListener('click', () => engine.runAction('clearClouds'));

  // Sky / environment controls
  function formatHour(hour) {
    const whole = Math.floor(hour);
    let minutes = Math.round((hour - whole) * 60);
    let h = whole % 24;
    if (minutes === 60) {
      minutes = 0;
      h = (h + 1) % 24;
    }
    return `${String(h).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  function renderSkySwatches() {
    const sky = engine.getSky();
    const skyGrad = `linear-gradient(180deg, ${sky.sky.join(', ')})`;
    const groundGrad = `linear-gradient(180deg, ${sky.ground.join(', ')})`;
    skySwatches.innerHTML = `
      <div class="swatch-row">
        <span class="swatch-label">Sky</span>
        <div class="swatch" style="background:${skyGrad}"></div>
      </div>
      <div class="swatch-row">
        <span class="swatch-label">Ground</span>
        <div class="swatch" style="background:${groundGrad}"></div>
      </div>
    `;
  }

  function updateSkyPresetState() {
    const hour = parseFloat(timeOfDayInput.value);
    skyPresets.querySelectorAll('.chip').forEach((chip) => {
      const on = Math.abs(parseFloat(chip.dataset.hour) - hour) < 0.06;
      chip.classList.toggle('active', on);
    });
  }

  function updateSeasonPresetState() {
    seasonPresets.querySelectorAll('.chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.season === selectedSeason);
      chip.setAttribute('aria-pressed', String(chip.dataset.season === selectedSeason));
    });
  }

  function toHexColor(color) {
    if (/^#[0-9a-f]{6}$/i.test(color || '')) return color;
    const c = engine.parseColor(color);
    return `#${[c[0], c[1], c[2]]
      .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'))
      .join('')}`;
  }

  function syncSkyDesign() {
    const sky = engine.getSky();
    if (!customSkyToggle.checked) {
      skyTopColor.value = toHexColor(sky.sky[0]);
      skyMidColor.value = toHexColor(sky.sky[1]);
      skyHorizonColor.value = toHexColor(sky.sky[3]);
    }
    if (!sunPinned) {
      sunXInput.value = Math.round(sky.sun.x * 100);
      sunYInput.value = Math.round(sky.sun.y * 100);
    }
    sunXValue.textContent = `${Math.round(Number(sunXInput.value))}%`;
    sunYValue.textContent = `${Math.round(Number(sunYInput.value))}%`;
  }

  function applySky() {
    const hour = parseFloat(timeOfDayInput.value);
    const haze = parseFloat(hazeInput.value);
    const glow = parseFloat(glowInput.value);
    const exposure = parseFloat(exposureInput.value);
    const patch = {
      hour, haze, glow, exposure, season: selectedSeason,
      customSky: customSkyToggle.checked,
      sunX: sunPinned ? Number(sunXInput.value) / 100 : null,
      sunY: sunPinned ? Number(sunYInput.value) / 100 : null
    };
    if (customSkyToggle.checked) {
      patch.skyTop = skyTopColor.value;
      patch.skyMid = skyMidColor.value;
      patch.skyHorizon = skyHorizonColor.value;
    }

    engine.setSky(patch);
    syncSkyDesign();

    timeOfDayValue.textContent = formatHour(hour);
    hazeValue.textContent = `${Math.round(haze * 100)}%`;
    glowValue.textContent = `${Math.round(glow * 100)}%`;
    exposureValue.textContent = `${exposure.toFixed(2)}\u00d7`;
    updateSkyPresetState();
    updateSeasonPresetState();
    renderSkySwatches();
  }

  function syncSkyControls() {
    const state = engine.getSkyState();
    const sky = engine.getSky();
    selectedSeason = state.season;
    timeOfDayInput.value = state.hour;
    hazeInput.value = state.haze;
    glowInput.value = state.glow;
    exposureInput.value = state.exposure;
    customSkyToggle.checked = Boolean(state.customSky);
    sunPinned = state.sunX != null || state.sunY != null;
    sunXInput.value = Math.round(sky.sun.x * 100);
    sunYInput.value = Math.round(sky.sun.y * 100);
    if (state.customSky) {
      skyTopColor.value = toHexColor(state.skyTop);
      skyMidColor.value = toHexColor(state.skyMid);
      skyHorizonColor.value = toHexColor(state.skyHorizon);
    } else {
      skyTopColor.value = toHexColor(sky.sky[0]);
      skyMidColor.value = toHexColor(sky.sky[1]);
      skyHorizonColor.value = toHexColor(sky.sky[3]);
    }
    sunXValue.textContent = `${Math.round(Number(sunXInput.value))}%`;
    sunYValue.textContent = `${Math.round(Number(sunYInput.value))}%`;
    timeOfDayValue.textContent = formatHour(state.hour);
    hazeValue.textContent = `${Math.round(state.haze * 100)}%`;
    glowValue.textContent = `${Math.round(state.glow * 100)}%`;
    exposureValue.textContent = `${state.exposure.toFixed(2)}\u00d7`;
    updateSkyPresetState();
    updateSeasonPresetState();
    renderSkySwatches();
  }

  engine.on('scenerestore', syncSkyControls);

  [timeOfDayInput, hazeInput, glowInput, exposureInput].forEach((input) => {
    input.addEventListener('input', applySky);
  });

  customSkyToggle.addEventListener('change', applySky);
  [skyTopColor, skyMidColor, skyHorizonColor].forEach((input) => {
    input.addEventListener('input', () => {
      customSkyToggle.checked = true;
      applySky();
    });
  });
  [sunXInput, sunYInput].forEach((input) => {
    input.addEventListener('input', () => {
      sunPinned = true;
      applySky();
    });
  });

  skyPresets.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      timeOfDayInput.value = chip.dataset.hour;
      sunPinned = false;
      applySky();
    });
  });

  seasonPresets.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedSeason = chip.dataset.season;
      applySky();
    });
  });

  syncSkyControls();

  // Camera / post-effect controls
  const EFFECT_DEFS = [
    { id: 'vignette', label: 'Vignette', defaultParam: 0.22 },
    { id: 'grain', label: 'Film Grain', defaultParam: 0.1 },
    { id: 'chromatic', label: 'Chromatic Aberration', defaultParam: 0.25 },
    { id: 'saturation', label: 'Saturation', defaultParam: 0.55 },
    { id: 'contrast', label: 'Contrast', defaultParam: 0.5 },
    { id: 'warm', label: 'Warm Grade', defaultParam: 0.4 },
    { id: 'watercolour', label: 'Watercolour', defaultParam: 0.65 },
    { id: 'oil', label: 'Oil Painting', defaultParam: 0.7 },
    { id: 'pointillism', label: 'Pointillism', defaultParam: 0.75 },
    { id: 'halftone', label: 'Halftone', defaultParam: 0.7 },
    { id: 'pencil', label: 'Pencil Drawing', defaultParam: 0.85 },
    { id: 'bokeh', label: 'Bokeh', defaultParam: 0.4 }
  ];

  const effectById = (id) => EFFECT_DEFS.find((def) => def.id === id);

  let cameraBypass = false;
  let cameraEffects = [
    { id: 'vignette', param: 0.22, enabled: true },
    { id: 'grain', param: 0.1, enabled: true }
  ];

  function applyCamera() {
    engine.setCamera({
      bypass: cameraBypass,
      effects: cameraEffects.map((effect) => ({ ...effect }))
    });
  }

  engine.on('scenerestore', () => {
    const state = engine.getCameraState();
    cameraBypass = state.bypass;
    cameraEffects = state.effects;
    renderEffectList();
  });

  function renderAddOptions() {
    const used = new Set(cameraEffects.map((effect) => effect.id));
    const available = EFFECT_DEFS.filter((def) => !used.has(def.id));
    effectAddSelect.innerHTML = available
      .map((def) => `<option value="${def.id}">${def.label}</option>`)
      .join('');
    effectAddSelect.disabled = available.length === 0;
    effectAddBtn.disabled = available.length === 0;
  }

  function renderEffectList() {
    if (cameraEffects.length === 0) {
      effectList.innerHTML =
        '<p class="pipeline-note">No effects \u2014 the render goes straight to the canvas.</p>';
    } else {
      effectList.innerHTML = cameraEffects
        .map((effect, index) => {
          const def = effectById(effect.id) || { label: effect.id };
          return `
            <div class="effect-item ${effect.enabled ? '' : 'off'}" data-index="${index}">
              <div class="effect-head">
                <label class="effect-toggle" title="Enable effect">
                  <input type="checkbox" data-act="toggle" ${effect.enabled ? 'checked' : ''}>
                </label>
                <span class="effect-name">${index + 1}. ${def.label}</span>
                <div class="effect-order">
                  <button type="button" data-act="up" title="Move earlier" ${index === 0 ? 'disabled' : ''}>&#9650;</button>
                  <button type="button" data-act="down" title="Move later" ${index === cameraEffects.length - 1 ? 'disabled' : ''}>&#9660;</button>
                  <button type="button" data-act="remove" title="Remove effect">&times;</button>
                </div>
              </div>
              <input type="range" min="0" max="1" step="0.01" value="${effect.param}" data-act="param" aria-label="${def.label} strength">
            </div>
          `;
        })
        .join('');
    }
    cameraBypassInput.checked = cameraBypass;
    renderAddOptions();
  }

  if (cameraPanel) {
    const initialCamera = engine.getCameraState?.();
    if (initialCamera) {
      cameraBypass = initialCamera.bypass;
      cameraEffects = initialCamera.effects;
    }

    cameraBypassInput.addEventListener('change', () => {
      cameraBypass = cameraBypassInput.checked;
      applyCamera();
    });

    effectList.addEventListener('input', (ev) => {
      if (ev.target.dataset.act !== 'param') return;
      const item = ev.target.closest('.effect-item');
      const effect = cameraEffects[Number(item?.dataset.index)];
      if (!effect) return;
      effect.param = parseFloat(ev.target.value);
      applyCamera();
    });

    effectList.addEventListener('change', (ev) => {
      if (ev.target.dataset.act !== 'toggle') return;
      const item = ev.target.closest('.effect-item');
      const effect = cameraEffects[Number(item?.dataset.index)];
      if (!effect) return;
      effect.enabled = ev.target.checked;
      item.classList.toggle('off', !effect.enabled);
      applyCamera();
    });

    effectList.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      const item = btn.closest('.effect-item');
      const index = Number(item?.dataset.index);
      const act = btn.dataset.act;

      if (act === 'up' && index > 0) {
        [cameraEffects[index - 1], cameraEffects[index]] = [
          cameraEffects[index],
          cameraEffects[index - 1]
        ];
      } else if (act === 'down' && index < cameraEffects.length - 1) {
        [cameraEffects[index + 1], cameraEffects[index]] = [
          cameraEffects[index],
          cameraEffects[index + 1]
        ];
      } else if (act === 'remove') {
        cameraEffects.splice(index, 1);
      } else {
        return;
      }

      renderEffectList();
      applyCamera();
    });

    effectAddBtn.addEventListener('click', () => {
      const id = effectAddSelect.value;
      const def = effectById(id);
      if (!def) return;
      cameraEffects.push({ id: def.id, param: def.defaultParam, enabled: true });
      renderEffectList();
      applyCamera();
    });

    renderEffectList();
    applyCamera();
  }

  // Tree brush actions
  const toolActions = {
    showerBtn: 'leafShower',
    populateLeavesBtn: 'populateLeaves',
    scatterLeavesBtn: 'scatterFallenLeaves',
    windBtn: 'windGust',
    undoBtn: 'undoBranch',
    clearLeavesBtn: 'clearLeaves'
  };

  Object.entries(toolActions).forEach(([id, action]) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('click', () => engine.runAction(action));
  });

  // General canvas actions (top toolbar)
  document.getElementById('topbarSaveBtn').addEventListener('click', () => {
    engine.exportPNG();
  });

  document.getElementById('topbarResetBtn').addEventListener('click', () => {
    engine.resetCanvas();
  });

  document.getElementById('showSceneBtn').addEventListener('click', () => engine.showEntireScene());
  function syncZoom() {
    const view = engine.getViewState();
    document.getElementById('zoomValue').textContent = `${Math.round(view.zoom * 100)}%`;
  }
  engine.on('viewchange', syncZoom);
  syncZoom();

  // Initial state: no brush selected
  selectTool(null);
})();
