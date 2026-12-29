import {clamp, env, random, smooth} from './ink.js';
import {lights} from './palette.js';

const {sin, cos, PI, min, max} = Math;
const umber = '#130f1d';

// A short, tapering fracture. Each fork grows from a known point on the
// main crack and stays attached to it when the dividing line moves.
function crack(ink, x, y, dx, dy, seed, color, width) {
  const {unit, line, poly} = ink;
  const path = [x, y];
  for (let j = 1; j <= 6; j++) {
    const kink = (random(j + seed) - .5) * 17 * unit;
    const u = x + dx * j / 6 + kink * .44;
    const v = y + dy * j / 6 + kink;
    path.push(u, v);
    if (j === 3 || j === 5) {
      line(u, v, u + dx * .27, v - dy * .18 + kink * 1.5, color, unit * .74);
    }
  }
  poly(path, null, umber, unit * (width + 2.15), false);
  poly(path, null, color, unit * width, false);
}

export function fracture(ink, seam, marks, time) {
  if (!marks?.length) return;
  const {W, H, ctx, flare, unit, circle} = ink;
  ctx.save();
  ctx.lineJoin = 'bevel';
  for (let i = 0; i < marks.length; i++) {
    const {number, side, deep, guarded, code} = marks[i];
    const dir = side === 'left' ? -1 : 1;
    const step = 2 * (9 + (number * 7) % 22);
    const x = seam[step], y = seam[step + 1];
    const length = min(H * .27, W * .13) * (deep ? 1 : .55);
    const color = guarded ? '#9fe8ff' : lights[code]?.key || '#ffc87a';
    ctx.globalAlpha = .25 + .56 * (i + 1) / marks.length;
    if (guarded) {
      const angle = dir === -1 ? PI : 0;
      for (let r = 1; r <= 3; r++) circle(x, y, unit * (9 + r * 6), color, unit, angle - .97, angle + .93);
    } else {
      const dy = (random(number) - .5) * length * 1.4;
      crack(ink, x, y, dir * length, dy, number, color, deep ? 1.9 : 1);
      if (deep) crack(ink, x, y, dir * length * .5, -dy, number + .3, color, 1);
    }
    flare(x + dir * 7 * unit, y, unit * (deep ? 40 : 21), color, .61 + .21 * sin(time * 3 + number));
  }
  ctx.restore();
}

// Actual status flags and active effects are independent of the last skill
// cast. A dispel, replay or instant finish must remove them immediately.
export function condition(ink, current, eye, left, time) {
  if (!eye) return;
  const {ctx, W, H, unit, shade, poly, star, flare} = ink;
  const {statuses, activeEffects, barrier, hp, maxHp} = current;
  const armor = current.combatStats?.find(stat => stat.key === 'armor');
  const wound = activeEffects?.find(e => e.kind === 'debuff' && lights[e.code]);
  const low = maxHp && hp / maxHp <= .26;
  if (!(barrier || low || wound || armor?.modifier < 0 || statuses?.silenced || statuses?.disarmed)) return;
  const pulse = .5 + .5 * sin(time * (low ? 4 : 2.64));
  const x = left ? eye.x : W - eye.x;
  const y = eye.y;
  const r = min(W * .123, H * .241);
  ctx.save();
  if (!left) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  if (low) {
    const level = 1 - hp / maxHp;
    ctx.globalAlpha = level * (.47 + .22 * pulse);
    shade(0, 0, W * .27, H, [[0, '#b71833'], [.38, '#93163966'], [1, '#56132300']], true);
    ctx.globalAlpha = 1;
  }
  if (armor?.modifier < 0) {
    for (let i = 0; i < 3; i++) {
      const size = i === 1 ? 1 : .54;
      crack(ink, 0, H * (.54 + .17 * i), size * r * 1.14, -r * .48, i + .1, '#ffa369', 1.18);
    }
  }
  if (wound) {
    const {key, rim} = lights[wound.code];
    const fire = ['doom', 'elder_dragon_form'].includes(wound.code);
    for (let i = 0; i < 13; i++) {
      const t = (time * (fire ? .47 : .24) + random(i)) % 1;
      const u = W * (.09 + .28 * random(i * 2.31)) + 12 * cos(t * 5 + i);
      const v = H * (.87 - t * (fire ? .36 : .17));
      const s = unit * (1 + random(i + .4) * 4);
      ctx.globalAlpha = sin(PI * t) * .84;
      flare(u, v, s * 8, key, .8);
      if (fire) poly([u, v + s, u - s, v, u + s * 2, v - s * 5], rim);
      else star(u, v, s, s, key);
    }
    ctx.globalAlpha = 1;
  }
  if (barrier) shield(ink, x + r * 1.1, y + r * .17, r, barrier === 'physical', pulse);
  if (statuses?.silenced) {
    // Censoring ink follows the painted mouth, below the eyes.
    ctx.save();
    ctx.translate(x, y + min(eye.height * .126, r * .81));
    ctx.rotate(-.11);
    const w = r * .54;
    poly([-w, -7 * unit, w, -10 * unit, w * .78, 0, w, 6 * unit,
      -w * .96, 9 * unit, -w * .8, 2 * unit], '#190c26ed', '#d0a8ffab', unit);
    for (let i = -3; i <= 3; i++) {
      const f = i * w / 5;
      ink.line(f - 3 * unit, 11 * unit, f + 4 * unit, -11 * unit, '#eacbff', unit * 1.42);
    }
    ctx.restore();
  }
  if (statuses?.disarmed) {
    ctx.save();
    ctx.translate(x, clamp(y + r * 1.38, H * .55, H * .78));
    ctx.rotate(.29);
    const w = r * .15;
    ctx.scale(1, .54);
    for (let i = -10; i <= 8; i++) {
      const cx = i * 1.51 * w;
      ink.circle(cx, 0, w, '#361924', unit * 6.7);
      ink.circle(cx, 0, w, i % 2 ? '#e46957' : '#ffbf97', unit * 2.64);
    }
    ctx.restore();
  }
  ctx.restore();
}

function shield(ink, x, y, r, physical, pulse) {
  const {ctx, unit, poly, flare} = ink;
  const color = physical ? '#ffd983' : '#82e6ff';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(.33, 1);
  ctx.globalAlpha = .52 + pulse * .26;
  for (let i = -2; i <= 2; i++) {
    const angle = i * PI * .21;
    const shape = [];
    for (let j = 0; j < 6; j++) {
      const a = j * PI / 3;
      shape.push(r * (cos(angle) - .5 + .39 * cos(a)), r * (sin(angle) + .37 * sin(a)));
    }
    poly(shape, color + '23', color, 2 * unit);
  }
  flare(r * .5, -r * .12, r * 1.1, color, .64);
  ctx.restore();
}

export function recoveryLight(ink, move, p) {
  const {W, H, ctx, unit, line, flare, screen, over} = ink;
  const {actor, target, shot, tracks} = move;
  if (!(p > 0 && p < 1) || !shot) return;
  const drain = tracks.some(t => ['feast', 'life_drain', 'sunder'].includes(t.code));
  for (const [side, change] of [[actor, shot.actorChange], [target, shot.targetChange]]) {
    if (change <= 0) continue;
    const dir = side === 'left' ? 1 : -1;
    const recover = drain && side === actor && shot.landed;
    const x = W * (.5 - dir * .24), y = H * .42;
    screen();
    for (let i = 0; i < 14; i++) {
      const t = (p - i * .019) / .7;
      if (t <= 0 || t >= 1) continue;
      const dx = recover ? W * .465 * dir * (1 - smooth(t, 0, 1)) : W * .18 * (random(i) - .5);
      const dy = H * (recover ? -.21 * sin(t * PI) : .34 - t * .39) + H * (random(i * .44) - .5) * .16;
      ctx.globalAlpha = env(t, 0, .14, .73, 1);
      flare(x + dx, y + dy, unit * 26, '#55ffb8', .75);
      const r = unit * (3 + 3 * random(2 * i));
      line(x + dx - r, y + dy, x + dx + r, y + dy, '#b2ffdb', unit * 1.8);
      line(x + dx, y + dy - r, x + dx, y + dy + r, '#b2ffdb', unit * 1.8);
    }
    over();
  }
}
