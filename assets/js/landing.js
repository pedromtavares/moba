import {createInk} from './faultline/ink.js';
import {inkPoster} from './faultline/landing.js';

export function updateTotals(root, totals) {
  for (const stat of root.querySelectorAll('[data-stat]')) {
    const output = stat.querySelector('dd');
    const value = totals[stat.dataset.stat];
    if (!Number.isSafeInteger(value) || value < 0) continue;
    const display = value.toLocaleString('en-US');
    if (output.textContent === display) continue;
    output.textContent = display;
    if (!root.classList.contains('still')) {
      output.animate([{color:'#ffca6e', translate:'0 .18em'}, {translate:'0'}], {duration:620, easing:'ease-out'});
    }
  }
}

function refreshStats(root) {
  let refreshing = false;
  const timer = window.setInterval(async () => {
    if (!root.isConnected) return clearInterval(timer);
    if (document.hidden || root.inert || refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(root.dataset.statsUrl, {signal: AbortSignal.timeout(10000)});
      if (response.ok) updateTotals(root, await response.json());
    } catch (_) {
      // Retain the last server numbers offline. The next interval retries.
    } finally {
      refreshing = false;
    }
  }, 45000);
}

// Play free changes the URL, focus and visible surface in the same frame.
// Direct visits and history traversal use the very same draft and storage.
export function initLanding(root, stage, observe) {
  const page = document.getElementById('game-page');
  const play = root.querySelector('#landing-entrance');
  const back = page.querySelector('#draft-back');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const poster = initPoster(root, reduced);
  refreshStats(root);
  let draft;

  function show(assemble, transition) {
    root.inert = assemble;
    page.hidden = !assemble;
    page.classList.toggle('ink-unmoved', assemble && transition);
    document.body.dataset.screen = assemble ? 'draft' : 'landing';
    document.body.classList.toggle('inking', assemble && transition && !reduced.matches);
    poster?.();
    if (assemble && !draft && back) {
      draft = {...stage, observe, el: page.querySelector('#invoke-modern')};
      draft.mounted();
    }
    observe?.(assemble ? 'draft_viewed' : 'landing_viewed');
    if (!assemble) {
      draft?.hideTooltips();
      if (draft?.creation.viewer.open) draft.creation.viewer.close();
    }
    if (transition) {
      window.scrollTo(0, 0);
      const heading = draft?.el.dataset.ready === 'true' ? '.ink-ready' : '#invoke-start-heading';
      (assemble ? page.querySelector(heading) : play)?.focus({preventScroll: true});
    }
  }

  const moved = () => page.classList.remove('ink-unmoved');
  page.addEventListener('pointermove', moved);
  page.addEventListener('pointerdown', moved);

  function follow(event) {
    return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
  }
  play.addEventListener('click', event => {
    if (!follow(event)) return;
    event.preventDefault();
    observe?.('play_clicked');
    history.pushState({fromCover: true}, '', play.href);
    show(true, true);
  });
  back?.addEventListener('click', event => {
    if (!follow(event)) return;
    event.preventDefault();
    if (history.state?.fromCover) return history.back();
    history.replaceState(null, '', back.href);
    show(false, true);
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && draft?.creation.picks.length === 3) draft.creation.renderDraftAction();
  });
  window.addEventListener('popstate', () => show(location.pathname === play.pathname, true));
  page.addEventListener('animationend', event => {
    if (event.animationName === 'paint-draft') document.body.classList.remove('inking');
  });
  page.querySelector('#draft-dismiss')?.addEventListener('click', event => event.target.closest('.game-toast').remove());
  show(document.body.dataset.screen === 'draft', false);
}

function initPoster(root, reduced) {
  const canvas = root.querySelector('.gate-scene');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let ink, request, last, time = 0;

  function draw() {
    ctx.clearRect(0, 0, ink.W, ink.H);
    inkPoster(ink, time);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2500000 / (w * h)));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink = createInk(ctx, w, h, ratio);
    draw();
    root.classList.add('painted');
  }

  function frame(now) {
    request = null;
    if (!root.isConnected || root.inert || document.hidden) return;
    const delta = now - last;
    if (ink && delta >= 1000 / 30 - 1) {
      last = now;
      time += Math.min(delta, 100) / 1000;
      draw();
    }
    request = requestAnimationFrame(frame);
  }
  function start() {
    cancelAnimationFrame(request);
    root.classList.toggle('still', reduced.matches);
    if (!root.inert && !document.hidden && !reduced.matches) {
      last = performance.now();
      request = requestAnimationFrame(frame);
    }
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', start);
  reduced.addEventListener('change', start);
  return start;
}
