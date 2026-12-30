import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {dbLabel, measure, score, variants, waveHeight} from './mixer_levels.js';
import {cues, decibels, gain, masterLevel} from './faultline/mix.js';
import {sequence, statusNames} from './faultline/sequence.js';

test('stereo metering keeps transients, combines channel power and uses the game master', () => {
  const channels = [[.5, 0, 0, 0], [0, -.25, 0, -1]];
  const buffer = {numberOfChannels: 2, length: 4, getChannelData: i => channels[i]};
  const {peak, rms, peaks} = measure(buffer, 2);
  assert.equal(peak, decibels(masterLevel));
  assert.ok(Math.abs(rms - decibels(masterLevel * Math.sqrt((.25 + .0625 + 1) / 8))) < 1e-6);
  assert.deepEqual(peaks, Float32Array.of(masterLevel / 2, masterLevel));
  assert.equal(waveHeight(0), 0);
  assert.ok(Math.abs(waveHeight(gain(-12)) - .5) < .002);
  assert.equal(waveHeight(gain(5)), 1);
  assert.equal(dbLabel(decibels(0)), '−∞');
  assert.equal(dbLabel(peak - 6), '−9.3');
});

test('the mixer covers the full game catalog, including every variation of each UI sound', async () => {
  const {skills} = JSON.parse(await readFile(new URL('../../priv/repo/seed_catalog.json', import.meta.url)));
  const clips = await readdir(new URL('../static/assets/faultline/', import.meta.url));
  const sounds = new Set();
  const collect = (code, group, passive) => {
    for (const variant of variants(code, group, passive)) {
      for (const note of score(code, variant, 'shot')) {
        assert.equal(note.channel || note.name, code);
        assert.ok(note.volume > 0 && note.rate > 0 && note.time >= 0);
        sounds.add(note.name + '.mp3');
      }
    }
  };
  for (const skill of skills.filter(s => s.level === 1)) collect(skill.code, 'skills', skill.passive);
  for (const state of Object.keys(statusNames)) collect(state, 'states');
  for (const hit of ['impact_basic', 'impact_skill', 'impact_ultimate']) collect(hit, 'impacts');
  for (const weapon of ['blade', 'magic', 'blunt', 'shot']) collect(weapon, 'attacks');
  for (const [variant, cue] of Object.entries(cues)) {
    assert.ok(variants(cue.name, 'interface').includes(variant));
    collect(cue.name, 'interface');
  }
  assert.deepEqual(sounds, new Set(clips.filter(c => c.endsWith('.mp3'))));
});

test('trap plant and release keep their own mix alongside shared impacts', () => {
  const units = [{side: 'left', code: 'sniper'}, {side: 'right', code: 'lina'}];
  const hp = {left: {hp: 100}, right: {hp: 100}};
  const play = (code, cues = []) => sequence({actor: 'left', target: 'right', code, ultimate: true, before: hp, after: hp, cues}, units);
  const trap = 'psionic_trap';
  const live = play('rupture', [{side: 'left', code: trap, phase: 'release'}]);
  const relative = (notes, origin) => notes.map(note => ({...note, time: note.time - origin}));
  const planted = play(trap).sounds;
  assert.deepEqual(relative(planted, planted[0].time), score(trap, 'plant'));
  assert.deepEqual(relative(live.sounds.slice(1), live.sounds[1].time), score(trap, 'release'));
  const combined = score('rupture', 'cast', 'shot');
  assert.deepEqual(relative(live.sounds.slice(0, 1), live.contact), score('impact_ultimate', 'cast'));
  assert.deepEqual(combined.map(note => [note.name, note.channel, note.time, note.side]),
    [['shot', 'rupture', 0, 'left'], ['shot', 'rupture', 128, 'right']]);
});
