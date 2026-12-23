import { ask, choice, day, h, icon, plural, topBar } from './dom.js';
import { coachSettings, prefs, saveCoach, setPrefs } from '../store.js';
import { backup, open } from '../backup.js';
import { goalName } from '../analysis/moves.js';
import { handOver } from './send.js';

const REASONS = {
  'another kind of file': 'That is not a file from Softball coach.',
  'not a readable zip': 'That file could not be read. If it was sent to you, save it to your phone first, then choose it again.',
  'made by a newer version': 'That file was made by a newer version of the app. Reload this page, then try again.',
  'nothing in it': 'There was nothing in that file to add.',
};

/** Backups, and files sent by someone else. */
export async function keep() {
  let only = false;
  const last = h('p.small'), note = h('div', { role: 'status' });
  const tellLast = () => { const at = prefs().backedUp; last.textContent = at ? `Last backup: ${day(at)}.` : 'You have not made a backup yet.'; };
  tellLast();

  const input = h('input', { type: 'file', id: 'file', class: 'hidden-file', accept: '.zip,application/zip', onchange: async () => {
    const [file] = input.files;
    input.value = '';
    if (!file) return;
    const fill = h('i');
    note.replaceChildren(h('p', {}, 'Opening it…'), h('div.bar.big', {}, fill));
    try {
      const got = await open(file, (u) => { fill.style.width = `${u * 100}%`; });
      if (got.type === 'coach') {
        if (!got.settings) throw new Error('nothing in it');
        if (coachSettings() && !(await ask('Use these coach’s settings?', 'They replace the ones on this device.', 'Use them'))) { note.replaceChildren(); return; }
        await saveCoach(got.settings);
        note.replaceChildren(done('The coach’s settings are in use now.', '#coach', 'Look at them'));
      } else if (got.type === 'swing' && got.rep) location.hash = `#rep-${got.rep.id}`;
      else if (got.type === 'goal') { setPrefs({ sport: got.goal.sport }); note.replaceChildren(done(`“${goalName(got.goal)}” is your goal now.`, '#home', 'Start practicing')); }
      else note.replaceChildren(done(got.clips || got.players ? `${[got.clips && plural(got.clips, 'video'), got.players && plural(got.players, 'player')].filter(Boolean).join(' and ')} added.` : 'Everything in that backup is already here.', '#home', 'Go to the start'));
    } catch (e) {
      console.error(e);
      note.replaceChildren(h('p.problem', { role: 'alert' }, REASONS[e.message] ?? 'That file could not be opened. It may be damaged, or this device may be out of space.'));
    }
  } });
  const done = (text, href, go) => h('div.note', {}, h('p', {}, text), h('a.button.main', { href }, go));

  const web = !globalThis.claude, installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return { el: h('section.page.keep', {}, topBar('Backup and files'),
    h('section.panel.first', {}, h('h2', {}, 'Save a backup'),
      h('p', {}, 'Everything is kept in this browser on this phone only. A browser can clear it, Safari for one when you haven’t opened the app for a while. A backup file brings it all back, here or on a new phone.'),
      choice('what', 'What to save', [['all', 'Everything'], ['few', 'Goals and starred']], 'all', (v) => { only = v === 'few'; }),
      h('p.small', {}, 'Every video can add up to a big file. Goals and starred videos make a small one, and your progress is kept either way.'),
      h('button.main', { type: 'button', onclick: () => handOver({
        title: 'Save a backup', name: `Softball backup ${new Date().toLocaleDateString('en-CA')}`, text: 'Keep the file somewhere safe, such as your Files app, a cloud drive or an email to yourself.',
        make: async (onProgress) => ({ blob: await backup({ only, onProgress }), ext: 'zip' }), done: () => { setPrefs({ backedUp: Date.now() }); tellLast(); },
      }) }, 'Make a backup'), last),
    h('section.panel', {}, h('h2', {}, 'Open a file'),
      h('p', {}, 'A backup, or a goal, a swing or coach’s settings someone sent you. Nothing you already have is removed.'),
      h('label.button.plain', { for: 'file' }, icon('film'), 'Choose the file'), input, note),
    web && !installed && h('section.panel', {}, h('h2', {}, 'Keep it on your Home Screen'),
      h('p', {}, 'In Safari, tap Share, then Add to Home Screen. In Chrome, open the menu and tap Add to Home screen. The app then opens full screen and works without signal, and phones hardly ever clear it.'),
      h('p.small', {}, 'On an iPhone the Home Screen app starts out empty. Make a backup here first, then open it there.'))) };
}
