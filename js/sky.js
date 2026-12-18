(() => {
  const engine = window.NatureEngine;
  if (!engine) return;

  engine.registerTool('sky', {
    label: 'Sky',
    hint: 'Scrub through the day to relight the whole scene',
    nonBrush: true,

    onResize() {
      engine.redrawBackground();
    },

    setSettings(patch) {
      engine.setSky(patch);
    }
  });
})();
