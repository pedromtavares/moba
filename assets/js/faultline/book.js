import {createInk, env, lerp} from './ink.js';
import {duel} from './duel.js';
import {scars} from './direction.js';
import {panelName} from './sequence.js';
import {composePage, printPage} from './print.js';

const pageSize = 3;
const scale = 1.6;

function surface(canvas, w, h) {
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d', {alpha: false});
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  return ctx;
}

// The book never advances a battle. It owns a separate canvas so scrubbing
// finished panels cannot change the HUD or request an automatic turn.
export class BattleBook {
  constructor(root, images, audio) {
    this.root = root;
    this.images = images;
    this.audio = audio;
    this.paper = document.createElement('canvas');
    this.canvas = root.querySelector('canvas');
    this.hits = root.querySelector('[data-panels]');
    this.prev = root.querySelector('[data-previous]');
    this.next = root.querySelector('[data-next]');
    this.play = root.querySelector('[data-play]');
    this.save = root.querySelector('[data-save]');
    this.size = matchMedia('(max-width: 720px)');
    this.listeners = new AbortController();
    const listen = (el, event, handler) => el.addEventListener(event, handler, {signal: this.listeners.signal});
    listen(this.prev, 'click', () => this.turn(-1));
    listen(this.next, 'click', () => this.turn(1));
    listen(this.play, 'click', () => this.frame ? this.stop() : this.animate(0, true));
    listen(this.save, 'click', () => this.export());
    listen(this.hits, 'click', event => {
      const panel = event.target.closest('button');
      if (panel && this.tempo) this.animate(Number(panel.dataset.index), false);
    });
    listen(document, 'visibilitychange', () => { if (document.hidden) this.stop(); });
    listen(this.size, 'change', () => { if (!root.hidden) this.print(); });
    document.fonts?.ready.then(() => { if (!root.hidden && !this.frame) this.print(); });
  }

  show(scene, open, tempo) {
    const count = scene.events.length;
    const key = scene.id + '/' + count;
    const available = open && count && scene.units.every(u => this.images.has(u.code));
    if (!available || !tempo || tempo !== this.tempo) this.stop();
    if (!available) {
      this.root.hidden = true;
      return;
    }
    const changing = this.key !== key;
    if (changing) {
      this.key = key;
      this.total = Math.ceil(count / pageSize);
      this.index = this.total - 1;
      this.scene = scene;
      this.title = scene.units.map(panelName).join(' vs ');
      this.root.querySelector('[data-versus]').textContent = this.title;
    }
    const playbackChanged = !!this.tempo !== !!tempo;
    this.tempo = tempo;
    this.play.hidden = !tempo;
    this.root.classList.toggle('is-still', !tempo);
    if (this.root.hidden) this.audio.cue('page');
    if (changing || this.root.hidden || playbackChanged) this.print();
    this.root.hidden = false;
  }

  turn(dir) {
    this.index = Math.max(0, Math.min(this.total - 1, this.index + dir));
    this.print();
    this.audio.cue(dir < 0 ? 'back' : 'forward');
    if (this.tempo) {
      this.canvas.animate?.([{opacity: .3, transform: 'translateX(' + dir * 12 + 'px)'}, {opacity: 1}], {duration: 190});
    }
  }

  print() {
    this.stop();
    const {units, events} = this.scene;
    const start = this.index * pageSize;
    this.page = composePage(events.slice(start, start + pageSize), units, this.size.matches);
    const {W, H, panels} = this.page;
    const ctx = surface(this.paper, W, H);
    printPage(ctx, this.page, this.images, units);
    this.ctx = surface(this.canvas, W, H);
    this.still();
    this.prev.disabled = !this.index;
    this.next.disabled = this.index + 1 === this.total;
    this.root.querySelector('[data-page]').textContent = 'Page ' + (this.index + 1) + ' / ' + this.total;
    this.hits.replaceChildren(...panels.map(({top, height, move}, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.index = i;
      button.id = 'battle-book-turn-' + move.event.number;
      button.style.top = top / H * 100 + '%';
      button.style.height = height / H * 100 + '%';
      const label = 'Turn ' + move.event.number + '. ' + move.event.summary;
      button.setAttribute('aria-label', 'Replay ' + label);
      button.title = label;
      return button;
    }));
    this.hits.querySelectorAll('button').forEach(b => { b.disabled = !this.tempo; });
  }

  still() {
    this.ctx.drawImage(this.paper, 0, 0, this.page.W, this.page.H);
  }

  animate(index, continuous) {
    if (!this.tempo || !this.page.panels[index]) return;
    this.stop();
    const {W, H, panels} = this.page;
    const {move, top, height, polygon} = panels[index];
    const {ctx, tempo, scene} = this;
    this.play.textContent = 'Stop replay';
    this.hits.hidden = true;
    const start = performance.now();
    const view = {shift: 0, marks: scars(scene.events, move.event.number, scene.encounter?.scars)};
    this.audio.turn(move, tempo);
    const tick = now => {
      const elapsed = Math.max(0, (now - start) / tempo);
      if (elapsed >= move.duration) {
        this.stop();
        if (continuous && index + 1 < panels.length) this.animate(index + 1, true);
        return;
      }
      this.still();
      const q = env(elapsed, 0, Math.min(125, move.contact), move.duration - 128, move.duration);
      const y = lerp(top, 0, q);
      const h = lerp(height, H, q);
      const ink = createInk(ctx, W, h, scale);
      const bounds = polygon.map((v, i) => i % 2 ? v + (i >= 5 ? h - height : 0) : v);
      ctx.save();
      ctx.translate(0, y);
      ink.poly(bounds, '#0b0914');
      ctx.clip();
      duel(ink, this.images, scene.units, elapsed / 1000, move, elapsed, false, view);
      ink.poly(bounds, null, '#130f17', 7);
      ctx.restore();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop() {
    if (!this.frame) return;
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.audio.stop();
    this.hits.hidden = false;
    this.play.textContent = 'Play page';
    this.still();
  }

  pageImage() {
    const {W, H} = this.page;
    const canvas = document.createElement('canvas');
    const ctx = surface(canvas, W + 40, H + 124);
    ctx.fillStyle = '#fff3d9';
    ctx.fillRect(0, 0, W + 40, H + 124);
    ctx.drawImage(this.paper, 20, 77, W, H);
    ctx.fillStyle = '#231718';
    ctx.font = '48px "Faultline Press",sans-serif';
    ctx.fillText(this.title.toUpperCase(), 23, 56, W - 166);
    ctx.fillStyle = '#b52612';
    ctx.font = '30px "Faultline Press",sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('BROWSER MOBA', W + 17, 52);
    ctx.fillText('PAGE ' + (this.index + 1) + ' / ' + this.total, W + 17, H + 110);
    return canvas;
  }

  export() {
    const filename = 'browser-moba-' + this.scene.id + '-page-' + (this.index + 1) + '.png';
    this.pageImage().toBlob(blob => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    });
  }

  destroy() {
    this.stop();
    this.listeners.abort();
    this.root.hidden = true;
  }
}
