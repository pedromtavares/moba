const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('assets/js/hooks.js', 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace(/^Hooks\.(InvokeStage|CombatStage|InventoryOrder|LineupOrder|ManualCodex) = .*;\n/gm, '')
  .replace('export default Hooks;', 'module.exports = Hooks.ShopViewport;');

function environment({roster = true, desktop = true} = {}) {
  let observer;
  const properties = new Map();
  const spacing = new Map();
  const tabs = {id: 'hero-team-tabs', style: {}, getBoundingClientRect: () => ({height: 65})};
  const content = {getBoundingClientRect: () => ({left: 70, right: 1188})};
  const training = {querySelector: () => content, getBoundingClientRect: () => ({top: 0}), style: {setProperty: (key, value) => spacing.set(key, value)}};
  const progress = {getClientRects: () => desktop ? [{}] : [], getBoundingClientRect: () => ({right: 620})};
  const el = {
    previousElementSibling: roster ? tabs : null,
    style: {setProperty: (key, value) => properties.set(key, value)},
    getBoundingClientRect: () => ({top: 729, left: 0, right: 1200, height: 171}),
    closest: selector => selector === '.game-page' ? {} : selector === '.team-hero-panel' ? null : training,
    querySelector: () => progress
  };
  const context = {
    document: {addEventListener() {}, removeEventListener() {}},
    module: {exports: {}}, window: {innerHeight: 900, scrollY: 0, addEventListener() {}, removeEventListener() {}},
    ResizeObserver: class {
      constructor(callback) { observer = this; this.callback = callback; }
      observe(element) { this.observed = element; }
      disconnect() { this.disconnected = true; }
    }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const hook = {...context.module.exports, el};
  hook.mounted();
  return {hook, tabs, el, content, properties, spacing, observer};
}

test('external roster aligns with page content and ends at the XP bar without enlarging the HUD', () => {
  const page = environment();
  assert.equal(page.properties.get('--shop-hud-height'), '171px');
  assert.equal(page.tabs.style.left, '70px');
  assert.equal(page.tabs.style.width, '550px');
  assert.equal(page.tabs.style.bottom, '170px');
  assert.equal(page.tabs.style.visibility, 'visible');
  assert.equal(page.spacing.get('--team-hud-space'), '242px');
  assert.equal(page.spacing.get('--team-page-height'), '900px');
  page.content.getBoundingClientRect = () => ({left: 90, right: 1188});
  page.el.querySelector = () => ({getClientRects: () => [{}], getBoundingClientRect: () => ({right: 700})});
  page.observer.callback();
  assert.equal(page.tabs.style.left, '90px');
  assert.equal(page.tabs.style.width, '610px');
  page.hook.destroyed();
  assert.equal(page.observer.disconnected, true);
});

test('the team shop uses the grid even when its hero bar spans the entire viewport', () => {
  const page = environment();
  page.content.classList = {contains: name => name === 'has-team-camp'};
  page.el.getBoundingClientRect = () => ({top: 0, height: 900});
  page.observer.callback();
  assert.equal(page.tabs.style.width, '');
  assert.equal(page.tabs.style.bottom, '');
  assert.equal(page.spacing.get('--team-hud-space'), '242px');
});

test('returning from Roshan releases the fixed tabs without reserving the portrait height', () => {
  const page = environment();
  page.content.classList = {contains: name => name === 'has-team-camp'};
  page.tabs.getBoundingClientRect = () => ({height: 600});
  page.observer.callback();
  assert.equal(page.tabs.style.left, '');
  assert.equal(page.tabs.style.bottom, '');
  assert.equal(page.tabs.style.width, '');
  assert.equal(page.tabs.style.visibility, '');
  assert.equal(page.spacing.get('--team-hud-space'), '242px');
  assert.equal(page.spacing.get('--team-page-height'), '900px');
});

test('Roshan uses the panel bounds and the end of the XP bar for fixed tabs', () => {
  const page = environment();
  const panel = {getBoundingClientRect: () => ({left: 12, right: 1268})};
  const closest = page.el.closest;
  page.el.closest = selector => selector === '.team-hero-panel' ? panel : closest(selector);
  page.observer.callback();
  assert.equal(page.tabs.style.left, '12px');
  assert.equal(page.tabs.style.width, '608px');
});

test('mobile roster follows the full page content width when desktop hero stats are hidden', () => {
  const page = environment({desktop: false});
  assert.equal(page.tabs.style.left, '70px');
  assert.equal(page.tabs.style.width, '1118px');
});

test('solo camp keeps its scene and target scroll area above the fixed HUD', () => {
  const page = environment({roster: false});
  page.el.previousElementSibling = {
    classList: {contains: name => name === 'solo-camp'},
    getBoundingClientRect: () => ({top: 12}),
    style: {setProperty: (key, value) => page.spacing.set(key, value)}
  };
  page.observer.callback();
  assert.equal(page.spacing.get('--camp-height'), '717px');
  page.el.getBoundingClientRect = () => ({top: 646, height: 254});
  page.observer.callback();
  assert.equal(page.spacing.get('--camp-height'), '634px');
});

test('solo HUD reserves its current height for the shop and adds no roster space', () => {
  const page = environment({roster: false});
  assert.equal(page.properties.get('--shop-hud-height'), '171px');
  assert.equal(page.spacing.size, 0);
  page.el.getBoundingClientRect = () => ({top: 752, left: 0, right: 1200, height: 148});
  page.observer.callback();
  assert.equal(page.properties.get('--shop-hud-height'), '148px');
});
