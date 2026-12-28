import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {faces, plate} from './faultline/art.js';
import {duel} from './faultline/duel.js';
import {inkPoster} from './faultline/landing.js';
import {updateTotals} from './landing.js';
import {moves} from './faultline/effects.js';
import {createInk} from './faultline/ink.js';
import {contactPose} from './faultline/lighting.js';
import {lights} from './faultline/palette.js';
import {ComicStage} from './faultline/scene.js';
import {basicAttack, channels, previewMove, sequence, statusNames, traps} from './faultline/sequence.js';
import {story} from './faultline/story.js';

const catalog = JSON.parse(await readFile(new URL('../../priv/repo/seed_catalog.json', import.meta.url)));
const skills = catalog.skills.filter(skill => skill.level === 1);
const art = new URL('../static/images/faultline/', import.meta.url);
const audio = new URL('../static/assets/faultline/', import.meta.url);
const units = [{side: 'left', code: 'lina'}, {side: 'right', code: 'tusk'}];
const images = new Map([...Object.keys(faces), 'places', 'clash', 'ascent'].map(code =>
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

test('every move carries its own palette, angle and motion through the illustrations', () => {
  assert.deepEqual(Object.keys(lights).sort(), Object.keys(moves).sort());
  const signatures = new Set();
  for (const [code, light] of Object.entries(lights)) {
    assert.match(light.key, /^#[a-f0-9]{6}$/, code);
    assert.match(light.rim, /^#[a-f0-9]{6}$/, code);
    assert.ok(Number.isFinite(light.cut), code);
    assert.ok(['aura', 'slice', 'lift', 'slam', 'echo', 'ray', 'tether'].includes(light.motion), code);
    signatures.add(JSON.stringify(light));
  }
  assert.equal(signatures.size, Object.keys(moves).length);
});

test('landed attacks hold briefly at contact and always finish on the original clock', () => {
  for (const ultimate of [false, true]) {
    assert.equal(contactPose(0, true, ultimate), contactPose(.06, true, ultimate));
    assert.equal(contactPose(-.4, true, ultimate), -.4);
    assert.equal(contactPose(.06, false, ultimate), .06);
    const frames = Array.from({length: 101}, (_, index) => contactPose(index / 100, true, ultimate));
    assert.ok(frames.every((p, i) => i === 0 || p >= frames[i - 1]));
    assert.equal(frames.at(-1), 1);
  }
  assert.ok(contactPose(.10, true, true) < contactPose(.10, true, false));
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
  assert.deepEqual(sequence(turn('walrus_punch'), units).sounds.map(s => s.name), ['walrus_punch']);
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
  assert.deepEqual(blocked.tracks, []);
  assert.deepEqual(blocked.sounds.map(s => s.name), ['interrupted']);
  const reflected = sequence(turn('basic_attack', {cues: [{code: 'rupture', side: 'right', phase: 'trigger'}],
    signals: [{side: 'right', code: 'silenced'}, {side: 'left', code: 'disarmed'}]}), units);
  assert.deepEqual(reflected.sounds.map(s => [s.name, s.side]), [
    ['magic', 'left'], ['magic', 'right'], ['magic', 'left'], ['silenced', 'right'], ['disarmed', 'left']
  ]);
  assert.equal(reflected.sounds[2].time - reflected.sounds[1].time, 128);
  assert.equal(sequence(turn('laguna_blade'), units).clash, true);
  assert.equal(sequence(turn('laguna_blade', {after: turn().before}), units).clash, false);
});

// A drawing probe catches missing primitives, invalid transforms and mismatched
// save/restore calls in even the rarely played skills without requiring WebGL.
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
      assert.deepEqual(drawn, units.map(unit => images.get(unit.code)));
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
    const panels = [];
    const poly = ink.poly;
    let clip;
    ink.poly = (points, ...args) => {
      clip = points;
      poly(points, ...args);
    };
    ink.ctx.drawImage = image => {
      if (!portraits.includes(image)) return;
      // Average the two widths of the slanted panel at its top and bottom.
      const width = (clip[2] - clip[0] + clip[4] - clip[6]) / 2;
      panels.push([portraits.indexOf(image), Math.round(width)]);
    };
    const cuts = [[510, 710], [210, 710], [210, 410]][selected];
    const box = {x: 10, y: 50, width: 900, height: 530, cuts};
    story(ink, images, {mode: 'camp', units: party, selected, box}, 1, 1, 0, false);
    assert.deepEqual(panels, party.map((_, i) => [i, i === selected ? 500 : 200]));
  }
});

test('the victory landscape only replaces the opponent after the last blow', () => {
  const {ink, depth} = drawing(1440, 680);
  const drawn = new Set();
  ink.ctx.drawImage = image => drawn.add(image);
  const move = sequence(turn('basic_attack'), units);
  duel(ink, images, units, 1, move, move.contact, true);
  assert.ok(drawn.has(images.get('tusk')));
  assert.ok(!drawn.has(images.get('ascent')));

  drawn.clear();
  duel(ink, images, units, 2, null, 0, true);
  assert.ok(drawn.has(images.get('lina')));
  assert.ok(drawn.has(images.get('ascent')));
  assert.ok(!drawn.has(images.get('tusk')));
  assert.equal(depth(), 0);
});

test('both sides can draw every skill and the other training screens on narrow and wide panels', () => {
  for (const [width, height] of [[390, 451], [1420, 490]]) {
    const {ink, depth} = drawing(width, height);
    duel(ink, images, units, 0);
    const statuses = {stunned: true, silenced: true, disarmed: true};
    duel(ink, images, units.map(unit => ({...unit, hp: 75, statuses})), .5);
    assert.equal(depth(), 0);
    for (const {code, name, ultimate} of skills) {
      for (const side of ['left', 'right']) {
        const target = side === 'left' ? 'right' : 'left';
        const event = turn(code, {skill: name, actor: side, target, ultimate,
          preview: true, signals: [{code: 'stunned', side: target}]});
        event.after = {...event.before, [target]: {hp: event.before[target].hp - event.damage}};
        const move = sequence(event, units);
        for (const p of [-.56, -.3, 0, .1, .16, .34, .6, .94]) {
          duel(ink, images, units, 1, move, move.contact + p * move.recovery);
          assert.equal(depth(), 0, code);
        }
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

test('a reduced motion preview holds the strike on resize and plays its sound once', () => {
  const {ink} = drawing(390, 430);
  const panels = [];
  ink.ctx.drawImage = (image, sx, sy) => panels.push([image, sx, sy]);
  const plays = [];
  const stage = Object.assign(Object.create(ComicStage.prototype), {
    inspecting: true, reduced: true, images, ink,
    state: {mode: 'draft', units: [units[0]]},
    el: {classList: {contains: () => true}},
    requestFrame() {}
  });
  stage.preview('laguna_blade', true, 'Laguna Blade', (sounds, tempo, start) => plays.push([sounds[0].name, tempo, start]));
  stage.paint(200);
  const first = panels.splice(0);
  assert.ok(first.length > 1);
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
  const nodes = [], pans = [], sources = [];
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const node = () => ({connect(output) { return output; }});
  class Context {
    state = 'running';
    currentTime = 2;
    createGain() { return {...node(), gain: {}}; }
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
  globalThis.document = {...target, hidden: false};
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
  stage.play(scores, 2);
  await flushed();
  assert.equal(nodes[0].at, 2.8);
  assert.equal(nodes[0].playbackRate.value, .9);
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
  assert.ok(pans[2].value < 0);
  assert.equal(sources.length, 2);
  stage.play(scores, 1, 420);
  await flushed();
  assert.equal(nodes[3].at, 2);
  assert.equal(nodes[4].at, 2.08);
  document.hidden = true;
  listeners.get('visibilitychange')();
  assert.ok(nodes.every(n => n.stopped));
  stage.destroy();
  assert.equal(listeners.size, 0);
});
