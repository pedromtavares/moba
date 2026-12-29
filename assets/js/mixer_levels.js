import {connectVoice, cues, decibels, masterLevel, stateSound, voices} from './faultline/mix.js';
import {traps} from './faultline/sequence.js';

const uiVariants = {
  brush: ['slot1', 'slot2', 'slot3'], gather: ['gather'], stamp: ['heavy', 'finish', 'upgrade'],
  page: ['page', 'forward', 'back', 'victory']
};

export function variants(code, group, passive) {
  if (group === 'interface') return uiVariants[code];
  if (group === 'attacks') return ['basic'];
  if (group === 'states') return ['status'];
  if (traps.has(code)) return ['release', 'plant', 'cast'];
  const choices = passive ? ['trigger', 'cast'] : ['cast', 'repeat'];
  if (['doom', 'pulse_nova', 'elder_dragon_form', 'fury_swipes', 'shadow_word'].includes(code)) choices.push('pulse');
  if (!passive && ['rupture', 'borrowed_time', 'battle_trance', 'phase_shift'].includes(code)) choices.push('trigger');
  return choices;
}

export function score(code, variant, weapon) {
  if (variant === 'status') return [stateSound(code)];
  if (Object.hasOwn(cues, variant)) {
    const side = variant === 'heavy' || variant === 'finish' ? 'left' : 'center';
    return [{...cues[variant], side, time: 0}];
  }
  return voices(code, variant, weapon);
}

// Render the actual pitched and panned voices, including the delayed return
// hit of Rupture. Keep trim, master and limiting live for instant A/B changes.
export async function renderSound(notes, sample) {
  const clips = await Promise.all(notes.map(note => sample(note.name)));
  const seconds = Math.max(...clips.map((clip, i) => notes[i].time / 1000 + clip.duration / notes[i].rate));
  const rate = clips[0].sampleRate;
  const render = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  notes.forEach((voice, i) => {
    connectVoice(render, clips[i], voice, render.destination).start(voice.time / 1000);
  });
  return render.startRendering();
}

// Sample peaks and RMS are measured over all frames of both channels. The
// waveform has a fixed full scale, never a per-file normalization.
export function measure(buffer, resolution = 1024) {
  const count = Math.min(resolution, buffer.length);
  const peaks = new Float32Array(count);
  let power = 0, peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const bin = Math.floor(i * count / data.length);
      const value = Math.abs(data[i]) * masterLevel;
      power += value * value;
      peak = Math.max(peak, value);
      peaks[bin] = Math.max(peaks[bin], value);
    }
  }
  return {peaks, peak: decibels(peak), rms: decibels(Math.sqrt(power / (buffer.length * buffer.numberOfChannels)))};
}

export function dbLabel(value) {
  return Number.isFinite(value) ? (value > 0 ? '+' : '') + value.toFixed(1).replace('-', '−') : '−∞';
}

// Give quieter tails some height without normalizing clips independently.
// Half-height always represents about -12 dBFS. Meter values remain exact.
export function waveHeight(amplitude) {
  return Math.min(1, Math.sqrt(amplitude));
}
