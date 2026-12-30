import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initOnboardingLifecycle, OnboardingBattle, OnboardingTraining, OnboardingReveal} from './onboarding.js';

function browser(t) {
  const calls = [];
  const listeners = {};
  const win = {
    innerHeight: 667,
    matchMedia: () => ({matches: true}),
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener(name) { delete listeners[name]; }
  };
  const doc = {...win, hidden: false, querySelector: () => ({content: 'test-csrf'})};
  class Observer {
    constructor(fn) { this.callback = fn; this.nodes = []; }
    observe(el) { this.nodes.push(el); }
    disconnect() { this.nodes = []; }
    show(...targets) {
      this.callback(targets.map(target => ({target, isIntersecting: true, intersectionRatio: 1})));
    }
  }
  const send = async (path, options) => {
    calls.push({path, options, body: JSON.parse(options.body)});
    return {ok: true};
  };
  for (const [key, value] of Object.entries({
    window: win, document: doc, fetch: send, MutationObserver: Observer, IntersectionObserver: Observer, ResizeObserver: Observer
  })) {
    const prior = globalThis[key];
    globalThis[key] = value;
    t.after(() => { if (prior === undefined) delete globalThis[key]; else globalThis[key] = prior; });
  }
  return {calls, doc, listeners, names: () => calls.map(call => call.body.event)};
}

test('training reports only visible screens, once per milestone, without player or visit credentials', t => {
  const {calls, doc, listeners, names} = browser(t);
  const el = {dataset: {onboardingTeam: '45', onboardingStage: 'training_viewed'}};
  const hook = {...OnboardingTraining, el};
  doc.hidden = true;
  hook.mounted();
  assert.equal(calls.length, 0);
  doc.hidden = false;
  listeners.visibilitychange();
  hook.updated();
  assert.equal(calls[0].path, '/onboarding/events');
  assert.equal(calls[0].options.headers['x-csrf-token'], 'test-csrf');
  assert.equal(calls[0].options.keepalive, true);
  assert.deepEqual(calls[0].body, {team: 45, turn: 0, device: 'mobile', event: 'training_viewed'});
  el.dataset.onboardingStage = 'training_returned';
  hook.updated();
  hook.destroyed();
  assert.deepEqual(names(), ['training_viewed', 'training_returned']);
  assert.deepEqual(listeners, {});
});

test('a hidden, busy or disconnected battle cannot register a ready attack or a visible result', t => {
  const {doc, calls, listeners, names} = browser(t);
  const stage = {dataset: {presenting: 'true'}};
  const attack = {disabled: false, closest: selector => selector === '#attack-button' ? attack : null};
  const field = {};
  const nodes = {'#combat-stage': stage, '.stage-world': field, '#attack-button': attack};
  const el = {
    dataset: {onboardingTeam: '46', active: 'true', onboardingTurn: '3', onboardingAuto: 'false'},
    querySelector: name => nodes[name], contains: () => true
  };
  const hook = {...OnboardingBattle, el};
  hook.mounted();
  assert.ok(hook.viewport.nodes.includes(field));
  hook.viewport.show(field, attack);
  assert.deepEqual(names(), ['battle_screen_ready']);
  listeners.click({target: attack});
  assert.equal(names().at(-1), 'attack_blocked_during_animation');
  doc.hidden = true;
  stage.dataset.presenting = 'false';
  hook.playback.callback();
  assert.equal(calls.length, 2);
  doc.hidden = false;
  listeners.visibilitychange();
  listeners.click({target: attack});
  assert.deepEqual(names().slice(2), ['player_turn_ready', 'attack_clicked']);
  assert.ok(calls.slice(1).every(call => call.body.turn === 3));
  el.dataset.onboardingAuto = 'true';
  el.dataset.onboardingTurn = '4';
  attack.disabled = true;
  hook.updated();
  hook.viewport.show(attack);
  hook.disconnected();
  hook.playback.callback();
  assert.deepEqual(names().slice(4), ['auto_battle_enabled', 'battle_connection_lost']);
  el.dataset.active = 'false';
  const result = {dataset: {firstVictory: 'true'}};
  nodes['#training-battle-result'] = result;
  stage.dataset.presenting = 'true';
  hook.reconnected();
  hook.viewport.show(result);
  assert.equal(calls.length, 6);
  stage.dataset.presenting = 'false';
  hook.playback.callback();
  const link = {dataset: {firstUpgrade: 'true'}, closest: selector => selector === '#training-continue' && link};
  listeners.click({target: link});
  assert.deepEqual(names().slice(6), [
    'battle_result_visible', 'first_victory_visible', 'continue_training_clicked', 'upgrade_skills_clicked'
  ]);
  hook.destroyed();
  assert.deepEqual(listeners, {});
  assert.deepEqual(hook.viewport.nodes, []);
  assert.deepEqual(hook.playback.nodes, []);
});

test('pagehide and the socket teardown count as one exit, even across a cached page restore', t => {
  const {calls, listeners, names} = browser(t);
  initOnboardingLifecycle();
  const dataset = {onboardingTeam: '49', active: 'true', onboardingTurn: '3'};
  const hook = {...OnboardingBattle, el: {dataset, querySelector: () => null}};
  hook.mounted();
  listeners.pagehide();
  hook.disconnected();
  assert.deepEqual(names(), ['battle_page_exit']);
  assert.equal(calls[0].body.turn, 3);
  listeners.pageshow();
  hook.reconnected();
  hook.disconnected();
  listeners.pagehide();
  hook.disconnected();
  listeners.pageshow();
  assert.deepEqual(names(), ['battle_page_exit', 'battle_connection_lost']);
  hook.destroyed();
});

test('a hidden tab is not a page exit and leaving a finished battle sends neither event', t => {
  const {doc, listeners, names} = browser(t);
  initOnboardingLifecycle();
  const dataset = {onboardingTeam: '50', active: 'true', onboardingTurn: '1'};
  const hook = {...OnboardingBattle, el: {dataset, querySelector: () => null}};
  hook.mounted();
  doc.hidden = true;
  listeners.visibilitychange();
  assert.deepEqual(names(), []);
  hook.disconnected();
  assert.deepEqual(names(), ['battle_connection_lost']);
  dataset.active = 'false';
  hook.reconnected();
  listeners.pagehide();
  hook.disconnected();
  listeners.pageshow();
  assert.deepEqual(names(), ['battle_connection_lost']);
  hook.destroyed();
});

test('a first win on a retry never overwrites the first-battle observations', t => {
  const {names} = browser(t);
  const stage = {dataset: {presenting: 'false'}};
  const result = {dataset: {firstVictory: 'true'}};
  const el = {dataset: {onboardingTeam: '47', active: 'false'}, querySelector: selector => ({
    '#combat-stage': stage, '#training-battle-result': result
  })[selector]};
  const hook = {...OnboardingBattle, el};
  hook.mounted();
  hook.viewport.show(stage, result);
  assert.deepEqual(names(), ['first_victory_visible']);
  hook.destroyed();
});

test('auto match is enabled once across a knockout and the next hero taking over', t => {
  const {names} = browser(t);
  const dataset = {onboardingTeam: '48', active: 'true', onboardingTurn: '1', onboardingAuto: 'true'};
  const hook = {...OnboardingBattle, el: {dataset, querySelector: () => null}};
  hook.mounted();
  dataset.active = 'false';
  hook.updated();
  dataset.onboardingTurn = '4';
  dataset.active = 'true';
  hook.updated();
  assert.deepEqual(names(), ['auto_battle_enabled']);
  hook.destroyed();
});

test('the cue brings the attack and skill explanation into view together, only when offscreen and ready', t => {
  browser(t);
  for (const bottom of [560, 780]) {
    const action = {getBoundingClientRect: () => ({top: bottom - 95, bottom}), scrollIntoView: t.mock.fn()};
    const el = {closest: selector => selector === '.action-submit' ? action : null};
    const hook = {...OnboardingReveal, el};
    hook.mounted();
    hook.size.callback([{contentRect: {height: 0}}]);
    assert.equal(action.scrollIntoView.mock.callCount(), 0);
    hook.size.callback([{contentRect: {height: 24}}]);
    assert.equal(action.scrollIntoView.mock.callCount(), Number(bottom > 667));
    assert.deepEqual(hook.size.nodes, []);
    hook.destroyed();
  }
});

test('a result partly above the viewport scrolls back into view after the final hit', t => {
  browser(t);
  const el = {closest: () => null, getBoundingClientRect: () => ({top: -46, bottom: 310}), scrollIntoView: t.mock.fn()};
  const hook = {...OnboardingReveal, el};
  hook.mounted();
  hook.size.callback([{contentRect: {height: 356}}]);
  assert.equal(el.scrollIntoView.mock.callCount(), 1);
  hook.destroyed();
});
