import {scars} from './faultline/direction.js';
import {intentStyle} from './faultline/presence.js';
import {TrainingAudio, unlock} from './faultline/audio.js';
import {basicAttack, sequence} from './faultline/sequence.js';

function renderLineups(stage, {units, lineups, encounter, context, finished}, replaying) {
  const boss = units.some(unit => unit.code === 'boss');
  const title = stage.querySelector('[data-encounter-title]');
  const round = stage.querySelector('[data-encounter-round]');
  title.textContent = boss ? 'Roshan' : encounter?.label?.split(' · ')[0] || context;
  round.textContent = lineups
    ? lineups.left.length + 'v' + lineups.right.length + ' · Duel ' + String(encounter.duel).padStart(2, '0')
    : boss ? 'Boss challenge' : '1v1';
  for (const roster of stage.querySelectorAll('[data-roster]')) {
    const side = roster.dataset.roster;
    const heroes = lineups?.[side] || [];
    const defeated = finished && !replaying && units.some(unit => unit.side === side && unit.hp <= 0);
    roster.hidden = !heroes.length;
    roster.replaceChildren(...heroes.map(({avatar, portrait, state}) => {
      const tile = document.createElement('span');
      tile.dataset.state = defeated && state === 'current' ? 'fallen' : state;
      tile.setAttribute('role', 'listitem');
      tile.title = avatar + ' · ' + tile.dataset.state;
      const img = document.createElement('img');
      img.src = portrait;
      img.alt = tile.title;
      tile.append(img);
      return tile;
    }));
  }
}

// Keep the Phoenix controls and static illustrations usable while the
// optional canvas bundle loads. Only training mounts this scene.
export function mountFormation(el) {
  if (!el) return;
  const mode = el.dataset.mode;
  const camp = el.id === 'training-party' && el.closest('#team-training-page');
  const stage = camp || el.closest('#combat-stage, #invoke-modern');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const audio = stage && new TrainingAudio(stage.querySelector('[data-training-sound]'));
  let world, state, pending, starting, disposed, visible, log;
  const page = mode === 'battle' && stage?.closest('#battle-page');
  const inputs = new AbortController();
  const readIntent = event => {
    if (!page || !state) return;
    const available = '.battle-active-turn:not([inert]) .img-container:not(.inactive) [data-cast].can-use';
    const selected = page.querySelector(available + '.current-skill');
    const hovered = event?.target.closest(available);
    const unit = state.units.find(hero => hero.you) || state.units[0];
    const code = (hovered || selected)?.dataset.cast;
    const style = intentStyle(code, unit.code);
    // Keep the command bound to the actual choice while another skill is
    // being inspected. Hover and keyboard focus only preview the lighting.
    const picked = intentStyle(selected?.dataset.cast, unit.code);
    const button = page.querySelector('#attack-button');
    if (button) {
      button.style.setProperty('--cast-key', picked?.key || '#ffb55b');
      button.style.setProperty('--cast-rim', picked?.rim || '#ffdf94');
    }
    world?.anticipate(style && {style, side: unit.side});
  };
  if (camp) {
    camp.addEventListener('click', event => {
      if (event.target.closest('.hud-upgrade')) audio.cue('upgrade');
    }, {capture: true, signal: inputs.signal});
  }
  if (page) {
    page.addEventListener('click', event => {
      if (!motion.matches && stage.dataset.playbackSpeed !== 'instant' &&
          event.target.closest('[data-cast].can-use:not(.current-skill)')) audio.cue('gather');
    }, {capture: true, signal: inputs.signal});
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout', 'training:skill-selected']) {
      page.addEventListener(type, event => {
        if (!event.target.matches('[data-cast]') || event.pointerType === 'touch') return;
        readIntent(type.endsWith('out') ? null : event);
      }, {signal: inputs.signal});
    }
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  observer.observe(el);
  motion.addEventListener('change', refresh);

  const prepare = () => {
    unlock();
    if (mode === 'battle') {
      const skills = state?.units.flatMap(unit =>
        [basicAttack(unit.code), ...(unit.build?.skills || []).map(skill => skill.code)]) || [];
      audio.prepare(new Set([...skills.filter(s => s !== 'rupture'), 'stunned', 'silenced', 'disarmed', 'evaded', 'stamp', 'gather', 'page']));
    } else if (camp) {
      audio.prepare(['brush', 'stamp']);
    }
  };
  // Browsers require a real gesture. Unlock before the LiveView round trip,
  // including when the gesture is the one that starts an automatic battle.
  if (audio) {
    document.addEventListener('pointerdown', prepare, true);
    document.addEventListener('keydown', prepare, true);
  }

  function stop() {
    pending = null;
    world?.stop();
    world?.book?.stop();
    audio?.stop();
  }

  function destroy(error) {
    if (disposed) return;
    if (error instanceof Error) console.warn('Training illustration unavailable', error);
    disposed = true;
    inputs.abort();
    observer.disconnect();
    motion.removeEventListener('change', refresh);
    document.removeEventListener('pointerdown', prepare, true);
    document.removeEventListener('keydown', prepare, true);
    el.closest('dialog[open]')?.close();
    audio?.destroy();
    world?.dispose();
    el.classList.remove('is-rendered');
    el.classList.add('is-unavailable');
  }

  function refresh() {
    if (disposed || !state) return;
    if (world) {
      world.display(state, visible, motion.matches);
      if (log) world.logUpdate(log);
      readIntent();
      if (visible && pending) {
        world.play(pending);
        pending = null;
      }
    } else if (visible && !starting) {
      starting = true;
      import(/* webpackChunkName: "faultline" */ './faultline/scene.js').then(({ComicStage}) => {
        if (disposed) return;
        world = new ComicStage(el, destroy);
        refresh();
      }).catch(destroy);
    }
  }

  return {
    log(scene, open, tempo) {
      if (!page) return;
      log = {root: page.querySelector('#battle-book'), scene, open, tempo, audio};
      world?.logUpdate(log);
    },
    get ready() { return el.classList.contains('is-rendered'); },
    show(units, {selected = 0, victory = false, scene, replaying = false} = {}) {
      pending = null;
      const tier = units.some(u => u.code === 'boss') ? 5 : (units.find(u => u.you) || units[0])?.build?.tier;
      if (camp) {
        if (state && state.selected !== selected) audio.cue('slot' + (selected + 1));
      } else if (page) {
        if (victory && state && !state.victory) audio.cue('victory');
      }
      state = {mode, units, selected, victory, tier};
      if (scene) {
        renderLineups(stage, scene, replaying);
        state.duelId = scene.id;
        state.carried = scene.encounter?.scars || [];
        state.marks = replaying ? state.carried : scars(scene.events, Infinity, state.carried);
        if (!scene.events.length && !scene.finished && stage.dataset.playbackSpeed !== 'instant') {
          state.entering = scene.encounter?.entering;
          state.arrivalDuration = stage.dataset.playbackSpeed === 'fast' ? 320 : 640;
        }
      }
      world?.stop();
      refresh();
    },
    inspect(open) {
      stop();
      world?.inspect(open);
    },
    closeup(enabled) {
      stop();
      world?.closeup(enabled);
    },
    preview(code, ultimate = false, skill = code) {
      if (disposed || !code || !world || (!world.inspecting && (!visible || motion.matches))) return;
      stop();
      world.preview(code, ultimate, skill, world.inspecting ? audio.play.bind(audio) : null);
    },
    freeze(event) {
      if (!state) return;
      state.units = state.units.map(unit => ({...unit, ...event.after[unit.side]}));
      state.marks = scars(log?.scene.events, event.number + 1, state.carried);
      world?.stop();
      refresh();
    },
    play(event, tempo) {
      if (disposed || !tempo) return;
      const move = sequence(event, state.units);
      if (motion.matches) {
        audio.turn(move, 1, move.contact);
        return;
      }
      state.marks = scars(log?.scene.events, event.number, state.carried);
      const turn = {move, tempo, start: performance.now()};
      if (world && visible) world.play(turn);
      else pending = turn;
      audio.turn(move, tempo);
      return move;
    },
    stop,
    destroy
  };
}

export const Formation = {
  mounted() {
    this.formation = mountFormation(this.el);
    if (this.el.id === 'training-party') {
      this.team = this.el.closest('#team-training-page');
      this.onSelect = () => {
        // LiveView schedules the panel class changes for the next frame.
        cancelAnimationFrame(this.switchFrame);
        this.switchFrame = requestAnimationFrame(() => this.updated());
      };
      this.team.addEventListener('team:hero-switched', this.onSelect);
    }
    this.updated();
  },
  updated() {
    const tab = this.team?.querySelector('#team-hero-selector [aria-selected="true"]');
    const index = tab?.dataset.slot ?? this.el.dataset.selected ?? 0;
    this.formation?.show(JSON.parse(this.el.dataset.units), {selected: Number(index)});
  },
  destroyed() {
    cancelAnimationFrame(this.switchFrame);
    this.team?.removeEventListener('team:hero-switched', this.onSelect);
    this.formation?.destroy();
  }
};
