import {arc, burst as printBurst, carbon, paper as white, stroke} from './strokes.js';
import {clamp, env, lerp, out, random, smooth, span} from './ink.js';

const {PI, cos, sin, min, max, hypot} = Math;
const tau = 2 * PI;
const ember = '#ff5e21', red = '#ff2147', gold = '#ffc34d', sun = '#fff2b2';
const ice = '#6ce6ff', blue = '#338fff', violet = '#9750ff', pink = '#ff53df';
const mint = '#41ffbf', venom = '#adff41', steel = '#a4bcdd';

// Each track has a local clock. Zero is the point of contact. Coordinates
// are mirrored for right-side casts, independently of the main camera.
function brush(ink, p, time, phase) {
  const {ctx, W, H, unit, circle, line, poly, star, shards} = ink;
  const travel = smooth(p, -.33, .02);
  const rise = span(p, -.34, 0);
  const hit = clamp(p);
  const burst = out(hit);
  const power = env(p, -.34, -.14, .43, .93);
  // Secondary effects sit just outside the main strike and its damage number.
  const follow = phase === 'trigger' || phase === 'pulse';
  const r = min(W * .18, H * .34) * (follow ? .67 : 1);
  const from = [W * (follow ? .244 : .285), H * .49];
  const to = [W * (follow ? .797 : .718), H * (follow ? .39 : .485)];
  const hand = [W * .405, H * .558];
  const mid = [W * .515, H * .445];
  const along = (a, b, f) => [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
  const at = (a, x, y) => [a[0] + x * r, a[1] + y * r];

  function local(a, size, rotation, draw) {
    if (size <= .001) return;
    ctx.save();
    ctx.translate(...a);
    ctx.rotate(rotation);
    ctx.scale(size, size);
    draw();
    ctx.restore();
  }

  // Only the spill light blends with the painting. Keeping the pigment
  // opaque gives each gesture a dark edge on bright and dark portraits.
  function flare(...args) {
    ink.screen();
    ink.flare(...args);
    ink.over();
  }

  function flash(a, color, size = 1) {
    const k = env(p, -.045, .014, .087, .43) * size;
    if (k <= .001) return;
    flare(...a, 1.45 * r * k, color, .9);
    local(a, 1, -.23, () => {
      printBurst(ink, r * k * .87, color);
      star(0, 0, 1.6 * r * k, .08 * r * k, white);
    });
    flare(...a, .38 * r * k, color, .77);
  }

  function wave(a, color, size = 1, flatten = 1, tilt = 0, delay = 0) {
    const q = span(p, delay - .035, delay + .74);
    if (!q || q === 1) return;
    local(a, 1, tilt, () => {
      ctx.scale(1, flatten);
      ctx.globalAlpha *= 1 - smooth(q, .22, 1);
      const d = r * (.04 + out(q) * size);
      const w = min(d * .18, r * .074) * (1 - q);
      arc(ink, d, -.56 + q, 3.86, w, color);
      arc(ink, d * 1.03, 3.47 + q, 2.07, .71 * w, color, 5);
      arc(ink, d * 1.1, -.31 + q * .66, 1.43, .27 * w, color, 12);
    });
  }

  function orbit(a, color, n, size, speed = 1, tilt = 0) {
    local(a, size, tilt, () => {
      ctx.scale(1, .54);
      const turn = p * speed * 3.3;
      for (let i = 0; i < n; i++) {
        const angle = turn + i * tau / n;
        const d = r * (.96 + .1 * random(i + 1.3));
        const extent = (speed > 0 ? -1 : 1) * (3.35 + 2.31 * random(i + .53)) / n;
        arc(ink, d, angle, extent, r * (.093 + .034 * sin(angle)) / Math.sqrt(n), color, i);
        const x = d * cos(angle), y = d * sin(angle);
        if (i % 2 === 0) {
          flare(x, y, r * .2, color, .91);
          star(x, y, .047 * r, .109 * r, white);
        }
      }
    });
  }

  function spray(a, color, count = 24, length = 1, direction = 0, spread = tau) {
    for (let i = 0; i < count; i++) {
      const q = span(p, random(i + .02) * .15 - .05, .48 + .46 * random(i + 8));
      if (!q || q === 1) continue;
      const angle = direction + (random(i * 3.75) - .5) * spread;
      const dx = cos(angle), dy = sin(angle);
      const d = out(q) * length * (.32 + random(i + .18) * 1.22);
      const [x, y] = at(a, dx * d, dy * d + q * q * .38);
      const w = r * (1 - q) * (.009 + .026 * random(i * 5));
      const l = r * (1 - q) * (.05 + .3 * random(i * 2));
      const chip = [x - l * dx, y - l * dy, x - dy * w, y + dx * w, x + w * dx, y + w * dy, x + dy * w, y - dx * w];
      poly(chip, i % 4 === 0 ? carbon : i % 3 ? color : white);
      if (i % 3 === 0) {
        poly([x - l * dx, y - l * dy, x, y, x - w * dy, y + w * dx], i % 2 ? color : carbon);
        flare(x, y, w * 6, color, .67);
      }
    }
  }

  function slash(a, angle, color, size = 1, delay = 0) {
    const q = span(p, delay - .15, delay + .56);
    if (!q || q === 1) return;
    local(a, size, angle, () => {
      const length = r * 1.83;
      const start = lerp(-length, length, smooth(q, .23, 1));
      const end = lerp(-length, length, out(q * 2.91));
      const w = min((end - start) * .16, r * .092 * sin(PI * Math.sqrt(q)));
      const path = [];
      for (let i = 0; i <= 16; i++) {
        const x = lerp(start, end, i / 16);
        path.push([x, .05 * x * x / length]);
      }
      stroke(ink, path, w, color, angle);
      // Stray dry whiskers stay on the far edge as the cut closes.
      for (let i = 0; i < 5; i++) {
        const y = w * (i % 2 ? -1 : 1) * (1.53 + random(i + angle));
        const x = lerp(start, end, random(i + 9.2) * .5);
        poly([x, y, x + w * 3, y * 1.15, end, length * .05], i % 2 ? carbon : white);
      }
      flare(lerp(start, end, .57), 0, 7 * w, color, .68);
    });
  }

  function stream(a, b, color, count = 3, width = .14, reverse = false) {
    const end = along(a, b, reverse ? 1 - hit : travel);
    const dx = end[0] - a[0], dy = end[1] - a[1];
    const length = hypot(dx, dy);
    if (length < 2) return;
    for (let i = 0; i < count; i++) {
      const path = [];
      for (let j = 0; j <= 20; j++) {
        const f = j / 20;
        const curl = sin(i * tau / count + f * (3.7 + random(i)) - p * 8);
        const h = sin(f * PI) * width * curl * min(r, length * .52) / length;
        path.push([a[0] + f * dx - h * dy, a[1] + f * dy + h * dx]);
      }
      stroke(ink, path, r * (i ? .012 + .008 * random(i) : .044), color, i, i % 2 ? null : white);
      const head = path[Math.floor(((p + 1 + i / count) * 17) % 20)];
      flare(...head, r * .22, color, .81);
    }
    flare(...end, .42 * r, color);
  }

  function ray(a, b, color, size = 1) {
    const q = env(p, -.29, -.015, .11, .58) * size;
    if (q <= .001) return;
    const tip = along(a, b, travel);
    const start = along(a, b, smooth(p, .09, .6));
    const d = hypot(tip[0] - start[0], tip[1] - start[1]);
    local(start, 1, Math.atan2(tip[1] - start[1], tip[0] - start[0]), () => {
      const w = min(d * .09, r * q * .075);
      poly([-.09 * d, -w * .22, d, -w * 2, d * 1.1, 0, d, w * 1.6], carbon);
      poly([0, 0, d, -w * 1.63, d, w * 1.27, .57 * d, w * .38], color);
      poly([-.05 * d, 0, d, -w * .88, d * 1.14, 0, d, w * .52], white);
      for (let i = 0; i < 10; i++) {
        const y = w * (i % 2 ? -1 : 1) * (.98 + 1.7 * random(i));
        const x = (.42 * random(i + 1.3) + .28 * hit) * d;
        poly([x, y, d * .81, y * .54, d * (1 + random(i) * .25), y * .61], i % 3 ? color : white);
      }
      flare(d * .73, 0, w * 7, color, .63);
    });
    flare(...start, q * r * .44, color, .8);
    star(...start, r * q * .08, r * q * .26, white);
    flare(...tip, q * r * .58, color, .7);
  }

  function crystal(a, color, size, angle = 0) {
    local(a, size * r, angle, () => {
      poly([.21,-1.19, .46,-.18, .29,.4, -.14,1.07, -.46,.14, -.35,-.45], carbon);
      poly([.19,-1.03, .37,-.16, .17,.35, -.1,.83, -.36,.02], color);
      poly([.19,-1.03, .02,.04, -.1,.83, -.36,.02], white);
      poly([-.36,.02, .02,.04, -.1,.83], '#133764bb');
      poly([.52,-.19, .7,-.46, .49,.38], color);
    });
  }

  // A broken ink seal with a carved centre. Vertices stay on the rim,
  // leaving the portrait readable beneath a buff or a curse.
  function sigil(a, color, n = 6, size = 1, rotation = p) {
    local(a, size, rotation, () => {
      flare(0, 0, r * 1.42, color, .6);
      arc(ink, r, -.6, 4.82, r * .085, color, n);
      arc(ink, r * 1.04, -1.7, 1.15, r * .06, color, n * 2);
      const shape = [];
      for (let i = 0; i < n; i++) {
        const k = tau * i / n, x = cos(k), y = sin(k);
        shape.push(x * r * .72, y * r * .72);
        local([x * r, y * r], r, k, () => {
          poly([-.43,0, -.04,-.109, .24,0, .04,.034, .05,.105], carbon);
          poly([-.39,0, -.02,-.06, .18,0, -.01,.046], color);
          poly([-.28,0, .13,-.014, .01,.023], white);
        });
      }
      poly(shape, color + '17', carbon, 4.6 * unit);
      poly(shape, null, color, 2.2 * unit);
    });
  }

  function heal(a, color = mint, count = 7) {
    for (let i = 0; i < count; i++) {
      const q = span(p, .3 * random(i) - .12, .55 + .4 * random(i + 6));
      if (!q || q === 1) continue;
      const point = at(a, (random(i + 2.26) - .5) * 1.8 + .11 * sin(q * 6), .58 - q * 1.32);
      const w = r * sin(PI * q) * (.044 + random(i + 3) * .065);
      flare(...point, w * 4.1, color, .85);
      if (i % 3 === 1) star(...point, w * .8, w * 1.54, white);
      else local(point, w, .13, () => {
        const cross = [-1,-.23, -.23,-.23, -.23,-1, .23,-1, .23,-.23, 1,-.23, 1,.23, .23,.23, .23,1, -.23,1, -.23,.23, -1,.23];
        poly(cross, color, carbon, .2);
        poly(cross.map(v => v * .73), white);
      });
    }
  }

  function flames(a, color, count = 15, size = 1) {
    const hot = color === gold || color === ember || color === red || color === sun;
    const inner = hot ? gold : pink;
    const heat = env(p, -.32, .04, .4, .9);
    flare(...a, r * size * 1.12, color, heat * .64);
    for (let i = 0; i < count; i++) {
      const q = (random(i * 7.34) + (p + 1) * 1.25) % 1;
      const u = .75 * (random(i + 4) * 2 - 1);
      const v = .88 - 1.83 * q + .35 * (.5 - Math.abs(u));
      const point = at(a, size * (u + sin(i + 8 * q) * .09), v * size);
      const height = r * size * (.31 + .41 * random(i + .73)) * sin(PI * q) * (.54 + .46 * heat);
      if (i % 3 === 0) {
        star(...point, height * .039, height * .11, white);
        continue;
      }
      flare(...point, height * .96, color, heat * .84);
      local(point, height, u * .48 + .29 * sin(q * 10 + i), () => {
        ctx.scale((i % 2 ? -1 : 1) * (.44 + .66 * random(i + .94)), 1);
        ctx.globalAlpha *= .62 + .35 * random(i + .36);
        // Curl the outside tip back towards the heat and leave a bite
        // of the painting between the two tongues of fire.
        poly([-.04,.13, -.25,-.12, -.23,-.53, -.088,-.36, -.13,-.69, .14,-1.13,
          .05,-.73, .19,-.47, .23,-.63, .26,-.19, .14,.025], carbon);
        poly([0,.07, -.2,-.12, -.21,-.41, -.025,-.22, -.078,-.68, .11,-1.05,
          .006,-.68, .2,-.33, .21,-.5, .21,-.16], color);
        poly([0,.07, -.14,-.24, .003,-.12, -.03,-.55, .133,-.21, .12,-.049], inner);
        poly([0,.06, -.044,-.11, .02,-.065, .021,-.28, .09,-.11], white);
        poly([.15,-1.2, .21,-1.37, .17,-1.08], inner);
      });
    }
  }

  function reticle(a, color, size, rotation, ticks = 12) {
    local(a, size, rotation, () => {
      arc(ink, r, -.42, 3.19, r * .058, color);
      arc(ink, r, 2.93, 2.86, r * .05, color, 17);
      for (let i = 0; i < ticks; i++) {
        const k = tau * i / ticks;
        const length = i % 3 === 0 ? .8 : .21;
        local([0, 0], r, k, () => {
          poly([1.11 - length,0, 1.09,-.048, 1.28,0, 1.14,.042], carbon);
          poly([1.1 - length,0, 1.18,-.022, 1.12,.018], white);
        });
      }
      star(0, 0, .12 * r, .12 * r, white);
    });
  }

  function bolt(a, b, size = 1, warm = false) {
    const end = along(a, b, travel);
    const dx = end[0] - a[0], dy = end[1] - a[1];
    const length = hypot(dx, dy);
    const width = r * .038 * size * (1 - smooth(p, .1, .48));
    if (width < .4 || length < 2) return;
    const color = warm ? gold : ice;
    // Redraw on twos, holding a single angular silhouette at impact.
    const seed = Math.floor(time * 12) + size * 13.6;
    local(a, 1, Math.atan2(dy, dx), () => {
      const path = [[0, 0]];
      for (let i = 1; i <= 4; i++) {
        const k = i * .2, polarity = i % 2 ? -1 : 1;
        const x = length * k, y = min(length * .12, r * .28) * polarity * (.42 + .72 * random(seed + i));
        path.push([x, y], [x - length * .031, y * .41]);
        const fork = [[x, y], [x + .021 * length, y * 1.71], [x - .01 * length, y * 1.63],
          [x + .074 * length, y * 2.27], [x + .16 * length, y * 2.55]];
        stroke(ink, fork, .32 * width, color, seed);
      }
      path.push([length, 0]);
      stroke(ink, path, width, warm ? ember : blue, seed, color);
      ctx.lineJoin = 'bevel';
      poly(path.flat(), null, white, width * .43, false);
      flare(length * .8, 0, r * .69, color, .57);
    });
  }

  function debris(a, hot, amount = 1) {
    shards(...a, hit * 1.07, hot, amount);
  }

  return {ink, p, ctx, from, to, hand, mid, along, at, hit, rise, burst, travel, power, r, unit,
    flash, wave, orbit, spray, slash, stream, ray, crystal, sigil, heal, flames, reticle, bolt, debris,
    poly, star, line, flare, circle, local};
}

// Gestures are keyed by skill, not avatar. A stolen, repeated or off-build
// skill therefore keeps its identity even with a different painted cast.
export const moves = {
  blade({to, slash, spray}) {
    slash(to, -.51, gold, .79);
    spray(to, gold, 13, .72);
  },
  blunt({to, wave, flash, spray}) {
    wave(to, steel, .84, .73, -.3);
    flash(to, sun, .53);
    spray(to, steel, 12, .68);
  },
  shot({hand, to, ray, flash}) {
    ray(hand, to, gold, .42);
    flash(to, ember, .48);
  },
  magic({hand, to, stream, wave, flash}) {
    stream(hand, to, ice, 2, .08);
    wave(to, ice, .6);
    flash(to, violet, .36);
  },

  // Steel and close combat
  blade_fury({ink, mid, at, local, p, burst, to, slash, spray}) {
    local(mid, 1 + burst * .23, -.19, () => {
      ink.ctx.scale(1, .49);
      for (let i = 0; i < 3; i++) {
        const a = p * 13 + i * tau / 3;
        const d = min(ink.W * .32, ink.H * .62) * (.81 + i * .1);
        arc(ink, d, a, -2.87, d * (.11 - .02 * i), i === 1 ? gold : ember, i);
        arc(ink, d * 1.16, a + .08, -1.41, d * .02, white, 6 + i);
      }
    });
    slash(at(to, 0, -.08), -.25 + .22 * sin(p * 14), ember);
    spray(to, gold, 13, .93, -.22, 1.5);
  },
  omnislash({to, slash, at, spray, flash}) {
    [-.71, .88, -.24, 1.79, .12].forEach((angle, i) => {
      slash(at(to, -.2 + .1 * i, sin(i) * .24), angle, i % 2 ? red : gold, 1.42, i * .073 - .086);
    });
    flash(to, red);
    spray(to, gold, 33);
  },
  counter_helix({from, hand, to, orbit, slash, rise, hit}) {
    orbit(hand, red, 3, 1.84 * rise + hit, -5, -.33);
    orbit(from, ember, 2, .95 * rise + hit, -5.5, .25);
    slash(to, -.31, red, 1.5, .1);
  },
  culling_blade({to, at, slash, flash, debris, wave, reticle, rise}) {
    reticle(to, red, 1.1 - rise * .7, -.76, 4);
    slash(to, 1.27, red, 1.92);
    flash(to, ember);
    debris(to, true);
    wave(at(to, 0, .6), red, 1.76, .23);
  },
  double_edge({from, to, slash, spray}) {
    slash(to, -.86, red, 1.32);
    slash(from, .86, ember, .87, .1);
    spray(to, red, 21, 1.06, 0, 1.25);
    spray(from, ember, 12, .72, PI, 1.28);
  },
  fury_swipes({to, at, slash, spray}) {
    for (let i = -1; i <= 1; i++) slash(at(to, i * .23, 0), 1.17, red, .66, .05 * (i + 1));
    spray(to, red, 19, .74, 1.2, .93);
  },
  battle_trance({from, wave, flames, p, flash}) {
    wave(from, red, 1.09);
    wave(from, ember, 1.31, 1, 0, .26);
    flames(from, red, 16, .9 + sin(p * 24) * .22);
    flash(from, red, .7);
  },
  rupture({ink, from, to, along, at, p, r, poly, wave, flash, travel, flare}) {
    const path = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const a = at(along(from, to, t * travel), 0, sin(t * PI) * sin(t * 6 - p * 11) * .18);
      path.push(a);
      if (i % 2 === 0 && i && i !== 24) {
        const barb = (i % 4 ? 1 : -1) * (.12 + .16 * random(i)) * travel;
        const tip = at(a, -.13, barb);
        poly([...at(a, -.072, 0), ...tip, ...at(a, .12, 0)], carbon);
        poly([...a, ...tip, ...at(a, .065, 0)], red);
      }
    }
    stroke(ink, path, r * .062, red, 2);
    const point = path[Math.round(24 * (1 - smooth(p, .04, .46)))];
    flare(...point, r * .63, red, .9);
    wave(point, red, .54, .61, -.38);
    flash(to, red, .88);
  },
  jinada({to, at, slash, crystal, hit}) {
    slash(to, -.78, gold, 1.2);
    for (let i = 0; i < 7; i++) {
      crystal(at(to, (i - 3) * .22, -sin(hit * PI) * (.64 + .38 * sin(i))), gold, (1 - hit) * .105, i + hit * 6);
    }
  },
  coup({to, slash, crystal, p, hit, flash}) {
    crystal(to, ice, .72 * (1 - hit), p * PI + .85);
    slash(to, .84, blue, .85);
    slash(to, -.84, ice, 1.26, .05);
    flash(to, ice, .73);
  },
  shuriken_toss({ink, hand, to, along, travel, at, local, p, r, spray, poly, flare, circle, star}) {
    const throwAt = t => at(along(hand, to, t), 0, -.37 * sin(t * PI));
    const point = throwAt(travel);
    const trace = [];
    for (let i = 0; i <= 15; i++) trace.push(throwAt(lerp(smooth(p, 0, .29), travel, i / 15)));
    stroke(ink, trace, .046 * r * (1 - smooth(p, 0, .29)), steel, 4);
    flare(...point, r * .7, gold, .76);
    local(point, r * (.4 + .11 * sin(travel * PI)) * (1 - smooth(p, .115, .38)), p * 22, () => {
      for (let i = 0; i < 4; i++) {
        ink.ctx.rotate(PI / 2);
        poly([-.32,-.14, -.31,-.68, .02,-1.12, .2,-.58, .38,-.27, .09,.27], carbon, white, .032);
        poly([.02,-1.04, -.23,-.61, -.18,-.17, .01,-.42], white);
        poly([.02,-1.04, .04,-.41, .29,-.28], steel);
        circle(0, 0, 1.06, gold, .03, -.53, .43);
      }
      circle(0, 0, .23, carbon, .29);
      circle(0, 0, .17, gold, .078);
      star(.04, -1, .24, .13, white);
    });
    spray(to, gold, 21, .82);
  },
  blink_strike({hand, to, wave, slash, at, p, travel, along, poly, flare, r, spray}) {
    wave(hand, violet, .93, .24, 1.8, -.24);
    wave(to, blue, 1.1, .32, 1.9);
    for (let i = 0; i < 11; i++) {
      const y = .58 * (random(i) - .5);
      const start = at(along(hand, to, smooth(p, -.18 + i * .01, .31)), -.16, y);
      const end = at(along(hand, to, travel), .26 * random(i + 4), y - .12);
      const tip = along(start, end, smooth(p, .03, .36));
      poly([...tip, ...along(at(start, .16, .031), end, smooth(p, .03, .36)), ...end], i % 2 ? violet : white);
    }
    flare(...along(hand, to, travel), .71 * r, violet, .78);
    slash(at(to, .17, 0), -1.1, pink, .96, .1);
    spray(to, violet, 21, .78, -1.1, 1.5);
  },
  walrus_punch({to, at, local, poly, ctx, p, r, flash, debris, wave, spray}) {
    // A foreshortened, ice-plated gauntlet drives the hit up through the page.
    const lift = out(span(p, -.13, .38));
    const fist = at(to, -.45 + .67 * lift, 1.42 - 2.03 * lift - smooth(p, .19, .46));
    local(fist, r * .68, .27, () => {
      ctx.globalAlpha *= env(p, -.18, -.05, .19, .46);
      for (let i = 0; i < 7; i++) {
        const x = i * .21 - .63;
        poly([x,.17, x + .18,.35, .5 * x,1.42 + 1.43 * random(i)], i % 2 ? white : ice);
      }
      poly([-.74,-.43, .68,-.48, .61,.24, .47,.64, .4,.86, -.45,.93, -.53,.57, -.75,.24], carbon, ice, .067);
      poly([-.58,.08, .57,-.11, .42,.4, -.15,.71, -.47,.44], blue);
      for (let i = 0; i < 4; i++) {
        const x = -.69 + i * .335, y = -.62 + .088 * Math.abs(i - 1.3);
        poly([x,y, x + .11,y - .16, x + .29,y - .12, x + .32,-.03, x + .13,.07, x,-.09], ice, carbon, .052);
        poly([x,y, x + .11,y - .15, x + .28,y - .12, x + .11,y + .02, x + .04,-.19], white);
      }
      poly([-.72,.12, -.33,-.19, .28,-.17, .18,.08, -.32,.29, -.42,.5], ice, carbon, .074);
      poly([-.72,.12, -.33,-.19, .28,-.17, -.31,-.035], white);
      poly([-.54,.64, .53,.47, .5,.75, -.5,.92], ice, carbon, .046);
      poly([-.51,.72, .42,.54, -.39,.83], white);
    });
    wave(to, ice, 1.57, .53, -.43);
    flash(at(to, .12, .09), ice, .78);
    spray(to, ice, 17, 1.21, -1.32, 1.43);
    debris(to, false, 1.13);
  },
  empower({hand, to, from, orbit, slash, flames}) {
    orbit(hand, gold, 5, .56, 3, .53);
    slash(to, .48, ember, 1.22);
    flames(from, gold, 9, .82);
  },
  gods_strength({from, at, slash, flames, flash, wave, hit}) {
    for (let i = -1; i <= 1; i++) slash(at(from, i * .49, 0), -1.42, red, .85, .077 * (i + 1));
    flames(from, ember, 25, .76 + .59 * hit);
    wave(from, red, 1.64, .42);
    flash(from, gold, .69);
  },

  // Vitality, magic and curses
  decay({ink, to, at, from, local, p, r, along, poly, wave, heal, spray, flare, star}) {
    const ground = at(to, 0, .87);
    const growth = env(p, -.19, .09, .27, .77);
    wave(ground, venom, 1.19, .24, -.04, -.14);
    // The ground splits first. Crooked roots break the surface, then the
    // stolen life crosses back to the caster in one descending brushstroke.
    for (let i = -2; i <= 2; i++) {
      const spread = i * .27;
      const h = r * growth * (.47 + .72 * random(i * 3.12 + .07)) * (1 + .13 * sin(p * 11 + i));
      local(at(ground, spread, .09 * sin(i)), h, spread * .61 + sin(p * 9 + i) * .13, () => {
        ink.ctx.scale((i % 2 ? -1 : 1) * (.64 + random(i) * .34), 1);
        poly([-.24,.15, -.19,-.36, .02,-.69, -.06,-1.2, .15,-.75, .4,-.87,
          .13,-.61, .04,-.37, .31,-.54, .09,-.18, .24,.09], carbon);
        poly([-.2,.12, -.14,-.37, .07,-.65, -.034,-1.14, .13,-.62, -.02,-.37, .06,-.06], venom);
        poly([-.16,.09, -.08,-.28, .01,-.19, .18,-.41, .023,-.05], mint);
        poly([.19,-1.1, .33,-1.28, .21,-.96], venom);
      });
    }
    const head = smooth(p, .035, .65), tail = smooth(p, .18, .82);
    if (head > tail) {
      const path = [];
      for (let i = 0; i <= 18; i++) {
        const f = lerp(tail, head, i / 18);
        path.push(at(along(to, from, f), 0, -.72 * sin(PI * f) + .08 * sin(PI * f * 3)));
      }
      stroke(ink, path, r * .085 * (head - tail), venom, 3, mint);
      const tip = path.at(-1);
      flare(...tip, r * .52, venom, .86);
      star(...tip, r * .138, r * .092, white);
    }
    spray(to, venom, 19, .95, -PI / 2, 2.22);
    heal(from, venom, 6);
  },
  death_pulse({to, from, wave, heal, stream, flash}) {
    wave(from, mint, 2.74, .78, 0, -.2);
    wave(to, venom, 1.17, .77, 0, .07);
    stream(from, to, mint, 5, .39, true);
    heal(from);
    flash(to, venom, .75);
  },
  feast({to, from, p, ink, local, heal, spray, r, poly}) {
    const gap = .16 + .28 * (1 - smooth(p, -.14, .052)) + .13 * smooth(p, .15, .55);
    local(to, r * (1 - smooth(p, .26, .64)), -.27, () => {
      for (let k = 0; k < 2; k++) {
        ink.ctx.rotate(PI);
        arc(ink, .71, -2.93, 2.73, .12, red);
        for (let i = -2; i <= 2; i++) {
          const x = i * .24 + .038, y = -.64 + .054 * i * i;
          const tip = -gap + .16 * (i % 2 ? 1 : 0);
          poly([x - .16, y, x + .021, tip + .065, x + .12, y + .026], carbon);
          poly([x - .1, y + .078, x + .017, tip, x + .065, y + .025], sun);
        }
      }
    });
    spray(to, red, 14, .67);
    heal(from, mint, 3);
  },
  life_drain({to, from, along, at, p, flare, stream, heal, r}) {
    stream(from, to, venom, 5, .18);
    for (let i = 0; i < 8; i++) {
      const q = (i / 8 + p + 1) % 1;
      flare(...at(along(to, from, q), 0, .12 * sin(i * 4 + p * 15)), r * .28, mint, .9);
    }
    heal(from, venom);
  },
  mana_void({to, hand, ray, wave, orbit, flare, r, p, hit, local, circle}) {
    orbit(to, violet, 5, .98 * (1 - hit), -3.6);
    ray(hand, to, pink, .46);
    local(to, 1 - smooth(p, .05, .6), 0, () => {
      flare(0, 0, 1.5 * r, violet, .85);
      circle(0, 0, .47 * r, white, 3);
    });
    wave(to, violet, 1.9);
  },
  mana_burn({hand, to, bolt, at, spray, slash, flames}) {
    bolt(hand, to, .73);
    slash(to, -.61, violet, .67);
    flames(at(to, .04, .2), violet, 12, .8);
    spray(to, blue, 19, .75);
  },
  mana_shield({from, hand, to, at, ray, wave, burst, local, poly, r, p, ctx, flare}) {
    ray(hand, to, blue, .74);
    const guard = at(from, .34, .27 - burst * .17);
    const lock = env(p, -.21, .08, .3, .71);
    wave(guard, blue, 1.24, .91, -.19);
    flare(...guard, r * .76, ice, lock * .6);
    // Two separate plates lock over the sword arm, leaving a white spine.
    local(guard, r * .85 * lock, -.16, () => {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.translate(.41 * (1 - lock), 0);
        poly([0,-.92, .44,-.66, .81,-.59, .62,.34, 0,1.02], carbon);
        poly([0,-.82, .43,-.58, .72,-.52, .55,.29, 0,.88], side > 0 ? blue : ice);
        poly([0,-.65, .58,-.41, .32,.26, 0,.82], side > 0 ? '#123672' : '#286caa');
        poly([0,-.82, .72,-.52, .5,-.4, 0,-.62, .04,.41, 0,.88], white);
        poly([.04,-.19, .42,-.32, .32,-.1, .04,.06], ice);
        ctx.restore();
      }
    });
  },
  chakra_magic({from, sigil, orbit, heal, p, hit}) {
    sigil(from, mint, 8, .54, -p * 2);
    orbit(from, gold, 6, .74 + .42 * hit, 1.73, .31);
    orbit(from, ice, 4, .91 + .42 * hit, -1.55, -.31);
    heal(from, ice, 11);
  },
  fiery_soul({from, orbit, flames, at, burst, crystal}) {
    flames(from, ember, 16);
    orbit(from, ember, 3, .86, 2.7, -.44);
    crystal(at(from, .48, .32 - .71 * burst), gold, .21);
  },
  purifying_flames({to, ray, at, flames, spray, wave}) {
    ray(at(to, .19, -2.35), to, gold, 1.59);
    flames(to, sun, 22, 1.14);
    wave(to, gold, 1.23, .34);
    spray(to, gold, 27, 1.27, -1.5, 1.86);
  },
  doom({to, at, sigil, flames, slash, p, wave}) {
    sigil(to, red, 5, .88, -PI / 2 - p * .23);
    flames(to, red, 30, 1.47);
    slash(at(to, -.21, -.45), 1.03, ember, .72);
    slash(at(to, .21, -.45), -1.03, ember, .72);
    wave(to, red, 1.54);
  },
  shadow_word({to, from, sigil, orbit, p, heal, restorative, local, poly, r, star, ctx}) {
    const focus = restorative ? from : to;
    sigil(focus, restorative ? mint : violet, 3, .63, 1.59 + p * .32);
    orbit(focus, restorative ? mint : pink, 3, .91, -1.71, -.6);
    if (restorative) heal(from);
    else local(to, r * .62 * env(p, -.14, .1, .47, .68), -.23, () => {
      // The eye blinks shut as the curse settles.
      ctx.scale(1, 1 - .98 * smooth(p, .24, .53));
      poly([-1.06,-.07, -.26,-.43, .34,-.41, 1.12,-.15, .45,.23, .04,.36, -.47,.24], carbon);
      poly([-.9,-.08, -.15,-.33, .33,-.29, .98,-.13, .22,.21, -.32,.14], pink);
      poly([0,-.56, .24,-.02, .02,.61, -.26,-.04], carbon);
      star(0, -.05, .17, .47, white);
    });
  },
  maledict({to, at, crystal, hit, wave, p, sigil}) {
    sigil(to, pink, 4, .87, -.79 - p);
    for (let i = 0; i < 5; i++) {
      const a = i * tau / 5 + p;
      crystal(at(to, cos(a) * .64, sin(a) * .64), violet, .18 * (1 - hit), a);
    }
    wave(to, pink, 1.4, .62, .29);
  },
  bad_juju({from, at, p, sigil, wave, crystal, burst}) {
    sigil(from, violet, 7, .97, p * 1.83);
    for (let i = -2; i <= 2; i++) crystal(at(from, i * .27, .61 - burst * .81 - .12 * cos(i)), mint, .19, .23 * i);
    wave(from, pink, 1.41, .39, -.45);
  },

  // Sky, time and space
  laguna_blade({hand, to, bolt, ray, flash, debris, spray, at}) {
    bolt(hand, to, 2.6, true);
    bolt(at(hand, 0, -.27), to, 1.34);
    ray(hand, to, gold, 1.87);
    flash(to, ember, 1.37);
    debris(to, true);
    spray(to, sun, 32, 1.56, -.5, 1.48);
  },
  lightning_bolt({to, at, bolt, wave, spray, flash}) {
    bolt(at(to, -.67, -2.68), to, 2.46);
    bolt(at(to, .77, -2.44), to, 1.48);
    wave(to, blue, 1.24, .35, -.16);
    flash(to, ice, 1.18);
    spray(to, ice);
  },
  static_link({hand, to, stream, bolt, p, reticle, along, local, r, poly, flare}) {
    stream(hand, to, ice, 2, .13);
    bolt(hand, to, .9);
    reticle(hand, blue, .31, p * 3);
    reticle(to, blue, .43, -p * 3);
    // Attack flows back along the link after contact.
    for (let i = 0; i < 4; i++) {
      const q = span(p, -.04 + i * .084, .46 + i * .084);
      const point = along(to, hand, q);
      const size = r * sin(PI * q) * .2;
      flare(...point, size * 2.4, ice, .87);
      local(point, size, Math.atan2(hand[1] - to[1], hand[0] - to[0]), () => {
        poly([-1,.88, -.33,0, -1,-.88, 1.32,0], carbon);
        poly([-.59,.56, -.1,0, -.59,-.56, .99,0], ice);
        poly([-.35,.3, -.09,0, -.35,-.3, .97,0], white);
      });
    }
  },
  pulse_nova({from, at, wave, bolt, p}) {
    for (let i = 0; i < 3; i++) wave(from, i === 1 ? violet : ice, 3.6, .73, 0, i * .14 - .18);
    for (let i = 0; i < 5; i++) {
      const a = i * tau / 5 + p;
      bolt(from, at(from, 1.37 * cos(a), sin(a)), .57);
    }
  },
  echo_stomp({to, mid, at, spray, wave, debris, flash, r, p, local, poly}) {
    // The nearer slabs heave first, followed by the echo beneath the target.
    for (const [center, delay] of [[mid, -.12], [to, 0]]) {
      const a = at(center, 0, .76);
      wave(a, gold, 1.77, .35, -.07, delay);
      const q = span(p, delay, delay + .75);
      if (!q || q === 1) continue;
      const lift = sin(PI * Math.sqrt(q));
      for (let i = -3; i <= 3; i++) {
        const point = at(a, i * (.18 + q * .29), -lift * (.23 + .7 * random(i + delay)));
        local(point, r * lift * (.13 + .15 * random(i + .21)), i * (.12 + q * .32), () => {
          poly([-.74,-.41, .33,-.92, .61,-.45, .43,.88, -.15,1.27, -.67,.48], carbon, gold, .05);
          poly([-.74,-.41, .33,-.92, .61,-.45, -.31,-.02], sun);
          poly([-.31,-.02, .61,-.45, .43,.88, -.15,1.27], '#8c3313');
          poly([-.41,.18, -.11,1.39, .13,2.58, -.33,1.38], ember);
        });
      }
      spray(a, ember, 21, 1.51, -PI / 2, PI);
    }
    flash(at(to, 0, .73), gold, .95);
    debris(to, true, .59);
  },
  illuminate({hand, to, at, ray, flash, wave, spray}) {
    for (let i = -2; i <= 2; i++) ray(hand, at(to, 1.9, i * .35), sun, i ? .8 : 2.63);
    wave(hand, white, 1.31, .4, PI / 2);
    flash(to, gold, 1.44);
    spray(to, sun, 31, 1.28, 0, 1.4);
  },
  dream_coil({to, at, p, orbit, wave, bolt, crystal}) {
    for (let i = 0; i < 3; i++) {
      const a = tau * i / 3 + p * 2;
      const point = at(to, .91 * cos(a), .91 * sin(a));
      crystal(point, pink, .24, a);
      bolt(point, to, .63);
    }
    orbit(to, pink, 4, .99, -1.73);
    wave(to, violet, 1.36, 1, 0, .16);
  },
  phase_shift({from, wave, p, crystal, hit, at, local, ctx, r, poly, star}) {
    wave(from, pink, 1.14, .34, 1.53);
    wave(from, violet, .96, .28, 1.53, .13);
    const split = env(p, -.25, .04, .16, .63);
    local(from, r * split, .18, () => {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, side);
        const color = side < 0 ? ice : pink;
        poly([0,-1.48, .32,-.42, .16,-.21, .37,.07, 0,1.49], carbon);
        poly([0,-1.49, .3,-.42, .12,-.18, .34,.1, 0,1.49, .22,.16, .06,-.17, .19,-.45], color);
        poly([.12,-1.31, .26,-.67, .19,-.82], white);
        poly([.33,-.68, .49,-.32, .28,-.05, .38,-.34], color);
        ctx.restore();
      }
      star(0, 0, .59, .14, white);
    });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4 + p * 4;
      crystal(at(from, .77 * cos(a), .89 * sin(a)), i % 2 ? pink : ice, (.04 + hit * .09), a);
    }
  },
  psionic_trap({to, sigil, slash, crystal, p, hit, wave}) {
    crystal(to, pink, .66 * (1 - hit), -.57 + p);
    sigil(to, pink, 4, .77, -p * 3);
    sigil(to, violet, 4, .63, p * 3);
    slash(to, .22, pink, 1.12, .1);
    wave(to, pink, 1.43);
  },
  time_lapse({from, to, reticle, line, at, p, r, wave, heal}) {
    reticle(from, ice, .84, 0);
    for (const k of [7, 21]) line(...from, ...at(from, .57 * sin(k * p), .57 * cos(k * p)), sun, r * .026);
    wave(to, ice, 1.33, .74, -.36, .14);
    heal(from, ice, 5);
  },
  spell_steal({from, to, stream, along, crystal, at, p, orbit}) {
    stream(from, to, mint, 3, .26, true);
    for (let i = 0; i < 7; i++) {
      const q = (i / 7 + p + 1) % 1;
      crystal(at(along(to, from, q), 0, .32 * sin(PI * q * 3)), venom, .125, q * 7);
    }
    orbit(from, mint, 4, .83, -1.85);
  },
  fortunes_end({hand, to, at, ray, p, orbit, flash}) {
    for (let i = -1; i <= 1; i++) {
      orbit(at(to, 0, .26 * i), gold, 5, .94 - .33 * smooth(p, -.1, .34), 2, .11 * i);
    }
    ray(hand, to, mint, .67);
    flash(to, sun, .85);
  },
  sunder({to, from, at, along, hit, stream, crystal, wave}) {
    stream(at(from, 0, -.16), at(to, 0, .16), mint, 3, .17);
    stream(at(to, 0, -.16), at(from, 0, .16), red, 3, .17);
    crystal(along(from, to, hit), red, .29, 1.48);
    crystal(along(to, from, hit), mint, .29, 1.48);
    wave(from, mint, .78);
    wave(to, red, .78);
  },
  guardian_angel({ink, from, at, poly, local, r, orbit, heal, burst, flash, p}) {
    for (const k of [-1, 1]) {
      local(from, r, 0, () => {
        ink.ctx.scale(k * (.49 + .51 * burst), 1);
        for (let i = 0; i < 8; i++) {
          const y = .74 - i * .132;
          const x = .99 + i * .122;
          const tip = y - .2 - i * .107 + .12 * sin(p * 6 + i * .4);
          poly([.23,.4, .56,y - .13, x,tip, x - .24,tip + .38, .75,y + .14, .41,.56], carbon);
          poly([.28,.4, .56,y - .065, x,tip, x - .27,tip + .32, .74,y + .055, .39,.49], gold);
          poly([.32,.39, .59,y - .054, x,tip, x - .31,tip + .22, .78,y], white);
        }
      });
    }
    orbit(at(from, 0, -.88), sun, 3, .49, .73);
    flash(from, gold, .65);
    heal(from, sun, 10);
  },
  borrowed_time({from, orbit, reticle, p, sigil, heal, phase}) {
    reticle(from, ice, .92, p * .46);
    sigil(from, blue, 3, .57, p);
    sigil(from, ice, 3, .57, p + PI);
    orbit(from, mint, 8, 1.08, -1, -1.3);
    if (phase === 'trigger') heal(from);
  },
  elder_dragon_form({hand, from, to, ray, flames, at, spray, flash}) {
    flames(from, ember, 21, 1.34);
    for (let i = -1; i <= 1; i++) ray(at(hand, 0, -.22), at(to, 0, .28 * i), i ? ember : gold, 1.73);
    flames(to, gold, 20, .85);
    spray(to, ember, 34, 1.13, .03, 1.37);
    flash(to, ember, .77);
  },

  // Machines and the pit
  rearm({from, hand, reticle, p, orbit, bolt, wave}) {
    reticle(from, gold, .86, Math.floor(p * 8) * PI / 12, 18);
    reticle(hand, ice, .43, -p * 4.71);
    orbit(from, ice, 3, 1.12, 2.2);
    bolt(hand, from, .61);
    wave(from, ice, 1.05, .4);
  },
  remote_mines({to, at, spray, wave, flames, debris, flash}) {
    for (let i = -1; i <= 1; i++) {
      const a = at(to, i * .58, .49 - .22 * cos(i));
      wave(a, ember, .98, 1, 0, .115 * (i + 1));
      flames(a, ember, 10, .91);
      spray(a, gold, 19, 1.44, -1.52, PI);
    }
    flash(to, gold, 1.02);
    debris(to, true, .78);
  },
  assassinate({hand, to, at, reticle, ray, p, rise, spray, flash}) {
    reticle(to, red, 1.25 - rise * .74, 0);
    if (p > -.13) ray(at(hand, -.32, -.1), at(to, 1.85, -.14), gold, .71);
    spray(to, gold, 28, 1.26, 0, 1.36);
    flash(to, sun, .76);
  },
  boss_slam({ink, mid, at, wave, burst, spray, flash, r, hit}) {
    const pit = at(mid, .38, .89);
    for (let i = 0; i < 10 && burst > 0; i++) {
      const path = [pit];
      const a = -PI * i / 9;
      const reach = burst * (1.4 + .94 * random(i + .1));
      for (let k = 1; k <= 5; k++) {
        const d = k * reach / 5;
        const shift = (k % 2 ? 1 : -1) * .13 * random(k + i) * burst;
        path.push(at(pit, d * cos(a) - shift * sin(a), d * sin(a) + shift * cos(a)));
      }
      stroke(ink, path, r * .051 * (1 - hit) * burst, ember, i, sun);
    }
    wave(pit, ember, 2.34, .4);
    flash(pit, gold, 1.41);
    spray(pit, ember, 58, 2.11, -PI / 2, PI);
  },
  boss_bash({to, at, star, wave, debris, r, hit, orbit}) {
    star(...to, .81 * r * (1 - hit), .96 * r * (1 - hit), gold);
    wave(to, red, 1.07, .77, -.57);
    orbit(at(to, 0, -.6), gold, 5, .52, 2);
    debris(to, true, .62);
  },
  boss_spell_block({from, sigil, orbit, wave, p, debris}) {
    sigil(from, gold, 6, .91, .52);
    sigil(from, ember, 6, .64, -p);
    orbit(from, gold, 4, 1.09, 1.53, -1.27);
    debris(from, false, .54);
    wave(from, gold, 1.26);
  },
  boss_ult({from, at, crystal, flames, burst, wave, orbit}) {
    for (let i = -2; i <= 2; i++) {
      crystal(at(from, .28 * i, .1 - .97 * burst + .13 * Math.abs(i)), gold, .26, i * .22);
    }
    flames(from, red, 12, 1.24);
    orbit(from, ember, 5, 1.02, .87);
    wave(from, red, 1.33, .37);
  }
};

export function seal(ink, code, x, y, time, size = 1) {
  const {ctx, unit, line, circle, flare, star, poly} = ink;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(unit * size, unit * size);
  const color = code === 'remote_mines' ? ember : code === 'dream_coil' ? violet : pink;
  const pulse = .5 + .5 * sin(time * 5);
  flare(0, 0, 54, color, .54 + .37 * pulse);
  // A planted trap is a small, legible stamp. Reserve the full signature
  // and impact rays for the turn the engine actually detonates it.
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, tau);
  ctx.fillStyle = '#140b1cee';
  ctx.fill();
  arc(ink, 20, -.3, 3.36, 3.6, color);
  arc(ink, 21, -3.19, 2.77, 2.8, color, 3);
  if (code === 'remote_mines') {
    circle(-1, 2, 9, gold, 3);
    poly([-5,-10, 4,-12, 5,-6, -3,-5], gold);
    line(1, -11, 8, -16, white, 2);
    star(9, -16, 4 + 6 * pulse, 6 + 5 * pulse, white);
  } else if (code === 'dream_coil') {
    ctx.rotate(time * 1.2);
    for (let i = 0; i < 3; i++) {
      circle(0, -7, 7.5, ice, 2.3, -.83, 3.61);
      ctx.rotate(tau / 3);
    }
    star(0, 0, 4, 6, white);
  } else {
    poly([0,-15, 12,0, 0,15, -12,0], color + '85', white, 1.5);
    poly([0,-9, 6,0, 0,9, -6,0], carbon);
    star(0, 0, 2 + pulse, 6, white);
  }
  ctx.restore();
}

// Keep the control on the affected portrait until a saved turn clears it.
// The text labels in the HUD remain readable even with motion disabled.
export function controlMarks(ink, statuses, left, time) {
  if (!statuses) return;
  const {ctx, W, H, unit, circle, line, star, poly, flare} = ink;
  const {stunned, silenced, disarmed} = statuses;
  if (!(stunned || silenced || disarmed)) return;
  ctx.save();
  if (!left) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  if (stunned) {
    ctx.save();
    ctx.translate(W * .265, H * .217);
    ctx.scale(unit, unit);
    ctx.rotate(-.11);
    for (let i = 0; i < 3; i++) {
      const a = time * 3.2 + i * tau / 3;
      ctx.save();
      ctx.scale(1, .23);
      circle(0, 0, 72, '#372239', 8, a - 1.6, a);
      circle(0, 0, 72, gold, 4, a - 1.6, a);
      ctx.restore();
      const x = 72 * cos(a), y = 16.56 * sin(a), size = 11 + 4 * sin(a);
      flare(x, y, 30, gold, .76);
      star(x, y, size * 1.35, size * 1.55, '#492115');
      star(x, y, size, size * 1.2, sun);
    }
    ctx.restore();
  }
  if (silenced || disarmed) {
    ctx.save();
    ctx.translate(W * .386, H * .49);
    ctx.scale(unit, unit);
    if (silenced) {
      flare(0, 0, 58, violet, .72);
      circle(0, 0, 26, '#271138d9', 12);
      circle(0, 0, 27, '#e4baff', 2.8);
      for (let x = -12; x <= 12; x += 6) {
        const y = 6 + 7 * Math.abs(sin(time * 3 + x * .14));
        line(x, -y, x, y, '#ffeaff', 3);
      }
      line(-22, 22, 22, -22, '#3c0852', 8);
      line(-22, 22, 22, -22, '#ffd6ff', 3.5);
    }
    if (disarmed) {
      if (silenced) ctx.translate(0, 65);
      ctx.rotate(.63);
      flare(0, 0, 54, red, .66);
      const blade = '#ffe2d7';
      const split = 4 + 2 * sin(time * 3.3);
      poly([-6, -split, -6, -23, 0, -33, 6, -23, 6, 2 - split, 0, -4 - split], blade, '#7e1835', 2);
      poly([-6, split, 0, split - 4, 6, split + 2, 6, 15, -6, 15], blade, '#7e1835', 2);
      line(0, 16, 0, 32, blade, 5);
      line(-16, 16, 16, 16, blade, 5);
      star(-8, 0, 18, 5, white);
    }
    ctx.restore();
  }
  ctx.restore();
}

export function drawTrack(ink, track, elapsed, {event, shot}) {
  const {code, phase, side, time, length} = track;
  const p = (elapsed - time) / length;
  if (p < (phase === 'charge' ? -1 : phase === 'cast' ? -.34 : -.15) || p > 1) return;
  if (!Object.hasOwn(moves, code)) return;
  const {ctx, W, H} = ink;
  const t = elapsed / 1000;
  const fx = brush(ink, p, t, phase);
  ctx.save();
  if (side === 'right') {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  ctx.globalCompositeOperation = 'source-over';
  if (phase === 'charge') {
    const q = env(p, -.98, -.39, .38, 1);
    if (code === 'assassinate') fx.reticle(fx.to, red, (1.6 - .95 * q) * q, t);
    else {
      const light = code === 'illuminate' ? gold : ice;
      ctx.globalAlpha *= q;
      fx.orbit(fx.hand, light, 3, 1.26 - .54 * q, -1.6, -.49);
      fx.sigil(fx.hand, light, 6, q * .55, -t);
      fx.flare(...fx.hand, fx.r * q, light);
    }
  } else if (phase === 'plant') {
    seal(ink, code, W * lerp(.41, .71, fx.travel), H * (.71 - .28 * sin(fx.travel * PI)), t, 1.8 - fx.hit);
  } else if (phase === 'cast' && shot.evaded && !shot.landed) {
    ctx.globalAlpha *= fx.power;
    fx.slash(fx.at(fx.to, .07, -.61), -.27, ice, .88);
    fx.orbit(fx.to, blue, 2, .95 + fx.hit, -1.83, -.63);
  } else {
    ctx.globalAlpha *= fx.power * (phase === 'pulse' ? .54 : phase === 'trigger' ? .8 : 1);
    const restorative = event.after[side].hp > event.before[side].hp;
    if (phase === 'cast' && shot.blocked && !shot.landed) {
      // Stop at the guard. A protected portrait should not show a direct hit.
      const guard = fx.along(fx.hand, fx.to, .65);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, guard[0], H);
      ctx.clip();
      moves[code]({...fx, phase, restorative});
      ctx.restore();
      fx.wave(guard, ice, 1.18, .33, 1.72);
      fx.spray(guard, ice, 17, .9, PI, 2.84);
    } else moves[code]({...fx, phase, restorative});
  }
  ctx.restore();
}

