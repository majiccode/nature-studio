(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  engine.registerTool('camera', {
    label: 'Camera',
    hint: 'Tune ordered post effects after tone mapping',
    nonBrush: true,

    setSettings(patch) {
      engine.setCamera(patch);
    }
  });
})();
