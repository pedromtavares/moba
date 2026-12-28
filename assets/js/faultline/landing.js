import {env, random} from './ink.js';

const {sin, cos, max} = Math;

// Coordinates of the paintings in screen pixels after object-fit:cover.
function canvasArt(ink, height, position, width = 1672, artHeight = 941) {
  const scale = max(ink.W / width, height / artHeight);
  ink.ctx.translate((ink.W - width * scale) * position, (height - artHeight * scale) / 2);
  ink.ctx.scale(scale, scale);
}

function leaves({ctx, poly, W, H}, t, count) {
  for (let i = 0; i < count; i++) {
    const depth = .33 + random(i + 1) * .86;
    const s = t * depth, f = (random(i + 62) + .052 * s) % 1;
    ctx.save();
    ctx.translate((1 - (random(i + 33) + s * .024) % 1) * (W + 90) - 45 + 25 * sin(s + i), f * (H + 100) - 50);
    ctx.rotate(s * .77 + i);
    ctx.scale(depth * (.18 + .82 * cos(s * 1.43 + i)), depth);
    ctx.globalAlpha = .83 * env(f,0,.14,.83,1);
    poly([-9,5,-5,-1,-7,-4,-1,-4,2,-10,4,-6,9,-7,6,-1,8,2,-2,3,-10,7], i % 2 ? '#cb3014' : '#ff7423');
    poly([-9,5,2,-5,0,0], '#ffbf6b');
    ctx.restore();
  }
}

export function inkPoster(ink, t) {
  const {ctx, W, H, flare, star, line} = ink;
  const portrait = W < H;
  const height = portrait ? H * .68 : H;
  ctx.save();
  canvasArt(ink, height, portrait ? .84 : .5);
  ctx.globalCompositeOperation = 'screen';
  const glint = .5 + .5 * cos(t * 1.74);
  for (const [x,y] of [[1198,274], [1286,295]]) {
    flare(x, y, 29 + 8 * glint, '#ff4315', .38 + glint * .39);
    star(x, y, glint * 17, 3, '#ffe49f');
  }
  const q = (t * .137 + .12) % 1;
  ctx.globalAlpha = env(q, 0, .15, .55, .78);
  const x = 1118 - q * 1410, y = 892 - x * .095;
  line(x, y, x+166, y-16, '#fffbd6', 2);
  flare(x, y, 88, '#ff3212');
  star(x, y, 70, 29, '#fffbe2');
  ctx.restore();
  leaves(ink,t,17);
}
