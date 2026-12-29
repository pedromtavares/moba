import {env, lerp, out, random, smooth, span} from './ink.js';
import {GAZE, GUARD, STRIKE, paint, plate} from './art.js';
import {lights} from './palette.js';
import {transformed} from './sequence.js';

const {sin, cos, PI, min, max} = Math;
const black = '#0d0713', paper = '#fff3d6', blood = '#ff271d';

// Remove the local colour for the print frame only. The authored skill
// lights are laid over this pass, so they are the only coloured ink left.
function proof(ink, weight, tint) {
  if (weight <= .01) return;
  const {ctx, W, H} = ink;
  ctx.save();
  ctx.globalCompositeOperation = 'color';
  ctx.globalAlpha = weight;
  ctx.fillStyle = '#222222';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha *= .45;
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// Ink laid down by a large nib. The dry bristles and the long outside
// scratches share the same vanishing point, even during a camera punch.
function brush(ink, x, y, angle, length, width, color, seed) {
  const {ctx, poly, line, unit} = ink;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  poly([-length * .19, 0, 0, -width, length * .26, -width * .59, length, 0,
    length * .53, width * .23, length * .67, width * .36, 0, width], color);
  for (let i = 1; i <= 8; i++) {
    const s = (i % 2 ? 1 : -1) * width * (.84 + .69 * random(i + seed));
    line(-length * .085, s, length * random(i * 2.7 + seed), s * .37, color, unit * (i % 3 + .6));
  }
  ctx.restore();
}

function splinters(ink, x, y, r, t, color, angle, spread) {
  const {poly, unit} = ink;
  const distance = out(t * 2.3);
  for (let i = 0; i < 29; i++) {
    const a = angle + (random(i * 1.38) - .5) * spread;
    const f = r * (.12 + .91 * random(i + .17)) * distance;
    const u = x + f * cos(a), v = y + f * sin(a) + r * t ** 2 * .15;
    const size = unit * (1 + random(i) * 4.8);
    const end = size * (1 + random(i + 3.1) * 6);
    poly([u, v, u - size * sin(a), v + size * cos(a), u + end * cos(a), v + end * sin(a)], i % 4 ? color : black);
  }
}

// Cut a second strip of a different pose into the current panel.
function strip(ink, frame, x, y, w, h, pitch, progress, color) {
  if (!frame || progress <= .01) return;
  const {ctx, unit, poly, flare, star, halftone} = ink;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(pitch);
  const top = h * progress * .5;
  const shape = [-w * .5, -top * .85, w * .56, -top, w * .44, top * .63, -w * .52, top];
  poly(shape, black, black, unit * 11);
  poly(shape, null, paper, unit * 3.8);
  ctx.clip();
  const eye = paint(ctx, frame, [-w * .54, -h * .6, w * .58, h * .57],
    [w * (.24 * (1 - progress) - .02), 0], 1.13, false);
  halftone(shape, .45);
  flare(eye.x, eye.y, w * .21, color, .76);
  star(eye.x, eye.y, w * .14, unit * 4, paper);
  ctx.restore();
}

function iceBreak(ink, x, y, r, t) {
  const {ctx, poly, unit, line} = ink;
  const floor = max(1.63 * r, ink.H - y + 6 * unit);
  ctx.save();
  ctx.translate(x, y);
  for (let i = -5; i <= 5; i++) {
    const rise = out((t - .026 * Math.abs(i)) * 3.55);
    if (!rise) continue;
    const base = (i * .187 + .11 * random(i + 1.3)) * r;
    const point = base * 1.64 + r * (.08 + .27 * random(i + 3));
    const tip = lerp(floor, r * (.25 - random(i) * 1.25), rise);
    const width = r * (.12 + random(i + .17) * .17);
    const split = .43 + random(i + .8) * .32;
    const chip = lerp(base, point, split);
    const edge = lerp(floor, tip, split);
    poly([base, floor, point, tip, chip + width * .74, edge,
      chip + width * .25, edge + width * .48, base + width, floor], '#a9efffc2', '#e5ffff', 1.7 * unit);
    poly([base, floor, point, tip, chip - width * .43, edge - width * .38, base - width * .64, floor], '#183b6dcd');
    poly([base, floor, chip + width * .08, edge, base + width, floor], '#276ca49c');
    poly([chip + width * .09, edge, chip + width * .74, edge, chip + width * .25, edge + width * .48], paper);
    line(point, tip, point + width * .18, tip + width, paper, unit * 1.6);
  }
  ctx.restore();
  splinters(ink, x, y, r * 1.7, t, '#d9ffff', -1.31, 2.34);
}

function lens(ink, frame, x, y, r, t) {
  const {ctx, circle, line, unit, flare} = ink;
  const size = r * (1.31 - .57 * smooth(t, -.18, .21));
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, size, 0, 2 * PI);
  ctx.clip();
  paint(ctx, frame, [x-size, y-size, x+size, y+size], [x, y], 1.26, true);
  ctx.restore();
  circle(x, y, size, black, unit * 12);
  circle(x, y, size, blood, unit * 2.4);
  for (let i = 0; i < 4; i++) {
    const a = i * PI * .5;
    line(x + size * .2 * cos(a), y + size * .2 * sin(a),
      x + size * 1.18 * cos(a), y + size * 1.18 * sin(a), '#290816', unit * 3);
  }
  flare(x, y, size * .48, blood, .79);
}

function clock(ink, x, y, r, t, color, code) {
  const {ctx, unit, line, circle, poly} = ink;
  const reversed = code === 'time_lapse';
  const teeth = code === 'rearm' ? 18 : 60;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((reversed ? -1 : 1) * PI * out(t * 1.6) - .22);
  circle(0, 0, r, black, unit * 8.2);
  circle(0, 0, r, color, unit * 2.1);
  circle(0, 0, r * .8, color + '88', unit);
  for (let i = 0; i < teeth; i++) {
    ctx.rotate(2 * PI / teeth);
    if (teeth === 18) poly([-.06*r, -r, -.04*r, -1.1*r, .06*r, -1.1*r, .08*r, -r], color);
    else line(0, -r * .98, 0, -r * (i % 5 ? .93 : .81), i % 5 ? paper : color, unit * (i % 5 ? 1.5 : 4));
  }
  if (teeth === 60) {
    poly([0,-r * .87, -4 * unit, r * .13, 4 * unit, r * .13], paper);
    ctx.rotate(t * (reversed ? -4 : 3) + .65);
    poly([0,-r * .57, -6 * unit, r * .1, 6 * unit, r * .1], color);
  }
  ctx.restore();
}

function voidWell(ink, x, y, r, t, color) {
  const {ctx, poly, circle, unit, flare} = ink;
  ctx.save();
  ctx.translate(x, y);
  const size = r * (.18 + .78 * env(t, -.16, .1, .17, .61));
  flare(0, 0, size * 2.33, color, .97);
  for (let i = 0; i < 24; i++) {
    const a = i * .262 + t * 2;
    const b = a + .69;
    const f = r * (1.13 + random(i)) * (1 - smooth(t, .01, .59));
    poly([size * cos(b), size * sin(b), f * cos(a), f * sin(a),
      f * .81 * cos(a + .27), f * .81 * sin(a + .27)], i % 4 ? black : color);
  }
  circle(0, 0, size * .5, black, size);
  circle(0, 0, size, paper, unit * 2);
  ctx.restore();
}

// One insert per action. A delayed effect gets its own panel only when the
// engine actually releases it. A blocked cast never gets a hit illustration.
function signature(ink, images, units, move, track, p) {
  const {ctx, W, H, poly, flare, unit, line, circle} = ink;
  const {code, side} = track;
  const {key, rim} = lights[code];
  const actor = units.find(u => u.side === side);
  const target = units.find(u => u.side !== side);
  const dragon = transformed(move.event.before[side]) && images.has('elder_dragon');
  const face = pose => plate(images, dragon ? 'elder_dragon' : actor.code, pose);
  const r = min(H * .35, W * .196);
  const x = W * .718, y = H * .485;
  const from = W * .276;
  const t = max(0, p);
  const k = out(t * 3.36);
  const q = env(p, -.145, .022, .25, .73);
  if (q < .01) return;
  ctx.save();
  if (side === 'right') {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  ctx.globalAlpha = q;
  switch (code) {
    case 'laguna_blade':
      proof(ink, q, '#fa9e83');
      brush(ink, W * .335, H * .564, -.114, W * .8, r * .24, '#620612', 11);
      brush(ink, W * .3, H * .585, -.124, W * .81, r * .167, blood, 23);
      splinters(ink, x, y, r * 1.41, t, '#ef2715', -.13, 4.17);
      break;
    case 'omnislash':
      for (let i = 0; i < 3; i++) {
        const f = env(p - i * .13, -.06, .03, .22, .44);
        const a = [-.17, .08, -.13][i];
        strip(ink, face([GAZE, STRIKE, GUARD][i]), from + W * .11 * (f-1),
          H * (.3 + .195 * i), W * .6, H * .21, a, f, key);
      }
      break;
    case 'coup':
      proof(ink, q, '#7d7092');
      strip(ink, face(GAZE), from, H * .365, W * .66, H * .27, -.15, q, blood);
      brush(ink, W * .413, H * .34, .18, W * .63, unit * 9, blood, 7);
      break;
    case 'walrus_punch':
      iceBreak(ink, x, y, r, t);
      break;
    case 'assassinate':
      if (t <= .25) lens(ink, plate(images, target.code, GAZE), x, y, r, p);
      if (t > .05) splinters(ink, x, y, r * 1.38, t, paper, 0, 2 * PI);
      break;
    case 'mana_void':
      voidWell(ink, x, y, r, p, key);
      break;
    case 'time_lapse':
    case 'rearm':
    case 'borrowed_time':
      clock(ink, from, y, r * (1.32 - .31 * k), t, key, code);
      break;
    case 'culling_blade':
    case 'doom':
      if (code === 'culling_blade') proof(ink, .82 * q, '#f99362');
      for (let j = -1; j <= 1; j++) {
        const a = code === 'doom' ? j * .42 : .21 + j * .067;
        brush(ink, x + a * H * .51, 0, PI * .5 + a, H * (.55 + .57 * k),
          unit * (j === 0 ? 36 : 12), j === 0 ? '#650822' : black, j);
      }
      splinters(ink, x, y, r * 1.6, t, blood, 1.57, 3.8);
      break;
    case 'spell_steal':
      strip(ink, plate(images, target.code, GAZE), lerp(x, from, k), H * .36, W * .44, H * .21, -.08, q, key);
      break;
    case 'sunder':
    case 'life_drain':
      for (const dir of [-1,1]) {
        const c = dir === 1 ? rim : key;
        const a = dir * r * .78 * sin(PI * k);
        const u = W * .5 + dir * (x - W * .5) * (2 * k - 1);
        brush(ink, u, y + a, .19 * dir, dir * r * .48, unit * 14, c, 18);
        flare(u, y + a, r * .58, c, .8);
      }
      break;
    case 'psionic_trap':
    case 'dream_coil':
    case 'pulse_nova':
    case 'bad_juju': {
      const trap = code === 'dream_coil' || code === 'psionic_trap';
      ctx.translate(trap ? x : from, y);
      for (let j = 0; j < 4; j++) {
        const d = r * (.46 + j * .36) * k;
        ctx.rotate((trap ? -1 : 1) * (p * .5 + j * .21));
        if (code === 'psionic_trap' || code === 'bad_juju') {
          poly([-d,0, 0,d, d,0, 0,-d], null, j % 2 ? key : rim, 3 * unit);
        } else {
          circle(0, 0, d, j % 2 ? key : rim, 4 * unit, j * PI * .5, j * PI * .5 + 4.8);
        }
      }
      break;
    }
    case 'guardian_angel':
    case 'elder_dragon_form':
      for (let i = 0; i < 11; i++) {
        const u = W * (i * .054 + .12 * k);
        const size = r * (.18 + random(i) * .44);
        poly([u,0, u + size * .27,0, u - r * .73, H * (.34 + .64 * k)], key + '77');
      }
      break;
    case 'gods_strength':
    case 'battle_trance':
    case 'boss_ult':
      strip(ink, face(GAZE), W * .375, H * .34, W * .87, H * .39, -.057, q, key);
      for (let i = 0; i < 7; i++) {
        const yy = H * (.478 + random(i) * .13);
        line(0, yy, W * .81, yy - H * .091, rim, unit * (1 + random(i) * 3));
      }
      break;
    case 'rupture':
    case 'remote_mines':
      splinters(ink, x, y, r * 2.2, t, key, -PI * .5, PI * 1.5);
      break;
  }
  ctx.restore();
}

// Hold the heaviest moments with black ink at the edges. The centre stays
// clear for the actual skill and the number, which are drawn afterwards.
export function direct(ink, images, units, move, elapsed, clock, clash) {
  const {ctx, W, H, unit, shade, circle, flare, poly} = ink;
  const {shot, tracks, event, ultimate, stunned} = move;
  if (!shot) return;
  const {fallen, surviving, heavy, critical, blocked, evaded, reversal} = shot;
  const q = env(clock, -.08, .018, .23, .81);
  const focus = fallen || surviving || event.target;
  const x = W * (focus === 'left' ? .268 : .732);
  const y = H * .46;
  const size = min(H * .33, W * .19);
  if (q > 0) {
    ctx.save();
    ctx.globalAlpha = q;
    if (fallen || heavy || critical) {
      if (fallen || critical) proof(ink, q * .95, fallen ? '#dcaba2' : '#ddc9c5');
      const reach = fallen ? .28 : .14;
      const tint = reversal ? '#24e5ad' : '#df211f';
      for (const dir of [-1, 1]) {
        const v = dir === 1 ? 0 : H;
        const marks = ink.jag(0, v + dir * H * .116 * q, W, v + dir * H * .08 * q, 14 * unit, 7 * dir);
        poly([0, v, ...marks, W, v], black);
        for (let i = 0; i < 25; i++) {
          const u = W * i / 24;
          const h = H * reach * q * (.38 + random(i + .41 * dir));
          poly([u, v, u + unit * (2 + 15 * random(i * .37)), v, u + (x - u) * reach * .62, v + h * dir],
            i % 6 ? black : tint);
        }
      }
      if (fallen) splinters(ink, x, y, size * 1.93, max(0, clock), black, .1, PI * 2);
    } else if (blocked) {
      ctx.save();
      ctx.translate(lerp(x, W * .5, .55), y);
      ctx.scale(.38, 1);
      for (let i = 0; i < 4; i++) {
        circle(0, 0, size * (.28 + .23 * i) * q, i % 2 ? '#9ffcff' : paper, unit * 4);
      }
      ctx.restore();
    } else if (evaded) {
      for (let i = 0; i < 7; i++) {
        const u = x + (x > W * .5 ? 1 : -1) * (q - .5) * size;
        brush(ink, u, y + size * (i - 3) * .14, -.19, (W * .5 - x) * random(i),
          unit * (1 + random(i + .4) * 3), '#b6f7ffab', i);
      }
    }
    if (surviving && !fallen) {
      const l = size * .84;
      const path = [x-l,y, x-l*.34,y, x-l*.14,y-l*.24, x,y+l*.23, x+l*.14,y-l*.09, x+l*.32,y, x+l,y];
      poly(path, null, black, 8 * unit, false);
      poly(path, null, '#ffdf89', 3 * unit, false);
      flare(x, y, size, '#ff6237', .74);
    }
    if (shot.close) shade(0, 0, W, H, [[0,'#210310b0'],[.44,'#29081400'],[1,'#240411ad']]);
    ctx.restore();
  }
  if (clash) return;
  // Prefer the distinct passive in a compound action such as a critical
  // basic attack. A planted trap has a seal and no detonation until release.
  const release = tracks.find(t => t.phase === 'release');
  const passive = tracks.find(t => t.phase === 'trigger' && ['coup','battle_trance','boss_ult','rupture'].includes(t.code));
  const cast = !stunned && !blocked && !evaded && ultimate && tracks[0]?.phase === 'cast' && tracks[0];
  const track = release && elapsed < release.time + release.length * .64 ? release : passive || cast;
  if (track && lights[track.code]) signature(ink, images, units, move, track, (elapsed - track.time) / track.length);
}
