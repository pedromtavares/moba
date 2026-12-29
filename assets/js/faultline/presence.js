import {clamp, env, random, smooth} from './ink.js';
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
export function presence(ink, code, eye, time, intent) {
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
  const a = intent?.weight || 0;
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
  if (a) {
    const {key, rim, cut, motion} = intent.style;
    const surge = intent.pulse;
    const [ex, ey] = code === 'lina' ? position(eye, 46, 35) : [eye.x, eye.y];
    flare(ex, ey, r * .5, key, a * .65);
    flare(ex, ey, r * .16, rim, a * .9);
    star(ex, ey, r * a * (.32 + surge * .64), r * .042 * a, '#fff4da');
    const px = clamp(x, eye.x - r * 2, eye.x + r * 2);
    const py = clamp(y, eye.y + r * .72, eye.y + r * 1.77);
    flare(px, py, r * (3.1 + .6 * wave), key, a * .72);
    ctx.translate(px, py);
    ctx.rotate(dir * cut);
    for (let i = 1; i <= 16; i++) {
      const age = (random(i) + time * (.36 + .15 * random(i + .1))) % 1;
      const theta = i * 2.4 + time * .2;
      const tail = motion === 'ray' || motion === 'slice' ? .45 : 1;
      const dx = r * 1.95 * cos(theta), dy = r * 1.95 * sin(theta) * tail;
      const d = .16 + age;
      ctx.globalAlpha = a * sin(PI * age) * (.54 + .42 * surge);
      line(dx * d, dy * d, dx * (d + .074), dy * (d + .074), i % 3 ? key : rim, unit * 1.5);
    }
    if (surge > 0) {
      ctx.globalAlpha = surge * .64;
      ctx.scale(1, .46);
      for (let i = 0; i < 4; i++) {
        const angle = time * 1.84 + i * PI / 2;
        circle(0, 0, r * (1.78 - surge * .7), rim, unit * 1.62, angle, angle + 1.09);
      }
    }
  }
  over();
}

const arcane = new Set(['motes', 'star', 'crescent', 'mist']);
const petals = new Set(['juggernaut', 'templar_assassin', 'puck']);

// Only the air close to the gutter mixes. Keep the faces still and leave
// the cross-page strokes and brighter flashes to actual attacks.
function crossing(ink, left, right, path, time) {
  const {W, H, ctx, star, line, poly, flare, unit} = ink;
  const a = sources[left], b = sources[right];
  if (!a || !b) return;
  const heat = b[3] === 'furnace' ? 1 : a[3] === 'furnace' ? -1 : 0;
  const cold = heat > 0 ? left : right;
  const snow = cold === 'tusk' || cold === 'abaddon';
  const steel = a[3] === 'steel' ? -1 : b[3] === 'steel' ? 1 : 0;
  if (heat && (snow || petals.has(cold) || sources[cold][3] === 'mist')) {
    const burn = petals.has(cold);
    for (let i = 0; i < 9; i++) {
      const t = (time * .154 + random(i * 1.32)) % 1;
      const j = 2 * Math.floor(10 + random(i * .33) * 18);
      const x = path[j] + (t - .5) * min(W * .29, H * .63) * heat;
      const y = path[j + 1] + H * (.17 * (t - .5) - max(0, t - .56) * .58 + .027 * sin(t * 6 + i));
      const size = unit * (4 + 4 * random(i * 2.7));
      ctx.globalAlpha = env(t, 0, .25, .56, .75);
      ctx.globalCompositeOperation = 'source-over';
      if (burn) {
        const dx = size * cos(t * 12 + i) * 1.6, dy = size * sin(t * 12 + i);
        poly([x-dx,y-dy, x+dy,y-dx*.46, x+dx,y+dy, x-dy,y+dx*.46],
          t < .5 ? '#ffd3df' : '#ff7c3b', '#661835b0', unit);
      } else if (snow) {
        star(x, y, size + unit * 2, size + unit * 2, '#34668bbe');
        star(x, y, size, size, '#e0faff');
      } else flare(x, y, size * 5, '#83bdff', .57);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = env(t, .45, .57, .63, 1);
      if (burn) {
        line(x, y, x - heat * size * .74, y + size * 1.7, '#ffcb52', 1.5 * unit);
        flare(x, y, size * 4, '#ff6728', .8);
      } else flare(x, y, size * (2 + smooth(t, .45, .96) * 8), '#e8fbff', .5);
    }
  } else if (steel && (arcane.has((steel < 0 ? b : a)[3]) || left === 'tinker' || right === 'tinker')) {
    const charge = (steel < 0 ? b : a)[2];
    // A brief, low-current arc reflected in the steel side of the tear.
    const beat = time / 3.6, k = beat % 1;
    const j = 2 * Math.floor(11 + 16 * random(Math.floor(beat)));
    const x = path[j], y = path[j + 1];
    const glint = env(k, .24, .38, .4, .57);
    if (!glint) return;
    const span = min(W * .098, H * .176);
    const ray = [x, y];
    for (let i = 1; i <= 8; i++) {
      const f = i / 8;
      const bend = (random(i + Math.floor(beat * 22)) - .5) * (1 - f);
      ray.push(x + span * steel * f, y + span * (f * .31 + bend * .48));
    }
    ctx.globalAlpha = glint * .8;
    poly(ray, null, charge, 1.6 * unit, false);
    flare(ray[16], ray[17], 24 * unit, charge, .8);
    star(ray[16], ray[17], 12 * unit, 4 * unit, '#ffefb1');
  } else if (arcane.has(a[3]) && arcane.has(b[3])) {
    const r = min(W * .084, H * .136);
    for (let i = 0; i < 10; i++) {
      const angle = i * .628 + time * .84;
      const j = 2 * Math.floor(17 + i * .8);
      const x = path[j] + r * cos(angle), y = path[j+1] + r * sin(angle) * .53;
      const size = unit * (3.4 + 2.1 * sin(angle));
      const color = (i % 2 ? a : b)[2];
      ctx.globalAlpha = .62 + sin(angle) * .29;
      flare(x, y, size * 5, color, .93);
      star(x, y, size * .76, size * 1.5, '#fffce1');
    }
  }
}

export function meet(ink, left, right, path, time, anticipation) {
  const {W, H, ctx, screen, over, flare, star, unit} = ink;
  screen();
  if (anticipation) {
    const {style, weight, pulse, side} = anticipation;
    const dir = side === 'left' ? 1 : -1;
    const k = weight * (.41 + pulse * .5);
    flare(W * (.5 + dir * .116), H * .51, min(W * .21, H * .48), style.key, k * .56);
    for (let i = 0; i < 6; i++) {
      const a = (time * .26 + i / 6) % 1;
      const j = 2 * Math.floor(8 + 24 * a);
      flare(path[j], path[j+1], unit * (16 + 27 * pulse), i % 2 ? style.key : style.rim, sin(a * PI) * k);
    }
  }
  crossing(ink, left, right, path, time);
  over();
}

// A few particles travel across both panels in front of the hero-specific
// effects, so the league remains visible even when the scenery is offstage.
export function weather(ink, tier, time, opacity) {
  if (opacity <= .01) return;
  const {ctx, W, H, unit, line, star, flare, poly} = ink;
  const rain = tier === 3;
  const count = rain ? 52 : 14;
  ctx.save();
  if (tier === 1) {
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const progress = (time * .032 + i * .25) % 1;
      flare(W * progress, H * (.77 + .06 * sin(i * 5 + time * .51)),
        H * .48, '#8fdcff', .15 * opacity * sin(PI * progress));
    }
  }
  for (let i = 1; i <= count; i++) {
    const z = .48 + random(i * 1.36);
    const t = (random(i * 2) + time * z * (rain ? 1.34 : .097)) % 1;
    const x = W * ((random(i) + .98 - t * .258 + (rain ? 0 : .044 * sin(t * 6 + i))) % 1);
    const y = H * (tier >= 4 ? 1 - t : t);
    const r = z * unit * 4;
    ctx.globalAlpha = opacity * sin(t * PI) * (rain ? .27 : .65);
    if (rain) {
      line(x, y, x + r * 2.7, y - r * 5.8, '#badfff', unit * z);
    } else if (tier === 0 || tier === 2) {
      const w = r * sin(time * 2 + i);
      const h = r * cos(time * 1.3 + i);
      poly([x - w, y - h, x + r * .4, y - h, x + w, y + h, x - r * .3, y + h], tier === 2 ? '#ff7736' : '#ffcf85');
    } else {
      const tint = tier > 4 ? '#ff8b46' : tier === 4 ? '#b8ffff' : '#f0fbff';
      star(x, y, r * .72, r * (tier > 4 ? 1.4 : .94), tint);
      if (tier >= 4) flare(x, y, r * 5, tint, .27);
    }
  }
  ctx.restore();
}
