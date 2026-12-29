const typing = "input, textarea, select, [role='textbox'], [role='switch'], [role='slider'], [contenteditable]:not([contenteditable='false'])";
const dialogs = "dialog[open], [role='dialog'], .modal.show, .modal.d-block, .swal-overlay--show-modal";
const visible = element => element && element.getClientRects().length > 0;
const available = element => visible(element) && !element.disabled && element.getAttribute('aria-disabled') !== 'true';

export function initTrainingControls(requestFullscreen = () => {}) {
  let selected = null;
  let hero = null;

  function hud() {
    return Array.from(document.querySelectorAll('.game-page .hero-bar')).find(visible);
  }

  function cards() {
    return Array.from(document.querySelectorAll('.game-page .training-target'))
      .filter(card => available(card.querySelector('.target-battle[phx-click="battle"]')));
  }

  function select(card) {
    selected = card?.id || null;
    document.querySelectorAll('.game-page .training-target')
      .forEach(target => target.classList.toggle('is-keyboard-selected', target === card));
    document.querySelectorAll('#opponent-roster button')
      .forEach(button => button.setAttribute('aria-pressed', String(button.getAttribute('aria-controls') === selected)));
  }

  function reveal(card) {
    select(card);
    card.scrollIntoView({block: 'nearest', inline: 'nearest'});
    card.querySelector('.target-battle[phx-click="battle"]').focus({preventScroll: true});
  }

  function refresh() {
    const list = cards();
    const currentHero = hud()?.querySelector('[data-inventory-order]')?.dataset.heroId;
    const current = currentHero === hero && list.find(card => card.id === selected);
    hero = currentHero;
    select(current || list[0]);
    return list;
  }

  function battle(button) {
    if (!available(button)) return;
    requestFullscreen();
    button.click();
  }

  document.addEventListener('focusin', event => {
    const card = event.target.closest('.game-page .training-target');
    if (card && card.id !== selected && cards().includes(card)) select(card);
  });

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const scout = event.target.closest('#opponent-roster button');
    if (scout) {
      const rival = cards().find(card => card.id === scout.getAttribute('aria-controls'));
      if (rival) reveal(rival);
      return;
    }
    const card = event.target.closest('.game-page .training-target');
    if (!card || !visible(hud())) return;
    const list = refresh();
    if (!list.includes(card)) return;
    select(card);
    // A tap on a build or reward opens its tooltip without spending a turn.
    if (event.target.closest('button, a, input, select, textarea, [data-toggle="tooltip"]') || window.getSelection()?.toString()) return;
    event.preventDefault();
    battle(card.querySelector('.target-battle[phx-click="battle"]'));
  });

  // A wheel or swipe can move the selected poster out of view. Space should
  // always act on an opponent the player can see.
  document.addEventListener('scrollend', event => {
    if (event.target.id !== 'solo-targets') return;
    const {top, bottom} = event.target.getBoundingClientRect();
    const row = cards().filter(card => {
      const box = card.getBoundingClientRect();
      const center = (box.top + box.bottom) / 2;
      return center >= top && center <= bottom;
    });
    if (!row.length || row.some(card => card.id === selected)) return;
    select(row[0]);
    if (document.activeElement?.matches('.target-battle')) {
      row[0].querySelector('.target-battle').focus({preventScroll: true});
    }
  }, true);

  document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    const switchingHero = ['1', '2', '3'].includes(key);
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target.closest(typing)) return;
    if (Array.from(document.querySelectorAll(dialogs)).filter(visible)
      .some(dialog => !switchingHero || !dialog.classList?.contains('shop-modal'))) return;
    const bar = hud();
    if (!visible(bar) || document.querySelector('#battle-page')) return;

    let control;
    if (switchingHero) {
      control = document.querySelector(`#team-select-${key}`);
    } else if (['q', 'w', 'e', 'r'].includes(key)) {
      control = bar.querySelector(`[data-hud-skill-index="${['q', 'w', 'e', 'r'].indexOf(key)}"] .hud-upgrade`);
    } else if (key === 'f') {
      control = Array.from(bar.querySelectorAll('.toggle-shop')).find(available);
    } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      const list = refresh();
      if (!list.length) return;
      const index = list.findIndex(card => card.id === selected);
      const direction = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
      reveal(list[(index + direction + list.length) % list.length]);
      event.preventDefault();
      return;
    } else if (event.code === 'Space') {
      if (event.target.closest('button, a, summary, [role="button"], [data-toggle="tooltip"]')) return;
      const skillGuide = Array.from(document.querySelectorAll('.training .league-skill-warning')).find(available);
      if (skillGuide) {
        event.preventDefault();
        skillGuide.click();
        return;
      }
      const list = refresh();
      control = list.find(card => card.id === selected)?.querySelector('.target-battle[phx-click="battle"]') ||
        Array.from(document.querySelectorAll('.training .ascent-challenge')).find(available);
      if (!available(control)) return;
      event.preventDefault();
      battle(control);
      return;
    }
    if (!available(control)) return;
    event.preventDefault();
    // A number key can select a different hero while a portrait has focus.
    // Keep the keyboard outline on the same hero as the visible loadout.
    if (switchingHero && event.target.closest('#team-hero-selector')) control.focus({preventScroll: true});
    control.click();
  });

  document.addEventListener('team:prepare-hero', event => requestAnimationFrame(() => {
    const panel = event.target;
    if (!visible(panel)) return;
    const build = panel.querySelector('.hud-build');
    const choice = build?.querySelector('.hud-upgrade');
    const anchor = choice || build;
    if (!visible(anchor)) return;
    anchor.scrollIntoView({block: 'nearest', inline: 'nearest'});
    choice?.focus({preventScroll: true});
    if (choice && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      build.querySelectorAll('.hud-upgrade').forEach(link => {
        link.animate([{transform: 'translateY(0)'}, {transform: 'translateY(-6px)'}, {transform: 'translateY(0)'}],
          {duration: 460, easing: 'ease-out'});
      });
    }
  }));

  document.addEventListener('phx:update', refresh);
  document.addEventListener('team:hero-switched', () => requestAnimationFrame(() => {
    refresh();
    const shop = hud()?.querySelector('.shop-modal.d-block');
    if (visible(shop)) {
      const selected = shop.querySelector('.shop-tile[aria-pressed=true]:not([aria-disabled=true])') ||
        shop.querySelector('.shop-shelf-label[aria-pressed=true]');
      selected?.focus({preventScroll: true});
    }
  }));
  window.addEventListener('phx:page-loading-stop', refresh);
  refresh();
}
