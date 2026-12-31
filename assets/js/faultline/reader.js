import {panelName, statusNames} from './sequence.js';

const key = 'training.step';
const signed = value => (value < 0 ? '−' : '+') + Math.abs(value);
const owner = (units, side) => {
  const unit = units.find(u => u.side === side);
  return unit.you ? 'You' : panelName(unit);
};

// Keep the last change that still has a corresponding action in the footer.
export function healthMark(actions, side) {
  const event = Object.values(actions).filter(e => e && e.after[side].hp !== e.before[side].hp)
    .sort((a, b) => b.number - a.number)[0];
  if (!event) return;
  const {hp, maxHp} = event.after[side];
  if (!(maxHp > 0)) return;
  // A max-health debuff can shorten the gauge. Clip only the drawn trace.
  const old = event.before[side].hp;
  const start = Math.min(hp, old);
  const end = Math.min(maxHp, Math.max(hp, old));
  return {turn: event.number, amount: hp - old, start: start / maxHp, width: (end - start) / maxHp};
}

const controlHints = {
  stunned: 'Stun skips the affected hero’s action.',
  silenced: 'Silence forces a basic attack.',
  disarmed: 'Disarm prevents normal attack damage.',
  charging: 'Stun or silence can interrupt a charged skill.'
};

// Use the net change the player can verify against the meters. A finishing
// blow can do more damage than the opponent had health left. Leech, recoil,
// shields and simultaneous effects can also make these two numbers differ.
export function explainTurn(event, units) {
  const {actor, target, before, after, flag} = event;
  const changes = [];
  const add = (text, tone) => changes.push({text, tone});
  const name = side => owner(units, side);
  if (flag === 'Stunned') add('Stunned · Turn skipped', 'status');
  if (flag === 'Charging') add('Charging', 'status');
  if (flag === 'Miss') add('Missed', 'status');
  if (flag === 'Evaded') add(name(target) + ' dodged', 'status');
  if (flag === 'Guarded') add(name(target) + ' blocked', 'status');
  for (const side of [target, actor]) {
    const delta = after[side].hp - before[side].hp;
    if (delta) add(name(side) + ' ' + signed(delta) + ' HP', delta > 0 ? 'heal' : 'loss');
  }
  if (event.cues?.some(c => c.side === target && c.code === 'counter_helix')) add('Counter Helix', 'status');
  for (const {code, side} of event.signals || []) {
    const label = code === 'null_armor' ? 'Armor ignored' : statusNames[code];
    if (!label || label === flag || (code === 'stunned' && flag === 'Stunned')) continue;
    add(name(side) + ' · ' + label, 'status');
  }
  if (flag === 'Critical' || flag === 'Finishing blow') add(flag, 'status');
  for (const side of [target, actor]) {
    const unit = after[side];
    const changeCount = changes.length;
    for (const stat of unit.combatStats || []) {
      const prior = before[side].combatStats?.find(s => s.key === stat.key);
      const value = stat.value - prior?.value;
      if (value) add(name(side) + ' ' + signed(value) + ' ' + stat.name, value > 0 ? 'heal' : 'loss');
    }
    if (unit.delayed && !before[side].delayed) add(name(side) + ' · Trap set', 'status');
    for (const effect of unit.activeEffects || []) {
      if (effect.kind === 'status' || before[side].activeEffects?.some(e => e.code === effect.code)) continue;
      // The title already names the skill. When its effect can be
      // quantified, give the short recap to the changes and energy cost.
      if (effect.code === event.code && changes.length > changeCount) continue;
      if (effect.kind === 'buff' || effect.kind === 'debuff') add(name(side) + ' · ' + effect.name, 'status');
    }
  }
  for (const side of [target, actor]) {
    const amount = after[side].mp - before[side].mp;
    if (amount) add(name(side) + ' ' + signed(amount) + ' energy', 'energy');
  }
  if (!changes.length) add(event.effects?.[0]?.name || 'No HP change', 'neutral');
  return changes;
}

function changeText(changes) {
  return changes.map(({text, tone}) => {
    const chip = document.createElement('span');
    chip.dataset.tone = tone;
    chip.textContent = text;
    return chip;
  });
}

export class TurnReader {
  constructor(stage) {
    this.stage = stage;
    this.el = stage.el;
    this.step = this.el.querySelector('#training-step');
    this.prompt = this.el.querySelector('#training-step-prompt');
    this.next = this.el.querySelector('#training-step-next');
    this.dialog = this.el.querySelector('#training-turn-reader');
    const find = selector => this.dialog.querySelector(selector);
    this.back = find('#turn-reader-previous');
    this.forward = find('#turn-reader-next');
    this.listeners = new AbortController();
    const listen = (el, type, fn) => el.addEventListener(type, fn, {signal: this.listeners.signal});
    if (this.step) {
      try { this.stepping = localStorage.getItem(key) === 'on'; } catch (_) { /* optional */ }
      this.step.setAttribute('aria-pressed', String(!!this.stepping));
      listen(this.step, 'click', () => {
        this.stepping = !this.stepping;
        this.step.setAttribute('aria-pressed', String(this.stepping));
        try { localStorage.setItem(key, this.stepping ? 'on' : 'off'); } catch (_) { /* optional */ }
        if (!this.stepping && !this.reading) this.resume();
        else if (!stage.busy) stage.trainingReady();
      });
    }
    listen(this.next, 'click', () => this.resume());
    listen(this.back, 'click', () => this.read(this.index - 1));
    listen(this.forward, 'click', () => this.read(this.index + 1));
    listen(find('#turn-reader-close'), 'click', () => this.dialog.close());
    listen(this.dialog, 'close', () => this.syncReading());
    listen(this.dialog, 'keydown', event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        this.read(this.index + (event.key === 'ArrowRight' ? 1 : -1));
      }
    });
    for (const button of this.el.querySelectorAll('[data-read-action]')) {
      listen(button, 'click', () => {
        const event = stage.actions[button.dataset.readAction];
        if (!event) return;
        const last = Math.max(...Object.values(stage.actions).map(a => a?.number || 0));
        this.history = stage.scene.events.filter(turn => turn.number <= last);
        this.read(this.history.findIndex(turn => turn.number === event.number));
        this.dialog.showModal();
        this.syncReading();
      });
    }
    listen(document, 'keydown', event => {
      if (this.prompt.hidden || this.dialog.open || event.code !== 'Space' || event.defaultPrevented ||
          event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
          event.target.closest('button, a, input, select, textarea, [role=button], [contenteditable]')) return;
      event.preventDefault();
      this.resume();
    });
  }

  get reading() {
    return this.dialog.open || this.stage.el.dataset.logExpanded === 'true';
  }

  syncReading() {
    if (!this.waiting) return;
    this.prompt.hidden = this.reading;
    if (!this.reading && !this.stepping) this.resume();
  }

  read(index) {
    const turn = this.history[index];
    if (!turn) return;
    this.index = index;
    const {units} = this.stage.scene;
    const hero = units.find(u => u.side === turn.actor);
    const find = selector => this.dialog.querySelector(selector);
    find('[data-read-turn]').textContent = 'Turn ' + turn.number + '  /  ' + (hero.you ? 'Your hero' : panelName(hero));
    find('#turn-reader-title').textContent = panelName(hero) + ' · ' + turn.skill;
    find('[data-read-changes]').replaceChildren(...changeText(explainTurn(turn, units)));
    const hints = new Set(turn.signals?.map(s => controlHints[s.code]).filter(Boolean));
    find('[data-read-effects]').replaceChildren(...[...(turn.details || []), ...hints].map(text => {
      const line = document.createElement('p');
      line.textContent = text;
      return line;
    }));
    find('section').scrollTop = 0;
    find('[data-read-position]').textContent = (index + 1) + ' / ' + this.history.length;
    this.back.disabled = index === 0;
    this.forward.disabled = index + 1 === this.history.length;
  }

  record(action, event) {
    const button = action.querySelector('[data-read-action]');
    const {units} = this.stage.scene;
    const hero = units.find(u => u.side === button.dataset.readAction);
    const label = action.querySelector('[data-stage-action-owner]');
    for (const {side} of units) {
      const fighter = this.el.querySelector('[data-side="' + side + '"]');
      const bar = fighter.querySelector('.stage-health');
      const change = fighter.querySelector('[data-health-change]');
      const mark = healthMark(this.stage.actions, side);
      change.hidden = !mark;
      bar.dataset.trace = mark ? mark.amount < 0 ? 'loss' : 'heal' : '';
      if (!mark) continue;
      change.textContent = signed(mark.amount);
      change.dataset.tone = bar.dataset.trace;
      change.title = 'Turn ' + mark.turn + ' · ' + signed(mark.amount) + ' HP';
      bar.style.setProperty('--trace-start', mark.start * 100 + '%');
      bar.style.setProperty('--trace-width', mark.width * 100 + '%');
    }
    button.hidden = !event;
    if (!event) {
      label.textContent = hero.you ? 'Your last action' : panelName(hero) + '’s last action';
      return;
    }
    label.textContent = 'Turn ' + event.number + '  /  ' + (hero.you ? 'You' : panelName(hero));
    button.setAttribute('aria-label', 'Read turn ' + event.number + ' details');
    const effects = explainTurn(event, units);
    const summary = action.querySelector('[data-stage-summary]');
    summary.replaceChildren(...changeText(effects.slice(0, 3)));
    summary.setAttribute('aria-label', panelName(hero) + ' · ' + event.skill + '. ' + effects.map(e => e.text).join('. '));
    action.querySelector('[data-stage-flag]').textContent = '';
  }

  // Gate only the existing acknowledgement. No extra battle action or timer
  // is sent. A stale frame can never be acknowledged from a later pairing.
  hold(frame, callback) {
    if (this.stage.scene.turnDeadline || !frame || frame === this.approved || !(this.stepping || this.reading)) return false;
    this.waiting = {frame, callback};
    this.prompt.hidden = this.reading;
    const {scene} = this.stage;
    this.next.querySelector('[data-step-label]').textContent = scene.finished && !this.stage.busy ? 'Continue' : 'Next action';
    return true;
  }

  resume() {
    if (!this.waiting || this.reading) return;
    const {frame, callback} = this.waiting;
    this.approved = frame;
    this.waiting = null;
    this.prompt.hidden = true;
    callback();
  }

  clear() {
    this.waiting = null;
    this.approved = null;
    this.prompt.hidden = true;
  }

  destroy() {
    this.listeners.abort();
    this.dialog.close();
    this.clear();
  }
}

export function mountReader(stage) {
  if (stage.el.querySelector('#training-turn-reader')) return new TurnReader(stage);
}
