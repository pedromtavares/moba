import {clamp, env, lerp, out, random, smooth, span} from './ink.js';

const {PI, cos, sin, min, max, hypot} = Math;
const tau = 2 * PI;
const ember = '#ff5e21', red = '#ff2147', gold = '#ffc34d', sun = '#fff2b2';
const ice = '#6ce6ff', blue = '#338fff', violet = '#9750ff', pink = '#ff53df';
const mint = '#41ffbf', venom = '#adff41', steel = '#a4bcdd';
const white = '#fff9e8';

// Each track has a local clock. Zero is the point of contact. Coordinates
// are mirrored for right-side casts, independently of the main camera.
function brush(ink, p, time, phase) {
  const {ctx, W, H, unit, slim, circle, line, poly, star, flare, energy, shards} = ink;
  const travel = smooth(p, -.33, .02);
  const rise = span(p, -.34, 0);
  const hit = clamp(p);
  const burst = out(hit);
  const power = env(p, -.34, -.14, .43, .93);
  const r = min(W * .18, H * .34) * (['trigger', 'pulse'].includes(phase) ? .74 : 1);
  const from = [W * .285, H * .49];
  const to = [W * .718, H * .485];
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

  function flash(a, color, size = 1) {
    const k = env(p, -.075, .012, .085, .51) * size;
    if (k <= 0) return;
    flare(...a, 1.55 * r * k, color, .89);
    star(...a, 1.53 * r * k, .25 * r * k, color);
    star(...a, 1.22 * r * k, .185 * r * k, white);
    star(...a, .085 * r * k, .97 * r * k, white);
  }

  function wave(a, color, size = 1, flatten = 1, tilt = 0, delay = 0) {
    const q = span(p, delay - .035, delay + .74);
    if (!q || q === 1) return;
    local(a, 1, tilt, () => {
      ctx.scale(1, flatten);
      ctx.globalAlpha *= (1 - q) ** 1.3;
      const d = r * (.04 + out(q) * size);
      circle(0, 0, d, color + '6f', 18 * unit);
      circle(0, 0, d, color, 6 * unit);
      circle(0, 0, d * .974, white, 2 * unit);
      for (let i = 0; i < 8; i++) circle(0, 0, d * 1.08, color, unit * 1.6, i * .8 + q, i * .8 + q + .44);
    });
  }

  function orbit(a, color, n, size, speed = 1, tilt = 0) {
    local(a, size, tilt, () => {
      ctx.scale(1, .52);
      const turn = p * speed * 3.3;
      for (let i = 0; i < n; i++) {
        const angle = turn + i * tau / n;
        circle(0, 0, r, color + '84', unit * 9, angle, angle + 4 / n);
        circle(0, 0, r, white, unit * 1.8, angle, angle + 2 / n);
        const x = r * cos(angle), y = r * sin(angle);
        star(x, y, 12 * unit, 28 * unit, color);
        flare(x, y, 24 * unit, color);
      }
    });
  }

  function spray(a, color, count = 24, length = 1, direction = 0, arc = tau) {
    for (let i = 0; i < count; i++) {
      const q = span(p, random(i + .02) * .15 - .05, .48 + .46 * random(i + 8));
      if (!q || q === 1) continue;
      const angle = direction + (random(i * 3.75) - .5) * arc;
      const d = out(q) * length * (.32 + random(i + .18) * 1.22);
      const end = at(a, cos(angle) * d, sin(angle) * d + q * q * .38);
      const start = at(end, -cos(angle) * .17 * (1 - q), -sin(angle) * .17 * (1 - q));
      line(...start, ...end, i % 3 ? color : white, (1 - q) * (i % 4 + 1) * unit);
      if (i % 5 === 0) flare(...end, (1 - q) * unit * 25, color, .76);
    }
  }

  function slash(a, angle, color, size = 1, delay = 0) {
    const q = span(p, delay - .15, delay + .56);
    if (!q || q === 1) return;
    local(a, size, angle, () => {
      const l = r * 1.82;
      const start = lerp(-l, l, smooth(q, .23, 1)), end = lerp(-l, l, out(q * 2.91));
      const w = unit * 11 * sin(PI * Math.sqrt(q));
      const x = lerp(start, end, .54);
      poly([start, 0, x, -w * 2, end + w, -w, x, w * 2], color + '9e');
      poly([start, 0, x, -w, end, 0, x, w], color);
      poly([start, 0, x, -w * .55, end, 0, x, w * .22], white);
      flare(x, 0, 8 * w, color, .75);
    });
  }

  function stream(a, b, color, count = 3, width = .14, reverse = false) {
    const main = reverse ? 1 - hit : travel;
    const end = along(a, b, main);
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const offset = (x, y) => [x - sin(angle) * y, cos(angle) * y];
    for (let i = 0; i < count; i++) {
      const path = [];
      for (let j = 0; j <= 26; j++) {
        const f = j / 26;
        const q = along(a, end, f);
        const wave = sin(i * tau / count + f * 10 - p * 14) * sin(f * PI) * width;
        const [dx, dy] = offset(0, wave * r);
        path.push(q[0] + dx, q[1] + dy);
      }
      poly(path, null, color + '65', 10 * unit, false);
      poly(path, null, i === 0 ? white : color, (i === 0 ? 1.9 : 3) * unit, false);
    }
    flare(...end, .41 * r, color);
  }

  function ray(a, b, color, size = 1) {
    const q = env(p, -.29, -.015, .11, .58) * size;
    const tip = along(a, b, travel);
    const start = along(a, b, smooth(p, .09, .6));
    if (q <= .001) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const [w, c] of [[48, color + '28'], [25, color + '77'], [13, color], [6, white]]) {
      line(...start, ...tip, c, unit * q * w);
    }
    ctx.restore();
    flare(...start, q * r * .58, color, .82);
    star(...start, unit * q * 24, unit * q * 34, white);
    flare(...tip, q * r * .87, color);
  }

  function crystal(a, color, size, angle = 0) {
    local(a, size * r, angle, () => {
      poly([0, -1, .45, 0, 0, 1, -.45, 0], color + 'c4', white, .024);
      poly([0, -1, 0, .02, -.45, 0], white);
      poly([0, 1, 0, .02, .45, 0], '#faf7eaa1');
      flare(0, 0, 1.7, color, .54);
    });
  }

  function sigil(a, color, n = 6, size = 1, rotation = p) {
    local(a, size, rotation, () => {
      const shape = [];
      for (let i = 0; i < n; i++) {
        const angle = tau * i / n;
        const x = cos(angle), y = sin(angle);
        shape.push(x * r, y * r);
        line(x * r, y * r, .56 * x * r, .56 * y * r, color, unit * 2);
        star(x * r, y * r, 9 * unit, 12 * unit, white);
      }
      poly(shape, color + '15', color, unit * 3.4);
      circle(0, 0, r * 1.11, color + 'cb', unit * 1.5);
      circle(0, 0, r * .56, white, unit);
      flare(0, 0, r * .52, color);
    });
  }

  function heal(a, color = mint, count = 7) {
    for (let i = 0; i < count; i++) {
      const q = span(p, .3 * random(i) - .12, .55 + .4 * random(i + 6));
      if (!q || q === 1) continue;
      const [x, y] = at(a, (random(i + 2.26) - .5) * 1.8, .52 - q * 1.15);
      const w = unit * sin(PI * q) * (6 + random(i + 3) * 6);
      flare(x, y, w * 4, color);
      line(x - w, y, x + w, y, white, w * .52);
      line(x, y - w, x, y + w, white, w * .52);
    }
  }

  function flames(a, color, count = 15, size = 1) {
    for (let i = 0; i < count; i++) {
      const q = (random(i * 7.34) + (p + 1) * 1.25) % 1;
      const u = .55 * (random(i + 4) * 2 - 1);
      const h = .66 - 1.45 * q;
      const tip = at(a, size * (u + sin(i + 8 * q) * .19), h * size);
      const w = (1 - q) * 13 * unit;
      poly([...tip, tip[0] - w, tip[1] + w * 3.5, tip[0] + w, tip[1] + w * 4.2], color + 'ce');
      flare(...tip, w * 4.4, color, .85);
    }
  }

  function reticle(a, color, size, rotation, ticks = 12) {
    local(a, size, rotation, () => {
      circle(0, 0, r, color, 2.4 * unit);
      circle(0, 0, r * .72, color + 'a4', unit);
      for (let i = 0; i < ticks; i++) {
        const k = tau * i / ticks;
        const inner = i % 3 === 0 ? .55 : .89;
        line(r * inner * cos(k), r * inner * sin(k), r * 1.16 * cos(k), r * 1.16 * sin(k), white, 2.2 * unit);
      }
      star(0, 0, 12 * unit, 12 * unit, white);
    });
  }

  function bolt(a, b, size = 1, warm = false) {
    if (p > .48) return;
    energy(a, along(a, b, travel), time, (1 - smooth(p, .1, .48)) * size, warm);
  }

  function debris(a, hot, amount = 1) {
    shards(...a, hit * 1.07, hot, amount);
  }

  return {p, ctx, from, to, hand, mid, along, at, hit, rise, burst, travel, power, r, unit,
    flash, wave, orbit, spray, slash, stream, ray, crystal, sigil, heal, flames, reticle, bolt, debris,
    poly, star, line, flare, circle, local, slim};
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
  blade_fury({mid, orbit, p, burst, to, slash}) {
    for (let i = 0; i < 4; i++) {
      orbit(mid, i % 2 ? ember : gold, 4, 1.22 + i * .17 + burst * .37, 4.5, -.3 + i * .16);
    }
    slash(to, -.1 + .4 * sin(p * 14), ember);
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
  rupture({from, to, along, at, line, p, hit, wave, flash}) {
    // A barbed tether with a return pulse.
    for (let i = 0; i < 18; i++) {
      const a = along(from, to, i / 18), b = along(from, to, (i + 1) / 18);
      const dy = sin(i * 3.4 + p * 5) * .15;
      line(...a, ...at(b, 0, dy), red, 3.8);
      line(...at(b, 0, dy), ...b, sun, 1.5);
    }
    wave(along(to, from, hit), red, .54, 1, p);
    flash(to, red);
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
  shuriken_toss({hand, to, along, travel, at, local, crystal, p, spray}) {
    const point = at(along(hand, to, travel), 0, -.31 * sin(travel * PI));
    local(point, 1 - smooth(p, .05, .28), p * 26, () => {
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2;
        crystal(at([0, 0], .14 * cos(a), .14 * sin(a)), steel, .17, a + 1.96);
      }
    });
    spray(to, gold, 21, .82);
  },
  blink_strike({hand, to, wave, slash, stream, at}) {
    wave(hand, violet, .93, .35, PI / 2, -.19);
    wave(to, blue, 1.1, .4, PI / 2);
    stream(hand, to, violet, 6, .028);
    slash(at(to, .17, 0), -1.1, pink, .96, .1);
  },
  walrus_punch({to, at, hit, crystal, burst, flash, debris, wave}) {
    for (let i = -4; i <= 4; i++) {
      crystal(at(to, i * .23, .64 - burst * (.76 + .36 * cos(i * 3))),
        ice, (.33 + .15 * cos(i)) * (1 - hit), .18 * i);
    }
    wave(to, ice, 1.57, .53, -.43);
    flash(to, ice, 1.13);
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
  decay({to, at, from, crystal, hit, burst, heal, spray}) {
    for (let i = -3; i <= 3; i++) {
      crystal(at(to, i * .21, .94 - .58 * burst), venom, (.36 + .31 * cos(i / 2)) * (1 - hit), -.12 * i);
    }
    spray(to, venom, 19, .95, -PI / 2, 2.22);
    heal(from, venom, 4);
  },
  death_pulse({to, from, wave, heal, stream, flash}) {
    wave(from, mint, 2.74, .78, 0, -.2);
    wave(to, venom, 1.17, .77, 0, .07);
    stream(from, to, mint, 5, .39, true);
    heal(from);
    flash(to, venom, .75);
  },
  feast({to, from, at, crystal, burst, heal, slash}) {
    const gap = (1 - burst) * .55;
    for (let i = -1; i <= 1; i++) {
      crystal(at(to, i * .16, gap), red, .23, 0);
      crystal(at(to, i * .16 + .08, -gap), sun, .18, 0);
    }
    slash(to, 0, red, .43);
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
  mana_shield({from, hand, to, sigil, ray, wave, burst}) {
    sigil(from, ice, 6, .59 + burst * .43);
    wave(from, blue, 1.24);
    ray(hand, to, blue, .74);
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
  shadow_word({to, from, sigil, orbit, p, heal, restorative}) {
    const focus = restorative ? from : to;
    sigil(focus, restorative ? mint : violet, 3, .63, 1.59 + p * .32);
    orbit(focus, restorative ? mint : pink, 3, .91, -1.71, -.6);
    if (restorative) heal(from);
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
  static_link({hand, to, stream, bolt, p, reticle}) {
    stream(hand, to, ice, 2, .13);
    bolt(hand, to, .9);
    reticle(hand, blue, .31, p * 3);
    reticle(to, blue, .43, -p * 3);
  },
  pulse_nova({from, at, wave, bolt, p}) {
    for (let i = 0; i < 3; i++) wave(from, i === 1 ? violet : ice, 3.6, .73, 0, i * .14 - .18);
    for (let i = 0; i < 5; i++) {
      const a = i * tau / 5 + p;
      bolt(from, at(from, 1.37 * cos(a), sin(a)), .57);
    }
  },
  echo_stomp({to, mid, at, spray, wave, debris, burst, line, unit}) {
    for (const a of [at(to, 0, .76), at(mid, 0, .76)]) {
      wave(a, gold, 1.77, .35);
      spray(a, ember, 31, 1.51, -PI / 2, PI);
      for (let i = -2; i <= 2; i++) line(...a, ...at(a, i * .39, -burst * 1.18 * random(i + .69)), sun, unit * 2);
    }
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
  phase_shift({from, wave, p, crystal, hit, at}) {
    wave(from, pink, 1.14, .34, 1.53);
    wave(from, violet, .96, .28, 1.53, .13);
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
  guardian_angel({from, at, poly, orbit, heal, burst, flash}) {
    for (const k of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const y = .42 - i * .096;
        const tip = at(from, k * (.6 + i * .098) * (.62 + burst * .38), y - i * .07);
        poly([...at(from, k * .27, y + .31), ...tip, ...at(tip, -.28 * k, .34)], '#ffdc7fa9', white, 1.2);
      }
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
  boss_slam({mid, at, wave, burst, line, spray, flash, unit}) {
    const pit = at(mid, .38, .89);
    for (let i = 0; i < 14; i++) {
      let last = pit;
      const a = -PI * i / 14;
      for (let k = 1; k <= 6; k++) {
        const d = .34 * k * burst;
        const next = at(pit, d * cos(a) + random(k + i) * .14, d * sin(a) + random(k * i) * .15);
        line(...last, ...next, ember, unit * (7 - k));
        line(...last, ...next, sun, unit);
        last = next;
      }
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
  flare(0, 0, 46, color, .53 + .25 * sin(time * 5));
  circle(0, 0, 20, color, 2);
  if (code === 'remote_mines') {
    circle(0, 0, 10, gold, 4);
    line(0, -11, 8, -17, white, 2);
    star(8, -17, 8, 9, gold);
  } else if (code === 'dream_coil') {
    ctx.rotate(time * 2);
    for (let i = 0; i < 3; i++) {
      circle(0, -7, 7, ice, 2);
      ctx.rotate(tau / 3);
    }
  } else {
    ctx.rotate(time * .8);
    poly([0, -16, 12, 0, 0, 16, -12, 0], color + '85', white, 1.4);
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
    ctx.translate(W * .353, H * .48);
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

export function drawTrack(ink, track, elapsed, event) {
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
  if (phase === 'charge') {
    const aim = code === 'assassinate';
    const q = env(p, -.98, -.39, .38, 1);
    if (aim) fx.reticle(fx.to, red, (1.6 - .95 * q) * q, t);
    else ink.charge(...fx.hand, fx.r * .82, t, q, code === 'illuminate');
  } else if (phase === 'plant') {
    seal(ink, code, W * lerp(.41, .71, fx.travel), H * (.71 - .28 * sin(fx.travel * PI)), t, 1.8 - fx.hit);
  } else if (phase === 'cast' && ['Miss', 'Evaded'].includes(event.flag) && event.damage === 0) {
    ctx.globalAlpha *= fx.power;
    fx.slash(fx.at(fx.to, .07, -.61), -.27, ice, .88);
    fx.orbit(fx.to, blue, 2, .95 + fx.hit, -1.83, -.63);
  } else {
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha *= fx.power * (phase === 'pulse' ? .54 : phase === 'trigger' ? .8 : 1);
    const restorative = event.after[side].hp > event.before[side].hp;
    moves[code]({...fx, phase, restorative});
  }
  ctx.restore();
}

