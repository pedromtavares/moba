// We need to import the CSS so that webpack will load it.
// The MiniCssExtractPlugin is used to separate it out into
// its own CSS file.
import "../css/app.scss"

import "phoenix_html"
import 'bootstrap';
import $ from 'jquery';
import topbar from "topbar";
import {Socket} from "phoenix";
import {LiveSocket} from "phoenix_live_view";
import Hooks from "./hooks";
import {Formation} from "./formation";
import CommunityPager from "./community_pager";
import ListingPager from "./listing_pager";
import {initGameConfirmations} from "./game_feedback";
import {initTooltips, hideTooltips} from "./tooltips";
import {initAnalytics} from "./analytics";
import {initLanding} from "./landing";
import {observe, initOnboardingLifecycle, OnboardingBattle, OnboardingTraining, OnboardingReveal} from "./onboarding";
import {initReturnInvitation} from "./return_invitation";
import {initGameFullscreen} from "./game_fullscreen";
import {initTrainingControls} from "./training_controls";
import {initGameLoading} from "./game_loading";
import {initActionLoading} from "./action_loading";

const landing = document.getElementById("landing-page");
const mixer = document.getElementById("sound-mixer");
if (mixer) import('./mixer').then(({initMixer}) => initMixer(mixer));
if (landing) initLanding(landing, Hooks.InvokeStage, observe);

initGameConfirmations();
initAnalytics();
initReturnInvitation();
const requestGameFullscreen = initGameFullscreen();
initTrainingControls(requestGameFullscreen);
initGameLoading();
initActionLoading();
document.addEventListener("team:hero-switched", hideTooltips);

// Show progress bar on live navigation and form submits
topbar.config({barColors: {0: "#29d"}, shadowColor: "rgba(0, 0, 0, .3)"})
let topBarScheduled = undefined;

window.addEventListener("phx:page-loading-start", () => {
  hideTooltips();
  if (document.getElementById('game-loading-screen')) return;
  if(!topBarScheduled) {
    topBarScheduled = setTimeout(() => topbar.show(), 200);
  }
});

window.addEventListener("phx:page-loading-stop", () => {
  clearTimeout(topBarScheduled);
  topBarScheduled = undefined;
  topbar.hide();
});

// The public cover and draft share one document. The regular POST enters
// /training with a player session before the first LiveSocket is created.
if (!landing && !mixer) {
  initOnboardingLifecycle();
  const csrfToken = document.querySelector("meta[name='csrf-token']").getAttribute("content");
  const liveSocket = new LiveSocket("/live", Socket, {
    hooks: {...Hooks, Formation, CommunityPager, OnboardingTraining, OnboardingBattle, OnboardingReveal, ListingPager: {...ListingPager, hideTooltips}},
    params: {_csrf_token: csrfToken}
  });
  liveSocket.connect();
  window.liveSocket = liveSocket;
}

window.jQuery = $;
window.$ = $;

document.addEventListener('DOMContentLoaded', () => {
  if (landing || mixer) return; // Both have their own controls.
  initTooltips();
  document.addEventListener('keydown', (event) => {
    const skillKeys = ['q', 'w', 'e', 'r', 'f'];
    const itemKeys = ['1', '2', '3', '4', '5', '6'];

    const key = event.key.toLowerCase();
    
    if (skillKeys.includes(key)) {
      const index = skillKeys.indexOf(key);
      const skillElement = document.querySelector(`.skill-img[data-index="${index}"].can-use`);
      if (skillElement) {
        skillElement.click();
        document.getElementById('attack-button').click();
      }
    } else if (itemKeys.includes(key)) {
      const index = itemKeys.indexOf(key);
      const itemElement = document.querySelector(`.item-img[data-index="${index}"].can-use`);
      if (itemElement) {
        itemElement.click();
      }
    }
  });
});

// runs every time there is a LiveView update
$(document).on('phx:update', event => {
  initTooltips();

  scrollChat();
});

function scrollChat(){
  const container = $(".inbox-widget");
  container[0] && container.scrollTop(container[0].scrollHeight);
}
