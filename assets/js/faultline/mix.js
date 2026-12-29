// One score for live battles, replays and the admin mixer. A channel's dB
// trim multiplies its existing dynamics, including quieter repeated effects.
export const masterLevel = .68;
export const gain = db => 10 ** (db / 20);
export const decibels = ratio => 20 * Math.log10(ratio);

export function outputBus(context) {
  const master = context.createGain();
  master.gain.value = masterLevel;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 7;
  limiter.ratio.value = 8;
  limiter.attack.value = .002;
  limiter.release.value = .13;
  master.connect(limiter).connect(context.destination);
  return master;
}

export function connectVoice(context, buffer, {side, rate, volume}, output, db = 0) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  const level = context.createGain();
  level.gain.value = volume * gain(db);
  source.connect(level);
  if (context.createStereoPanner) {
    const pan = context.createStereoPanner();
    pan.pan.value = side === 'right' ? .23 : side === 'left' ? -.23 : 0;
    level.connect(pan).connect(output);
  } else level.connect(output);
  return source;
}

export const cues = {
  slot1: {name: 'brush', volume: .36, rate: .92},
  slot2: {name: 'brush', volume: .36, rate: .99},
  slot3: {name: 'brush', volume: .36, rate: 1.06},
  gather: {name: 'gather', volume: .34, rate: 1},
  page: {name: 'page', volume: .54, rate: 1},
  forward: {name: 'page', volume: .53, rate: 1.08},
  back: {name: 'page', volume: .53, rate: .9},
  victory: {name: 'page', volume: .52, rate: .85},
  upgrade: {name: 'stamp', volume: .49, rate: 1.13},
  heavy: {name: 'stamp', volume: .59, rate: .84},
  finish: {name: 'stamp', volume: .59, rate: .69}
};

const phases = {
  cast: {volume: .9, rate: 1},
  basic: {volume: .68, rate: 1},
  plant: {volume: .34, rate: 1.44},
  release: {volume: .74, rate: 1},
  trigger: {volume: .46, rate: 1},
  pulse: {volume: .27, rate: 1.13}
};

export function voices(name, phase, weapon, side = 'left', time = 0) {
  const {volume, rate} = phases[phase] || phases.trigger;
  if (name === 'rupture') {
    // Reuse the weapon recording without applying the basic attack trim twice.
    const other = side === 'left' ? 'right' : 'left';
    return [{name: weapon, channel: name, side, time, volume, rate: .8},
      {name: weapon, channel: name, side: other, time: time + 128, volume: volume * .84, rate: 1.28}];
  }
  return [{name, side, time, volume, rate}];
}

export function stateSound(name, side = 'left', time = 0) {
  const volume = name === 'charging' ? .66 : name === 'evaded' || name === 'miss' ? .85 :
    name === 'null_armor' ? .26 : .61;
  return {name, side, time, volume, rate: 1};
}
