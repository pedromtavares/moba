# Faultline training art and animation

[formation.js](../assets/js/formation.js) loads the canvas renderer when a training scene enters the viewport. LiveView resolves each turn. The renderer plays the result and keeps the original portraits and controls available if a painting fails to load.

## Paintings and portraits

- Store each hero’s four paintings in a 2 × 2 WebP under [faultline](../assets/static/images/faultline). Reading order is guard, strike, impact and close-up. Use `boss` for Roshan and `elder_dragon` for Dragon Knight’s alternate form.
- [art.js](../assets/js/faultline/art.js) maps poses to eye coordinates in percentages. A negative horizontal coordinate means the source faces left. An optional third value overrides the panel index.
- Keep a PNG portrait and a JPG background for each base avatar in [formation/art](../assets/static/images/formation/art). These use the supplied Dota references in `uploads/resources` and `uploads/backgrounds`. Check distribution rights before publishing.
- Store skins under `faultline/skins/<skin code>.webp` and add matching coordinates to the eye map. Only completed heroes display skins. Training and replays use the base hero. An unmapped skin keeps its uploaded background.

## Combat effects

[CombatScene](../lib/moba_web/v2/components/combat_scene.ex) reports skill triggers and status changes. [sequence.js](../assets/js/faultline/sequence.js) synchronizes the painting, health bars and audio at impact. [effects.js](../assets/js/faultline/effects.js) draws each ability. Keep MP3 files under [assets/faultline](../assets/static/assets/faultline) keyed by code. Rupture plays the weapon hit in both directions.

To see a move, open **Preview** beside a hero’s ultimate, then select a skill. **Close-up** shows the face painting. Fast and Normal preserve the same impact point at different speeds. Instant skips the sequence. Reduced motion shows a still preview.

Run `node --test assets/js/faultline.test.mjs` to check the catalog, portraits, panel bounds, effects and sounds. Use `mix test test/moba_web/v2/combat_scene_test.exs` for server turn events.
