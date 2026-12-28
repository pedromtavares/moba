import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const selection = await readFile(new URL('./invoke_selection.js', import.meta.url), 'utf8');
const source = (await readFile(new URL('./invoke_creation.js', import.meta.url), 'utf8'))
  .replace("'./invoke_selection'", `'data:text/javascript;base64,${Buffer.from(selection).toString('base64')}'`);
const {default: InvokeCreation} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

function draft(startPage, picked = 0) {
  const avatars = ['juggernaut', 'lina', 'tusk'].map(id => ({id, code: id, name: id, role: id}));
  const builds = Object.fromEntries(avatars.map(avatar => [avatar.role, [{skills: [`${avatar.id}-a`, 'b', 'c']}]]));
  const panel = {getAnimations: () => [], getBoundingClientRect: () => ({})};
  const label = {};
  const button = {disabled: false, focus() { this.focused = true; }, querySelector: () => label};
  const ui = Object.assign(Object.create(InvokeCreation.prototype), {
    data: {avatars, builds, named: false},
    state: {avatar: avatars[picked].id, skills: ['custom-a', 'custom-b', 'custom-c'], custom: true, preset: null},
    picks: avatars.slice(0, picked).map(avatar => ({avatar: avatar.id, skills: builds[avatar.role][0].skills, preset: 0})),
    draft: {dataset: {guest: String(startPage)}},
    draftAction: button,
    drafted: new Set(avatars.slice(0, picked).map(avatar => avatar.id)),
    hook: {}, el: {querySelector: selector => selector === '.invoke-build-panel' ? panel : button},
    renderDraft() {}, render() { this.renderedState = this.state; },
    save() { this.savedState = this.state; }, focusSelectedHero() { this.heroFocused = true; }
  });
  return {ui, button, label};
}

for (const startPage of [false, true]) {
  test(`${startPage ? '/start' : '/new'} keeps custom skills and focuses the next mobile draft action`, t => {
    const prior = globalThis.window;
    globalThis.window = {innerWidth: 390};
    t.after(() => { globalThis.window = prior; });
    for (let picked = 0; picked < 3; picked++) {
      const {ui, button} = draft(startPage, picked);
      const skills = [...ui.state.skills];
      const avatar = ui.state.avatar;
      ui.create();

      assert.deepEqual(ui.picks[picked], {avatar, skills, preset: null});
      assert.equal(ui.renderedState.custom, false);
      assert.equal(ui.savedState.custom, false);
      assert.equal(ui.state.avatar, ui.data.avatars[Math.min(picked + 1, 2)].id);
      assert.equal(ui.state.preset, 0);
      assert.deepEqual(ui.state.skills, ui.data.builds[ui.state.avatar][0].skills);
      assert.equal(!!ui.heroFocused, picked < 2);
      assert.equal(!!button.focused, picked === 2);
    }
  });
}

test('only the complete roster can submit the form, including after removing a pick', () => {
  const {ui, button, label} = draft(true, 2);
  const avatar = ui.data.avatars[2];
  ui.renderDraftAction(avatar);
  assert.equal(button.type, 'button');
  assert.equal(button.disabled, false);
  assert.equal(label.textContent, 'Pick tusk');
  ui.create();
  ui.renderDraftAction(avatar);
  assert.equal(button.type, 'submit');
  assert.equal(label.textContent, 'Begin training');
  ui.picks.shift();
  ui.updateDraft();
  ui.renderDraftAction(ui.data.avatars[0]);
  assert.equal(button.type, 'button');
  assert.equal(button.disabled, false);
  assert.equal(label.textContent, 'Pick juggernaut');
});

test('an incomplete custom build stays open without adding a roster pick', () => {
  const {ui, button} = draft(true);
  ui.state.skills.pop();
  ui.renderDraftAction(ui.data.avatars[0]);
  assert.equal(button.disabled, true);
  ui.create();
  assert.equal(ui.picks.length, 0);
  assert.equal(ui.state.custom, true);
});
