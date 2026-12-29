import {env, out, smooth, span} from './ink.js';
import {plate, paint, GUARD, STRIKE, RECOIL, GAZE} from './art.js';
import {statusNames, transformed} from './sequence.js';
import {controlMarks, drawTrack, seal} from './effects.js';
import {atmosphere, contactPose, lightPanel} from './lighting.js';
import {lights} from './palette.js';
import {presence, meet, weather} from './presence.js';
import {condition, fracture, recoveryLight} from './imprints.js';
import {direct} from './cinema.js';
import {foregroundDetail, frameBoss, overreach} from './depth.js';

const {sin, cos, min, max, abs} = Math;
const warm = '#ffb55b';
const cold = '#83daff';
const empty = {};
const leftSide = side => side === 'left';

function skillTitle(name) {
  const words = name.split(' + ')[0].toUpperCase().replace(/[^A-Z! ]/g, '').trim().split(' ');
  if (words.length < 2) return ['', words[0]];
  const middle = Math.ceil(words.length / 2);
  return [words.slice(0, middle).join(' '), words.slice(middle).join(' ')];
}

// Two torn paper edges run along the eye line. The artwork is clipped to
// the moving strip. The lettering stays readable when the actor is reversed.
function inset(ink, frame, name, left, q, ultimate, style) {
  if (!frame || q <= 0 || q >= 1) return;
  const {ctx, W, H, slim, unit, poly, jag, shade, inkRays, halftone, flare, star, dust, letter, edgeMark, inkSides} = ink;
  const progress = out(q / .22), leave = smooth(q, .78, 1);
  const dir = left ? 1 : -1;
  const tint = style?.key || (left ? warm : cold);
  const tilt = dir * (style ? .105 * sin(style.cut) - .046 : -.082) * min(W, 2.16 * H);
  const h = H * (slim ? .44 : ultimate ? .63 : .53);
  const cy = H * .465;
  const lineY = x => cy + tilt * (x / W - .5);
  const x1 = -W * .16, x2 = W * 1.16;
  const upper = jag(x1, lineY(x1) - h / 2, x2, lineY(x2) - h / 2, unit * 9, 62);
  const lower = jag(x2, lineY(x2) + h / 2, x1, lineY(x1) + h / 2, unit * 7, 2);
  ctx.save();
  ctx.fillStyle = 'rgba(2,5,14,' + .69 * progress * (1 - leave) + ')';
  ctx.fillRect(0, 0, W, H);
  inkRays(W * (left ? .67 : .36), cy, q, .42 * progress * (1 - leave), .75);
  const lead = W * (progress * 1.47 - .224), trail = W * (leave * 1.47 - .224);
  const v = u => left ? u : W - u;
  const sides = [trail, lead].map(x => [v(x + W * .102), v(x - W * .109)]);
  ctx.save();
  poly([sides[0][0], 0, sides[1][0], 0, sides[1][1], H, sides[0][1], H]);
  ctx.clip();
  ctx.save();
  poly([...upper, ...lower], '#110c19');
  ctx.clip();
  // Face the skill lettering across the page.
  const edge = v(W * .19);
  const eye = paint(ctx, frame,
    [min(edge, v(W)), cy - .56 * h - abs(tilt) / 2, max(edge, v(W)), cy + .56 * h + abs(tilt) / 2],
    [v(W * (.699 + .06 * (1 - progress) - .035 * q)), cy], 1.09 + q * .13, left);
  if (left) {
    shade(0, 0, W * .612, H, [[0, '#170d18'], [.34, '#220b14f6'], [.75, '#4d191c83'], [1, '#6d1e1400']], true);
  } else {
    shade(W * .388, 0, W * .612, H, [[0, '#05234100'], [.25, '#18193288'], [.66, '#0d1324f8'], [1, '#0b0b1a']], true);
  }
  halftone([v(0), 0, v(W * .51), 0, v(W * .29), H, v(0), H], .82);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const take = env(q, .15, .33, .6, .81);
  flare(v(W * (.41 + q * .47)), cy + h * .24, .85 * h, tint, .53 * take);
  flare(eye.x, eye.y, (35 + take * 23) * unit, tint, .59 * take);
  star(eye.x, eye.y, (32 + 55 * take) * unit, 7 * unit * take, '#fff7cb');
  ctx.restore();
  dust(q, left, .51);
  ctx.restore();
  edgeMark(upper, lower, q, left, h, tint);
  ctx.restore();
  if (progress < 1 || leave > 0) {
    ctx.save();
    poly([...upper, ...lower]);
    ctx.clip();
    inkSides(sides, left, leave || progress);
    ctx.restore();
  }
  const visible = env(q, .06, .21, .78, .94);
  if (visible > .01) {
    const [a, b] = skillTitle(name);
    const x = v(W * .232), m = min(h * .39, W * .103);
    ctx.globalAlpha = visible;
    ctx.translate(x + dir * W * ((visible - 1) * .082 + .015 * q), lineY(x));
    ctx.rotate(-.064 * dir);
    if (a) letter(a, -.034 * m, -.47 * m, W * .398, m, '#fff9ed', '#ffeac7', -.036);
    letter(b, .05 * m, a ? m * .423 : 0, W * .406, m * 1.17, '#fff7ce', style?.rim || tint, -.042);
    const y = a ? m : .61 * m;
    poly([-m * 1.61, y, m * 1.51, y - .16 * m, .25 * m, y + .035 * m], tint);
  }
  ctx.restore();
}

// The old fighter keeps their panel. The new fighter's eyes cut in on
// their own side of the tear, then open out to the resting illustration.
function arrival(ink, gaze, left, q) {
  const {W, H, ctx, unit, jag, edgeMark, poly, flare, star, halftone} = ink;
  const u = x => left ? W * x : W * (1 - x);
  const enter = out(q / .32), leave = smooth(q, .54, 1);
  const y = .43 * H, h = H * (.04 + .128 * enter + .44 * leave);
  const upper = jag(u(0), y - h + .073 * H, u(.63), y - h - .064 * H, 8 * unit, 39);
  const lower = jag(u(.63), y + h - .028 * H, u(0), y + h + .036 * H, 12 * unit, 11);
  ctx.save();
  ctx.fillStyle = 'rgba(6,7,19,' + .76 * (1 - leave) + ')';
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1 - smooth(q, .6, .76);
  ctx.save();
  poly([...upper, ...lower], '#100b1c');
  ctx.clip();
  const eye = paint(ctx, gaze, [u(left ? 0 : .63), y - .31 * H, u(left ? .63 : 0), y + .34 * H],
    [u(.17 + .104 * enter + .038 * q), y], 1.28 - .26 * q, !left);
  halftone([u(0), 0, u(.29), 0, u(.09), H, u(0), H], .62 * (1 - leave));
  const light = env(q, .1, .34, .4, .63);
  flare(eye.x, eye.y, H * .19, left ? warm : cold, light);
  star(eye.x, eye.y, H * .23 * light, H * .019 * light, '#fff4d3');
  ctx.restore();
  edgeMark(upper, lower, q, left, h);
  ctx.restore();
}

function fighter(ink, images, unit, side, edge, path, move, time, prep, p, rush, scale, style, view) {
  const {ctx, W, H, slim, poly, shade, halftone, dust, flare} = ink;
  const {event, actor, stunned, charging} = move || empty;
  const left = leftSide(side), dir = left ? 1 : -1;
  const self = side === actor;
  const before = event?.before[side] || unit;
  const after = event?.after[side] || unit;
  const current = p >= 0 ? after : before;
  const dead = current.hp <= 0;
  const dragon = transformed(current) || (self && event.code === 'elder_dragon_form' && p >= 0 && !stunned);
  const code = dragon && images.has('elder_dragon') ? 'elder_dragon' : unit.code;
  const dodge = event && !self && ['Evaded', 'Miss'].includes(event.flag) && event.damage === 0;
  const phase = event?.cues?.some(c => c.side === side && c.code === 'phase_shift');
  const attack = self && !stunned && !charging;
  const recoil = before.hp > after.hp && !dodge && !phase;
  const impact = env(p, -.014, .035, .145, .68);
  const braced = self ? sin(prep * Math.PI) : 0;
  const strike = attack && prep >= .74 && p < .69;
  const hit = !strike && recoil && p >= 0 && p < .84;
  const pose = hit || dead ? RECOIL : strike ? STRIKE : GUARD;
  const tex = plate(images, code, pose);
  const x0 = left ? 0 : edge - W * .093, x1 = left ? edge + W * .093 : W;
  const camera = (slim ? .54 : 1) * (unit.code === 'boss' ? 1.28 : 1);
  const base = .263 + .009 * sin(time * .66 + dir) - .025 * braced;
  const offset = (attack ? .066 * rush : dodge || phase ? -.112 * impact : recoil ? -.051 * impact : 0);
  const boss = !left && code === 'boss';
  const reach = boss && pose === GUARD ? slim ? .012 : .059 : 0;
  const fx = (left ? base + offset : 1 - base - offset) + view.shift * .008 - reach;
  const lift = style?.motion === 'lift', slam = style?.motion === 'slam';
  const kick = lift ? -.17 : slam ? .096 : -.036;
  const fy = .409 + .01 * cos(time * .83 + dir) + (hit ? kick * impact :
    attack && lift ? .07 * braced - .064 * rush : attack && slam ? -.065 * braced : 0);
  const zoom = scale * (1.1 + reach + camera * (.082 * braced + .108 * rush + .078 * impact));
  ctx.save();
  poly([left ? 0 : W, 0, ...path, left ? 0 : W, H]);
  ctx.clip();
  if (dead && p > .35) ctx.filter = 'grayscale(.92) brightness(.58)';
  if (phase || dodge) ctx.globalAlpha = 1 - impact * .61;
  const bounds = [x0 - 2, -2, x1 + 2, H + 2];
  const focus = [W * fx, H * fy];
  if (boss) frameBoss(ink, pose, tex, bounds, focus, edge, zoom);
  const redraw = () => paint(ctx, tex, bounds, focus, zoom, !left);
  const eye = redraw();
  if (boss && pose === STRIKE && eye.height < H) {
    const end = eye.originY + eye.height;
    shade(x0, eye.originY, W, 22 * ink.unit, [[0, '#0e0a16'], [1, '#0e0a1600']]);
    shade(x0, end - 22 * ink.unit, W, 22 * ink.unit, [[0, '#0e0a1600'], [1, '#0e0a16']]);
  }
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  if (phase || dodge) {
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = impact * .35;
    paint(ctx, tex, [x0, 0, x1, H], [W * (fx + dir * .11 * impact), H * fy], zoom + .12, !left);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  if (pose === GUARD && !current.statuses?.stunned && !phase && !dodge) {
    foregroundDetail(ink, tex, code, eye, time, view.shift);
  }
  const seamColor = style && rush > .1 ? style.key : left ? '#ff7015' : '#37b8ff';
  if (style && (self || hit)) lightPanel(ink, eye, redraw, move, self, hit, prep, p);
  if (!dead) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    flare(edge, .61 * H, .33 * H, seamColor, .45 + .22 * rush);
    if (hit) flare((left ? .31 : .69) * W, H * .49, H * .47, style?.rim || '#ffdc9e', .54 * impact);
    ctx.restore();
  }
  const accent = left ? 0 : W;
  halftone([accent, H * .46, accent + dir * W * .32, H, accent, H], .65);
  shade(x0, 0, x1 - x0, H, [[0, '#06081869'], [.23, '#060b1800'], [.61, '#070d1700'], [1, '#090c18d8']]);
  dust(time + (left ? 0 : .62), left, dead ? .12 : .58);
  if (!dead) {
    if (pose === GUARD && !current.statuses?.stunned) {
      presence(ink, code, eye, time, view.intent?.side === side ? view.intent : null);
    }
    const gust = style && (self || hit) && !move.basic && move.tracks[0].phase === 'cast'
      ? {style, self, dir: self ? dir : -dir, prep, p} : null;
    atmosphere(ink, code, time, x0, x1 - x0, 0, H, gust);
    if (!view.winner) {
      condition(ink, current, eye, left, time);
      controlMarks(ink, current.statuses, left, time);
    }
  }
  if (before.delayed && !(p >= 0 && !after.delayed) &&
    !event?.cues?.some(cue => cue.side === side && cue.phase === 'release')) {
    seal(ink, before.delayed, (left ? .41 : .59) * W, H * .68, time);
  }
  if (!move && view.entering?.includes(side)) arrival(ink, plate(images, code, GAZE), left, view.age);
  ctx.restore();
  if (boss && pose !== RECOIL && !current.statuses?.stunned && !view.entering?.includes(side) &&
      !phase && !dodge) return {pose, frame: tex, eye};
}

// The winning page keeps the same moving tear as the duel. The light,
// mountains and flecks behind the score end exactly at that edge.
function victorySky(ink, images, path, time, view) {
  const {ctx, W, H, poly, shade, flare, halftone, dust, inkRays} = ink;
  const sky = images.get(view.vista || 'ascent');
  const x = W * .76, y = H * .32;
  ctx.save();
  poly([W, 0, ...path, W, H]);
  ctx.clip();
  if (sky) {
    paint(ctx, {
      image: sky, sx: 0, sy: 0, sw: sky.naturalWidth, sh: view.vista ? sky.naturalHeight : Math.floor(sky.naturalHeight / 2) - 3,
      x: .63, y: .4, left: false
    }, [W * .4, 0, W, H], [x, y], 1.04 + .012 * sin(time * .33));
  }
  shade(W * .4, 0, W * .6, H, [[0, '#100e239c'], [.3, '#28163186'], [.68, '#100e20d6'], [1, '#060a16ef']]);
  flare(x, y, H * .6, '#ff9335', .33 + .045 * cos(time * 1.2));
  inkRays(x, y, time * .07, .15, .73);
  halftone([W, H * .64, W * .72, H, W, H], .44);
  dust(time * .68, true, 1.18);
  ctx.restore();
}

function result(ink, event, side, p) {
  if (p < .035 || p >= 1 || event.preview) return;
  const {ctx, W, H, letter} = ink;
  const left = leftSide(side);
  const change = Math.round(event.after[side].hp - event.before[side].hp);
  const flags = (event.signals || []).filter(s => s.side === side).map(s => statusNames[s.code]);
  const self = side === event.actor;
  const owner = ['Stunned', 'Charging', 'Miss'].includes(event.flag);
  if (event.flag && self === owner && !flags.includes(event.flag)) flags.push(event.flag);
  if (!change && !flags.length) return;
  const bounce = out(span(p, .035, .21));
  const opacity = env(p, .035, .11, .78, 1);
  const color = change > 0 ? '#64ffa9' : '#ff8648';
  const size = min(H * .21, W * .101) * (.63 + .37 * bounce + .12 * sin(bounce * Math.PI));
  const x = W * (left ? .24 : .76);
  const y = H * (.66 + .118 * (1 - bounce) - .09 * p);
  const tilt = left ? -.084 : .052;
  ctx.save();
  ctx.globalAlpha = opacity;
  if (change) letter((change > 0 ? '+' : '-') + abs(change), x, y, W * .37, size, '#fffbea', color, tilt);
  if (flags.length) {
    const label = flags.filter(Boolean).slice(0, 2).join('  ').toUpperCase();
    letter(label, x, y + (change ? .68 * size : 0), W * .389, size * (change ? .394 : .63),
      '#fffdec', flags.includes('Evaded') ? cold : warm, tilt * .9);
  }
  ctx.restore();
}

export function duel(ink, images, units, time, move, elapsed = 0, victory = false, view = {shift: 0}) {
  const {ctx, W, H, unit, slim, inkRays, crackPoints, fault, shade} = ink;
  const [left, right] = units;
  const {actor, contact, recovery, event, cutIn, lead, ultimate, clash, stunned} = move || empty;
  const dir = actor === 'left' ? 1 : -1;
  const style = move && !stunned && lights[move.tracks[0]?.code];
  const hit = event && move.tracks[0]?.phase === 'cast' &&
    event.after[event.target].hp < event.before[event.target].hp;
  const clock = move ? (elapsed - contact) / recovery : 1;
  const p = contactPose(clock, hit, ultimate);
  const prep = move ? span(elapsed, lead, contact) : 0;
  const rush = move && !stunned ? smooth(prep, .66, 1) * (1 - smooth(p, .22, .89)) : 0;
  const shock = hit ? env(p, -.012, .012, .055, .35) : 0;
  const strength = ultimate || move?.shot.fallen || move?.shot.heavy ? 1 : .54;
  const edge = W * (.502 + .008 * sin(time * .67) + (rush * .116 + .035 * sin(prep * Math.PI)) * dir);
  const path = crackPoints(edge, .144 - (.064 + .062 * sin(style?.cut || 0)) * rush);
  ctx.save();
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, W, H);
  if (shock > 0) {
    const zoom = 1 + .039 * strength * shock;
    const tilt = style?.motion === 'lift' ? -9 : style?.motion === 'slam' ? 8 : 0;
    ctx.translate(W * (1 - zoom) / 2 + sin(p * 36) * shock * 5 * unit,
      H * (1 - zoom) / 2 + (cos(p * 44) * 3 + tilt) * shock * unit);
    ctx.scale(zoom, zoom);
  }
  const focus = 1 + shock * .09 * strength;
  const showVictory = victory && !move;
  const hero = showVictory ? {...left, statuses: null, delayed: null} : left;
  fighter(ink, images, hero, 'left', edge, path, move, time, prep, p, rush, focus, style,
    showVictory ? {...view, winner: true} : view);
  let hand;
  if (showVictory) victorySky(ink, images, path, time, view);
  else hand = fighter(ink, images, right, 'right', edge, path, move, time, prep, p, rush, focus, style, view);
  if (view.tier != null) weather(ink, view.tier, time, (1 - rush) * (showVictory ? 1 : .72));
  fracture(ink, path, view.marks, time);
  fault(path, time, rush, rush > .12 ? style : view.intent?.style);
  if (!showVictory && !move && left.hp > 0 && right.hp > 0) {
    meet(ink, left.code, right.code, path, time, view.intent);
  }
  if (hand) overreach(ink, hand, path, p, move?.shot.landed);
  const showClash = clash && images.has('clash') && !slim;
  if (showClash && p >= 0 && p < .59) {
    const blade = event.code === 'laguna_blade';
    const frame = plate(images, 'clash', blade ? 0 : 1);
    ctx.save();
    ctx.globalAlpha = 1 - smooth(p, .46, .59);
    const center = H * .46;
    const size = H * .395;
    const top = ink.jag(0, center - size + H * .04, W, center - size - H * .03, unit * 8, 6);
    const bottom = ink.jag(W, center + size - H * .03, 0, center + size + H * .04, unit * 8, 17);
    ctx.save();
    ink.poly([...top, ...bottom], '#0c0910');
    ctx.clip();
    paint(ctx, frame, [0, -1, W, H + 1], [W * .5, H * .47], 1.04 + .052 * (1 - out(p * 2)), leftSide(actor) !== blade);
    ctx.restore();
    ink.edgeMark(top, bottom, p * 2, leftSide(actor), H, style?.key);
    ctx.restore();
  }
  if (move) {
    direct(ink, images, units, move, elapsed, clock, showClash);
    inkRays(W * (actor === 'left' ? .67 : .33), H * .47, elapsed / 900, rush * strength * .69, .91);
    for (const track of move.tracks) drawTrack(ink, track, elapsed, move);
    recoveryLight(ink, move, clock);
    if (cutIn) {
      const hero = leftSide(actor) ? left : right;
      const code = transformed(event.before[actor]) && images.has('elder_dragon') ? 'elder_dragon' : hero.code;
      inset(ink, plate(images, code, GAZE), event.skill, leftSide(actor), span(prep, .05, .795), ultimate, style);
    }
    if (shock > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = shock * .103 * strength;
      ctx.fillStyle = style?.rim || '#fff1c8';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    result(ink, event, 'left', clock);
    result(ink, event, 'right', clock);
  }
  shade(0, H * .89, W, H * .11, [[0, '#080d1900'], [1, '#080c18ca']]);
  ctx.restore();
}
