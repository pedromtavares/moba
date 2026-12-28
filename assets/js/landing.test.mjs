import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initLanding} from './landing.js';

// Model the two browser history entries without a Phoenix socket or canvas.
function entrance(t, direct = false) {
  const link = href => Object.assign(new EventTarget(), {href, pathname: href, focus() {}});
  const play = link('/start');
  const back = link('/');
  const panel = {dataset: {}};
  const page = Object.assign(new EventTarget(), {
    classList: {toggle() {}},
    querySelector: selector => ({'#draft-back': back, '#invoke-modern': panel})[selector]
  });
  const cover = {querySelector: selector => selector === '#landing-entrance' ? play : {getContext: () => null}};
  const body = {dataset: {screen: direct ? 'draft' : 'landing'}, classList: {toggle() {}}};
  const browser = Object.assign(new EventTarget(), {
    matchMedia: () => ({matches: true}), setInterval() {}, scrollTo() {}
  });
  const location = {pathname: direct ? '/start' : '/'};
  const history = {
    pushState(state, _, path) { this.state = state; location.pathname = path; },
    replaceState(state, _, path) { this.pushState(state, _, path); },
    back() { location.pathname = '/'; browser.dispatchEvent(new Event('popstate')); }
  };
  for (const [key, value] of Object.entries({
    document: {body, getElementById: () => page}, window: browser, history, location
  })) {
    const previous = globalThis[key];
    globalThis[key] = value;
    t.after(() => { if (previous === undefined) delete globalThis[key]; else globalThis[key] = previous; });
  }
  const mounted = t.mock.fn(function () {
    assert.equal(this.el, panel);
    this.creation = {viewer: {open: false}};
  });
  initLanding(cover, {mounted, hideTooltips() {}});
  return {cover, page, play, back, location, mounted};
}

function click(link, modifiers = {}) {
  const event = Object.assign(new Event('click', {cancelable: true}), {button: 0, ...modifiers});
  link.dispatchEvent(event);
  return event.defaultPrevented;
}

test('Play free opens the local draft once and Back keeps it for the next visit', t => {
  const {cover, page, play, back, location, mounted} = entrance(t);
  assert.equal(click(play, {metaKey: true}), false);
  assert.equal(mounted.mock.callCount(), 0);
  assert.ok(page.hidden);
  assert.ok(click(play));
  assert.equal(location.pathname, '/start');
  assert.ok(cover.inert && !page.hidden);
  assert.equal(mounted.mock.callCount(), 1);
  assert.ok(click(back));
  assert.ok(!cover.inert && page.hidden);
  assert.equal(location.pathname, '/');
  assert.ok(click(play));
  assert.equal(mounted.mock.callCount(), 1);
});

test('a direct visit to /start can return to the cover without leaving the site', t => {
  const {cover, page, back, location, mounted} = entrance(t, true);
  assert.equal(mounted.mock.callCount(), 1);
  assert.ok(cover.inert && !page.hidden);
  assert.ok(click(back));
  assert.equal(location.pathname, '/');
  assert.ok(!cover.inert && page.hidden);
});
