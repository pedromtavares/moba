import {GUARD, STRIKE, GAZE, RECOIL, paint, plate} from './art.js';
import {clamp, env, out} from './ink.js';
import {atmosphere} from './lighting.js';
import {drawTrack} from './effects.js';
import {presence} from './presence.js';
import {foregroundDetail} from './depth.js';

const {min, max, sin, cos} = Math;
const places = {camp: 0, shop: 1, mining: 2, meditation: 3};

function scenery(ink, images, mode, time) {
  const {ctx, W, H, shade, dust, flare} = ink;
  const scene = images.get('places');
  const index = places[mode] ?? 0;
  if (scene) {
    const width = scene.naturalWidth / 2, height = scene.naturalHeight / 2;
    paint(ctx, {image: scene, sx: index % 2 * width + 4, sy: Math.floor(index / 2) * height + 4,
      sw: width - 8, sh: height - 8, x: .5, y: .5}, [0, 0, W, H], [W * .5, H * (.5 + .027 * sin(time * .37))], 1.09);
  }
  shade(0, 0, W, H, [[0, '#04091780'], [.31, '#060e2036'], [1, '#060917e6']]);
  if (mode === 'shop') {
    flare(.23 * W, .67 * H, H * .48, '#ff9238', .19 + .06 * sin(5 * time));
    ctx.fillStyle = '#08091780';
    ctx.fillRect(0, 0, W, H);
  }
  dust(time, index === 1 || index === 2, .63);
  if (mode !== 'camp') atmosphere(ink, mode, time, 0, W);
}

// The existing camp controls define the usable panel, across both the
// stacked phone layout and the two-column team and solo layouts.
function camp(ink, images, mode, units, selected, box, time, intro, shift) {
  const {ctx, W, H, poly, shade, inkSides, dust, inkRays, halftone} = ink;
  const {x, y, width, height} = box;
  if (!width || !height) return;
  const team = units.length === 3;
  const farm = mode === 'mining' || mode === 'meditation';
  let center = x + width * (farm ? .33 : .5);
  const faceY = y + height * (farm ? .41 : .355);
  const panel = (index, x1, x2, focusX) => {
    const active = mode === 'ink' || index === selected;
    const hero = units[index];
    const frame = plate(images, hero.code, hero.dead ? RECOIL : GUARD);
    if (!frame) return;
    const low = min(...x1), high = max(...x2);
    ctx.save();
    const top = team ? y : 0, bottom = team ? y + height : H;
    poly([x1[0], top, x2[0], top, x2[1], bottom, x1[1], bottom]);
    ctx.clip();
    if (hero.dead) ctx.filter = 'grayscale(1)';
    const baseHeight = min(H, max(height * (active ? 1.14 : 1), width * (team ? .24 : .53)));
    const by = clamp(faceY - frame.y * baseHeight, y + height - baseHeight, y);
    const eye = paint(ctx, frame, [low, by, high, by + baseHeight], [focusX + shift * width * .026, faceY],
      1.019 + (1 - intro) * .11 + .012 * sin(time * .7 + index));
    ctx.filter = 'none';
    if (active && !hero.dead && mode !== 'ink') foregroundDetail(ink, frame, hero.code, eye, time, shift);
    if (!active || hero.dead) {
      ctx.fillStyle = hero.dead ? '#11152877' : '#07132c85';
      ctx.fillRect(0, 0, W, H);
      halftone([low, y + height * .48, high, y + height * .73, high, H, low, H], .68);
    }
    shade(0, y, W, height, [[0, '#060c1b52'], [.24, '#0b0d1700'], [.63, '#0408150a'], [1, '#060b19ec']]);
    dust(time + index * .79, index !== 2, active ? .65 : .34);
    if (!hero.dead && active) {
      presence(ink, hero.code, eye, time);
      atmosphere(ink, hero.code, time, low, high - low, y, height);
    }
    ctx.restore();
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 2, y - 1, width + 4, height + 2);
  ctx.clip();
  if (team) {
    // The waiting screen has no interactive roster. Keep its three portraits
    // in the same order, even when the next fighter isn't the middle one.
    const edges = [x, ...(box.cuts || [x + width / 3, x + 2 * width / 3]), x + width];
    const lean = min(.048 * width, .087 * height);
    const cuts = edges.map((edge, i) => i === 0 || i === units.length ? [edge, edge] : [edge + lean, edge - lean]);
    for (let i = 0; i < units.length; i++) {
      const focus = (edges[i] + edges[i + 1]) / 2;
      if (i === selected) center = focus;
      panel(i, cuts[i], cuts[i + 1], focus);
    }
    for (let i = 1; i < units.length; i++) {
      inkSides([cuts[i]], selected === i || selected === i - 1, .5 + .42 * sin(time * .68 + i), y, height);
    }
  } else {
    const spread = width * (farm ? .3 : .436);
    const lean = min(width * .079, H * .095);
    const drift = (1 - intro) * width * .15;
    const cut = v => [v + lean + drift, v - lean + drift];
    const l = cut(center - spread), r = cut(center + spread);
    panel(selected, l, r, center);
    inkSides([l, r], true, .5 + .42 * sin(time * .68));
  }
  inkRays(center, faceY, time, .6 * (1 - intro));
  if (farm) {
    const mining = mode === 'mining';
    const fx = x + width * .779;
    if (mining) ink.shards(fx, faceY * 1.11, (time * .68) % 1, true, .36);
    else ink.charge(fx, faceY, min(height * .22, width * .115), time * .3, .74, false);
  }
  ctx.restore();
}

function cover(ink, images, mode, hero, time, intro, shift, close, preview, pose) {
  const {ctx, W, H, poly, shade, dust, halftone, inkRays, inkSides, flare, unit} = ink;
  const draft = mode === 'draft';
  const boss = mode === 'boss';
  const slim = W < H * 1.61;
  const x = W * (draft && !slim ? .468 : .5);
  const y = H * (draft ? .311 : boss ? .396 : mode === 'ink' ? .32 : .37);
  const q = preview ? preview.elapsed / preview.move.duration : 0;
  const attack = env(q, .08, .28, .57, .93);
  const action = q > .25 && q < .85;
  const main = plate(images, hero.code, close ? GAZE : action ? STRIKE : pose);
  const drift = shift * W * .018 + W * .011 * sin(time * .54);
  const rise = H * .009 * cos(time * .86);
  const focus = x + drift + W * (.024 * attack - .056 * (1 - intro));
  const zoom = 1.036 + .12 * (1 - intro) + .081 * attack;
  if (!draft || close) {
    const eye = paint(ctx, main, [0, 0, W, H], [focus, close ? H * .48 : y + rise], zoom, boss || mode === 'ink');
    if (!close && !action && pose === GUARD) {
      foregroundDetail(ink, main, hero.code, eye, time, shift);
      presence(ink, hero.code, eye, time);
    }
  } else {
    // The middle panel is reserved for the active face. The flanking
    // panels show a follow-through and detail, under the build controls.
    const margin = W * (slim ? .365 : .254);
    const skew = W * (slim ? .053 : .048);
    const l = x - margin, r = x + margin;
    const outer = plate(images, hero.code, action ? GUARD : STRIKE);
    paint(ctx, outer, [0, 0, W, H], [x + W * .055 - drift, H * .46], 1.09, true);
    ctx.fillStyle = '#080e1d82';
    ctx.fillRect(0, 0, W, H);
    halftone([0, 0, W, 0, W, H, 0, H], .49);
    ctx.save();
    poly([l + skew, 0, r + skew, 0, r - skew, H, l - skew, H]);
    ctx.clip();
    const eye = paint(ctx, main, [l - skew, 0, r + skew, H * (slim ? 1 : .841)],
      [focus - .026 * W * attack, y + rise], zoom + .056);
    if (!action && pose === GUARD) {
      foregroundDetail(ink, main, hero.code, eye, time, shift);
      presence(ink, hero.code, eye, time);
    }
    shade(0, H * .45, W, H * .41, [[0, '#080c1a00'], [.57, '#090d1a7d'], [1, '#080c1a']]);
    ctx.fillStyle = '#080c1a';
    ctx.fillRect(0, H * .852, W, H * .148);
    ctx.restore();
    inkSides([[l + skew, l - skew], [r + skew, r - skew]], true, .4 + .4 * sin(time * .72));
  }
  if (mode === 'victory') {
    flare(x, H * .85, H * .57, '#ffb75c', .18);
    ink.shards(x, H * .92, .12 + .62 * ((time * .17) % 1), true, .47);
  }
  if (boss) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    flare(x, H * .78, .62 * H, '#ff3a09', .4 + .08 * sin(3.1 * time));
    ctx.restore();
  }
  atmosphere(ink, hero.code, time, 0, W);
  dust(time, true, .71);
  dust(time + .15, false, .49);
  inkRays(focus, y, time, (1 - intro) * .81 + .26 * attack);
  if (preview) {
    const {move, elapsed} = preview;
    ctx.save();
    // Keep preview effects visible between the two draft control columns.
    ctx.translate(x - W * .315, -H * .04);
    ctx.scale(.63, .89);
    for (const track of move.tracks) drawTrack(ink, track, elapsed, move);
    ctx.restore();
  }
  shade(0, H * .69, W, .31 * H, [[0, '#06091a00'], [1, '#070b19f5']]);
  if (intro < 1 && mode !== 'ink') {
    const edge = (W + 150) * intro;
    poly([edge, 0, W, 0, W, H, edge - 150, H], '#0e1120');
    ink.line(edge, 0, edge - 150, H, '#ffe29b', unit * 3);
  }
}

// All three heroes share the promotion. The canvas is a wide ribbon
// above the crest on phones and a full-height page of eyes on desktop.
function triumph(ink, images, units, time, entering) {
  const {ctx, W, H, unit, poly, shade, jag, edgeMark, dust, star, flare, halftone} = ink;
  const ribbon = H < 200;
  const lean = min(.058 * W, .092 * H);
  const cuts = [0, 1, 2, 3].map(i => {
    const tilt = i === 0 || i === 3 ? 0 : lean;
    return jag(0, H * i / 3 + tilt, W, H * i / 3 - tilt, unit * 8, 11 * i);
  });
  units.forEach((hero, i) => {
    const intro = out((entering - .2 * i) / .6);
    const drift = .011 * sin(time * .91 + i * 2);
    const w = ribbon ? W / 3 : W;
    const h = ribbon ? H : H / 3;
    const x = ribbon ? i * w : 0;
    const y = ribbon ? 0 : h * i;
    const frame = plate(images, hero.code, ribbon ? GUARD : GAZE);
    ctx.save();
    if (ribbon) {
      poly([i ? x + lean : 0, 0, x + w + lean, 0, i === 2 ? W : x + w - lean, H, x - lean, H]);
    } else {
      const lower = cuts[i + 1];
      const panel = [...cuts[i]];
      for (let j = lower.length - 2; j >= 0; j -= 2) panel.push(lower[j], lower[j + 1]);
      poly(panel, '#120f19');
    }
    ctx.clip();
    const center = ribbon ? .5 : .51 - i * .044;
    const eye = paint(ctx, frame, [x - lean, y - lean, x + w + lean, y + h + lean],
      [x + w * (center + drift - (1 - intro) * .09), y + h * (ribbon ? .44 : .53)],
      1.04 + (1 - intro) * .18 + drift);
    shade(x - lean, y - lean, w + lean * 2, h + lean * 2,
      [[0, '#09071891'], [.38, '#0a081100'], [.68, '#190a1200'], [1, '#120b18ac']], true);
    halftone([x, y - lean, x + w * .35, y - lean, x + w * .124, y + h + lean, x, y + h + lean], .68);
    const glint = max(0, cos(1.24 * time - i * .78)) ** 20;
    flare(eye.x, eye.y, h * .46, '#ffc056', .15 + .57 * glint);
    star(eye.x, eye.y, h * glint * .48, h * .04 * glint, '#fff5cf');
    if (intro < 1) {
      const edge = x - lean + (w + 3 * lean) * intro;
      poly([edge, 0, 2 * W, 0, 2 * W, H, edge - lean, H], '#100e19');
      ink.line(edge, 0, edge - lean, H, '#ffe5af', 4 * unit);
    }
    ctx.restore();
  });
  if (ribbon) {
    ink.inkSides([1, 2].map(n => [n * W / 3 + lean, n * W / 3 - lean]), true, entering);
  } else {
    edgeMark(cuts[1], cuts[2], .34 + .26 * sin(time * .88), true, H / 3);
    ink.inkSides([[W - 4 * unit, W * .84]], true, entering);
  }
  dust(time, true, .83);
}

export function story(ink, images, state, time, entering, shift, close, preview, pose = GUARD) {
  const {mode, units, selected, box} = state;
  const {ctx, W, H} = ink;
  const intro = out(entering);
  ctx.save();
  ctx.fillStyle = '#080c18';
  ctx.fillRect(0, 0, W, H);
  if (mode === 'triumph') {
    triumph(ink, images, units, time, entering);
  } else if (mode === 'ink' && units.length === 3) {
    camp(ink, images, mode, units, selected, box, time, intro, shift);
  } else if (mode === 'rival') {
    // Aim challengers in toward the party, with space for the level sash.
    paint(ctx, plate(images, units[0].code, GUARD), [0, 0, W, H], [W * .48, H * .41], 1.065, true);
    ink.halftone([0, .55 * H, W, H, 0, H], .48);
  } else if (Object.hasOwn(places, mode)) {
    scenery(ink, images, mode, time);
    if (mode !== 'shop' && box && units.length) camp(ink, images, mode, units, selected, box, time, intro, shift);
  } else if (units.length) cover(ink, images, mode, units[selected], time, intro, shift, close, preview, pose);
  ctx.restore();
}
