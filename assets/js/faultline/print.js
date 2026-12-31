import {GAZE, GUARD, RECOIL, STRIKE, paint, plate} from './art.js';
import {createInk, random} from './ink.js';
import {lights} from './palette.js';
import {paintingCode, panelName, sequence, statusNames, transformed} from './sequence.js';

const paper = '#fff3d9';
const black = '#190f18';
const red = '#b52612';

// Pages are numbered in reading order even when the log opens at the latest
// exchange. A finisher gets more paper than a regular action.
export function composePage(events, units, narrow = false) {
  const W = narrow ? 620 : 1000;
  let y = 0;
  const panels = events.map((event, index) => {
    const move = sequence(event, units);
    const feature = move.shot.fallen || move.ultimate || move.shot.heavy;
    const weight = events.length < 2 ? 2 : feature ? 1.45 : move.stunned ? .82 : 1;
    const height = Math.round((narrow ? 224 : 178) * weight * (events.length === 2 ? 1.22 : 1));
    const top = y;
    y += height + 12;
    const slope = index % 2 ? -1 : 1;
    const polygon = [3, index ? 10 + slope * 9 : 3, W - 3, index ? 10 - slope * 9 : 3,
      W - 3, height - 10 + slope * 9, 3, height - 10 - slope * 9];
    return {top, height, polygon, move};
  });
  return {W, H: y - 12, panels};
}

export function caption(move, units) {
  const {event, shot, actor, target} = move;
  const who = side => panelName(units.find(u => u.side === side));
  const delta = (side, value) => who(side) + '  ' + (value > 0 ? '+' : '') + value + ' HP';
  if (shot.targetChange) return delta(target, shot.targetChange);
  if (shot.actorChange) return delta(actor, shot.actorChange);
  const signal = event.signals?.find(s => statusNames[s.code]);
  if (event.flag) return event.flag;
  if (signal) return who(signal.side) + '  ·  ' + statusNames[signal.code];
  if (event.after[actor].delayed && !event.before[actor].delayed) return 'Trap set';
  for (const side of [actor, target]) {
    const mp = event.after[side].mp - event.before[side].mp;
    if (mp) return who(side) + '  ' + (mp > 0 ? '+' : '') + mp + ' Energy';
  }
  return 'No HP change';
}

function strip(ink, images, units, move, fx) {
  const {W, H, ctx, poly, shade, letter, flare, star, halftone} = ink;
  const {event, actor, target, shot, stunned, charging, tracks, ultimate} = move;
  const hero = side => units.find(u => u.side === side);
  const code = side => transformed(event.before[side]) && images.has('elder_dragon') ? 'elder_dragon' : paintingCode(hero(side));
  const style = lights[tracks[0]?.code] || lights.blunt;
  const cut = actor === 'left' ? .59 : .41;
  const lean = (actor === 'left' ? 1 : -1) * W * .06;
  const seam = [W * cut + lean, -1, W * cut - lean * .26, H * .46,
    W * cut + lean * .24, H * .39, W * cut - lean, H + 1];
  const action = actor === 'left' ? .29 : .71;
  const reaction = actor === 'left' ? .8 : .2;
  if (stunned || charging) {
    paint(ctx, plate(images, code(actor), GAZE), [0, 0, W, H], [W * .52, H * .44], 1, actor === 'right');
    ctx.fillStyle = stunned ? '#47177052' : '#2a164126';
    ctx.fillRect(0, 0, W, H);
  } else {
    for (const side of [actor, target]) {
      const x = side === 'left' ? 0 : W;
      const limit = side === 'left' ? W * cut + Math.abs(lean) : W * cut - Math.abs(lean);
      ctx.save();
      poly([x, 0, ...seam, x, H], black);
      ctx.clip();
      const pose = side === actor ? STRIKE : shot.landed ? RECOIL : shot.evaded ? GAZE : GUARD;
      const focus = side === actor ? action : reaction;
      paint(ctx, plate(images, code(side), pose), [Math.min(x, limit), 0, Math.max(x, limit), H],
        [W * focus, H * .39], side === target && shot.fallen === side ? 1.22 : 1.025, side === 'right');
      ctx.restore();
    }
    poly(seam, null, black, 13, false);
    poly(seam, null, paper, 6, false);
    ink.screen();
    flare(W * cut, H * .46, H * .54, style.key, .9);
    star(W * cut, H * .46, W * .107, H * .06, paper);
    ink.over();
  }
  halftone([0, 0, W * .22, 0, 0, H], .62);
  halftone([W, 0, W * .74, H, W, H], .72);
  ink.inkRays(W * cut, H * .45, event.number * .13, ultimate ? .76 : .35);
  if (fx?.draw(move, move.contact + move.recovery * .09, Math.round(W * 1.6), Math.round(H * 1.6), true)) {
    ctx.drawImage(fx.canvas, 0, 0, W, H);
  }
  shade(0, H * .44, W, H * .56, [[0, '#0b061000'], [1, '#0c0515f3']]);
  const size = W < 800 ? 36 : 33;
  const tag = 'TURN ' + String(event.number).padStart(2, '0');
  const title = stunned ? 'Stunned' : event.skill;
  const stamp = (x, y, width, color) => {
    poly([x - 10, y + 5, x + width - 14, y - 3, x + width, y + 4, x + width - 14, y + 7,
      x + width - 6, y + 8, x + width - 22, y + size, x + width - 4, y + size - 1,
      x + width - 24, y + size + 4, x, y + size + 9], color);
  };
  stamp(0, 12, 136, red);
  letter(tag, 12, 12 + size * .61, 101, size * .86, paper, paper, -.03, 'left', .045);
  const name = panelName(hero(actor));
  letter(name.toUpperCase(), 136, 12 + size * .62, W * .55, size * .89, paper, paper, -.02, 'left');
  const label = caption(move, units).toUpperCase();
  const width = Math.min(W * .39, 58 + label.length * size * .41);
  stamp(W - width, H - size - 22, width + 28, shot.actorChange > 0 && !shot.targetChange ? '#13554b' : red);
  letter(label, W - 16, H - size * .49 - 18, width - 36, size, paper, paper, -.018, 'right', .06);
  const type = Math.min(ultimate || shot.fallen ? 78 : 58, H * .32);
  letter(title.toUpperCase(), 18, H - type * .63 - 12, W - width - 48, type, '#fffbee', '#ffdd96', -.025, 'left');
}

// Render once at print resolution. The same art is used for the resting
// page, the background of a moving panel and the local PNG export.
export function printPage(ctx, page, images, units, fx) {
  const {W, H, panels} = page;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  for (const {top, height, polygon, move} of panels) {
    const ink = createInk(ctx, W, height);
    ctx.save();
    ctx.translate(0, top);
    ctx.save();
    ink.poly(polygon, black);
    ctx.clip();
    strip(ink, images, units, move, fx);
    ctx.restore();
    ink.poly(polygon, null, black, 5);
    for (let i = 0; i < 16; i++) {
      const x = random(i + top) * W;
      const y = polygon[1] + (polygon[3] - polygon[1]) * x / W;
      ink.line(x, y, Math.min(W, x + 82 * random(i)), y - random(i + 1) * 4, black, 1.3);
    }
    ctx.restore();
  }
}
