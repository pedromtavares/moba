import {TrainingAudio, unlock} from './faultline/audio.js';
import {basicAttack, sequence} from './faultline/sequence.js';

function renderLineups(stage, {units, lineups, encounter, context, finished}, replaying) {
  const boss = units.some(unit => unit.code === 'boss');
  const title = stage.querySelector('[data-encounter-title]');
  const round = stage.querySelector('[data-encounter-round]');
  title.textContent = boss ? 'Roshan' : encounter?.label || context;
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
  const stage = el.closest('#combat-stage, #invoke-modern');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const audio = stage && new TrainingAudio(stage.querySelector('[data-training-sound]'));
  let world, state, pending, starting, disposed, visible;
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
      audio.prepare(new Set([...skills.filter(s => s !== 'rupture'), 'stunned', 'silenced', 'disarmed', 'evaded']));
    }
  };
  // Browsers require a real gesture. Unlock before the LiveView round trip,
  // including when the gesture is the one that starts an automatic battle.
  if (!['victory', 'shop', 'rival'].includes(mode)) {
    document.addEventListener('pointerdown', prepare, true);
    document.addEventListener('keydown', prepare, true);
  }

  function stop() {
    pending = null;
    world?.stop();
    audio?.stop();
  }

  function destroy(error) {
    if (disposed) return;
    if (error instanceof Error) console.warn('Training illustration unavailable', error);
    disposed = true;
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
    get ready() { return el.classList.contains('is-rendered'); },
    lineups(scene, replaying = false) { renderLineups(stage, scene, replaying); },
    show(units, {selected = 0, victory = false} = {}) {
      pending = null;
      state = {mode, units, selected, victory};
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
    play(event, tempo) {
      if (disposed || !tempo) return;
      const move = sequence(event, state.units);
      if (motion.matches) {
        audio.play(move.sounds, 1, move.contact);
        return;
      }
      const turn = {move, tempo, start: performance.now()};
      if (world && visible) world.play(turn);
      else pending = turn;
      audio.play(move.sounds, tempo);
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
