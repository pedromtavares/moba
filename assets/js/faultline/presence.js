import {random} from './ink.js';
import {lights} from './palette.js';
import {basicAttack} from './sequence.js';

// Hand-placed on the guard paintings. In addition to the eyes, pick a
// physical light source (a blade, furnace, rune or hand) on each hero.
// Coordinates stay in source space when a plate is mirrored or cropped.
export const sources = {
  abaddon: [74, 13, '#41d2ff', 'mist'],
  anti_mage: [66, 52, '#d794ff', 'crescent'],
  axe: [22, 12, '#ff7545', 'steel'],
  bloodseeker: [89, 68, '#ff4145', 'steel'],
  boss: [39, 41, '#ff751d', 'furnace'],
  dazzle: [78, 19, '#fd60ca', 'star'],
  ddoom: [79, 65, '#ff5518', 'furnace'],
  dragon_knight: [87, 32, '#ffb449', 'steel'],
  elder_dragon: [62, 38, '#ff8529', 'smoke'],
  juggernaut: [18, 81, '#ffb45c', 'steel'],
  leshrac: [59, 67, '#48edff', 'star'],
  lina: [71, 63, '#ff7826', 'furnace'],
  omniknight: [63, 14, '#fff4bd', 'star'],
  phantom_assassin: [83, 12, '#79f4ff', 'mist'],
  puck: [61, 66, '#ff9bfa', 'motes'],
  pugna: [81, 36, '#b4ff36', 'motes'],
  rubick: [76, 15, '#a6ff37', 'crescent'],
  sniper: [93, 37, '#ffd77d', 'smoke'],
  sven: [20, 23, '#87caff', 'steel'],
  techies: [33, 46, '#ffa133', 'fuse'],
  templar_assassin: [15, 75, '#ff78f2', 'crescent'],
  terrorblade: [56, 78, '#ff2849', 'mist'],
  tinker: [67, 26, '#5ce9ff', 'fuse'],
  troll_warlord: [92, 27, '#f5e0bc', 'steel'],
  tusk: [80, 29, '#89ddff', 'ice'],
  weaver: [79, 59, '#38ceff', 'motes']
};

const {sin, cos, min, max, PI} = Math;
export function intentStyle(code, hero) {
  return lights[code === 'basic_attack' ? basicAttack(hero) : code];
}

function position(eye, u, v) {
  return [eye.originX + u * eye.spanX / 100, eye.originY + v * eye.height / 100];
}

function vapor(ink, x, y, r, time, dir, breath) {
  const {ctx, flare} = ink;
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const t = (time / (breath ? 3.9 : 5) + (breath ? .029 : .143) * i) % 1;
    const k = breath ? t / .61 : t;
    if (k > 1) continue;
    const dx = breath ? k * 1.6 + i * .06 : .3 * sin(k * 7 + time * .56) + k * .5;
    const dy = breath ? .16 * sin(k * 3) - k ** 2 * .65 : -k * 2.6;
    flare(x + dir * dx * r, y + r * dy, r * (.19 + .78 * k), '#d1ebff', sin(PI * k) * (breath ? .078 : .126));
  }
  ctx.restore();
}

// Keep the small pieces of motion on the printed detail, including when the
// real light source is just outside the viewport.
export function presence(ink, code, eye, time) {
  const source = sources[code];
  if (!source || !eye) return;
  const {ctx, unit, W, H, screen, over, star, flare, line, circle} = ink;
  const [u, v, tint, kind] = source;
  const [x, y] = position(eye, u, v);
  const t = time + u * .29;
  const wave = .5 + .5 * cos(t * 1.42);
  const glint = max(0, cos(t * .94)) ** 19;
  const r = min(eye.height * .114, H * .18, W * .1);
  const dir = eye.spanX * (u > 50 ? 1 : -1) > 0 ? 1 : -1;
  screen();
  if (kind === 'smoke') vapor(ink, x, y, r, t, dir, false);
  if (kind === 'ice') vapor(ink, ...position(eye, 33, 60), r, t, -dir, true);
  if (kind === 'furnace' || kind === 'fuse') {
    const flicker = .68 + .14 * sin(6.5 * t) + .09 * sin(9 * t) + .08 * sin(13 * t);
    flare(x, y, r * (2.42 + flicker), tint, .57 * flicker);
    flare(x, y, r * flicker, '#ffebaa', .39);
    for (let i = 0; i < 8; i++) {
      const age = (t * (.48 + .22 * random(i)) + random(i * .85)) % 1;
      const dx = sin(i * 2.23 + age * 2.8) * r * age;
      const dy = -age * r * (1.3 + random(i) * .8);
      ctx.globalAlpha = sin(PI * age);
      line(x + dx, y + dy, x + dx + dir * unit, y + dy + r * .08, '#ffde88', 1.5 * unit);
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'motes' || kind === 'star' || kind === 'crescent') {
    flare(x, y, r * 2, tint, .26 + wave * .38);
    for (let i = 0; i < 5; i++) {
      const z = t * .85 + i * 1.2566;
      const px = x + cos(z) * r * 1.31, py = y + (sin(z) + .4 * cos(z * 2 + i)) * r * .63;
      const size = r * (.035 + .1 * (.5 + .5 * cos(2 * z)));
      if (kind === 'crescent') circle(x, y, r * (1 + .1 * i), tint + '8a', unit, z, z + .57);
      else {
        star(px, py, size, size * 1.28, '#fff5ea');
        flare(px, py, size * 4, tint, .5);
      }
    }
  } else if (kind === 'mist') {
    for (let i = 0; i < 3; i++) {
      const k = (time * .16 + i / 3) % 1;
      flare(x - dir * r * k, y - r * (k + sin(t + i) * .35), r * 1.8, tint, .22 * sin(PI * k));
    }
  }
  if (kind === 'steel' || kind === 'smoke' || kind === 'ice' || kind === 'star') {
    const point = kind === 'smoke' ? eye : {x, y};
    ctx.globalAlpha = glint;
    star(point.x, point.y, r * .61, r * .13, '#fffbee');
    flare(point.x, point.y, r * .56, tint, .72);
    ctx.globalAlpha = 1;
  }
  over();
}
