import {decibels, gain, masterLevel, outputBus} from './faultline/mix.js';
import {dbLabel, measure, renderSound, score, variants, waveHeight} from './mixer_levels.js';

function drawWave(row) {
  const {canvas, levels, db, saved} = row;
  if (!levels || !canvas.clientWidth) return;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const mid = height / 2;
  const tint = getComputedStyle(canvas).color;
  const {peaks} = levels;
  const bins = Math.min(peaks.length, Math.floor(width / 3));
  const trim = gain(db), reference = gain(saved);
  const guide = mid * waveHeight(gain(-12));
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = '#94b6d12e';
  for (const y of [mid - guide, mid + guide]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#7891ab52';
  ctx.fillRect(0, mid, width, 1);
  const bars = row.bars = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    let max = 0;
    for (let j = Math.floor(i * peaks.length / bins); j < Math.floor((i + 1) * peaks.length / bins); j++) {
      max = Math.max(max, peaks[j]);
    }
    const x = i * width / bins, w = width / bins - 1;
    bars[i] = max;
    const h = Math.max(.6, waveHeight(max * trim) * mid);
    ctx.fillStyle = max * trim >= 1 ? '#ff715c' : tint;
    ctx.fillRect(x, mid - h, w, h * 2);
    if (saved !== db && max > 0) {
      const prior = waveHeight(max * reference) * mid;
      if (prior < 1) continue;
      ctx.fillStyle = '#080f1a';
      ctx.fillRect(x, mid - prior - 1, w, 3);
      ctx.fillRect(x, mid + prior - 2, w, 3);
      ctx.fillStyle = '#ffdd99';
      ctx.fillRect(x, mid - prior, w, 1.25);
      ctx.fillRect(x, mid + prior - 1.25, w, 1.25);
    }
  }
}

function refresh(row) {
  const {el, slider, db, saved, levels} = row;
  el.classList.toggle('is-edited', db !== saved);
  const percent = 100 * (db - Number(slider.min)) / (slider.max - slider.min);
  slider.style.setProperty('--level', percent + '%');
  slider.setAttribute('aria-valuetext', dbLabel(db) + ' dB');
  el.querySelector('.mix-reset').disabled = db === 0;
  if (!levels) return;
  const peak = levels.peak + db;
  el.querySelector('[data-peak]').textContent = dbLabel(peak);
  el.querySelector('[data-rms]').textContent = dbLabel(levels.rms + db);
  el.classList.toggle('is-hot', peak >= 0);
  drawWave(row);
}

const names = {slot1: 'Hero 1', slot2: 'Hero 2', slot3: 'Hero 3', gather: 'Select', page: 'Open', forward: 'Next', back: 'Previous',
  victory: 'Victory', upgrade: 'Upgrade', heavy: 'Hit', finish: 'Finish', trigger: 'Trigger',
  basic: 'Attack', status: 'Status', cast: 'Cast', release: 'Release', plant: 'Plant', repeat: 'Repeat', pulse: 'Pulse'};

export function initMixer(root) {
  const find = selector => root.querySelector(selector);
  const form = find('#mixer-form'), save = find('#mix-save'), discard = find('#mix-discard');
  const status = find('#mix-status'), search = find('#mix-search');
  const sections = [...root.querySelectorAll('[data-section]')];
  const filters = [...root.querySelectorAll('[data-filter]')];
  const rows = [...root.querySelectorAll('[data-code]')].map(el => ({
    el, code: el.dataset.code, group: el.closest('[data-section]').dataset.section,
    saved: Number(el.dataset.saved), db: Number(el.dataset.saved),
    name: el.querySelector('h3').textContent, slider: el.querySelector('.mix-slider'),
    number: el.querySelector('.mix-value'), canvas: el.querySelector('canvas'),
    play: el.querySelector('.mix-play'), head: el.querySelector('[data-playhead]'),
    retry: el.querySelector('.mix-retry'), weapon: el.querySelector('#mix-rupture-source')
  }));
  const changes = () => rows.filter(row => row.saved !== row.db);
  let group = 'all', playing, context, output, pending = false;

  function report(message) {
    const count = changes().length;
    const loading = rows.filter(row => !row.buffer && row.retry.hidden).length;
    const failed = rows.filter(row => !row.retry.hidden).length;
    const invalid = rows.find(row => !row.number.validity.valid);
    save.disabled = pending || !count || !!invalid;
    discard.disabled = pending || !count;
    status.textContent = message || (invalid ? 'Use ' + invalid.number.min + ' to +' + invalid.number.max + ' dB in 0.1 dB steps.' :
      count ? count + ' unsaved ' + (count === 1 ? 'change' : 'changes') :
      failed ? failed + ' failed to load' : loading ? 'Loading ' + loading + ' sounds…' : 'All changes saved');
  }

  function filter() {
    const term = search.value.trim().toLowerCase();
    for (const item of filters) item.setAttribute('aria-pressed', String(item.dataset.filter === group));
    for (const row of rows) {
      row.el.hidden = (group !== 'all' && row.group !== group) ||
        !(row.name + ' ' + row.code).toLowerCase().includes(term);
    }
    for (const section of sections) section.hidden = !section.querySelector('article:not([hidden])');
    find('#mix-empty').hidden = rows.some(row => !row.el.hidden);
    if (playing?.row.el.hidden) stop();
  }

  search.addEventListener('input', filter);
  for (const item of filters) item.addEventListener('click', () => {
    group = item.dataset.filter;
    filter();
    if (root.getBoundingClientRect().top < 0) form.scrollIntoView({block: 'start'});
  });
  find('#mix-clear').addEventListener('click', () => {
    group = 'all';
    search.value = '';
    filter();
    search.focus();
  });

  function stop() {
    if (!playing) return;
    const {source, row, frame, started} = playing;
    playing = null;
    source.onended = null;
    if (started) source.stop();
    source.disconnect();
    cancelAnimationFrame(frame);
    row.head.hidden = true;
    row.play.setAttribute('aria-pressed', 'false');
    row.play.setAttribute('aria-label', 'Play ' + row.name);
    row.el.classList.remove('is-playing');
  }

  async function play(row, percent = 0) {
    stop();
    if (!row.buffer) return;
    const active = {row};
    try {
      if (!context) {
        context = new AudioContext();
        output = outputBus(context);
      }
      const source = context.createBufferSource();
      source.buffer = row.buffer;
      const level = context.createGain();
      level.gain.value = gain(row.db);
      source.connect(level).connect(output);
      playing = Object.assign(active, {source, level});
      await context.resume();
      if (active !== playing) return;
      const offset = percent * row.buffer.duration;
      const start = context.currentTime - offset;
      row.head.hidden = false;
      row.play.setAttribute('aria-pressed', 'true');
      row.play.setAttribute('aria-label', 'Stop ' + row.name);
      row.el.classList.add('is-playing');
      source.onended = () => { if (active === playing) stop(); };
      source.start(0, offset);
      active.started = true;
      const tick = () => {
        row.head.style.left = Math.min(100, 100 * (context.currentTime - start) / row.buffer.duration) + '%';
        active.frame = requestAnimationFrame(tick);
      };
      tick();
    } catch (_) {
      if (playing && playing !== active) return;
      stop();
      report('Playback unavailable. Try again.');
    }
  }

  function edit(row, value, typing = false) {
    row.db = value;
    row.slider.value = value;
    if (!typing) row.number.value = value.toFixed(1);
    if (playing?.row === row) playing.level.gain.setTargetAtTime(gain(value), context.currentTime, .008);
    refresh(row);
    report();
  }

  const files = new Map();
  const decoder = window.OfflineAudioContext && new OfflineAudioContext(2, 1, 48000);
  function sample(code) {
    if (!files.has(code)) {
      const load = fetch('/assets/faultline/' + code + '.mp3')
        .then(response => {
          if (!response.ok) throw new Error(code);
          return response.arrayBuffer();
        })
        .then(bytes => decoder.decodeAudioData(bytes))
        .catch(error => { files.delete(code); throw error; });
      files.set(code, load);
    }
    return files.get(code);
  }

  async function load(row) {
    if (playing?.row === row) stop();
    const request = row.request = {};
    row.play.disabled = true;
    row.retry.hidden = true;
    row.buffer = null;
    row.levels = null;
    row.canvas.getContext('2d').clearRect(0, 0, row.canvas.width, row.canvas.height);
    row.el.querySelector('[data-duration]').textContent = '';
    row.el.querySelector('[data-peak]').textContent = '—';
    row.el.querySelector('[data-rms]').textContent = '—';
    row.el.setAttribute('aria-busy', 'true');
    try {
      const notes = score(row.code, row.variant, row.weapon?.value);
      const buffer = await renderSound(notes, sample);
      if (row.request !== request) return;
      row.buffer = buffer;
      row.levels = measure(buffer);
      row.el.querySelector('[data-duration]').textContent = buffer.duration.toFixed(2) + 's';
      row.play.disabled = false;
      refresh(row);
    } catch (_) {
      if (row.request !== request) return;
      row.retry.hidden = false;
    }
    row.el.setAttribute('aria-busy', 'false');
    report();
  }

  const observer = new ResizeObserver(entries => {
    for (const {target} of entries) drawWave(byCanvas.get(target));
  });
  const byCanvas = new Map();
  for (const row of rows) {
    const {el, slider, number, canvas, weapon} = row;
    refresh(row);
    number.value = row.db.toFixed(1);
    byCanvas.set(canvas, row);
    observer.observe(canvas);
    const choices = variants(row.code, row.group, el.dataset.passive === 'true');
    const label = el.querySelector('[data-voice]');
    row.variant = choices[0];
    if (choices.length > 1) {
      const select = document.createElement('select');
      select.id = 'mix-variant-' + row.code;
      select.setAttribute('aria-label', row.name + ' sound variation');
      for (const choice of choices) select.add(new Option(names[choice], choice));
      label.append(select);
      select.addEventListener('change', () => { row.variant = select.value; load(row); });
    } else label.textContent = names[row.variant];
    weapon?.addEventListener('change', () => load(row));
    row.play.addEventListener('click', () => playing?.row === row ? stop() : play(row));
    row.retry.addEventListener('click', () => load(row));
    slider.addEventListener('input', () => edit(row, slider.valueAsNumber));
    let beforeTyping;
    number.addEventListener('focus', () => { beforeTyping = row.db; });
    number.addEventListener('input', () => {
      if (number.validity.valid) edit(row, number.valueAsNumber, true);
      else report();
    });
    number.addEventListener('blur', () => {
      // Typing 18 briefly produces a valid 1. Never save that partial edit.
      if (!number.validity.valid) edit(row, beforeTyping);
      else number.value = row.db.toFixed(1);
    });
    el.querySelector('.mix-reset').addEventListener('click', () => edit(row, 0));
    const cursor = el.querySelector('[data-cursor]');
    const fraction = e => Math.max(0, Math.min(.9999, e.offsetX / canvas.clientWidth));
    canvas.addEventListener('click', e => play(row, fraction(e)));
    canvas.addEventListener('pointermove', e => {
      if (!row.buffer || !row.bars?.length) return;
      const f = fraction(e);
      const peak = row.bars[Math.floor(row.bars.length * f)];
      cursor.hidden = false;
      cursor.style.left = (f * 100) + '%';
      cursor.textContent = (row.buffer.duration * f).toFixed(2) + 's · ' +
        dbLabel(decibels(peak) + row.db) + ' dBFS';
    });
    canvas.addEventListener('pointerleave', () => { cursor.hidden = true; });
  }

  discard.addEventListener('click', () => { for (const row of changes()) edit(row, row.saved); });
  form.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      if (e.target.type === 'number') e.target.blur();
    }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (pending || save.disabled || e.submitter !== save) return;
    const gains = Object.fromEntries(changes().map(row => [row.code, row.db]));
    pending = true;
    report('Saving…');
    try {
      const response = await fetch(form.action, {
        method: 'PUT', redirect: 'error',
        headers: {'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content},
        body: JSON.stringify({gains})
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      for (const row of rows) {
        const saved = result.gains[row.code] ?? 0;
        if (saved === row.saved) continue;
        const keepEdit = row.db !== (gains[row.code] ?? row.saved);
        row.saved = saved;
        if (!keepEdit) edit(row, row.saved);
        else refresh(row);
      }
      pending = false;
      report(changes().length ? null : 'Saved for the game');
    } catch (_) {
      pending = false;
      report('Save failed. Check your session and retry.');
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
  find('#mix-master').textContent = 'Master ' + dbLabel(decibels(masterLevel)) + ' dB';
  if (!decoder) return report('Waveform decoding requires Web Audio.');
  const queue = rows.slice();
  const worker = async () => { while (queue.length) await load(queue.shift()); };
  for (let i = 0; i < 4; i++) worker();
}
