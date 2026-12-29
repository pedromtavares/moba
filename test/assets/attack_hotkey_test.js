const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('assets/js/hooks.js', 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace(/^Hooks\.\w+ = \{\.\.\..*;\n/gm, '')
  .replace('export default Hooks;', 'module.exports = Hooks;');

function environment() {
  const listeners = {};
  const clicks = {};
  const sent = [];
  const dialogs = [];
  const button = {
    closest: selector => selector.includes('button') ? button : null,
    disabled: false, visible: true, dataset: {hero: '42'},
    attributes: {'data-skill': '7', 'data-item': '8'},
    addEventListener: (event, handler) => { clicks[event] = handler; },
    getClientRects: () => button.visible ? [{}] : [],
    focus() { document.activeElement = this; },
    click() { if (!this.disabled) clicks.click({stopPropagation() {}}); }
  };
  const document = {
    activeElement: {closest: () => null},
    getElementById: id => id === 'attack-button' ? button : null,
    querySelectorAll: () => dialogs
  };
  const context = {
    module: {exports: {}},
    window: {
      addEventListener: (event, handler) => { listeners[event] = handler; },
      removeEventListener: (event, handler) => { if (listeners[event] === handler) delete listeners[event]; }
    },
    document,
    $: element => {
      const attrs = (element === '#attack-button' ? button : element).attributes || {};
      return {
        attr: (name, value) => value === undefined ? attrs[name] : (attrs[name] = value),
        addClass() {}, removeClass() {}, hasClass: () => false, text() {}
      };
    }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const hook = {el: button, pushEvent: (event, payload) => sent.push({event, payload})};
  const {AttackButton: attack, InstaSkill, InstaItem} = context.module.exports;
  attack.mounted.call(hook);

  function pick(type, id, detail = 1) {
    const handlers = {};
    const el = {
      dataset: {}, classList: {contains: () => false},
      attributes: {'phx-value-id': id, role: 'button'},
      getAttribute(name) { return this.attributes[name]; },
      setAttribute(name, value) { this.attributes[name] = value; },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      click() { handlers.click({detail: 0, stopPropagation() {}}); }
    };
    const selection = type === 'skill' ? InstaSkill : InstaItem;
    selection.mounted.call({el});
    document.activeElement = el;
    if (detail) handlers.click({detail, stopPropagation() {}});
    else handlers.keydown({key: ' ', preventDefault() {}, stopPropagation() {}});
    return el;
  }

  function press(options = {}) {
    const event = {
      code: 'Space', target: document.activeElement, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...options
    };
    listeners.keydown?.(event);
    // A focused native button activates on Space release unless keydown was consumed.
    if (event.target === button && event.code === 'Space' && !event.defaultPrevented) button.click();
    return event;
  }
  return {button, sent, dialogs, press, pick, document, listeners, destroy: () => attack.destroyed.call(hook)};
}

test('clicking a skill then pressing Space attacks once, including with an optional item', () => {
  for (const withItem of [false, true]) {
    const env = environment();
    env.button.attributes['data-item'] = '';
    env.pick('skill', '12');
    if (withItem) env.pick('item', '34');
    assert.equal(env.sent.length, 0);
    assert.equal(env.document.activeElement, env.button);
    assert.equal(env.press().defaultPrevented, false);
    assert.equal(env.sent.length, 1);
    assert.equal(env.sent[0].payload.skill_id, '12');
    assert.equal(env.sent[0].payload.item_id, withItem ? '34' : '');
  }
});

test('keyboard selection keeps focus on the skill or item without attacking', () => {
  const env = environment();
  for (const type of ['skill', 'item']) {
    const choice = env.pick(type, '12', 0);
    assert.equal(env.document.activeElement, choice);
    assert.equal(env.button.attributes['data-' + type], '12');
    assert.equal(env.sent.length, 0);
  }
});

test('Space attacks with the selected skill and item and prevents page scrolling', () => {
  const env = environment();
  assert.equal(env.press().defaultPrevented, true);
  assert.equal(env.sent.length, 1);
  assert.equal(env.sent[0].event, 'next-turn');
  assert.equal(env.sent[0].payload.skill_id, '7');
  assert.equal(env.sent[0].payload.item_id, '8');
  assert.equal(env.sent[0].payload.hero_id, '42');
  env.button.disabled = true;
  assert.equal(env.press().defaultPrevented, false);
  assert.equal(env.sent.length, 1);
});

test('typing, interactive controls, held keys and modified shortcuts do not attack', () => {
  const env = environment();
  for (const options of [
    {target: {closest: () => true}}, {repeat: true}, {isComposing: true},
    {altKey: true}, {ctrlKey: true}, {metaKey: true}, {shiftKey: true},
    {code: 'Enter'}, {defaultPrevented: true}
  ]) env.press(options);
  assert.equal(env.sent.length, 0);
});

test('hidden buttons and modal dialogs prevent Space attacks', () => {
  const env = environment();
  env.button.visible = false;
  assert.equal(env.press().defaultPrevented, false);
  env.button.visible = true;
  env.dialogs.push({getClientRects: () => [{}]});
  assert.equal(env.press().defaultPrevented, false);
  assert.equal(env.sent.length, 0);
});

test('leaving the battle removes the Space listener', () => {
  const env = environment();
  env.destroy();
  assert.equal(env.listeners.keydown, undefined);
  env.press();
  assert.equal(env.sent.length, 0);
});
