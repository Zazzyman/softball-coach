// Everything the coach can notice. Each check compares one measurement with the
// goal: "low" is what it means to be under the goal, "high" over it, and null
// where that direction is no fault. tol is how far off still counts as a match;
// it sits above the wobble that body tracking shows between two like swings.
//
// flat: true marks numbers read off the picture, which only compare fairly when
// both clips are filmed from about the same angle. timing: true marks times in
// milliseconds. fine: true marks ones the faster, rougher tracking cannot judge.

// say() turns a raw number into [big text, small text] a player can picture.
const n = (v) => Math.round(Math.abs(v));
const SAY = {
  size: (v) => [`${n(v)}%`, 'of your height'],
  overShoulders: (v) => [`${n(v)}%`, `of your height ${v >= 0 ? 'above' : 'below'} your shoulders`],
  underShoulders: (v) => SAY.overShoulders(-v),
  behind: (v) => [`${n(v)}%`, `of your height ${v >= 0 ? 'behind' : 'in front of'} your chest`],
  weight: (v) => [`${n(Math.min(100, Math.max(0, v)))}%`, 'of the way to your front foot'],
  bend: (v) => [`${n(v)}°`, 'of bend'],
  knee: (v) => [`${n(180 - v)}°`, 'of bend in the knee'],
  elbow: (v) => [`${n(180 - v)}°`, 'of bend in the elbow'],
  opened: (v) => [`${n(v)}°`, v >= 0 ? 'open' : 'turned in'],
  open: (v) => [`${n(v)}°`, 'open'],
  backLow: (v) => [`${n(v)}°`, `back shoulder ${v >= 0 ? 'lower' : 'higher'}`],
  armLow: (v) => [`${n(v)}°`, `throwing shoulder ${v >= 0 ? 'lower' : 'higher'}`],
  lean: (v) => [`${n(v)}°`, v >= 0 ? 'leaning forward' : 'leaning back'],
  drift: (v) => [`${n(v)}%`, `of your height, moving ${v >= 0 ? 'forward' : 'back'}`],
  ms: (v) => [(v / 1000).toFixed(2), 'seconds'],
  batUp: (v) => [`${n(v)}°`, 'up from flat, where 90° is straight up'],
  slope: (v) => [`${n(v)}°`, v >= 0 ? 'upward' : 'downward'],
  inFront: (v) => [`${n(v)}%`, `of your height ${v >= 0 ? 'in front of' : 'behind'} your front foot`],
  // 12 is straight up and 3 points at the catcher.
  clock: (v) => {
    const half = Math.round((((6 - v / 30) % 12) + 12) % 12 * 2) / 2;
    const hour = Math.floor(half) || 12;
    return [`${hour}:${half % 1 ? '30' : '00'}`, 'on a clock, with 3 toward the catcher'];
  },
};


export const HITTING = [
  {
    id: 'stanceWidth', label: 'Stance width', phase: 'stance', say: SAY.size, tol: 5, weight: 0.8, flat: true, joints: ['ankleL', 'ankleR'],
    good: 'Good width in your stance',
    low: { title: 'Feet too close together', cue: 'Widen your stance.', why: 'A narrow base makes it easy to lunge and hard to hold your posture as you turn.', fix: 'Set your feet a little wider than your shoulders and feel your weight on the inside of both feet.' },
    high: { title: 'Feet too wide', cue: 'Bring your feet in a little.', why: 'When you start spread out, there is no room to stride and your hips get stuck.', fix: 'Start with your feet just outside your shoulders. You should be able to lift your front foot without swaying back.' },
  },
  {
    id: 'stanceKnees', label: 'Knee bend', phase: 'stance', say: SAY.bend, tol: 11, weight: 0.7, joints: ['kneeL', 'kneeR'],
    good: 'Good bend in your knees',
    low: { title: 'Legs too straight', cue: 'Bend your knees more.', why: 'Stiff legs take away the push from the ground that starts your swing.', fix: 'Sink a couple of inches, as if you were ready to field a grounder, then lift your chest.' },
    high: { title: 'Sitting too low', cue: 'Stand a little taller.', why: 'From a deep crouch you have to rise during the swing, which moves your eyes.', fix: 'Stand up until your knees are only softly bent and stay at that height all the way through.' },
  },
  {
    id: 'stanceHands', label: 'Hand height', phase: 'stance', say: SAY.overShoulders, tol: 5, weight: 0.9, flat: true, joints: ['wristL', 'wristR'],
    good: 'Your hands started in a good spot',
    low: { title: 'Hands starting too low', cue: 'Hands up, by your back shoulder.', why: 'From low hands the bat has to loop up before it can come down to the ball.', fix: 'Rest the bat on your back shoulder, lift it straight up a few inches, and start from there.' },
    high: { title: 'Hands starting too high', cue: 'Bring your hands down a little.', why: 'High hands give the bat further to go, so you are late.', fix: 'Set your hands at the height of your back shoulder, about a fist away from it.' },
  },
  {
    id: 'stanceWeight', label: 'Balance in your stance', phase: 'stance', say: SAY.weight, tol: 12, weight: 0.6, flat: true, joints: ['hipL', 'hipR'],
    good: 'Good balance in your stance',
    low: { title: 'Leaning on your back foot', cue: 'Even out your weight.', why: 'Starting too far back makes the move to the ball long and hard to time.', fix: 'Rock from foot to foot, then stop in the middle before each swing.' },
    high: { title: 'Leaning on your front foot', cue: 'Get some weight back.', why: 'With your weight already forward there is nothing left to drive into the ball.', fix: 'Before each swing, press lightly into the inside of your back foot.' },
  },
  {
    id: 'stride', label: 'Stride', phase: 'plant', say: SAY.size, tol: 6, weight: 1, flat: true, joints: ['ankleL', 'ankleR'],
    good: 'Good stride length',
    low: { title: 'Stride shorter than your goal', cue: 'A little more stride.', why: 'Without a small move forward you swing with your arms only.', fix: 'Lay a bat on the ground where your front foot should land, and touch down just behind it on dry swings.' },
    high: { title: 'Over-striding', cue: 'Shorter stride.', why: 'A long stride drops your head and pulls you out over your front foot.', fix: 'Put a ball or glove just past where your front foot should land. Swing without kicking it.' },
  },
  {
    id: 'plantWeight', label: 'Staying back', phase: 'plant', say: SAY.weight, tol: 12, weight: 1.1, flat: true, joints: ['hipL', 'hipR'],
    good: 'You stayed back nicely',
    low: { title: 'Hanging on your back leg', cue: 'Move into your front side.', why: 'If your hips stay behind, your power stays there too.', fix: 'Walk-up swings: step behind with your back foot, step with your front foot, then swing.' },
    high: { title: 'Lunging at the ball', cue: "You're lunging. Stay back.", why: 'When your body goes with the stride, your hands lose their room and off-speed pitches fool you.', fix: 'Stride and stop: land softly, freeze for two counts with your weight still centered, then swing.' },
  },
  {
    id: 'handsBack', label: 'Hands stay back', phase: 'plant', say: SAY.behind, tol: 5, weight: 1, flat: true, joints: ['wristL', 'wristR'],
    good: 'Your hands stayed back',
    low: { title: 'Hands drifting forward', cue: 'Keep your hands back as you stride.', why: 'Your hands should stay behind while your foot goes forward. That stretch is where bat speed comes from.', fix: 'Stride with a partner lightly holding the end of your bat, or hook a band behind you. Feel the stretch, then swing.' },
    high: { title: 'Reaching too far back', cue: "Don't reach back so far.", why: 'A locked front arm makes the swing long and slow to start.', fix: 'Load by turning your front shoulder in slightly, not by pushing your hands away. Keep a soft front elbow.' },
  },
  {
    id: 'shoulderOpenEarly', label: 'Front shoulder closed', phase: 'plant', say: SAY.opened, tol: 15, weight: 1.4, joints: ['shoulderL', 'shoulderR'],
    good: 'Your front shoulder stayed closed',
    low: { title: 'Shoulders closed too long', cue: 'Let your shoulders turn through.', why: 'If your shoulders lag too far behind, the bat arrives late.', fix: 'Take slow swings where your belt buckle leads and your chest follows right behind it.' },
    high: { title: 'Pulling out', cue: "You're pulling out. Keep that front shoulder in.", why: 'When your front shoulder flies open early, the bat drags across the ball. You get weak pull-side grounders and miss outside pitches.', fix: 'Set the tee on the outside corner, a little deep, and hit line drives to the opposite field. You cannot do it if you pull out.' },
  },
  {
    id: 'shoulderDrop', label: 'Shoulder level', phase: 'contact', say: SAY.backLow, tol: 9, weight: 1.4, joints: ['shoulderL', 'shoulderR'],
    good: 'Your back shoulder stayed up',
    low: { title: 'Chopping down', cue: "Don't chop down on it.", why: 'If your front shoulder dips, the bat cuts down through the ball and you hit grounders.', fix: 'Hit off a low tee and try to send line drives over the infield.' },
    high: { title: 'Dropping your back shoulder', cue: "You're dropping your back shoulder. Stay level.", why: 'When your back shoulder dips, the bat loops under the ball. You get pop-ups and swing under high pitches.', fix: 'High tee: set the ball at the top of the strike zone and hit line drives. A dropped shoulder pops it up right away.' },
  },
  {
    id: 'casting', label: 'Hands close to you', phase: 'launch', say: SAY.size, tol: 5, weight: 1.2, joints: ['wristL', 'wristR'],
    good: 'Your hands stayed inside',
    low: null,
    high: { title: 'Casting your hands', cue: 'Keep your hands inside.', why: 'When your hands swing out away from you, the bat takes the long way around and gets there late.', fix: 'Fence drill: stand one bat length from a fence and swing without touching it.' },
  },
  {
    id: 'handDrop', label: 'Hands to the ball', phase: 'launch', say: SAY.underShoulders, tol: 6, weight: 1, flat: true, joints: ['wristL', 'wristR'],
    good: 'Your hands went straight to the ball',
    low: null,
    high: { title: 'Dropping your hands', cue: "Don't drop your hands.", why: 'If your hands fall before they go forward, the bat loops and you swing up under the ball.', fix: 'Knob to the ball: on dry swings, point the knob of the bat at the ball before the barrel comes around.' },
  },
  {
    id: 'headDrift', label: 'Still head', phase: 'contact', say: SAY.drift, tol: 4, weight: 1.1, flat: true, joints: ['nose'],
    good: 'Your head stayed still',
    low: { title: 'Pulling your head back', cue: 'Keep your head on the ball.', why: 'When your head backs away, your eyes leave the ball just before contact.', fix: 'After contact, keep looking at the spot where the ball was and count to two.' },
    high: { title: 'Head sliding forward', cue: 'Keep your head still.', why: 'A moving head makes the ball look faster and harder to track.', fix: 'Have someone hold a glove just in front of your forehead at stride. Swing without bumping it.' },
  },
  {
    id: 'contactLean', label: 'Posture at contact', phase: 'contact', say: SAY.lean, tol: 9, weight: 1, flat: true, joints: ['shoulderL', 'shoulderR', 'hipL', 'hipR'],
    good: 'Good posture at contact',
    low: { title: 'Falling back at contact', cue: "Don't lean back.", why: 'Leaning away lifts the barrel, so you hit under the ball.', fix: 'Finish each tee swing balanced, chest over your belt buckle, and hold it for two counts.' },
    high: { title: 'Leaning out over the front', cue: 'Turn, stay tall.', why: 'If your chest goes to the ball, your arms have no room and you lose your power.', fix: 'Hold a bat across your shoulders and turn on the spot, so your chest spins instead of sliding.' },
  },
  {
    id: 'contactWeight', label: 'Weight shift', phase: 'contact', say: SAY.weight, tol: 14, weight: 0.9, flat: true, joints: ['hipL', 'hipR'],
    good: 'Good weight shift',
    low: { title: 'Stuck on your back foot', cue: 'Get off your back foot.', why: 'With your weight behind the ball, only your arms are hitting it.', fix: 'Swing and let your back toe drag forward. At the finish you should be able to tap it on the ground.' },
    high: { title: 'Too far over your front foot', cue: 'Stay behind the ball.', why: 'Once your hips pass your front foot, there is nothing to hit against.', fix: 'Put a ball under the outside of your front foot. It keeps you from rolling past it.' },
  },
  {
    id: 'frontLeg', label: 'Firm front leg', phase: 'contact', say: SAY.knee, tol: 14, weight: 1, joints: ['kneeL', 'kneeR'],
    good: 'Strong front leg',
    low: { title: 'Front leg giving way', cue: 'Firm up your front leg.', why: 'Your front leg is the post you turn around. If it bends, the power leaks out.', fix: 'Swing into a straight front leg and hold the finish. Your front heel should be pressed into the ground.' },
    high: null,
  },
  {
    id: 'backLeg', label: 'Back leg', phase: 'contact', say: SAY.knee, tol: 16, weight: 0.8, joints: ['kneeL', 'kneeR'],
    good: 'Good back leg',
    low: { title: 'Back leg collapsing', cue: "Don't sink on your back leg.", why: 'When your back knee folds, your back shoulder follows it down and you swing under the ball.', fix: 'Turn your back knee toward the pitcher instead of letting it drop toward the ground.' },
    high: { title: 'Back leg not turning', cue: 'Drive your back knee through.', why: 'A straight back leg keeps your hips from getting around.', fix: 'Swing without a bat: hands on hips, and point your back knee and belt buckle at the pitcher.' },
  },
  {
    id: 'extension', label: 'Extension', phase: 'contact', say: SAY.elbow, tol: 22, weight: 0.8, joints: ['elbowL', 'elbowR'],
    good: 'Good extension',
    low: { title: 'Not getting extended', cue: 'Extend through the ball.', why: 'With your front arm still folded, you hit the ball too close to your body.', fix: 'Set two tees in a line, a foot apart, and hit through both balls.' },
    high: null,
  },
  {
    id: 'finishHigh', label: 'Finish', phase: 'finish', say: SAY.overShoulders, tol: 12, weight: 0.6, flat: true, joints: ['wristL', 'wristR'],
    good: 'Nice full finish',
    low: { title: 'Cutting your swing off', cue: 'Finish your swing.', why: 'If you stop early, you were already slowing down when you hit the ball.', fix: 'Finish with your hands over your front shoulder every time, even on dry swings.' },
    high: null,
  },
  {
    id: 'swingTime', label: 'Hands to contact', phase: 'contact', say: SAY.ms, timing: true, tol: 50, weight: 0.9, joints: ['wristL', 'wristR'],
    good: 'Quick hands',
    low: null,
    high: { title: 'Slow to the ball', cue: 'Quicker to the ball.', why: 'A longer swing means you have to decide sooner, and good pitching beats you.', fix: 'Short bat swings: choke up all the way and hit off a tee, then go back to your normal grip.' },
  },
  {
    id: 'plantToContact', label: 'Foot down to contact', phase: 'plant', say: SAY.ms, timing: true, fine: true, tol: 90, weight: 0.6, joints: ['ankleL', 'ankleR'],
    good: 'Good timing on your front foot',
    low: { title: 'Front foot down late', cue: 'Get your foot down earlier.', why: 'If you are still striding when you swing, you have no ground to push against.', fix: 'Say "down" when your foot lands and "hit" at contact. There should be a clear gap between them.' },
    high: { title: 'Long pause after your stride', cue: 'Stride, then go.', why: 'If you wait too long after landing, the stretch you built is gone.', fix: 'Make the stride and swing one move on dry swings: step and turn, with no stop.' },
  },
];

export const PITCHING = [
  {
    id: 'setLean', label: 'Posture at the start', phase: 'set', say: SAY.lean, tol: 9, weight: 0.6, flat: true, joints: ['shoulderL', 'shoulderR', 'hipL', 'hipR'],
    good: 'Good posture on the rubber',
    low: { title: 'Leaning back at the start', cue: 'Get your weight forward to start.', why: 'If you start leaning back, your first move is slow.', fix: 'Start with your nose over your front toes, ready to push.' },
    high: { title: 'Bent over at the start', cue: 'Start a little taller.', why: 'Starting bent over makes it hard to get tall by release.', fix: 'Load by bending your knees and pushing your hips back, with your chest up.' },
  },
  {
    id: 'openTop', label: 'Open at the top', phase: 'top', say: SAY.open, tol: 22, weight: 1, joints: ['shoulderL', 'shoulderR'],
    good: 'You opened up well',
    low: { title: 'Not opening up', cue: 'Open up at the top.', why: 'If your chest still faces the catcher at the top, your arm has to go around your body and the ball goes wide.', fix: 'Freeze at the top of the circle: arm by your ear, belly button to the side, front foot pointing at the target.' },
    high: null,
  },
  {
    id: 'armCircle', label: 'Long arm circle', phase: 'top', say: SAY.elbow, tol: 18, weight: 1.1, joints: ['elbowL', 'elbowR', 'wristL', 'wristR'],
    good: 'Long, loose arm circle',
    low: { title: 'Arm too bent in the circle', cue: 'Long, loose arm.', why: 'A bent arm makes the circle small, and a small circle is a slow one.', fix: 'Double circles: swing your arm around twice, loose and long, before you let the ball go.' },
    high: { title: 'Arm too stiff', cue: 'Relax your elbow.', why: 'A locked elbow cannot whip, and it is hard on your shoulder.', fix: 'Shake your arm out before each pitch and think of it as a rope with a ball on the end.' },
  },
  {
    id: 'pitchStride', label: 'Stride length', phase: 'plant', say: SAY.size, tol: 8, weight: 1.1, flat: true, joints: ['ankleL', 'ankleR'],
    good: 'Good long stride',
    low: { title: 'Short stride', cue: 'Push harder off the rubber.', why: 'Your legs are where most of your speed comes from. A short stride leaves it behind.', fix: 'Mark where your front foot lands and try to beat it by one shoe length, without falling forward.' },
    high: { title: 'Striding too far', cue: 'Shorten your stride a little.', why: 'If you reach too far, your hips get stuck and you release behind your body.', fix: 'Mark your goal landing spot with chalk and land on it five times in a row before adding speed.' },
  },
  {
    id: 'armAtPlant', label: 'Arm position as you land', phase: 'plant', say: SAY.clock, tol: 38, weight: 0.8, circular: true, flat: true, joints: ['wristL', 'wristR', 'ankleL', 'ankleR'],
    good: 'Your arm and foot were in time',
    low: { title: 'Landing before your arm is ready', cue: 'Arm and foot together.', why: 'If your foot lands early, your legs stop helping and your arm does all the work.', fix: 'Walk-throughs: pitch while walking forward, so your arm and legs find the same rhythm.' },
    high: { title: 'Landing late', cue: 'Get your front foot down sooner.', why: 'If your arm is already coming down when you land, you have nothing firm to pull against.', fix: 'Say "land" out loud as your foot touches. Your arm should still be coming over the top.' },
  },
  {
    id: 'plantLean', label: 'Posture as you land', phase: 'plant', say: SAY.lean, tol: 9, weight: 0.8, flat: true, joints: ['shoulderL', 'shoulderR', 'hipL', 'hipR'],
    good: 'You landed tall',
    low: { title: 'Leaning back as you land', cue: 'Stay stacked over your hips.', why: 'Leaning too far back pushes your release up and the ball rises out of the zone.', fix: 'Land and freeze. Your head should be right above your belt buckle.' },
    high: { title: 'Falling forward as you land', cue: 'Stay back over your hips.', why: 'When your chest gets out in front, your arm drags behind and you lose your whip.', fix: 'Land and freeze on ten slow pitches. Your head should be right above your belt buckle.' },
  },
  {
    id: 'releaseLean', label: 'Tall at release', phase: 'release', say: SAY.lean, tol: 8, weight: 1.4, flat: true, joints: ['shoulderL', 'shoulderR', 'hipL', 'hipR'],
    good: 'You stayed tall at release',
    low: { title: 'Leaning back at release', cue: "Don't fall back at release.", why: 'Leaning back sends the ball high.', fix: 'Finish with your belly button over your front knee and hold it until the ball is caught.' },
    high: { title: 'Bending over at release', cue: "You're bending over. Stay tall.", why: 'Bending at the waist blocks your arm from passing your hip and takes away speed and control.', fix: 'Pitch with your back close to a fence. If your hips push back into it, you are bending.' },
  },
  {
    id: 'releaseTilt', label: 'Shoulders level', phase: 'release', say: SAY.armLow, tol: 9, weight: 1.3, joints: ['shoulderL', 'shoulderR'],
    good: 'Your shoulders stayed level',
    low: { title: 'Throwing shoulder riding up', cue: 'Relax your throwing shoulder.', why: 'A raised shoulder shortens your arm and stops the snap at your hip.', fix: 'Drop your shoulder away from your ear before each pitch. Do wrist snaps with it relaxed.' },
    high: { title: 'Dropping your throwing shoulder', cue: "You're dropping your shoulder. Stay level.", why: 'When your throwing shoulder dips, your release point changes on every pitch and balls sail high.', fix: 'Slow pitches in front of a mirror. Keep a line across both shoulders level as your arm passes your hip.' },
  },
  {
    id: 'releaseLeg', label: 'Firm front leg', phase: 'release', say: SAY.knee, tol: 15, weight: 1.1, joints: ['kneeL', 'kneeR'],
    good: 'Strong front leg',
    low: { title: 'Front leg giving way', cue: 'Firm front leg.', why: 'A strong front leg stops your body so your arm can whip past it. If it bends, the speed is lost.', fix: 'Stork finish: after release, balance on your front leg for three counts.' },
    high: { title: 'Front knee locked', cue: 'Soften your front knee.', why: 'Landing on a locked knee is hard on the joint and jolts your release.', fix: 'Land with a slight bend, then push up tall through that leg.' },
  },
  {
    id: 'releaseArm', label: 'Arm at release', phase: 'release', say: SAY.elbow, tol: 22, weight: 0.9, joints: ['elbowL', 'elbowR', 'wristL', 'wristR'],
    good: 'Good arm at release',
    low: { title: 'Bent arm at release', cue: "Don't push it. Let it whip.", why: 'If your elbow is folded as you let go, you are pushing the ball instead of whipping it.', fix: 'Wrist snaps: upper arm by your side, let your forearm brush your hip and snap.' },
    high: { title: 'Straight arm at release', cue: 'Brush your hip with your forearm.', why: 'With a locked arm there is no whip at the bottom.', fix: 'Do slow pitches where your forearm lightly brushes your hip on the way through.' },
  },
  {
    id: 'releaseHips', label: 'Hips at release', phase: 'release', say: SAY.open, tol: 24, weight: 1, joints: ['hipL', 'hipR'],
    good: 'Good hip timing',
    low: { title: 'Closing your hips early', cue: "Don't slam the door early.", why: 'If your hips close before your arm comes through, they get in its way.', fix: 'K drill: start with your arm up and hips open, and let the ball go before your back hip comes through.' },
    high: { title: 'Staying too open', cue: 'Drive your back hip through.', why: 'Without your back hip behind the ball, you are pitching with your arm only.', fix: 'Drag your back foot toward your front heel as you finish, so your knees come together.' },
  },
  {
    id: 'releaseWeight', label: 'Drive through', phase: 'release', say: SAY.weight, tol: 13, weight: 0.9, flat: true, joints: ['hipL', 'hipR'],
    good: 'Good drive off the rubber',
    low: { title: 'Weight left behind', cue: 'Drive through. Drag that back foot.', why: 'If you stay on your back foot, your legs are not helping the ball.', fix: 'Push off and let your back toe drag a line in the dirt all the way to your front foot.' },
    high: { title: 'Too far over your front foot', cue: 'Stay behind your front leg.', why: 'If your body passes your front foot, the leg cannot stop you and the whip is gone.', fix: 'Stick the landing: hold your finish for three counts without stepping forward.' },
  },
  {
    id: 'pitchFinish', label: 'Follow-through', phase: 'finish', say: SAY.overShoulders, tol: 16, weight: 0.5, flat: true, joints: ['wristL', 'wristR'],
    good: 'Nice follow-through',
    low: { title: 'Cutting off your follow-through', cue: 'Finish your arm.', why: 'Stopping your arm early means it was slowing down at release.', fix: 'Let your elbow point at the catcher after release, loose and relaxed.' },
    high: null,
  },
  {
    id: 'downswing', label: 'Top of the circle to release', phase: 'release', say: SAY.ms, timing: true, tol: 60, weight: 0.9, joints: ['wristL', 'wristR'],
    good: 'Quick arm down the back side',
    low: null,
    high: { title: 'Slow from the top', cue: 'Speed it up from the top.', why: 'The ball gets its speed from the top of the circle down to your hip.', fix: 'Start at the top, no windup, and whip down as fast as you can stay loose.' },
  },
];

// A slapper runs through the ball, so everything about standing still, striding
// and turning on a firm front leg is left out.
const SLAP = ['stanceKnees', 'stanceHands', 'shoulderOpenEarly', 'shoulderDrop', 'casting', 'handDrop', 'contactLean', 'extension', 'swingTime'];
export const SLAPPING = HITTING.filter((c) => SLAP.includes(c.id)).map((c) => (c.phase === 'plant' ? { ...c, phase: 'launch' } : c));

export const BUNTING = [
  {
    id: 'buntHands', label: 'Bat height', phase: 'hold', say: SAY.overShoulders, tol: 5, weight: 1.3, flat: true, joints: ['wristL', 'wristR'],
    good: 'Good bat height',
    low: { title: 'Bat starting too low', cue: 'Bat up, top of the zone.', why: 'If the bat starts at the top of the strike zone, anything above it is a ball. From a low bat you have to push up at pitches and pop them up.', fix: 'Set the bat at the top of your strike zone and go down to low pitches with your knees, never up.' },
    high: { title: 'Bat too high', cue: 'Bring the bat down a little.', why: 'A bat above the strike zone has to chop down to the ball.', fix: 'Have someone hold a glove at the top of your strike zone and set the bat just in front of it.' },
  },
  {
    id: 'buntReach', label: 'Bat out in front', phase: 'hold', say: SAY.size, tol: 6, weight: 1.1, joints: ['wristL', 'wristR', 'elbowL', 'elbowR'],
    good: 'The bat was out in front',
    low: { title: 'Bat too close to your body', cue: 'Get the bat out in front.', why: 'Close to your body, the ball is on you before you can see it onto the bat, and it goes foul more easily.', fix: 'Reach out until the bat is over the front edge of the plate, with your elbows still a little bent.' },
    high: { title: 'Arms locked out', cue: 'Soften your elbows.', why: 'Stiff arms push the ball back hard instead of deadening it.', fix: 'Catch the ball with the bat: on soft tosses, let your elbows give a little as it hits.' },
  },
  {
    id: 'buntTurn', label: 'Chest to the pitcher', phase: 'hold', say: SAY.opened, tol: 18, weight: 1, joints: ['shoulderL', 'shoulderR'],
    good: 'Good turn to the pitcher',
    low: { title: 'Not turned far enough', cue: 'Turn your chest to the pitcher.', why: 'If your chest stays sideways, you only see the ball with one eye and the bat angle drifts.', fix: 'Pivot on both feet until your belt buckle points at the pitcher, then set the bat.' },
    high: null,
  },
  {
    id: 'buntKnees', label: 'Knee bend', phase: 'hold', say: SAY.bend, tol: 13, weight: 1, joints: ['kneeL', 'kneeR'],
    good: 'Good bend in your knees',
    low: { title: 'Legs too straight', cue: 'Bend your knees more.', why: 'With straight legs you drop the bat to reach low pitches, and the ball pops up.', fix: 'Bend until your eyes are close to the height of the bat, and stay there.' },
    high: { title: 'Sitting too low', cue: 'Stand a little taller.', why: 'From a deep crouch you are slow to get out of the box.', fix: 'Bend just enough to be able to run right away.' },
  },
  {
    id: 'buntLean', label: 'Balance', phase: 'hold', say: SAY.lean, tol: 10, weight: 0.8, flat: true, joints: ['shoulderL', 'shoulderR', 'hipL', 'hipR'],
    good: 'Good balance',
    low: { title: 'Leaning back', cue: 'Get your weight forward a little.', why: 'Leaning away pulls the bat off the plate.', fix: 'Put your weight on the balls of your feet, with your nose over your toes.' },
    high: { title: 'Falling forward', cue: 'Stay balanced over your feet.', why: 'If you fall toward the pitch, the bat moves and the ball comes off hard.', fix: 'Hold the squared position for five counts without moving your feet.' },
  },
  {
    id: 'buntStill', label: 'Quiet bat', phase: 'hold', say: SAY.size, tol: 5, weight: 1.1, flat: true, joints: ['wristL', 'wristR'],
    good: 'You kept the bat still',
    low: null,
    high: { title: 'Stabbing at the ball', cue: 'Keep the bat still. Let the ball come.', why: 'Every bit the bat moves makes the ball come off harder and less straight.', fix: 'Bunt soft tosses while someone calls "statue" just before the ball arrives.' },
  },
];

// Read from the bat and the ball themselves, only in the review and only where
// they can be seen. They do not count toward the match score.
export const BAT = [
  {
    id: 'batAngle', label: 'Bat angle in your stance', phase: 'stance', say: SAY.batUp, tol: 18, weight: 0.6, flat: true, joints: ['wristL', 'wristR'],
    good: 'Your bat started at a good angle',
    low: { title: 'Bat lying flatter', cue: 'Stand the bat up a little more.', why: 'A flat bat feels heavier and pulls your hands down before the swing.', fix: 'Rest the bat on your back shoulder, then lift it until the knob points at the catcher’s feet.' },
    high: { title: 'Bat more upright', cue: 'Lay the bat back a little.', why: 'From straight up, the barrel has further to go to get level with the ball.', fix: 'Tip the barrel back toward the catcher as you load, without dropping your hands.' },
  },
  {
    id: 'swingPath', label: 'Swing path', phase: 'contact', say: SAY.slope, tol: 20, weight: 1.2, flat: true, joints: ['wristL', 'wristR'],
    good: 'Good swing path through the ball',
    low: { title: 'Swinging down through the ball', cue: "Don't chop. Swing through it.", why: 'A bat moving down hits the top of the ball, and you get grounders.', fix: 'Set two tees in a line at the same height and hit the front ball after passing over the back one.' },
    high: { title: 'Swinging up at the ball', cue: 'Level it out.', why: 'A steep upward path only meets the ball for a moment, so you miss under it or pop it up.', fix: 'High tee: hit line drives off a ball at the top of the strike zone.' },
  },
  {
    id: 'contactPoint', label: 'Contact point', phase: 'contact', say: SAY.inFront, tol: 6, weight: 1.1, flat: true, joints: ['ankleL', 'ankleR'],
    good: 'You met the ball in the right spot',
    low: { title: 'Hitting the ball too deep', cue: 'Meet the ball out front.', why: 'When the ball gets deep, your arms are still folded and you push it the other way.', fix: 'Move the tee forward to where it sits in your goal video and hit ten balls from there.' },
    high: { title: 'Reaching too far out front', cue: 'Let the ball get deeper.', why: 'If you meet the ball too early, your power is already spent and you roll over it.', fix: 'Move the tee back a few inches and hit line drives up the middle.' },
  },
  {
    id: 'ballAngle', label: 'Ball off the bat', phase: 'contact', say: SAY.slope, tol: 14, weight: 0.8, flat: true, joints: [],
    good: 'The ball came off like your goal',
    low: { title: 'Hitting it lower', cue: 'Get the ball in the air more.', why: 'You are hitting the top half of the ball.', fix: 'On the tee, aim for the bottom half of the ball and try to hit the back of the cage at head height.' },
    high: { title: 'Hitting it higher', cue: 'Hit it on more of a line.', why: 'You are getting under the ball.', fix: 'On the tee, aim for the middle of the ball and try to hit the back of the cage at chest height.' },
  },
];

export const CHECKS = { hitting: HITTING, slapping: SLAPPING, bunting: BUNTING, pitching: PITCHING };
export const checkById = Object.fromEntries([...HITTING, ...PITCHING, ...BUNTING, ...BAT].map((c) => [c.id, c]));

// How far off is still fine, for a coach who wants to be told about less or more.
export const STRICT = { loose: 1.5, normal: 1, strict: 0.7 };

/**
 * The checks for a move with a coach's own settings laid over them:
 * { strict, checks: { <id>: { off, strict, low: { cue, fix }, high: { cue, fix } } } }.
 */
export function coached(checks, settings) {
  if (!settings) return checks;
  return checks.filter((c) => !settings.checks?.[c.id]?.off).map((c) => {
    const own = settings.checks?.[c.id] ?? {};
    const out = { ...c, tol: c.tol * (STRICT[own.strict ?? settings.strict] ?? 1) };
    for (const side of ['low', 'high']) {
      if (c[side]) out[side] = { ...c[side], ...Object.fromEntries(Object.entries(own[side] ?? {}).filter(([, v]) => v)) };
    }
    return out;
  });
}

export const PHASES = {
  hitting: [['stance', 'Stance'], ['load', 'Load'], ['plant', 'Foot down'], ['contact', 'Contact'], ['finish', 'Finish']],
  slapping: [['stance', 'Stance'], ['launch', 'Hands start'], ['contact', 'Contact'], ['finish', 'Finish']],
  bunting: [['stance', 'Stance'], ['square', 'Squared'], ['hold', 'Hold'], ['finish', 'End']],
  pitching: [['set', 'Set'], ['top', 'Top'], ['plant', 'Landing'], ['release', 'Release'], ['finish', 'Finish']],
};
export const KEY_MOMENT = { hitting: 'contact', slapping: 'contact', bunting: 'hold', pitching: 'release' };
