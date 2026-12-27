// The skill carries its own light across both pages. The angle is the cut
// through the paper, measured in radians from the attacker's point of view.
const light = (key, rim, cut, motion) => ({key, rim, cut, motion});
const fire = '#ff6123', red = '#ff294b', gold = '#ffbd43', sun = '#fff0ac';
const frost = '#72edff', blue = '#3788ff', violet = '#a256ff', pink = '#ff59df';
const mint = '#40ffbe', venom = '#abff51', steel = '#b4d2f4';

export const lights = {
  blade: light(gold, sun, -.58, 'slice'),
  blunt: light(steel, gold, .34, 'slam'),
  shot: light(fire, gold, -.08, 'ray'),
  magic: light(violet, frost, .18, 'ray'),

  blade_fury: light(fire, gold, -.38, 'slice'),
  omnislash: light(red, gold, -.71, 'slice'),
  counter_helix: light(red, fire, -.31, 'slice'),
  culling_blade: light(red, fire, 1.27, 'slam'),
  double_edge: light(fire, red, -.86, 'slice'),
  fury_swipes: light(red, sun, 1.17, 'slice'),
  battle_trance: light(red, gold, -.21, 'aura'),
  rupture: light(red, sun, .26, 'tether'),
  jinada: light(gold, sun, -.47, 'slice'),
  coup: light(blue, frost, .76, 'slice'),
  shuriken_toss: light(steel, gold, .1, 'slice'),
  blink_strike: light(violet, pink, -1.1, 'slice'),
  walrus_punch: light(frost, blue, -1.22, 'lift'),
  empower: light(gold, fire, .48, 'slice'),
  gods_strength: light(fire, red, -.42, 'aura'),

  decay: light(venom, mint, .62, 'tether'),
  death_pulse: light(mint, venom, -.34, 'tether'),
  feast: light(red, mint, -1.13, 'tether'),
  life_drain: light(venom, mint, -.12, 'tether'),
  mana_void: light(violet, pink, .38, 'echo'),
  mana_burn: light(blue, violet, -.58, 'slice'),
  mana_shield: light(frost, blue, .41, 'aura'),
  chakra_magic: light(mint, sun, -1.09, 'aura'),
  fiery_soul: light(fire, gold, -1.27, 'aura'),
  purifying_flames: light(gold, sun, 1.46, 'ray'),
  doom: light(red, fire, 1.15, 'slam'),
  shadow_word: light(violet, mint, -.82, 'tether'),
  maledict: light(pink, violet, -.63, 'echo'),
  bad_juju: light(violet, mint, .41, 'aura'),

  laguna_blade: light(fire, sun, -.17, 'ray'),
  lightning_bolt: light(blue, frost, 1.31, 'ray'),
  static_link: light(frost, blue, -.11, 'tether'),
  pulse_nova: light(violet, frost, -.42, 'aura'),
  echo_stomp: light(gold, fire, .16, 'slam'),
  illuminate: light(sun, gold, .05, 'ray'),
  dream_coil: light(pink, violet, .54, 'echo'),
  phase_shift: light(violet, frost, .83, 'echo'),
  psionic_trap: light(violet, pink, -.31, 'slice'),
  time_lapse: light(frost, gold, -.14, 'echo'),
  spell_steal: light(mint, venom, .11, 'tether'),
  fortunes_end: light(gold, mint, -.29, 'ray'),
  sunder: light(red, mint, .01, 'tether'),
  guardian_angel: light(sun, gold, -1.31, 'aura'),
  borrowed_time: light(blue, mint, .18, 'echo'),
  elder_dragon_form: light(fire, gold, -.46, 'aura'),
  rearm: light(frost, gold, .44, 'echo'),
  remote_mines: light(fire, gold, -.22, 'lift'),
  assassinate: light(red, gold, -.032, 'ray'),
  boss_slam: light(fire, gold, .09, 'slam'),
  boss_bash: light(gold, red, .87, 'slam'),
  boss_spell_block: light(gold, fire, -1.1, 'aura'),
  boss_ult: light(red, gold, -1.35, 'aura')
};
