import {env, lerp, smooth} from './ink.js';
import {lights} from './palette.js';

// Hold the printed contact pose for a beat, then catch up inside the same
// recovery. The original event clock still drives HP, audio and other cues.
export function contactPose(p, landed, ultimate) {
  if (!landed || p < 0 || p >= 1) return p;
  const hold = ultimate ? .13 : .083;
  return p < hold ? .048 : lerp(.048, 1, (p - hold) / (1 - hold));
}

// Offset a few actual strips of the illustration. They move independently
// from the lit page and meet again as the energy dissipates.
function fragments(ink, eye, redraw, style, side, p, code) {
  const {ctx, W, H, poly, unit} = ink;
  const {motion, key, rim, cut} = style;
  const echo = motion === 'echo';
  const multi = code === 'omnislash' || code === 'fury_swipes';
  const reach = Math.max(W * .55, H);
  const height = Math.min(H, W * .63);
  for (let i = 0; i < (multi ? 4 : echo ? 3 : 2); i++) {
    const q = p - i * (multi ? .073 : .048);
    const opacity = env(q, -.02, .05, .12, echo ? .83 : .51);
    if (opacity < .01) continue;
    const angle = (code === 'omnislash' ? [-.71, .88, -.24, 1.79][i] : cut) * side;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const offset = (i - 1) * height * .18;
    const x = eye.x - offset * dy, y = eye.y + offset * dx;
    const band = height * (echo ? .092 : .067) * opacity;
    const shape = [
      x - reach * dx, y - reach * dy, x + reach * dx, y + reach * dy,
      x + reach * dx - dy * band, y + reach * dy + dx * band,
      x - reach * dx - dy * band * 1.7, y - reach * dy + dx * band * 1.7
    ];
    ctx.save();
    ctx.globalAlpha = opacity * (echo ? .46 : .84);
    poly(shape, '#0b0b20', i % 2 ? rim : key, unit * 2);
    ctx.clip();
    const d = (i % 2 ? -1 : 1) * height * opacity * (echo ? .14 : .072);
    ctx.translate(dx * d, dy * d);
    redraw();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha *= .34;
    ctx.fillStyle = i % 2 ? key : rim;
    ctx.fillRect(-W, -H, W * 3, H * 3);
    ctx.restore();
  }
}

export function lightPanel(ink, eye, redraw, move, self, hit, prep, p) {
  const {ctx, W, H, poly, flare, star, unit} = ink;
  const {event, actor, basic, ultimate, tracks} = move;
  const style = lights[tracks[0]?.code];
  if (!style || !eye || move.stunned) return;
  const {key, rim, motion, cut} = style;
  const dir = actor === 'left' ? 1 : -1;
  const cast = tracks[0].phase === 'cast';
  const wind = smooth(prep, .3, .92) * (1 - smooth(p, 0, .52));
  const impact = cast ? env(p, -.01, .045, .2, .85) : 0;
  const strength = basic ? .39 : ultimate ? 1 : .76;
  const onCaster = motion === 'aura' || motion === 'echo';
  const amount = strength * (self ? Math.max(wind, onCaster ? impact : 0) : hit ? impact : 0);
  if (amount < .01) return;
  const color = motion === 'tether' && self ? rim : key;
  const ray = motion === 'ray';
  const reach = Math.min(H * .75, W * .37);
  ctx.save();
  // Leave the shadow side intact, catch the inner rim and the eye, then
  // throw a longer pool of reflected colour onto the surrounding paint.
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = amount * .42;
  ctx.fillStyle = '#292140';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = amount;
  const source = self ? dir : -dir;
  const sweep = self ? prep : 1 - smooth(p, .04, .69);
  const x = eye.x + source * reach * (.74 - .56 * sweep);
  const y = eye.y + reach * (motion === 'lift' ? .64 : motion === 'slam' || onCaster ? -.32 : .15);
  flare(x, y, reach * 1.12, color, .51);
  flare(eye.x, eye.y, unit * (self ? 36 : 24), rim, .66);
  if (self) star(eye.x, eye.y, 43 * amount * unit, 3 * unit, '#fff3c6');
  // Shafts fall from above for a ward. Attacks rake across the picture
  // along the same angle as the blade, beam or upward blow.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((onCaster ? -1.26 : cut) * dir);
  for (let i = -2; i <= 2; i++) {
    const z = reach * i * .19;
    const w = reach * (i === 0 ? .076 : .026);
    poly([-reach * 1.4, z * .5 - w, reach * 1.5, z * 1.52, -reach * 1.4, z * .5 + w],
      (i % 2 ? color : rim) + (ray ? '48' : '31'));
  }
  ctx.restore();
  ctx.restore();
  if (basic || !cast) return;
  if ((hit && !self && motion !== 'aura') || (self && motion === 'echo' && event.after[event.target].hp >= event.before[event.target].hp)) {
    fragments(ink, eye, redraw, style, dir, p, event.code);
  }
}

// A slow foreground layer follows the environment in each painting. Use
// panel-local coordinates so a snowflake never drifts through the tear.
const climates = {
  tusk: 'snow', abaddon: 'snow', sven: 'snow',
  juggernaut: 'petals', templar_assassin: 'petals', puck: 'petals', meditation: 'petals',
  pugna: 'wisps', rubick: 'wisps', weaver: 'wisps', phantom_assassin: 'wisps',
  terrorblade: 'wisps', leshrac: 'wisps', anti_mage: 'wisps', dazzle: 'wisps'
};
const glow = {snow: '#c3f4ff', petals: '#ffbcce', wisps: '#88edfd', embers: '#ffbb66'};

export function atmosphere(ink, code, time, x, width, y = 0, height = ink.H, gust = null) {
  const {ctx, flare, poly, unit} = ink;
  const climate = climates[code] || 'embers';
  const color = glow[climate];
  const falling = climate === 'petals' || climate === 'snow';
  const t = time + code.length;
  // The same flecks that drift at rest get caught in the attack. Let the
  // closer ones cross the panel faster, then fade back to their idle path.
  const pull = gust?.self ? smooth(gust.prep, .22, .94) * (1 - smooth(gust.p, 0, .24)) : 0;
  const wake = gust ? env(gust.p, 0, .25, .31, .84) : 0;
  const sunX = x + width * (.45 + .36 * Math.sin(t * .24));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  flare(sunX, y + height * (falling ? .12 : .79), Math.min(height, width) * .62, color,
    .097 + .046 * Math.sin(t * .78));
  for (let i = 1; i <= 8; i++) {
    const near = i % 3 === 0;
    const f = (i * .31 + t * (near ? .105 : .053) + i * t * .00063) % 1;
    const turn = t * .94 + i * 2.6 + wake * 2;
    const wind = .074 * Math.sin(turn) + f * .27;
    const u = (i * .618 + wind + 1) % 1;
    let px = x + width * u, py = y + height * (falling ? f : 1 - f);
    const r = unit * (near ? 10 : 4) * (.77 + Math.sin(i) * .31) * (1 + wake * .55);
    ctx.globalAlpha = Math.sin(Math.PI * f) * Math.sin(Math.PI * u) * (near ? .6 : .86);
    if (gust && (pull || wake)) {
      const {dir, style: {motion, cut, rim}} = gust;
      const distance = Math.min(width, height) * (near ? .34 : .14);
      if (motion === 'aura' || motion === 'echo') {
        px += distance * Math.cos(turn) * wake;
        py -= distance * (wake + pull * .33);
      } else {
        const direction = motion === 'tether' ? -dir : dir;
        px += distance * direction * (.29 * pull + wake * Math.abs(Math.cos(cut)));
        py += distance * wake * Math.sin(cut);
      }
      flare(px, py, r * 3, rim, wake * .8);
    }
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
