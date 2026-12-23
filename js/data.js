// Exercises, the starting plan and every number the rules use.
// Exercise ids are permanent: saved workouts refer to them, so never rename or reuse one.
const LADDER = Array.from({ length: 16 }, (_, i) => (i + 1) * 2); // 2, 4 ... 32 kg per dumbbell

// load: "pair" = one dumbbell in each hand, "single" = one dumbbell in total, "body" = no weight (saved as 0 kg, start is in reps)
// own: roughly how much of your own body moves along, in kg next to one dumbbell. A squat lifts most of you, a curl only a forearm, so 2 kg
// more is a small step in one and a big step in the other. Rounded down from textbook body segment weights; only used to guess reps.
// start: first-time guess in kg. rest: "long" or "short". then: the harder exercise to go on with after 32 kg.
const EXERCISES = {
  'goblet-squat':     { name: 'Goblet squat', load: 'single', start: 14, own: 50, rest: 'long', then: 'db-squat', cue: 'Hold the dumbbell against your chest. Sit down between your knees.' },
  'db-bench-press':   { name: 'Dumbbell bench press', load: 'pair', start: 12, own: 2, rest: 'long', press: true, then: 'incline-press', cue: 'Shoulder blades back and down. Lower to the sides of your chest.' },
  'one-arm-row':      { name: 'One-arm row', load: 'single', perSide: true, start: 14, own: 2, rest: 'long', cue: 'Flat back, one hand on the bench. Pull your elbow towards your hip.' },
  'romanian-deadlift':{ name: 'Romanian deadlift', load: 'pair', start: 14, own: 12, rest: 'long', then: 'single-leg-rdl', cue: 'Push your hips back, dumbbells close to your legs, back flat.' },
  'lateral-raise':    { name: 'Lateral raise', load: 'pair', start: 4, own: 2, rest: 'short', cue: 'Raise to shoulder height with soft elbows. Lower slowly.' },
  'bulgarian-split-squat': { name: 'Bulgarian split squat', load: 'pair', perSide: true, start: 6, own: 25, rest: 'long', cue: 'Back foot on the bench. Drop straight down, push through the front heel.' },
  'seated-shoulder-press': { name: 'Seated shoulder press', load: 'pair', start: 8, own: 2, rest: 'long', press: true, then: 'standing-press', cue: 'Bench upright, ribs down. Press up without leaning back.' },
  'two-arm-row':      { name: 'Two-arm bent-over row', load: 'pair', start: 12, own: 2, rest: 'long', then: 'one-arm-row', cue: 'Hinge forward with a flat back. Pull both elbows towards your hips.' },
  'db-hip-thrust':    { name: 'Dumbbell hip thrust', load: 'single', start: 18, own: 25, rest: 'long', then: 'single-leg-rdl', cue: 'Upper back on the bench, dumbbell on your hips. Squeeze at the top.' },
  'db-curl':          { name: 'Dumbbell curl', load: 'pair', start: 8, own: 1, rest: 'short', then: 'incline-curl', cue: 'Elbows still by your sides. Lower all the way.' },
  'overhead-triceps': { name: 'Overhead triceps extension', load: 'single', start: 8, own: 2, rest: 'short', press: true, cue: 'Both hands on one dumbbell. Elbows point up, lower behind your head.' },
  // alternatives for swapping
  'db-squat':         { name: 'Dumbbell squat', load: 'pair', start: 10, own: 25, rest: 'long', then: 'bulgarian-split-squat', cue: 'Arms hang by your sides. Sit down and slightly back.' },
  'split-squat':      { name: 'Split squat', load: 'pair', perSide: true, start: 8, own: 25, rest: 'long', then: 'bulgarian-split-squat', cue: 'Long step, drop straight down, back knee just above the floor.' },
  'incline-press':    { name: 'Incline dumbbell press', load: 'pair', start: 10, own: 2, rest: 'long', press: true, cue: 'Bench at about 30 degrees. Press straight up over your upper chest.' },
  'floor-press':      { name: 'Dumbbell floor press', load: 'pair', start: 12, own: 2, rest: 'long', press: true, then: 'db-bench-press', cue: 'Lower until your upper arms touch the floor, pause, press.' },
  'squeeze-press':    { name: 'Squeeze press', load: 'pair', start: 10, own: 2, rest: 'long', press: true, then: 'db-bench-press', cue: 'Press the dumbbells against each other the whole time.' },
  'chest-supported-row': { name: 'Chest-supported row', load: 'pair', start: 10, own: 2, rest: 'long', cue: 'Chest stays on the bench. Pull your elbows towards your hips.' },
  'db-pullover':      { name: 'Dumbbell pullover', load: 'single', start: 12, own: 3, rest: 'long', cue: 'Soft elbows. Lower behind your head until you feel a stretch.' },
  'single-leg-rdl':   { name: 'Single-leg Romanian deadlift', load: 'pair', perSide: true, start: 6, own: 12, rest: 'long', cue: 'Back leg and upper body move together, hips level.' },
  'glute-bridge':     { name: 'Glute bridge', load: 'single', start: 18, own: 20, rest: 'long', then: 'db-hip-thrust', cue: 'Drive through your heels and squeeze at the top.' },
  'standing-press':   { name: 'Standing shoulder press', load: 'pair', start: 8, own: 2, rest: 'long', press: true, then: 'one-arm-press', cue: 'Squeeze your glutes, ribs down, press straight up.' },
  'one-arm-press':    { name: 'One-arm shoulder press', load: 'single', perSide: true, start: 8, own: 2, rest: 'long', press: true, cue: 'Stay upright. Press without leaning to the side.' },
  'seated-lateral-raise': { name: 'Seated lateral raise', load: 'pair', start: 4, own: 2, rest: 'short', cue: 'Sit tall and raise to shoulder height without swinging.' },
  'one-arm-lateral-raise': { name: 'One-arm lateral raise', load: 'single', perSide: true, start: 4, own: 2, rest: 'short', cue: 'Raise to shoulder height, lower slowly.' },
  'hammer-curl':      { name: 'Hammer curl', load: 'pair', start: 8, own: 1, rest: 'short', then: 'incline-curl', cue: 'Palms face each other all the way.' },
  'seated-curl':      { name: 'Seated curl', load: 'pair', start: 8, own: 1, rest: 'short', then: 'incline-curl', cue: 'Sit tall, elbows still by your sides.' },
  'incline-curl':     { name: 'Incline curl', load: 'pair', start: 6, own: 1, rest: 'short', cue: 'Lean back, arms hang straight down, curl without moving your elbows.' },
  'lying-triceps':    { name: 'Lying triceps extension', load: 'pair', start: 6, own: 1, rest: 'short', press: true, cue: 'Upper arms still. Lower beside your ears.' },
  'triceps-kickback': { name: 'Triceps kickback', load: 'single', perSide: true, start: 4, own: 1, rest: 'short', cue: 'Upper arm along your body. Straighten your elbow fully.' },
  'reverse-lunge':    { name: 'Reverse lunge', load: 'pair', perSide: true, start: 6, own: 25, rest: 'long', then: 'bulgarian-split-squat', cue: 'Step back, drop straight down, push through the front foot.' },
  'push-up':          { name: 'Push-up', load: 'body', start: 8, rest: 'long', then: 'db-bench-press', cue: 'One straight line from head to heels. Lower your chest to the floor.' },
  'incline-push-up':  { name: 'Push-up on the bench', load: 'body', start: 10, rest: 'long', then: 'push-up', cue: 'Hands on the bench, body straight. Lower your chest to the edge.' },
  'rear-raise':       { name: 'Bent-over rear raise', load: 'pair', start: 4, own: 2, rest: 'short', cue: 'Flat back. Raise out to the sides, not backwards.' },
  'calf-raise':       { name: 'Calf raise', load: 'pair', start: 14, own: 30, rest: 'short', cue: 'Go all the way up, pause, lower slowly.' },
  'leg-raise':        { name: 'Lying leg raise', load: 'body', start: 8, rest: 'short', cue: 'Lower back stays on the floor. Lower your legs only as far as it does.' },
  'dead-bug':         { name: 'Dead bug', load: 'body', perSide: true, start: 6, rest: 'short', cue: 'Lower back stays on the floor. Opposite arm and leg, slowly.' },
};

// Bench press and lateral raise have 4 sets: nothing else in the week trains the chest and the side of the shoulders (RESEARCH.md).
// "pair" joins two exercises that alternate set by set.
const DEFAULT_PLAN = {
  v: 1,
  workouts: {
    A: { name: 'Workout A', day: 0, items: [
      { ex: 'goblet-squat', sets: 3 }, { ex: 'db-bench-press', sets: 4 }, { ex: 'one-arm-row', sets: 3 },
      { ex: 'romanian-deadlift', sets: 3 }, { ex: 'lateral-raise', sets: 4 } ] },
    B: { name: 'Workout B', day: 3, items: [
      { ex: 'bulgarian-split-squat', sets: 3 }, { ex: 'seated-shoulder-press', sets: 3 }, { ex: 'two-arm-row', sets: 3 },
      { ex: 'db-hip-thrust', sets: 3 }, { ex: 'db-curl', sets: 3, pair: 'arms' }, { ex: 'overhead-triceps', sets: 3, pair: 'arms' } ] },
  },
  order: ['A', 'B'],
};

// Every number the app uses. Settings saves only what was changed.
const DEFAULT_SETTINGS = {
  restLong: 90, restShort: 75, restPair: 20, restShortVersion: 60, sound: 1,
  ceilLight: 20, ceilMid: 15, ceilHeavy: 12, ceilBody: 20, // reps to reach before the next weight: up to 8 kg / 10-14 kg / 16 kg and up / no weight
  guessPct: 85, // first weight for a new exercise, compared with what a similar one suggests
  startReps: 8, floorReps: 8, afterJumpReps: 6, addReps: 1, addRepsEasy: 3,
  leftEasy: 4, leftGood: 2, spareReps: 3, // good reps left that Easy and Good stand for, and how far past the target the last set counts as easy
  comebackDays1: 14, comebackPct1: 10, comebackDays2: 28, comebackPct2: 20,
  comebackExtra: 15, // when rounding down cuts more than the percentage plus this many points, keep the weight and do fewer reps. 100 = always round down
  shortExercises: 3, shortSets: 2, midMinutes: 30, fullMinutes: 45, fewChanges: 1, minSetsToCount: 3,
  sessionsPerWeek: 2, goalSessions: 16, goalWeeks: 8,
  easyWeekFrom: 3, easyWeekTo: 4, easyWeekSets: 2, // weeks 3 and 4 are short on purpose: at most this many sets per exercise
  dropLifts: 3, easierAfterWeeks: 8, easierPauseDays: 14, // when an easier week is suggested, and how long "Not now" lasts
  muscleMin: 2, // fewer hard sets a week than this is pointed out
  spareEvery: 2, spareMax: 2, // full weeks that earn a week off for the streak, and how many can be saved up
  warmFrom: 16, // a cold muscle gets a light set first from this weight
  stuckAfter: 4, stuckPause: 28, // sessions without progress before a change is suggested, and how long "Keep it" lasts
  remind: 1, remindAt: 17 * 60, // reminders in the iPhone app: on or off, and minutes after midnight
  creatine: 0, creatineAt: 9 * 60, // a daily reminder to take creatine, the same way
};

// Days the app never plans: Tuesday and Friday (Monday is 0)
const NEVER = [1, 4];
const WARMUP = {
  full: ['March or jog on the spot, 1 minute', '10 arm circles each way', '10 slow bodyweight squats', '10 hip hinges, hands on hips', '8 push-ups with hands on the bench'],
  mid: ['March or jog on the spot, 1 minute', '10 slow bodyweight squats', '10 hip hinges, hands on hips', '10 arm circles each way'],
  short: ['March or jog on the spot, 1 minute', '10 slow bodyweight squats'],
};
if (typeof module !== 'undefined') module.exports = { LADDER, EXERCISES, DEFAULT_PLAN, DEFAULT_SETTINGS, WARMUP, NEVER };
