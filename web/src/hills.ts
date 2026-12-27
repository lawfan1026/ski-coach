// Ready-made slopes, the things you can learn on them, and the settings that change a slope.
import type { Goal, Num } from './engine';
import type { Weather } from './scene/world';

export interface Topic {
  id: string; name: string; hill: string; goal: Goal;
  /** What doing it well looks like. */
  aim: string;
  /** Mistakes to offer first. */
  first: string[];
}
const goal = (skill: Goal['skill'], more: Partial<Goal> = {}): Goal => ({ skill, pace: 0.4, spin: 0, boxTurn: 0, switchStance: false, ...more });
export const TOPICS: Topic[] = [
  { id: 'moguls', name: 'Moguls', hill: 'moguls', goal: goal('moguls'), aim: 'Your head travels on a level line. Your knees swallow each bump, and your legs stretch to fill each hollow.', first: ['no_extend', 'stiff_legs', 'late_absorb', 'back_seat', 'too_fast', 'over_the_tops'] },
  { id: 'steeps', name: 'Steep and icy', hill: 'boomer', goal: goal('short', { pace: 0.3 }), aim: 'Short, finished turns. Your chest faces down the hill and the outside foot holds the edge.', first: ['leaning_in', 'back_seat', 'unfinished_turn', 'rushed_turn', 'upper_body_turn'] },
  { id: 'short', name: 'Short turns', hill: 'kaleidoscope', goal: goal('short'), aim: 'Even, round turns at one steady speed, with the legs turning under a quiet body.', first: ['upper_body_turn', 'unfinished_turn', 'back_seat', 'rushed_turn', 'stiff_legs'] },
  { id: 'carve', name: 'Carving', hill: 'groomer', goal: goal('carve'), aim: 'Both skis cut two thin lines. The edge does the turning, so nothing slides.', first: ['leaning_in', 'back_seat', 'rushed_turn', 'upper_body_turn'] },
  { id: 'trees', name: 'Tree runs', hill: 'glade', goal: goal('trees'), aim: 'Slow enough to stop in one turn, with your eyes on the gaps two turns ahead.', first: ['late_look', 'too_fast', 'unfinished_turn', 'back_seat', 'rushed_turn'] },
  { id: 'powder', name: 'Powder and crud', hill: 'powder', goal: goal('powder', { pace: 0.5 }), aim: 'Both feet carry you as one platform, and the skis rise and sink in a slow bounce.', first: ['one_ski', 'back_seat', 'too_slow', 'upper_body_turn'] },
  { id: 'dips', name: 'Rollers and dips', hill: 'rollers', goal: goal('short', { pace: 0.4 }), aim: 'Your legs shorten over each roll and lengthen into each dip, so the skis never leave the snow.', first: ['stiff_legs', 'back_seat', 'upper_body_turn', 'late_look'] },
  { id: 'switch', name: 'Skiing switch', hill: 'green', goal: goal('switch', { switchStance: true }), aim: 'Weight in the middle of both feet, knees soft, looking over the shoulder on the inside of the turn.', first: ['back_seat', 'wedge'] },
  { id: 'jump', name: 'Jumps', hill: 'jump', goal: goal('jump', { pace: 0.5 }), aim: 'Enough speed to reach the landing slope, a tall pop at the lip, and both skis down together.', first: ['weak_pop', 'early_pop', 'too_slow_in', 'too_fast_in', 'back_seat', 'stiff_landing', 'wide_landing'] },
  { id: 'spin180', name: '180', hill: 'jump', goal: goal('spin', { spin: -180, pace: 0.5 }), aim: 'Pop first, turn second. Land with the skis side by side and ride away switch.', first: ['wide_landing', 'weak_pop', 'early_shoulders', 'early_pop', 'stiff_landing'] },
  { id: 'spin360', name: '360', hill: 'jump', goal: goal('spin', { spin: -360, pace: 0.6 }), aim: 'The same pop as a straight jump, with a stronger wind-up and a tight body. See the landing by three quarters round.', first: ['early_shoulders', 'weak_pop', 'arms_out', 'early_pop', 'too_slow_in', 'wide_landing'] },
  { id: 'box', name: 'Boxes', hill: 'box', goal: goal('box', { boxTurn: -90, pace: 0.4 }), aim: 'Skis square across, flat bases, and your body right over your feet.', first: ['box_half_turn', 'box_edge', 'box_lean_back'] },
  { id: 'gates', name: 'Slalom gates', hill: 'slalom', goal: goal('gates', { pace: 0.5 }), aim: 'Finish most of the turn above the gate, so you pass it already heading for the next one.', first: ['late_look', 'leaning_in', 'rushed_turn', 'back_seat', 'upper_body_turn'] },
];

export interface Place { id: string; name: string; about: string; level: 'green' | 'blue' | 'black' | 'double' | 'park'; spec: Num; run?: [string, string]; weather?: Weather }
const JUMP: Num = { width: 24, length: 110, cell: 0.15, pitch: 16, pitch2: 12, jump: 1, hardness: 0.6 };
const BOX: Num = { width: 20, length: 75, cell: 0.15, pitch: 13, pitch2: 11, box: 1, hardness: 0.55 };
export const PLACES: Place[] = [
  { id: 'kaleidoscope', name: 'Kaleidoscope', about: 'Whistler. Steep, firm, a little chopped up.', level: 'black', run: ['whistler', 'Kaleidoscope'], spec: { hardness: 0.6, crud: 0.18, roughness: 0.02 } },
  { id: 'boomer', name: 'Boomer Bowl', about: 'Whistler. Steeper and scraped hard.', level: 'black', run: ['whistler', 'Boomer Bowl'], spec: { hardness: 0.88, crud: 0.05, roughness: 0.012 } },
  { id: 'moguls', name: 'Mogul field', about: '24 degrees, knee-high bumps.', level: 'black', spec: { width: 40, length: 130, pitch: 24, pitch2: 22, mogulHeight: 0.5, mogulSpacing: 3.7, hardness: 0.55 } },
  { id: 'bigmoguls', name: 'Steep big moguls', about: '30 degrees, waist-high bumps.', level: 'double', spec: { width: 40, length: 120, pitch: 30, pitch2: 28, mogulHeight: 0.8, mogulSpacing: 4.2, mogulIrregular: 0.5, hardness: 0.6 } },
  { id: 'ice', name: 'Icy steep', about: '34 degrees of blue ice.', level: 'double', spec: { width: 46, length: 140, pitch: 34, pitch2: 30, hardness: 0.97, roughness: 0.01 } },
  { id: 'glade', name: 'Tight trees', about: '25 degrees, gaps of about five metres.', level: 'double', spec: { width: 48, length: 130, pitch: 25, pitch2: 23, treeSpacing: 6, treeCorridor: 0, powder: 0.12, hardness: 0.35, roughness: 0.05 } },
  { id: 'powder', name: 'Powder bowl', about: '28 degrees, thirty centimetres of new snow.', level: 'black', spec: { width: 56, length: 150, pitch: 28, pitch2: 24, powder: 0.3, hardness: 0.3, roughness: 0.03 } },
  { id: 'crud', name: 'Chopped powder', about: '26 degrees, heavy and cut up.', level: 'black', spec: { width: 50, length: 150, pitch: 26, pitch2: 22, powder: 0.12, crud: 0.8, hardness: 0.4, wet: 0.35, roughness: 0.06 } },
  { id: 'groomer', name: 'Groomed blue', about: '15 degrees of fresh corduroy.', level: 'blue', spec: { width: 50, length: 190, pitch: 15, pitch2: 14, hardness: 0.55 } },
  { id: 'rollers', name: 'Rollers', about: '16 degrees with waves of snow.', level: 'blue', spec: { width: 40, length: 160, pitch: 16, pitch2: 15, rollerHeight: 0.9, rollerLength: 15, hardness: 0.5 } },
  { id: 'green', name: 'Easy green', about: '9 degrees and smooth.', level: 'green', spec: { width: 44, length: 140, pitch: 9, pitch2: 9, hardness: 0.5 } },
  { id: 'smalljump', name: 'Small jump', about: 'A four metre table.', level: 'park', spec: { ...JUMP, jumpY: 38, jumpTakeoff: 14, jumpLip: 0.8, jumpTable: 4, jumpLanding: 25 } },
  { id: 'jump', name: 'Medium jump', about: 'A seven metre table.', level: 'park', spec: { ...JUMP, jumpY: 42, jumpTakeoff: 18, jumpLip: 1.3, jumpTable: 7, jumpLanding: 28 } },
  { id: 'box', name: 'Wide box', about: 'Six metres long, sixty centimetres wide.', level: 'park', spec: { ...BOX, boxY: 30, boxLength: 6, boxWidth: 0.6 } },
  { id: 'thinbox', name: 'Thin box', about: 'Six metres long, thirty centimetres wide.', level: 'park', spec: { ...BOX, boxY: 30, boxLength: 6, boxWidth: 0.3 } },
  { id: 'slalom', name: 'Slalom course', about: '18 degrees, short-pole spacing.', level: 'blue', spec: { width: 40, length: 150, pitch: 18, pitch2: 16, gates: 1, gateSpacing: 9, gateOffset: 2.2, hardness: 0.7 } },
];

/** The best thing to practise on a hill, going by its shape. */
export function topicFor(spec: Num): string {
  if (spec.jump) return 'jump'; if (spec.box) return 'box'; if (spec.gates) return 'gates'; if (spec.mogulHeight > 0.2) return 'moguls'; if (spec.treeSpacing) return 'trees'; if (spec.powder > 0.15 || spec.crud > 0.6) return 'powder';
  if (spec.rollerHeight > 0.4) return 'dips'; if (spec.pitch > 27 || (spec.pitch > 22 && spec.hardness > 0.8)) return 'steeps'; if (spec.pitch < 10) return 'switch'; return spec.pitch > 18 ? 'short' : 'carve';
}

export interface Slider { key: string; name: string; min: number; max: number; step: number; show: (v: number) => string; when?: (s: Num) => boolean }
const deg = (v: number) => `${v.toFixed(0)}°`, cm = (v: number) => `${Math.round(v * 100)} cm`, m = (v: number) => `${v.toFixed(1)} m`;
const word = (list: string[]) => (v: number) => list[Math.min(list.length - 1, Math.floor(v * list.length))];
export const SLIDERS: { title: string; items: Slider[] }[] = [
  { title: 'Shape', items: [
    { key: 'pitch', name: 'Steepness', min: 4, max: 42, step: 1, show: deg }, { key: 'pitch2', name: 'Steepness at the bottom', min: 2, max: 42, step: 1, show: deg }, { key: 'sideTilt', name: 'Tilt to the side', min: -10, max: 10, step: 1, show: (v) => (v === 0 ? 'none' : `${Math.abs(v)}° ${v > 0 ? 'right' : 'left'}`) },
  ] },
  { title: 'Bumps', items: [
    { key: 'mogulHeight', name: 'Mogul height', min: 0, max: 1.2, step: 0.05, show: (v) => (v ? cm(v) : 'none') }, { key: 'mogulSpacing', name: 'Mogul spacing', min: 2.6, max: 6, step: 0.1, show: m, when: (s) => s.mogulHeight > 0 }, { key: 'mogulIrregular', name: 'Unevenness', min: 0, max: 1, step: 0.05, show: word(['regular', 'a little', 'uneven', 'messy']), when: (s) => s.mogulHeight > 0 },
    { key: 'rollerHeight', name: 'Rollers', min: 0, max: 2, step: 0.1, show: (v) => (v ? m(v) : 'none') }, { key: 'rollerLength', name: 'Roller length', min: 8, max: 30, step: 1, show: m, when: (s) => s.rollerHeight > 0 }, { key: 'roughness', name: 'Choppiness', min: 0, max: 0.15, step: 0.005, show: (v) => (v ? cm(v) : 'smooth') },
  ] },
  { title: 'Snow', items: [
    { key: 'hardness', name: 'Hardness', min: 0.1, max: 1, step: 0.02, show: (v) => (v > 0.93 ? 'blue ice' : v > 0.8 ? 'icy' : v > 0.65 ? 'firm' : v > 0.45 ? 'packed' : v > 0.25 ? 'soft' : 'very soft') }, { key: 'powder', name: 'New snow', min: 0, max: 0.6, step: 0.02, show: (v) => (v ? cm(v) : 'none') },
    { key: 'crud', name: 'Cut up', min: 0, max: 1, step: 0.05, show: word(['untouched', 'a little', 'tracked', 'heavy crud']) }, { key: 'wet', name: 'Wetness', min: 0, max: 1, step: 0.05, show: word(['cold and dry', 'damp', 'wet', 'slush']) },
  ] },
  { title: 'Trees', items: [{ key: 'treeSpacing', name: 'Tree spacing', min: 0, max: 14, step: 0.5, show: (v) => (v < 3 ? 'no trees' : m(v)) }, { key: 'treeCorridor', name: 'Cleared run', min: 0, max: 12, step: 0.5, show: (v) => (v ? `${(v * 2).toFixed(0)} m wide` : 'none'), when: (s) => s.treeSpacing >= 3 }] },
  { title: 'Jump', items: [
    { key: 'jump', name: 'Jump', min: 0, max: 1, step: 1, show: (v) => (v ? 'on' : 'off') }, { key: 'jumpLip', name: 'Lip height', min: 0.4, max: 2.2, step: 0.1, show: m, when: (s) => !!s.jump }, { key: 'jumpTakeoff', name: 'Lip angle', min: 5, max: 28, step: 1, show: deg, when: (s) => !!s.jump },
    { key: 'jumpTable', name: 'Table length', min: 0, max: 12, step: 0.5, show: m, when: (s) => !!s.jump }, { key: 'jumpLanding', name: 'Landing steepness', min: 14, max: 34, step: 1, show: deg, when: (s) => !!s.jump },
  ] },
  { title: 'Box', items: [
    { key: 'box', name: 'Box', min: 0, max: 1, step: 1, show: (v) => (v ? 'on' : 'off') }, { key: 'boxWidth', name: 'Box width', min: 0.2, max: 1, step: 0.05, show: cm, when: (s) => !!s.box }, { key: 'boxLength', name: 'Box length', min: 3, max: 12, step: 0.5, show: m, when: (s) => !!s.box }, { key: 'boxHop', name: 'Step up', min: 0, max: 0.4, step: 0.02, show: cm, when: (s) => !!s.box }, { key: 'boxPitch', name: 'Box slope', min: 0, max: 16, step: 1, show: deg, when: (s) => !!s.box },
  ] },
  { title: 'Gates', items: [{ key: 'gates', name: 'Gates', min: 0, max: 1, step: 1, show: (v) => (v ? 'on' : 'off') }, { key: 'gateSpacing', name: 'Gate spacing', min: 6, max: 26, step: 0.5, show: m, when: (s) => !!s.gates }, { key: 'gateOffset', name: 'Side to side', min: 0.5, max: 8, step: 0.1, show: m, when: (s) => !!s.gates }] },
];
