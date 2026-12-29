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

[CombatScene](../lib/moba_web/v2/components/combat_scene.ex) sends the resolved action, later skill triggers and item activations with the caster’s side. [sequence.js](../assets/js/faultline/sequence.js) aligns them to the same impact as the health bars and audio. Active items wind up before contact. Passive effects, including defensive gear, play only on a recorded trigger. A forged slot can produce two activations. Multiple effect keys from the same item and owner produce one animation. Stat bonuses alone never fire an item.

[duel.js](../assets/js/faultline/duel.js) draws the illustrated backplate when the state or canvas size changes. [webgl.js](../assets/js/faultline/webgl.js) renders the moving geometry in a separate WebGL 2 canvas for training, duels, skill previews and the battle book. [reel.js](../assets/js/faultline/reel.js) samples Blender keyframes and deterministic debris at any time, including when exporting a still. [metal.js](../assets/js/faultline/metal.js) handles dynamic lighting, the volume pass for smoke and fire, and bloom. The landing, draft and training scenes keep their ink motion outside combat.

Click the ultimate artwork in team creation or **Preview** in solo creation, then select a skill. Normal and Fast preserve the impact point at different speeds. Instant skips the sequence. Reduced motion shows a still preview. If WebGL 2 or the reel is unavailable, the portraits, turn results, controls and log remain usable.

### Rebuilding the reel

The game ships [duel.fxb](../assets/static/assets/combat/duel.fxb). Webpack copies it with the other static assets. After the training portraits load, the browser preloads the reel at low priority unless reduced motion or data saver is enabled. Combat, previews and replays share the decoded geometry. Building or deploying the game only needs the exported file.

Run this from the repository root with Blender 5.3. The optional final argument saves an editable copy with one collection and timeline marker per clip.

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python assets/blender/build.py -- --blend /tmp/Combat.blend
```

On macOS the Blender executable is typically `/Applications/Blender.app/Contents/MacOS/Blender`. [build.py](../assets/blender/build.py) generates the file from the Python sources each time. Keep lasting changes in those sources and commit the rebuilt `.fxb` alongside them. The Workbench scene shows poses and materials. Use the game to review final lighting and emitters.

- Author props in [models.py](../assets/blender/models.py), with Y up and the camera on positive Z. The exporter shares indexed mesh data and packs surface normals, material and ambient occlusion with each vertex.
- Author moves in [spells.py](../assets/blender/spells.py) and [items.py](../assets/blender/items.py). A clip’s base name matches its catalog code. A suffix selects a specific phase such as `_charge`, `_plant`, `_release` or `_pulse`.
- Use frames −50 to +50, with 0 at contact. In the generated timeline the first contact is frame 51 and each subsequent clip starts 110 frames later. Use `a` for the actor, `t` for the target, `w` for stage travel and `b` for a beam that spans the two sides. The renderer mirrors the cast and fits it to the viewport.
- Check both directions, an active item and a reacting item, a blocked strike, a delayed detonation and a printed frame. Every entry in the skill and item catalog should have a distinct clip.

### Movement references

The choreography uses original geometry. Valve’s descriptions informed the motion, for example the successive cuts of [Omnislash](https://www.dota2.com/hero/juggernaut), the upward blow of [Walrus Punch](https://www.dota2.com/hero/tusk), the energy tether in [Dream Coil](https://www.dota2.com/hero/puck) and the return path in [Time Lapse](https://www.dota2.com/hero/weaver). The local turn engine determines when a strike connects. Older skills such as [Remote Mines](https://www.dota2.com/techies) use the rules in this game.

## Sound mixer

Open **Admin → Mixer** at `/admin/mixer`. Click a portrait to play from the start or click inside the waveform to hear a specific moment. Drag a fader or enter a gain in 0.1 dB steps. The gold outline shows the saved level. All rows share the same scale with dashed marks at −12 dBFS. Peak and RMS include the game master gain and are measured before the limiter. Red marks show samples at or above 0 dBFS.

Edits stay local until **Save for the game**. Players receive the saved mix on their next full page load. **Discard changes** returns to the saved mix. Resetting a row to 0 dB restores the original level after saving.

Keep MP3 files under [assets/faultline](../assets/static/assets/faultline) keyed by code. [SoundMix](../lib/moba/sound_mix.ex) groups the recordings, and [mix.js](../assets/js/faultline/mix.js) defines the playback levels, pitches and timing for both the game and mixer. Variations share a fader. Rupture has its own gain and plays two staggered hits from the selected weapon.

## Reading a fight

Each side keeps its latest action visible. **Details** opens the turn history. **Step by step** holds the next automatic action until the player chooses **Next action**. [reader.js](../assets/js/faultline/reader.js) gates the existing playback acknowledgement. [book.js](../assets/js/faultline/book.js) uses a separate canvas to replay or export a page from the battle log without advancing the fight.

Run `node --test assets/js/faultline.test.mjs assets/js/combat_stage.test.mjs assets/js/mixer_levels.test.mjs` to check the catalog, portraits, panel bounds, effects and sounds. Use `mix test test/moba_web/v2/combat_scene_test.exs test/moba_web/controllers/admin/mixer_controller_test.exs` for server turn events and mixer access and persistence.
