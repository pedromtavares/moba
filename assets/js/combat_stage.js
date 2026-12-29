const number = value => Math.round(Number(value) || 0);
const percent = (value, total) => total > 0 ? Math.max(0, Math.min(100, value / total * 100)) : 0;
const speedDurations = {normal: 2, fast: 1, instant: 0};

// Choose the largest square icons that fit the fixed effects area, preferring one row.
export const effectGrid = (count, width, height, maxSize = 72, gap = 6) => {
  let best = {columns: 1, size: 0};
  for (let columns = count; columns >= 1; columns--) {
    const rows = Math.ceil(count / columns);
    const size = Math.floor(Math.min(maxSize, (width - gap * (columns - 1)) / columns, (height - gap * (rows - 1)) / rows));
    if (size > best.size) best = {columns, size};
  }
  return best;
};

export default {
  mounted() {
    this.epoch = 0;
    this.animations = new Set();
    this.waits = new Map();
    this.queue = [];
    this.busy = false;
    this.actions = {};
    this.activeEffects = {};
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.speedButtons = [...this.el.querySelectorAll('[data-speed-choice]')];
    this.replayButton = this.el.querySelector('[data-stage-replay]');
    this.setSpeed(this.el.dataset.battleSpeed);
    this.onSpeed = event => {
      const {speedChoice} = event.currentTarget.dataset;
      if (speedChoice === this.speed) return;
      this.setSpeed(speedChoice);
      if (this.speed === 'instant' || !this.busy) {
        this.cancel();
        this.settle();
      }
      this.pushEvent('battle-speed', {speed: speedChoice}).catch(() => {});
      this.trainingReady();
    };
    this.onReplay = () => {
      if (this.speed === 'instant' || this.busy || !this.scene.events.length) return;
      this.queue.push(...(this.scene.fullReplay ? this.scene.events : this.scene.events.slice(-2)));
      this.drain();
    };
    this.guard = event => {
      if (this.busy && event.target.closest('#attack-button, [data-battle-continue=true]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    this.speedButtons.forEach(button => button.addEventListener('click', this.onSpeed));
    this.replayButton.addEventListener('click', this.onReplay);
    document.addEventListener('click', this.guard, true);
    this.effectObserver = new ResizeObserver(entries => {
      entries.forEach(({target, contentRect}) => this.fitEffects(target, contentRect.width, contentRect.height));
    });
    this.el.querySelectorAll('[data-stage-effects]').forEach(row => this.effectObserver.observe(row));
    this.formation = this.mountFormation?.(this.el.querySelector('#training-field'));
    this.reader = this.mountReader?.(this);
    this.reset(JSON.parse(this.el.dataset.scene));
  },

  updated() {
    // LiveView merges data attributes even on a phx-update="ignore" root.
    // A speed or log patch must not expose the result during a held replay.
    this.el.dataset.playbackSpeed = this.speed;
    this.el.dataset.presenting = String(this.busy);
    const scene = JSON.parse(this.el.dataset.scene);
    if (scene.id !== this.scene.id || (this.reader && scene.events.length < this.scene.events.length)) return this.reset(scene);
    this.scene = scene;
    this.renderTurnClock();
    this.renderLogToggle();
    const fresh = scene.events.filter(event => event.number > this.seen);
    this.seen = Math.max(this.seen, ...scene.events.map(event => event.number));
    if (this.speed !== 'instant') this.queue.push(...fresh);
    if (!this.busy && this.queue.length) this.drain();
    else if (!this.busy) this.settle();
    if (!this.busy) this.trainingReady();
  },

  disconnected() { this.cancel(); this.settle(); },
  reconnected() { this.trainingFrame = null; this.trainingReady(); },
  destroyed() {
    this.reader?.destroy();
    this.formation?.destroy();
    this.cancel();
    this.effectObserver.disconnect();
    clearInterval(this.turnClockInterval);
    this.speedButtons.forEach(button => button.removeEventListener('click', this.onSpeed));
    this.replayButton.removeEventListener('click', this.onReplay);
    document.removeEventListener('click', this.guard, true);
  },

  reset(scene) {
    this.cancel();
    this.trainingFrame = null;
    this.reader?.dialog.close();
    this.scene = scene;
    this.actions = {};
    this.activeEffects = {};
    this.seen = Math.max(0, ...scene.events.map(event => event.number));
    scene.units.forEach(unit => this.renderBuild(unit));
    this.settle();
    this.trainingReady();
  },

  trainingReady() {
    const playback = this.scene.trainingPlayback;
    if (this.busy) return;
    if (!playback?.enabled) return this.reader?.clear();
    if (playback.frame === this.trainingFrame || playback.frame === this.pendingTrainingFrame?.frame) return;
    const frame = playback.frame;
    const hold = () => this.reader && this.scene.events.length && this.reader.hold(frame, () => this.trainingReady());
    if (hold()) return;
    const pending = {frame};
    this.pendingTrainingFrame = pending;
    const epoch = this.epoch;
    const linger = this.reader && this.speed === 'normal' && this.scene.events.length ? 515 : 160;
    const advanced = this.reader?.approved === frame;
    this.wait(advanced ? 0 : this.scene.finished ? 650 : linger).then(() => {
      if (this.pendingTrainingFrame !== pending) return;
      this.pendingTrainingFrame = null;
      if (epoch !== this.epoch || !this.scene.trainingPlayback?.enabled || this.scene.trainingPlayback.frame !== frame) return;
      if (this.busy || hold()) return;
      const target = this.el.closest('[data-training-encounter]');
      if (target) {
        this.trainingFrame = frame;
        this.pushEventTo(target, 'training-playback-ready', {frame});
      }
    });
  },

  renderBuild(unit) {
    const build = this.el.querySelector(`[data-build-side="${unit.side}"]`);
    build.setAttribute('aria-label', `${unit.name} loadout`);
    const fighter = this.el.querySelector(`[data-side="${unit.side}"]`);
    fighter.querySelector('[data-build-league]').src = `/images/league/${unit.build.tier}.png`;
    fighter.querySelector('[data-build-difficulty]').textContent = unit.build.difficulty;
    ['skills', 'items'].forEach(kind => {
      const row = build.querySelector(`[data-build-${kind}]`);
      row.setAttribute('aria-label', `${unit.name} ${kind}`);
      row.hidden = !unit.build[kind].length;
      row.replaceChildren(...unit.build[kind].map(resource => {
        const tile = document.createElement('span');
        tile.className = 'stage-build-resource';
        tile.dataset.buildCode = resource.code;
        if (resource.cooldownCodes) tile.dataset.cooldownCodes = resource.cooldownCodes.join(',');
        if (resource.passiveCooldownCodes?.length) tile.dataset.passiveCooldownCodes = resource.passiveCooldownCodes.join(',');
        const image = document.createElement('img');
        image.id = `stage-build-${unit.side}-${kind === 'skills' ? 'skill' : 'item'}-${resource.id}`;
        image.src = resource.image;
        image.alt = resource.name;
        image.title = resource.tooltip;
        image.setAttribute('data-toggle', 'tooltip');
        image.tabIndex = 0;
        const cooldown = document.createElement('span');
        cooldown.setAttribute('data-build-cooldown', '');
        cooldown.setAttribute('aria-label', `${resource.name} cooldown in turns`);
        cooldown.hidden = true;
        tile.append(image, cooldown);
        if (resource.forgedEpic) {
          tile.classList.add('forged-item-slot');
          const inset = document.createElement('span');
          inset.className = 'forged-item-inset';
          inset.setAttribute('aria-hidden', 'true');
          const epicImage = document.createElement('img');
          epicImage.src = resource.forgedEpic;
          epicImage.alt = '';
          inset.append(epicImage);
          tile.append(inset);
        }
        return tile;
      }));
    });
    this.refreshTooltips();
  },

  cancel() {
    this.reader?.clear();
    this.endStep?.();
    this.formation?.stop?.();
    if (this.logScrollFrame) cancelAnimationFrame(this.logScrollFrame);
    this.epoch++;
    this.pendingTrainingFrame = null;
    this.queue = [];
    this.busy = false;
    this.animations.forEach(animation => animation.cancel());
    this.animations.clear();
    this.waits.forEach((resolve, timer) => { clearTimeout(timer); resolve(); });
    this.waits.clear();
    if (this.el) {
      this.el.dataset.presenting = 'false';
      this.el.querySelector('.stage-vfx').replaceChildren();
    }
  },

  setSpeed(speed) {
    this.speed = Object.hasOwn(speedDurations, speed) ? speed : 'normal';
    this.el.dataset.playbackSpeed = this.speed;
    this.speedButtons.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.speedChoice === this.speed));
    });
  },

  setUnits(units) {
    units.forEach(unit => {
      const fighter = this.el.querySelector(`[data-side="${unit.side}"]`);
      if (unit.art) {
        fighter.querySelector('.stage-art').src = unit.art;
        fighter.querySelector('.stage-art').alt = unit.avatar;
      }
      if (unit.name) fighter.querySelector('[data-unit-name]').textContent = unit.name;
      fighter.querySelector('[data-unit-allegiance]').textContent = unit.you ? 'Your hero' : unit.avatar;
      fighter.querySelector('[data-unit-level]').textContent = unit.level;
      fighter.querySelector('[data-unit-avatar]').textContent = unit.you && unit.name !== unit.avatar ? ` · ${unit.avatar}` : '';
      fighter.querySelector('.stage-health').setAttribute('aria-label', `${unit.name} health`);
      const action = this.el.querySelector(`[data-action-side="${unit.side}"]`);
      action.setAttribute('aria-label', `${unit.name} last action`);
      action.querySelector('[data-stage-action-owner]').textContent = unit.you ? 'Your last action' : `${unit.name}’s last action`;
      action.querySelector('[data-stage-effects]').setAttribute('aria-label', `${unit.name} triggered effects`);
      this.setVitals(unit.side, unit);
    });
  },

  setVitals(side, unit) {
    const fighter = this.el.querySelector(`[data-side="${side}"]`);
    fighter.dataset.dead = String(unit.hp <= 0);
    this.renderControlStatuses(fighter, unit);
    fighter.querySelector('[data-unit-hp]').textContent = number(unit.hp);
    fighter.querySelector('[data-unit-max-hp]').textContent = number(unit.maxHp);
    fighter.querySelector('[data-unit-mp]').textContent = `${number(unit.mp)} / ${number(unit.maxMp)}`;
    const hp = `${percent(unit.hp, unit.maxHp)}%`;
    const healthLabel = unit.hp > 0 && unit.maxHp > 0 ? Math.max(1, Math.round(percent(unit.hp, unit.maxHp))) : 0;
    fighter.querySelector('[data-unit-hp-percent]').textContent = `${healthLabel}%`;
    fighter.querySelector('.stage-health-fill').style.width = hp;
    fighter.querySelector('.stage-health-trail').style.width = hp;
    fighter.querySelector('.stage-energy-fill').style.width = `${percent(unit.mp, unit.maxMp)}%`;
    const gauge = fighter.querySelector('.stage-health');
    gauge.setAttribute('aria-valuenow', number(unit.hp));
    gauge.setAttribute('aria-valuemax', number(unit.maxHp));
    this.renderCombatStats(fighter, unit.combatStats);
    this.activeEffects[side] = unit.activeEffects;
    this.renderEffectIcons(side);
    this.renderBuildCooldowns(side, unit.cooldowns);
  },

  renderCombatStats(fighter, stats) {
    stats.forEach(stat => {
      const badge = fighter.querySelector(`[data-combat-stat="${stat.key}"]`);
      const previous = Number(badge.dataset.statTotal);
      const previousDelta = Number(badge.dataset.statDelta);
      const value = number(stat.value);
      const delta = number(stat.modifier);
      badge.title = stat.tooltip;
      badge.dataset.statTotal = String(value);
      badge.dataset.statDelta = String(delta);
      badge.dataset.statState = delta > 0 ? 'buff' : delta < 0 ? 'debuff' : 'normal';
      badge.querySelector('[data-stat-value]').textContent = value;
      const modifier = badge.querySelector('[data-stat-modifier]');
      modifier.hidden = delta === 0;
      modifier.dataset.tone = delta < 0 ? 'negative' : 'positive';
      modifier.textContent = `${delta > 0 ? '+' : ''}${delta}`;

      const changed = Number.isFinite(previous) && (previous !== value || previousDelta !== delta);
      if (changed && ['attack', 'power', 'armor'].includes(stat.key) && !this.motion.matches && !document.hidden) {
        const increase = value !== previous ? value > previous : delta > previousDelta;
        const glow = increase ? '#8ce4ba' : '#ff9caa';
        this.animate(badge, [
          {transform: 'scale(1)', boxShadow: `0 0 0 0 ${glow}00`},
          {offset: .25, transform: 'scale(1.06)', boxShadow: `0 0 0 2px ${glow}bb, 0 0 28px ${glow}88`, borderColor: glow},
          {offset: .65, transform: 'scale(1.025)', boxShadow: `0 0 0 1px ${glow}66, 0 0 18px ${glow}55`, borderColor: glow},
          {transform: 'scale(1)'}
        ], 650);
      }
    });
  },

  renderBuildCooldowns(side, cooldowns = {}) {
    this.el.querySelectorAll(`[data-build-side="${side}"] [data-build-code]`).forEach(tile => {
      const activeCodes = (tile.dataset.cooldownCodes ?? tile.dataset.buildCode).split(',').filter(Boolean);
      const passiveCodes = (tile.dataset.passiveCooldownCodes || '').split(',').filter(Boolean);
      const longest = codes => Math.max(0, ...codes.map(code => number(cooldowns[code])));
      const active = longest(activeCodes);
      const passive = active === 0 ? longest(passiveCodes) : 0;
      tile.dataset.cooling = String(active > 0 || (activeCodes.length === 0 && passive > 0));
      const badge = tile.querySelector('[data-build-cooldown]');
      badge.hidden = active === 0 && passive === 0;
      badge.textContent = active || passive;
      if (passive) badge.dataset.cooldownKind = 'passive';
      else delete badge.dataset.cooldownKind;
      const name = tile.querySelector('img').alt;
      badge.setAttribute('aria-label', `${name} ${passive ? 'passive ' : ''}cooldown in turns`);
    });
  },

  renderControlStatuses(fighter, unit) {
    ['stunned', 'silenced', 'disarmed'].forEach(status => {
      const active = unit.hp > 0 && unit.statuses?.[status] === true;
      fighter.dataset[status] = String(active);
      fighter.querySelector(`[data-control-label="${status}"]`).hidden = !active;
    });
  },

  settle() {
    this.renderTurnClock();
    this.renderLogToggle();
    this.el.dataset.finished = String(this.scene.finished);
    this.el.dataset.presenting = 'false';
    this.el.dataset.next = this.scene.finished ? '' : this.scene.next;
    this.setUnits(this.scene.units);
    this.formation?.show(this.scene.units, {
      scene: this.scene, victory: this.scene.finished && this.scene.winner === 'left'
    });
    this.el.querySelector('[data-stage-status]').textContent = this.scene.status;
    this.el.querySelector('[data-stage-context]').textContent = this.scene.context;
    this.el.querySelector('[data-stage-initiated]').textContent = `Started by ${this.scene.initiator}`;
    const opening = this.el.querySelector('#battle-ready');
    opening.hidden = this.scene.events.length > 0 || !!this.scene.turnDeadline;
    const yourTurn = this.scene.status === 'Your turn';
    opening.dataset.state = yourTurn ? 'ready' : 'waiting';
    opening.querySelector('[data-stage-ready-title]').textContent = yourTurn ? 'Make your first move' : this.scene.status;
    opening.querySelector('[data-stage-ready-copy]').textContent = yourTurn ? 'Select a skill below, then attack.' : this.scene.units.some(unit => unit.you) ? 'Your opponent moves first.' : 'The battle will appear here when it starts.';
    const last = this.scene.events[this.scene.events.length - 1];
    this.renderActions(this.scene.events);
    this.el.querySelector('[data-stage-turn]').textContent = this.scene.events.length + (this.scene.finished ? 0 : 1);
    this.replayButton.hidden = !last;
    this.replayButton.disabled = this.speed === 'instant';
    const result = this.el.querySelector('[data-stage-result]');
    result.hidden = !this.scene.finished;
    result.dataset.winner = this.scene.winner || 'draw';
    result.querySelector('[data-stage-result-title]').textContent = this.scene.status;
  },

  renderTurnClock() {
    const clock = this.el.querySelector('[data-stage-clock]');
    if (!clock) return;
    const active = !this.scene.finished && Number.isFinite(this.scene.turnDeadline);
    clock.hidden = !active;
    if (!active) {
      clearInterval(this.turnClockInterval);
      this.turnClockInterval = null;
      return;
    }
    const remaining = Math.max(0, Math.ceil((this.scene.turnDeadline - Date.now()) / 1000));
    clock.querySelector('[data-stage-clock-seconds]').textContent = remaining;
    clock.querySelector('[data-stage-clock-owner]').textContent = this.scene.status;
    clock.dataset.urgent = String(remaining <= 10);
    if (!this.turnClockInterval) this.turnClockInterval = setInterval(() => this.renderTurnClock(), 1000);
  },

  headline(event) {
    if (this.reader && !this.motion.matches && !document.hidden) {
      this.el.querySelector('[data-stage-status]').textContent = event.name + ' · ' + event.skill;
    } else this.renderAction(event.actor, event);
    this.el.querySelector('[data-stage-turn]').textContent = event.number;
  },

  renderLogToggle() {
    const expanded = this.el.dataset.logExpanded === 'true';
    this.reader?.syncReading();
    this.formation?.log?.(this.scene, expanded, this.busy ? 0 : speedDurations[this.speed]);
    const toggles = [...this.el.querySelectorAll('[data-stage-log-toggle]')];
    const opening = expanded && toggles.some(toggle => toggle.getAttribute('aria-expanded') !== 'true');
    const label = expanded ? 'Hide battle log' : 'Battle log';
    toggles.forEach(toggle => {
      toggle.disabled = this.scene.events.length === 0;
      toggle.setAttribute('aria-expanded', String(expanded));
      const turns = this.scene.events.length;
      toggle.setAttribute('aria-label', `${label} (${turns} ${turns === 1 ? 'turn' : 'turns'})`);
      toggle.querySelector('[data-stage-log-label]').textContent = label;
      toggle.querySelector('[data-stage-log-count]').textContent = this.scene.events.length;
    });
    if (opening) {
      if (this.logScrollFrame) cancelAnimationFrame(this.logScrollFrame);
      this.logScrollFrame = requestAnimationFrame(() => {
        const behavior = this.speed === 'instant' ? 'instant' : this.motion.matches ? 'auto' : 'smooth';
        document.getElementById('combat-log-panel')?.scrollIntoView({behavior, block: 'start'});
      });
    }
  },

  renderActions(events) {
    ['left', 'right'].forEach(side => {
      const last = [...events].reverse().find(event => event.actor === side);
      this.renderAction(side, last);
    });
  },

  renderAction(side, event) {
    this.actions[side] = event;
    const action = this.el.querySelector(`[data-action-side="${side}"]`);
    const image = action.querySelector('[data-stage-skill]');
    action.querySelector('.stage-ability-ring').hidden = !event;
    image.src = event ? event.image : '/images/basic_attack.png';
    image.alt = event ? event.skill : '';
    if (event) {
      image.setAttribute('data-toggle', 'tooltip');
      image.title = event.tooltip;
    } else {
      image.removeAttribute('data-toggle');
      image.removeAttribute('title');
    }
    action.querySelector('[data-stage-skill-name]').textContent = event ? event.skill : 'No action yet';
    action.querySelector('[data-stage-flag]').textContent = event ? event.flag || '' : '';
    const damage = action.querySelector('[data-stage-summary]');
    const evaded = event?.flag === 'Evaded' && !event.damage;
    damage.textContent = evaded ? 'EVADED' : event ? event.damage > 0 ? `−${number(event.damage)}` : '0' : '';
    damage.dataset.outcome = evaded ? 'evaded' : '';
    if (evaded) action.querySelector('[data-stage-flag]').textContent = '';
    damage.dataset.damage = event ? number(event.damage) : 0;
    damage.setAttribute('aria-label', event ? event.summary : '');
    this.reader?.record(action, event);
    this.renderEffectIcons(side);
    this.refreshTooltips();
  },

  renderEffectIcons(side) {
    const action = this.el.querySelector(`[data-action-side="${side}"]`);
    const event = this.actions[side];
    const active = this.activeEffects[side] || [];
    const primary = event && active.find(effect => effect.code === event.code);
    const badge = action.querySelector('[data-skill-duration]');
    badge.hidden = !(primary && primary.duration);
    badge.textContent = primary ? primary.duration || '' : '';
    if (event) action.querySelector('[data-stage-skill]').title = event.tooltip + (primary ? primary.tooltip : '');
    const triggered = event ? event.effects : [];
    const effects = triggered.map(effect => {
      const ongoing = active.find(buff => buff.code === effect.code);
      return ongoing ? {...effect, duration: ongoing.duration, kind: ongoing.kind, tooltip: effect.tooltip + ongoing.tooltip} : effect;
    });
    effects.push(...active.filter(effect => (!event || effect.code !== event.code) && !triggered.some(trigger => trigger.code === effect.code)));
    const row = action.querySelector('[data-stage-effects]');
    row.replaceChildren(...effects.map(effect => {
      const tile = document.createElement('span');
      tile.className = 'stage-effect-icon';
      tile.dataset.kind = effect.kind || 'triggered';
      tile.setAttribute('role', 'listitem');
      tile.title = effect.tooltip;
      tile.setAttribute('data-toggle', 'tooltip');
      tile.setAttribute('tabindex', '0');
      tile.setAttribute('aria-label', `${effect.name}: ${effect.description}`);
      const icon = document.createElement(effect.image ? 'img' : 'span');
      if (effect.image) {
        icon.src = effect.image;
        icon.alt = effect.name;
      } else {
        icon.className = 'stage-effect-name';
        icon.textContent = effect.name;
      }
      tile.append(icon);
      if (effect.duration) {
        const duration = document.createElement('small');
        duration.className = 'stage-effect-duration';
        duration.textContent = effect.duration;
        tile.append(duration);
      }
      return tile;
    }));
    this.fitEffects(row);
  },

  fitEffects(row, width, height) {
    if (!row.children?.length) return;
    if (width === undefined) {
      const styles = getComputedStyle(row);
      width = row.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
      height = row.clientHeight - parseFloat(styles.paddingTop) - parseFloat(styles.paddingBottom);
    }
    if (width <= 0 || height <= 0) return;
    const grid = effectGrid(row.children.length, width, height);
    row.style.setProperty('--effect-columns', grid.columns);
    row.style.setProperty('--effect-size', `${grid.size}px`);
  },

  async drain() {
    if (this.busy) return;
    this.busy = true;
    this.replayButton.disabled = true;
    this.reader?.clear();
    this.renderLogToggle();
    const epoch = this.epoch;
    this.el.dataset.presenting = 'true';
    if (this.scene.finished) {
      // Put both paintings back for replay, including the still frames
      // used when the player has requested reduced motion.
      this.formation?.show(this.scene.units, {scene: this.scene, replaying: true});
    }
    this.el.querySelector('[data-stage-result]').hidden = true;
    this.el.querySelector('[data-stage-status]').textContent = 'Resolving…';
    this.el.querySelector('#battle-ready').hidden = true;
    this.renderActions(this.scene.events.filter(event => event.number < this.queue[0].number));
    try {
      while (this.queue.length && epoch === this.epoch) {
        const event = this.queue.shift();
        await this.play(event, epoch);
        if (epoch !== this.epoch || !this.queue.length || !this.reader) continue;
        this.formation?.freeze?.(event);
        if (this.reader.stepping || this.reader.reading) {
          await new Promise(resolve => {
            this.endStep = resolve;
            if (!this.reader.hold('replay-' + event.number, resolve)) resolve();
          });
          this.endStep = null;
        } else if (this.speed === 'normal' && !document.hidden && !this.motion.matches) {
          await this.wait(340);
        }
      }
    } finally {
      if (epoch === this.epoch) {
        this.busy = false;
        this.settle();
        this.trainingReady();
      }
    }
  },

  async play(event, epoch) {
    this.headline(event);
    this.el.dataset.direction = event.actor;
    this.el.dataset.kind = event.kind;
    if (this.motion.matches || document.hidden) {
      // Reduced motion jumps to the result. Sound only the last hit when
      // multiple turns arrive together, e.g. replay or reconnect.
      if (this.motion.matches && !this.queue?.length) this.formation?.play(event, speedDurations[this.speed]);
      Object.entries(event.after).forEach(([side, unit]) => this.setVitals(side, unit));
      return;
    }
    // Snapshot the tempo for both halves of a turn. Instant still cancels.
    const tempo = this.formation ? speedDurations[this.speed] : undefined;
    const timeline = this.formation?.play(event, tempo);
    Object.entries(event.before).forEach(([side, unit]) => this.setVitals(side, unit));
    if (timeline) {
      await this.wait(timeline.contact, tempo);
      if (epoch !== this.epoch) return;
      if (this.reader) this.renderAction(event.actor, event);
      Object.entries(event.after).forEach(([side, unit]) => this.setVitals(side, unit));
      this.refreshTooltips();
      await this.wait(timeline.recovery, tempo);
      return;
    }
    if (this.reader) this.renderAction(event.actor, event);
    const actor = this.el.querySelector(`[data-side="${event.actor}"] .stage-art`);
    const target = this.el.querySelector(`[data-side="${event.target}"]`);
    const sign = event.actor === 'left' ? 1 : -1;
    this.animate(this.el.querySelector(`[data-action-side="${event.actor}"] .stage-ability-ring`), [{transform:'scale(.85)', boxShadow:'0 0 0 #eac78b00'}, {offset:.35, transform:'scale(1.12)', boxShadow:'0 0 45px #eac78b66'}, {transform:'scale(1)', boxShadow:'0 0 0 #eac78b00'}], 500);
    if (!this.formation?.ready && !['Stunned', 'Charging'].includes(event.flag)) {
      this.animate(actor, [{filter:'brightness(1)', transform:'scale(1.02)'}, {filter:'brightness(1.35)', transform:`scale(1.045) translateX(${sign * 6}px)`}, {filter:'brightness(1)', transform:'scale(1.02)'}], 440);
      const bolt = document.createElement('img');
      bolt.className = `stage-projectile ${event.kind}`;
      bolt.src = event.image;
      this.el.querySelector('.stage-vfx').append(bolt);
      this.animate(bolt, [{left:event.actor === 'left' ? '29%' : '71%', opacity:0, transform:'translate(-50%, -50%) scale(.3) rotate(-20deg)'}, {offset:.25, opacity:1}, {left:event.target === 'left' ? '24%' : '76%', opacity:1, transform:'translate(-50%, -50%) scale(1.2) rotate(15deg)'}], 280).then(() => bolt.remove());
    }
    await this.wait(275, tempo);
    if (epoch !== this.epoch) return;
    if (!this.formation?.ready && !['Stunned','Charging','Evaded','Miss'].includes(event.flag)) {
      this.animate(target.querySelector('.stage-art'), [{filter:'brightness(1)'}, {filter:'brightness(1.9) sepia(.25)', transform:`scale(1.02) translateX(${-sign * 7}px)`}, {filter:'brightness(1)', transform:'scale(1.02)'}], 300);
      const flash = document.createElement('span');
      flash.className = `stage-impact ${event.target}`;
      this.el.querySelector('.stage-vfx').append(flash);
      this.animate(flash, [{opacity:0, transform:'scale(.3)'}, {offset:.2, opacity:.8}, {opacity:0, transform:'scale(2)'}], 380).then(() => flash.remove());
    } else if (event.flag === 'Evaded') {
      if (this.formation?.ready) this.float(event.target, 'EVADED', 'evade');
      else this.evade(event.target);
    }
    Object.entries(event.after).forEach(([side, unit]) => {
      const change = number(unit.hp - event.before[side].hp);
      if (change) this.float(side, `${change > 0 ? '+' : '−'}${Math.abs(change)}`, change > 0 ? 'heal' : 'damage');
      this.setVitals(side, unit);
      if (unit.hp <= 0 && event.before[side].hp > 0) {
        const fallen = this.el.querySelector(`[data-side="${side}"]`);
        this.animate(fallen, [{filter:'brightness(1.5) saturate(.5)'}, {filter:'grayscale(1) brightness(.6)'}], 650);
      }
    });
    this.refreshTooltips();
    if (event.flag && event.flag !== 'Evaded') this.float(['Stunned', 'Charging'].includes(event.flag) ? event.actor : event.target, event.flag.toUpperCase(), 'status');
    await this.wait(410, tempo);
  },

  evade(side) {
    const fighter = this.el.querySelector(`[data-side="${side}"]`);
    const art = fighter.querySelector('.stage-art');
    const field = fighter.querySelector('.stage-control-vfx');
    const direction = side === 'left' ? -1 : 1;
    const echo = document.createElement('img');
    echo.className = 'stage-evade-echo';
    echo.src = art.src;
    echo.alt = '';
    field.append(echo);
    this.animate(echo, [{opacity:0}, {offset:.2, opacity:.4}, {opacity:0, transform:`scale(1.02) translateX(${-direction * 22}px)`}], 650).then(() => echo.remove());
    this.animate(art, [{opacity:1, transform:'scale(1.02)'}, {offset:.28, opacity:.25, transform:`scale(1.035) translateX(${direction * 42}px)`}, {offset:.65, opacity:.65, transform:`scale(1.02) translateX(${direction * 14}px)`}, {opacity:1, transform:'scale(1.02)'}], 550);
    const wind = document.createElement('span');
    wind.className = 'stage-evade-wind';
    field.append(wind);
    this.animate(wind, [{opacity:0, transform:`translateX(${-direction * 25}px)`}, {offset:.25, opacity:.85}, {opacity:0, transform:`translateX(${direction * 55}px)`}], 550).then(() => wind.remove());
    this.float(side, 'EVADED', 'evade');
  },

  float(side, text, kind) {
    const label = document.createElement('strong');
    label.className = `stage-float ${side} ${kind}`;
    label.textContent = text;
    this.el.querySelector('.stage-vfx').append(label);
    this.animate(label, [{opacity:0, transform:'translate(-50%, 15px) scale(.7)'}, {offset:.2, opacity:1, transform:'translate(-50%, 0) scale(1.08)'}, {offset:.7, opacity:1}, {opacity:0, transform:'translate(-50%, -65px) scale(1)'}], kind === 'evade' ? 1150 : 900).then(() => label.remove());
  },

  animate(element, frames, duration) {
    if (this.speed === 'instant') return Promise.resolve();
    const animation = element.animate(frames, {duration: duration * (speedDurations[this.speed] ?? 2), easing:'cubic-bezier(.2,.7,.2,1)'});
    this.animations.add(animation);
    return animation.finished.catch(() => {}).finally(() => this.animations.delete(animation));
  },

  wait(duration, tempo = speedDurations[this.speed] ?? 2) {
    if (this.speed === 'instant') return Promise.resolve();
    return new Promise(resolve => {
      const timer = setTimeout(() => { this.waits.delete(timer); resolve(); }, duration * tempo);
      this.waits.set(timer, resolve);
    });
  }
};
