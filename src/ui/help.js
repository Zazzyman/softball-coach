import { fold, h, topBar } from './dom.js';
import { WHERE, setupPicture } from './art.js';
import { prefs } from '../store.js';
import { MOVES } from '../analysis/moves.js';
import { lower } from '../analysis/compare.js';
import { hosted, installed, isApple } from './install.js';

/** What to do when something does not work. about: the answer to open first, such as camera. */
export async function help(about) {
  const { sport } = prefs(), w = MOVES[sport], p = (...text) => h('p', {}, ...text), go = (href, text) => h('a.button.plain', { href }, text);
  const answers = {
    voice: ['I can’t hear the coach', p('Turn silent mode off and the volume up. If the phone is connected to headphones or a speaker, the voice comes out there.'), p('Then open the camera page and tap “Test the voice”.'), go('#live', 'Go to the camera page')],
    camera: ['The camera is blocked', isApple()
      ? [p('Close the app, open it again, and choose Allow when it asks.'), p('Still blocked? Open the phone’s Settings and find Safari, which newer phones keep under Apps. Tap Camera and pick Allow. Then open the app again.')]
      : p('Tap the icon beside the web address, find Camera, and allow it. In an installed app, hold its icon, open the app info and allow Camera there.')],
    seen: [`It misses my ${w.reps}`, p(`Put the phone ${lower(WHERE[sport])} Be the only one in the picture, in good light, and keep the phone still.`), setupPicture(sport), p(sport === 'hitting' ? 'Take full swings, as in a game.' : 'Throw full windmill pitches, as in a game.')],
    slow: ['The camera is slow or jumpy', p('On the camera page, open Options and pick Fast under “Camera slow or jumpy?”. A hot phone slows down too, so keep it out of the sun.'), go('#live', 'Go to the camera page')],
    video: ['A video won’t open or read', p('Save it to your photos first, then choose it from there. It has to show the whole body from the side.'), p('If the player looks small, open Options after choosing the video and zoom in.')],
    old: [`An old ${w.rep} has no video`, p('Videos take a lot of room, so your phone keeps the last 60 of each player. The older ones keep their numbers.'), p('To keep one for good, open it and tap the star.')],
    match: ['What the match means', p(`It is how close your ${w.rep} is to your goal, at each moment of it. 100% means your coach saw nothing to fix.`), p('It compares you with the goal you picked, so a new goal gives new numbers.'), go('#goals', 'Look at my goals')],
    private: ['Who can see my videos?', p('Only people who use this phone. Videos are never uploaded. Someone else sees one only when you send it.')],
    move: ['I’m getting a new phone', p('Make a backup here, send it to the new phone, and open it there. Your videos, goals and medals come along.'), go('#backup', 'Make a backup')],
    ...(!hosted() && !installed() ? { home: ['Put it on my Home Screen', p('The steps are on the backup page.'), go('#backup', 'Show me how')] } : {}),
  };
  const list = Object.entries(answers).map(([id, [title, ...parts]]) => { const f = fold(title, null, ...parts.flat()); f.open = id === about; return f; });
  return { el: h('section.page.help', {}, topBar('Help', '#more'), h('div.notes', {}, list)), shown: () => list.find((f) => f.open)?.scrollIntoView({ block: 'nearest' }) };
}
