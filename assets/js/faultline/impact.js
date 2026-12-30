// Draw directly from a saved turn. Scrubbing, printed panels and reduced-motion
// previews can sample the same instant without a simulation or an asset fetch.
import {clamp, createInk, env, out, random, smooth} from './ink.js';
import {lights} from './palette.js';

const paper = '#fff8dc', black = '#100c1e';
const family = {
  blade_fury: 'fire', fiery_soul: 'fire', doom: 'fire', elder_dragon_form: 'fire',
  remote_mines: 'fire', purifying_flames: 'fire', laguna_blade: 'bolt',
  lightning_bolt: 'bolt', static_link: 'bolt', mana_burn: 'bolt', illuminate: 'bolt',
  walrus_punch: 'ice', mana_shield: 'ice', time_lapse: 'ice',
  death_pulse: 'drain', decay: 'drain', life_drain: 'drain', maledict: 'drain',
  shadow_word: 'drain', bad_juju: 'drain', magic: 'arcane', mana_void: 'arcane',
  pulse_nova: 'arcane', dream_coil: 'arcane', spell_steal: 'arcane', psionic_trap: 'arcane',
  rearm: 'arcane', sunder: 'arcane', boss_ult: 'fire'
};

// The long curved edge and broken, tapered inner edge belong to one brushstroke.
function slash({ctx, poly}, x, y, length, width, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const edge = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    edge.push(length * (t - .5), width * (t * t - t) * 4);
  }
  for (let i = 19; i > 0; --i) {
    const t = i / 20;
    edge.push(length * (t - .5), -width * t * (1 - t) * (1 + random(i)));
  }
  poly(edge, color);
  ctx.restore();
}

function cast(ink, kind, x, y, r, age, style) {
  const {ctx, poly, circle, star, flare, jag} = ink;
  const {key, rim} = style;
  const size = r * (.42 + out(age) * .85);
  if (kind === 'bolt') {
    for (let i = 0; i < 3; i++) {
      const path = jag(-r * (1.25 + i * .4), -r * (1.6 - i), x, y, r * .6, Math.floor(age * 7) + i);
      poly(path, null, key, r * .105, false);
      poly(path, null, i ? rim : paper, r * .034, false);
    }
  } else if (kind === 'arcane' || kind === 'ward') {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + age * 2;
      circle(x, y, size * (1 - .19 * i), i === 1 ? paper : key, r * .045, a, a + 5.2);
      star(x + Math.cos(a) * size, y + Math.sin(a) * size, .1*r, .2*r, rim);
    }
  } else if (kind === 'heal' || kind === 'drain') {
    for (let i = 0; i < 15; i++) {
      const px = x + (random(i + 4) - .5) * r * 1.95;
      const py = y + (.95 - random(i + 8) - age * 1.7) * r;
      if (kind === 'heal') star(px, py, .08*r, .18*r, i % 2 ? rim : paper);
      else circle(px, py, r * (.02 + .1 * random(i)), i % 2 ? key : rim, .026*r);
    }
  } else if (kind === 'fire' || kind === 'ice') {
    for (let i = 0; i < 12; i++) {
      const dx = (random(i + 8) - .5) * 1.6;
      const px = x + dx * size, py = y + r * .5;
      const tip = py - size * (.72 + random(i + 15));
      const lean = dx * size * .66;
      const w = r * (.08 + .2 * random(i + 21));
      if (kind === 'fire') {
        slash(ink, px, (py + tip) * .5, py - tip, w, -1.42 + dx * .6, i % 3 ? key : rim);
        flare(px, py - r * .52, w * 2, key, .45);
      } else {
        poly([px - w, py, px + lean, tip, px + w, py - w], key, rim, 1);
        poly([px - w, py, px + lean, tip, px, py - w], paper);
      }
    }
  }
}

// Work in an actor-facing coordinate system, then restore before drawing type.
export function drawImpact(ink, move, elapsed, still = false) {
  const {ctx, W, H, letter, star, poly, flare, line, inkRays} = ink;
  const {event, shot, actor, tracks, ultimate, basic, charging, stunned, contact, recovery} = move;
  const right = actor === 'right';
  const code = tracks[0]?.code;
  const style = lights[code] || lights.blunt;
  const {key, rim} = style;
  const t = elapsed - contact;
  const pre = clamp(elapsed / contact);
  // A short hold on the contact drawing gives heavy hits weight.
  const hold = ultimate || shot.fallen ? 76 : 37;
  const age = clamp((t - hold) / (recovery - hold));
  const fade = 1 - smooth(age, .45, 1);
  const paused = stunned || charging;
  const evade = shot.evaded;
  const self = paused || (!shot.landed && !shot.blocked && !evade && !event.signals?.some(s => s.side === move.target));
  const kind = shot.blocked ? 'ward' : self ? (shot.actorChange > 0 ? 'heal' : 'arcane') : family[code] || 'slash';
  const source = W * .29, x = self ? source : W * .71, y = H * .51;
  const r = Math.min(W * .17, H * .31) * (basic ? .72 : ultimate ? 1.12 : 1);
  const power = ultimate || shot.fallen ? 1 : basic ? .46 : .75;
  ctx.save();
  if (right) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  if (ultimate && !paused) {
    ctx.fillStyle = '#080716';
    ctx.globalAlpha = .44 * env(elapsed, 0, 85, contact - 28, contact + 42);
    ctx.fillRect(W * .55, 0, W * .45, H);
  }
  ctx.globalAlpha = fade;
  if (!stunned) {
    inkRays(x, y, pre + age, power * env(t, -contact, -8, 42, recovery * .63), 1.05);
    if (!basic && (t < 0 || charging)) {
      const gather = charging ? elapsed / move.duration : pre;
      flare(source, y, r * (1.6 - .85 * gather), key, .8 * gather);
      for (let i = 0; i < 16; i++) {
        const angle = i * 2.4 + gather * .7, d = r * (1.55 - gather * 1.34) * (.7 + random(i));
        star(source + Math.cos(angle)*d, y + Math.sin(angle)*d, r*.05, r*.10, i%3 ? rim : paper);
      }
    }
    if (!self && !shot.blocked && kind !== 'ward' && t >= -125 && age < .56) {
      const travel = out((t + 125) / 125);
      const tip = source + (x - source) * travel;
      const width = r * (basic ? .19 : .29) * (1 - age);
      const angle = evade ? -.67 : -.34;
      const cy = y + (1 - travel) * r - (evade ? r : 0);
      const length = W * .58 * (.35 + travel * .65);
      const cx = tip - W * .14;
      slash(ink, cx, cy, length, width * 1.25, angle, black);
      slash(ink, cx, cy - 3, length, width, angle, key);
      slash(ink, cx, cy - 5, length * .96, width * .55, angle, paper);
      if (ultimate) slash(ink, tip - W*.04, cy, length*.7, width*.66, .45, rim);
    }
    if (t >= 0 && !evade && !charging) {
      flare(x, y, r * 1.8, key, .68 * (1 - age));
      cast(ink, kind, x, y, r, age, style);
      if (!self) {
        for (let i = 0; i < 23; i++) {
          const a = i * 2.4 + .2, dx = Math.cos(a), dy = Math.sin(a);
          const d = r * (.24 + random(i) * .69 + out(age) * .88);
          const px = x + dx*d, py = y + dy*d + r*age*age*.68;
          const w = r * (.015 + random(i+13)*.04);
          const reach = r * (.13 + random(i+19)*.48) * (1-age);
          poly([px-dy*w, py+dx*w, px+reach*dx, py+reach*dy, px+dy*w, py-dx*w, x+dx*d*.83, y+dy*d*.83],
            [key, rim, paper, black][i%4]);
        }
        const burst = r * (1 - smooth(age, 0, .67));
        star(x, y, burst * 1.38, burst, paper);
        flare(x, y, burst * .75, rim, .92);
      }
    }
  }
  // Small secondary accents leave the primary cast readable.
  for (const cue of tracks.slice(stunned ? 0 : 1)) {
    const u = (elapsed - cue.time) / cue.length;
    if (u < 0 || u > 1) continue;
    const cx = cue.side === actor ? source : W - source;
    const cy = H * .71 - (cue.slot || 0) * r * .22;
    const color = lights[cue.code]?.rim || rim;
    ctx.globalAlpha = (1-u) * fade;
    line(cx-r*.38, cy, cx+r*.38, cy, color, 2);
    star(cx, cy, .23*r, .3*r, paper);
  }
  ctx.restore();
  if (still) return;
  ctx.save();
  if (ultimate && !paused && t < 90) {
    ctx.globalAlpha = env(t, -contact, -contact + 60, 0, 90);
    const cx = W * (right ? .68 : .32);
    const w = Math.min(.52*W, 1.35*H), cy = H * (ink.slim ? .64 : .72);
    poly([cx-w*.54, cy-H*.068, cx+w*.54, cy-H*.16, cx+w*.43, cy+H*.06, cx-w*.51, cy+H*.15], black);
    line(cx-w*.5, cy+H*.145, cx+w*.44, cy+H*.056, key, 4);
    letter(event.skill, cx, cy, w*.89, H*.15, paper, rim, -.072);
  }
  if (t >= 0 && !event.preview) {
    ctx.globalAlpha = fade;
    const label = (side, value, flag) => {
      const text = flag || (value ? (value > 0 ? '+' : '−') + Math.abs(value) : '');
      if (!text) return;
      const color = flag ? rim : value > 0 ? '#55ffc5' : '#ff6647';
      const size = Math.min(W*.117, H*(ultimate || shot.heavy ? .24 : .195));
      letter(text, W*(side === 'left' ? .26 : .74), H*(.49 - out(age)*.16), W*.37, size, paper, color, -.08);
    };
    label(actor, shot.actorChange, paused ? event.flag : null);
    label(move.target, shot.targetChange, evade || shot.blocked ? event.flag : null);
  }
  ctx.restore();
}

export class CombatFX {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.className = 'combat-models';
    this.ctx = this.canvas.getContext('2d');
    this.ready = !!this.ctx;
  }

  draw(move, elapsed, width, height, still = false) {
    if (!this.ready || !width || !height) return false;
    if (this.canvas.width !== width || this.canvas.height !== height || !this.ink) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.ink = createInk(this.ctx, width, height);
    } else this.clear();
    drawImpact(this.ink, move, elapsed, still);
    return true;
  }

  clear() { this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  dispose() { this.canvas.remove(); }
}
