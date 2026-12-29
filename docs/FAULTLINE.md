# Faultline training art and animation

[formation.js](../assets/js/formation.js) loads the canvas renderer when a training scene enters the viewport. LiveView resolves each turn. The renderer plays the result and keeps the original portraits and controls available if a painting fails to load.

## Paintings and portraits

- Store each hero’s four paintings in a 2 × 2 WebP under [faultline](../assets/static/images/faultline). Reading order is guard, strike, impact and close-up. Use `boss` for Roshan and `elder_dragon` for Dragon Knight’s alternate form.
- [art.js](../assets/js/faultline/art.js) maps poses to eye coordinates in percentages. A negative horizontal coordinate means the source faces left. An optional third value overrides the panel index.
- [depth.js](../assets/js/faultline/depth.js) traces foreground details on the original 768 × 512 panels. [presence.js](../assets/js/faultline/presence.js) anchors light and particles to each painting. Check both orientations when replacing art.
- The league panoramas run from `bronze.webp` through `diamond.webp`, followed by `caldera.webp` for Roshan. Scenery stays silent.
- Keep a PNG portrait and a JPG background for each base avatar in [formation/art](../assets/static/images/formation/art). These use the supplied Dota references in `uploads/resources` and `uploads/backgrounds`. Check distribution rights before publishing.
- Store skins under `faultline/skins/<skin code>.webp` and add matching coordinates to the eye map. Only completed heroes display skins. Training and replays use the base hero. An unmapped skin keeps its uploaded background.

## Combat effects

[CombatScene](../lib/moba_web/v2/components/combat_scene.ex) reports skill triggers and status changes. [sequence.js](../assets/js/faultline/sequence.js) synchronizes the painting, health bars and audio at impact. [effects.js](../assets/js/faultline/effects.js) draws each ability with the tapered marks, broken arcs and halftone bursts in [strokes.js](../assets/js/faultline/strokes.js). Use the track clock and a fixed seed for each stroke so the same moment looks identical in combat, replays and printed panels.

[direction.js](../assets/js/faultline/direction.js) classifies recorded hits and guards. [cinema.js](../assets/js/faultline/cinema.js) draws impact effects. [imprints.js](../assets/js/faultline/imprints.js) draws battle marks, wounds and status effects. Sound cues play once per action and share the training mute setting.

To preview a move, click the ultimate artwork in team creation or **Preview** in solo creation, then select a skill. Fast and Normal preserve the same impact point at different speeds. Instant skips the sequence. Reduced motion shows a still preview.

## Sound mixer

Open **Admin → Mixer** at `/admin/mixer`. Click a portrait to play from the start or click inside the waveform to hear a specific moment. Drag a fader or enter a gain in 0.1 dB steps. The gold outline shows the saved level. All rows share the same scale with dashed marks at −12 dBFS. Peak and RMS include the game master gain and are measured before the limiter. Red marks show samples at or above 0 dBFS.

Edits stay local until **Save for the game**. Players receive the saved mix on their next full page load. **Discard changes** returns to the saved mix. Resetting a row to 0 dB restores the original level after saving.

Keep MP3 files under [assets/faultline](../assets/static/assets/faultline) keyed by code. [SoundMix](../lib/moba/sound_mix.ex) groups the recordings, and [mix.js](../assets/js/faultline/mix.js) defines the playback levels, pitches and timing for both the game and mixer. Variations share a fader. Rupture has its own gain and plays two staggered hits from the selected weapon.

## Reading a fight

Each side keeps its latest action visible. **Details** opens the turn history. **Step by step** holds the next automatic action until the player chooses **Next action**. [reader.js](../assets/js/faultline/reader.js) gates the existing playback acknowledgement. [book.js](../assets/js/faultline/book.js) uses a separate canvas to replay or export a page from the battle log without advancing the fight.

Run `node --test assets/js/faultline.test.mjs assets/js/combat_stage.test.mjs assets/js/mixer_levels.test.mjs` to check the catalog, portraits, panel bounds, effects and sounds. Use `mix test test/moba_web/v2/combat_scene_test.exs test/moba_web/controllers/admin/mixer_controller_test.exs` for server turn events and mixer access and persistence.
