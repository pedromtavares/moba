// Comic drawing primitives. All geometry is in CSS pixels, including on high-DPI screens.
const {sin, cos, abs, PI, round, floor, max, min, hypot} = Math;
const TAU = PI * 2;
export const clamp = (v, a = 0, b = 1) => min(b, max(v, a));
export const lerp = (a, b, f) => a + (b - a) * f;
export const ease = x => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = (t, a, b) => ease(span(t, a, b));
export const env = (t, a, b, c, d) => smooth(t, a, b) * (1 - smooth(t, c, d));
export const out = x => 1 - (1 - clamp(x)) ** 3;
export const random = x => {
  const f = sin(77.772 * x + 1.7263) * 3893.829;
  return f - floor(f);
};
const caps = '"Faultline Press",Impact,Haettenschweiler,"Arial Black",sans-serif';

export function createInk(ctx, W, H, dpr = 1) {
  const unit = clamp(min(W / 760, H / 442), .50, 1.36);
  const slim = W < H * 1.45;

  function poly(p, fill, stroke, weight = 1, closed = true) {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    if (closed) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = weight;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  const line = (x, y, x1, y1, ink, thick = 1) => poly([x, y, x1, y1], null, ink, thick, false);

  function shade(x, y, w, h, stops, horizontal = false) {
    const gradient = ctx.createLinearGradient(x, y, horizontal ? x + w : x, horizontal ? y : y + h);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, w, h);
  }

  function flare(x, y, r, color, a = 1) {
    if (r < 1 || a < .01) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(.26, color + '69');
    g.addColorStop(1, color + '00');
    ctx.save();
    ctx.globalAlpha *= clamp(a);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  function star(x, y, rx, ry, color) {
    poly([x - rx, y, x - rx * .08, y - .1 * ry, x, y - ry, x + rx * .08, y - .1 * ry, x + rx, y, x + rx * .08, y + .08 * ry, x, y + ry, x - rx * .08, y + .08 * ry], color);
  }

  function circle(x, y, r, col, weight = 1, a = 0, b = TAU) {
    ctx.beginPath();
    ctx.arc(x, y, r, a, b);
    ctx.strokeStyle = col;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  function screen() {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
  }
  const over = () => ctx.restore();

  function halftone(p, alpha = 1) {
    if (!ctx.dots) {
      const pat = document.createElement('canvas');
      pat.width = pat.height = 12;
      const c = pat.getContext('2d');
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
        c.beginPath();
        c.arc(1.6 + 6 * x + 2.05 * y, 2 + 6 * y, 1.34, 0, TAU);
        c.fillStyle = '#180d24';
        c.fill();
      }
      ctx.dots = ctx.createPattern(pat, 'repeat');
    }
    ctx.save();
    ctx.globalAlpha *= clamp(alpha * .76);
    ctx.fillStyle = ctx.dots;
    poly(p, ctx.dots);
    ctx.restore();
  }

  function inkRays(x, y, t, weight, bias = 1) {
    if (weight < .01) return;
    const len = hypot(W, H) * .92;
    ctx.save();
    ctx.globalAlpha *= clamp(weight) * .76;
    for (let i = 1; i <= 144; i++) {
      const angle = TAU * random(i * 2.61);
      const vx = cos(angle),
        vy = sin(angle);
      const r = (.13 + .28 * random(i + 10) + .073 * ((t + i * .83) % 1)) * len * bias;
      const ancho = (i % 4 ? .005 : .012) * (.28 + random(i + .63));
      const col = i % 4 === 0 ? '#0e0612f4' : i % 4 === 1 ? '#ffefd6b3' : i % 4 === 2 ? '#0b112279' : '#fffff380';
      poly([x + r * vx, y + r * vy, x + len * (vx + ancho * vy), y + len * (vy - ancho * vx), x + len * (vx - ancho * vy), y + len * (vy + ancho * vx)], col);
    }
    ctx.restore();
  }

  function energy(start, end, t, scale = 1, gold = false) {
    const [x, y] = start,
      [u, v] = end,
      D = hypot(u - x, v - y) || 1;
    const nx = (v - y) / D,
      ny = (x - u) / D;
    const color = gold ? '#ffab4c' : '#6ecaff',
      width = max(1.1, unit * scale);
    for (let i = 0; i < 3; i++) {
      const a = [x, y];
      const key = 11 * i + floor(t * 24) * .576;
      for (let j = 1; j < 20; j++) {
        const f = j / 20;
        const off = (.67 * random(j + key) + .33 * random(j - 1 + key) - .5) * sin(f * PI) * min(85 * unit, D * .16) * (i === 0 ? .57 : 1.18);
        const ax = lerp(x, u, f) + off * nx,
          ay = lerp(y, v, f) + off * ny;
        a.push(ax, ay);
        if (j % 5 === 2) {
          const branch = [ax, ay];
          const sign = random(key + j + .31) < .5 ? -1 : 1;
          for (let k = 1; k <= 4; k++) {
            const l = D * sign * (.015 + .018 * random(key + j * k)) * k;
            branch.push(ax + l * nx + (u - x) * k * random(j + k + key) * .029, ay + l * ny + (v - y) * k * random(j + k + key) * .029);
          }
          poly(branch, null, (gold ? '#ffda9e' : '#a4e3ff') + 'c0', width * .38, false);
        }
      }
      a.push(u, v);
      poly(a, null, color + '63', width * (i === 0 ? 4 : 1.83), false);
      poly(a, null, i === 2 ? '#ffe6ab' : '#fffefa', width * (i === 0 ? 1.42 : .63), false);
    }
  }

  function dust(t, hot, weight = 1) {
    const n = slim ? 28 : 50;
    const direction = hot ? 1 : -1;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 1; i <= n; i++) {
      const r = random(i * 3.18);
      const z = .5 + r * r * 1.85;
      const rise = t * (.026 + r * .055);
      const fy = ((random(i + .84) + (hot ? -1 : 1) * rise) % 1 + 1) % 1;
      const px = (hot ? 0 : W) + direction * (W * ((random(i + .51) + rise * .22) % 1) + sin(t * 1.4 + i) * 9 * z);
      const py = fy * H;
      const a = weight * (.15 + .5 * random(i + .9)) * sin(fy * PI);
      ctx.globalAlpha = a;
      const l = unit * (hot ? 5.8 : 3.6) * z;
      const col = hot ? i % 3 ? '#ffb74c' : '#ffe6a6' : i % 3 ? '#99d6ff' : '#ffffff';
      if (i % 7 === 0) flare(px, py, l * 2.13, col, .7);
      if (i % 10 === 0) star(px, py, l, l * 1.1, col);else poly([px, py, px + l * .22, py - l * .43, px + l * direction * .67, py - l, px - .65 * l * .33, py - .26 * l], col);
    }
    ctx.restore();
  }

  function charge(x, y, r, t, power, hot) {
    if (power <= .01 || r < 3) return;
    const color = hot ? '#ff9025' : '#62d6ff',
      bright = hot ? '#fff2b6' : '#e1faff';
    screen();
    ctx.globalAlpha *= power;
    flare(x, y, r * 1.5, color, .92);
    ctx.save();
    ctx.translate(x, y);
    for (let j = 0; j < 2; j++) {
      ctx.save();
      const tilt = (j ? 1 : -1) * .591 + t * .28;
      ctx.rotate(tilt);
      ctx.scale(1, j ? .52 : .77);
      const rad = r * (.94 + .13 * j + .07 * cos(t * 7));
      if (hot) {
        circle(0, 0, rad, color, 1.6 * unit);
        circle(0, 0, rad * .93, '#ffefc2b6', .82 * unit);
      }
      for (let k = 0; k < 6; k++) {
        const theta = k * TAU / 6 + t * (j ? -1 : 1) * 1.55;
        const a = rad * cos(theta),
          b = rad * sin(theta);
        circle(0, 0, rad + (j ? 2 : 4), k % 3 ? color : bright, unit * (k % 2 ? 1 : 2), theta, theta + .37);
        if (hot) {
          line(a, b, rad * cos(theta + TAU / 3), rad * sin(theta + TAU / 3), '#ffe7a48b', max(.5, unit * .68));
          star(a, b, r * .043, r * .066, '#fff9d7');
        }
      }
      ctx.restore();
    }
    ctx.restore();
    const count = slim ? 27 : 48;
    for (let i = 0; i < count; i++) {
      const q = (random(i + .129) + t * .91) % 1;
      const theta = random(i * 1.8) * TAU + (hot ? t : -t) + q * .5;
      const last = (1.57 - q * 1.31) * r;
      const a = x + cos(theta) * last,
        b = y + sin(theta) * last;
      const tail = last + .09 * r * random(i + 4);
      line(a, b, x + cos(theta - .06) * tail, y + sin(theta - .06) * tail, i % 2 ? bright : color, unit * (1 + .8 * random(i)));
    }
    flare(x, y, r * .69, bright, hot ? .8 : .46);
    if (hot) {
      star(x, y, r * .85, r * .72, '#fffad9');
      flare(x, y, r * .27, '#fffef3', 1);
    }
    over();
  }

  // Debris is projected from a burst in space, with a different flight and spin for each fragment.
  function shards(x, y, t, hot, amount = 1, drift = 1) {
    if (t < 0 || t >= 1) return;
    const n = round((hot ? 101 : 63) * amount);
    const s = 1 - (1 - t) ** 2.62;
    ctx.save();
    const opacity = ctx.globalAlpha * (1 - smooth(t, .48, 1)) * clamp(t * 27);
    for (let i = 0; i < n; i++) {
      const seed = (i + 1) * 1.91;
      const phi = random(seed) * TAU,
        dist = (.05 + .87 * random(seed + .11)) * min(H, W * .65);
      const vz = (random(seed + .43) - .5) * 1.48;
      const depth = 1 / (1 - vz * s);
      const dx = cos(phi) + drift * .32,
        dy = sin(phi) * .79 - .097;
      const x1 = x + dx * dist * s * depth,
        y1 = y + (dy * dist * s + t * t * H * .14) * depth;
      if (x1 < -60 || x1 > W + 60 || y1 < -60 || y1 > H + 60) continue;
      const size = (hot ? .55 : 1.2) * (.95 + random(seed * 3.22) * 3.68) * depth * unit;
      ctx.globalAlpha = opacity * (.36 + .64 * random(seed * 3.2));
      if (hot || i % 3 === 1) {
        const l = size * (2.9 + random(i + 1.3) * 7.1) * (1 - .63 * t);
        if (i % 6 === 1) flare(x1, y1, size * 4, hot ? '#ff921c' : '#8edefd');
        poly([x1 + l * dx, y1 + l * dy, x1 - size * dy, y1 + size * dx, x1 - l * dx, y1 - l * dy, x1 + size * dy, y1 - size * dx], hot ? i % 4 ? '#ffc25c' : '#fffbcc' : '#d5f5ff');
      } else {
        const spin = phi + (random(seed + 5.2) - .5) * t * 6;
        const u = cos(spin) * size,
          v = sin(spin) * size;
        const width = .29 + abs(sin(spin + t * 7)) * .84;
        const l = 1.12 + random(i + 7.26) * 2.11;
        const ax = x1 + u * l,
          ay = y1 + v * l,
          bx = x1 - u * l * 1.45,
          by = y1 - v * l * 1.45;
        poly([ax, ay, x1 - v * width, y1 + u * width, bx, by, x1 - .28 * u, y1 - .28 * v], '#87ccff', '#c2f6ff', .5);
        poly([ax, ay, x1 + v * width * .69, y1 - u * width * .69, bx, by, x1 - .28 * u, y1 - .28 * v], '#ecefff', '#f9fdff', .44);
        line(ax, ay, bx, by, '#ffffff', .74);
      }
    }
    ctx.restore();
  }

  function crackPoints(pivot, slope = .154) {
    const p = [];
    for (let i = 0; i <= 41; i++) {
      const y = H * i / 41;
      const x = pivot + (.47 - y / H) * W * slope + (random(i * 1.29 + .5) - .5) * min(H, W) * (i % 5 ? .021 : .044);
      p.push(x, y);
    }
    return p;
  }

  function fault(path, t, burn = 0, style) {
    ctx.save();
    ctx.lineJoin = 'round';
    poly(path, null, '#110d1dca', 6 * unit, false);
    ctx.globalCompositeOperation = 'lighter';
    for (const k of [-1, 1]) {
      const color = k < 0 ? style?.key || '#ff8a21' : style?.rim || '#36baff';
      ctx.save();
      ctx.translate(1.66 * k * unit, 0);
      ctx.shadowBlur = 13 * dpr;
      ctx.shadowColor = color;
      poly(path, null, color + 'df', unit * (1.7 + burn * 1.87), false);
      poly(path, null, color + '48', unit * (6.2 + burn * 4.2), false);
      ctx.restore();
    }
    poly(path, null, '#fffcea', max(1.46, unit * (2.11 + burn * 1.45)), false);
    for (let i = 6; i < 29; i++) {
      const x = path[i * 2],
        y = path[i * 2 + 1],
        k = i % 2 ? 1 : -1;
      const pulse = .5 + .5 * sin(t * 6 + .856 * i);
      if (i % 3 === 0) flare(x, y, (9 + pulse * 7) * unit, k === 1 ? style?.rim || '#8ddaff' : style?.key || '#ffb345', .63);
      if (i % 4 === 0 || i % 3 === 2) {
        const p = [x, y];
        for (let j = 1; j <= 6; j++) p.push(x + k * unit * (j * 3.96 + random(i + j * .73) * 10), y - H * j * .014 + random(i + j * 2) * 12 * unit);
        ctx.globalAlpha = .37 + pulse * .58;
        poly(p, null, k === 1 ? style?.rim || '#aee3ff' : style?.key || '#ffba6b', unit * .82, false);
        ctx.globalAlpha = 1;
      }
      if (i % 2 === 0) continue;
      for (let j = 1; j <= 4; j++) {
        const life = (random(i + j * 5.174) + t * .72) % 1;
        const l = unit * (8 + random(i * 3 + j) * 13) * (1 - life);
        const px = x + (random(i * j + .26) - .5) * min(W, H * .94) * .284 * life;
        const py = y - life * H * .155 + (j - 1) * 5;
        poly([px, py, px + l * .33, py - l, px + l * .24, py - l * .21], px < x ? '#ffca67dd' : '#a9e3ffce');
      }
    }
    ctx.restore();
  }

  function letter(text, x, y, maxWidth, size, firstColor, secondColor, angle, anchor = 'center', edge = .128) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.transform(1, 0, -.117, 1, 0, 0);
    ctx.font = '400 ' + size + 'px ' + caps;
    ctx.textAlign = anchor;
    ctx.textBaseline = 'middle';
    const actual = min(size, size * maxWidth / max(ctx.measureText(text).width, 1));
    ctx.font = '400 ' + actual + 'px ' + caps;
    const g = ctx.createLinearGradient(0, -actual * .34, 0, actual * .47);
    g.addColorStop(0, firstColor);
    g.addColorStop(1, secondColor);
    const ink = '#100f1c';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ink;
    ctx.lineWidth = actual * edge;
    ctx.strokeText(text, -actual * .05, actual * .104);
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = g;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function jag(a, b, x, y, depth, seed) {
    const path = [];
    for (let i = 0; i <= 32; i++) {
      const u = i / 32;
      path.push(lerp(a, x, u), lerp(b, y, u) + depth * (random(i + seed) - .5) * sin(PI * u));
    }
    return path;
  }

  function edgeMark(upper, lower, t, hot, measure, color = hot ? '#ffb153' : '#aff7ff') {
    for (const p of [upper, lower]) {
      poly(p, null, '#100d18', 6 * unit, false);
      poly(p, null, '#fff7db', unit * 1.8, false);
      for (let j = 1; j < 32; j++) {
        const x = p[j * 2],
          y = p[j * 2 + 1];
        const dir = p === upper ? 1 : -1;
        const len = dir * random(j + .185) * measure * .072;
        const d = hot ? 1 : -1;
        poly([x, y, x + (25 + 13 * random(j + 9)) * unit * d, y - len, x + 5 * unit * d, y + 1], j % 3 === 2 ? '#eee9dab8' : '#150e1adc');
      }
      const u = clamp(t * 1.81 - .11);
      const x = lerp(p[0], p.at(-2), u),
        y = lerp(p[1], p.at(-1), u);
      screen();
      flare(x, y, 53 * unit, color, .98);
      star(x, y, 70 * unit, 8 * unit, '#fffbdf');
      over();
    }
  }

  function inkSides(sides, hot, phase, top = 0, height = H) {
    // Short irregular ink cuts hold the two simultaneous poses apart during a wipe.
    const color = hot ? '#fff0be' : '#d4f6ff';
    for (const [x0, x1] of sides) {
      if (min(x0, x1) > W + 12 || max(x0, x1) < -12) continue;
      const side = [];
      for (let j = 0; j <= 32; j++) {
        const u = j / 32;
        side.push(lerp(x0, x1, u) + unit * (random(j + .63) - .5) * 4, top + height * u);
      }
      poly(side, null, '#0b0812', 7 * unit, false);
      poly(side, null, color, unit * 1.6, false);
      for (let j = 3; j < 32; j += 4) {
        const x = side[2 * j],
          y = side[2 * j + 1];
        const dy = height * (.047 + random(j) * .17);
        const dx = (x1 - x0) * dy / height;
        poly([x - 3 * unit, y, x - 1.6 * unit, y, x - dx - unit * (6 + 13 * random(j * .48)), y - dy], '#0b0710eb');
        poly([x + 2 * unit, y, x + 3 * unit, y, x + dx + 6 * unit, y + dy], color);
      }
      screen();
      const k = clamp(phase);
      const x = lerp(x0, x1, k);
      flare(x, top + height * k, 45 * unit, color, .69);
      star(x, top + height * k, 28 * unit, 6 * unit, color);
      over();
    }
  }
  return {
    ctx,
    W,
    H,
    unit,
    slim,
    poly,
    line,
    shade,
    flare,
    star,
    circle,
    screen,
    over,
    halftone,
    inkRays,
    energy,
    dust,
    charge,
    shards,
    crackPoints,
    fault,
    letter,
    jag,
    edgeMark,
    inkSides
  };
}
