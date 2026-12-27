// The common mistakes the engine can ski, in words. The numbers come from the runs themselves (see coach.ts).
export interface Problem {
  title: string;
  /** What is going wrong. */
  wrong: string;
  /** What it does to the skis. */
  why: string;
  /** The one thing to think about. */
  cue: string;
  /** How to practise it. */
  drill: string;
  /** Things people say when they have it, for finding it from a description. */
  says: string[];
}
export const PROBLEMS: Record<string, Problem> = {
  back_seat: {
    title: 'Sitting back', wrong: 'Your hips drop behind your feet, so the pressure runs to your heels and the tails of the skis.',
    why: 'The tips go light and stop steering. The front of your thighs has to hold your whole body up, and it burns.',
    cue: 'Pull both feet back under your hips and press your shins into the boot tongues.',
    drill: 'On an easy run, lift your toes inside the boots for ten turns. Then add a small pull of both heels backward at every turn change.',
    says: ['thighs are on fire', 'thighs on fire', 'quads are on fire', 'legs are on fire', 'weight skiing switch', 'put my weight', 'skis wash out', 'back seat', 'backseat', 'sit back', 'sitting back', 'lean back', 'leaning back', 'thighs burn', 'quads burn', 'legs burn', 'on my heels', 'fall backward', 'falling back', 'tips lift', 'tips float', 'skis shoot out', 'skis run away'],
  },
  stiff_legs: {
    title: 'Legs too stiff', wrong: 'Your legs stay long and hard, so every bump lifts your whole body.',
    why: 'Your weight goes up and down instead of your knees. You get thrown off the tops and lose the snow just when you need to turn.',
    cue: 'Let the snow push your knees up toward your chest, then press your feet back down into the hollow.',
    drill: 'Cross a mogul field without turning. Keep your head on one level line and let only your knees move.',
    says: ['stiff', 'bounced', 'bounce', 'thrown', 'launched', 'jarring', 'rigid', 'straight legs', 'lose contact', 'popped off', 'rattled'],
  },
  late_absorb: {
    title: 'Absorbing too late', wrong: 'Your knees fold after the bump has already hit you.',
    why: 'The bump kicks you into the air, then you fold while falling and land in the hollow with nothing left to bend.',
    cue: 'Start folding as your tips touch the front of the bump, not when your feet reach the top.',
    drill: 'Ski one bump at a time and say "up" when your tips touch it. Your knees should already be moving on the word.',
    says: ['late', 'absorb late', 'kicked', 'compressed', 'knees hit', 'timing', 'lose speed control', 'air off the bump'],
  },
  no_extend: {
    title: 'Not stretching into the trough', wrong: 'You absorb the bump but stay folded, so your legs never get long again.',
    why: 'With nothing left to fold, the next bump throws you. Your skis hang in the air over the hollow, where they should be slowing you down.',
    cue: 'As soon as your feet pass the top, push the tips down the back side and stand tall in the hollow.',
    drill: 'On a small bump, touch your chest to your knees at the top, then stand fully tall in the hollow. Repeat slowly.',
    says: ['extend', 'extension', 'trough', 'hollow', 'stay low', 'crouched', 'run out of legs', 'no legs left', 'pick up speed in moguls', 'too fast in moguls', 'speed in bumps', 'control speed moguls'],
  },
  leaning_in: {
    title: 'Leaning into the hill', wrong: 'Your whole body tips toward the hill and your weight lands on the inside ski.',
    why: 'The outside ski loses its grip and slides away. On ice you go down on your hip.',
    cue: 'Tip your knees and hips into the turn, and keep your shoulders level over the outside foot.',
    drill: 'Lift the inside ski a few centimetres through the last half of each turn. If you cannot, you are leaning in.',
    says: ['lean in', 'leaning in', 'lean into the hill', 'hugging the hill', 'inside ski', 'outside ski slips', 'slide out', 'skis slip', 'wash out', 'fall inside', 'hip down', 'inside hand down', 'no grip', 'slip on ice', 'edges do not hold', "edges don't hold"],
  },
  upper_body_turn: {
    title: 'Turning with your shoulders', wrong: 'Your chest swings around first and drags the skis after it.',
    why: 'You reach the end of the turn facing across the hill with nothing wound up for the next one, and the tails skid.',
    cue: 'Keep your chest and both hands facing down the hill. Turn your legs under them.',
    drill: 'Hold your poles flat across your hands like a tray, and keep the tray pointing down the hill for ten short turns.',
    says: ['shoulders', 'upper body', 'swing my body', 'rotate my body', 'chest turns', 'arm swings', 'twist', 'face across', 'over rotate', 'throwing my body'],
  },
  rushed_turn: {
    title: 'Throwing the skis sideways', wrong: 'You swing the tails out at the very start of the turn.',
    why: 'You get all the braking in one jolt and none after it. On hard snow the edges chatter and let go.',
    cue: 'Roll both ankles first and wait. Let the skis turn down the hill before you steer them across.',
    drill: 'Count "one, two" while the skis point down the hill before you let them come around.',
    says: ['rush', 'rushing', 'hurry', 'panic turn', 'z turns', 'hop', 'chatter', 'skid', 'jerky', 'swing the tails', 'stem', 'fall line scares me', 'scared of the fall line'],
  },
  unfinished_turn: {
    title: 'Not finishing the turn', wrong: 'You start the next turn while the skis still point mostly down the hill.',
    why: 'Speed is only lost at the end of a turn. Cut that part off and every turn is faster than the last.',
    cue: 'Hold the turn until your skis point across the hill and you feel yourself slow, then go.',
    drill: 'Finish each turn so far across that you nearly stop. Then do a little less each time.',
    says: ['pick up speed', 'going faster and faster', 'speed builds', "can't slow down", 'cannot slow down', 'too much speed', 'out of control', 'accelerate', 'control my speed', 'speed control'],
  },
  late_look: {
    title: 'Looking at your tips', wrong: 'Your eyes are on the snow just ahead of you, so each turn comes as a surprise.',
    why: 'You steer late and off the line, and you have no time to slow down for a tight spot.',
    cue: 'Look at the gap after the next one. Your feet will deal with the one you are in.',
    drill: 'On an easy run, name out loud the spot of your next two turns before you start this one.',
    says: ['late in the gates', 'late at the gate', 'late to the gate', 'almost hit a tree', 'look', 'eyes', 'how far ahead', 'looking down', 'see the trees', 'hit a tree', 'trees come too fast', 'line choice', 'lose the line', 'react late', 'surprised', 'tight trees', 'where to look'],
  },
  too_fast: {
    title: 'Too fast for the spacing', wrong: 'You carry more speed than the bumps or trees leave time for.',
    why: 'Your legs and eyes cannot keep up, so you start missing turns.',
    cue: 'Set your speed in the first three turns, before you need to.',
    drill: 'Stop every six turns. If you cannot stop within one turn, you were too fast.',
    says: ['too fast', 'scary fast', 'overwhelmed', 'everything comes too quick', 'miss turns', 'cannot keep up', "can't keep up", 'need to slow down'],
  },
  over_the_tops: {
    title: 'Skiing over the tops', wrong: 'Your line runs across the crown of every bump.',
    why: 'You climb and drop the full height of each one. That needs far more leg movement than going around.',
    cue: 'Turn on the shoulder of the bump and slide down its far side.',
    drill: 'Pick one row of bumps and ski only the left shoulders. Then ski the same row on the right.',
    says: ['over the top', 'tops', 'line in moguls', 'mogul line', 'zipper line', 'which line', 'where to turn', 'air on every bump'],
  },
  one_ski: {
    title: 'Standing on one ski', wrong: 'Nearly all your weight is on the outside ski, as it would be on firm snow.',
    why: 'In deep snow that ski dives while the other floats up, and the two cross or split.',
    cue: 'Stand on both feet and make them one wide platform.',
    drill: 'Bounce gently on both feet, straight down an easy powder slope, until both skis rise together. Then add turns to the bounce.',
    says: ['one ski sinks', 'ski dives', 'skis cross', 'skis split', 'tips dive', 'sink', 'fall in powder', 'tips cross'],
  },
  too_slow: {
    title: 'Too slow for deep snow', wrong: 'You brake so much that the skis stop floating.',
    why: 'The skis sink and the snow grabs your shins, so every turn takes muscle.',
    cue: 'Let the skis run until they rise, then make round turns no slower than that.',
    drill: 'Go straight for three seconds before the first turn and feel the skis come up.',
    says: ['stuck', 'too slow', 'heavy snow', 'hard work in powder', 'tired in powder', 'cannot turn in powder', "can't turn in powder", 'sinking'],
  },
  wedge: {
    title: 'Skis in a V', wrong: 'Your feet drift wide and the skis point apart, so both inside edges dig in.',
    why: 'The V brakes and pulls each leg its own way. You cannot ride away switch like that.',
    cue: 'Feet under your hips, knees soft and level, and squeeze your inner thighs lightly.',
    drill: 'Slide straight backward on a flat run and make both tracks as narrow and parallel as you can.',
    says: ['wedge', 'pizza', 'snowplow', 'v shape', 'v when switch', 'switch balance', 'skis apart', 'backward', 'riding switch', 'switch turns'],
  },
  weak_pop: {
    title: 'No pop', wrong: 'You ride off the lip without standing up.',
    why: 'You leave with little height, so you have less time in the air than the trick or the landing needs.',
    cue: 'Stay low through the ramp, then stand up tall off the balls of both feet as the lip passes under your boots.',
    drill: 'Hop off a small roller ten times. Aim for the same height every time.',
    says: ['comes up short', 'no pop', 'not enough pop', 'not enough hang time', 'pop', 'no height', 'no air', 'hang time', 'not enough air', 'come up short', 'spring', 'jump higher', 'cannot get around', "can't get around", 'under rotate'],
  },
  early_pop: {
    title: 'Popping too early', wrong: 'Your legs are already straight before you reach the lip.',
    why: 'The push is spent on the ramp. You leave with loose legs and little height, and often tip back.',
    cue: 'Wait. Start to stand when your tips pass the lip, and finish as your heels pass it.',
    drill: 'Say "tips, heels" on the way up, and stand between the two words.',
    says: ['too early', 'pop early', 'jump early', 'mistime', 'timing of the pop', 'jump before the lip'],
  },
  stiff_landing: {
    title: 'Landing with stiff legs', wrong: 'You touch down with straight, locked legs.',
    why: 'Your knees and back take the whole hit in one instant instead of spreading it over the bend of your legs.',
    cue: 'Reach for the snow with nearly straight legs, touch with the whole foot, then sink like a spring.',
    drill: 'Jump off a low step and land without a sound.',
    says: ['hard landing', 'landing hurts', 'land stiff', 'heavy landing', 'knees hurt', 'slam', 'jarring landing', 'bounce on landing'],
  },
  too_slow_in: {
    title: 'Too slow for the jump', wrong: 'You leave the lip with too little speed.',
    why: 'You come down on the flat before the landing slope. That is the hardest place there is to land.',
    cue: 'Start higher and go straight. Do not brake on the run-in.',
    drill: 'Ski past the jump first and watch where others start. Follow someone whose speed is right.',
    says: ['knuckle', 'case', 'land on the flat', 'short', 'speed for jump', 'how fast', 'too slow for the jump', 'not reach the landing'],
  },
  too_fast_in: {
    title: 'Too fast for the jump', wrong: 'You leave the lip with more speed than this jump was shaped for.',
    why: 'You fly past the steep part of the landing and come down where it flattens, from higher up.',
    cue: 'Start lower. If you must slow down, do it early with one round turn, never on the ramp.',
    drill: 'Ride past the side of the jump first to feel the speed. Then start where someone who just landed well started.',
    says: ['overshoot', 'too far', 'land flat', 'too fast for the jump', 'fly past'],
  },
  wide_landing: {
    title: 'Landing wide, in a V', wrong: 'Your feet drift apart in the air and land too wide, with the skis pointing apart.',
    why: 'Both inside edges catch at once. The V slows you with a jerk and you cannot ride away switch.',
    cue: 'Squeeze your knees toward each other in the air and set both skis down flat, hip width, side by side.',
    drill: 'Do small hops on the flat with a glove held between your knees. Then do the same with a 180.',
    says: ['wide', 'feet too wide', 'land wide', 'v on landing', 'skis v', 'legs apart', 'ride away switch', 'cannot ride out', "can't ride out", 'spread'],
  },
  early_shoulders: {
    title: 'Spinning before the pop', wrong: 'Your shoulders start to turn while you are still on the ramp.',
    why: 'The skis twist on the snow, you slip off the edge you push from, and most of the spin is gone before you leave.',
    cue: 'Wind up first, pop straight up, and let the shoulders go only as your feet leave.',
    drill: 'Stand on the flat, jump and turn 180. Try it once turning first and once jumping first, and feel the difference.',
    says: ['over rotate', 'over rotated', 'overspin', 'over spin', 'land sideways', 'comes up short', 'not all the way round', 'off axis', 'spin early', 'prewind', 'pre wind', 'shoulders early', 'under rotate', 'half way round', 'not enough spin', 'carve off the lip', 'spin stops', '360 short', 'cannot finish the 360', "can't finish the 360", 'rotation'],
  },
  arms_out: {
    title: 'Arms stay out in the spin', wrong: 'Your arms are spread while you turn.',
    why: 'A wide body turns slowly, like a skater with open arms. You run out of air before you run out of turn.',
    cue: 'Bring both hands to your belly button as you leave the lip, and open them to stop the turn.',
    drill: 'Sit on a swivel chair and spin with your arms out, then pull them in.',
    says: ['arms', 'slow spin', 'arms out', 'windmill', 'flapping'],
  },
  box_edge: {
    title: 'On your edges on the box', wrong: 'Your ankles roll and one row of edges bites the box.',
    why: 'An edge on plastic does not grip, it catches or shoots out. That is how most box falls happen.',
    cue: 'Stand on flat feet with both knees straight over the boots. Feel the whole base touch.',
    drill: 'Sideslip on the flattest part of a green run, with no edge at all.',
    says: ['fall off the box', 'fall on a box', 'edge catches', 'caught an edge', 'catch an edge', 'slip out on the box', 'skis shoot out', 'edge on box', 'fall on the box', 'slide off'],
  },
  box_lean_back: {
    title: 'Leaning away on the box', wrong: 'You lean back uphill, away from where you are sliding.',
    why: 'Your feet slide out ahead of you, because the box gives you nothing to hold on to.',
    cue: 'Keep your shoulders over the downhill foot and look at the far end of the box.',
    drill: 'Lay a pole across the snow, slide over it sideways and keep your chest above it.',
    says: ['land on my back', 'fall on my back', 'lean back on the box', 'feet slide out', 'fall back', 'scared of the box', 'land on my back', 'land on my hip'],
  },
  box_half_turn: {
    title: 'Not turning all the way sideways', wrong: 'You reach the box and turn only halfway, so the skis run off along it.',
    why: 'At an angle the skis steer themselves off the side. On a thin box there is no room for that.',
    cue: 'Turn your legs until the skis are square across before you land on it. Look at the end of the box, not at your feet.',
    drill: 'On the snow, hop and turn your legs 90 degrees while your chest keeps facing down the hill. Do ten in a row.',
    says: ['box straight', 'go straight', 'only half', 'not sideways', 'thin box', '50-50', 'slide sideways', 'turn on the box', 'boardslide', 'narrow box'],
  },
};
