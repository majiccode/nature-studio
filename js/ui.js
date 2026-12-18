(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  const panel = document.getElementById('properties');
  const closePanelBtn = document.getElementById('closePanel');
  const statusEl = document.getElementById('status');
  const statusText = document.getElementById('statusText');
  const hint = document.getElementById('hint');
  const toolButtons = Array.from(document.querySelectorAll('.tool-btn'));

  const thicknessInput = document.getElementById('thickness');
  const organicInput = document.getElementById('organic');
  const barkSelect = document.getElementById('barkStyle');
  const foliageSelect = document.getElementById('foliagePalette');

  let panelOpen = false;

  function setPanel(open) {
    panelOpen = Boolean(open);
    panel.classList.toggle('open', panelOpen);
    panel.setAttribute('aria-hidden', String(!panelOpen));
  }

  function updateStatus() {
    const tool = engine.activeTool;
    statusEl.classList.toggle('idle', !tool);
    statusText.textContent = tool ? `${tool.label} brush active` : 'Idle';
    hint.textContent = tool
      ? tool.hint
      : 'Select the Tree brush on the left to begin';
  }

  function applySettings() {
    engine.setSettings({
      thickness: parseFloat(thicknessInput.value),
      organic: parseFloat(organicInput.value),
      bark: barkSelect.value,
      foliage: foliageSelect.value
    });
  }

  function selectTool(tool) {
    engine.setActiveTool(tool);
    toolButtons.forEach((btn) => {
      const on = btn.dataset.tool === tool;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    if (tool) applySettings();
    setPanel(Boolean(tool));
    updateStatus();
  }

  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      if (engine.activeToolId === tool) {
        setPanel(!panelOpen);
        return;
      }
      selectTool(tool);
    });
  });

  closePanelBtn.addEventListener('click', () => {
    setPanel(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setPanel(false);
    }
  });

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
  bindSelect(barkSelect);
  bindSelect(foliageSelect);

  // Tree brush actions
  const toolActions = {
    showerBtn: 'leafShower',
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

  // Initial state: no brush selected
  selectTool(null);
})();
