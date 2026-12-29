// All the choices here describe a resolved turn. Nothing here rolls damage,
// predicts the next opponent's action or sends anything back to the engine.
const sides = ['left', 'right'];
const ratio = u => u.maxHp ? u.hp / u.maxHp : 1;
export const closeFight = units => units.every(u => u.hp > 0 && ratio(u) <= .26);

export function direction(event) {
  const {before, after, actor, target, flag, cues = []} = event;
  const change = side => after[side].hp - before[side].hp;
  const fallen = sides.find(side => after[side].hp <= 0 && before[side].hp > 0);
  const surviving = sides.find(side => after[side].hp === 1 && before[side].hp > 1);
  const blocked = flag === 'Guarded' || cues.some(c => c.code === 'boss_spell_block');
  const evaded = flag === 'Evaded' || flag === 'Miss' || cues.some(c => c.code === 'phase_shift');
  const landed = change(target) < 0;
  const critical = flag === 'Critical' || cues.some(c => c.code === 'coup' && c.side === actor);
  const reversal = ratio(before[actor]) <= .24 && after[actor].hp > 0 &&
    ratio(before[actor]) < ratio(before[target]) && ratio(after[actor]) > ratio(after[target]);
  const heavy = landed && (critical || reversal || change(target) <= -.42 * before[target].maxHp);
  const impact = fallen ? 'finish' : surviving ? 'survive' : flag === 'Stunned' ? 'stun' :
    blocked ? 'guard' : evaded ? 'dodge' : reversal ? 'reversal' : heavy ? 'heavy' :
    event.ultimate && flag !== 'Charging' ? 'ultimate' : 'normal';
  return {impact, landed, fallen, surviving, critical, reversal, heavy, blocked, evaded,
    close: closeFight(Object.values(before)), actorChange: change(actor), targetChange: change(target)};
}

export function scars(events = [], before = Infinity, carried = []) {
  // Keep a bounded, deterministic set of marks for scrubbing and reconnects.
  const marks = [];
  for (let i = events.length - 1; i >= 0 && marks.length < 5; i--) {
    const event = events[i];
    if (event.number >= before) continue;
    const shot = direction(event);
    if (!shot.landed && !shot.blocked) continue;
    marks.unshift({number: event.number, side: event.target, code: event.code,
      deep: !!(shot.heavy || event.ultimate), guarded: shot.blocked});
  }
  return carried.length ? carried.concat(marks).slice(-5) : marks;
}
