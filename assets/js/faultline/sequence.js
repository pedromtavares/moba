// The saved turn is the only source of outcomes. Both the canvas and the
// mixer consume this timeline, in milliseconds at Fast speed.
export const traps = new Set(['dream_coil', 'psionic_trap', 'remote_mines']);
export const channels = new Set(['assassinate', 'illuminate', 'echo_stomp']);
export const statusNames = {
  stunned: 'Stunned', silenced: 'Silenced', disarmed: 'Disarmed', evaded: 'Evaded',
  executed: 'Executed', invulnerable: 'Immune', physically_invulnerable: 'Guarded',
  inneffectable: 'Spell block', immortal: 'Immortal', null_armor: 'Pierced', miss: 'Miss',
  undisarmable: 'Steady grip', charging: 'Charging', interrupted: 'Interrupted'
};

const weapons = {
  sniper: 'shot', techies: 'shot', tinker: 'shot', boss: 'blunt', tusk: 'blunt', omniknight: 'blunt',
  lina: 'magic', dazzle: 'magic', pugna: 'magic', rubick: 'magic', puck: 'magic', leshrac: 'magic',
  templar_assassin: 'magic', weaver: 'shot', elder_dragon: 'magic'
};

export const basicAttack = hero => weapons[hero] || 'blade';
export const opposite = side => side === 'left' ? 'right' : 'left';

export function transformed(unit) {
  return unit.activeEffects?.some(effect => effect.code === 'elder_dragon_form' && effect.kind === 'buff');
}

// Only the skill viewer needs staged reactions. The mock HP difference
// chooses an illustration without showing a damage number or spending a turn.
const noRecoil = new Set([
  'bad_juju', 'battle_trance', 'borrowed_time', 'boss_spell_block', 'boss_ult',
  'chakra_magic', 'coup', 'elder_dragon_form', 'feast', 'fiery_soul', 'gods_strength',
  'guardian_angel', 'phase_shift', 'rearm', 'spell_steal', 'time_lapse', 'evade'
]);
const previewStatus = {walrus_punch: 'stunned', dream_coil: 'stunned', boss_bash: 'stunned', doom: 'silenced'};

export function previewMove(units, code, skill, ultimate, actor = 'left') {
  const target = opposite(actor);
  const before = {left: {hp: 1}, right: {hp: 1}};
  const status = previewStatus[code];
  const after = {...before, [target]: {hp: noRecoil.has(code) ? 1 : .9, statuses: status && {[status]: true}}};
  const signals = status ? [{side: target, code: status}] : [];
  return sequence({actor, target, code, skill, ultimate, preview: true, before, after, signals}, units);
}

export function sequence(event, units) {
  const {actor, target, code, flag, signals = [], cues = []} = event;
  const stunned = flag === 'Stunned';
  const charging = flag === 'Charging';
  const basic = code === 'basic_attack';
  const ultimate = event.ultimate && !stunned;
  const cutIn = !stunned && !basic && !charging;
  const lead = cues.some(cue => cue.phase === 'release') ? 128 : 0;
  const contact = lead + (stunned ? 105 : ultimate ? 515 : cutIn ? 365 : 222);
  const recovery = stunned ? 245 : ultimate ? 510 : 400;
  const hero = units.find(unit => unit.side === actor);
  const weapon = basicAttack(transformed(event.before[actor]) ? 'elder_dragon' : hero.code);
  const skill = basic ? weapon : code;
  const tracks = [];
  const sounds = [];
  function sound(name, time, side, volume, rate = 1) {
    if (name === 'rupture') {
      // Reflection answers the hit with the same timbre across the seam.
      sounds.push({name: weapon, side, time, volume, rate: .8},
        {name: weapon, side: opposite(side), time: time + 128, volume: volume * .84, rate: 1.28});
    } else sounds.push({name, time, side, volume, rate});
  }

  // The first cast plants the trap. Only a saved release can detonate it.
  if (!stunned) {
    const phase = charging ? 'charge' : traps.has(code) && !event.preview ? 'plant' : 'cast';
    tracks.push({side: actor, code: skill, phase, time: contact, length: recovery});
    if (charging) {
      sound('charging', 0, actor, .66);
    } else if (!basic || (flag !== 'Miss' && flag !== 'Evaded')) {
      sound(skill, contact - (basic ? 42 : 27), actor, phase === 'plant' ? .34 : basic ? .68 : .9,
        phase === 'plant' ? 1.44 : 1);
    }
  }
  let step = 0;
  for (const cue of cues) {
    if (cue.code === code && cue.side === actor && cue.phase !== 'release' && !stunned) continue;
    const delayed = cue.phase === 'release';
    const time = delayed ? 75 : contact + 26 + Math.min(step++, 3) * 41;
    const pulse = cue.phase === 'pulse';
    tracks.push({...cue, time, length: delayed ? 285 : recovery * .64});
    sound(cue.code, time, cue.side, delayed ? .74 : pulse ? .27 : .46, pulse ? 1.13 : 1);
  }
  let offset = 0;
  for (const {code: status, side} of signals) {
    if (status === 'charging' || !Object.hasOwn(statusNames, status)) continue;
    const dodge = status === 'evaded' || status === 'miss';
    const time = contact + (dodge ? -48 : 44 + Math.min(offset++, 3) * 53);
    sound(status, time, side, dodge ? .85 : status === 'null_armor' ? .26 : .61);
  }

  const landed = event.after[target].hp < event.before[target].hp;
  const clash = landed && (
    (code === 'laguna_blade' && hero.code === 'lina' && units.some(unit => unit.code === 'tusk')) ||
    (code === 'walrus_punch' && hero.code === 'tusk' && units.some(unit => unit.code === 'lina'))
  );
  return {event, actor, target, stunned, charging, basic, ultimate, cutIn, lead, contact,
    recovery, duration: contact + recovery, tracks, sounds, clash};
}
