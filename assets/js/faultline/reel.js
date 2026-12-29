// FXB1 is the compact, indexed output of assets/blender/build.py. Keep the
// decoded source shared across previews. GPU objects belong to their canvas.
export function unpack(buffer) {
  const bytes = new DataView(buffer);
  if (bytes.getUint32(0) !== 0x46584231) throw new Error('Unknown combat reel');
  const start = 8 + bytes.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, start - 8)));
  const {clips, models, vertexBytes} = header;
  for (const clip of Object.values(clips)) {
    clip.palette = clip.palette.map(c => c.match(/../g).map(b => parseInt(b, 16) / 255));
  }
  return {models, clips, vertices: new Uint8Array(buffer, start, vertexBytes),
    indices: new Uint16Array(buffer, start + vertexBytes)};
}

let source;
export function loadReel(priority = 'auto') {
  source ??= fetch('/assets/combat/duel.fxb', {priority}).then(response => {
    if (!response.ok) throw new Error('Combat reel unavailable');
    return response.arrayBuffer();
  }).then(unpack).catch(error => {
    source = null;
    throw error;
  });
  return source;
}

const {abs, cos, max, min, sin, sqrt, PI} = Math;
const clamp = t => min(1, max(0, t));
// Per-mesh deformation for lightning and fire. All use true 3D positions.
const emission = {bolt: 1, flame: 2, ring: 3, halo: 3, crescent: 4, flare: 5,
  ray: 6, lance: 6, orb: 7, shell: 8, plume: 9};
const stride = 20;

// Batches hold per-instance transforms and pigments. The GPU applies the
// inverse scale to the normals so long, thin slivers still light correctly.
export class Batches {
  constructor(reel) {
    this.clips = reel.clips;
    this.groups = Object.entries(reel.models).map(([name, [start, count]]) => ({
      name, start, count, light: emission[name] || 0, data: new Float32Array(16 * stride), size: 0
    })).sort((a, b) => Number(a.light) - Number(b.light));
    this.meshes = Object.fromEntries(this.groups.map(g => [g.name, g]));
  }

  add(name, x, y, z, sx, sy, sz, rx, ry, rz, alpha, accent) {
    if (alpha < .004 || abs(sx*sy*sz) < .00000001) return;
    const batch = this.meshes[name];
    let data = batch.data;
    let i = batch.size++ * stride;
    if (i >= data.length) {
      batch.data = new Float32Array(data.length * 2);
      batch.data.set(data);
      data = batch.data;
    }
    const cx = cos(rx/2), cy = cos(ry/2), cz = cos(rz/2);
    const ax = sin(rx/2), ay = sin(ry/2), az = sin(rz/2);
    const key = this.palette[accent], rim = this.palette[1 - accent];
    data[i++] = this.sign * x;
    data[i++] = y;
    data[i++] = z;
    data[i++] = alpha;
    data[i++] = sx;
    data[i++] = sy;
    data[i++] = sz;
    data[i++] = this.sign;
    data[i++] = ax*cy*cz - cx*ay*az;
    data[i++] = cx*ay*cz + ax*cy*az;
    data[i++] = cx*cy*az - ax*ay*cz;
    data[i++] = cx*cy*cz + ax*ay*az;
    data[i++] = key[0];
    data[i++] = key[1];
    data[i++] = key[2];
    data[i++] = this.frame / 50;
    data[i++] = rim[0];
    data[i++] = rim[1];
    data[i++] = rim[2];
    data[i] = batch.light;
  }

  sample(move, elapsed, aspect) {
    this.height = max(2.12, 3.77 / aspect);
    this.width = this.height * aspect;
    this.span = this.width * .223;
    this.power = this.ambient = this.pulse = this.count = 0;
    this.light = [0, 0, 0];
    this.impact = 0;
    for (const group of this.groups) group.size = 0;
    if (elapsed < 0 || elapsed >= move.duration) return;
    for (const track of move.tracks) {
      const clip = this.clips[track.code + '_' + track.phase] || this.clips[track.code];
      if (!clip) continue;
      const delta = elapsed - track.time;
      const secondary = ['pulse', 'restore', 'trigger', 'repeat', 'passive', 'active'].includes(track.phase);
      const windup = secondary ? min(track.time, track.length * .69) : track.time - (track.phase === 'release' ? 0 : move.lead);
      this.frame = 50 * delta / max(1, delta < 0 ? windup : track.length);
      if (this.frame < -50 || this.frame > 50) continue;
      this.palette = clip.palette;
      this.sign = track.side === 'left' ? 1 : -1;
      const item = track.slot != null;
      const distant = !secondary && track.phase === 'cast' && (move.shot.evaded || move.shot.blocked);
      this.size = item ? .32 : secondary ? (track.phase === 'repeat' ? .8 : .63) : 1;
      this.source = -this.span;
      this.target = this.span - (distant ? .48 : 0);
      this.y = 0;
      this.z = 0;
      if (item) {
        // Keep item activations clear of the main contact and the HUD.
        const offset = (track.slot % 3 - 1) * .345;
        this.source += offset;
        this.target -= offset;
        this.z = .82;
        this.y = -.406 + Math.floor(track.slot / 3) * .32;
      } else if (secondary) {
        this.y = .16;
        this.z = .35;
      }
      const f = this.frame;
      const env = clamp((f + 50)/21) * clamp((50 - f)/27);
      const force = clip.force * this.size * (distant ? .42 : 1);
      if (force * env > this.power) {
        this.power = force * env;
        this.ambient = min(.53, this.power * .266);
        this.pulse = this.power * max(0, 1 - abs(f)/13);
        this.impact = this.sign * (clip.focus === 'a' ? this.source : this.target);
        this.light = clip.palette[0];
      }
      for (const [model, anchor, accent, keys] of clip.parts) {
        if (f < keys[0][0] || f > keys[keys.length-1][0]) continue;
        let j = 1;
        while (keys[j][0] < f) j++;
        const p = keys[j-1], q = keys[j], u = (f - p[0]) / (q[0] - p[0]);
        const v = i => p[i] + (q[i]-p[i]) * u;
        const world = anchor === 'w' || anchor === 'b';
        const stretch = (this.target - this.source) / 2;
        const x = world ? this.source + stretch*(v(1)+1) : (anchor === 'a' ? this.source : this.target) + v(1)*this.size;
        const z = distant ? -.78*clamp((x - this.source)/this.span) : 0;
        this.add(model,x,this.y+v(2)*this.size,this.z+v(3)*this.size+z,
          v(4)*(anchor === 'b' ? stretch : this.size),v(5)*this.size,v(6)*this.size,
          v(7),v(8),v(9),v(10)*clamp((50-abs(f))*.22)*(distant ? .68 : 1),accent);
      }
      for (const burst of clip.bursts) {
        if (!distant || burst[0] !== 't') this.emit(...burst);
      }
    }
    for (const group of this.groups) this.count += group.size;
  }

  // Emit solid, seeded geometry on a sphere. Analytic motion lets the log
  // seek directly to an impact without simulating any of the previous turn.
  emit(anchor, kind, count, start, radius, accent, dx, dy, dz) {
    const age = this.frame - start;
    if (age < 0 || age > 45) return;
    const size = radius*this.size;
    const ox = (anchor === 'a' ? this.source : this.target) + dx*this.size;
    const oy = this.y + dy*this.size, oz = this.z + dz*this.size;
    const rocks = kind === 'rocks', ice = kind === 'ice', fragments = ice || rocks || kind === 'shards';
    const pull = kind === 'pull', lift = kind === 'lift' || kind === 'motes';
    const model = rocks ? 'stone' : ice ? 'crystal' : fragments ? 'ruby' : kind === 'embers' ? 'flame' : 'flare';
    for (let i = 0; i < count; i++) {
      const seed = (i+1)*2.39996 + start*.01;
      const jitter = (sin(seed*36.81)+1)*.5;
      const t = (age - jitter*4)/(21+16*(sin(seed*2.75)+1)*.5);
      if (t < 0 || t > 1) continue;
      const az = (i+.5)*2/count - 1;
      const spread = sqrt(1-az*az), speed = size*(.58+jitter*.8);
      const r = pull ? 1-t*t : 1-(1-t)**2;
      const angle = seed + .21 * sin(seed*34.174);
      const x = cos(angle)*spread, y = sin(angle)*spread;
      const px = ox + x*speed*(lift ? .48 : r);
      const py = oy + (lift ? speed*(1.7*t-.56) : rocks ? speed*(abs(y)*1.67*t-1.31*t*t-.15) : y*r*speed);
      const pz = oz + az*speed*r;
      const scale = size*(.51+jitter*.81)*(1-t*.83);
      const w = scale*(rocks ? .075 : ice ? .12 : fragments ? .047 : kind === 'embers' ? .041 : .009);
      const h = scale*(rocks ? .088 : ice ? .31 : fragments ? .106 : kind === 'motes' ? .021 : .114);
      // Align streaks with the velocity in all three axes. Only debris tumbles.
      this.add(model,px,py,pz,w,h,w,fragments ? t*seed : lift ? 0 : Math.asin(az),fragments ? seed+t*5 : 0,
        lift ? x*.1 : angle-PI*.5+(fragments ? t*6 : 0),clamp((1-t)*2),accent);
    }
  }
}
