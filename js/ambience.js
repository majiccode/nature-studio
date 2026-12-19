(() => {
  const engine = window.NatureEngine;
  if (!engine) return;
  const button = document.getElementById('ambientSoundBtn');
  let audio = null, master = null, windGain = null, rainGain = null;
  let enabled = false, lastUpdate = 0, lastBird = -Infinity;
  const thunder = [];
  let noiseBuffer = null;
  function noise(filterType, frequency, gain) {
    const source = audio.createBufferSource(); source.buffer = noiseBuffer; source.loop = true;
    const filter = audio.createBiquadFilter(); filter.type = filterType; filter.frequency.value = frequency;
    const volume = audio.createGain(); volume.gain.value = gain;
    source.connect(filter); filter.connect(volume); volume.connect(master); source.start();
    return volume;
  }
  function setup() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    audio = new Audio();
    master = audio.createGain(); master.gain.value = 0; master.connect(audio.destination);
    noiseBuffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    windGain = noise('lowpass', 450, 0);
    rainGain = noise('highpass', 1600, 0);
    return true;
  }
  button.addEventListener('click', async () => {
    try {
      if (!audio && !setup()) { button.textContent = 'Sound unavailable'; return; }
      enabled = !enabled;
      if (enabled) await audio.resume();
      master.gain.setTargetAtTime(enabled ? 0.35 : 0, audio.currentTime, 0.2);
      button.textContent = enabled ? 'Sound On' : 'Sound Off';
      button.setAttribute('aria-pressed', String(enabled));
      if (!enabled) thunder.length = 0;
    } catch (_) { enabled = false; button.textContent = 'Sound unavailable'; }
  });
  function birdcall() {
    if (!enabled || audio.state !== 'running' || audio.currentTime - lastBird < 3) return;
    lastBird = audio.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = audio.currentTime + i * 0.16;
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(1700 + Math.random() * 700, start);
      oscillator.frequency.exponentialRampToValueAtTime(3000 + Math.random() * 700, start + 0.07);
      gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(0.035, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      oscillator.connect(gain); gain.connect(master); oscillator.start(start); oscillator.stop(start + 0.15);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
  }
  function rumble() {
    const source = audio.createBufferSource(); source.buffer = noiseBuffer; source.loop = true;
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 180;
    const gain = audio.createGain(), now = audio.currentTime;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.65, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 4);
    source.connect(filter); filter.connect(gain); gain.connect(master); source.start(); source.stop(now + 4.1);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }
  engine.on('birdcall', birdcall);
  engine.on('lightningstrike', ({ x }) => {
    if (enabled && thunder.length < 5) thunder.push(audio.currentTime + 0.7 + Math.abs(x - engine.width * 0.5) / engine.width * 3);
  });
  engine.registerTool('ambience', {
    nonBrush: true, label: 'Ambient sound',
    onReset() { thunder.length = 0; },
    tick(time) {
      if (!enabled || audio?.state !== 'running') return;
      if (time - lastUpdate > 300) {
        const weather = window.NatureWeather?.getState();
        windGain.gain.setTargetAtTime(0.06 + Math.abs(engine.getWind().force) * 0.045, audio.currentTime, 0.4);
        rainGain.gain.setTargetAtTime(weather?.precip === 'rain' ? 0.16 : 0, audio.currentTime, 0.4);
        lastUpdate = time;
      }
      for (let i = thunder.length - 1; i >= 0; i--) if (audio.currentTime >= thunder[i]) { rumble(); thunder.splice(i, 1); }
    }
  });
  window.NatureAmbience = { getState: () => ({ enabled, context: audio?.state || 'uninitialized', pendingThunder: thunder.length }) };
})();
