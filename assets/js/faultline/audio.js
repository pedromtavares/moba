// One user-unlocked context survives LiveView navigation. A stage owns its
// voices, so a skip, a hidden tab or an interrupted preview can stop them.
const key = 'training.sound';
let context;
let master;
let enabled = true;
try { enabled = localStorage.getItem(key) !== 'off'; } catch (_) { /* private browsing */ }
const samples = new Map();

export function unlock() {
  if (!enabled || !window.AudioContext) return;
  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = .68;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.knee.value = 7;
      limiter.ratio.value = 8;
      limiter.attack.value = .002;
      limiter.release.value = .13;
      master.connect(limiter).connect(context.destination);
    }
    if (context.state === 'suspended' || context.state === 'interrupted') context.resume().catch(() => {});
  } catch (_) { /* Audio is optional, including in sandboxed browsers. */ }
}

function sample(code) {
  if (!context || !/^[a-z_]+$/.test(code)) return;
  if (!samples.has(code)) {
    const loaded = fetch('/assets/faultline/' + code + '.mp3')
      .then(response => response.ok ? response.arrayBuffer() : Promise.reject())
      .then(data => context.decodeAudioData(data))
      .catch(() => { samples.delete(code); });
    samples.set(code, loaded);
  }
  return samples.get(code);
}

export class TrainingAudio {
  constructor(button) {
    this.button = button;
    this.voices = new Set();
    this.generation = 0;
    this.toggle = () => {
      enabled = !enabled;
      try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch (_) { /* optional */ }
      if (enabled) unlock();
      else this.stop();
      this.render();
    };
    this.render();
    button?.addEventListener('click', this.toggle);
    this.onVisibility = () => { if (document.hidden) this.stop(); };
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  render() {
    if (!this.button) return;
    this.button.hidden = !window.AudioContext;
    this.button.ariaPressed = String(enabled);
    this.button.title = enabled ? 'Mute training sounds' : 'Enable training sounds';
    this.button.querySelector('span').textContent = enabled ? 'Sound on' : 'Sound off';
  }

  prepare(names) {
    if (enabled && context) names.forEach(sample);
  }

  play(sounds, tempo, skipTo = 0) {
    if (!enabled || document.hidden || !tempo) return;
    unlock();
    if (!context) return;
    const start = context.currentTime;
    const ticket = this.generation;
    for (const {name, side, volume, rate, time} of sounds) {
      const at = start + Math.max(0, time - skipTo) * tempo / 1000;
      sample(name)?.then(buffer => {
        if (!buffer || !enabled || document.hidden || ticket !== this.generation ||
            context.state !== 'running' || context.currentTime - at > .12) return;
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        gain.gain.value = volume;
        source.connect(gain);
        if (context.createStereoPanner) {
          const pan = context.createStereoPanner();
          pan.pan.value = side === 'right' ? .23 : -.23;
          gain.connect(pan).connect(master);
        } else gain.connect(master);
        this.voices.add(source);
        source.onended = () => this.voices.delete(source);
        source.start(Math.max(context.currentTime, at));
      });
    }
  }

  stop() {
    this.generation++;
    for (const voice of this.voices) voice.stop();
    this.voices.clear();
  }

  destroy() {
    this.stop();
    this.button?.removeEventListener('click', this.toggle);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }
}
