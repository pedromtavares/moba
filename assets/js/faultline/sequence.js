import {direction} from './direction.js';
import {stateSound, voices} from './mix.js';

// The saved turn is the only source of outcomes. Both the renderer and the
// mixer consume this timeline, in milliseconds at Normal speed.
export const traps = new Set(['dream_coil', 'psionic_trap', 'remote_mines']);
export const channels = new Set(['assassinate', 'illuminate', 'echo_stomp']);
export const paintingCode = unit => unit.skin ? 'skins/' + unit.skin : unit.code;
export const panelName = unit => unit.code === 'boss' ? 'Roshan' : unit.avatar;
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
  const {actor, target, code, flag, signals = [], cues = [], itemCues = []} = event;
  const stunned = flag === 'Stunned';
  const charging = flag === 'Charging';
  const basic = code === 'basic_attack';
  const ultimate = event.ultimate && !stunned;
  const lead = cues.some(cue => cue.phase === 'release') ? 128 : 0;
  const contact = lead + (stunned ? 95 : charging ? 305 : ultimate ? 445 : basic ? 155 : 265);
  const recovery = stunned ? 255 : charging ? 495 : ultimate ? 605 : basic ? 335 : 445;
  const hero = units.find(unit => unit.side === actor);
  const weapon = basicAttack(transformed(event.before[actor]) ? 'elder_dragon' : hero.code);
  const skill = basic ? weapon : code;
  const shot = direction(event);
  const tracks = [];
  const sounds = [];

  // The first cast plants the trap. Only a saved release can detonate it.
  const heals = cues.some(c => c.side === actor && c.code === 'shadow_word' && c.phase === 'heal');
  if (!stunned) {
    const phase = charging ? 'charge' : traps.has(code) && !event.preview ? 'plant' :
      code === 'shadow_word' && heals ? 'heal' : 'cast';
    tracks.push({side: actor, code: skill, phase, time: contact, length: recovery});
    if (charging) {
      sounds.push(stateSound('charging', actor));
    } else if (event.preview || phase === 'plant') {
      sounds.push(...voices(skill, basic ? 'basic' : phase, weapon, actor, contact - (basic ? 42 : 27)));
    } else if (!shot.evaded && !shot.blocked) {
      const impact = basic ? 'impact_basic' : ultimate ? 'impact_ultimate' : 'impact_skill';
      sounds.push(...voices(impact, 'cast', weapon, actor, contact));
    }
  }
  let step = 0;
  for (const cue of cues) {
    if (cue.phase === 'heal') continue; // Modifies the primary or copied cast.
    if (cue.code === code && cue.side === actor && cue.phase !== 'release' && !stunned) continue;
    const delayed = cue.phase === 'release';
    const time = delayed ? 75 : contact + 26 + Math.min(step++, 3) * 41;
    const clip = cue.phase === 'repeat' && cue.code === 'shadow_word' && heals ? 'shadow_word_heal' : cue.code;
    tracks.push({...cue, code: clip, time, length: delayed ? 285 : Math.min(recovery * .64, contact + recovery - time)});
    sounds.push(...voices(cue.code, cue.phase === 'restore' ? 'pulse' : cue.phase, weapon, cue.side, time));
  }
  if (stunned) {
    tracks.push({code: 'stunned', side: actor, phase: 'trigger', time: contact, length: recovery});
  } else if (shot.evaded && !cues.some(c => c.code === 'phase_shift')) {
    tracks.push({code: 'evade', side: target, phase: 'trigger', time: contact - 48, length: recovery * .7});
  } else if (shot.blocked && !cues.some(c => c.code === 'boss_spell_block')) {
    tracks.push({code: 'guard', side: target, phase: 'trigger', time: contact, length: recovery * .7});
  }
  // Active slots cast before the strike. Defensive gear and successful
  // passives answer at contact. Reserve lanes across both sides, so an
  // incoming Dagon ray and the defender's shield never share an origin.
  for (const [slot, cue] of itemCues.entries()) {
    const delay = Math.min(slot, 4) * 34;
    const time = cue.phase === 'active' ? Math.max(78, contact * .53 + delay) : contact + delay;
    tracks.push({...cue, slot, time, length: Math.min(292, contact + recovery - time)});
  }
  let offset = 0;
  for (const {code: status, side} of signals) {
    if (status === 'charging' || !Object.hasOwn(statusNames, status)) continue;
    const dodge = status === 'evaded' || status === 'miss';
    const time = contact + (dodge ? -48 : 44 + Math.min(offset++, 3) * 53);
    sounds.push(stateSound(status, side, time));
  }

  return {event, shot, actor, target, stunned, charging, basic, ultimate, lead, contact,
    recovery, duration: contact + recovery, tracks, sounds};
}
