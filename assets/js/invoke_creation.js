import {initialSelection, selectBuild, nameError, nextDraftAvatar, restoreDraftPicks} from './invoke_selection';

export default class InvokeCreation {
  constructor(hook, setArt) {
    this.hook = hook;
    this.el = hook.el;
    this.setArt = setArt;
    this.data = JSON.parse(this.el.dataset.creation);
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(this.data.storage_key)); } catch (_) { /* Storage is optional. */ }
    this.state = initialSelection(this.data, saved || this.data.initial);
    this.skills = new Map(this.data.skills.map(skill => [skill.id, skill]));
    this.draft = this.el.closest('#team-draft-page');
    this.openingMatch = this.draft?.dataset.openingMatch === 'true';
    this.draftAction = this.draft?.querySelector('#team-draft-begin');
    this.viewer = this.el.querySelector('#invoke-screen');
    this.closeup = this.viewer.querySelector('#invoke-closeup');
    this.stage = this.el.querySelector('#summoning-circle');
    this.viewer.onclose = () => {
      this.viewer.before(this.stage);
      this.hook.formation?.inspect(false);
    };
    this.picks = restoreDraftPicks(this.data, saved?.picks ?? this.data.draft_picks);
    this.drafted = new Set(this.picks.map(pick => pick.avatar));
    const next = nextDraftAvatar(this.data.avatars, this.drafted);
    if (this.picks.length < 3 && next && this.drafted.has(this.state.avatar)) this.state = selectBuild(this.state, {type: 'avatar', id: next.id}, this.data);
    this.rosterPage = 0;
    this.rosterPageSize = this.rosterCapacity();
    this.resizeRoster = () => {
      const size = this.rosterCapacity();
      if (size === this.rosterPageSize) return;
      this.rosterPageSize = size;
      this.renderRoster(true);
    };
    this.click = event => {
      const control = event.target.closest('[data-invoke-action]') ||
        (this.draftAction && event.target.closest('.invoke-build')?.querySelector('.invoke-build-pick'));
      if (!control || !this.el.contains(control) || control.disabled) return;
      event.preventDefault();
      const type = control.dataset.invokeAction;
      if (type === 'create') return this.create();
      if (type === 'signature') return this.openPreview();
      if (type === 'stats') {
        control.setAttribute('aria-expanded', String(control.getAttribute('aria-expanded') !== 'true'));
        return;
      }
      if (type === 'play-preview') return this.playPreview(control);
      if (type === 'closeup') {
        const enabled = control.getAttribute('aria-pressed') !== 'true';
        control.setAttribute('aria-pressed', String(enabled));
        return this.hook.formation?.closeup(enabled);
      }
      if (type === 'close-preview') return this.viewer.close();
      if (type === 'build') {
        const tile = event.target.closest('.invoke-build-ability') || control.closest('.invoke-build').querySelector('.invoke-build-ability');
        this.hook.formation?.preview(tile?.dataset.code);
      }
      if (type === 'skill' && !this.state.skills.includes(control.dataset.skillId)) {
        this.hook.formation?.preview(this.skills.get(control.dataset.skillId)?.code);
      }
      if (type === 'roster-page') {
        this.rosterPage += Number(control.dataset.direction);
        this.renderRoster();
        return;
      }
      if (type === 'random') {
        const available = this.data.avatars.filter(avatar => !this.drafted.has(avatar.id) && (!this.state.filter || avatar.role === this.state.filter));
        if (available.length) this.change({type: 'avatar', id: available[Math.floor(Math.random() * available.length)].id});
      } else this.change({type, id: control.dataset.skillId || control.dataset.avatarId, index: Number(control.dataset.buildIndex), role: control.dataset.role});
    };
    this.input = event => {
      if (event.target.matches('#invoke-name-form input')) {
        this.state = selectBuild(this.state, {type: 'name', name: event.target.value}, this.data);
        this.error = '';
        this.save();
        this.renderLaunch();
      }
    };
    this.submit = event => {
      if (event.target.id === 'invoke-name-form') { event.preventDefault(); this.create(); }
    };
    this.removePick = event => {
      const button = event.target.closest('[data-remove-pick]');
      if (!button) return;
      this.picks.splice(Number(button.dataset.removePick), 1);
      this.updateDraft();
      this.focusSelectedHero();
    };
    this.advanceDraft = event => {
      if (this.picks.length === 3) return;
      event.preventDefault();
      this.create();
    };
    this.guardDraftSubmit = event => {
      if (this.picks.length < 3 || this.draftAction.disabled) {
        event.preventDefault();
        return;
      }
      if (this.draft.dataset.guest === 'true') {
        this.draftAction.disabled = true;
        this.draftAction.querySelector('[data-draft-action-label]').textContent = this.openingMatch ? 'Entering battle…' : 'Entering training';
      }
    };
    this.draftAction?.addEventListener('click', this.advanceDraft);
    this.draftAction?.form.addEventListener('submit', this.guardDraftSubmit, true);
    this.draft?.querySelector('#team-draft-picks').addEventListener('click', this.removePick);
    this.el.addEventListener('click', this.click);
    this.el.addEventListener('input', this.input);
    this.el.addEventListener('submit', this.submit);
    window.addEventListener('resize', this.resizeRoster);
    this.renderDraft();
    this.render(true);
    const panel = this.el.querySelector('.invoke-build-panel');
    if (!this.draft) this.animate(panel, [{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}], {duration: 420});
  }

  save() {
    try {
      sessionStorage.setItem(this.data.storage_key, JSON.stringify({
        ...this.state,
        ...(this.draft && {picks: this.picks})
      }));
    } catch (_) { /* Storage is optional. */ }
  }

  // The modal borrows the draft canvas and its decoded illustrations.
  // The buttons never dispatch pick, build or battle actions.
  openPreview() {
    if (!this.hook.formation?.ready) return;
    const avatar = this.data.avatars.find(avatar => avatar.id === this.state.avatar);
    this.hook.hideTooltips?.();
    this.viewer.querySelector('#invoke-screen-title').textContent = avatar.name;
    this.viewer.querySelector('[data-preview-portrait]').src = avatar.portrait;
    const template = this.viewer.querySelector('#invoke-preview-ability').content.firstElementChild;
    const bar = this.viewer.querySelector('.invoke-preview-bar');
    this.abilities = [...this.state.skills.map(id => this.skills.get(id)),avatar.ultimate];
    bar.replaceChildren(...this.abilities.map((skill,i) => {
      const button = template.cloneNode(true);
      button.id = 'invoke-try-' + skill.code;
      button.dataset.index = i;
      button.setAttribute('aria-label', 'Play ' + skill.name);
      button.querySelector('img').src = skill.image;
      button.querySelector('span').textContent = skill.name;
      return button;
    }));
    this.viewer.prepend(this.stage);
    this.viewer.showModal();
    this.hook.formation.inspect(true);
    this.playPreview(bar.lastElementChild);
  }

  playPreview(button) {
    this.closeup.setAttribute('aria-pressed', 'false');
    const index = Number(button.dataset.index);
    const skill = this.abilities[index];
    const ultimate = index === this.abilities.length - 1;
    for (const node of button.parentNode.children) {
      node.setAttribute('aria-pressed', String(node === button));
    }
    const type = ultimate ? 'Ultimate' : 'Skill';
    this.viewer.querySelector('[data-preview-type]').textContent = skill.passive ? type+' · Passive' : type;
    this.viewer.querySelector('[data-preview-name]').textContent = skill.name;
    this.viewer.querySelector('[data-preview-summary]').textContent = skill.summary;
    this.hook.formation.preview(skill.code, ultimate, skill.name);
  }

  change(action) {
    const previous = this.state;
    this.state = selectBuild(previous, action, this.data);
    if (previous.filter !== this.state.filter) this.rosterPage = 0;
    this.error = '';
    this.hook.hideTooltips?.();
    const panel = this.el.querySelector('.invoke-build-panel');
    panel.getAnimations().forEach(animation => animation.cancel());
    const before = panel.getBoundingClientRect();
    this.render(previous.avatar !== this.state.avatar);
    this.save();
    if (previous.custom !== this.state.custom) {
      if (this.draftAction) this.el.querySelector(this.state.custom ? '#back-to-builds-button' : '#custom-build-button').focus({preventScroll: true});
      if (window.innerWidth < 850) panel.scrollIntoView({block: 'nearest'});
      else if (!this.draftAction) this.el.scrollIntoView({block: 'start'});
      this.hook.measure();
      const after = panel.getBoundingClientRect();
      this.animate(panel, [
        {transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width}, ${before.height / after.height})`, opacity: .65},
        {transform: 'none', opacity: 1}
      ], {duration: 480});
      this.el.querySelectorAll('.invoke-custom-grid:not([hidden]) .invoke-skill-choice').forEach((tile, index) => {
        this.animate(tile, [{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'none'}], {duration: 260, delay: Math.min(index * 12, 180)});
      });
    } else if (action.type === 'skill' || (action.type === 'build' && !this.draftAction)) {
      this.animate(this.el.querySelector('#create-bar'), [{opacity: .55, transform: 'translateY(5px)'}, {opacity: 1, transform: 'none'}], {duration: 220});
    }
  }

  animate(element, frames, options) {
    if (this.hook.reducedMotion || !element.animate) return;
    element.getAnimations().forEach(animation => animation.cancel());
    element.animate(frames, {easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards', ...options});
  }

  render(heroChanged = false) {
    const avatar = this.data.avatars.find(avatar => avatar.id === this.state.avatar);
    this.el.dataset.mode = this.state.custom ? 'custom' : 'presets';
    this.el.dataset.role = avatar.role;
    this.el.setAttribute('aria-label', this.picks.length === 3 ? 'Your team' : `Choose your hero · ${avatar.name}`);
    if (this.draftAction) this.renderDraftAction(avatar);
    for (const [selector, hidden] of [['#invoke-custom-skills', !this.state.custom], ['#invoke-builds', this.state.custom], ['#custom-build-button', this.state.custom], ['#back-to-builds-button', !this.state.custom]]) this.el.querySelector(selector).hidden = hidden;
    this.el.querySelector('#invoke-roster').hidden = !this.draftAction && this.state.custom;
    const buildHeading = this.el.querySelector('#invoke-build-heading');
    if (buildHeading) buildHeading.textContent = this.state.custom ? 'Choose 3 skills' : 'Choose your build';
    if (heroChanged) {
      const identity = this.el.querySelector('[data-invoke-identity]');
      this.draft?.style.setProperty('--hero-letters', avatar.name.length);
      identity.id = `avatar-${avatar.id}`;
      identity.querySelector('#invoke-hero-name').textContent = avatar.name;
      const role = identity.querySelector('.invoke-role');
      if (role) {
        role.querySelector('[data-invoke-role]').textContent = avatar.role[0].toUpperCase() + avatar.role.slice(1);
        role.querySelector('img').src = `/images/${avatar.role}_icon.png`;
      }
      identity.querySelector('[data-invoke-description]').textContent = avatar.description;
      const ultimate = identity.querySelector('.invoke-signature');
      ultimate.querySelector('[data-invoke-action=signature]').setAttribute('aria-label',
        (this.draft ? 'Play ' : 'Preview ') + avatar.ultimate.name);
      ultimate.setAttribute('title', avatar.ultimate.tooltip);
      ultimate.querySelector('img').src = avatar.ultimate.image;
      ultimate.querySelector('strong').textContent = avatar.ultimate.name;
      const summary = ultimate.querySelector('[data-ultimate-summary]');
      if (summary) summary.textContent = avatar.ultimate.summary;
      const details = identity.querySelector('.invoke-details');
      details.id = `invoke-details-${avatar.id}`;
      identity.querySelector('#invoke-stats-toggle')?.setAttribute('aria-controls', details.id);
      Object.entries(avatar.ratings).forEach(([stat, value]) => {
        const meter = details.querySelector(`.invoke-attributes [data-stat="${stat}"] [role=meter]`);
        meter.setAttribute('aria-valuenow', value);
        meter.querySelector('span').style.width = `${value}%`;
      });
      const baseStats = details.querySelector('.invoke-base-stats');
      if (baseStats) {
        Object.entries(avatar.stats).forEach(([stat, value]) => { baseStats.querySelector(`[data-stat="${stat}"] dd`).textContent = value; });
        Object.entries(avatar.gains).forEach(([stat, value]) => { baseStats.querySelector(`[data-stat="${stat}"] small`).textContent = `+${value} / level`; });
      }
      if (this.picks.length === 3) {
        const units = this.picks.map(pick => this.data.avatars.find(hero => hero.id === pick.avatar));
        this.el.querySelectorAll('.ink-portraits span').forEach((panel, index) => {
          panel.style.backgroundImage = 'url("' + units[index].art + '")';
        });
        this.hook.formation?.show(units);
      } else {
        this.setArt(avatar.art, avatar.code);
      }
      this.renderBuilds(avatar);
      this.animate(identity, [{opacity: .35, transform: 'translateX(-8px)'}, {opacity: 1, transform: 'none'}], {duration: 340});
    }
    this.renderRoster(heroChanged);
    this.el.querySelectorAll('.invoke-filters [data-invoke-action=filter]').forEach(button => button.setAttribute('aria-pressed', String((button.dataset.role || null) === this.state.filter)));
    this.el.querySelectorAll('.invoke-build').forEach((build, index) => {
      const selected = index === this.state.preset;
      build.dataset.selected = String(selected);
      build.querySelector('button').setAttribute('aria-pressed', String(selected));
    });
    this.el.querySelectorAll('.invoke-skill-choice').forEach(button => {
      const selected = this.state.skills.includes(button.dataset.skillId);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-disabled', String(!selected && this.state.skills.length === 3));
      button.querySelector('.invoke-check').hidden = !selected;
    });
    this.renderLoadout(avatar);
    if (!this.draft) {
      this.renderLaunch();
      this.measureFooter();
    }
    this.hook.refreshTooltips?.();
  }

  renderDraftAction(avatar) {
    const ready = this.picks.length === 3;
    this.draftAction.type = ready ? 'submit' : 'button';
    this.draftAction.disabled = !ready && (this.drafted.has(avatar.id) || this.state.skills.length !== 3);
    this.draftAction.querySelector('[data-draft-action-label]').textContent = ready
      ? (this.openingMatch ? 'Fight' : 'Begin training') : `Pick ${avatar.name}`;
  }

  focusSelectedHero() {
    this.el.querySelector('.invoke-portrait[aria-pressed=true]:enabled')?.focus();
  }

  rosterCapacity() {
    if (this.draftAction) return this.data.role_filters ? 10 : this.data.avatars.length;
    if (window.innerWidth < 640) return 6;
    return window.innerWidth < 1000 ? 8 : 12;
  }

  renderRoster(revealSelected = false) {
    const grid = this.el.querySelector('#invoke-avatars');
    const tiles = [...grid.querySelectorAll('.invoke-portrait')];
    const filtered = tiles.filter(tile => !this.state.filter || tile.dataset.role === this.state.filter);
    const size = this.rosterPageSize;
    const lastPage = Math.max(0, Math.ceil(filtered.length / size) - 1);
    const selected = filtered.findIndex(tile => tile.dataset.avatarId === this.state.avatar);
    if (revealSelected && selected >= 0) this.rosterPage = Math.floor(selected / size);
    this.rosterPage = Math.min(lastPage, Math.max(0, this.rosterPage));

    const first = this.rosterPage * size;
    const visible = new Set(filtered.slice(first, first + size));
    tiles.forEach(tile => {
      tile.hidden = !visible.has(tile);
      tile.setAttribute('aria-pressed', String(tile.dataset.avatarId === this.state.avatar));
      tile.disabled = this.drafted.has(tile.dataset.avatarId);
      tile.dataset.drafted = String(tile.disabled);
    });
    grid.style.setProperty('--invoke-columns', Math.max(1, Math.min(size, filtered.length)));

    const previous = this.el.querySelector('#invoke-avatars-prev');
    if (!previous) return;
    const next = this.el.querySelector('#invoke-avatars-next');
    previous.hidden = next.hidden = lastPage === 0;
    previous.disabled = this.rosterPage === 0;
    next.disabled = this.rosterPage === lastPage;
  }

  measureFooter() {
    this.el.style.setProperty('--invoke-footer-height', `${this.el.querySelector('#invoke-build-footer').getBoundingClientRect().height}px`);
  }

  renderBuilds(avatar) {
    const list = this.el.querySelector('#invoke-builds');
    const ability = this.el.querySelector('#invoke-build-ability-template').content.firstElementChild;
    list.replaceChildren(...this.data.builds[avatar.role].map((build, index) => {
      const node = this.el.querySelector('#invoke-build-option-template').content.firstElementChild.cloneNode(true);
      node.id = `invoke-build-${index}`;
      if (!this.draft) node.style.setProperty('--invoke-build-art', `url("${build.art}")`);
      const button = node.querySelector('button');
      button.id = `pick-build-${index}`;
      button.dataset.buildIndex = index;
      const number = button.querySelector('.invoke-build-number');
      if (number) number.textContent = `0${index + 1}`;
      button.querySelector('strong').textContent = build.name;
      const abilities = node.querySelector('.invoke-build-skills');
      build.skills.forEach(id => {
        const skill = this.skills.get(id);
        if (!skill) return;
        const tile = ability.cloneNode(true);
        tile.dataset.code = skill.code;
        const image = tile.querySelector('img');
        image.src = skill.image;
        image.alt = skill.name;
        image.title = skill.tooltip;
        image.id = `skill_build_${id}_${index}`;
        const label = tile.querySelector('small');
        if (label) {
          tile.style.setProperty('--skill-art', `url("${skill.image}")`);
          label.textContent = skill.name;
        }
        abilities.append(tile);
      });
      return node;
    }));
  }

  renderLoadout(avatar) {
    const footer = this.el.querySelector('#invoke-build-footer');
    footer.hidden = Boolean(this.draft && !this.state.custom);
    if (footer.hidden) return;
    const list = footer.querySelector('.invoke-loadout-skills');
    const nodes = this.state.skills.map(id => this.skillSlot(this.skills.get(id)));
    while (nodes.length < 3) nodes.push(this.el.querySelector('#invoke-empty-skill-template').content.firstElementChild.cloneNode(true));
    if (!this.draftAction) nodes.push(this.skillSlot(avatar.ultimate, true));
    list.replaceChildren(...nodes);
    if (!this.draftAction) footer.querySelector('#create-bar h3').textContent = this.state.preset === null ? (this.state.skills.length ? 'Custom Build' : 'Skill Build') : this.data.builds[avatar.role][this.state.preset].name;
  }

  skillSlot(skill, ultimate = false) {
    const slot = this.el.querySelector('#invoke-selected-skill-template').content.firstElementChild.cloneNode(true);
    const button = slot.querySelector('button');
    const image = button.querySelector('img');
    image.src = skill.image;
    image.alt = skill.name;
    image.title = skill.tooltip;
    if (ultimate || !this.state.custom) {
      image.id = `skill_${skill.id}`;
      image.tabIndex = 0;
      button.replaceWith(image);
    } else {
      button.id = `skill_${skill.id}`;
      button.dataset.skillId = skill.id;
      button.setAttribute('aria-label', `Remove ${skill.name}`);
    }
    slot.querySelector('strong').textContent = skill.name;
    const energy = slot.querySelector('.invoke-energy');
    if (energy) {
      energy.querySelector('[data-energy]').textContent = skill.energy;
      energy.setAttribute('aria-label', `Energy cost: ${skill.energy}`);
    }
    if (ultimate) {
      slot.classList.add('invoke-ultimate-slot');
      slot.querySelector('small').hidden = false;
    }
    return slot;
  }

  renderLaunch() {
    const avatar = this.data.avatars.find(avatar => avatar.id === this.state.avatar);
    const button = this.el.querySelector('#create-button');
    const error = this.error || nameError(this.state.name, this.data.named);
    button.disabled = !!this.creating || !!error || this.state.skills.length !== 3;
    button.dataset.heroName = avatar.name;
    button.dataset.heroArt = avatar.art;
    const input = this.el.querySelector('#invoke-name-form input');
    if (input && input.value !== this.state.name) input.value = this.state.name;
    const errorNode = this.el.querySelector('#invoke-name-error') || this.el.querySelector('#invoke-create-error');
    errorNode.textContent = error;
    errorNode.hidden = !error;
  }

  create() {
    if ((this.draftAction || this.el.querySelector('#create-button')).disabled) return;
    if (this.draft) {
      this.picks.push({avatar: this.state.avatar, skills: [...this.state.skills], preset: this.state.custom ? null : this.state.preset});
      this.hook.observe?.('hero_picked_' + this.picks.length);
      if (this.state.custom) this.state = selectBuild({...this.state, custom: false}, {type: 'build', index: 0}, this.data);
      this.updateDraft();
      if (this.picks.length === 3) this.draftAction.focus();
      else this.focusSelectedHero();
      return;
    }
    this.creating = true;
    this.renderLaunch();
    this.el.classList.add('is-invoking');
    this.hook.pushEvent('create', {avatar: this.state.avatar, skills: this.state.skills, name: this.state.name, preset: this.state.custom ? null : this.state.preset}, reply => {
      if (reply.ok) {
        try { sessionStorage.removeItem(this.data.storage_key); } catch (_) { /* Storage is optional. */ }
      } else {
        this.creating = false;
        this.error = reply.error || 'Unable to create your hero. Please try again.';
        this.el.classList.remove('is-invoking');
        this.renderLaunch();
      }
    });
  }

  updateDraft() {
    this.drafted = new Set(this.picks.map(pick => pick.avatar));
    this.hook.hideTooltips?.();
    this.renderDraft();
    const next = nextDraftAvatar(this.data.avatars, this.drafted);
    if (this.picks.length < 3 && next && this.drafted.has(this.state.avatar)) this.change({type: 'avatar', id: next.id});
    else {
      this.render(true);
      this.save();
    }
  }

  renderDraft() {
    if (!this.draft) return;
    this.el.dataset.ready = String(this.picks.length === 3);
    const roster = this.draft.querySelector('#team-draft-picks');
    const ready = this.openingMatch ? 'Team ready. Fight.' : 'Team ready. Begin training.';
    this.draft.querySelector('#draft-progress').textContent = this.picks.length === 3
      ? ready : this.picks.length + ' of 3 heroes picked.';
    const template = roster.querySelector('#team-draft-pick-template');
    roster.querySelectorAll('.team-draft-pick').forEach((slot, index) => {
      const pick = this.picks[index];
      const empty = slot.querySelector('.team-draft-empty-index');
      slot.replaceChildren(empty);
      empty.hidden = !!pick;
      slot.classList.toggle('is-empty', !pick);
      slot.classList.toggle('is-next', index === this.picks.length);
      if (!pick) return;

      const avatar = this.data.avatars.find(avatar => avatar.id === pick.avatar);
      const card = template.content.cloneNode(true);
      const build = pick.preset === null ? null : this.data.builds[avatar.role][pick.preset];
      card.querySelector('.team-draft-portrait').src = avatar.portrait;
      card.querySelector('[data-draft-build-name]').textContent = build?.name ?? 'Custom build';
      card.querySelector('strong').textContent = avatar.name;
      const remove = card.querySelector('[data-remove-pick]');
      remove.id = `team-draft-remove-${index}`;
      remove.dataset.removePick = index;
      remove.setAttribute('aria-label', `Remove ${avatar.name}`);
      const skills = card.querySelector('.team-draft-skills');
      [...pick.skills.map(id => this.skills.get(id)), avatar.ultimate].forEach((skill, position) => {
        const image = document.createElement('img');
        image.src = skill.image;
        image.alt = skill.name;
        image.title = skill.tooltip;
        image.dataset.toggle = 'tooltip';
        image.classList.toggle('is-ultimate', position === 3);
        skills.append(image);
      });
      slot.append(card);
    });
    this.draft.querySelector('[name=roster]').value = JSON.stringify(this.picks);
  }

  destroyed() {
    this.viewer.onclose = null;
    if (this.viewer.open) this.viewer.close();
    this.draftAction?.removeEventListener('click', this.advanceDraft);
    this.draftAction?.form?.removeEventListener('submit', this.guardDraftSubmit, true);
    this.draft?.querySelector('#team-draft-picks').removeEventListener('click', this.removePick);
    this.el.removeEventListener('click', this.click);
    this.el.removeEventListener('input', this.input);
    this.el.removeEventListener('submit', this.submit);
    window.removeEventListener('resize', this.resizeRoster);
    this.el.querySelectorAll('*').forEach(element => element.getAnimations?.().forEach(animation => animation.cancel()));
  }
}
