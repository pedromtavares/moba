// The server derives the visitor/player from the session and deduplicates
// across reloads. Keep repeat LiveView patches off the network as well.
const sent = new Set();

// Playback hides the action bar. Wait for the cue or result to have
// a box before bringing it into view, especially on short phones.
export const OnboardingReveal = {
  mounted() {
    this.size = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.height || this.el.closest('[inert]')) return;
      this.size.disconnect();
      const target = this.el.closest('.action-submit') || this.el;
      const rect = target.getBoundingClientRect();
      if (rect.bottom > window.innerHeight || rect.top < 0) {
        target.scrollIntoView({block: 'nearest', inline: 'nearest'});
      }
    });
    this.size.observe(this.el);
  },
  destroyed() { this.size.disconnect(); }
};

export function observe(event, team = null, turn = 0) {
  const token = document.querySelector('meta[name="csrf-token"]')?.content;
  const key = [event, team, turn].join('/');
  if (!token || sent.has(key)) return;
  sent.add(key);
  const device = window.matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop';
  fetch('/onboarding/events', {
    method: 'POST', keepalive: true, credentials: 'same-origin',
    headers: {'content-type': 'application/json', 'x-csrf-token': token},
    body: JSON.stringify({event, team, turn, device})
  }).then(response => {
    if (!response.ok) sent.delete(key);
  }).catch(() => sent.delete(key));
}

export const OnboardingTraining = {
  mounted() {
    this.report = () => {
      const {onboardingTeam, onboardingStage} = this.el.dataset;
      if (onboardingTeam && !document.hidden) observe(onboardingStage, Number(onboardingTeam));
    };
    document.addEventListener('visibilitychange', this.report);
    this.report();
  },
  updated() { this.report(); },
  destroyed() { document.removeEventListener('visibilitychange', this.report); }
};

// Register before LiveSocket. Phoenix can synchronously disconnect hooks in
// its own pagehide listener, before the document becomes hidden.
let leavingPage = false;
export function initOnboardingLifecycle() {
  window.addEventListener('pagehide', () => { leavingPage = true; }, true);
  window.addEventListener('pageshow', () => { leavingPage = false; }, true);
}

// Passive observers only. CombatStage owns playback, the DOM and click guards.
export const OnboardingBattle = {
  mounted() {
    this.visible = new Set();
    this.send = (event, turn = 0) => observe(event, Number(this.el.dataset.onboardingTeam), turn);
    this.report = () => {
      if (document.hidden || this.offline || !this.stage) return;
      if (this.opening && this.visible.has(this.field)) this.send('battle_screen_ready');
      if (this.stage.dataset.presenting !== 'false') return;
      if (this.active && this.visible.has(this.attack) && !this.attack.disabled && !this.attack.closest('[inert]')) {
        this.send('player_turn_ready', this.turn);
      }
      if (this.visible.has(this.result)) {
        if (this.opening) this.send('battle_result_visible');
        if (this.result.dataset.firstVictory === 'true') this.send('first_victory_visible');
      }
    };
    this.viewport = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.25) this.visible.add(entry.target);
        else this.visible.delete(entry.target);
      }
      this.report();
    }, {threshold: 0.25});
    this.playback = new MutationObserver(this.report);
    // Listen ahead of the document's capture guard so we also see early taps.
    this.click = event => {
      if (!this.el.contains(event.target)) return;
      const busy = this.stage?.dataset.presenting === 'true';
      if (this.active && event.target.closest('#attack-button')) {
        this.send(busy ? 'attack_blocked_during_animation' : 'attack_clicked', this.turn);
      }
      const next = event.target.closest('#training-continue');
      if (!busy && next) {
        if (this.opening) this.send('continue_training_clicked');
        if (next.dataset.firstUpgrade === 'true') this.send('upgrade_skills_clicked');
      }
    };
    window.addEventListener('click', this.click, true);
    document.addEventListener('visibilitychange', this.report);
    this.refresh = () => {
      const data = this.el.dataset;
      this.opening = !!data.onboardingTurn;
      this.active = this.opening && data.active === 'true';
      this.turn = Number(data.onboardingTurn);
      // Auto-match stays on during the handoff between heroes.
      const auto = this.opening && data.onboardingAuto === 'true';
      if (this.active && auto && !this.auto) this.send('auto_battle_enabled', this.turn);
      this.auto = auto;
      this.stage = this.el.querySelector('#combat-stage');
      // On mobile #combat-stage uses display: contents and has no box.
      this.field = this.el.querySelector('.stage-world') || this.stage;
      this.attack = this.el.querySelector('#attack-button');
      this.result = this.el.querySelector('#training-battle-result');
      this.playback.disconnect();
      if (this.stage) this.playback.observe(this.stage, {attributes: true, attributeFilter: ['data-presenting']});
      this.viewport.disconnect();
      this.visible.clear();
      for (const node of [this.field, this.attack, this.result]) if (node) this.viewport.observe(node);
    };
    this.refresh();
  },
  updated() { this.refresh(); },
  disconnected() {
    if (this.active && !this.offline) {
      this.send(leavingPage ? 'battle_page_exit' : 'battle_connection_lost', this.turn);
    }
    this.offline = true;
  },
  reconnected() { this.offline = false; this.refresh(); },
  destroyed() {
    this.playback.disconnect();
    this.viewport.disconnect();
    window.removeEventListener('click', this.click, true);
    document.removeEventListener('visibilitychange', this.report);
  }
};
