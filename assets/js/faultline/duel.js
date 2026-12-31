import {plate, paint, GUARD, STRIKE, GAZE, RECOIL} from './art.js';
import {paintingCode, transformed} from './sequence.js';
import {condition, fracture} from './imprints.js';
import {frameBoss, overreach} from './depth.js';

// Repaint only on a pose change. The transparent ink layer animates independently.
export function duel(ink, images, units, {victory, vista, marks, intent, move, beat} = {}) {
  const {ctx, W, H, slim, crackPoints, fault, shade, flare, halftone, poly} = ink;
  const edge = W * .502;
  const path = crackPoints(edge, .144);
  ctx.save();
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, W, H);
  let hand;
  for (const unit of units) {
    const left = unit.side === 'left', dir = left ? 1 : -1;
    const accent = left ? 0 : W;
    ctx.save();
    poly([accent, 0, ...path, accent, H]);
    ctx.clip();
    if (victory && !left) {
      const sky = images.get(vista || 'ascent');
      const x = W * .76, y = H * .32;
      if (sky) paint(ctx, {
        image: sky, sx: 0, sy: 0, sw: sky.naturalWidth, sh: vista ? sky.naturalHeight : Math.floor(sky.naturalHeight / 2) - 3,
        x: .63, y: .4, left: false
      }, [W * .4, 0, W, H], [x, y], 1.04);
      shade(W * .4, 0, W * .6, H, [[0, '#100e239c'], [.3, '#28163186'], [.68, '#100e20d6'], [1, '#060a16ef']]);
      flare(x, y, H * .6, '#ff9335', .33);
      halftone([W, H * .64, W * .72, H, W, H], .44);
    } else {
      const code = transformed(unit) && images.has('elder_dragon') ? 'elder_dragon' : paintingCode(unit);
      const dead = unit.hp <= 0;
      const acting = move && move.actor === unit.side && !move.stunned;
      const close = acting && !move.charging && move.ultimate && beat === 'windup';
      const strike = acting && !move.charging && !close;
      const hit = beat === 'hit' && move.shot.landed && move.target === unit.side;
      const pose = dead || hit ? RECOIL : close ? GAZE : strike ? STRIKE : GUARD;
      const frame = plate(images, code, pose);
      const boss = !left && code === 'boss' && !dead;
      const reach = boss ? slim ? .012 : .059 : 0;
      const bounds = [left ? -2 : edge - W*.093 - 2, -2, left ? edge + W*.093 + 2 : W + 2, H + 2];
      const shift = strike ? (beat === 'swing' ? .085 : .042) : hit ? -.05 : 0;
      const focus = [W * ((left ? .27 : .73) + dir * shift - reach), H * .41];
      const zoom = close ? 1.52 : 1.1 + reach + (strike || hit ? .12 : 0);
      if (boss) frameBoss(ink, frame, bounds, focus, edge, zoom);
      if (dead) ctx.filter = 'grayscale(.92) brightness(.58)';
      const eye = paint(ctx, frame, bounds, focus, zoom, !left);
      ctx.filter = 'none';
      if (boss && !unit.statuses?.stunned) hand = {frame, eye};
      halftone([accent, H * .46, accent + dir * W * .32, H, accent, H], .65);
      shade(bounds[0], 0, bounds[2]-bounds[0], H, [[0, '#06081869'], [.23, '#060b1800'], [.61, '#070d1700'], [1, '#090c18d8']]);
      if (!dead && !victory) condition(ink, unit, eye, left, 0);
    }
    ctx.restore();
  }
  fracture(ink, path, marks, 0);
  fault(path, 0, 0, intent?.style);
  if (hand) overreach(ink, hand, path);
  ctx.restore();
}
