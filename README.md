# Softball coach

A softball coaching app for hitting and pitching. You give it a video of the
swing or pitch you want. Then you swing in front of your phone's camera, and it
tells you out loud what is different: pulling out, dropping your shoulder,
lunging, bending over at release, and so on. Afterwards you can go through every
rep frame by frame next to your goal, with a drill for each thing to fix.

Everything runs on the phone itself. Videos are never uploaded.

- **Basic swing and pitch.** No goal video yet? The app has a player of its own to
  start with, made from the same model the coach measures.
- **Instant replay.** After each rep the score fills the screen, big enough to read
  from the plate, and the rep plays again in slow motion.
- **Players and goals.** Each player has their own goals, history and handedness,
  with separate goals for a full swing, slap and bunt, or for each pitch.
- **Everyone at a glance.** With several players on one phone, how each of them is
  doing, what to work on, and one drill that helps the most of them.
- **Practices.** Pick a number of reps and, if you like, one thing to work on. At
  the end the coach says what got better and what is next.
- **A whole practice on video.** Choose a longer video and the coach finds every rep
  in it, up to three minutes at a time, and makes a practice of them.
- **Progress.** How close you get to the goal and how often each problem shows, by
  day or by week. Send it to someone as one picture.
- **Practice days.** The days of this week with practice, and a goal for how many
  you want.
- **Then and now.** Any rep next to an older one, with what was fixed since. The
  very first video of each move is always kept.
- **Today's practice.** A warm-up, drills for what keeps going wrong, and reps with
  the coach on just that.
- **Drills.** Everything the coach looks for, each shown in slow motion by the app's own
  player, with a drill and a way to practice just that.
- **Medals.** For swings and pitches, practice days, weeks in a row and the best match.
  Deleting old videos never takes one away.
- **Drawing.** Stop on any frame and draw on it with a pen, straight lines and circles.
  Drawings stay with the video, also when a coach sends it back.
- **Speed and time.** The speed of a pitch, or a run to first, from an ordinary
  video in which you mark two moments.
- **Coach's settings.** Reword the tips, change how strict each check is, or turn
  off what you don't teach. Send the settings to other phones as a file. Pick the
  voice you like to listen to, and how fast it talks.
- **Sending.** A slow-motion video or a picture with the tips on it, a highlight film
  of a practice's best reps, or a file that opens in someone else's app.
- **A link for someone.** It opens the app with a welcome in their name. The words
  travel in the part of the link that browsers never send to a server.
- **Help.** Short answers for when the coach can't be heard, the camera is blocked or
  swings are missed.
- **Backup.** Everything in one file, to bring back later or on another phone.

## Try it

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
npm install
npm start       # http://localhost:8080
npm test
```

## Put it on a website

Phones only allow the camera on `https` pages. The app is plain files with nothing
to build, so GitHub Pages can serve this repository as it is: under Settings, Pages,
choose the branch and the `/ (root)` folder. Every push to that branch updates the
page.

For any other static https host, `npm run build` puts just the files it needs in
`dist/`.

Safari or Chrome can then add it to the home screen, and it opens without signal
after the first visit. For practice with no signal, download the body tracking once
from the start page. iPhones need iOS 16.4 or newer.

## How it works

1. **Body tracking.** [MediaPipe Pose](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)
   finds 33 body points in every frame (`src/pose/`).
2. **Key moments.** From how the hands, feet and throwing arm move, the app finds
   stance, load, foot down, contact and finish, or set, top of the circle,
   landing, release and finish (`src/analysis/hitting.js`, `bunting.js`,
   `pitching.js`; `moves.js` lists what belongs to each move).
3. **Measurements.** At those moments it measures angles and distances. Distances
   are shares of body height, so a 10-year-old can be compared with a pro.
4. **Coaching.** Each measurement is compared with the goal. What is furthest off
   is said first, and the coach stays on it until it is fixed
   (`src/analysis/compare.js`). The wording, drills and how far off is still
   fine are all in one place: `src/analysis/checks.js`.
5. **Bat and ball.** When a swing is opened for review, an object finder looks for
   the bat and a ball on a tee (`src/pose/objects.js`, `src/analysis/bat.js`). If a
   ball leaves a tee, that sets the moment of contact.

## Pictures and films

The ballpark, the ball, the example player, the medals, the short films and the icons were made
for this app in Blender, by the scripts in `scripts/art/`. No outside pictures are in
them. `scripts/art/make.sh` makes them all again and says what it needs.

`src/ui/film.js` plays the films: the opening on the first visit, the ball that rolls
in behind the first screen, and one more after a personal best or a new medal. They
are silent, a tap skips them, and they stay away when the phone asks for less motion.

Files in `art/` and `vendor/` are kept on the phone and never asked for again, so give
a changed one a new name.

## In the code

`src/live/watcher.js` spots each swing or pitch in the live camera pictures.
`src/analysis/practice.js` looks at many reps at once. `src/ui/` has the screens,
`src/store.js` keeps everything in the browser, and `src/backup.js` writes and
opens files, which are plain zips.

Old videos are dropped after 60 per player, unless starred or drawn on, but their numbers stay
so that progress goes back all the way.

## What it cannot do

- The **bat and ball** are a rough guide. They are only read after the swing, and
  only where the bat shows clearly: a plain background, good light, not much
  blur. Otherwise the app says so and leaves them out. They never count toward the
  match. Contact is otherwise estimated from the hands, usually to within a frame,
  and can be corrected on the review screen.
- **Slaps and bunts** have been tried with the simulated player only, not yet on
  real videos.
- It compares you with your goal. It does not know whether that is the right swing
  for you.
- The **basic swing and pitch** are arithmetic, not a real player
  (`src/analysis/model.js`). Good players differ from them, so only clear
  differences are mentioned and timing is left out.
- **Pitch speed** is an average over the way to the plate and depends on the two
  moments you mark. The app shows how far off one picture either way would be.
- Both videos should be filmed from the side, at about the same angle. If the
  angles are more than 30° apart, the checks that would be wrong are left out.
- Hands move fast. At 30 pictures a second a swing is about five frames, so timing
  is rough. Slow-motion clips give the best detail when checking a video.
- On slow phones the app switches to a lighter body model. It keeps up better but is
  less exact, so differences have to be about twice as big before they are mentioned.
- Other people close to the player can confuse the tracking. Zoom in on the player
  when adding a video, and keep others out of the picture when live.

## What it includes

`vendor/` holds other people's work, with their licenses next to it: the MediaPipe
engine and its models by Google (Apache 2.0) and the Mona Sans font (SIL Open Font
License 1.1). `npm run setup` renews them.

## Notes for development

- `@mediapipe/tasks-vision` is pinned to 0.10.35 on purpose. From 1.0 on, the
  library sends usage logs to Google. The page's security policy also blocks
  requests to any other host.
- The tests use a simulated player (`src/analysis/model.js`) with known body angles:
  one mistake is put in, and the coach has to name that one.
- Add `?delegate=cpu` to the address to run tracking without the graphics chip.
