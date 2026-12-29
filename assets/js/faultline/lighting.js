const climates = {
  tusk: 'snow', abaddon: 'snow', sven: 'snow',
  juggernaut: 'petals', templar_assassin: 'petals', puck: 'petals', meditation: 'petals',
  pugna: 'wisps', rubick: 'wisps', weaver: 'wisps', phantom_assassin: 'wisps',
  terrorblade: 'wisps', leshrac: 'wisps', anti_mage: 'wisps', dazzle: 'wisps'
};
const glow = {snow: '#c3f4ff', petals: '#ffbcce', wisps: '#88edfd', embers: '#ffbb66'};

export function atmosphere(ink, code, time, x, width, y = 0, height = ink.H) {
  const {ctx, flare, poly, unit} = ink;
  const climate = climates[code] || 'embers';
  const color = glow[climate];
  const falling = climate === 'petals' || climate === 'snow';
  const t = time + code.length;
  const sunX = x + width * (.45 + .36 * Math.sin(t * .24));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  flare(sunX, y + height * (falling ? .12 : .79), Math.min(height, width) * .62, color,
    .097 + .046 * Math.sin(t * .78));
  for (let i = 1; i <= 8; i++) {
    const near = i % 3 === 0;
    const f = (i * .31 + t * (near ? .105 : .053) + i * t * .00063) % 1;
    const turn = t * .94 + i * 2.6;
    const wind = .074 * Math.sin(turn) + f * .27;
    const u = (i * .618 + wind + 1) % 1;
    const px = x + width * u, py = y + height * (falling ? f : 1 - f);
    const r = unit * (near ? 10 : 4) * (.77 + Math.sin(i) * .31);
    ctx.globalAlpha = Math.sin(Math.PI * f) * Math.sin(Math.PI * u) * (near ? .6 : .86);
    if (climate === 'petals') {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(turn + f * 3.2);
      ctx.scale(r, r * (.61 + .34 * Math.cos(turn)));
      poly([-1, 0, -.22, -.47, .86, -.51, 1, -.2, .84, -.05, 1, .13, .53, .52, -.38, .38], color);
      poly([-1, 0, .72, -.13, -.38, .38], '#ffe5bf');
      ctx.restore();
    } else {
      flare(px, py, r * (near ? 2.1 : 2.9), color, near ? .75 : 1);
      const tail = climate === 'embers' ? -1.26 : .55;
      poly([px - r * .32, py, px + r * .19, py + r * tail, px + r * .3, py, px, py - r * .25], color);
    }
  }
  ctx.restore();
}
