import {faces, GUARD} from './art.js';
import {clamp, createInk} from './ink.js';
import {previewMove} from './sequence.js';
import {duel} from './duel.js';
import {CombatFX} from './webgl.js';
import {loadReel} from './reel.js';
import {BattleBook} from './book.js';
import {story} from './story.js';

const vistas = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'caldera'];
const inserts = new Set(['elder_dragon', 'ascent', ...vistas]);

async function loadPainting(code) {
  const image = new Image();
  image.decoding = 'async';
  image.src = '/images/faultline/' + code + '.webp';
  try {
    await image.decode();
    return [code, image];
  } catch (error) {
    // A missing special insert should not take the two fighters off screen.
    if (inserts.has(code)) return null;
    throw error;
  }
}

function required(state, inspecting) {
  const {mode, units} = state;
  if (mode === 'duel') return [];
  const codes = new Set(mode === 'shop' ? [] : units.map(hero => hero.code));
  if (mode === 'battle') codes.add(vistas[state.tier] || 'caldera');
  if (inspecting) codes.add(units[0].code === 'tusk' ? 'lina' : 'tusk');
  if (['camp', 'shop', 'mining', 'meditation'].includes(mode)) codes.add('places');
  if (mode === 'battle' || inspecting) {
    if (codes.has('dragon_knight') ||
        units.some(unit => unit.build?.skills?.some(skill => skill.code === 'elder_dragon_form'))) {
      codes.add('elder_dragon');
    }
  }
  return [...codes];
}

export class ComicStage {
  constructor(el, onError) {
    this.el = el;
    this.onError = onError;
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d', {alpha: false});
    if (!this.context) throw new Error('Canvas unavailable');
    this.images = new Map();
    this.revision = 0;
    this.shift = 0;
    this.pan = 0;
    this.pose = GUARD;
    this.visible = false;
    this.onFrame = now => {
      this.request = 0;
      try { this.paint(now); } catch (error) { this.onError(error); }
    };
    this.resize = new ResizeObserver(() => {
      this.needsMeasure = true;
      this.requestFrame();
    });
    this.resize.observe(el);
    this.visibility = () => {
      if (document.hidden) this.cancelFrame();
      else this.requestFrame();
    };
    this.pointer = e => {
      if (this.reduced || this.action || this.combat || this.state?.mode === 'rival' || e.pointerType === 'touch') return;
      const rect = this.el.getBoundingClientRect();
      this.shift = e.type === 'pointerleave' ? 0 : clamp((e.clientX - rect.left) / rect.width * 2 - 1, -1, 1);
      this.requestFrame();
    };
    document.addEventListener('visibilitychange', this.visibility);
    const party = el.id === 'training-party' && el.closest('#team-training-page')?.querySelector('#team-hero-selector');
    this.pointerSurface = party || el.closest('#combat-stage, .training-camp') || el;
    this.pointerSurface.addEventListener('pointermove', this.pointer);
    this.pointerSurface.addEventListener('pointerleave', this.pointer);
    if (el.dataset.mode === 'victory') {
      this.gallery = el.closest('.hero-detail-portrait')?.querySelector('.hero-poses');
      this.selectPose = e => {
        const button = e.target.closest('[data-pose]');
        if (!button || !this.ready) return;
        this.setPose(Number(button.dataset.pose));
        this.entered = performance.now();
        this.requestFrame();
      };
      this.gallery?.addEventListener('click', this.selectPose);
    }
    this.combat = ['battle','duel'].includes(el.dataset.mode);
    if (el.dataset.mode === 'duel') {
      this.vitals = [...el.parentElement.querySelectorAll('.stage-vitals')];
      for (const row of this.vitals) this.resize.observe(row);
    } else el.append(this.canvas);
    if (this.combat) this.prepareFX();
    document.fonts?.load('40px "Faultline Press"').catch(() => {});
  }

  prepareFX() {
    if (this.fx) return;
    this.fx = new CombatFX(() => this.requestFrame());
    if (this.fx.gl) this.el.append(this.fx.canvas);
  }

  setPose(pose) {
    this.pose = pose;
    const code = this.state.units[0].code;
    for (const button of this.gallery?.children || []) {
      const slot = Number(button.dataset.pose);
      const [, , index = slot] = faces[code][slot];
      button.setAttribute('aria-pressed', String(slot === pose));
      button.style.setProperty('--panel', 'url("' + this.images.get(code).src + '")');
      button.style.setProperty('--crop', (index % 2 ? '100%' : '0%') + (index > 1 ? ' 100%' : ' 0%'));
    }
  }

  display(state, visible, reduced) {
    this.visible = visible;
    this.reduced = reduced || state.mode === 'triumph';
    this.state = state;
    this.dirty = true;
    if (reduced && !this.inspecting) this.action = null;
    if (!visible) return this.cancelFrame();
    this.needsMeasure = true;
    const {mode, selected, units} = state;
    const codes = required(state, this.inspecting);
    const signature = [mode, selected, state.duelId, ...codes, this.inspecting].join('/');
    if (signature === this.signature) return this.requestFrame();
    this.signature = signature;
    const revision = ++this.revision;
    const unsupported = codes.some(code => !Object.hasOwn(faces, code) && code !== 'places' && !inserts.has(code));
    if (unsupported || (!units.length && mode !== 'shop')) {
      this.el.classList.remove('is-rendered');
      this.cancelFrame();
      this.ready = false;
      return;
    }
    const missing = codes.filter(code => !this.images.has(code));
    if (missing.length) this.el.classList.remove('is-rendered');
    this.ready = false;
    this.cancelFrame();
    Promise.all(missing.map(loadPainting)).then(loaded => {
      if (revision !== this.revision) return;
      // Keep only the current cast in decoded memory, even after going
      // through an entire draft or a long string of team encounters.
      for (const code of this.images.keys()) if (!codes.includes(code)) this.images.delete(code);
      for (const [code, image] of loaded.filter(Boolean)) this.images.set(code, image);
      if (this.gallery) this.setPose(GUARD);
      this.ready = true;
      // Live turns cannot wait for a download. After the team art is ready,
      // warm the shared reel while the player is choosing their first rival.
      if (this.el.id === 'training-party' && !this.reduced && !navigator.connection?.saveData) {
        loadReel('low').catch(() => {}); // Combat retries a failed preload.
      }
      if (this.log) this.logUpdate(this.log);
      this.needsMeasure = true;
      this.entered = performance.now();
      this.requestFrame();
    }).catch(error => {
      if (revision === this.revision) this.onError(error);
    });
  }

  measure() {
    const rect = this.el.getBoundingClientRect();
    const W = Math.round(rect.width);
    let H = Math.round(rect.height);
    if (!W || !H) return false;
    if (this.vitals?.length) {
      // The two loadouts wrap independently. Place the highest row in the
      // bottom fade of the 3D layer, below the smaller item activations.
      const top = Math.min(...this.vitals.map(row => row.getBoundingClientRect().top));
      H = Math.min(H, Math.max(1, Math.round((top - rect.top) * 1.2)));
      this.fx.canvas.style.height = H + 'px';
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2100000 / (W * H)));
    const width = Math.round(W * dpr), height = Math.round(H * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height || !this.ink) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.context.setTransform(width / W, 0, 0, height / H, 0, 0);
      this.ink = createInk(this.context, W, H, dpr);
    }
    const team = this.el.id === 'training-party' && this.el.closest('#team-training-page');
    const frame = team ? team.querySelector('#team-hero-selector') : this.el.closest('.training-camp, .farm-scene');
    if (this.frame !== frame) {
      if (this.frame) this.resize.unobserve(this.frame);
      this.slots?.forEach(slot => this.resize.unobserve(slot));
      if (frame) this.resize.observe(frame);
      this.slots = team && frame ? [...frame.querySelectorAll('[data-slot]')] : [];
      this.slots.forEach(slot => this.resize.observe(slot));
      this.frame = frame;
    }
    const box = (frame || this.el).getBoundingClientRect();
    this.state.box = {x: box.left - rect.left, y: box.top - rect.top, width: box.width, height: box.height};
    if (this.slots?.length === 3) {
      // Adjacent tabs overlap at the diagonal seam. Follow the same seam
      // throughout the CSS expansion, even if the player changes heroes again.
      const [a, b, c] = this.slots.map(slot => slot.getBoundingClientRect());
      if (a.width && b.width && c.width) {
        this.state.box.cuts = [(a.right + b.left) / 2 - rect.left, (b.right + c.left) / 2 - rect.left];
      }
    }
    this.dirty = true;
    this.needsMeasure = false;
    return true;
  }

  logUpdate(log) {
    this.log = log;
    if (!this.book && (!log.open || !this.ready || !log.root)) return;
    this.book ??= new BattleBook(log.root, this.images, log.audio);
    this.book.show(log.scene, log.open, this.reduced ? 0 : log.tempo);
  }

  inspect(open) {
    this.inspecting = open;
    if (open) this.prepareFX();
    this.close = false;
    this.display(this.state, true, this.reduced);
  }

  closeup(enabled) {
    this.close = enabled;
    this.requestFrame();
  }

  preview(code, ultimate, skill, playSounds) {
    this.close = false;
    this.prepareFX();
    const hero = this.state.units[0];
    const units = [{code: hero.code, side: 'left'}, {code: hero.code === 'tusk' ? 'lina' : 'tusk', side: 'right'}];
    const move = previewMove(units, code, skill, ultimate);
    this.play({move, units, tempo: this.inspecting ? 2.35 : 1.15, playSounds});
  }

  anticipate(intent) {
    if (intent?.style === this.intent?.style && intent?.side === this.intent?.side) return;
    this.intent = intent;
    this.dirty = true;
    this.requestFrame();
  }

  play(action) {
    this.action = action;
    this.dirty = true;
    this.requestFrame();
  }

  stop() {
    this.action = null;
    this.dirty = true;
    this.fx?.clear();
    this.requestFrame();
  }

  requestFrame() {
    if (!this.request && this.visible && !document.hidden && this.ready) this.request = requestAnimationFrame(this.onFrame);
  }

  cancelFrame() {
    if (this.request) cancelAnimationFrame(this.request);
    this.request = 0;
  }

  paint(now) {
    if (this.needsMeasure && !this.measure()) return;
    const {mode, units} = this.state;
    let elapsed = 0;
    if (this.action) {
      // User-triggered previews can wait for the first download. Live turns
      // always follow the combat clock, even on an unavailable renderer.
      if (this.action.units && this.fx?.gl && !this.fx.ready && !this.fx.disposed && !this.fx.gl.isContextLost()) return;
      const {move, tempo, playSounds} = this.action;
      if (this.action.start == null) {
        this.action.start = now;
        playSounds?.(move.sounds, this.reduced ? 1 : tempo, this.reduced ? move.contact : 0);
      }
      // A still panel lets players inspect a skill with motion disabled.
      elapsed = this.reduced ? move.contact + .22 * move.recovery : Math.max(0, (now - this.action.start) / tempo);
    }
    if (this.action && elapsed >= this.action.move.duration) this.stop();
    if (this.combat || this.action) {
      const move = this.action?.move;
      const after = move && elapsed >= move.contact;
      if (this.dirty || this.after !== after) {
        this.after = after;
        this.dirty = false;
        if (mode === 'battle' || this.inspecting) {
          const cast = this.action?.units || units;
          const snapshot = after ? move.event.after : move?.event.before;
          const subjects = snapshot ? cast.map(u => ({...u, ...snapshot[u.side]})) : cast;
          duel(this.ink, this.images, subjects, {
            victory: !move && this.state.victory, intent: !move && this.intent,
            marks: this.state.marks, vista: vistas[this.state.tier] || 'caldera'
          });
        } else if (!this.combat) {
          story(this.ink, this.images, this.state, 0, 1, 0, false, this.pose);
        }
      }
      if (move) {
        this.fx?.draw(move, elapsed, this.canvas.width, this.canvas.height);
        if (!this.reduced) this.requestFrame();
      } else this.fx?.clear();
      this.el.classList.add('is-rendered');
      return;
    }
    const duration = mode === 'triumph' ? 860 : 348;
    const age = this.reduced ? 1 : clamp((now - this.entered) / duration);
    const time = this.reduced ? 0 : now / 1000;
    // Let resting illustrations breathe at a lower frame rate. Full frame
    // rate is reserved for 3D action.
    if (mode !== 'rival' && !this.action && !this.reduced && age >= 1 && now - this.lastPaint < 48) {
      this.requestFrame();
      return;
    }
    this.lastPaint = now;
    this.pan = this.reduced ? 0 : this.pan + (this.shift - this.pan) * .2;
    story(this.ink, this.images, this.state, time, age, this.pan, this.close, this.pose);
    if (!this.el.classList.contains('is-rendered')) this.el.classList.add('is-rendered');
    // The posters drift on the compositor. Only redraw their paint when resized.
    if (!this.reduced && mode !== 'rival') this.requestFrame();
  }

  dispose() {
    this.revision++;
    this.ready = false;
    this.cancelFrame();
    this.resize.disconnect();
    document.removeEventListener('visibilitychange', this.visibility);
    this.pointerSurface.removeEventListener('pointermove', this.pointer);
    this.pointerSurface.removeEventListener('pointerleave', this.pointer);
    this.gallery?.removeEventListener('click', this.selectPose);
    this.book?.destroy();
    this.fx?.dispose();
    this.images.clear();
    this.canvas.remove();
  }
}
