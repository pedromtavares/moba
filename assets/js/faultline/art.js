import {clamp} from './ink.js';

// Eye position in percent in each of the four paintings. Negative X means
// the original faces left. Tusk's original sheet orders the poses differently.
export const faces = {
  abaddon: [[46,31], [36,24], [38,22], [49,36]],
  anti_mage: [[50,24], [49,31], [48,17], [31,37]],
  axe: [[53,32], [38,30], [39,28], [52,49]],
  bloodseeker: [[66,24], [42,29], [44,28], [60,57]],
  boss: [[-40,44], [20,46], [-32,34], [-39,49]],
  dazzle: [[51,36], [37,39], [46,25], [65,34]],
  ddoom: [[49,31], [37,26], [33,24], [59,34]],
  dragon_knight: [[46,28], [41,29], [30,18], [34,36]],
  elder_dragon: [[56,27], [46,30], [44,16], [50,36]],
  juggernaut: [[56,30], [47,38], [42,21], [52,45]],
  leshrac: [[52,23], [39,30], [25,25], [63,36]],
  lina: [[48,38], [39,36], [44,31], [54,31]],
  omniknight: [[-46,36], [34,34], [32,30], [-65,29]],
  phantom_assassin: [[51,30], [65,38], [52,24], [48,36]],
  puck: [[58,28], [52,37], [36,26], [39,31]],
  pugna: [[56,34], [30,38], [51,30], [52,40]],
  rubick: [[46,29], [37,30], [36,24], [45,30]],
  sniper: [[46,29], [41,29], [29,19], [47,46]],
  sven: [[68,32], [35,30], [44,23], [50,49]],
  techies: [[46,34], [35,43], [39,31], [37,58]],
  templar_assassin: [[-44,22], [43,26], [31,17], [51,44]],
  terrorblade: [[52,26], [47,35], [37,19], [41,32]],
  tinker: [[53,35], [40,41], [41,26], [54,36]],
  troll_warlord: [[-52,27], [51,33], [52,29], [-47,33]],
  tusk: [[-33,44,1], [-68,32,2], [-62,22,0], [-29,52]],
  weaver: [[58,42], [45,38], [39,32], [46,41]],
  'skins/acolyte_priest': [[46,32], [34,41], [42,25], [45,39]],
  'skins/ancestral_trappings': [[54,34], [41,45], [43,26], [65,42]],
  'skins/battousai': [[62,19], [39,23], [40,15], [58,40]],
  'skins/boreal_champion': [[-47,20], [-39,26], [39,22], [48,31]],
  'skins/creeping_shadow': [[55,27], [53,30], [38,19], [56,44]],
  'skins/dimensional_infestation': [[57,42], [43,49], [51,26], [53,36]],
  'skins/dragon_of_doom': [[55,30], [60,29], [43,20], [44,30]],
  'skins/dragons_ascension': [[50,31], [37,26], [38,24], [39,39]],
  'skins/dread_ascendance': [[53,24], [46,28], [48,18], [53,47]],
  'skins/dwarf_engineer': [[43,20], [41,34], [36,19], [53,37]],
  'skins/eminent_revival': [[52,26], [42,35], [42,19], [49,37]],
  'skins/endless_night': [[52,15], [51,30], [39,14], [54,36]],
  'skins/ethereal_monarch': [[54,36], [53,40], [46,29], [53,48]],
  'skins/extradimensional': [[52,28], [33,35], [38,21], [56,43]],
  'skins/eztzhoks_chosen': [[48,22], [50,28], [34,16], [50,29]],
  'skins/fortified_fabricator': [[62,40], [36,47], [38,32], [50,23]],
  'skins/fury': [[60,29], [32,26], [49,25], [47,33]],
  'skins/glacier_brawler': [[49,22], [39,31], [34,24], [62,36]],
  'skins/goblin_techies': [[-69,41], [32,41], [54,32], [-62,41]],
  'skins/goddess_of_flames': [[48,17], [32,28], [41,22], [46,31]],
  'skins/golden_origins': [[46,14], [41,30], [40,15], [41,35]],
  'skins/hinterland_stalker': [[42,27], [35,29], [37,24], [57,42]],
  'skins/inerrant_eminence': [[48,42], [61,47], [38,32], [-56,39]],
  'skins/inner_abysm': [[50,27], [44,40], [45,22], [56,38]],
  'skins/legacy_of_the_awakened': [[47,22], [32,32], [45,15], [55,41]],
  'skins/linai': [[46,23], [41,30], [50,21], [-44,28]],
  'skins/lord_of_terror': [[47,24], [42,29], [34,27], [-70,25]],
  'skins/manifold_paradox': [[60,31], [35,46], [53,23], [58,36]],
  'skins/marauder': [[48,26], [50,33], [42,21], [-49,37]],
  'skins/nether_lord': [[59,34], [53,41], [40,25], [53,42]],
  'skins/oblivion_headmaster': [[47,23], [34,27], [29,22], [55,31]],
  'skins/paladin': [[56,26], [50,29], [30,21], [64,54]],
  'skins/primeval_predator': [[53,18], [52,26], [37,15], [53,25]],
  'skins/psion_inquisitor': [[48,33], [45,31], [39,26], [56,43]],
  'skins/rambling_fatebender': [[48,33], [35,37], [43,21], [56,40]],
  'skins/reminiscence_of_dreams': [[56,37], [36,46], [44,33], [47,44]],
  'skins/sacred_light': [[61,25], [41,29], [41,18], [48,43]],
  'skins/slayer': [[53,30], [38,36], [39,24], [42,40]],
  'skins/spirethorn_regalia': [[52,26], [44,35], [48,17], [60,29]],
  'skins/stormrage': [[58,26], [56,34], [41,20], [52,39]],
  'skins/stormwrought_arbiter': [[60,30], [46,32], [48,24], [60,43]],
  'skins/swine_sappers': [[47,47], [31,42], [31,37], [43,37]],
  'skins/taurus': [[55,19], [39,29], [43,19], [55,42]],
  'skins/the_timekeeper': [[40,35], [30,39], [38,24], [56,44]],
  'skins/ultimate_berserker': [[62,26], [34,25], [44,20], [44,36]],
  'skins/unleashed_machine': [[53,48], [39,46], [50,27], [57,37]],
  'skins/vespertine_guard': [[48,25], [42,29], [42,15], [48,35]],
  'skins/warchief_of_the_horde': [[48,35], [40,43], [40,25], [76,30]],
  'skins/yurnero': [[44,28], [43,33], [34,18], [63,64]]
};

export const GUARD = 0, STRIKE = 1, RECOIL = 2, GAZE = 3;

export function plate(images, code, pose) {
  const image = images.get(code);
  if (!image) return;
  const clash = code === 'clash';
  const [fx, fy, index = pose] = clash ? [50,45] : faces[code][pose];
  const width = image.naturalWidth / (clash ? 1 : 2);
  const height = image.naturalHeight / 2;
  // Inset the source to exclude compressed pixels across the cuts.
  const pad = 4;
  return {
    image, x: Math.abs(fx) / 100, y: fy / 100, left: fx < 0,
    sx: (clash ? 0 : index % 2 * width) + pad, sy: (clash ? index : Math.floor(index / 2)) * height + pad,
    sw: width - 2 * pad, sh: height - 2 * pad
  };
}

// Place the focal point while covering every pixel of the clipped panel.
// The returned transform is also used to position glints on the actual art.
export function paint(ctx, frame, bounds, focus, scale = 1, left = false) {
  if (!frame) return;
  const [x0,y0,x1,y1] = bounds;
  const {image, sx, sy, sw, sh} = frame;
  const s = Math.max((x1 - x0 + 4) / sw, (y1 - y0 + 4) / sh) * scale;
  const w = sw * s, h = sh * s;
  const flip = left !== frame.left;
  const fx = flip ? 1 - frame.x : frame.x;
  const x = clamp(focus[0] - w * fx, x1 - w + 1, x0 - 1);
  const y = clamp(focus[1] - h * frame.y, y1 - h + 1, y0 - 1);
  ctx.save();
  if (flip) {
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
  } else ctx.translate(x, y);
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, w, h);
  ctx.restore();
  return {x: x + w * fx, y: y + h * frame.y, width: w, height: h,
    originX: flip ? x + w : x, originY: y, spanX: flip ? -w : w};
}
