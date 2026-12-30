import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {faces, plate, paint, GUARD} from './faultline/art.js';
import {drawImpact} from './faultline/impact.js';
import {duel} from './faultline/duel.js';
import {foregroundDetail} from './faultline/depth.js';
import {sources} from './faultline/presence.js';
import {direction, scars} from './faultline/direction.js';
import {condition} from './faultline/imprints.js';
import {inkPoster} from './faultline/landing.js';
import {updateTotals} from './landing.js';
import {Batches, loadReel, unpack} from './faultline/reel.js';
import {createInk} from './faultline/ink.js';
import {lights} from './faultline/palette.js';
import {ComicStage} from './faultline/scene.js';
import {BattleBook} from './faultline/book.js';
import {composePage, printPage, caption} from './faultline/print.js';
import {explainTurn, healthMark, TurnReader} from './faultline/reader.js';
import {basicAttack, channels, previewMove, sequence, statusNames, traps} from './faultline/sequence.js';
import {story} from './faultline/story.js';

const catalog = JSON.parse(await readFile(new URL('../../priv/repo/seed_catalog.json', import.meta.url)));
const raw = await readFile(new URL('../static/assets/combat/duel.fxb', import.meta.url));
const reel = unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const moves = reel.clips;
const skills = catalog.skills.filter(skill => skill.level === 1);
const art = new URL('../static/images/faultline/', import.meta.url);
const audio = new URL('../static/assets/faultline/', import.meta.url);
const units = [{side: 'left', code: 'lina'}, {side: 'right', code: 'tusk'}];
const images = new Map([...Object.keys(faces), 'places', 'ascent'].map(code =>
  [code, {naturalWidth: 1536, naturalHeight: 1024}]));

function turn(code, extra = {}) {
  return {actor: 'left', target: 'right', code, skill: code, damage: 44,
    before: {left: {hp: 90}, right: {hp: 99}}, after: {left: {hp: 90}, right: {hp: 55}}, ...extra};
}

test('each base avatar ships a portrait and a full artwork fallback for training', async () => {
  const base = new URL('../static/images/formation/art/', import.meta.url);
  for (const {code} of catalog.avatars) {
    const icon = await readFile(new URL(code + '.png', base));
    const background = await readFile(new URL(code + '.jpg', base));
    assert.equal(icon.toString('hex', 0, 8), '89504e470d0a1a0a', code);
    assert.equal(background.toString('hex', 0, 3), 'ffd8ff', code);
  }
});

test('hero art has four distinct in-bounds frames with eye anchors and a shipped WebP', async () => {
  for (const hero of catalog.avatars) assert.ok(faces[hero.code], hero.code);
  const skins = await readdir(new URL('skins/', art));
  for (const file of skins.filter(name => name.endsWith('.webp'))) {
    assert.ok(faces['skins/' + file.slice(0, -5)], file);
  }
  for (const code of images.keys()) {
    const data = await readFile(new URL(code + '.webp', art));
    assert.equal(data.toString('ascii', 8, 12), 'WEBP', code);
    if (!faces[code]) continue;
    const frames = new Set();
    for (let i = 0; i < 4; i++) {
      const {image, sx, sy, sw, sh, x, y} = plate(images, code, i);
      assert.ok(x > 0 && x < 1 && y > 0 && y < 1, code);
      assert.ok(sx >= 0 && sy >= 0 && sx + sw <= image.naturalWidth && sy + sh <= image.naturalHeight, code);
      frames.add([sx, sy].join('/'));
    }
    assert.equal(frames.size, 4, code);
  }
});

test('every skill, weapon and resolved status has a playable, distinct cue', async () => {
  const recorded = new Set();
  const clips = new Set(Object.keys(statusNames));
  const scores = new Set();
  for (const {code, ultimate} of skills) {
    assert.ok(Object.hasOwn(moves, code), code);
    const move = sequence(turn(code, {ultimate, preview: true}), units);
    assert.equal(move.tracks[0].code, code);
    assert.ok(move.sounds.length, code);
    scores.add(JSON.stringify(move.sounds));
    for (const sound of move.sounds) clips.add(sound.name);
  }
  assert.equal(scores.size, skills.length);
  for (const {code} of catalog.avatars) {
    const weapon = basicAttack(code);
    assert.ok(Object.hasOwn(moves, weapon));
    clips.add(weapon);
  }
  for (const name of clips) {
    const data = await readFile(new URL(name + '.mp3', audio));
    assert.ok(data.length > 500, name);
    recorded.add(data.toString('base64'));
  }
  assert.equal(recorded.size, clips.size);
});

test('the still illustrations use the skill and weapon palettes', () => {
  for (const {code} of skills) assert.ok(lights[code], code);
  for (const [code, light] of Object.entries(lights)) {
    assert.match(light.key, /^#[a-f0-9]{6}$/, code);
    assert.match(light.rim, /^#[a-f0-9]{6}$/, code);
  }
});

test('combat can retry a failed preload and shares the download with previews and replays', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(raw));
  fetch.mock.mockImplementationOnce(async () => new Response(null, {status: 503}));
  await assert.rejects(loadReel('low'), /unavailable/);
  const loading = loadReel('low');
  assert.equal(loadReel(), loading);
  const ready = await loading;
  assert.ok(ready.clips.omnislash && ready.clips.vanguard);
  assert.equal(await loadReel(), ready);
  assert.equal(fetch.mock.callCount(), 2);
});

test('the Blender reel covers each cast and item with valid indexed 3D geometry', () => {
  for (const code of [...channels].map(c => c + '_charge')) assert.ok(moves[code], code);
  for (const code of traps) assert.ok(moves[code + '_plant'] && moves[code + '_release'], code);
  for (const item of catalog.items) assert.ok(moves[item.code], item.code);
  for (const [start, count] of Object.values(reel.models)) {
    assert.ok(count > 0 && count % 3 === 0 && start + count <= reel.indices.length);
  }
  for (const index of reel.indices) assert.ok(index * 10 < reel.vertices.byteLength);
  const signatures = new Set();
  for (const [code, clip] of Object.entries(moves)) {
    const signature = JSON.stringify(clip.parts);
    assert.ok(!signatures.has(signature), code);
    signatures.add(signature);
    for (const [model, anchor, , keys] of clip.parts) {
      assert.ok(reel.models[model] && ['a', 't', 'b', 'w'].includes(anchor), code);
      assert.ok(keys.length >= 2, code);
      for (let i = 1; i < keys.length; ++i) assert.ok(keys[i][0] > keys[i-1][0], code + ' ' + model);
    }
  }
});

test('the viewer demonstrates control effects and keeps wards from striking the other hero', () => {
  const punch = previewMove(units, 'walrus_punch', 'Walrus PUNCH!', true, 'right');
  assert.equal(punch.event.after.left.statuses.stunned, true);
  assert.ok(punch.sounds.some(sound => sound.name === 'stunned' && sound.side === 'left'));
  const doom = previewMove(units, 'doom', 'Doom', true);
  assert.equal(doom.event.after.right.statuses.silenced, true);
  const ward = previewMove(units, 'guardian_angel', 'Guardian Angel', true).event;
  assert.equal(ward.after.right.hp, ward.before.right.hp);
  assert.deepEqual(ward.signals, []);
  assert.deepEqual(sequence(turn('walrus_punch', {ultimate: true}), units).sounds.map(s => s.name), ['impact_ultimate']);
});

test('Shadow Word uses its resolved buff, including at full health and on copied spells', () => {
  const cue = {side: 'left', code: 'shadow_word', phase: 'heal'};
  const hp = turn().before;
  const heal = sequence(turn('shadow_word', {cues: [cue], after: hp}), units);
  assert.deepEqual(heal.tracks.map(t => t.phase), ['heal']);
  const curse = sequence(turn('shadow_word', {after: {...hp, left: {hp: hp.left.hp + 8}}}), units);
  assert.equal(curse.tracks[0].phase, 'cast');
  const copy = sequence(turn('rearm', {cues: [{...cue, phase: 'repeat'}, cue]}), units);
  assert.deepEqual(copy.tracks.map(t => t.code), ['rearm', 'shadow_word_heal']);
  assert.equal(copy.sounds.at(-1).name, 'shadow_word');
  for (const name of ['doom_pulse', 'pulse_nova_pulse', 'elder_dragon_form_pulse', 'fury_swipes_pulse',
    'shadow_word_restore', 'shadow_word_pulse', 'rupture_trigger']) assert.ok(moves[name], name);
});

test('only a resolved charging turn winds up, then the release hits on contact', () => {
  for (const [code, ultimate, name, duration] of [
    ['basic_attack', false, 'impact_basic', 490], ['illuminate', false, 'impact_skill', 710],
    ['echo_stomp', false, 'impact_skill', 710],
    ['assassinate', true, 'impact_ultimate', 1050], ['laguna_blade', true, 'impact_ultimate', 1050]
  ]) {
    if (channels.has(code)) {
      const windup = sequence(turn(code, {ultimate, flag: 'Charging', after: turn().before,
        signals: [{side: 'left', code: 'charging'}]}), units);
      assert.deepEqual(windup.sounds.map(s => [s.name, s.time]), [['charging', 0]]);
      assert.equal(windup.duration, 800);
    }
    const move = sequence(turn(code, {ultimate}), units);
    assert.deepEqual(move.sounds.map(s => [s.name, s.time]), [[name, move.contact]]);
    assert.equal(move.duration, duration);
  }
});

test('charges, detonations, passives and disables follow resolved events on the correct side', () => {
  for (const code of channels) {
    const charge = sequence(turn(code, {flag: 'Charging'}), units);
    assert.equal(charge.tracks[0].phase, 'charge');
    assert.deepEqual(charge.sounds.map(s => s.name), ['charging']);
    assert.equal(sequence(turn(code), units).tracks[0].phase, 'cast');
  }
  for (const code of traps) {
    assert.equal(sequence(turn(code), units).tracks[0].phase, 'plant');
    const release = sequence(turn('basic_attack', {cues: [{code, phase: 'release', side: 'left'}]}), units);
    assert.ok(release.tracks.some(t => t.code === code && t.time < release.contact));
  }
  const blocked = sequence(turn('assassinate', {flag: 'Stunned', signals: [{side: 'left', code: 'interrupted'}]}), units);
  assert.deepEqual(blocked.tracks.map(t => [t.code, t.side]), [['stunned', 'left']]);
  assert.deepEqual(blocked.sounds.map(s => s.name), ['interrupted']);
  const reflected = sequence(turn('basic_attack', {cues: [{code: 'rupture', side: 'right', phase: 'trigger'}],
    signals: [{side: 'right', code: 'silenced'}, {side: 'left', code: 'disarmed'}]}), units);
  assert.deepEqual(reflected.sounds.map(s => [s.name, s.side]), [
    ['impact_basic', 'left'], ['magic', 'right'], ['magic', 'left'], ['silenced', 'right'], ['disarmed', 'left']
  ]);
  assert.equal(reflected.sounds[2].time - reflected.sounds[1].time, 128);
  for (const flag of ['Evaded', 'Miss', 'Guarded']) {
    const defended = sequence(turn('laguna_blade', {flag, after: turn().before}), units);
    assert.deepEqual(defended.sounds, []);
    const response = defended.tracks[1];
    assert.equal(response.code, flag === 'Guarded' ? 'guard' : 'evade');
    assert.equal(response.side, 'right');
  }
});

// Check geometry and the save/restore stack of static paintings and noncombat scenes.
function drawing(width, height) {
  let depth = 0;
  const check = (...args) => {
    for (const arg of args) if (typeof arg === 'number' && !Number.isFinite(arg)) assert.fail('non-finite coordinate');
  };
  const gradient = {addColorStop: check};
  const ctx = {
    dots: {}, globalAlpha: 1, measureText: text => ({width: text.length * 24}),
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    save() { depth++; }, restore() { depth--; },
    arc(x, y, r, ...args) { check(x, y, r, ...args); if (r < 0) assert.fail('negative radius'); }
  };
  for (const name of ['beginPath', 'closePath', 'clip', 'drawImage', 'fill', 'fillRect', 'fillText', 'lineTo',
    'moveTo', 'rect', 'rotate', 'scale', 'stroke', 'strokeText', 'transform', 'translate']) ctx[name] = check;
  return {ink: createInk(ctx, width, height), depth: () => depth};
}

test('a 3D hit can be scrubbed, mirrored and cleared without replaying previous frames', () => {
  const batch = new Batches(reel);
  const draw = (actor, elapsed) => {
    const target = actor === 'left' ? 'right' : 'left';
    const move = sequence(turn('omnislash', {actor, target, ultimate: true}), units);
    batch.sample(move, elapsed ?? move.duration, 2);
    return batch.groups.filter(g => g.size).map(g => Array.from(g.data.subarray(0, g.size * 20)));
  };
  const hit = draw('left', 547);
  assert.ok(hit.length > 1);
  const other = draw('right', 547);
  assert.equal(other.length, hit.length);
  hit.forEach((values, i) => {
    for (let j = 0; j < values.length; j += 20) {
      assert.equal(values[j], -other[i][j]);
      assert.equal(values[j+7], -other[i][j+7]);
      assert.deepEqual(values.slice(j+1, j+7), other[i].slice(j+1, j+7));
    }
  });
  assert.deepEqual(draw('right'), []);
  assert.deepEqual(draw('left', 547), hit);
});

test('only the used items accompany a turn, with room for multiple triggers and a defending item', () => {
  const itemCues = [
    {side: 'left', code: 'dagon', phase: 'active'},
    {side: 'left', code: 'maelstrom', phase: 'passive'},
    {side: 'right', code: 'vanguard', phase: 'passive'}
  ];
  const move = sequence(turn('basic_attack', {itemCues}), units);
  const items = move.tracks.filter(t => t.slot != null);
  assert.deepEqual(items.map(({code, side}) => [code, side]), itemCues.map(({code, side}) => [code, side]));
  assert.equal(new Set(items.map(t => t.slot)).size, items.length);
  assert.ok(items[0].time < move.contact);
  assert.ok(items.slice(1).every(t => t.time >= move.contact));
  assert.ok(items.every(t => t.time + t.length <= move.duration));
  assert.equal(sequence(turn('basic_attack'), units).tracks.length, 1);
});

test('Ink leads from the cover through a single hero to three portraits in pick order', () => {
  const heroes = [{code:'juggernaut'}, {code:'lina'}, {code:'tusk'}];
  for (const [width, height] of [[1280,720], [390,844]]) {
    const {ink, depth} = drawing(width, height);
    const box = {x:0, y:0, width, height};
    const drawn = [];
    ink.ctx.drawImage = image => drawn.push(image);
    inkPoster(ink, 3.5);
    assert.equal(depth(), 0);
    for (const units of [heroes.slice(0,1), heroes]) {
      drawn.length = 0;
      story(ink, images, {mode:'ink', units, selected:0, box}, 2.5, 1, 0);
      assert.deepEqual([...new Set(drawn)], units.map(unit => images.get(unit.code)));
      assert.equal(depth(), 0);
    }
  }
});

test('the landing only animates changed totals and keeps good numbers through a missing value', () => {
  let changes = 0;
  const output = {textContent:'1,234', animate() { changes++; }};
  const stat = {dataset:{stat:'battles'}, querySelector:() => output};
  let paused = false;
  const root = {querySelectorAll:() => [stat], classList: {contains: () => paused}};
  updateTotals(root, {players:32});
  updateTotals(root, {battles:1234});
  assert.equal(changes, 0);
  updateTotals(root, {battles:12345678});
  assert.equal(changes, 1);
  assert.equal(output.textContent, '12,345,678');
  paused = true;
  updateTotals(root, {battles:12345679});
  assert.equal(changes, 1);
  assert.equal(output.textContent, '12,345,679');
});

test('scouting expands the selected portrait in place and follows the roster boundaries', () => {
  const party = ['tusk', 'juggernaut', 'lina'].map(code => ({code}));
  const portraits = party.map(hero => images.get(hero.code));
  for (const selected of [0, 1, 2]) {
    const {ink} = drawing(1000, 650);
    const panels = [], details = [];
    const poly = ink.poly;
    let clip;
    ink.poly = (points, ...args) => {
      clip = points;
      poly(points, ...args);
    };
    ink.ctx.drawImage = image => {
      if (!portraits.includes(image)) return;
      if (clip.length > 8) return details.push(portraits.indexOf(image));
      // Average the two widths of the slanted panel at its top and bottom.
      const width = (clip[2] - clip[0] + clip[4] - clip[6]) / 2;
      panels.push([portraits.indexOf(image), Math.round(width)]);
    };
    const cuts = [[510, 710], [210, 710], [210, 410]][selected];
    const box = {x: 10, y: 50, width: 900, height: 530, cuts};
    story(ink, images, {mode: 'camp', units: party, selected, box}, 1, 1, 0, false);
    assert.deepEqual(panels, party.map((_, i) => [i, i === selected ? 500 : 200]));
    assert.deepEqual(details, [selected]);
  }
});

test('the victory landscape only replaces the opponent after the last blow', () => {
  const {ink, depth} = drawing(1440, 680);
  const drawn = new Set();
  ink.ctx.drawImage = image => drawn.add(image);
  duel(ink, images, units);
  assert.ok(drawn.has(images.get('tusk')));
  assert.ok(!drawn.has(images.get('ascent')));

  drawn.clear();
  duel(ink, images, units, {victory: true});
  assert.ok(drawn.has(images.get('lina')));
  assert.ok(drawn.has(images.get('ascent')));
  assert.ok(!drawn.has(images.get('tusk')));
  assert.equal(depth(), 0);
});

test('both sides can draw every skill and the other training screens on narrow and wide panels', () => {
  const batch = new Batches(reel);
  for (const [width, height] of [[390, 451], [1420, 490]]) {
    const {ink, depth} = drawing(width, height);
    duel(ink, images, units);
    const statuses = {stunned: true, silenced: true, disarmed: true};
    duel(ink, images, units.map(unit => ({...unit, hp: 75, statuses})));
    assert.equal(depth(), 0);
    for (const {code, name, ultimate} of [...skills, ...catalog.items]) {
      for (const side of ['left', 'right']) {
        const target = side === 'left' ? 'right' : 'left';
        const event = turn(code, {skill: name, actor: side, target, ultimate,
          preview: true, signals: [{code: 'stunned', side: target}]});
        event.after = {...event.before, [target]: {hp: event.before[target].hp - event.damage}};
        const move = sequence(event, units);
        let peak = 0;
        for (const p of [-.56, -.3, 0, .1, .16, .34, .6, .94]) {
          drawImpact(ink, move, move.contact + p * move.recovery);
          assert.equal(depth(), 0, code);
          batch.sample(move, move.contact + p * move.recovery, width / height);
          peak = Math.max(peak, batch.count);
          for (const group of batch.groups) {
            assert.ok(group.data.subarray(0, group.size * 20).every(Number.isFinite), code);
          }
        }
        assert.ok(peak, code);
      }
    }
    const box = {x: 0, y: 14, width: width / 2, height: height - 34};
    for (const mode of ['camp', 'mining', 'meditation', 'draft', 'boss', 'victory', 'shop', 'rival']) {
      const cast = mode === 'camp' ? [...units, {code: 'axe'}] : [units[0]];
      story(ink, images, {units: cast, selected: 0, mode, box}, 1, .6, 0, false);
      assert.equal(depth(), 0, mode);
    }
  }
});

test('duel effects stay above the higher of two independently wrapping loadouts', t => {
  const previous = globalThis.window;
  t.after(() => { globalThis.window = previous; });
  globalThis.window = {devicePixelRatio: 1};
  const rect = {top: 80, left: 10, width: 1280, height: 360};
  const bar = top => ({getBoundingClientRect: () => ({top: rect.top + top})});
  const stage = Object.assign(Object.create(ComicStage.prototype), {
    el: {getBoundingClientRect: () => rect, closest: () => null},
    canvas: {}, context: {setTransform() {}}, fx: {canvas: {style: {}}}, state: {}
  });
  for (const [width, height, left, right] of [[1280, 360, 152, 175], [364, 420, 163, 140], [1702, 488, 280, 280]]) {
    Object.assign(rect, {width, height});
    stage.vitals = [bar(left), bar(right)];
    assert.ok(stage.measure());
    const h = stage.canvas.height;
    assert.equal(stage.fx.canvas.style.height, h + 'px');
    assert.ok(h * .8 < Math.min(left, right));
    assert.ok(h >= Math.min(left, right));
  }
});

test('a reduced motion preview holds the strike on resize and plays its sound once', () => {
  const {ink} = drawing(390, 430);
  const panels = [];
  ink.ctx.drawImage = (image, sx, sy) => panels.push([image, sx, sy]);
  const plays = [];
  const stage = Object.assign(Object.create(ComicStage.prototype), {
    inspecting: true, reduced: true, images, ink,
    state: {mode: 'draft', units: [units[0]]},
    canvas: {width: 390, height: 430},
    fx: {draw(move, elapsed) { panels.push([move.event.code, elapsed]); }},
    el: {classList: {add() {}}},
    requestFrame() {}
  });
  stage.preview('laguna_blade', true, 'Laguna Blade', (sounds, tempo, start) => plays.push([sounds[0].name, tempo, start]));
  stage.paint(200);
  const first = panels.splice(0);
  assert.ok(first.length > 1);
  stage.dirty = true;
  stage.paint(5000);
  assert.deepEqual(panels, first);
  assert.deepEqual(plays, [['laguna_blade', 1, stage.action.move.contact]]);
});

test('sound is panned and retimed, and mute or cancellation also discards a late decode', async t => {
  const prior = {window: globalThis.window, document: globalThis.document, AudioContext: globalThis.AudioContext,
    localStorage: globalThis.localStorage, fetch: globalThis.fetch};
  t.after(() => Object.assign(globalThis, prior));
  const listeners = new Map();
  const target = {
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name); }
  };
  const button = {...target, querySelector: () => ({})};
  const store = new Map();
  const nodes = [], pans = [], sources = [], gains = [];
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const node = () => ({connect(output) { return output; }});
  class Context {
    state = 'running';
    currentTime = 2;
    createGain() { const gain = {}; gains.push(gain); return {...node(), gain}; }
    createStereoPanner() { const pan = {}; pans.push(pan); return {...node(), pan}; }
    createDynamicsCompressor() { return {...node(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}}; }
    decodeAudioData(data) { return data; }
    createBufferSource() {
      const source = {...node(), playbackRate: {}, start(at) { this.at = at; }, stop() { this.stopped = true; }};
      nodes.push(source);
      return source;
    }
  }
  globalThis.AudioContext = Context;
  globalThis.window = {AudioContext: Context};
  globalThis.document = {...target, hidden: false, body: {dataset: {soundGains: JSON.stringify({stunned: -6})}}};
  globalThis.localStorage = {setItem: (k, v) => store.set(k, v), getItem: k => store.get(k)};
  globalThis.fetch = async url => {
    sources.push(url);
    return {ok: true, arrayBuffer: () => url.includes('disarmed') ? delayed : new ArrayBuffer(5)};
  };
  const {TrainingAudio} = await import('./faultline/audio.js');
  const stage = new TrainingAudio(button);
  const scores = [{name: 'stunned', side: 'right', volume: .6, rate: .9, time: 400},
    {name: 'disarmed', side: 'left', volume: .4, rate: 1, time: 500}];
  const flushed = () => new Promise(resolve => setImmediate(resolve));
  await flushed();
  assert.equal(sources.length, 0, 'Opening training does not fetch any background sound');
  assert.equal(nodes.length, 0);
  stage.play(scores, 2);
  await flushed();
  assert.equal(nodes[0].at, 2.8);
  assert.equal(nodes[0].playbackRate.value, .9);
  assert.equal(gains[0].value, .68, 'the master stays at the original level');
  assert.equal(gains[1].value, .6 * 10 ** (-6 / 20), 'the trim applies to the original cue level');
  assert.ok(pans[0].value > 0);
  listeners.get('click')();
  assert.equal(store.get('training.sound'), 'off');
  assert.equal(nodes[0].stopped, true);
  assert.equal(button.ariaPressed, 'false');
  stage.play(scores, 1);
  listeners.get('click')();
  release(new ArrayBuffer(5));
  await flushed();
  assert.equal(nodes.length, 1);
  stage.play(scores, 1);
  await flushed();
  assert.equal(nodes[2].at, 2.5);
  assert.equal(gains[3].value, .4, 'unmodified channels keep their intended dynamics');
  assert.ok(pans[2].value < 0);
  assert.equal(sources.length, 2);
  stage.play(scores, 1, 420);
  await flushed();
  assert.equal(nodes[3].at, 2);
  assert.equal(nodes[4].at, 2.08);
  stage.turn(sequence(turn('basic_attack', {after: {left: {hp: 94}, right: {hp: 0}}}), units), 1);
  await flushed();
  assert.ok(sources.at(-1).endsWith('impact_basic.mp3'));
  assert.equal(nodes.length, 6, 'a knockout plays a single impact');
  assert.equal(nodes.at(-1).at, 2.155);
  stage.turn(sequence(turn('echo_stomp', {flag: 'Charging', after: turn().before}), units), 1);
  await flushed();
  assert.equal(nodes.length, 7);
  assert.equal(nodes.at(-1).at, 2);
  assert.ok(sources.at(-1).endsWith('charging.mp3'));
  stage.turn(sequence(turn('echo_stomp'), units), 1);
  await flushed();
  assert.equal(nodes.length, 8);
  assert.equal(nodes.at(-1).at, 2.265);
  assert.ok(sources.at(-1).endsWith('impact_skill.mp3'));
  document.hidden = true;
  listeners.get('visibilitychange')();
  assert.ok(nodes.every(n => n.stopped));
  stage.destroy();
  assert.ok(nodes.every(n => !n.loop));
  assert.equal(listeners.size, 0);
});

test('the recap and paper panels use the actual HP change, including recoil, healing and overkill', () => {
  const pair = [{...units[0], avatar: 'Lina', you: true}, {...units[1], avatar: 'Tusk'}];
  const hit = turn('laguna_blade', {number: 1, damage: 150, flag: 'Finishing blow',
    before: {left:{hp: 80}, right:{hp: 60}}, after: {left:{hp: 90, maxHp: 100}, right:{hp: 0, maxHp: 120}}});
  assert.deepEqual(explainTurn(hit, pair).map(x => x.text), ['Tusk −60 HP', 'You +10 HP', 'Finishing blow']);
  assert.deepEqual(healthMark({left:hit}, 'right'), {turn:1, amount:-60, start:0, width:.5});
  assert.deepEqual(healthMark({left:hit}, 'left'), {turn:1, amount:10, start:.8, width:.1});
  assert.equal(caption(sequence(hit, pair), pair), 'Tusk  -60 HP');
  const boss = [pair[0], {...pair[1], code: 'boss', avatar: 'Boss'}];
  assert.equal(explainTurn(hit, boss)[0].text, 'Roshan −60 HP');
  assert.equal(caption(sequence(hit, boss), boss), 'Roshan  -60 HP');
  const reply = turn('basic_attack', {number: 2, actor: 'right', target: 'left',
    before: hit.after, after: {...hit.after, left:{hp: 65, maxHp: 100}}});
  assert.deepEqual(healthMark({left:hit, right:reply}, 'left'), {turn:2, amount:-25, start:.65, width:.25});
  assert.equal(healthMark({right:reply}, 'right'), undefined);
  assert.equal(healthMark({}, 'left'), undefined);
  const decay = turn('decay', {before: {right: {hp: 100}}, after: {right: {hp: 60, maxHp: 80}}, number: 3});
  assert.deepEqual(healthMark({left: decay}, 'right'), {turn: 3, amount: -40, start: .75, width: .25});
  const buff = turn('bad_juju', {
    before: {left: {hp: 90, mp: 30, combatStats: [{key:'power', value:12}]}, right: {hp:33}},
    after: {left: {hp:90, mp:12, combatStats: [{key:'power', name:'Power', value:24}],
      activeEffects: [{kind:'buff',code:'bad_juju',name:'Bad Juju'}]}, right: {hp:33}}
  });
  assert.deepEqual(explainTurn(buff, pair).map(x => x.text), ['You +12 Power', 'You −18 energy']);
  const stunned = turn('basic_attack', {flag: 'Stunned', before: hit.after, after: hit.after});
  assert.deepEqual(explainTurn(stunned, pair), [{tone:'status', text:'Stunned · Turn skipped'}]);
});

test('every illustrated page follows action order and gives the finishing turn more space', () => {
  const pair = [{...units[0], avatar:'Lina'}, {...units[1], avatar:'Tusk'}];
  const events = [
    turn('basic_attack', {number: 1}),
    turn('walrus_punch', {number: 2, actor:'right', target:'left', ultimate:true}),
    turn('laguna_blade', {number: 3, after: {left:{hp:45}, right:{hp:0}}, ultimate:true})
  ];
  for (const narrow of [false, true]) {
    const page = composePage(events, pair, narrow);
    const {ink, depth} = drawing(page.W, page.H);
    printPage(ink.ctx, page, images, pair);
    assert.deepEqual(page.panels.map(p => p.move.event.number), [1, 2, 3]);
    const [first, second, last] = page.panels;
    assert.ok(second.top > first.height);
    assert.ok(last.height > first.height);
    assert.equal(last.height + last.top, page.H);
    assert.equal(depth(), 0);
  }
});

test('book pages stay readable without a renderer and only offer replay when motion is available', t => {
  const previous = globalThis.document;
  t.after(() => { globalThis.document = previous; });
  globalThis.document = {createElement: () => ({dataset: {}, style: {}, setAttribute(k, v) { this[k] = v; }})};
  const canvas = {getContext: () => ({...drawing(900, 540).ink.ctx, setTransform() {}})};
  const book = Object.assign(Object.create(BattleBook.prototype), {
    canvas, paper: canvas, images, size: {matches: false}, index: 0, total: 1,
    root: {querySelector: () => ({})}, play: {}, next: {}, prev: {},
    hits: {replaceChildren(first) { this.first = first; }},
    fx: {clear() {}, draw() { return false; }},
    scene: {units: units.map(u => ({...u, avatar: u.code})), events: [turn('decay', {number: 1, summary: 'Decay'})]}
  });
  for (const [ready, tempo, replay] of [[false, 1, false], [true, 1, true], [true, 0, false]]) {
    book.fx.ready = ready;
    book.tempo = tempo;
    book.print();
    assert.equal(book.play.hidden, !replay);
    assert.equal(book.hits.first.disabled, !replay);
    assert.equal(book.hits.first['aria-label'], (replay ? 'Replay ' : '') + 'Turn 1. Decay');
  }
});

test('step mode holds a confirmed action exactly once, and reading either log pauses the automatic reply', () => {
  const reader = Object.assign(Object.create(TurnReader.prototype), {
    stage:{scene:{finished:false}, el:{dataset:{}}}, stepping:true, prompt:{}, dialog:{}, next:{querySelector: () => ({})}
  });
  let sent = 0;
  const ack = () => ++sent;
  assert.equal(reader.hold('pair:1', ack), true);
  assert.equal(reader.prompt.hidden, false);
  reader.dialog.open = true;
  reader.syncReading();
  reader.resume();
  assert.equal(sent, 0);
  reader.dialog.open = false;
  reader.syncReading();
  assert.equal(sent, 0);
  reader.resume();
  reader.resume();
  assert.equal(sent, 1);
  assert.equal(reader.hold('pair:1', ack), false);
  reader.stepping = false;
  reader.stage.el.dataset.logExpanded = 'true';
  assert.equal(reader.hold('pair:2', ack), true);
  assert.equal(reader.prompt.hidden, true);
  reader.stage.el.dataset.logExpanded = 'false';
  reader.syncReading();
  reader.syncReading();
  assert.equal(sent, 2);
  reader.stepping = true;
  reader.hold('pair:3', ack);
  reader.clear();
  reader.resume();
  assert.equal(sent, 2);
});

test('league skies and tactile cues ship with the training scene', async () => {
  for (const name of ['brush', 'page', 'gather', 'stamp']) {
    assert.ok((await readFile(new URL(name + '.mp3', audio))).length > 3000, name);
  }
  const {ink, depth} = drawing(820, 540);
  const places = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'caldera'];
  for (const [tier, vista] of places.entries()) {
    assert.equal((await readFile(new URL(vista + '.webp', art))).toString('ascii', 8, 12), 'WEBP');
    const atlas = new Map(images).set(vista, {naturalWidth: 1536, naturalHeight: 336});
    const drawn = new Set();
    ink.ctx.drawImage = image => drawn.add(image);
    duel(ink, atlas, units, {victory: true, vista});
    assert.ok(drawn.has(atlas.get(vista)));
    assert.equal(depth(), 0);
  }
});

test('the tear accumulates only past hits and guards, and rebuilding or rewinding never leaks the finish', () => {
  const history = Array.from({length: 9}, (_, i) => turn('basic_attack', {number: i + 1}));
  const miss = turn('basic_attack', {number: 10, flag:'Evaded', after: turn().before});
  const block = {...miss, number: 11, flag:'Guarded'};
  const kill = turn('omnislash', {ultimate:true, number:12, after:{left:{hp:84}, right:{hp:0}}});
  const all = [...history, miss, block, kill];
  assert.deepEqual(scars(all, 1), []);
  assert.deepEqual(scars(all, 11), scars(history));
  assert.deepEqual(scars(all).map(mark => mark.number), [7,8,9,11,12]);
  assert.equal(scars(all).at(-2).guarded, true);
  assert.equal(scars(all).at(-1).deep, true);
  assert.equal(direction(miss).impact, 'dodge');
  assert.equal(direction(block).impact, 'guard');
  assert.equal(direction(kill).fallen, 'right');
  const saved = turn('basic_attack', {after:{left:{hp:1}, right:{hp:50}}});
  assert.equal(direction(saved).surviving, 'left');
  const swing = turn('feast', {
    before:{left:{hp:10, maxHp:100}, right:{hp:45, maxHp:100}},
    after:{left:{hp:36, maxHp:100}, right:{hp:19, maxHp:100}}
  });
  assert.equal(direction(swing).impact, 'reversal');
});

test('barriers, silences, wounds and recovery follow the recorded side and expire with its vitals', () => {
  const effects = {
    ...units[0], hp:19, maxHp:100, barrier:'physical',
    statuses:{silenced:true, disarmed:true}, combatStats:[{key:'armor',modifier:-12}],
    activeEffects:[{kind:'debuff',code:'doom'}]
  };
  for (const [W, H] of [[376,480],[1440,660]]) {
    const {ink, depth} = drawing(W, H);
    let strokes = 0;
    ink.ctx.stroke = () => strokes++;
    condition(ink, effects, {x:100,y:100,height:H}, true, 2);
    assert.ok(strokes > 0);
    strokes = 0;
    condition(ink, {...units[0],hp:75,maxHp:100}, {x:100,y:100,height:H}, true, 2);
    assert.equal(strokes, 0);
    const before = {left:effects, right:{...units[1],hp:100,maxHp:100,barrier:'all'}};
    const event = turn('life_drain', {before, after:{left:{hp:70},right:{hp:33}}, number:1, ultimate:true});
    duel(ink, images, Object.values(before), {marks: scars([event])});
    assert.equal(depth(), 0);
  }
});

test('a fresh duel rolls the survivor’s marks forward and keeps both guard poses static', () => {
  const carried = [{side:'left', number:4, code:'feast', deep:false}];
  const events = Array.from({length:6}, (_, i) => turn('basic_attack', {number: i + 1}));
  assert.deepEqual(scars(events, 1, carried), carried);
  assert.deepEqual(scars(events, 3, carried), [...carried, ...scars(events, 3)]);
  assert.deepEqual(scars(events, Infinity, carried), scars(events));
  const {ink, depth} = drawing(1280, 450);
  const portraits = [];
  ink.ctx.drawImage = image => portraits.push(image);
  duel(ink, images, units, {marks: carried});
  assert.deepEqual(portraits, units.map(u => images.get(u.code)));
  assert.equal(depth(), 0);
});

test('a promotion paints all three winning heroes in order in both layouts', () => {
  const party = [...units, {code:'juggernaut'}];
  for (const [w,h] of [[390,98],[630,485]]) {
    const {ink, depth} = drawing(w,h);
    const cast = [];
    ink.ctx.drawImage = image => cast.push(image);
    for (const progress of [0, .48, 1]) {
      cast.length = 0;
      story(ink, images, {mode:'triumph', units:party}, 1, progress, 0, false);
      assert.deepEqual(cast, party.map(u => images.get(u.code)));
      assert.equal(depth(), 0);
    }
  }
});

test('the boss reaches across the gutter without obscuring the player at rest or after defeat', () => {
  const rivals = [units[0], {side:'right', code:'boss', hp:99}];
  for (const [w, h] of [[1440, 490], [820, 462], [320, 290]]) {
    const {ink, depth} = drawing(w, h);
    let trace, arm;
    const original = ink.poly;
    ink.poly = (points, ...args) => {
      trace = points;
      original(points, ...args);
    };
    ink.ctx.drawImage = img => {
      if (img === images.get('boss')) arm = trace;
    };
    duel(ink, images, rivals);
    const reach = () => Math.min(...arm.filter((_, i) => i % 2 === 0)) / w;
    assert.ok(reach() > .3 && reach() < .5, 'raised arm stays clear of the other face');
    arm = null;
    duel(ink, images, rivals, {victory: true});
    assert.equal(arm, null);
    assert.equal(depth(), 0);
  }
});

test('guard illustrations carry a separate foreground in both directions, still with motion disabled', () => {
  const {ink, depth} = drawing(920, 456);
  for (const {code} of [...catalog.avatars, {code:'elder_dragon'}]) {
    assert.ok(sources[code], code);
    if (code === 'boss') continue;
    const frame = plate(images, code, GUARD);
    for (const mirrored of [false, true]) {
      const positions = [];
      ink.ctx.translate = x => positions.push(x);
      const eye = paint(ink.ctx, frame, [0, 0, 920, 456], [450, 190], 1, mirrored);
      positions.length = 0;
      foregroundDetail(ink, frame, code, eye, 0, 1);
      assert.equal(positions.length, 0, code);
      foregroundDetail(ink, frame, code, eye, 1, -1);
      foregroundDetail(ink, frame, code, eye, 1, 1);
      assert.ok(positions[0] < eye.originX && positions[1] > eye.originX, code);
      assert.equal(depth(), 0);
    }
  }
});
